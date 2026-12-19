// Lógica de exibição do banner de instalação do PWA (pura e testável).
//
// Regras:
// - Momento certo: o banner aparece já na 1ª visita (com um respiro de
//   segundos no usePWA) ou logo após a primeira busca com resultado — a
//   conversão estava baixa porque muita gente não voltava para a 2ª visita.
// - Fechar é "depois", não "nunca": o dismiss guarda um snooze de 3 dias, que
//   expira antes se o usuário voltar outra vez (reaparece na visita seguinte,
//   nunca duas vezes na mesma visita).
// - Quem dispensou na regra antiga (flag permanente) é migrado: vira snooze
//   a partir de agora, então o banner pode reaparecer.
// Dentro do APK Android nunca convida: quem abriu pelo APK ja instalou o
// aplicativo, entao banner e modal de instalacao ficam desligados la.
// Android fora do APK (navegador ou PWA ja instalado pelo Chrome) e
// direcionado ao APK oficial, nao a instalar o PWA: so o APK garante os
// alertas com o app fechado. PWA continua sendo o caminho no iPhone e no PC.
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

/** Dismiss dura 3 dias… */
export const SNOOZE_MS = 3 * 24 * 3600 * 1000;
/** …ou até a visita seguinte, o que acontecer primeiro. */
export const SNOOZE_VISITS = 1;
/** A partir de quantas visitas o banner pode aparecer. */
export const MIN_VISITS = 1;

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

/** Pode convidar: desde a 1ª visita (o respiro fica no usePWA) ou após busca com resultado. */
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

/** Dismiss = "depois": esconde por 3 dias (ou até a visita seguinte). */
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

/** Plataformas com fluxo de instalação próprio (instruções do modal). */
export type InstallPlatform =
  | 'iphone-safari'
  | 'ipad-safari'
  | 'ios-outro'
  | 'android'
  | 'desktop-chromium'
  | 'desktop-safari'
  | 'desktop-outro';

/**
 * Detecta a plataforma pelo user-agent (+ toques, p/ iPadOS).
 * - iPadOS 13+ se passa por Macintosh: Mac com tela de toque é iPad.
 * - iPhone e iPad separam porque o Safari muda: no iPhone (iOS 26) o
 *   Compartilhar fica atrás do menu de três pontinhos na barra de baixo;
 *   no iPad ele fica visível na barra do topo.
 * - Chrome/Firefox/Edge no iOS são WebKit (CriOS/FxiOS/EdgiOS): instalam
 *   pelo Compartilhar, igual ao Safari, mas o botão fica em outro lugar.
 * - PC: Chrome/Edge/Opera têm prompt nativo; Safari do Mac usa
 *   "Adicionar ao Dock"; Firefox de PC não instala PWA (desktop-outro).
 */
export function detectInstallPlatform(userAgent: string, maxTouchPoints = 0): InstallPlatform {
  const ua = userAgent ?? '';
  const isIpad = /ipad/i.test(ua) || (/macintosh/i.test(ua) && maxTouchPoints > 1);
  const isIos = /iphone|ipod/i.test(ua) || isIpad;
  if (isIos) {
    const isSafari = /safari/i.test(ua) && !/crios|fxios|edgios|opios|chrome|android/i.test(ua);
    if (!isSafari) return 'ios-outro';
    return isIpad ? 'ipad-safari' : 'iphone-safari';
  }
  if (/android/i.test(ua)) return 'android';
  if (/chrome|chromium|edg\/|opr\//i.test(ua)) return 'desktop-chromium';
  if (/safari/i.test(ua)) return 'desktop-safari';
  return 'desktop-outro';
}

/** Já instalado/aberto como app: display-mode standalone ou o legado do iOS. */
export function isStandaloneInstalled(
  displayModeStandalone: boolean,
  navigatorStandalone?: boolean,
): boolean {
  return displayModeStandalone || navigatorStandalone === true;
}

/** Link oficial do APK Android (mesmo da /sobre e da atualizacao interna). */
export const APK_URL =
  'https://github.com/Dhiego16/CADE-MEU-BAU/releases/download/android/cade-meu-bau.apk';

/** O que o convite oferece nesta plataforma: APK no Android, PWA no resto. */
export type InstallOffer = 'apk' | 'pwa';

export function installOffer(platform: InstallPlatform): InstallOffer {
  return platform === 'android' ? 'apk' : 'pwa';
}

export function shouldShowInstallBanner(opts: {
  installed: boolean;
  snoozed: boolean;
  seenValue: boolean;
  /** Dentro do APK Android: ja e o aplicativo instalado, nunca convidar. */
  appNativo?: boolean;
}): boolean {
  return !opts.installed && !opts.appNativo && !opts.snoozed && opts.seenValue;
}

/**
 * Pode mostrar o convite? Igual ao banner de instalacao, com uma diferenca:
 * no Android quem ja instalou o PWA pelo Chrome TAMBEM ve o convite, porque
 * a oferta la e migrar para o APK oficial. Dentro do APK, nunca.
 */
export function shouldShowInstallOffer(opts: {
  platform: InstallPlatform;
  /** PWA ja instalado/aberto como app (standalone). */
  installed: boolean;
  snoozed: boolean;
  seenValue: boolean;
  appNativo?: boolean;
}): boolean {
  if (opts.appNativo || opts.snoozed || !opts.seenValue) return false;
  if (installOffer(opts.platform) === 'apk') return true;
  return !opts.installed;
}
