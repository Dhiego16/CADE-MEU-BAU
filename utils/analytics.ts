// Contador de eventos de uso (próprio, sem dado pessoal). Os eventos vão em lote pra
// /api/eventos, que só soma contagens por dia. Respeita o "Não rastrear" do navegador.

export type SearchSource =
  | 'manual' | 'history' | 'nearby' | 'suggestion' | 'map' | 'link' | 'refresh';

type Props = {
  line?: string;
  stop?: string;
  src?: SearchSource;
  tab?: 'search' | 'favs' | 'map' | 'sitpass' | 'route';
  nivel?: 1 | 2 | 3;
  kind?: 'line' | 'stop';
  apk?: string;
};
export type EventName =
  | 'search' | 'favorite_add' | 'favorite_remove' | 'trip_start' | 'trip_cancel' | 'tab_view'
  | 'theme_toggle' | 'share' | 'alert_create' | 'suggestion_click' | 'lotacao_report' | 'nao_passou_report' | 'first_open'
  | 'install_prompt_shown' | 'install_accepted' | 'app_installed' | 'sitpass_saved'
  | 'apk_download_click' | 'apk_first_open';

const ENDPOINT = '/api/eventos';
// Lote curto: quem abre, busca e fecha em poucos segundos não pode perder o registro.
const FLUSH_MS = 2_000; // lote curto: o Admin ve o evento em ~2s (era 5s)
const MAX_BATCH = 30;

const queue: Array<{ e: EventName; p?: Props }> = [];
let timer: ReturnType<typeof setTimeout> | null = null;
let listening = false;

function enabled(): boolean {
  try {
    if (import.meta.env.DEV) return false;
    if (isOptedOut()) return false;
    const w = window as unknown as { doNotTrack?: string };
    return navigator.doNotTrack !== '1' && w.doNotTrack !== '1';
  } catch { return false; }
}

function flush(useBeacon = false): void {
  if (timer) { clearTimeout(timer); timer = null; }
  while (queue.length > 0) {
    const body = JSON.stringify({ ev: queue.splice(0, MAX_BATCH) });
    try {
      if (useBeacon && typeof navigator.sendBeacon === 'function') {
        // text/plain de propósito: application/json no sendBeacon dispara
        // preflight CORS, que o navegador pode cancelar ao fechar a aba e o
        // lote some sem erro. O servidor lê o corpo como texto e faz o parse.
        navigator.sendBeacon(ENDPOINT, new Blob([body], { type: 'text/plain;charset=UTF-8' }));
      } else {
        fetch(ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true })
          .catch(() => { /* sem rede: perde o lote, sem problema */ });
      }
    } catch { /* ignora */ }
  }
}

function listen(): void {
  if (listening) return;
  listening = true;
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(true); });
  window.addEventListener('pagehide', () => flush(true));
}

export function trackEvent(e: EventName, p?: Props): void {
  if (!enabled()) return;
  listen();
  // Versão da casca nas aberturas de aba: o Admin mostra quais versões do
  // APK estão em uso (só o número da versão, nada que identifique alguém).
  if (e === 'tab_view') {
    const v = versaoApkAtual();
    if (v) p = { ...p, apk: v };
  }
  queue.push(p ? { e, p } : { e });
  if (queue.length >= MAX_BATCH) flush();
  else if (!timer) timer = setTimeout(() => flush(), FLUSH_MS);
}

// ── Não contar as minhas visitas ────────────────────────────────────────────
// Abra o app uma vez com ?semcontar=1 no aparelho que você quer excluir (e ?semcontar=0 pra voltar).
// Vale pro contador próprio e pro Vercel Analytics (via beforeSend em index.tsx).
const OPT_OUT_KEY = 'cade_meu_bau_sem_contar';

export function isOptedOut(): boolean {
  try { return localStorage.getItem(OPT_OUT_KEY) === '1'; } catch { return false; }
}

/** Liga/desliga a exclusão neste aparelho (interruptor no painel Minha conta). */
export function setOptOut(on: boolean): void {
  try {
    if (on) localStorage.setItem(OPT_OUT_KEY, '1');
    else localStorage.removeItem(OPT_OUT_KEY);
  } catch { /* sem localStorage: ignora */ }
}

