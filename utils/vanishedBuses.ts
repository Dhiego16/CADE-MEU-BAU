// ─── Ônibus que "sumiu" ─────────────────────────────────────────────────────
// A RMTC às vezes tira uma previsão do feed antes do horário: o ônibus
// estava listado com 12 min e, na atualização seguinte, a linha some da
// tabela (ou fica "SEM PREVISÃO") sem ter passado pelo ponto. Na prática
// esse horário quase nunca acontece — e o app continuava mostrando silêncio.
//
// Detecção (pura, sem efeitos colaterais): compara a leitura anterior com
// a nova. Só vale quando o feed está vivo (a nova leitura trouxe linhas);
// falha de rede, madrugada sem ônibus ou primeira abertura nunca geram
// "sumiu". ETA curto (≤2 min) também não conta: o ônibus provavelmente
// chegou e saiu da lista por isso.

import type { BusLine } from '../types';
import { parseEtaMinutes } from './predictionHistory.ts';

export interface VanishedBus {
  /** `${stopSource}::${number}` */
  key: string;
  stopSource: string;
  number: string;
  destination: string;
  /** última previsão vista, em minutos (null se não era numérica) */
  lastEtaMin: number | null;
  /** texto do "próximo" da última leitura: a próxima opção depois deste */
  lastSubsequent: string | null;
  /** momento (ms) em que o sumiço foi detectado */
  vanishedAt: number;
}

/** Abaixo disso, sumir da lista é chegada, não cancelamento. */
export const VANISHED_MIN_ETA = 2;
/** Depois disso o aviso sai da tela sozinho. */
export const VANISHED_TTL_MS = 10 * 60_000;
const MAX_VANISHED = 20;

export function vanishedKey(stopSource: string | undefined | null, number: string): string {
  return `${stopSource ?? ''}::${number}`;
}

function lineKey(l: BusLine): string {
  return vanishedKey(l.stopSource, l.number);
}

/** A linha ainda mostra alguma previsão nesta leitura? "APROX" conta: é uma
 * previsão especulada, mas a linha continua na tabela com um horário. Só
 * "SEM PREVISÃO" (ou vazio) é a previsão sumindo. */
function hasPrediction(l: BusLine): boolean {
  const t = (l.nextArrival ?? '').trim().toLowerCase();
  return !!t && t !== 'sem previsão';
}

export function detectVanished(prev: BusLine[], next: BusLine[], now = Date.now()): VanishedBus[] {
  if (prev.length === 0 || next.length === 0) return [];
  const nextByKey = new Map(next.map(l => [lineKey(l), l]));
  const out: VanishedBus[] = [];
  for (const p of prev) {
    const eta = parseEtaMinutes(p.nextArrival, now);
    // Sem previsão numérica antes, ou prestes a chegar: não é sumiço.
    if (eta === null || eta <= VANISHED_MIN_ETA) continue;
    const cur = nextByKey.get(lineKey(p));
    // Sumiu da tabela, ou ficou sem previsão na tabela: o horário sumiu.
    if (cur && hasPrediction(cur)) continue;
    out.push({
      key: lineKey(p),
      stopSource: p.stopSource ?? '',
      number: p.number,
      destination: p.destination,
      lastEtaMin: eta,
      lastSubsequent: p.subsequentArrival ?? null,
      vanishedAt: now,
    });
  }
  return out;
}

/**
 * Junta os sumiços novos com os que já estavam na tela: tira os expirados
 * (TTL), tira os que voltaram a ter previsão em `present`, e evita duplicar
 * a mesma linha (vale o primeiro sumiço registrado).
 */
export function mergeVanished(
  current: VanishedBus[],
  fresh: VanishedBus[],
  present: BusLine[],
  now = Date.now(),
): VanishedBus[] {
  const presentKeys = new Set(present.filter(hasPrediction).map(lineKey));
  const seen = new Set<string>();
  const out: VanishedBus[] = [];
  for (const v of [...current, ...fresh]) {
    if (seen.has(v.key)) continue;
    seen.add(v.key);
    if (now - v.vanishedAt > VANISHED_TTL_MS) continue;
    if (presentKeys.has(v.key)) continue;
    out.push(v);
  }
  return out.slice(0, MAX_VANISHED);
}
