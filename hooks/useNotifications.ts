import { useState, useCallback, useRef, useEffect } from 'react';
import { BusLine, FavoriteItem } from '../types';
import { haptic } from '../utils';
import { registerAlert, unregisterAlert, consultarAlertasAtivos, pedirPermissaoNotificacao, permissaoNotificacaoAtual } from './usePushNotifications';
import { limparAlertasLocais } from '../utils/alertasLocais';
import { checkDelay } from '../utils/delayAlerts';
import { avisar, confirmar } from '../utils/popup';
import {
  ehAppNativo,
  textoPermissaoNegada,
  urlConfiguracoesApp,
} from '../utils/permissaoNotificacao';

export function useNotifications() {
  const [activeAlerts, setActiveAlerts] = useState<Record<string, number>>(() => {
    try { return JSON.parse(localStorage.getItem('cade_meu_bau_alerts') || '{}'); } catch { return {}; }
  });
  const [notifPermission, setNotifPermission] = useState<NotificationPermission>(
    // Dentro do APK quem manda é a permissão nativa; a do navegador
    // responde "negada" sempre e mostraria bloqueio falso. Começa em
    // 'default' e o efeito abaixo lê o estado nativo de verdade.
    () => (ehAppNativo() ? 'default' : 'Notification' in window ? Notification.permission : 'denied')
  );

  useEffect(() => {
    if (!ehAppNativo()) return;
    let vivo = true;
    void permissaoNotificacaoAtual().then(estado => {
      if (vivo) setNotifPermission(estado);
    });
    return () => { vivo = false; };
  }, []);
  const [showAlertModal, setShowAlertModal] = useState<string | null>(null);
  const activeAlertsRef = useRef(activeAlerts);
  const lastCheckedLinesRef = useRef<string>('');
  const lastDelayCheckedRef = useRef<string>('');

  const updateActiveAlerts = useCallback((updater: (prev: Record<string, number>) => Record<string, number>) => {
    setActiveAlerts(prev => {
      const next = updater(prev);
      activeAlertsRef.current = next;
      localStorage.setItem('cade_meu_bau_alerts', JSON.stringify(next));
      return next;
    });
  }, []);

  // Alerta de uma vez que já disparou/expirou no Worker sai da lista
  // local (e o selo do sino zera junto, pois conta esta lista).
  // Confere ao abrir, ao voltar ao app e a cada minuto com o app aberto.
  useEffect(() => {
    let vivo = true;
    const conferir = async () => {
      const atuais = activeAlertsRef.current;
      if (Object.keys(atuais).length === 0) return;
      let criadosEm: Record<string, number> = {};
      let chavesWorker: Record<string, string> = {};
      try { criadosEm = JSON.parse(localStorage.getItem('cade_meu_bau_alerts_criados') || '{}'); } catch { /* segue sem carimbo */ }
      try { chavesWorker = JSON.parse(localStorage.getItem('cade_meu_bau_worker_alert_keys') || '{}'); } catch { /* segue sem chave */ }
      const chaves = Object.keys(atuais)
        .map(chave => chavesWorker[chave])
        .filter((chave): chave is string => Boolean(chave));
      const ativas = await consultarAlertasAtivos(chaves);
      if (!vivo) return;
      const limpeza = limparAlertasLocais(atuais, criadosEm, chavesWorker, ativas, Date.now());
      localStorage.setItem('cade_meu_bau_alerts_criados', JSON.stringify(limpeza.criadosEm));
      if (limpeza.removidos.length === 0) return;
      for (const chave of limpeza.removidos) delete chavesWorker[chave];
      localStorage.setItem('cade_meu_bau_worker_alert_keys', JSON.stringify(chavesWorker));
      updateActiveAlerts(() => limpeza.alertas);
    };
    void conferir();
    const intervalo = window.setInterval(() => { void conferir(); }, 60_000);
    const aoVoltar = () => { if (document.visibilityState === 'visible') void conferir(); };
    document.addEventListener('visibilitychange', aoVoltar);
    return () => {
      vivo = false;
      window.clearInterval(intervalo);
      document.removeEventListener('visibilitychange', aoVoltar);
    };
  }, [updateActiveAlerts]);

  const requestNotifPermission = useCallback(async (): Promise<boolean> => {
    // Canal certo: nativo dentro do APK, navegador fora dele.
    const granted = await pedirPermissaoNotificacao();
    setNotifPermission(await permissaoNotificacaoAtual());
    return granted;
  }, []);

  const sendNotification = useCallback(async (title: string, body: string) => {
    // Dentro do APK a notificação chega pelo FCM (Worker); a API do
    // navegador não existe na WebView.
    if (ehAppNativo()) return;
    if (Notification.permission !== 'granted') return;
    try {
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.ready;
        await reg.showNotification(title, {
          body,
          icon: '/icons/icon-192x192.png',
          badge: '/icons/icon-72x72.png',
          tag: 'cade-meu-bau',
          renotify: true,
          vibrate: [200, 100, 200],
        } as NotificationOptions & { renotify: boolean; vibrate: number[] });
      } else {
        new Notification(title, { body, icon: '/icons/icon-192x192.png' });
      }
    } catch (err) {
      console.warn('Notificação falhou:', err);
      try { new Notification(title, { body }); } catch { /* ignore */ }
    }
  }, []);

  const removeAlert = useCallback((lineKey: string) => {
    haptic(40);
    updateActiveAlerts(prev => {
      const next = { ...prev };
      delete next[lineKey];
      return next;
    });

    try {
      const criadosEm = JSON.parse(localStorage.getItem('cade_meu_bau_alerts_criados') || '{}');
      delete criadosEm[lineKey];
      localStorage.setItem('cade_meu_bau_alerts_criados', JSON.stringify(criadosEm));
    } catch { /* carimbo é só limpeza */ }

    // Remove também no Worker
    const workerKeys = JSON.parse(localStorage.getItem('cade_meu_bau_worker_alert_keys') || '{}');
    if (workerKeys[lineKey]) {
      unregisterAlert(workerKeys[lineKey]);
      delete workerKeys[lineKey];
      localStorage.setItem('cade_meu_bau_worker_alert_keys', JSON.stringify(workerKeys));
    }
  }, [updateActiveAlerts]);

  const setAlert = useCallback(async (lineKey: string, minutes: number) => {
    const granted = await requestNotifPermission();
    if (!granted) {
      if (ehAppNativo()) {
        // Já negada uma vez, o Android não pede de novo: orienta o
        // caminho nas Configurações e oferece o atalho pra tela do app.
        const abrir = await confirmar({
          titulo: 'Notificações',
          mensagem: textoPermissaoNegada(true),
          textoConfirmar: 'Abrir configurações',
          textoCancelar: 'Entendi',
        });
        if (abrir) {
          try { window.location.assign(urlConfiguracoesApp()); } catch { /* caminho manual já explicado */ }
        }
      } else {
        void avisar(textoPermissaoNegada(false), 'Notificações');
      }
      return;
    }

    haptic([40, 30, 60]);

    // Alerta local (funciona com app aberto), com carimbo de criação
    // para expirar junto com a janela de 6h do Worker.
    try {
      const criadosEm = JSON.parse(localStorage.getItem('cade_meu_bau_alerts_criados') || '{}');
      criadosEm[lineKey] = Date.now();
      localStorage.setItem('cade_meu_bau_alerts_criados', JSON.stringify(criadosEm));
    } catch { /* sem carimbo, a limpeza carimba na conferência */ }
    updateActiveAlerts(prev => ({ ...prev, [lineKey]: minutes }));
    setShowAlertModal(null);

    // Alerta em background via Worker. Ao registrar, o Worker manda a
    // confirmação na hora pelo canal do aparelho (FCM no APK, Web Push
    // no PWA) — por isso nada de confirmação local duplicada aqui.
    const [sId, lineNumber] = lineKey.split('::');
    const result = await registerAlert(sId, lineNumber, minutes);
    if (result.ok && result.key) {
      const workerKeys = JSON.parse(localStorage.getItem('cade_meu_bau_worker_alert_keys') || '{}');
      workerKeys[lineKey] = result.key;
      localStorage.setItem('cade_meu_bau_worker_alert_keys', JSON.stringify(workerKeys));
    }

    if (ehAppNativo()) {
      // Com o app aberto, o Android não mostra o push na bandeja: o
      // modal próprio confirma na tela, e a notificação do Worker
      // fica registrada para quando fechar o app.
      await avisar(
        `Linha ${lineNumber} no ponto ${sId}: avisamos quando o baú estiver a ${minutes} min — mesmo com o app fechado.`,
        'Alerta configurado!'
      );
    } else if (!result.ok) {
      // Sem registro no Worker, o alerta local ainda vale com o app
      // aberto: confirma pela notificação do navegador.
      await sendNotification(
        'Alerta configurado!',
        `Linha ${lineNumber} no ponto ${sId}: você será avisado quando o baú estiver a ${minutes} min.`
      );
    }
  }, [requestNotifPermission, updateActiveAlerts, sendNotification]);

  const checkAlerts = useCallback(async (lines: BusLine[]) => {
    const alerts = activeAlertsRef.current;
    if (Object.keys(alerts).length === 0) return;

    const fingerprint = lines.map(l => `${l.stopSource}:${l.number}:${l.nextArrival}`).join('|');
    if (fingerprint === lastCheckedLinesRef.current) return;
    lastCheckedLinesRef.current = fingerprint;

    for (const line of lines) {
      const key = `${line.stopSource ?? ''}::${line.number}`;
      const alertMinutes = alerts[key];
      if (alertMinutes === undefined) continue;
      const nextStr = line.nextArrival ?? '';
      if (nextStr === 'SEM PREVISÃO') continue;
      const isNow = nextStr.toLowerCase().includes('agora');
      const mins = isNow ? 0 : parseInt(nextStr.replace(/\D/g, '')) || 999;
      if (mins <= alertMinutes) {
        const msg = isNow
          ? `O baú ${line.number} está chegando AGORA no ponto ${line.stopSource}!`
          : `O baú ${line.number} chega em ${mins} min no ponto ${line.stopSource}!`;
        await sendNotification('Baú chegando!', msg);
        haptic([100, 50, 100]);
        removeAlert(key);
      }
    }
  }, [removeAlert, sendNotification]);

  // ── Atraso escorregando ────────────────────────────────────────────────────
  // Se a previsão de um favorito (ou de uma linha com alerta) piorar 10 min
  // ou mais em relação à primeira previsão vista, avisa uma vez que o ônibus
  // atrasou e qual é o próximo. Linhas que não são favoritas nem têm alerta
  // não são acompanhadas, para não notificar por qualquer busca.
  const checkDelayAlerts = useCallback(async (lines: BusLine[], favorites: FavoriteItem[]) => {
    const alerts = activeAlertsRef.current;
    if (lines.length === 0) return;

    const fingerprint = lines.map(l => `${l.stopSource}:${l.number}:${l.nextArrival}:${l.subsequentArrival}`).join('|');
    if (fingerprint === lastDelayCheckedRef.current) return;
    lastDelayCheckedRef.current = fingerprint;

    const now = Date.now();
    for (const line of lines) {
      const sId = line.stopSource ?? '';
      const key = `${sId}::${line.number}`;
      const isWatched =
        favorites.some(f => f.stopId === sId && f.lineNumber === line.number) ||
        alerts[key] !== undefined;
      if (!isWatched) continue;
      const alert = checkDelay(key, line.number, sId, line.nextArrival, line.subsequentArrival, now);
      if (!alert) continue;
      const msg = alert.nextTime
        ? `O ${line.number} das ${alert.firstTime} já atrasou ${alert.delayMin} min — próximo sai às ${alert.nextTime}.`
        : `O ${line.number} das ${alert.firstTime} já atrasou ${alert.delayMin} min.`;
      await sendNotification('Seu ônibus está atrasando', msg);
      haptic([100, 50, 100]);
    }
  }, [sendNotification]);

  return {
    activeAlerts,
    activeAlertsRef,
    notifPermission,
    showAlertModal,
    setShowAlertModal,
    removeAlert,
    setAlert,
    checkAlerts,
    checkDelayAlerts,
    sendNotification,
    requestNotifPermission,
  };
}
