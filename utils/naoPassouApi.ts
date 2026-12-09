// Cliente do "Ônibus não passou" (/api/nao-passou). Tudo é "melhor esforço":
// sem rede, o app segue normal. Mesmo padrão do "Tá lotado?" — relato
// anônimo por ponto + linha, agregado por dia, sem identificar ninguém.

import { clientId } from './historyApi.ts';

export interface NaoPassouResumo { n: number; d: number }
export interface LinhaProblema {
  linha: string;
  relatos: number;
  aparelhos: number;
  pontos: number;
}

const ENDPOINT = '/api/nao-passou';
const KEY_RE = /^\d{1,6}::[0-9A-Za-z_.\-]{1,16}$/;
export const MAX_KEYS_PER_REQUEST = 20;

/** Envia um relato de que o ônibus não passou. Devolve true se o servidor aceitou. */
export async function reportNaoPassou(key: string): Promise<boolean> {
  if (!KEY_RE.test(key)) return false;
  try {
    const res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ k: key, c: clientId() }),
    });
    return res.ok;
  } catch { return false; }
}

/** Relatos de hoje (Brasília) por chave ponto::linha. */
export async function fetchNaoPassou(keys: string[]): Promise<Record<string, NaoPassouResumo> | null> {
  const wanted = [...new Set(keys)].filter(k => KEY_RE.test(k)).slice(0, MAX_KEYS_PER_REQUEST);
  if (wanted.length === 0) return null;
  try {
    const res = await fetch(`${ENDPOINT}?keys=${encodeURIComponent(wanted.join(','))}`);
    if (!res.ok) return null;
    const json = await res.json();
    return json?.data && typeof json.data === 'object' ? json.data : null;
  } catch { return null; }
}

/** Linhas com mais relatos de "não passou" hoje, em ordem. null = sem dado (sem rede). */
export async function fetchProblemLinesToday(): Promise<LinhaProblema[] | null> {
  try {
    const res = await fetch(`${ENDPOINT}?hoje=1`);
    if (!res.ok) return null;
    const json = await res.json();
    return Array.isArray(json?.linhas) ? json.linhas : null;
  } catch { return null; }
}
