#!/usr/bin/env python3
"""ATHLETE OS API. Cloud deployments use PostgreSQL; local deployments use SQLite."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs, urlencode
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen
from email.message import EmailMessage
from pathlib import Path
from http.cookies import SimpleCookie
from contextlib import contextmanager
import datetime
import calendar
import hashlib
import hmac
import ipaddress
import json
import os
import re
import secrets
import smtplib
import sqlite3
import ssl
import threading
import time
import sports_review
from sports_exchange import unique
from weekly_planner import generate as generate_week, target_week, MADRID

ROOT = Path(__file__).resolve().parent
HOST = os.environ.get("HOST", "127.0.0.1")
PORT = int(os.environ.get("PORT", "8765"))
DATA_DIR = Path(os.environ.get("DATA_DIR", str(ROOT / "data"))).resolve()
DATABASE_URL = os.environ.get("DATABASE_URL", "").strip()
if os.environ.get("REQUIRE_DATABASE_URL") == "1" and not DATABASE_URL:
    raise ValueError("Configura DATABASE_URL antes de arrancar la versión en la nube.")
AUTH_DB = Path(os.environ.get("AUTH_DB", str(DATA_DIR / "athlete_os.sqlite3"))).resolve()
PUBLIC_ORIGIN = os.environ.get("PUBLIC_ORIGIN", os.environ.get("RENDER_EXTERNAL_URL", "")).strip().rstrip("/")
TRUST_PROXY = os.environ.get("TRUST_PROXY", "0") == "1"
REGISTRATION_MODE = os.environ.get("REGISTRATION_MODE", "open").lower()
REGISTRATION_CODE = os.environ.get("REGISTRATION_CODE", "")
MAX_REQUEST_THREADS = 32
if REGISTRATION_MODE not in {"open", "closed", "invite"}:
    raise ValueError("REGISTRATION_MODE debe ser open, closed o invite.")
if REGISTRATION_MODE == "invite" and len(REGISTRATION_CODE) < 16:
    raise ValueError("Configura REGISTRATION_CODE con al menos 16 caracteres.")
AUTH_ITERATIONS = 600_000
SESSION_COOKIE = "ATHLETE_OS_SESSION"
SESSION_SECONDS = 30 * 24 * 60 * 60
MAX_STATE_BYTES = 20 * 1024 * 1024
RATE_LIMIT_LOCK = threading.Lock()
RATE_LIMITS = {}
STRAVA_LOCKS = {}
STRAVA_LOCKS_LOCK = threading.Lock()
SHARED_KEYS = set("athleteActivityCalendarYearV1 athleteActivityNotes athleteDeletedActivitiesV1 athleteGlobeOriginSpainV1 athleteHrMax athleteLocalActivitiesV1 athleteStravaActivityMatchesV1 athleteStravaActivitySummariesV1 athleteStravaStreamsV1 athleteStravaSyncAfterV1 athleteStravaSyncLogV1 athleteTrainingChatV1 athleteTrainingLongRideDayV1 athleteTrainingOverridesV1 athleteTrainingViewV1 athleteWeeklyStreakV1 athleteGoalsV1".split())


def ensure_weekly_plan(email, monday):
    with database() as db:
        db.execute("BEGIN IMMEDIATE")
        row=db.execute("SELECT plan_json FROM weekly_plans WHERE email=? AND week=?",(email,monday.isoformat())).fetchone()
        saved=json.loads(row[0]) if row else None
        state_row=db.execute("SELECT state_json FROM app_state WHERE email=?",(email,)).fetchone()
        state=json.loads(state_row[0]) if state_row else {}
        from weekly_planner import decode
        goals=decode(state,'athleteGoalsV1',{})
        profile=goals.get('hybrid',{}) if isinstance(goals,dict) else {}
        fingerprint=hashlib.sha256(json.dumps({'revision':5,'activities':state.get('athleteLocalActivitiesV1'),'notes':state.get('athleteActivityNotes'),'profile':profile,'weekend':state.get('athleteTrainingLongRideDayV1'),'date':goals.get('date') if isinstance(goals,dict) else None},sort_keys=True).encode()).hexdigest() if profile.get('enabled') else None
        today=datetime.datetime.now(MADRID).date()
        if saved and not saved.get('initial_plans'):
            saved['initial_plans']=saved.get('previous_version',saved)['plans']
            db.execute("UPDATE weekly_plans SET plan_json=? WHERE email=? AND week=?",(json.dumps(saved),email,monday.isoformat()))
        if saved and (not fingerprint or saved.get('program_fingerprint')==fingerprint or monday+datetime.timedelta(days=6)<today):return saved
        plan=generate_week(state,monday)
        plan['initial_plans']=saved['initial_plans'] if saved and monday<=today else json.loads(json.dumps(plan['plans']))
        if fingerprint:
            plan['program_fingerprint']=fingerprint
            if saved:
                plan['previous_version']={k:v for k,v in saved.items() if k!='previous_version'}
                for key,value in saved['plans'].items():
                    if key<today.isoformat():plan['plans'][key]=value
        db.execute("INSERT INTO weekly_plans(email,week,plan_json) VALUES (?,?,?) ON CONFLICT(email,week) DO UPDATE SET plan_json=excluded.plan_json",(email,monday.isoformat(),json.dumps(plan)))
        return plan


def canonical_origin(value):
    parsed = urlparse(value)
    if parsed.scheme not in {"http", "https"} or not parsed.hostname or parsed.username or parsed.password or parsed.query or parsed.fragment or parsed.path not in {"", "/"}:
        raise ValueError("PUBLIC_ORIGIN debe ser el origen HTTPS de la app, sin ruta.")
    if parsed.scheme != "https" and parsed.hostname not in {"localhost", "127.0.0.1", "::1"}:
        raise ValueError("El acceso remoto requiere HTTPS.")
    return f"{parsed.scheme}://{parsed.netloc.lower()}"


if PUBLIC_ORIGIN:
    PUBLIC_ORIGIN = canonical_origin(PUBLIC_ORIGIN)
if HOST not in {"127.0.0.1", "localhost", "::1"} and not PUBLIC_ORIGIN:
    raise ValueError("Configura PUBLIC_ORIGIN antes de aceptar conexiones remotas.")


@contextmanager
def database():
    if DATABASE_URL:
        from cloud_database import postgres_database
        with postgres_database(DATABASE_URL) as db:
            yield db
        return
    db = sqlite3.connect(AUTH_DB, timeout=10)
    db.execute("PRAGMA foreign_keys=ON")
    try:
        with db:
            yield db
    finally:
        db.close()


def init_auth_db():
    if not DATABASE_URL:
        AUTH_DB.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        os.chmod(AUTH_DB.parent, 0o700)
    with database() as db:
        if DATABASE_URL:
            db.execute("CREATE SCHEMA IF NOT EXISTS athlete_os")
            db.execute("REVOKE ALL ON SCHEMA athlete_os FROM PUBLIC")
        else:
            db.execute("PRAGMA journal_mode=WAL")
        db.executescript('''
            CREATE TABLE IF NOT EXISTS accounts (
                email TEXT PRIMARY KEY, password_hash TEXT NOT NULL, created_at INTEGER NOT NULL);
            CREATE TABLE IF NOT EXISTS sessions (
                token_hash TEXT PRIMARY KEY, email TEXT NOT NULL REFERENCES accounts(email) ON DELETE CASCADE,
                expires_at INTEGER NOT NULL);
            CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires_at);
            CREATE TABLE IF NOT EXISTS app_state (
                email TEXT PRIMARY KEY REFERENCES accounts(email) ON DELETE CASCADE,
                state_json TEXT NOT NULL DEFAULT '{}', updated_at INTEGER NOT NULL, revision INTEGER NOT NULL DEFAULT 0);
            CREATE TABLE IF NOT EXISTS weekly_plans (
                email TEXT NOT NULL REFERENCES accounts(email) ON DELETE CASCADE,
                week TEXT NOT NULL, plan_json TEXT NOT NULL, PRIMARY KEY(email,week));
            CREATE TABLE IF NOT EXISTS strava_credentials (
                email TEXT PRIMARY KEY REFERENCES accounts(email) ON DELETE CASCADE,
                client_id TEXT NOT NULL, client_secret TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS strava_tokens (
                email TEXT PRIMARY KEY REFERENCES accounts(email) ON DELETE CASCADE, tokens_json TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS oauth_requests (
                state_hash TEXT PRIMARY KEY, email TEXT NOT NULL REFERENCES accounts(email) ON DELETE CASCADE,
                session_hash TEXT NOT NULL REFERENCES sessions(token_hash) ON DELETE CASCADE,
                redirect_uri TEXT NOT NULL, expires_at INTEGER NOT NULL);
        ''')
        sports_review.init(db)
        # Existing local installs can opt in to this DB path; migrate only the one known owner.
        if not DATABASE_URL and db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='local_account'").fetchone():
            owner = db.execute("SELECT email,password_hash,created_at FROM local_account WHERE id=1").fetchone()
            if owner and not db.execute("SELECT 1 FROM accounts WHERE email=?", (owner[0],)).fetchone():
                db.execute("INSERT INTO accounts VALUES (?,?,?)", owner)
                tables = {r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
                if 'local_app_state' in tables:
                    row = db.execute("SELECT state_json,updated_at FROM local_app_state WHERE email=?", (owner[0],)).fetchone()
                    if row:
                        db.execute("INSERT INTO app_state VALUES (?,?,?,1)", (owner[0], *row))
                if 'local_strava_credentials' in tables:
                    row = db.execute("SELECT client_id,client_secret FROM local_strava_credentials WHERE id=1").fetchone()
                    if row:
                        db.execute("INSERT INTO strava_credentials VALUES (?,?,?)", (owner[0], *row))
                if 'local_strava_tokens' in tables:
                    row = db.execute("SELECT tokens_json FROM local_strava_tokens WHERE id=1").fetchone()
                    if row:
                        db.execute("INSERT INTO strava_tokens VALUES (?,?)", (owner[0], row[0]))
        db.execute("DELETE FROM sessions WHERE expires_at<=?", (int(time.time()),))
        db.execute("DELETE FROM oauth_requests WHERE expires_at<=?", (int(time.time()),))
    if not DATABASE_URL:
        os.chmod(AUTH_DB, 0o600)


def make_password_hash(password):
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, AUTH_ITERATIONS)
    return str(AUTH_ITERATIONS) + "$" + salt.hex() + "$" + digest.hex()


DUMMY_PASSWORD_HASH = make_password_hash(secrets.token_urlsafe(32))


def verify_password(password, stored):
    try:
        iterations, salt_hex, digest_hex = stored.split("$", 2)
        iterations = int(iterations)
        if not 100_000 <= iterations <= 2_000_000 or len(salt_hex) != 32 or len(digest_hex) != 64:
            return False
        calculated = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), bytes.fromhex(salt_hex), iterations)
        return hmac.compare_digest(calculated.hex(), digest_hex)
    except (ValueError, TypeError, AttributeError):
        return False


def digest_token(token):
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def rate_limit(key, limit=12, period=900):
    now = time.monotonic()
    with RATE_LIMIT_LOCK:
        if len(RATE_LIMITS) > 5000:
            for old in list(RATE_LIMITS):
                if not RATE_LIMITS[old] or RATE_LIMITS[old][-1] <= now - period:
                    RATE_LIMITS.pop(old, None)
        attempts = [t for t in RATE_LIMITS.get(key, []) if t > now - period]
        if len(attempts) >= limit:
            return max(1, int(period - (now - attempts[0])))
        attempts.append(now)
        RATE_LIMITS[key] = attempts
    return 0


def send_welcome_email(email):
    host = os.environ.get("ATHLETEOS_SMTP_HOST", "").strip()
    sender = os.environ.get("ATHLETEOS_SMTP_FROM", "").strip()
    if not host or not sender:
        return
    try:
        port = int(os.environ.get("ATHLETEOS_SMTP_PORT", "587"))
        message = EmailMessage()
        message["Subject"] = "Te damos la bienvenida a ATHLETE OS"
        message["From"], message["To"] = sender, email
        message.set_content("Tu cuenta de ATHLETE OS está lista. Organiza tu semana y sigue tus entrenamientos.\n\n" + (PUBLIC_ORIGIN or f"http://localhost:{PORT}") + "/\n")
        cls = smtplib.SMTP_SSL if port == 465 else smtplib.SMTP
        kwargs = {"timeout": 10}
        if port == 465:
            kwargs["context"] = ssl.create_default_context()
        with cls(host, port, **kwargs) as client:
            if port != 465:
                client.starttls(context=ssl.create_default_context())
            if os.environ.get("ATHLETEOS_SMTP_USER"):
                client.login(os.environ["ATHLETEOS_SMTP_USER"], os.environ.get("ATHLETEOS_SMTP_PASSWORD", ""))
            client.send_message(message)
    except Exception as exc:
        print(f"ATHLETE OS welcome email failed: {type(exc).__name__}", flush=True)


def request_json(url, data=None, headers=None):
    with urlopen(Request(url, data=data, headers=headers or {}), timeout=12) as response:
        body = response.read(24 * 1024 * 1024 + 1)
    if len(body) > 24 * 1024 * 1024:
        raise ValueError("Strava devolvió demasiados datos. Reduce el periodo de sincronización.")
    return json.loads(body.decode("utf-8"))


def exchange_token(values):
    return request_json("https://www.strava.com/oauth/token", data=urlencode(values).encode("utf-8"),
                        headers={"Content-Type": "application/x-www-form-urlencoded"})


def get_strava_credentials(email):
    with database() as db:
        row = db.execute("SELECT client_id,client_secret FROM strava_credentials WHERE email=?", (email,)).fetchone()
    return row if row else ("", "")


def persist_strava_tokens(email, tokens):
    with database() as db:
        if tokens:
            db.execute("INSERT INTO strava_tokens VALUES (?,?) ON CONFLICT(email) DO UPDATE SET tokens_json=excluded.tokens_json", (email, json.dumps(tokens)))
        else:
            db.execute("DELETE FROM strava_tokens WHERE email=?", (email,))


def ensure_access_token(email):
    with STRAVA_LOCKS_LOCK:
        lock = STRAVA_LOCKS.setdefault(email, threading.Lock())
    with lock:
        with database() as db:
            row = db.execute("SELECT tokens_json FROM strava_tokens WHERE email=?", (email,)).fetchone()
        tokens = json.loads(row[0]) if row else None
        if not tokens:
            raise ValueError("Autoriza Strava antes de sincronizar.")
        if tokens.get("expires_at", 0) <= time.time() + 60:
            client_id, secret = get_strava_credentials(email)
            tokens = exchange_token({"client_id": client_id, "client_secret": secret,
                                     "grant_type": "refresh_token", "refresh_token": tokens["refresh_token"]})
            persist_strava_tokens(email, tokens)
        return tokens["access_token"]
def activity_media(details, access):
    """Use only media returned to the connected athlete. Do not copy GPS or tokens."""
    info = details.get("photos") or {}
    primary = info.get("primary")
    expected = max(int(info.get("count") or 0), int(details.get("total_photo_count") or 0),
                   int(details.get("photo_count") or 0), int(bool(primary)))
    media, seen = [], set()
    def safe_url(value):
        if not isinstance(value, str) or not value.startswith("https://"):
            return ""
        host = urlparse(value).hostname or ""
        return value if host.endswith((".cloudfront.net", ".strava.com", ".stravausercontent.com", ".cdninstagram.com")) else ""

    def largest(urls):
        if not isinstance(urls, dict):
            return ""
        for key in sorted(urls, key=lambda x: int(x) if str(x).isdigit() else 0, reverse=True):
            link = safe_url(urls[key])
            if link:
                return link
        return ""

    def add(item):
        if not isinstance(item, dict):
            return
        photo = largest(item.get("urls")) or safe_url(item.get("url"))
        video = safe_url(item.get("video_url")) or largest(item.get("video_urls"))
        if photo.split("?")[0].lower().endswith((".mp4", ".mov", ".webm")):
            video, photo = photo, ""
        uid = item.get("unique_id") or item.get("id") or video or photo
        if not (photo or video) or uid in seen:
            return
        seen.add(uid)
        media.append({"photo":photo, "video":video, "caption":str(item.get("caption") or ""),
                      "preview":bool(not video and (item.get("video") or "video" in str(item.get("type")).lower()))})
    if expected:
        try:
            url = f"https://www.strava.com/api/v3/activities/{int(details['id'])}/photos"
            for page in range(1, (expected+99)//100+1):
                query = urlencode({"photo_sources":"true","size":1600,"page":page,"per_page":100})
                batch = request_json(url+"?"+query, headers={"Authorization":f"Bearer {access}"})
                if not isinstance(batch, list) or not batch:
                    break
                before = len(media)
                for item in batch:
                    add(item)
                if len(media) == before or len(media) >= expected:
                    break
        except (HTTPError, URLError, TimeoutError, ValueError):
            pass  # The activity details and primary image may still be available.
        if not media:
            add(primary)
    return {"items":media, "count":expected}


def normalize_activity(item):
    kind = item.get("sport_type") or item.get("type") or "Workout"
    if kind in {"Run", "TrailRun", "VirtualRun", "Treadmill"}:
        sport = "Run"
    elif kind in {"Ride", "VirtualRide", "EBikeRide", "GravelRide", "MountainBikeRide", "Handcycle"}:
        sport = "Ride"
    elif kind == "WeightTraining":
        sport = "Weight Training"
    elif kind in {"Walk", "Hike", "AlpineSki", "BackcountrySki", "NordicSki", "RollerSki", "Snowboard", "Snowshoe"}:
        sport = {"AlpineSki": "Alpine Ski", "BackcountrySki": "Alpine Ski", "NordicSki": "Alpine Ski", "RollerSki": "Alpine Ski"}.get(kind, kind)
    else:
        sport = "Workout"
    moving = int(item.get("moving_time") or 0)
    elapsed = int(item.get("elapsed_time") or moving)
    distance_m = float(item.get("distance") or 0)
    distance_km = distance_m / 1000
    speed = item.get("average_speed")
    start = item.get("start_date_local") or item.get("start_date") or ""
    start_utc = item.get("start_date") or ""
    try:
        start_epoch = int(calendar.timegm(time.strptime(start_utc, "%Y-%m-%dT%H:%M:%SZ")))
    except (TypeError, ValueError, OverflowError):
        start_epoch = 0
    return {
        "strava_id": str(item.get("id", "")),
        "strava_sport_type": kind,
        "summary_polyline": (item.get("map") or {}).get("summary_polyline") or "",
        "source": "Strava",
        "sport": sport,
        "date": start,
        "start_epoch": start_epoch,
        "name": item.get("name") or "Actividad de Strava",
        "description": item.get("description") or "",
        "distance_km": round(distance_km, 3),
        "moving_s": moving,
        "elapsed_s": elapsed,
        "moving_min": moving / 60,
        "elapsed_min": elapsed / 60,
        "elevation_m": round(float(item.get("total_elevation_gain") or 0), 1),
        "calories": round(float(item.get("calories") or 0)),
        "avg_hr": item.get("average_heartrate"),
        "max_hr": item.get("max_heartrate"),
        "avg_cadence": item.get("average_cadence"),
        "max_cadence": None,
        "avg_speed_mps": speed,
        "avg_pace_min_km": (60 / (speed * 3.6)) if sport == "Run" and speed else None,
        "avg_power_w": item.get("average_watts"),
        "relative_effort": None,
        "training_load": None,
        "sample_count": 0,
        "samples": [],
    }


def shared_key(key, email):
    return key in SHARED_KEYS or key == f"athleteProfilePhotoV1:{email}"


class Handler(BaseHTTPRequestHandler):
    server_version = "AthleteOS"

    def setup(self):
        super().setup()
        self.connection.settimeout(20)

    def log_message(self, fmt, *args):
        # No request body, cookies, credentials, query strings or email addresses in logs.
        print(f"ATHLETE OS {self.command} {self.path.split('?')[0]}", flush=True)

    def security_headers(self):
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "same-origin")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
        if self.request_origin().startswith("https://"):
            self.send_header("Strict-Transport-Security", "max-age=31536000")

    def send_json(self, status, value, headers=None):
        body = json.dumps(value, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.security_headers()
        for name, value in (headers or {}).items():
            self.send_header(name, value)
        self.end_headers()
        try:
            self.wfile.write(body)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def session_hash(self):
        try:
            morsel = SimpleCookie(self.headers.get("Cookie", "")).get(SESSION_COOKIE)
            return digest_token(morsel.value) if morsel and re.fullmatch(r"[A-Za-z0-9_-]{40,64}", morsel.value) else None
        except Exception:
            return None

    def authenticated_email(self):
        with database() as db:
            row = db.execute("SELECT email FROM sessions WHERE token_hash=? AND expires_at>?", (self.session_hash(), int(time.time()))).fetchone()
        return row[0] if row else None

    def account_scope_matches(self, email, required=False):
        supplied = self.headers.get("X-Athlete-Account")
        if not supplied and not required:
            return True
        if not email or not supplied or not hmac.compare_digest(supplied.strip().lower(), email):
            self.send_json(409, {"error": "La cuenta abierta ha cambiado en otra pestaña. Recarga antes de continuar.", "code": "account_changed"})
            return False
        return True

    def create_session(self, email):
        token = secrets.token_urlsafe(32)
        with database() as db:
            db.execute("DELETE FROM sessions WHERE expires_at<=?", (int(time.time()),))
            db.execute("INSERT INTO sessions VALUES (?,?,?)", (digest_token(token), email, int(time.time()) + SESSION_SECONDS))
        return token

    def read_json(self, maximum=8192):
        if self.headers.get_content_type() != "application/json":
            raise ValueError("Envía la solicitud en formato JSON.")
        if self.headers.get("Transfer-Encoding"):
            raise ValueError("Formato de solicitud no admitido.")
        length = int(self.headers.get("Content-Length", "0"))
        if not 0 <= length <= maximum:
            raise ValueError("La solicitud es demasiado grande.")
        payload = json.loads(self.rfile.read(length).decode("utf-8")) if length else {}
        if not isinstance(payload, dict):
            raise ValueError("La solicitud debe ser un objeto JSON.")
        return payload

    def client_ip(self):
        if TRUST_PROXY:
            # The edge proxy appends the connecting address; ignore spoofable leftmost values.
            forwarded = self.headers.get("X-Forwarded-For", "").split(",")[-1].strip()
            try:
                return str(ipaddress.ip_address(forwarded))
            except ValueError:
                pass
        return self.client_address[0]

    def trusted_proxy(self):
        try:
            return TRUST_PROXY and ipaddress.ip_address(self.client_address[0]).is_loopback
        except ValueError:
            return False

    def request_origin(self):
        if PUBLIC_ORIGIN:
            return PUBLIC_ORIGIN
        if self.trusted_proxy():
            host = self.headers.get("X-Forwarded-Host", self.headers.get("Host", "")).split(",")[0].strip()
            proto = self.headers.get("X-Forwarded-Proto", "").split(",")[0].strip()
            if proto == "https" and re.fullmatch(r"[a-zA-Z0-9.-]+\.ts\.net(?::443)?", host):
                return "https://" + host.lower()
        return f"http://localhost:{PORT}"

    def valid_origin(self):
        origin = self.headers.get("Origin")
        if self.headers.get("Sec-Fetch-Site") == "cross-site":
            return False
        if not origin:
            return True  # Non-browser clients still require authentication and JSON.
        allowed = {self.request_origin()}
        if not PUBLIC_ORIGIN:
            allowed.update({f"http://localhost:{PORT}", f"http://127.0.0.1:{PORT}"})
        return origin in allowed

    def session_cookie(self, token, max_age=SESSION_SECONDS):
        secure = "; Secure" if self.request_origin().startswith("https://") else ""
        return f"{SESSION_COOKIE}={token}; HttpOnly; SameSite=Lax; Path=/; Max-Age={max_age}{secure}"

    def redirect(self, target):
        self.send_response(303)
        self.send_header("Location", target)
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", "0")
        self.security_headers()
        self.end_headers()

    def do_GET(self):
        try:
            self.handle_get()
        except sqlite3.Error:
            self.send_json(503, {"error": "Los datos no están disponibles temporalmente. Inténtalo de nuevo."})
        except (ValueError, UnicodeError) as exc:
            self.send_json(400, {"error": str(exc)})
        except (BrokenPipeError, ConnectionResetError, TimeoutError):
            self.close_connection = True
        except Exception as exc:
            print(f"ATHLETE OS request failed: {type(exc).__name__}", flush=True)
            self.send_json(500, {"error": "No se pudo completar la solicitud. Vuelve a intentarlo."})

    def handle_get(self):
        url = urlparse(self.path)
        if url.path == "/api/internal/weekly-plan":
            secret=os.environ.get("WEEKLY_PLAN_SECRET","")
            if len(secret)<32 or not hmac.compare_digest(self.headers.get("Authorization", ""), "Bearer "+secret):
                self.send_json(403,{"error":"Acceso no autorizado."});return
            now=datetime.datetime.now(MADRID)
            if now.weekday()!=6 or now.hour!=0:
                self.send_json(200,{"generated":0,"reason":"outside_schedule"});return
            with database() as db: accounts=db.execute("SELECT email FROM accounts").fetchall()
            for row in accounts: ensure_weekly_plan(row[0],target_week(now))
            self.send_json(200,{"generated":len(accounts)});return
        if url.path == "/api/health":
            with database() as db:
                db.execute("SELECT 1 FROM accounts LIMIT 1").fetchone()
            self.send_json(200, {"ready": True})
            return
        if url.path == "/api/auth/status":
            email = self.authenticated_email()
            self.send_json(200, {"has_account": True, "registration_available": REGISTRATION_MODE != "closed",
                                 "registration_requires_invite": REGISTRATION_MODE == "invite", "authenticated": bool(email),
                                 "email": email or "", "storage_scope": digest_token(email)[:24] if email else ""})
            return
        if url.path == "/oauth/callback":
            self.oauth_callback(parse_qs(url.query))
            return
        if url.path.startswith("/api/"):
            email = self.authenticated_email()
            if not email:
                self.send_json(401, {"error": "Tu sesión ha caducado. Inicia sesión de nuevo.", "code": "session_required"})
                return
            if not self.account_scope_matches(email):
                return
            if url.path == "/api/training/reviews":
                with database() as db: reviews=sports_review.list_reviews(db,email)
                self.send_json(200,{"reviews":reviews});return
            if url.path == "/api/training/program":
                now=datetime.datetime.now(MADRID)
                monday=now.date()-datetime.timedelta(days=now.weekday())
                with database() as db:
                    row=db.execute("SELECT state_json FROM app_state WHERE email=?",(email,)).fetchone()
                    stored=db.execute("SELECT week,plan_json FROM weekly_plans WHERE email=?",(email,)).fetchall()
                state=json.loads(row[0]) if row else {}
                from weekly_planner import decode
                goals=decode(state,'athleteGoalsV1',{})
                try: race=datetime.date.fromisoformat(goals.get('date',''))
                except (ValueError,TypeError,AttributeError): race=monday
                try: horizon=datetime.date.fromisoformat(goals.get('hybrid',{}).get('half_date') or '')
                except (ValueError,TypeError,AttributeError): horizon=race+datetime.timedelta(weeks=5)
                try: start=datetime.date.fromisoformat(goals.get('hybrid',{}).get('start') or '')
                except (ValueError,TypeError,AttributeError): start=monday
                first=min(monday,start-datetime.timedelta(days=start.weekday()))
                first=max(first,monday-datetime.timedelta(weeks=12))
                weeks=max(1,min(40,(horizon-first).days//7+1))
                saved={r[0]:json.loads(r[1]) for r in stored}
                # The weekly endpoint already maintains the saved plan. A preview must
                # not repeat its transaction or re-read the large activity state.
                for key in ('athleteLocalActivitiesV1','athleteActivityNotes','athleteGoalsV1','athleteTrainingOverridesV1'):
                    if key in state:state[key]=decode(state,key,{} if key!='athleteLocalActivitiesV1' else [])
                from hybrid_program import project_week
                previews=[]
                for i in range(weeks):
                    week=first+datetime.timedelta(weeks=i)
                    base=saved.get(week.isoformat()) if week<=monday else None
                    base=base or generate_week(state,week,now)
                    previews.append(project_week(base,state,now.date(),decode))
                self.send_json(200,{"weeks":previews,"preview":True,"note":"Plan de referencia durante la semana; al cerrarla se muestran los ajustes guardados. Las semanas futuras son propuestas según tu actividad y sensaciones."});return
            if url.path == "/api/training/week":
                now=datetime.datetime.now(MADRID)
                current=now.date()-datetime.timedelta(days=now.weekday())
                upcoming=target_week(now)
                self.send_json(200,{"current":ensure_weekly_plan(email,current),"next":ensure_weekly_plan(email,upcoming) if upcoming!=current else None,"scheduler_configured":bool(os.environ.get("WEEKLY_PLAN_SECRET"))})
                return
            if url.path == "/api/activity-revision":
                with database() as db:
                    row = db.execute("SELECT revision FROM app_state WHERE email=?", (email,)).fetchone()
                self.send_json(200, {"revision": row[0] if row else 0})
                return
            if url.path == "/api/app-state":
                with database() as db:
                    row = db.execute("SELECT state_json,updated_at,revision FROM app_state WHERE email=?", (email,)).fetchone()
                self.send_json(200, {"state": json.loads(row[0]) if row else {}, "updated_at": row[1] if row else 0, "revision": row[2] if row else 0})
                return
            if url.path == "/api/strava/status":
                client_id, secret = get_strava_credentials(email)
                with database() as db:
                    connected = bool(db.execute("SELECT 1 FROM strava_tokens WHERE email=?", (email,)).fetchone())
                self.send_json(200, {"ready": True, "configured": bool(client_id and secret), "connected": connected,
                                     "client_id": client_id, "secret_saved": bool(secret), "in_app_credentials": True})
                return
            if url.path == "/api/strava/weeks":
                self.strava_weeks(email)
                return
            if url.path == "/api/strava/connect":
                self.oauth_connect(email)
                return
            if url.path == "/api/strava/activity-match" or re.fullmatch(r"/api/strava/activity/\d+/streams", url.path):
                self.strava_read(email, url)
                return
            self.send_json(404, {"error": "No se encontró esta función."})
            return
        static_files = {"/offline.html": ("offline.html", "text/html; charset=utf-8"), "/": ("index.html", "text/html; charset=utf-8"), "/index.html": ("index.html", "text/html; charset=utf-8"),
                        "/manifest.webmanifest": ("manifest.webmanifest", "application/manifest+json"),
                        "/athlete-os-strava-icon.png": ("athlete-os-strava-icon.png", "image/png"),
                        "/STRAVA_SETUP.md": ("STRAVA_SETUP.md", "text/markdown; charset=utf-8")}
        # Runtime modules are first-party source assets, never arbitrary file paths.
        for filename in ("account-runtime.js", "product-ui.js", "product-ui.css", "mobile-runtime.js", "mobile-worker.js", "sports-review-ui.js", "hybrid-ui.js"):
            static_files["/" + filename] = (filename, "text/css" if filename.endswith(".css") else "text/javascript; charset=utf-8")
        if url.path not in static_files or not (ROOT / static_files[url.path][0]).is_file():
            self.send_json(404, {"error": "No se encontró esta página."})
            return
        filename, content_type = static_files[url.path]
        body = (ROOT / filename).read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store" if filename.endswith(".html") else "no-cache")
        self.security_headers()
        self.end_headers()
        self.wfile.write(body)

    def oauth_connect(self, email):
        client_id, secret = get_strava_credentials(email)
        if not client_id or not secret:
            self.send_json(409, {"error": "Guarda primero tus credenciales de Strava."})
            return
        state = secrets.token_urlsafe(32)
        callback = self.request_origin() + "/oauth/callback"
        with database() as db:
            db.execute("DELETE FROM oauth_requests WHERE expires_at<=? OR session_hash=?", (int(time.time()), self.session_hash()))
            db.execute("INSERT INTO oauth_requests VALUES (?,?,?,?,?)", (digest_token(state), email, self.session_hash(), callback, int(time.time()) + 600))
        query = urlencode({"client_id": client_id, "response_type": "code", "redirect_uri": callback,
                           "approval_prompt": "auto", "scope": "read,activity:read_all", "state": state})
        self.redirect("https://www.strava.com/oauth/authorize?" + query)

    def oauth_callback(self, args):
        email = self.authenticated_email()
        state, code = args.get("state", [""])[0], args.get("code", [""])[0]
        with database() as db:
            row = db.execute("SELECT redirect_uri FROM oauth_requests WHERE state_hash=? AND email=? AND session_hash=? AND expires_at>?",
                             (digest_token(state), email, self.session_hash(), int(time.time()))).fetchone()
            if row:
                db.execute("DELETE FROM oauth_requests WHERE state_hash=?", (digest_token(state),))
        if not row:
            self.send_json(400, {"error": "Esta autorización no pertenece a tu sesión o ha caducado. Vuelve a conectar Strava."})
            return
        if args.get("error"):
            self.redirect("/?strava=denied")
            return
        if not code:
            self.send_json(400, {"error": "Strava no devolvió el código de autorización."})
            return
        try:
            client_id, secret = get_strava_credentials(email)
            tokens = exchange_token({"client_id": client_id, "client_secret": secret, "code": code,
                                     "grant_type": "authorization_code", "redirect_uri": row[0]})
            if not tokens.get("access_token") or not tokens.get("refresh_token"):
                raise ValueError("Invalid tokens")
            persist_strava_tokens(email, tokens)
            self.redirect("/?strava=connected")
        except Exception:
            self.redirect("/?strava=error")

    def strava_weeks(self, email):
        """Reconcile calendar presence only; never import or remove activity records."""
        try:
            access = ensure_access_token(email)
            weeks, started = set(), time.monotonic()
            for page in range(1, 21):
                if time.monotonic() - started > 45:
                    raise ValueError("No se pudo completar la revisión de la racha. Vuelve a intentarlo.")
                query = urlencode({"page": page, "per_page": 200})
                rows = request_json(f"https://www.strava.com/api/v3/athlete/activities?{query}", headers={"Authorization": f"Bearer {access}"})
                if not isinstance(rows, list):
                    raise ValueError("No se pudo leer el calendario de Strava.")
                for row in rows:
                    value = str(row.get("start_date_local") or row.get("start_date") or "")[:10]
                    try:
                        day = datetime.date.fromisoformat(value)
                    except ValueError:
                        continue
                    weeks.add((day - datetime.timedelta(days=day.weekday())).isoformat())
                if len(rows) < 200:
                    self.send_json(200, {"weeks": sorted(weeks), "checked_at": int(time.time()), "source": "Strava"})
                    return
            raise ValueError("El calendario es demasiado grande para completar la revisión de una vez.")
        except (HTTPError, URLError, TimeoutError, ValueError) as exc:
            self.strava_error(email, exc)

    def strava_read(self, email, url):
        try:
            access = ensure_access_token(email)
            if url.path == "/api/strava/activity-match":
                if parse_qs(url.query).get("review")==["ride-records"]:
                    after=max(0,int(parse_qs(url.query).get("after",["0"])[0]))
                    rides={}
                    for page in range(1,21):
                        query=urlencode({"after":after,"page":page,"per_page":200})
                        rows=request_json(f"https://www.strava.com/api/v3/athlete/activities?{query}", headers={"Authorization": f"Bearer {access}"})
                        if not isinstance(rows,list):raise ValueError("No se pudo leer el calendario.")
                        for row in rows:
                            a=normalize_activity(row)
                            if a["sport"]=="Ride":
                                rides[a["strava_id"]]={k:a[k] for k in ("date","strava_id","distance_km","moving_s")}
                        if len(rows)<200:
                            self.send_json(200,{"rides":list(rides.values())})
                            return
                    raise ValueError("Historial demasiado extenso para una sola revisión.")
                if parse_qs(url.query).get("review")==["ride-gps"]:
                    rides=[]
                    for page in range(1,6):
                        query=urlencode({"after":int(time.time())-366*86400,"page":page,"per_page":200})
                        rows=request_json(f"https://www.strava.com/api/v3/athlete/activities?{query}", headers={"Authorization": f"Bearer {access}"})
                        if not isinstance(rows,list):raise ValueError("No se pudo leer el calendario.")
                        for row in rows:
                            if row.get("trainer") or "virtual" in str(row.get("sport_type")).lower():continue
                            if not (row.get("map") or {}).get("summary_polyline") and not row.get("start_latlng"):continue
                            a=normalize_activity(row)
                            if a["sport"]=="Ride":
                                rides.append({k:a[k] for k in ("date","strava_id","distance_km","moving_s")})
                        if len(rows)<200:break
                    self.send_json(200,{"rides":rides})
                    return
                self.match_activity(access, parse_qs(url.query))
            else:
                activity_id = url.path.split("/")[-2]
                if parse_qs(url.query).get("review")==["ride-records"]:
                    query=urlencode({"keys":"time,distance","key_by_type":"true"})
                    streams=request_json(f"https://www.strava.com/api/v3/activities/{activity_id}/streams?{query}",headers={"Authorization":f"Bearer {access}"})
                    if not isinstance(streams,dict):raise ValueError("Formato de parciales desconocido.")
                    times=streams.get("time",{}).get("data",[])
                    meters=streams.get("distance",{}).get("data",[])
                    self.send_json(200,{"samples":list(zip(times,meters)) if len(times)==len(meters) else []})
                    return
                query = urlencode({"keys": "time,heartrate,cadence,distance,altitude,velocity_smooth,watts,latlng", "key_by_type": "true"})
                details = request_json(f"https://www.strava.com/api/v3/activities/{activity_id}", headers={"Authorization": f"Bearer {access}"})
                result = {"summary":normalize_activity(details), "media":activity_media(details, access)}
                if parse_qs(url.query).get("review")==["details"]:
                    self.send_json(200, result)
                    return
                try:
                    streams = request_json(f"https://www.strava.com/api/v3/activities/{activity_id}/streams?{query}", headers={"Authorization": f"Bearer {access}"})
                except (HTTPError, URLError, TimeoutError, ValueError) as exc:
                    if getattr(exc, "code", None) != 404:
                        result["stream_error"] = True
                    streams = {}
                def values(name):
                    value = streams.get(name, {}) if isinstance(streams, dict) else next((x for x in streams if x.get("type") == name), {})
                    return value.get("data", []) if isinstance(value, dict) else []
                times = values("time")
                vectors = [values(key) for key in ("distance", "altitude", "heartrate", "cadence", "velocity_smooth", "watts")]
                indices = [round(i * (len(times) - 1) / 5999) for i in range(6000)] if len(times) > 6000 else range(len(times))
                samples = [[times[i]] + [v[i] if i < len(v) else None for v in vectors] for i in indices]
                route = [point[:2] for point in values("latlng") if isinstance(point, list) and len(point) >= 2 and all(isinstance(v, (float, int)) for v in point[:2]) and -90 <= point[0] <= 90 and -180 <= point[1] <= 180]
                if len(route) > 3000:
                    route = [route[round(i * (len(route) - 1) / 2999)] for i in range(3000)]
                self.send_json(200, {**result, "samples": samples, "sample_count": len(samples), "route": route})
        except (HTTPError, URLError, TimeoutError, ValueError) as exc:
            self.strava_error(email, exc)

    def match_activity(self, access, args):
        date = args.get("date", [""])[0][:19]
        target_epoch = calendar.timegm(time.strptime(date, "%Y-%m-%dT%H:%M:%S"))
        sport = args.get("sport", [""])[0]
        distance = float(args.get("distance_km", ["0"])[0] or 0)
        moving = float(args.get("moving_s", ["0"])[0] or 0)
        query = urlencode({"after": target_epoch - 172800, "before": target_epoch + 172800, "per_page": 100})
        candidates = request_json(f"https://www.strava.com/api/v3/athlete/activities?{query}", headers={"Authorization": f"Bearer {access}"})
        matches = []
        for item in candidates if isinstance(candidates, list) else []:
            activity = normalize_activity(item)
            dt, mt = max(.3, distance * .025), max(180, moving * .05)
            if activity["sport"] != sport or (distance and abs(activity["distance_km"] - distance) > dt) or (moving and abs(activity["moving_s"] - moving) > mt):
                continue
            delta = abs(calendar.timegm(time.strptime(activity["date"][:19], "%Y-%m-%dT%H:%M:%S")) - target_epoch)
            if delta <= 172800:
                matches.append((abs(activity["distance_km"] - distance) / dt + abs(activity["moving_s"] - moving) / mt + delta / 172800, activity))
        if not matches:
            self.send_json(404, {"error": "No encontramos una actividad que coincida con esta sesión."})
        else:
            self.send_json(200, {"activity": min(matches, key=lambda item: item[0])[1]})

    def strava_error(self, email, exc):
        if isinstance(exc, HTTPError):
            if exc.code == 401:
                persist_strava_tokens(email, None)
                self.send_json(409, {"error": "Strava necesita una nueva autorización. Conecta Strava desde tu perfil.", "code": "strava_reauthorize"})
            elif exc.code == 429:
                self.send_json(429, {"error": "Strava ha limitado las consultas. Inténtalo más tarde."}, {"Retry-After": "900"})
            elif exc.code == 404:
                self.send_json(404, {"error": "Strava no ofrece datos para esta actividad."})
            else:
                self.send_json(502, {"error": "Strava no pudo completar la solicitud. Inténtalo de nuevo."})
        elif isinstance(exc, ValueError):
            self.send_json(400, {"error": str(exc)})
        else:
            self.send_json(502, {"error": "No se pudo contactar con Strava. Tu sesión de ATHLETE OS sigue activa."})

    def do_POST(self):
        try:
            if not self.valid_origin():
                self.send_json(403, {"error": "Abre esta acción desde ATHLETE OS."})
                return
            self.handle_post()
        except (ValueError, UnicodeError) as exc:
            self.send_json(400, {"error": str(exc) or "La solicitud no tiene un formato válido."})
        except sqlite3.Error:
            self.send_json(503, {"error": "No se pudieron guardar los datos. Inténtalo de nuevo."})
        except (BrokenPipeError, ConnectionResetError, TimeoutError):
            self.close_connection = True
        except Exception as exc:
            print(f"ATHLETE OS request failed: {type(exc).__name__}", flush=True)
            self.send_json(500, {"error": "No se pudo completar la solicitud. Vuelve a intentarlo."})

    def handle_post(self):
        path = urlparse(self.path).path
        if path in {"/api/auth/login", "/api/auth/register"}:
            self.authenticate(path.endswith("register"))
            return
        email = self.authenticated_email()
        if not email:
            self.send_json(401, {"error": "Tu sesión ha caducado. Inicia sesión de nuevo.", "code": "session_required"})
            return
        if not self.account_scope_matches(email, required=True):
            return
        if path == "/api/auth/logout":
            with database() as db:
                db.execute("DELETE FROM sessions WHERE token_hash=?", (self.session_hash(),))
            self.send_json(200, {"authenticated": False}, {"Set-Cookie": self.session_cookie("", 0)})
            return
        if path.startswith("/api/training/review/"):
            payload=self.read_json(250000)
            action=path.rsplit("/",1)[-1]
            now=datetime.datetime.now(MADRID)
            base=ensure_weekly_plan(email,now.date()-datetime.timedelta(days=now.weekday())) if action=="export" else None
            try:
                with database() as db:
                    db.execute("BEGIN IMMEDIATE")
                    if action=="export": result=sports_review.snapshot(db,email,base)
                    elif action=="stage":
                        raw=payload.get("proposal_json")
                        if not isinstance(raw,str): raise ValueError("Importa un archivo JSON de propuesta.")
                        proposal=json.loads(raw,object_pairs_hook=unique,parse_constant=lambda x: (_ for _ in ()).throw(ValueError("Número no válido.")))
                        result=sports_review.stage(db,email,proposal)
                    elif action in {"approve","reject","undo"}: result=sports_review.transition(db,email,str(payload.get("id", "")),action,payload.get("approval_sha256"))
                    else: raise ValueError("Acción no disponible.")
                self.send_json(200,result)
            except sports_review.Conflict as exc:self.send_json(409,{"error":str(exc),"code":"review_conflict"})
            return
        if path == "/api/app-state":
            self.save_state(email)
            return
        if path.startswith("/api/strava/"):
            self.strava_post(email, path)
            return
        self.send_json(404, {"error": "No se encontró esta función."})

    def authenticate(self, registering):
        payload = self.read_json()
        email, password = str(payload.get("email") or "").strip().lower(), str(payload.get("password") or "")
        if len(email) > 254 or not re.fullmatch(r"[^@\s]{1,64}@[^@\s.]+(?:\.[^@\s.]+)+", email):
            raise ValueError("Escribe un correo electrónico válido.")
        if len(password) > 1024:
            raise ValueError("La contraseña es demasiado larga.")
        retry = rate_limit((self.client_ip(), "auth"), limit=30)
        retry = retry or rate_limit((digest_token(email), "account"), limit=12)
        if retry:
            self.send_json(429, {"error": "Demasiados intentos. Espera unos minutos y vuelve a intentarlo.", "retry_after": retry}, {"Retry-After": str(retry)})
            return
        if registering:
            if REGISTRATION_MODE == "closed":
                self.send_json(403, {"error": "El registro está cerrado. Usa una cuenta existente.", "code": "registration_closed"})
                return
            if REGISTRATION_MODE == "invite" and not hmac.compare_digest(str(payload.get("invitation_code") or ""), REGISTRATION_CODE):
                self.send_json(403, {"error": "Introduce un código de invitación válido para crear tu cuenta.", "code": "invitation_required"})
                return
            if len(password) < 8:
                raise ValueError("La contraseña debe tener al menos 8 caracteres.")
            hashed = make_password_hash(password)
            try:
                with database() as db:
                    db.execute("INSERT INTO accounts VALUES (?,?,?)", (email, hashed, int(time.time())))
            except sqlite3.IntegrityError:
                self.send_json(409, {"error": "Ya existe una cuenta con ese correo. Inicia sesión."})
                return
        else:
            with database() as db:
                row = db.execute("SELECT password_hash FROM accounts WHERE email=?", (email,)).fetchone()
            valid = verify_password(password, row[0] if row else DUMMY_PASSWORD_HASH)
            if not row or not valid:
                self.send_json(401, {"error": "El correo o la contraseña no coinciden.", "code": "invalid_credentials"})
                return
        # Renew old hashes after a successful login without changing the user's password.
        if not registering and not row[0].startswith(str(AUTH_ITERATIONS) + "$"):
            with database() as db:
                db.execute("UPDATE accounts SET password_hash=? WHERE email=?", (make_password_hash(password), email))
        token = self.create_session(email)
        with RATE_LIMIT_LOCK:
            RATE_LIMITS.pop((digest_token(email), "account"), None)
        queued = registering and bool(os.environ.get("ATHLETEOS_SMTP_HOST") and os.environ.get("ATHLETEOS_SMTP_FROM"))
        if queued:
            threading.Thread(target=send_welcome_email, args=(email,), daemon=True).start()
        self.send_json(201 if registering else 200, {"authenticated": True, "email": email, "storage_scope": digest_token(email)[:24],
                       "welcome_email_sent": False, "welcome_email_queued": queued}, {"Set-Cookie": self.session_cookie(token)})

    def save_state(self, email):
        payload = self.read_json(MAX_STATE_BYTES + 1024 * 1024)
        patch, deleted = payload.get("state", {}), payload.get("deleted_keys", [])
        if not isinstance(patch, dict) or len(patch) > 80 or not isinstance(deleted, list) or len(deleted) > 80:
            raise ValueError("El estado compartido no tiene un formato válido.")
        for key, value in patch.items():
            if not isinstance(key, str) or not shared_key(key, email) or not isinstance(value, str):
                raise ValueError("El estado contiene un dato no válido para esta cuenta.")
        if any(not isinstance(key, str) or not shared_key(key, email) for key in deleted):
            raise ValueError("No se pueden borrar esos datos de esta cuenta.")
        with database() as db:
            db.execute("BEGIN IMMEDIATE")
            row = db.execute("SELECT state_json,revision FROM app_state WHERE email=?", (email,)).fetchone()
            current, revision = (json.loads(row[0]), row[1]) if row else ({}, 0)
            expected = payload.get("base_revision", payload.get("expected_revision"))
            if expected is not None and (not isinstance(expected, int) or isinstance(expected, bool) or expected < 0):
                raise ValueError("La versión de los datos no es válida.")
            if expected is not None and expected != revision:
                self.send_json(409, {"error": "Tus datos han cambiado en otro dispositivo. Recárgalos antes de guardar.", "revision": revision, "code": "state_conflict"})
                return
            current.update(patch)
            for key in deleted:
                current.pop(key, None)
            serialized = json.dumps(current, ensure_ascii=False, separators=(",", ":"))
            if len(serialized.encode("utf-8")) > MAX_STATE_BYTES:
                raise ValueError("Los datos guardados superan el espacio permitido.")
            revision += 1
            db.execute("INSERT INTO app_state VALUES (?,?,?,?) ON CONFLICT(email) DO UPDATE SET state_json=excluded.state_json,updated_at=excluded.updated_at,revision=excluded.revision", (email, serialized, int(time.time()), revision))
        self.send_json(200, {"saved": True, "revision": revision})

    def strava_post(self, email, path):
        client_id, secret = get_strava_credentials(email)
        if path == "/api/strava/credentials/reveal":
            if not secret:
                self.send_json(404, {"error": "No hay un Client Secret guardado en esta cuenta."})
            else:
                self.send_json(200, {"client_secret": secret})
            return
        if path in {"/api/strava/config/remove", "/api/strava/disconnect"}:
            with database() as db:
                if path.endswith("remove"):
                    db.execute("DELETE FROM strava_credentials WHERE email=?", (email,))
                    client_id, secret = "", ""
                db.execute("DELETE FROM strava_tokens WHERE email=?", (email,))
                db.execute("DELETE FROM oauth_requests WHERE email=?", (email,))
            self.send_json(200, {"configured": bool(client_id and secret), "connected": False})
            return
        if path == "/api/strava/config":
            payload = self.read_json()
            new_id, new_secret = str(payload.get("client_id") or "").strip(), str(payload.get("client_secret") or "").strip()
            if not new_id.isdigit() or len(new_id) > 32 or len(new_secret) > 512:
                raise ValueError("Revisa el Client ID y el Client Secret de Strava.")
            if not new_secret and new_id == client_id:
                new_secret = secret
            if not new_secret:
                raise ValueError("Escribe el Client Secret de esta aplicación de Strava.")
            with database() as db:
                db.execute("INSERT INTO strava_credentials VALUES (?,?,?) ON CONFLICT(email) DO UPDATE SET client_id=excluded.client_id,client_secret=excluded.client_secret", (email, new_id, new_secret))
                if (new_id, new_secret) != (client_id, secret):
                    db.execute("DELETE FROM strava_tokens WHERE email=?", (email,))
                    db.execute("DELETE FROM oauth_requests WHERE email=?", (email,))
            self.send_json(200, {"configured": True, "client_id": new_id, "secret_saved": True})
            return
        if path != "/api/strava/sync":
            self.send_json(404, {"error": "No se encontró esta función."})
            return
        payload = self.read_json()
        after = int(payload.get("after") or 0)
        if not 0 <= after <= int(time.time()):
            raise ValueError("La fecha de sincronización no es válida.")
        try:
            access = ensure_access_token(email)
            activities, started = [], time.monotonic()
            for page in range(1, 21):
                if time.monotonic() - started > 45:
                    raise ValueError("La sincronización está tardando demasiado. Vuelve a intentarlo con un periodo más reciente.")
                query = urlencode({"page": page, "per_page": 200, "after": after})
                result = request_json(f"https://www.strava.com/api/v3/athlete/activities?{query}", headers={"Authorization": f"Bearer {access}"})
                if not isinstance(result, list):
                    raise ValueError("Strava devolvió una respuesta no válida. Inténtalo de nuevo.")
                activities.extend(normalize_activity(item) for item in result)
                if len(result) < 200:
                    self.send_json(200, {"activities": activities, "count": len(activities)})
                    return
            raise ValueError("Hay demasiadas actividades en este periodo. Importa una copia o sincroniza un periodo más reciente.")
        except (HTTPError, URLError, TimeoutError, ValueError) as exc:
            self.strava_error(email, exc)


class AppServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True
    request_queue_size = 32

    def __init__(self, *args, **kwargs):
        self.request_slots = threading.BoundedSemaphore(MAX_REQUEST_THREADS)
        super().__init__(*args, **kwargs)

    def process_request(self, request, client_address):
        if not self.request_slots.acquire(blocking=False):
            self.shutdown_request(request)
            return
        try:
            super().process_request(request, client_address)
        except Exception:
            self.request_slots.release()
            raise

    def process_request_thread(self, request, client_address):
        try:
            super().process_request_thread(request, client_address)
        finally:
            self.request_slots.release()


if __name__ == "__main__":
    os.umask(0o077)
    init_auth_db()
    print(f"ATHLETE OS listening on {HOST}:{PORT}", flush=True)
    AppServer((HOST, PORT), Handler).serve_forever()
