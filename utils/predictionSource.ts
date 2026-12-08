// ─── Origem da previsão: tempo real ou horário programado ──────────────────
// A RMTC mostra a previsão de duas formas: contagem regressiva ("5 MIN",
// "AGORA") quando há um veículo sendo acompanhado, e horário de tabela
// ("12:30") ou "APROX" quando só existe o horário programado. A contagem
// sozinha não prova tempo real: sem nenhum veículo da linha transmitindo
// posição (liveLineMap, via /api/realtimebus), ela também é programada.
//
// Classificação honesta:
//   live       contagem regressiva E veículo da linha ao vivo
//   scheduled  "APROX", horário "HH:MM", ou contagem sem veículo ao vivo
//   unknown    sem previsão, ou contagem sem saber se há veículo ao vivo
//              (ex.: favoritos antes do fetch de realtime terminar)

export type PredictionSource = 'live' | 'scheduled' | 'unknown';

const HHMM = /(\d{1,2}):(\d{2})/;

export function classifyPredictionSource(
  nextArrival: string | undefined | null,
  hasLive: boolean | null,
): PredictionSource {
  if (!nextArrival) return 'unknown';
  const t = String(nextArrival).trim().toLowerCase();
  if (!t || t === 'sem previsão' || t === '....') return 'unknown';
  // "APROX" é o próprio marcador da RMTC de tempo especulado, não medido.
  if (t.includes('aprox')) return 'scheduled';
  // Horário de tabela ("12:30") é partida programada, não contagem ao vivo.
  if (HHMM.test(t)) return 'scheduled';
  // Contagem ("5", "AGORA"): só é tempo real com veículo transmitindo.
  if (hasLive === true) return 'live';
  if (hasLive === false) return 'scheduled';
  return 'unknown';
}

/** "sem sinal há 4 min" / "sem sinal há 1 h". null = nunca houve sinal registrado. */
export function formatSignalAge(lastSeenAt: number | null, now = Date.now()): string | null {
  if (lastSeenAt === null || lastSeenAt === undefined) return null;
  const mins = Math.max(0, Math.floor((now - lastSeenAt) / 60_000));
  if (mins < 1) return 'sem sinal há menos de 1 min';
  if (mins < 60) return `sem sinal há ${mins} min`;
  const h = Math.floor(mins / 60);
  return `sem sinal há ${h} h`;
}

/** "07:40" no horário local do aparelho. */
export function formatClockTime(ts: number): string {
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}
