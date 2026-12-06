// Google Analytics 4 com Consent Mode v2 (LGPD).
//
// O Measurement ID vem de VITE_GA_MEASUREMENT_ID (variável na Vercel). Sem
// ele, nada é carregado e o app funciona normalmente.
//
// O script do Google só é baixado depois que o usuário aceita: recusar (ou
// ainda não escolher) significa que nenhum dado vai para o Google Analytics.
// O consentimento padrão é negado para tudo e é definido ANTES de qualquer
// envio. Não há nada de anúncios: só `analytics_storage` é liberado.
//
// Também respeita o "Não rastrear" do navegador e o ?semcontar=1 do próprio
// app (ver utils/analytics.ts): nesses casos o GA4 nem é inicializado.

import type { ActiveTab } from '../types';

// Chave do "não contar minhas visitas" (?semcontar=1), definida em
// utils/analytics.ts. Lida aqui direto para não importar o módulo (o Node
// dos testes não resolve import sem extensão e o tsc não aceita ".ts").
const OPT_OUT_KEY = 'cade_meu_bau_sem_contar';

function isOptedOut(): boolean {
  try {
    return localStorage.getItem(OPT_OUT_KEY) === '1';
  } catch {
    return false;
  }
}

export type ConsentChoice = 'aceito' | 'recusado';

const CONSENT_KEY = 'cade_meu_bau_consentimento';
const GTAG_URL = 'https://www.googletagmanager.com/gtag/js';

type Gtag = (...args: unknown[]) => void;

declare global {
  interface Window {
    dataLayer?: unknown[][];
    gtag?: Gtag;
  }
}

/** Normaliza o valor guardado em localStorage. Qualquer outra coisa é "sem escolha". */
export function parseConsent(value: string | null): ConsentChoice | null {
  return value === 'aceito' || value === 'recusado' ? value : null;
}

export function getConsent(): ConsentChoice | null {
  try {
    return parseConsent(localStorage.getItem(CONSENT_KEY));
  } catch {
    return null;
  }
}

/** O Measurement ID é público por natureza (vai na URL do script), mas nunca vai hardcoded aqui. */
export function getMeasurementId(): string {
  try {
    const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
    return (env?.VITE_GA_MEASUREMENT_ID ?? '').trim();
  } catch {
    return '';
  }
}

function isTrackingBlocked(): boolean {
  try {
    if (isOptedOut()) return true;
    const w = window as unknown as { doNotTrack?: string };
    return navigator.doNotTrack === '1' || w.doNotTrack === '1';
  } catch {
    return true;
  }
}

function pushGtag(...args: unknown[]): void {
  try {
    window.dataLayer = window.dataLayer ?? [];
    window.dataLayer.push(args);
  } catch {
    /* sem window: ignora */
  }
}

let scriptLoading = false;
let scriptLoaded = false;

function loadGtagScript(id: string): void {
  if (scriptLoaded || scriptLoading) return;
  try {
    if (document.head.querySelector(`script[src^="${GTAG_URL}"]`)) {
      scriptLoaded = true;
      return;
    }
    scriptLoading = true;
    const s = document.createElement('script');
    s.async = true;
    s.src = `${GTAG_URL}?id=${encodeURIComponent(id)}`;
    s.onload = () => {
      scriptLoaded = true;
      scriptLoading = false;
    };
    s.onerror = () => {
      scriptLoading = false;
    };
    document.head.appendChild(s);
    // Estes comandos ficam na fila do dataLayer até o script carregar.
    pushGtag('js', new Date());
    pushGtag('config', id, { send_page_view: false, anonymize_ip: true });
  } catch {
    scriptLoading = false;
  }
}

/**
 * Reaplica um consentimento 'aceito' já guardado (visita de retorno):
 * libera só a medição (`analytics_storage`). Sem window ou sem
 * consentimento guardado, não faz nada.
 */
export function grantStoredConsent(): void {
  if (getConsent() !== 'aceito') return;
  try {
    window.gtag?.('consent', 'update', { analytics_storage: 'granted' });
  } catch {
    /* sem window: ignora */
  }
}

/**
 * Prepara o gtag (stub + consentimento padrão negado) e, para quem já
 * aceitou antes, carrega o script e libera a medição. Sem Measurement ID,
 * sem janela ou com rastreamento bloqueado, não faz nada.
 */
export function initGA(): void {
  const id = getMeasurementId();
  if (!id) return;
  try {
    if (typeof window === 'undefined' || isTrackingBlocked()) return;
    if (!window.gtag) {
      window.dataLayer = window.dataLayer ?? [];
      window.gtag = (...args: unknown[]) => {
        pushGtag(...args);
      };
      window.gtag('consent', 'default', {
        analytics_storage: 'denied',
        ad_storage: 'denied',
        ad_user_data: 'denied',
        ad_personalization: 'denied',
      });
    }
    if (getConsent() === 'aceito') {
      loadGtagScript(id);
      // Visita de retorno: o consentimento já foi dado, mas o default desta
      // sessão continua negado — é preciso liberar a medição de novo.
      grantStoredConsent();
    }
  } catch {
    /* sem window: ignora */
  }
}

/**
 * Grava a escolha e aplica na hora. Aceitar carrega o script e libera só a
 * medição (`analytics_storage`). Recusar não baixa nada e nega tudo de novo
 * (vale também para quem tinha aceitado antes e mudou de ideia).
 */
export function setConsent(choice: ConsentChoice): void {
  try {
    localStorage.setItem(CONSENT_KEY, choice);
  } catch {
    /* sem localStorage: a escolha só vale nesta sessão */
  }
  try {
    if (typeof window === 'undefined') return;
    if (choice === 'aceito') {
      const id = getMeasurementId();
      if (!id || isTrackingBlocked()) return;
      loadGtagScript(id);
      window.gtag?.('consent', 'update', { analytics_storage: 'granted' });
    } else {
      window.gtag?.('consent', 'update', {
        analytics_storage: 'denied',
        ad_storage: 'denied',
        ad_user_data: 'denied',
        ad_personalization: 'denied',
      });
    }
  } catch {
    /* ignora */
  }
}

export const TAB_TITLES: Record<ActiveTab, string> = {
  search: 'Busca',
  favs: 'Favoritos',
  map: 'Mapa',
  sitpass: 'SitPass',
};

/** Caminho da aba no app (SPA sem rotas): usado como page_path do page_view. */
export function tabPagePath(tab: ActiveTab): string {
  return `/${tab}`;
}

/** page_view da aba atual. Só envia com consentimento aceito e ID configurado. */
export function gaPageView(tab: ActiveTab): void {
  if (getConsent() !== 'aceito' || !getMeasurementId() || isTrackingBlocked()) return;
  try {
    window.gtag?.('event', 'page_view', {
      page_path: tabPagePath(tab),
      page_title: `Cadê meu Baú? — ${TAB_TITLES[tab]}`,
    });
  } catch {
    /* ignora */
  }
}

/** Evento genérico do GA4. Só envia com consentimento aceito e ID configurado. */
export function gaEvent(name: string, params?: Record<string, string | number>): void {
  if (getConsent() !== 'aceito' || !getMeasurementId() || isTrackingBlocked()) return;
  try {
    window.gtag?.('event', name, params ?? {});
  } catch {
    /* ignora */
  }
}
