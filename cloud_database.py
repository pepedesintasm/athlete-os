"""Server-only PostgreSQL adapter. Never imported into the browser."""
import sqlite3
from contextlib import contextmanager

class PostgresDatabase:
    def __init__(self, connection):
        self.connection = connection

    def execute(self, sql, parameters=()):
        if sql.strip().upper() == 'BEGIN IMMEDIATE':
            # Serialize state revision checks across server processes too.
            return self.connection.execute('SELECT pg_advisory_xact_lock(1842011876)')
        return self.connection.execute(sql.replace('?', '%s'), parameters or None)

    def executescript(self, sql):
        for statement in sql.split(';'):
            if statement.strip():
                self.connection.execute(statement)

@contextmanager
def postgres_database(url):
    try:
        import psycopg
    except ImportError:
        raise RuntimeError('Instala requirements.txt para utilizar Supabase.') from None
    try:
        with psycopg.connect(url, sslmode='require', connect_timeout=10, prepare_threshold=None) as connection:
            connection.execute('SET LOCAL search_path TO athlete_os, pg_catalog')
            connection.execute("SET LOCAL statement_timeout = '15s'")
            yield PostgresDatabase(connection)
    except psycopg.IntegrityError:
        raise sqlite3.IntegrityError('Conflicto de integridad en la cuenta.') from None
    except psycopg.Error as error:
        # Do not expose connection strings, passwords or query values in errors.
        code = error.sqlstate or 'sin-codigo'
        category = type(error).__name__
        detail = str(error).lower()
        if 'password authentication failed' in detail: category = 'CredencialesRechazadas'
        elif 'tenant or user not found' in detail: category = 'UsuarioPoolerNoEncontrado'
        elif 'timeout' in detail: category = 'TiempoDeConexionAgotado'
        elif 'could not translate host name' in detail: category = 'ServidorNoEncontrado'
        raise sqlite3.OperationalError(f'Almacenamiento remoto: {category} ({code}).') from None