/** Lê ?semcontar da URL, liga/desliga a exclusão e limpa o parâmetro do endereço. */
export function applyOptOutFromUrl(): void {
  try {
    const url = new URL(window.location.href);
    const v = url.searchParams.get('semcontar');
    if (v === null) return;
    setOptOut(v !== '0');
    url.searchParams.delete('semcontar');
    window.history.replaceState(null, '', url.pathname + url.search + url.hash);
  } catch { /* sem localStorage: ignora */ }
}

// ── Primeira abertura neste aparelho ────────────────────────────────────────
// Conta 1x por aparelho (marca local, sem identificar ninguém). Quem já usava o app antes
// desta marca existir é reconhecido pelos dados que já tem guardados e NÃO conta como novo.
// Limitação: quem limpar os dados do navegador conta de novo.
const SEEN_KEY = 'cade_meu_bau_visto';
const LEGACY_KEYS = [
  'cade_meu_bau_onboarding_done', 'cade_meu_bau_theme', 'cade_meu_bau_search_history',
  'cade_meu_bau_app_favs', 'cade_meu_bau_alerts', 'sitpass_cpfs_salvos',
];

// ── Instalação do APK confirmada ────────────────────────────────────────────
// Baixar não é instalar: a instalação só se confirma na primeira abertura de
// dentro do APK. Conta 1x por aparelho (marca local, anônimo, respeita
// ?semcontar=1 e Não rastrear via enabled()). Quem já tinha o APK antes
// desta contagem existir conta na próxima abertura — é a base instalada
// aparecendo, não instalação nova daquele dia.
const APK_SEEN_KEY = 'cade_meu_bau_apk_visto';

/** Versão da casca (marcador no user-agent), 'antiga' sem marcador, null fora do APK. */
function versaoApkAtual(): string | null {
  try {
    const marcador = /CadeMeuBauAPK\/(\d+)/.exec(navigator.userAgent);
    if (marcador) return marcador[1];
    const cap = (window as unknown as {
      Capacitor?: { isNativePlatform?: () => boolean };
    }).Capacitor;
    return cap?.isNativePlatform?.() ? 'antiga' : null;
  } catch { return null; }
}

function markApkFirstOpen(): void {
  const versao = versaoApkAtual();
  if (!versao) return;
  try {
    if (localStorage.getItem(APK_SEEN_KEY)) return;
    localStorage.setItem(APK_SEEN_KEY, '1');
    trackEvent('apk_first_open', { apk: versao });
  } catch { /* sem localStorage: não conta, pra não contar várias vezes */ }
}

export function markFirstOpen(): void {
  if (!enabled()) return;
  markApkFirstOpen();
  try {
    if (localStorage.getItem(SEEN_KEY)) return;
    localStorage.setItem(SEEN_KEY, '1');
    const returning = LEGACY_KEYS.some(k => localStorage.getItem(k) !== null);
    if (!returning) trackEvent('first_open');
  } catch { /* sem localStorage: não conta, pra não contar o mesmo aparelho várias vezes */ }
}

// De onde veio a busca (digitada, histórico, ponto próximo…): quem dispara marca antes de buscar.
let pendingSource: SearchSource = 'manual';
export const markSearchSource = (src: SearchSource): void => { pendingSource = src; };
export function consumeSearchSource(): SearchSource {
  const s = pendingSource;
  pendingSource = 'manual';
  return s;
}

// ── SitPass salvo neste aparelho ────────────────────────────────────────────
// Conta 1x por aparelho quando a pessoa salva a conexão do SitPass (marca
// local, sem CPF/cartão/identificação). Quem tem conta Google + cofre já
// aparece na contagem de cofres do Admin; este evento cobre também quem
// salvou só no aparelho. Limitação: limpar os dados do navegador e salvar
// de novo conta outra vez; quem já tinha salvo antes deste evento só conta
// se salvar de novo.
const SITPASS_SAVED_KEY = 'cade_meu_bau_sitpass_contado';

export function markSitpassSaved(): void {
  if (!enabled()) return;
  try {
    if (localStorage.getItem(SITPASS_SAVED_KEY)) return;
    localStorage.setItem(SITPASS_SAVED_KEY, '1');
    trackEvent('sitpass_saved');
  } catch { /* sem localStorage: não conta, pra não contar várias vezes */ }
}
