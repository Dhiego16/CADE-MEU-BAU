// ─── Credenciais do Portal do Bilhete Único neste aparelho ───────────────────
// CPF + senha que o usuário criou no portal, guardados SÓ neste aparelho e
// criptografados com uma chave gerada aqui (AES-256-GCM, chave não
// extraível no IndexedDB). O localStorage guarda apenas o texto cifrado.
// Isso protege contra leitura casual do armazenamento; quem usa o aparelho
// desbloqueado continua podendo consultar o saldo pelo app, como em
// qualquer app que mantém o usuário conectado. A senha nunca vai para a
// nuvem nem para o nosso servidor além da consulta em si (HTTPS, descartada
// depois do login no portal).

export interface PortalCreds {
  cpf: string; // somente dígitos
  senha: string;
}

const CREDS_KEY = 'cade_meu_bau_sitpass_portal';
const IDB_NAME = 'cade_meu_bau_portal';
const IDB_STORE = 'keys';
const IDB_KEY_ID = 'portal-device-key';

const te = new TextEncoder();
const td = new TextDecoder();

const toB64 = (buf: ArrayBuffer | Uint8Array): string => {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]);
  return btoa(s);
};
const fromB64 = (s: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(s), c => c.charCodeAt(0));

// ── cripto (pura, testável) ──────────────────────────────────────────────────
export async function encryptCreds(key: CryptoKey, creds: PortalCreds): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    te.encode(JSON.stringify({ cpf: creds.cpf, senha: creds.senha })),
  );
  return JSON.stringify({ v: 1, iv: toB64(iv), ct: toB64(ct) });
}

export async function decryptCreds(key: CryptoKey, blob: string): Promise<PortalCreds> {
  const parsed = JSON.parse(blob) as { iv: string; ct: string };
  const buf = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: fromB64(parsed.iv) },
    key,
    fromB64(parsed.ct),
  );
  const creds = JSON.parse(td.decode(buf)) as PortalCreds;
  if (typeof creds.cpf !== 'string' || typeof creds.senha !== 'string') {
    throw new Error('credenciais inválidas');
  }
  return creds;
}

// ── chave do aparelho (IndexedDB, não extraível) ─────────────────────────────
function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(IDB_STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idb<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const req = fn(db.transaction(IDB_STORE, mode).objectStore(IDB_STORE));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  } finally { db.close(); }
}

async function deviceKey(create: boolean): Promise<CryptoKey | null> {
  try {
    const existing = await idb<CryptoKey | undefined>('readonly', s => s.get(IDB_KEY_ID));
    if (existing) return existing;
    if (!create) return null;
    const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    await idb('readwrite', s => s.put(key, IDB_KEY_ID));
    return key;
  } catch {
    return null;
  }
}

// ── API pública ──────────────────────────────────────────────────────────────
/** true quando há credenciais salvas neste aparelho (checagem síncrona). */
export const hasPortalCreds = (): boolean => {
  try { return !!localStorage.getItem(CREDS_KEY); } catch { return false; }
};

export async function savePortalCreds(creds: PortalCreds): Promise<boolean> {
  const key = await deviceKey(true);
  if (!key) return false;
  try {
    localStorage.setItem(CREDS_KEY, await encryptCreds(key, creds));
    return true;
  } catch {
    return false;
  }
}

export async function loadPortalCreds(): Promise<PortalCreds | null> {
  let blob: string | null = null;
  try { blob = localStorage.getItem(CREDS_KEY); } catch { /* ignora */ }
  if (!blob) return null;
  const key = await deviceKey(false);
  if (!key) return null;
  try {
    return await decryptCreds(key, blob);
  } catch {
    return null; // chave trocou ou dado corrompido: pede conexão de novo
  }
}

export async function clearPortalCreds(): Promise<void> {
  try { localStorage.removeItem(CREDS_KEY); } catch { /* ignora */ }
  try { await idb('readwrite', s => s.delete(IDB_KEY_ID)); } catch { /* ignora */ }
}
