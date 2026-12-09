// Guarda em memória os relatos de "ônibus não passou" de hoje por linha e
// avisa os cards quando chega dado novo. Os pedidos de vários cards são
// juntados num só (até 20 chaves por requisição). Mesmo padrão do crowdStore.

import { fetchNaoPassou, fetchProblemLinesToday } from './naoPassouApi.ts';
import type { NaoPassouResumo, LinhaProblema } from './naoPassouApi.ts';

const TTL_MS = 5 * 60_000;
const MIN_REPORTS = 2;      // relatos mínimos pra exibir
const MIN_DEVICES = 2;      // aparelhos diferentes mínimos pra exibir
const REPORT_GAP_MS = 20 * 60_000;
const REPORTED_KEY = 'cade_meu_bau_nao_passou_rep';

const cache = new Map<string, NaoPassouResumo>();
const requestedAt = new Map<string, number>();
const pending = new Set<string>();
const listeners = new Set<() => void>();
let version = 0;
let flushTimer: ReturnType<typeof setTimeout> | null = null;

export function subscribeNaoPassou(cb: () => void) { listeners.add(cb); return () => { listeners.delete(cb); }; }
export const getNaoPassouVersion = () => version;
export const getNaoPassou = (key: string): NaoPassouResumo | null => cache.get(key) ?? null;

const notify = () => { version += 1; listeners.forEach(l => l()); };

async function flush() {
  flushTimer = null;
  const keys = [...pending];
  pending.clear();
  for (let i = 0; i < keys.length; i += 20) {
    const chunk = keys.slice(i, i + 20);
    const data = await fetchNaoPassou(chunk);
    if (!data) { chunk.forEach(k => requestedAt.delete(k)); continue; } // tenta de novo mais tarde
    chunk.forEach(k => cache.set(k, data[k] ?? { n: 0, d: 0 }));
    notify();
  }
}

/** Pede (em lote) os relatos de hoje de uma linha, no máximo 1x a cada 5 min por chave. */
export function ensureNaoPassou(key: string): void {
  const now = Date.now();
  if (now - (requestedAt.get(key) ?? 0) < TTL_MS) return;
  requestedAt.set(key, now);
  pending.add(key);
  if (!flushTimer) flushTimer = setTimeout(flush, 60);
}

export interface NaoPassouLabel {
  reports: number;
  devices: number;
}

/** Só devolve algo se houver relatos suficientes de aparelhos diferentes hoje. */
export function naoPassouLabel(summary: NaoPassouResumo | null): NaoPassouLabel | null {
  if (!summary || summary.n < MIN_REPORTS || summary.d < MIN_DEVICES) return null;
  return { reports: summary.n, devices: summary.d };
}

// ── Limite local: 1 relato por linha a cada 20 min neste aparelho ────────────
const readReported = (): Record<string, number> => {
  try { return JSON.parse(localStorage.getItem(REPORTED_KEY) || '{}'); } catch { return {}; }
};
export function canReportNaoPassou(key: string, now = Date.now()): boolean {
  return now - (readReported()[key] ?? 0) >= REPORT_GAP_MS;
}
export function markReportedNaoPassou(key: string, now = Date.now()): void {
  try {
    const all = readReported();
    for (const k of Object.keys(all)) if (now - all[k] > REPORT_GAP_MS) delete all[k];
    all[key] = now;
    localStorage.setItem(REPORTED_KEY, JSON.stringify(all));
  } catch { /* ignora */ }
}

// ── Linhas com problema hoje (painel da Busca) ───────────────────────────────
let problemLines: LinhaProblema[] | null = null;
let problemLinesAt = 0;
let problemLinesFetching = false;

export const getProblemLines = (): LinhaProblema[] | null => problemLines;

/** Busca as linhas com problema hoje (no máximo 1x a cada 5 min) e avisa os ouvintes. */
export function ensureProblemLines(): void {
  const now = Date.now();
  if (problemLinesFetching || now - problemLinesAt < TTL_MS) return;
  problemLinesFetching = true;
  void fetchProblemLinesToday().then(list => {
    problemLinesFetching = false;
    if (list === null) return; // sem rede: mantém o último valor e tenta depois
    problemLines = list;
    problemLinesAt = Date.now();
    notify();
  });
}
