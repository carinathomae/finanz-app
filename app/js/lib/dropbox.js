// Dropbox: Anmeldung und Dateien.
// Anmeldung per PKCE ohne geheimes Passwort, der Code wird von Hand eingefügt.
// Der App key ist öffentlich (steht in jeder Anmelde-Adresse). Token liegen nur im Speicher des Geräts.

export const APP_KEY = 'v08fot90g0p4p60';
export const AUTH_KEY = 'dropbox'; // { refreshToken, accessToken, ablauf, abgelaufen }
export const PENDING_KEY = 'dropboxAnmeldung'; // { verifier }, überlebt den Wechsel zu Dropbox

const AUTHORIZE_URL = 'https://www.dropbox.com/oauth2/authorize';
const TOKEN_URL = 'https://api.dropboxapi.com/oauth2/token';
const REVOKE_URL = 'https://api.dropboxapi.com/2/auth/token/revoke';
const API_URL = 'https://api.dropboxapi.com/2/files/';
const CONTENT_URL = 'https://content.dropboxapi.com/2/files/';
const TIMEOUT_MS = 30_000;
const UPLOAD_TIMEOUT_MS = 180_000; // Auszüge bis 10 MB, auch über Mobilfunk
const EARLY_MS = 5 * 60_000; // Token schon 5 Minuten vor Ablauf erneuern

/** art: 'getrennt' | 'neu-verbinden' | 'code' | 'offline' | 'server' | 'rechte' | 'voll' | 'kaputt' | 'version' | 'bank' */
export class DropboxError extends Error {
  constructor(art, message) {
    super(message);
    this.name = 'DropboxError';
    this.art = art;
  }
}

