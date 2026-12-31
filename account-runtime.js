/* Account-scoped storage, recoverable saves and resilient sign-in for ATHLETE OS. */
(function () {
  'use strict';
  const SHARED_KEYS = new Set([
    'athleteActivityCalendarYearV1', 'athleteActivityNotes', 'athleteDeletedActivitiesV1',
    'athleteGlobeOriginSpainV1', 'athleteHrMax', 'athleteLocalActivitiesV1',
    'athleteStravaActivityMatchesV1', 'athleteStravaActivitySummariesV1',
    'athleteStravaStreamsV1', 'athleteStravaSyncAfterV1', 'athleteStravaSyncLogV1',
    'athleteTrainingChatV1', 'athleteTrainingLongRideDayV1', 'athleteTrainingOverridesV1',
    'athleteTrainingViewV1', 'athleteWeeklyStreakV1', 'athleteGoalsV1'
  ]);
  const isSharedKey = key => SHARED_KEYS.has(String(key)) || String(key).startsWith('athleteProfilePhotoV1:');
  // A compact change detector for local recovery metadata, not an authentication hash.
  function signature(value) {
    if (value === null || value === undefined) return 'missing';
    let a = 2166136261, b = 5381;
    for (let i = 0; i < value.length; i++) { a = Math.imul(a ^ value.charCodeAt(i), 16777619); b = Math.imul(b, 33) ^ value.charCodeAt(i); }
    return `${value.length}:${a >>> 0}:${b >>> 0}`;
  }
  const conflictError = () => Object.assign(new Error('Hay cambios en otro dispositivo sobre los mismos datos. Tus cambios siguen aquí: puedes descargar una copia antes de usar los datos del servidor.'), { status: 409, code: 'state_conflict' });

  class StateSync {
    constructor(request, apply, notify = () => {}) {
      this.request = request; this.apply = apply; this.notify = notify;
      this.ready = false; this.revision = 0; this.baseline = {};
      this.dirty = new Map(); this.serial = 0; this.running = null;
      this.inFlight = new Set(); this.conflicted = false;
    }
    async load() {
      if (this.dirty.size) throw new Error('Guarda o descarga los cambios pendientes antes de recargar.');
      this.ready = false;
      const data = await this.request('/api/app-state');
      if (!data.state || typeof data.state !== 'object' || Array.isArray(data.state)) throw new Error('No se han podido leer los datos de tu cuenta. Vuelve a intentarlo.');
      const clean = {};
      for (const [key, value] of Object.entries(data.state)) if (isSharedKey(key) && typeof value === 'string') clean[key] = value;
      this.apply(clean); this.baseline = clean; this.revision = Number(data.revision) || 0;
      this.conflicted = false; this.ready = true; this.notify('saved');
      return clean;
    }
    change(key, value) {
      if (!this.ready || !isSharedKey(key)) return;
      if (value === (this.baseline[key] ?? null) && !this.inFlight.has(key)) this.dirty.delete(key);
      else this.dirty.set(key, { value, serial: ++this.serial, base: signature(this.baseline[key]) });
      this.notify('dirty');
    }
    draft() {
      return [...this.dirty].map(([key, entry]) => ({ key, value: entry.value, base: entry.base }));
    }
    restore(entries) {
      const merged = { ...this.baseline };
      for (const item of Array.isArray(entries) ? entries : []) {
        if (!isSharedKey(item.key) || (item.value !== null && typeof item.value !== 'string') || typeof item.base !== 'string') continue;
        // Older versions journaled the last five viewed GPS streams. This is
        // a rebuildable display cache. Never resolve a real edit this way.
        if (item.key === 'athleteStravaStreamsV1' && item.base !== signature(this.baseline[item.key])) continue;
        if (item.value === (this.baseline[item.key] ?? null)) continue;
        if (item.base !== signature(this.baseline[item.key])) this.conflicted = true;
        this.dirty.set(item.key, { value: item.value, serial: ++this.serial, base: item.base });
        if (item.value === null) delete merged[item.key]; else merged[item.key] = item.value;
      }
      this.apply(merged); this.notify(this.conflicted ? 'error' : 'dirty', this.conflicted ? conflictError() : null);
      return this.dirty.size;
    }
    flush() {
      if (!this.ready) return Promise.reject(new Error('Espera a que se carguen los datos de tu cuenta.'));
      if (this.running) return this.running;
      this.running = this.drain().finally(() => { this.running = null; });
      return this.running;
    }
    async drain() {
      if (this.conflicted) { const error = conflictError(); this.notify('error', error); throw error; }
      let retries = 0;
      while (this.dirty.size) {
        this.notify('saving');
        const batch = new Map(this.dirty), state = {}, deleted_keys = [];
        this.inFlight = new Set(batch.keys());
        for (const [key, entry] of batch) { if (entry.value === null) deleted_keys.push(key); else state[key] = entry.value; }
        let result;
        try {
          result = await this.request('/api/app-state', { method: 'POST', body: JSON.stringify({ state, deleted_keys, base_revision: this.revision }) });
        } catch (error) {
          this.inFlight.clear();
          if (error.status === 409 && error.code !== 'account_changed') {
            const latest = await this.request('/api/app-state');
            const server = latest.state || {};
            const conflicts = [...this.dirty].filter(([key, entry]) =>
              signature(server[key]) !== entry.base && (server[key] ?? null) !== entry.value);
            if (!conflicts.length && retries++ < 3) {
              this.revision = Number(latest.revision) || 0; this.baseline = { ...server };
              for (const [key, entry] of this.dirty) entry.base = signature(server[key]);
              continue;
            }
            this.conflicted = true; error = conflictError();
          }
          this.notify('error', error); throw error;
        }
        this.inFlight.clear(); this.revision = Number(result.revision) || this.revision;
        for (const [key, entry] of batch) {
          if (entry.value === null) delete this.baseline[key]; else this.baseline[key] = entry.value;
          const pending = this.dirty.get(key);
          if (pending?.serial === entry.serial) this.dirty.delete(key);
          else if (pending) pending.base = signature(this.baseline[key]);
        }
        this.notify('dirty');
      }
      this.notify('saved');
    }
  }
  if (typeof document === 'undefined') {
    if (typeof module !== 'undefined') module.exports = { StateSync, isSharedKey, signature };
    return;
  }

  const nativeFetch = window.fetch.bind(window), nativeGet = Storage.prototype.getItem;
  const nativeSet = Storage.prototype.setItem, nativeRemove = Storage.prototype.removeItem;
  let storagePaused = false, timer = 0, activeEmail = '', authBusy = false, recovering = false;
  let initialized = false, activationStarted = false, retryNeedsReload = false, journalFailed = false;
  const originalActivate = window.activateAthleteOS;
  const prefix = () => `aos-account-v2:${encodeURIComponent(activeEmail)}:`;
  const draftKey = () => `aos-draft-v2:${encodeURIComponent(activeEmail)}`;
  const scoped = key => String(key).startsWith('athlete');
  const ownSharedKey = key => isSharedKey(key) && (!String(key).startsWith('athleteProfilePhotoV1:') || key === `athleteProfilePhotoV1:${activeEmail}`);

  // API timeouts include reading the response body, so a stalled mobile connection cannot spin forever.
  window.fetch = async function (input, options = {}) {
    const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url, location.href);
    if (url.origin !== location.origin || !url.pathname.startsWith('/api/')) return nativeFetch(input, options);
    const controller = new AbortController(), upstream = options.signal || input?.signal;
    const abort = () => controller.abort();
    if (upstream?.aborted) abort(); else upstream?.addEventListener('abort', abort, { once: true });
    const timeout = setTimeout(abort, /\/strava\/(sync|activities|weeks)/.test(url.pathname) ? 65000 : 20000);
    const headers = new Headers(options.headers || input?.headers || {});
    if (activeEmail && !/\/auth\/(login|register|status)$/.test(url.pathname)) headers.set('X-Athlete-Account', activeEmail);
    try {
      const response = await nativeFetch(input, { ...options, headers, credentials: 'same-origin', signal: controller.signal });
      const body = await response.text();
      return new Response(body, { status: response.status, statusText: response.statusText, headers: response.headers });
    } catch (error) {
      if (controller.signal.aborted) throw new Error('La conexión está tardando demasiado. Vuelve a intentarlo cuando tengas conexión.');
      throw new Error('No hay conexión con ATHLETE OS. Comprueba Internet y vuelve a intentarlo.');
    } finally { clearTimeout(timeout); upstream?.removeEventListener('abort', abort); }
  };
  async function requestJSON(path, options = {}) {
    const response = await window.fetch(path, { cache: 'no-store', ...options, headers: { 'Content-Type': 'application/json', ...(options.headers || {}) } });
    let data;
    try { data = await response.json(); } catch { throw new Error('El servidor no ha enviado una respuesta válida. Vuelve a intentarlo.'); }
    if (!response.ok) throw Object.assign(new Error(data.error || 'No se pudo completar la solicitud.'), { status: response.status, code: data.code });
    return data;
  }
  // The server holds the durable state. Keep a per-page working copy so loading
  // a complete GPS history never depends on the browser's localStorage quota.
  let accountData = new Map();
  function sharedSnapshot() {
    return Object.fromEntries(accountData);
  }
  function clearAccountStorage() {
    accountData.clear();
    if (!activeEmail) return;
    try {
      const start = prefix(), keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i));
      for (const key of keys) if (key?.startsWith(start)) nativeRemove.call(localStorage, key);
    } catch (_) { /* Legacy cache cleanup is optional. Recovery journal is separate. */ }
  }
  function applyServerState(state) {
    const next = new Map(Object.entries(state).filter(([key]) => ownSharedKey(key)));
    clearAccountStorage();
    accountData = next;
    try { cachedStravaActivitySummaries = null; } catch (_) {}
  }
  // Recovery copies can exceed localStorage's small quota on iOS. Keep them in IndexedDB.
  let journalQueue = Promise.resolve();
  function journalOperation(key, value, read = false) {
    return new Promise((resolve, reject) => {
      const opening = indexedDB.open('athlete-recovery-v1', 1);
      opening.onupgradeneeded = () => opening.result.createObjectStore('drafts');
      opening.onerror = () => reject(opening.error);
      opening.onsuccess = () => {
        const db = opening.result, tx = db.transaction('drafts', read ? 'readonly' : 'readwrite');
        const store = tx.objectStore('drafts');
        const req = read ? store.get(key) : value ? store.put(value, key) : store.delete(key);
        tx.oncomplete = () => { db.close(); resolve(req.result); };
        tx.onerror = tx.onabort = () => { db.close(); reject(tx.error || new Error('No se pudo guardar la recuperación.')); };
      };
    });
  }
  function persistDraft() {
    if (!activeEmail || recovering) return journalQueue;
    const key = draftKey(), draft = sync.dirty.size ? { entries: sync.draft() } : null;
    journalQueue = journalQueue.catch(() => {}).then(() => journalOperation(key, draft)).then(() => {
      nativeRemove.call(localStorage, key); journalFailed = false;
      const banner = document.getElementById('account-sync-notice');
      if (banner?.dataset.journalOnly === 'true') banner.hidden = true;
    }).catch(() => {
      journalFailed = Boolean(sync.dirty.size);
      if (journalFailed) syncNotice('error', new Error('No se pudo guardar la recuperación en este dispositivo. Mantén la app abierta hasta que termine el guardado en tu cuenta.'), true);
    });
    return journalQueue;
  }
  function downloadPending() {
    const data = {};
    for (const [key, value] of Object.entries(sharedSnapshot())) { try { data[key] = JSON.parse(value); } catch (_) { data[key] = value; } }
    const blob = new Blob([JSON.stringify({ app: 'ATHLETE_OS', format_version: 1, created_at: new Date().toISOString(), data })], { type: 'application/json' });
    const url = URL.createObjectURL(blob), link = document.createElement('a');
    link.href = url; link.download = 'athlete-os-cambios-pendientes.json'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function syncNotice(status, error, skipJournal = false) {
    if (!skipJournal) persistDraft();
    let banner = document.getElementById('account-sync-notice');
    if (!banner) {
      banner = document.createElement('div'); banner.id = 'account-sync-notice'; banner.setAttribute('role', 'status');
      banner.style.cssText = 'position:fixed;left:16px;right:16px;bottom:calc(84px + env(safe-area-inset-bottom));z-index:1100;margin:auto;max-width:600px;padding:13px 15px;border:1px solid #70563b;border-radius:14px;background:#242018;color:#fff3d5;box-shadow:0 8px 30px #0008;font:13px/1.45 system-ui;';
      const message = document.createElement('span'); message.className = 'account-sync-message'; banner.appendChild(message);
      function action(label, run) { const button = document.createElement('button'); button.type = 'button'; button.textContent = label; button.style.cssText = 'min-height:44px;margin:8px 8px 0 0;padding:8px 12px;border:1px solid #9da86e;border-radius:9px;background:#333a22;color:#efffb7;'; button.addEventListener('click', run); banner.appendChild(button); return button; }
      action('Reintentar', () => window.flushAthleteStateSync().catch(() => {}));
      action('Descargar copia', downloadPending);
      const discard = action('Usar datos del servidor', () => {
        if (!confirm('Se descartarán los cambios pendientes de esta pantalla. Descarga una copia primero si quieres conservarlos.')) return;
        sync.dirty.clear(); sync.conflicted = false; persistDraft(); location.reload();
      });
      discard.className = 'account-sync-discard'; document.body.appendChild(banner);
    }
    banner.dataset.journalOnly = String(skipJournal);
    banner.hidden = status !== 'error' && !journalFailed;
    if (!banner.hidden) banner.querySelector('.account-sync-message').textContent = journalFailed
      ? 'No hay espacio para guardar una copia de los cambios pendientes en este navegador. Mantén la página abierta, reintenta el guardado o descarga una copia.'
      : error?.message || 'No se han podido guardar los últimos cambios. Reinténtalo cuando tengas conexión.';
    banner.querySelector('.account-sync-discard').hidden = error?.code !== 'state_conflict';
  }
  const sync = new StateSync(requestJSON, applyServerState, syncNotice);
  function scheduleSync() {
    if (!sync.ready || storagePaused) return;
    clearTimeout(timer); timer = setTimeout(() => window.flushAthleteStateSync().catch(() => {}), 500);
  }
  Storage.prototype.getItem = function (key) {
    if (this === localStorage && scoped(key)) return !activeEmail ? null : ownSharedKey(key) ? accountData.get(String(key)) ?? null : nativeGet.call(this, prefix() + key);
    return nativeGet.call(this, key);
  };
  Storage.prototype.setItem = function (key, value) {
    if (this === localStorage && scoped(key)) {
      if (!activeEmail) return;
      if (ownSharedKey(key)) accountData.set(String(key), String(value));
      else nativeSet.call(this, prefix() + key, value);
      if (!storagePaused && ownSharedKey(key)) { sync.change(String(key), String(value)); scheduleSync(); }
    } else nativeSet.call(this, key, value);
  };
  Storage.prototype.removeItem = function (key) {
    if (this === localStorage && scoped(key)) {
      if (!activeEmail) return;
      if (ownSharedKey(key)) accountData.delete(String(key));
      else nativeRemove.call(this, prefix() + key);
      if (!storagePaused && ownSharedKey(key)) { sync.change(String(key), null); scheduleSync(); }
    } else nativeRemove.call(this, key);
  };
  window.isSharedAthleteKey = isSharedKey;
  window.athleteSharedStateSnapshot = sharedSnapshot;
  window.scheduleAthleteStateSync = scheduleSync;
  window.enableAthleteStateSync = () => {};
  window.flushAthleteStateSync = async function () { clearTimeout(timer); await sync.flush(); await persistDraft(); };
  window.loadAthleteSharedState = async function () {
    let draft = null;
    try { draft = JSON.parse(nativeGet.call(localStorage, draftKey()) || 'null'); } catch (_) {}
    try { draft = await journalOperation(draftKey(), null, true) || draft; } catch (_) {}
    recovering = true;
    try { await sync.load(); if (draft?.entries) sync.restore(draft.entries); }
    finally { recovering = false; }
    persistDraft();
    if (sync.conflicted) syncNotice('error', conflictError()); else if (sync.dirty.size) scheduleSync();
  };
  window.athleteReloadSafely = async function () {
    try { if (sync.ready) await window.flushAthleteStateSync(); location.reload(); }
    catch (error) { syncNotice('error', error); }
  };
  window.addEventListener('online', () => { if (sync.ready && sync.dirty.size) scheduleSync(); });
  window.addEventListener('beforeunload', event => { if (sync.ready && sync.dirty.size) { persistDraft(); event.preventDefault(); event.returnValue = ''; } });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && sync.ready && sync.dirty.size) window.flushAthleteStateSync().catch(() => {}); });
  let historyBusy = false, historyRevision = -1;
  window.checkActivityUpdates = async function () {
    const eligible = () => initialized && sync.ready && !sync.conflicted && !sync.dirty.size &&
      !sync.running && !document.hidden && document.getElementById('overview')?.classList.contains('active');
    if (historyBusy || !eligible()) return;
    historyBusy = true;
    const serial = sync.serial, account = activeEmail;
    const safe = () => eligible() && serial === sync.serial && account === activeEmail;
    try {
      const status = await requestJSON('/api/activity-revision');
      if (!safe() || status.revision <= Math.max(historyRevision, sync.revision)) return;
      const snapshot = await requestJSON('/api/app-state');
      if (!safe() || !snapshot.state || snapshot.revision < status.revision) return;
      // Only refresh activity sources. Keep the write revision for conflict checks on other fields.
      let changed = false;
      for (const key of ['athleteLocalActivitiesV1','athleteDeletedActivitiesV1','athleteStravaSyncAfterV1','athleteStravaSyncLogV1']) {
        const value = snapshot.state[key];
        if (value === accountData.get(key)) continue;
        if (typeof value === 'string') { accountData.set(key,value); sync.baseline[key] = value; }
        else { accountData.delete(key); delete sync.baseline[key]; }
        changed = true;
      }
      if (changed) window.refreshActivityHistory();
      historyRevision = snapshot.revision;
    } catch (_) { /* Retry on the next visit without interrupting offline browsing. */ }
    finally { historyBusy = false; }
  };
  document.addEventListener('visibilitychange', () => { if (!document.hidden) window.checkActivityUpdates(); });
  window.addEventListener('focus', async () => {
    if (!initialized) return;
    try {
      const status = await requestJSON('/api/auth/status');
      if (status.authenticated && String(status.email).toLowerCase() === activeEmail) window.checkActivityUpdates();
      if (!status.authenticated || String(status.email).toLowerCase() !== activeEmail) {
        persistDraft(); sync.ready = false; clearTimeout(timer); location.reload();
      }
    } catch (_) { /* A transport failure is not evidence of a closed session. */ }
  });
  window.activateAthleteOS = async function (email) {
    if (initialized) return;
    if (retryNeedsReload) { await window.athleteReloadSafely(); return; }
    if (activationStarted) throw new Error('Tu cuenta se está abriendo. Espera un momento.');
    accountData.clear();
    activeEmail = String(email || '').trim().toLowerCase(); activationStarted = true;
    try {
      await originalActivate(email); initialized = true; document.getElementById('auth-password').value = '';
    } catch (error) {
      if (sync.ready) retryNeedsReload = true;
      document.body.classList.remove('authenticated'); document.getElementById('auth-screen').hidden = false;
      throw error;
    } finally { activationStarted = false; }
  };

  window.startAppAuth = async function () {
    const form = document.getElementById('auth-form'), feedback = document.getElementById('auth-feedback');
    const submit = document.getElementById('auth-submit'), switchButton = document.getElementById('auth-switch');
    const title = document.getElementById('auth-title'), copy = document.getElementById('auth-copy');
    const switchCopy = document.getElementById('auth-switch-copy'), password = document.getElementById('auth-password');
    let mode = 'login', authenticatedEmail = '', registrationAvailable = true, invitationRequired = false;
    const inviteLabel = document.createElement('label'); inviteLabel.htmlFor = 'auth-invitation'; inviteLabel.textContent = 'Código de invitación';
    const invitation = document.createElement('input'); invitation.id = 'auth-invitation'; invitation.type = 'password'; invitation.autocomplete = 'off'; invitation.maxLength = 256;
    form.insertBefore(inviteLabel, submit); form.insertBefore(invitation, submit);
    function paint(clearError = false) {
      const registration = mode === 'register';
      title.textContent = authenticatedEmail ? 'Tu cuenta está lista' : registration ? 'Tu próximo paso empieza aquí' : 'Vamos a por tu próximo entreno';
      copy.textContent = authenticatedEmail ? 'Falta cargar tus actividades. Puedes volver a intentarlo.' : registration ? 'Crea tu cuenta y empieza tu propio historial.' : 'Entra en tu cuenta para continuar donde lo dejaste.';
      submit.textContent = authenticatedEmail ? 'Volver a cargar mi cuenta' : registration ? 'Crear cuenta' : 'Iniciar sesión';
      switchCopy.textContent = registration ? '¿Ya tienes cuenta?' : registrationAvailable ? '¿Es tu primera vez?' : 'El registro de nuevas cuentas está cerrado.';
      switchButton.textContent = registration ? 'Iniciar sesión' : 'Crear cuenta'; switchButton.hidden = !registrationAvailable && !registration;
      password.autocomplete = registration ? 'new-password' : 'current-password';
      invitation.hidden = inviteLabel.hidden = !(registration && invitationRequired); invitation.required = registration && invitationRequired;
      form.hidden = false; submit.disabled = authBusy; switchButton.disabled = authBusy;
      if (clearError) feedback.textContent = '';
    }
    async function openAccount(email) { authenticatedEmail = email; submit.textContent = 'Cargando tu cuenta…'; await window.activateAthleteOS(email); }
    switchButton.addEventListener('click', () => { authenticatedEmail = ''; mode = mode === 'register' ? 'login' : 'register'; paint(true); });
    form.addEventListener('submit', async event => {
      event.preventDefault(); if (authBusy) return;
      authBusy = true; feedback.textContent = ''; submit.disabled = true; switchButton.disabled = true;
      submit.textContent = authenticatedEmail ? 'Cargando tu cuenta…' : 'Entrando…';
      try {
        if (authenticatedEmail) { await openAccount(authenticatedEmail); return; }
        const payload = { email: document.getElementById('auth-email').value.trim(), password: password.value, invitation_code: invitation.value };
        const result = await requestJSON(`/api/auth/${mode === 'register' ? 'register' : 'login'}`, { method: 'POST', body: JSON.stringify(payload) });
        await openAccount(result.email);
      } catch (error) {
        if (error.status === 401) authenticatedEmail = '';
        feedback.textContent = error.message || 'No se ha podido entrar. Vuelve a intentarlo.';
      } finally { authBusy = false; paint(false); }
    });
    paint(); authBusy = true; submit.disabled = true; switchButton.disabled = true; submit.textContent = 'Comprobando sesión…';
    try {
      const status = await requestJSON('/api/auth/status');
      registrationAvailable = status.registration_available !== false; invitationRequired = Boolean(status.registration_requires_invite);
      if (status.authenticated) await openAccount(status.email);
    } catch (error) { feedback.textContent = error.message || 'No se pudo comprobar la sesión. Puedes volver a iniciar sesión.'; }
    finally { authBusy = false; paint(false); document.documentElement.classList.remove("auth-checking"); }
  };
  document.addEventListener('click', async event => {
    const button = event.target.closest?.('#profile-logout'); if (!button) return;
    event.preventDefault(); event.stopImmediatePropagation(); if (button.disabled) return;
    button.disabled = true; button.textContent = 'Cerrando sesión…';
    try {
      await window.flushAthleteStateSync(); await requestJSON('/api/auth/logout', { method: 'POST', body: '{}' });
      sync.ready = false; sync.dirty.clear(); persistDraft(); clearAccountStorage();
      try { sessionStorage.removeItem('athleteLocalSessionV1'); } catch (_) {}
      location.reload();
    } catch (error) { syncNotice('error', error); button.disabled = false; button.textContent = 'Cerrar sesión'; }
  }, true);
})();
