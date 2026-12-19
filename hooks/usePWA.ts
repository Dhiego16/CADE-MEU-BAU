import { useState, useEffect, useRef, useCallback } from 'react';
import { haptic } from '../utils';
import { trackEvent } from '../utils/analytics';
import { ehAppNativo } from '../utils/apkUpdate';
import {
  APK_URL,
  BUSCA_OK_EVENT,
  InstallOffer,
  InstallPlatform,
  detectInstallPlatform,
  installOffer,
  isStandaloneInstalled,
  getVisits,
  hasSeenValue,
  isSnoozed,
  recordVisit,
  shouldShowInstallOffer,
  snoozeInstall,
} from '../utils/pwaInstall';

export interface UsePWAReturn {
  showInstallBanner: boolean;
  showIosInstructions: boolean;
  showUpdateBanner: boolean;
  isInstalled: boolean;
  isIosDevice: boolean;
  installPlatform: InstallPlatform;
  /** Android: 'apk' (baixar o app oficial). iPhone/PC: 'pwa' (instalar). */
  offer: InstallOffer;
  handleInstall: () => Promise<void>;
  /** Baixa o APK oficial (botao do tutorial Android). */
  downloadApk: () => void;
  dismissInstallBanner: () => void;
  setShowIosInstructions: (v: boolean) => void;
  applyUpdate: () => void;
}

interface DeferredPrompt {
  prompt: () => void;
  userChoice: Promise<{ outcome: string }>;
}