// Kopfzeilen dürfen nur ASCII enthalten, Umlaute im Dateinamen werden umschrieben
const headerJson = (o) =>
  JSON.stringify(o).replace(/[\u007f-\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);

const base64url = (bytes) =>
  btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');

export const createVerifier = () => base64url(crypto.getRandomValues(new Uint8Array(32)));

export async function challengeFor(verifier) {
  return base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
}

export function createDropbox({ store, fetch = (...a) => globalThis.fetch(...a), now = Date.now, appKey = APP_KEY }) {
  let refreshing = null;

  async function requestToken(params) {
    let res;
    try {
      res = await fetch(TOKEN_URL, {
        method: 'POST', signal: AbortSignal.timeout(TIMEOUT_MS), body: new URLSearchParams({ ...params, client_id: appKey }),
      });
    } catch {
      throw new DropboxError('offline', 'Dropbox ist gerade nicht erreichbar. Bist du online?');
    }
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.access_token) return data;
    if (data.error === 'invalid_grant') throw new DropboxError('code', 'Der Code ist falsch oder abgelaufen.');
    throw new DropboxError('server', 'Dropbox hat die Anmeldung nicht angenommen. Versuch es später noch einmal.');
  }

  const tokenFields = (data) => ({ accessToken: data.access_token, ablauf: now() + data.expires_in * 1000 });

  async function refresh(auth) {
    try {
      const data = await requestToken({ grant_type: 'refresh_token', refresh_token: auth.refreshToken });
      const next = { refreshToken: auth.refreshToken, ...tokenFields(data) };
      // Inzwischen getrennt oder neu verbunden? Dann nichts überschreiben.
      const current = await store.getSetting(AUTH_KEY);
      if (current?.refreshToken !== auth.refreshToken) throw new DropboxError('getrennt', 'Dropbox ist nicht verbunden.');
      await store.setSetting(AUTH_KEY, next);
      return next.accessToken;
    } catch (err) {
      if (err.art !== 'code') throw err;
      const current = await store.getSetting(AUTH_KEY);
      if (current?.refreshToken === auth.refreshToken) await store.setSetting(AUTH_KEY, { abgelaufen: true });
      throw new DropboxError('neu-verbinden', 'Die Verbindung zu Dropbox ist abgelaufen.');
    }
  }

  const unexpected = () => new DropboxError('server', 'Dropbox antwortet gerade nicht richtig.');

  /** Aufruf mit Zugangstoken. Gibt { res } zurück oder { problem } bei Antwort 409. */
  async function call(dbx, url, { headers, body, timeout = TIMEOUT_MS }) {
    for (const force of [false, true]) {
      const token = await dbx.accessToken({ force });
      let res;
      let text = '';
      try {
        res = await fetch(url, {
          method: 'POST', body, signal: AbortSignal.timeout(timeout),
          headers: { ...headers, Authorization: `Bearer ${token}` },
        });
        if (!res.ok) text = await res.text();
      } catch {
        throw new DropboxError('offline', 'Dropbox ist gerade nicht erreichbar.');
      }
      if (res.ok) return { res };
      if (text.includes('missing_scope')) {
        throw new DropboxError('rechte', 'Der Dropbox-App fehlt das Recht, Dateien zu lesen oder zu schreiben.');
      }
      if (text.includes('insufficient_space')) throw new DropboxError('voll', 'Deine Dropbox ist voll.');
      if (res.status === 409) return { problem: text };
      if (res.status !== 401) break;
    }
    throw unexpected();
  }

  return {
    /** Aktuelle Revision einer Datei, null wenn es sie nicht gibt. */
    async fileRev(path) {
      const { res, problem } = await call(this, `${API_URL}get_metadata`, {
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path }),
      });
      if (problem?.includes('not_found')) return null;
      if (problem) throw unexpected();
      const { rev } = await res.json();
      if (!rev) throw unexpected();
      return rev;
    },

    /** Inhalt genau dieser Revision als Text. */
    async readRev(rev) {
      const { res, problem } = await call(this, `${CONTENT_URL}download`, {
        headers: { 'Dropbox-API-Arg': JSON.stringify({ path: `rev:${rev}` }) },
      });
      if (problem) throw unexpected();
      try {
        return await res.text();
      } catch {
        throw new DropboxError('offline', 'Dropbox ist gerade nicht erreichbar.');
      }
    },

    /** Schreibt nur, wenn die Datei noch Revision rev hat (null: es gibt sie noch nicht). Neue Revision oder null bei Konflikt. */
    async upload(path, text, rev) {
      const mode = rev ? { '.tag': 'update', update: rev } : 'add';
      const { res, problem } = await call(this, `${CONTENT_URL}upload`, {
        headers: {
          'Content-Type': 'application/octet-stream',
          'Dropbox-API-Arg': JSON.stringify({ path, mode, autorename: false, mute: true }),
        },
        body: text,
      });
      if (problem?.includes('conflict')) return null;
      if (problem) throw unexpected();
      return (await res.json()).rev;
    },

    /** Neue Datei ablegen, ohne je etwas zu überschreiben (gleicher Name bekommt eine Nummer). Gibt den Namen zurück. */
    async uploadNew(path, bytes) {
      const { res, problem } = await call(this, `${CONTENT_URL}upload`, {
        headers: {
          'Content-Type': 'application/octet-stream',
          'Dropbox-API-Arg': headerJson({ path, mode: 'add', autorename: true, mute: true }),
        },
        body: bytes,
        timeout: UPLOAD_TIMEOUT_MS,
      });
      if (problem) throw unexpected();
      return (await res.json()).name;
    },

    /** 'getrennt' | 'verbunden' | 'abgelaufen' */
    async status() {
      const auth = await store.getSetting(AUTH_KEY);
      if (auth?.abgelaufen) return 'abgelaufen';
      return auth?.refreshToken ? 'verbunden' : 'getrennt';
    },

    isPending: async () => Boolean(await store.getSetting(PENDING_KEY)),

    /** Adresse zum Anmelden. Läuft schon eine Anmeldung, bleibt sie gültig (App war im Hintergrund). */
    async begin() {
      let pending = await store.getSetting(PENDING_KEY);
      if (!pending) {
        pending = { verifier: createVerifier() };
        await store.setSetting(PENDING_KEY, pending);
      }
      return `${AUTHORIZE_URL}?${new URLSearchParams({
        client_id: appKey,
        response_type: 'code',
        code_challenge: await challengeFor(pending.verifier),
        code_challenge_method: 'S256',
        token_access_type: 'offline',
      })}`;
    },

    cancel: () => store.deleteSetting(PENDING_KEY),

    async finish(input) {
      const code = input.replace(/\s+/g, '');
      if (!code) throw new DropboxError('code', 'Bitte den Code von Dropbox einfügen.');
      const pending = await store.getSetting(PENDING_KEY);
      if (!pending) throw new DropboxError('code', 'Bitte die Anmeldung neu starten.');
      const data = await requestToken({ grant_type: 'authorization_code', code, code_verifier: pending.verifier });
      if (!data.refresh_token) throw new DropboxError('server', 'Dropbox hat keine dauerhafte Verbindung erlaubt.');
      await store.setSetting(AUTH_KEY, { refreshToken: data.refresh_token, ...tokenFields(data) });
      await store.deleteSetting(PENDING_KEY);
    },

    /** Gültiges Zugangstoken, bei Bedarf erneuert. force nach einer 401-Antwort. */
    async accessToken({ force = false } = {}) {
      const auth = await store.getSetting(AUTH_KEY);
      if (auth?.abgelaufen) throw new DropboxError('neu-verbinden', 'Die Verbindung zu Dropbox ist abgelaufen.');
      if (!auth?.refreshToken) throw new DropboxError('getrennt', 'Dropbox ist nicht verbunden.');
      if (!force && auth.ablauf - EARLY_MS > now()) return auth.accessToken;
      refreshing ??= refresh(auth).finally(() => { refreshing = null; });
      return refreshing;
    },

    /** Token vom Gerät löschen und bei Dropbox widerrufen. Gibt false zurück, wenn das Widerrufen nicht klappte. */
    async disconnect() {
      const token = await this.accessToken().catch(() => null);
      await store.deleteSetting(AUTH_KEY);
      await store.deleteSetting(PENDING_KEY);
      if (!token) return false;
      try {
        return (await fetch(REVOKE_URL, { method: 'POST', headers: { Authorization: `Bearer ${token}` } })).ok;
      } catch {
        return false;
      }
    },
  };
}
