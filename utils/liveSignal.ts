// ─── Último sinal ao vivo por linha ─────────────────────────────────────────
// Guarda, por ponto+linha, quando um veículo da linha foi visto transmitindo
// posição pela última vez (via /api/realtimebus, que alimenta o liveLineMap).
// Serve para o selo "programado" dizer há quanto tempo não há sinal do
// veículo. Só aprende enquanto o app está aberto e atualizando.
//
// Chave: `${stopSource}::${number}`, igual à do histórico de previsões.

export function liveSignalKey(stopSource: string | undefined | null, number: string): string {
  return `${stopSource ?? ''}::${number}`;
}

const STORAGE_KEY = 'cade_meu_bau_live_signal_v1';
const MAX_AGE_MS = 24 * 60 * 60_000; // descarta sinais de mais de 1 dia
const MAX_KEYS = 150;

let cache: Record<string, number> | null = null;
let version = 0;
const listeners = new Set<() => void>();
let saveTimer: ReturnType<typeof setTimeout> | null = null;

function load(): Record<string, number> {
  if (cache) return cache;
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
    const parsed = raw ? JSON.parse(raw) : null;
    cache = parsed && typeof parsed === 'object' ? parsed : {};
  } catch { cache = {}; }
  return cache as Record<string, number>;
}

function scheduleSave() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(load())); } catch { /* cota cheia */ }
  }, 1500);
}

function emit() {
  version++;
  listeners.forEach(l => l());
}

export function subscribeLiveSignal(cb: () => void) {
  listeners.add(cb);
  return () => { listeners.delete(cb); };
}
export const getLiveSignalVersion = () => version;

/**
 * Registra "agora" como último sinal das linhas que têm veículo ao vivo.
 * Linhas sem veículo não são tocadas: o último sinal delas continua valendo.
 */
export function recordLiveLines(
  lines: Array<{ stopSource?: string; number: string }>,
  liveMap: Record<string, boolean>,
  now = Date.now(),
): void {
  const store = load();
  let changed = false;
  for (const l of lines) {
    if (!liveMap[l.number]) continue;
    const key = liveSignalKey(l.stopSource, l.number);
    if (store[key] !== now) { store[key] = now; changed = true; }
  }
  if (!changed) return;
  // Poda: tira entradas velhas e, se estourar o teto, as mais antigas.
  const keys = Object.keys(store);
  for (const k of keys) if (now - store[k] > MAX_AGE_MS) delete store[k];
  const rest = Object.keys(store);
  if (rest.length > MAX_KEYS) {
    rest.sort((a, b) => store[a] - store[b]);
    for (const k of rest.slice(0, rest.length - MAX_KEYS)) delete store[k];
  }
  scheduleSave();
  emit();
}

/** Momento (ms) do último sinal ao vivo da linha, ou null se nunca houve. */
export function getLastLiveAt(key: string): number | null {
  const v = load()[key];
  return typeof v === 'number' ? v : null;
}

/** Só para testes. */
export function __resetLiveSignal() {
  cache = {};
  version++;
}