export function usePWA(): UsePWAReturn {
  const [showInstallBanner, setShowInstallBanner] = useState(false);
  const [showIosInstructions, setShowIosInstructions] = useState(false);
  // Dentro do APK ja e o aplicativo instalado: convite de instalacao
  // (banner e modal) nunca aparece la, em nenhuma via.
  const appNativo = ehAppNativo();
  const [isInstalled, setIsInstalled] = useState(() =>
    appNativo ||
    isStandaloneInstalled(
      window.matchMedia('(display-mode: standalone)').matches,
      (navigator as Navigator & { standalone?: boolean }).standalone,
    )
  );
  const [showUpdateBanner, setShowUpdateBanner] = useState(false);

  const swRegistrationRef = useRef<ServiceWorkerRegistration | null>(null);
  const deferredPromptRef = useRef<DeferredPrompt | null>(null);
  const promptShownRef = useRef(false);
  const bannerVisibleRef = useRef(false);
  const installedRef = useRef(isInstalled);
  installedRef.current = isInstalled;

  const installPlatform = detectInstallPlatform(navigator.userAgent, navigator.maxTouchPoints);
  const offer = installOffer(installPlatform);
  const isIosDevice = installPlatform === 'iphone-safari' || installPlatform === 'ipad-safari' || installPlatform === 'ios-outro';

  const hideInstallBanner = useCallback(() => {
    bannerVisibleRef.current = false;
    promptShownRef.current = false;
    setShowInstallBanner(false);
  }, []);

  // ── Banner de instalação: desde a 1ª visita; fechar é "depois" ───────────
  useEffect(() => {
    // Android com PWA ja instalado tambem ve o convite: a oferta e migrar
    // para o APK oficial. Nas outras plataformas, instalado nao convida.
    if (appNativo || (isInstalled && offer !== 'apk')) return;

    recordVisit(localStorage);

    const tryShow = () => {
      if (appNativo || installedRef.current || bannerVisibleRef.current) return;
      // Firefox de PC não instala PWA: não prometer o que não dá.
      if (installPlatform === 'desktop-outro') return;
      const visits = getVisits(localStorage);
      const ok = shouldShowInstallOffer({
        platform: installPlatform,
        installed: installedRef.current,
        appNativo,
        snoozed: isSnoozed(localStorage, Date.now(), visits),
        seenValue: hasSeenValue(localStorage),
      });
      if (!ok) return;
      bannerVisibleRef.current = true;
      setShowInstallBanner(true);
      if (!promptShownRef.current) {
        promptShownRef.current = true;
        trackEvent('install_prompt_shown');
      }
    };

    const timers: Array<ReturnType<typeof setTimeout>> = [];

    const onPrompt = (e: Event) => {
      e.preventDefault();
      deferredPromptRef.current = e as unknown as DeferredPrompt;
      tryShow();
    };

    const onInstalled = () => {
      installedRef.current = true;
      setIsInstalled(true);
      // No Android instalar o PWA nao encerra o convite: ele vira o convite
      // para baixar o APK. Nas outras plataformas, some de vez.
      if (offer !== 'apk') hideInstallBanner();
      trackEvent('app_installed');
    };

    const onBuscaOk = () => tryShow();

    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    window.addEventListener(BUSCA_OK_EVENT, onBuscaOk);
    // Respiro de 6s na 1ª visita: a pessoa vê o app antes do convite;
    // busca com resultado chama tryShow na hora (onBuscaOk).
    timers.push(setTimeout(tryShow, 6000));

    return () => {
      timers.forEach(clearTimeout);
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
      window.removeEventListener(BUSCA_OK_EVENT, onBuscaOk);
    };
  }, [isInstalled, appNativo, hideInstallBanner, installPlatform, isIosDevice, offer]);

  // ── Service Worker update detection ───────────────────────────────────────
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;

    navigator.serviceWorker.ready.then(reg => {
      swRegistrationRef.current = reg;
      if (reg.waiting) setShowUpdateBanner(true);
      reg.addEventListener('updatefound', () => {
        const nw = reg.installing;
        if (!nw) return;
        nw.addEventListener('statechange', () => {
          if (nw.state === 'installed' && navigator.serviceWorker.controller) {
            setShowUpdateBanner(true);
          }
        });
      });
    });

    let refreshing = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!refreshing) { refreshing = true; window.location.reload(); }
    });
  }, []);

  const handleInstall = async () => {
    if (appNativo) return;
    haptic(50);
    // Android: abre o tutorialzinho de instalacao antes de baixar, para a
    // pessoa nao travar no aviso do Play Protect/fonte desconhecida. O
    // download em si sai do botao do tutorial (downloadApk).
    if (offer === 'apk') {
      hideInstallBanner();
      setShowIosInstructions(true);
      return;
    }
    const deferred = deferredPromptRef.current;
    if (deferred) {
      deferredPromptRef.current = null;
      deferred.prompt();
      try {
        const choice = await deferred.userChoice;
        if (choice?.outcome === 'accepted') {
          trackEvent('install_accepted');
          hideInstallBanner();
        } else {
          // "Não, obrigado" no prompt nativo: trata como "depois"
          snoozeInstall(localStorage, Date.now(), getVisits(localStorage));
          hideInstallBanner();
        }
      } catch { hideInstallBanner(); }
    } else {
      setShowIosInstructions(true);
    }
  };

  const downloadApk = () => {
    if (appNativo) return;
    haptic(50);
    trackEvent('apk_download_click');
    snoozeInstall(localStorage, Date.now(), getVisits(localStorage));
    hideInstallBanner();
    setShowIosInstructions(false);
    window.location.href = APK_URL;
  };

  const dismissInstallBanner = () => {
    snoozeInstall(localStorage, Date.now(), getVisits(localStorage));
    hideInstallBanner();
    haptic(30);
  };

  const applyUpdate = () => {
    const reg = swRegistrationRef.current;
    if (reg?.waiting) reg.waiting.postMessage({ type: 'SKIP_WAITING' });
    setShowUpdateBanner(false);
  };

  return {
    showInstallBanner,
    showIosInstructions,
    showUpdateBanner,
    isInstalled,
    isIosDevice,
    installPlatform,
    offer,
    handleInstall,
    downloadApk,
    dismissInstallBanner,
    setShowIosInstructions: (v: boolean) => { if (!appNativo || !v) setShowIosInstructions(v); },
    applyUpdate,
  };
}
