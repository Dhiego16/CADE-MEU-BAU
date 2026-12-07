// Lógica de exibição do banner de instalação do PWA (pura e testável).
//
// Regras:
// - Momento certo: o banner só aparece depois que o usuário já viu valor —
//   a partir da 2ª visita, ou logo após a primeira busca com resultado.
// - Fechar é "depois", não "nunca": o dismiss guarda um snooze de 7 dias, que
//   expira antes se o usuário voltar mais 2 vezes (a "3ª visita").
// - Quem dispensou na regra antiga (flag permanente) é migrado: vira snooze
//   a partir de agora, então o banner pode reaparecer.
// Só contadores e timestamps neste aparelho, nada que identifique alguém.

export interface PwaStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const VISITS_KEY = 'cade_meu_bau_visitas';
export const SEARCH_OK_KEY = 'cade_meu_bau_busca_ok';
export const SNOOZE_KEY = 'cade_meu_bau_install_snooze';
export const LEGACY_DISMISSED_KEY = 'cade_meu_bau_install_dismissed';

/** Dismiss dura 7 dias… */
export const SNOOZE_MS = 7 * 24 * 3600 * 1000;
/** …ou até o usuário voltar mais 2 vezes, o que acontecer primeiro. */
export const SNOOZE_VISITS = 2;
/** A partir de quantas visitas o banner pode aparecer. */
export const MIN_VISITS = 2;

/** Evento disparado quando uma busca retorna ônibus (avisa o usePWA). */
export const BUSCA_OK_EVENT = 'cade-meu-bau:busca-ok';

export function getVisits(store: PwaStore): number {
  const n = parseInt(store.getItem(VISITS_KEY) ?? '', 10);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** Conta mais uma visita neste aparelho; devolve o total. */
export function recordVisit(store: PwaStore): number {
  const next = getVisits(store) + 1;
  try { store.setItem(VISITS_KEY, String(next)); } catch { /* sem storage: ignora */ }
  return next;
}

/** Marca que uma busca com resultado já aconteceu neste aparelho. */
export function markSuccessfulSearch(store: PwaStore): void {
  try { store.setItem(SEARCH_OK_KEY, '1'); } catch { /* sem storage: ignora */ }
}

export function hasSuccessfulSearch(store: PwaStore): boolean {
  try { return store.getItem(SEARCH_OK_KEY) === '1'; } catch { return false; }
}

/** O usuário já viu valor: 2ª visita em diante ou busca com resultado. */
export function hasSeenValue(store: PwaStore): boolean {
  return getVisits(store) >= MIN_VISITS || hasSuccessfulSearch(store);
}

interface Snooze {
  until: number;
  visits: number;
}

function readSnooze(store: PwaStore): Snooze | null {
  try {
    const raw = store.getItem(SNOOZE_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as Partial<Snooze>;
    if (typeof s.until !== 'number' || typeof s.visits !== 'number') return null;
    return { until: s.until, visits: s.visits };
  } catch { return null; }
}

/** Dismiss = "depois": esconde por 7 dias (ou até 2 visitas depois). */
export function snoozeInstall(store: PwaStore, now: number, visits: number): void {
  try { store.setItem(SNOOZE_KEY, JSON.stringify({ until: now + SNOOZE_MS, visits })); } catch { /* ignora */ }
}

/**
 * O banner está em snooze? Migra a flag antiga de dismiss permanente: quem
 * dispensou "para sempre" vira snooze a partir de agora.
 */
export function isSnoozed(store: PwaStore, now: number, visits: number): boolean {
  const s = readSnooze(store);
  if (!s) {
    try {
      if (store.getItem(LEGACY_DISMISSED_KEY) === 'true') {
        snoozeInstall(store, now, visits);
        try { store.removeItem(LEGACY_DISMISSED_KEY); } catch { /* ignora */ }
        return true;
      }
    } catch { /* ignora */ }
    return false;
  }
  return now < s.until && visits < s.visits + SNOOZE_VISITS;
}

export function shouldShowInstallBanner(opts: {
  installed: boolean;
  snoozed: boolean;
  seenValue: boolean;
}): boolean {
  return !opts.installed && !opts.snoozed && opts.seenValue;
}
