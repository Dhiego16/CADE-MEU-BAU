// ─── Alerta de atraso escorregando ──────────────────────────────────────────
// Quando a previsão de uma linha acompanhada (favorita ou com alerta) piora,
// o horário previsto de chegada escorrega para frente. Se escorregar 10 min
// ou mais em relação à primeira previsão vista, dispara um aviso.
//
// A comparação é sobre o horário previsto de chegada (agora + ETA), não
// sobre o ETA em si: um ônibus no horário mantém o horário previsto estável
// enquanto o ETA cai; só o escorregamento de verdade conta.
//
// Uma linha só avisa uma vez por ônibus: quando um ônibus novo aparece
// (a previsão pula muito para frente ou para trás de repente), o
// acompanhamento recomeça do zero.

import { parseEtaMinutes } from './predictionHistory.ts';
import { formatClockTime } from './predictionSource.ts';

export interface DelayAlert {
  key: string;
  lineNumber: string;
  stopSource: string;
  /** horário da primeira previsão vista, "07:00" */
  firstTime: string;
  /** quantos minutos o horário previsto escorregou */
  delayMin: number;
  /** horário da próxima opção ("seguinte"), "07:40", ou null */
  nextTime: string | null;
}

/** Escorregou isso ou mais: avisa. */
export const DELAY_THRESHOLD_MIN = 10;
/** Previsão pulou mais que isso para frente: é outro ônibus, recomeça. */
const NEW_BUS_JUMP_MIN = 30;
/** Previsão voltou mais que isso para trás: o ônibus anterior passou, recomeça. */
const BACK_JUMP_MIN = 10;
/** Sem leitura por mais que isso: o acompanhamento expirou. */
const TRACK_STALE_MS = 2 * 60 * 60_000;

interface Track {
  firstArrivalAt: number;
  lastPredictedAt: number;
  lastSeenAt: number;
  notified: boolean;
}

const tracks = new Map<string, Track>();

function nextOptionTime(subsequent: string | undefined | null, now: number): string | null {
  if (!subsequent) return null;
  const t = String(subsequent).trim();
  if (!t || t.toLowerCase() === 'sem previsão') return null;
  const hhmm = t.match(/(\d{1,2}):(\d{2})/);
  if (hhmm) return `${hhmm[1].padStart(2, '0')}:${hhmm[2]}`;
  const eta = parseEtaMinutes(t, now);
  if (eta === null) return null;
  return formatClockTime(now + eta * 60_000);
}

/**
 * Registra uma leitura da previsão e devolve o alerta quando o ônibus
 * escorregar DELAY_THRESHOLD_MIN ou mais. null = nada a avisar agora.
 * Só deve ser chamado para linhas acompanhadas (favoritas ou com alerta).
 */
export function checkDelay(
  key: string,
  lineNumber: string,
  stopSource: string,
  etaText: string | undefined | null,
  subsequentText: string | undefined | null,
  now = Date.now(),
): DelayAlert | null {
  const eta = parseEtaMinutes(etaText, now);
  if (eta === null) return null; // sem previsão: não mexe no acompanhamento
  const predictedAt = now + eta * 60_000;

  const track = tracks.get(key);
  if (!track || now - track.lastSeenAt > TRACK_STALE_MS) {
    tracks.set(key, { firstArrivalAt: predictedAt, lastPredictedAt: predictedAt, lastSeenAt: now, notified: false });
    return null;
  }

  // Outro ônibus entrou no lugar (ou o anterior passou): recomeça.
  if (
    predictedAt - track.firstArrivalAt > NEW_BUS_JUMP_MIN * 60_000 ||
    track.firstArrivalAt - predictedAt > BACK_JUMP_MIN * 60_000
  ) {
    tracks.set(key, { firstArrivalAt: predictedAt, lastPredictedAt: predictedAt, lastSeenAt: now, notified: false });
    return null;
  }

  const delayMin = Math.floor((predictedAt - track.firstArrivalAt) / 60_000);
  track.lastPredictedAt = predictedAt;
  track.lastSeenAt = now;
  if (delayMin < DELAY_THRESHOLD_MIN || track.notified) return null;

  track.notified = true;
  return {
    key,
    lineNumber,
    stopSource,
    firstTime: formatClockTime(track.firstArrivalAt),
    delayMin,
    nextTime: nextOptionTime(subsequentText, now),
  };
}

/** O ônibus sumiu da lista (ou o acompanhamento acabou): esquece o atraso. */
export function resetDelayTrack(key: string): void {
  tracks.delete(key);
}

/** Só para testes. */
export function __resetDelayStore() {
  tracks.clear();
}
