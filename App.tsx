import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { ActiveTab, BusLine, LeafletMap, LeafletMarker, PontoDataWithMarker } from './types';
import { haptic, shareLine, REFRESH_INTERVAL, SPLASH_DURATION } from './utils';
import { buildTheme } from './utils/theme';
import { resolverTemaClaro, temEscolhaManual, TEMA_KEY, TEMA_MANUAL_KEY } from './utils/temaPadrao';
import { useBusSearch } from './hooks/useBusSearch';
import { useFavorites } from './hooks/useFavorites';
import { useNotifications } from './hooks/useNotifications';
import { useRecurringAlerts } from './hooks/useRecurringAlerts';
import { useSitpass } from './hooks/useSitpass';
import { usePWA } from './hooks/usePWA';
import { usePullToRefresh } from './hooks/usePullToRefresh';
import { useNearbyStops } from './hooks/useNearbyStops';
import { useTripMode } from './hooks/useTripMode';
import { useRoutines } from './hooks/useRoutines';
import { useCloudSync } from './hooks/useCloudSync';
import { useSitpassVault } from './hooks/useSitpassVault';
import { useRoutineTracking } from './hooks/useRoutineTracking';

// Components
import SplashScreen from './components/SplashScreen';
import AppHeader from './components/AppHeader';
import BottomNav from './components/BottomNav';
import PWABanners from './components/PWABanners';
import TripModeOverlay from './components/TripModeOverlay';
import RoutineCard from './components/RoutineCard';
import RoutineManager from './components/RoutineManager';
import SuggestionCard from './components/SuggestionCard';

// Modals
import GuidedTour, { TOUR_STEPS, TOUR_DONE_KEY } from './components/GuidedTour';
import FavoriteHintTour from './components/FavoriteHintTour';
import AlertModal from './components/modals/AlertModal';
import AlertsPanel from './components/modals/AlertsPanel';
import NicknameModal from './components/modals/NicknameModal';
import IosInstallModal from './components/modals/IosInstallModal';

// Tabs
import SearchTab from './components/tabs/SearchTab';
import RouteTab from './components/tabs/RouteTab';
import FavsTab from './components/tabs/FavsTab';
import SitPassTab from './components/tabs/SitPassTab';
import MapTab from './components/tabs/MapTab';
import PopupHost from './components/PopupHost';
import AtualizacaoApkHost from './components/AtualizacaoApkHost';
import AccountPanel from './components/AccountPanel';
import { avisar } from './utils/popup';
import { ehAppNativo } from './utils/permissaoNotificacao';
import { verificarAtualizacaoApk } from './utils/apkUpdate';
import { camposBuscaVazios } from './utils/limparBusca';
import { decidirAtualizacaoNaVolta } from './utils/voltaAoApp';
import {
  chooseFavoriteHintLine,
  localDateKey,
  markFavoriteHintShown,
  readFavoriteHintLastShown,
  shouldShowFavoriteHint,
} from './utils/favoriteHint';

import { trackEvent, markSearchSource } from './utils/analytics';
import { Suggestion, suggestNow, recordUsage, normalizeStop } from './utils/usage';

import PONTOS_DATA from './pontos.json';
import { findExtraStop } from './utils/pontosExtras';

interface MiniMapConfig {
  key: string;
  lineNumber: string;
  stopLat: number;
  stopLng: number;
  stopNome: string;
  stopId?: string;
  stopConhecido?: boolean;
  destination: string;
}

const App: React.FC = () => {
  // ── Theme & tab ────────────────────────────────────────────────────────────
  // Atalhos do ícone do PWA abrem com ?tab=search|favs|sitpass|route
  const initialTabParam = useRef<ActiveTab | null>((() => {
    try {
      const t = new URLSearchParams(window.location.search).get('tab');
      return t === 'search' || t === 'favs' || t === 'sitpass' || t === 'route' ? t : null;
    } catch { return null; }
  })());
  const [activeTab, setActiveTab] = useState<ActiveTab>(initialTabParam.current ?? 'search');
  const [isSplash, setIsSplash] = useState(true);
  // Tema padrão segue o aparelho; escolha manual no botão sol/lua manda.
  const temaManualRef = useRef(false);
  const [lightTheme, setLightTheme] = useState(() => {
    try {
      const salvo = localStorage.getItem(TEMA_KEY);
      const manual = localStorage.getItem(TEMA_MANUAL_KEY);
      temaManualRef.current = temEscolhaManual(salvo, manual);
      const sistemaClaro = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-color-scheme: light)').matches
        : false;
      return resolverTemaClaro(salvo, manual, sistemaClaro);
    } catch { return false; }
  });

  // ── Tour guiado (primeira abertura) ──────────────────────────────────────
  const [showTour, setShowTour] = useState(false);
  const [tourStep, setTourStep] = useState(0);

  // ── Aviso guiado de favoritar (busca manual, sem favoritos, 1x/dia) ─────
  const [favoriteHint, setFavoriteHint] = useState<{
    searchId: number;
    targetKey: string;
    lineNumber: string;
  } | null>(null);
  // Busca já avaliada para o aviso: fechar o balão não faz ele voltar na
  // mesma busca, e quem já tinha favorito ao buscar não recebe o aviso
  // depois só por desfavoritar.
  const favoriteHintAttemptedSearchRef = useRef<number | null>(null);

  const finishTour = useCallback(() => {
    try { localStorage.setItem(TOUR_DONE_KEY, 'true'); } catch { /* ignore */ }
    setShowTour(false);
    haptic(50);
  }, []);

  // Vai para o passo n e, quando o passo é uma aba, abre aquela aba para o
  // usuário ver o conteúdo dela.
  const goToTourStep = useCallback((n: number) => {
    const next = Math.max(0, Math.min(TOUR_STEPS.length - 1, n));
    const tab = TOUR_STEPS[next].tab;
    if (tab) setActiveTab(tab);
    setTourStep(next);
    haptic(30);
  }, []);

  // ── Filters ────────────────────────────────────────────────────────────────
  const [destFilter, setDestFilter] = useState('');

  // ── MiniMap ────────────────────────────────────────────────────────────────
  const [activeMiniMap, setActiveMiniMap] = useState<MiniMapConfig | null>(null);
  const [miniMapRefreshKey, setMiniMapRefreshKey] = useState(0);

  // ── Map state ──────────────────────────────────────────────────────────────
  const [mapReady, setMapReady] = useState(false);
  const [locationError, setLocationError] = useState(false);
  const [showMapOnboarding, setShowMapOnboarding] = useState(() => {
    try { return !localStorage.getItem('cade_meu_bau_map_onboarding_done'); } catch { return true; }
  });
  const [selectedStop, setSelectedStop] = useState<{ id: string; nome: string } | null>(null);
  const [stopLines, setStopLines] = useState<BusLine[]>([]);
  const [stopLinesLoading, setStopLinesLoading] = useState(false);
  const [stopLinesError, setStopLinesError] = useState<string | null>(null);
  const [stopLiveLinesMap, setStopLiveLinesMap] = useState<Record<string, boolean>>({});
  const [mapRefreshCountdown, setMapRefreshCountdown] = useState(15);

  // ── Map refs ───────────────────────────────────────────────────────────────
  const mapRef = useRef<HTMLDivElement | null>(null);
  const leafletMapRef = useRef<LeafletMap | null>(null);
  const markersRef = useRef<LeafletMarker[]>([]);
  const pontosDataRef = useRef<PontoDataWithMarker[]>([]);
  const leafletLoadingRef = useRef(false);
  const userLocationRef = useRef<{ lat: number; lng: number } | null>(null);
  const filtrarMarkersPorRaioRef = useRef<((lat: number, lng: number) => void) | null>(null);
  const selectedStopRef = useRef<{ id: string; nome: string } | null>(null);
  const mapRefreshTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const prevTabRef = useRef<string>('');
  // A rolagem do app é desta div interna (a janela não rola: o layout é
  // h-screen overflow-hidden). Quem precisa voltar ao topo usa este ref.
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const pontoCacheRef = useRef<Map<string, { data: BusLine[]; ts: number }>>(new Map());

  // ── Hooks ──────────────────────────────────────────────────────────────────
  const pwa = usePWA();
  const notifications = useNotifications();
  const recurringAlertsHook = useRecurringAlerts();
  const [showAlertsPanel, setShowAlertsPanel] = useState(false);
  const [showAccount, setShowAccount] = useState(false);
  const sitpass = useSitpass();
  const { nearbyStops, locationStatus, requestLocation } = useNearbyStops();

  const {
    busLines, setBusLines,
    favoriteBusLines, setFavoriteBusLines,
    vanishedLines,
    stopId, setStopId,
    lineFilter, setLineFilter,
    isLoading, isFavoritesLoading,
    errorMsg, setErrorMsg,
    countdown, setCountdown,
    staleData,
    searchUpdatedAt, favsUpdatedAt, lastCompletedSearch,
    searchHistory,
    liveLineMap,
    mergeLines,
    handleSearch,
    limparBusca,
    loadFavoritesSchedules,
    performSearch,
  } = useBusSearch();

  // ── Meu Trajeto ────────────────────────────────────────────────────────────
  const routinesHook = useRoutines();

  const favoritesHook = useFavorites(stopId);
  const cloud = useCloudSync(
    favoritesHook.favorites, favoritesHook.setFavorites,
    routinesHook.routines, routinesHook.replaceRoutines,
  );
  const vault = useSitpassVault(cloud);
  const {
    favorites, setFavorites,
    removingFavKey,
    editingNickname, setEditingNickname,
    nicknameInput, setNicknameInput,
    startLongPress, cancelLongPress,
    saveNickname,
  } = favoritesHook;

  const toggleFavorite = useCallback((line: BusLine) => {
    const sId = line.stopSource ?? stopId;
    const wasFav = favorites.some(f => f.stopId === sId && f.lineNumber === line.number);
    trackEvent(wasFav ? 'favorite_remove' : 'favorite_add', { line: line.number, stop: sId });
    favoritesHook.toggleFavorite(line, setFavoriteBusLines);
  }, [favoritesHook, setFavoriteBusLines, favorites, stopId]);

  // Apagar o número do ponto volta à tela inicial da Busca: limpa também
  // o filtro de linha e o de destino, e descarta os resultados na tela
  // (pontos próximos + barrinha do Natal do Bem reaparecem, pois a
  // SearchTab deriva tudo de busLines/isLoading/errorMsg). Só dispara
  // quando o campo fica vazio — digitar normalmente não limpa nada, e as
  // buscas programáticas (histórico, próximos, Natal do Bem, nome) usam
  // setStopId direto, sem passar por aqui.
  const handleStopIdChange = useCallback((val: string) => {
    setStopId(val);
    if (camposBuscaVazios(val, '')) {
      setLineFilter('');
      setDestFilter('');
      limparBusca();
    }
  }, [setStopId, setLineFilter, limparBusca]);

  const loadFavoritesWithCurrentFavs = useCallback(() => {
    loadFavoritesSchedules(favorites);
  }, [loadFavoritesSchedules, favorites]);

  const theme = useMemo(() => buildTheme(lightTheme), [lightTheme]);

  // Troca de tema instantânea: desliga as transições por um instante pra não
  // animar centenas de elementos (e o blur do vidro) ao mesmo tempo.
  const toggleTheme = useCallback(() => {
    const root = document.documentElement;
    root.classList.add('theme-switching');
    const novo = !lightTheme;
    temaManualRef.current = true;
    try {
      localStorage.setItem(TEMA_KEY, novo ? 'light' : 'dark');
      localStorage.setItem(TEMA_MANUAL_KEY, '1');
    } catch { /* ignore */ }
    setLightTheme(novo);
    window.setTimeout(() => root.classList.remove('theme-switching'), 200);
    trackEvent('theme_toggle');
  }, [lightTheme]);

  // ── Sugestão por horário + contagem de abas ────────────────────────────────
  const [suggestion, setSuggestion] = useState<Suggestion | null>(null);
  useEffect(() => {
    if (activeTab === 'search' || activeTab === 'favs') setSuggestion(suggestNow());
    trackEvent('tab_view', { tab: activeTab });
  }, [activeTab]);

  // ── Trip Mode ──────────────────────────────────────────────────────────────
  const tripMode = useTripMode(notifications.sendNotification);

  // ── Helpers ────────────────────────────────────────────────────────────────
  const parseTime = (t?: string): number => {
    if (!t || t === 'SEM PREVISÃO') return 9999;
    if (t.toLowerCase().includes('agora')) return 0;
    return parseInt(t.replace(/\D/g, '')) || 9999;
  };

  const processLines = useCallback((lines: BusLine[]) => {
    if (!destFilter.trim()) return lines;
    const q = destFilter.trim().toUpperCase();
    return lines.filter(l => l.destination.toUpperCase().includes(q) || l.number.toUpperCase().includes(q));
  }, [destFilter]);

  const displayedBusLines = useMemo(() => processLines(busLines), [busLines, processLines]);

  // Decide o aviso de favoritar quando uma busca manual termina com
  // resultado. Com outro tour/modal aberto, adia (não consome a busca);
  // a data de exibição só é gravada quando o destaque aparece de verdade.
  useEffect(() => {
    if (!lastCompletedSearch) return;
    if (favoriteHintAttemptedSearchRef.current === lastCompletedSearch.id) return;
    if (activeTab !== 'search') return;

    const popupAberto = typeof document !== 'undefined' &&
      !!document.querySelector('[role="alertdialog"]');
    const blocked = isSplash || showTour || !!notifications.showAlertModal ||
      showAlertsPanel || !!editingNickname || pwa.showIosInstructions ||
      showAccount || tripMode.isActive || popupAberto;
    if (blocked || isLoading) return;

    // Já tinha favorito quando buscou: consome esta busca sem avisar.
    if (favorites.length > 0) {
      favoriteHintAttemptedSearchRef.current = lastCompletedSearch.id;
      return;
    }

    const today = localDateKey();
    const lastShownDate = readFavoriteHintLastShown(localStorage);
    if (!shouldShowFavoriteHint({
      searchSource: lastCompletedSearch.source,
      favoritesCount: favorites.length,
      visibleLinesCount: displayedBusLines.length,
      isLoading,
      hasError: !!errorMsg,
      blocked,
      lastShownDate,
      today,
    })) {
      // Já mostrou hoje, ou a busca não foi manual: consome. Resultado
      // filtrado/vazio ou erro apenas adia — limpar o filtro pode revelar
      // a linha desta mesma busca manual.
      if (lastShownDate === today || lastCompletedSearch.source !== 'manual') {
        favoriteHintAttemptedSearchRef.current = lastCompletedSearch.id;
      }
      return;
    }

    const target = chooseFavoriteHintLine(displayedBusLines, lastCompletedSearch.lineFilter);
    if (!target) return;
    favoriteHintAttemptedSearchRef.current = lastCompletedSearch.id;
    setFavoriteHint({
      searchId: lastCompletedSearch.id,
      targetKey: `${target.stopSource ?? stopId}::${target.number}`,
      lineNumber: target.number,
    });
  }, [
    lastCompletedSearch, activeTab, isSplash, showTour,
    notifications.showAlertModal, showAlertsPanel, editingNickname,
    pwa.showIosInstructions, showAccount, tripMode.isActive, isLoading,
    favorites.length, displayedBusLines, errorMsg, stopId,
  ]);

  // O aviso some ao favoritar qualquer linha, trocar de aba, dar erro ou
  // a linha destacada sair dos resultados visíveis.
  useEffect(() => {
    if (!favoriteHint) return;
    const targetStillVisible = displayedBusLines.some(line =>
      `${line.stopSource ?? stopId}::${line.number}` === favoriteHint.targetKey);
    if (favorites.length > 0 || activeTab !== 'search' || !!errorMsg || !targetStillVisible) {
      setFavoriteHint(null);
    }
  }, [favoriteHint, favorites.length, activeTab, errorMsg, displayedBusLines, stopId]);
  const displayedFavLines = useMemo(() => processLines(favoriteBusLines), [favoriteBusLines, processLines]);

  // ── Paradas da linha no mapa (marcadores, sem traçado) ────────────────────
  const [linhaNoMapa, setLinhaNoMapa] = useState<{ numero: string; destino: string } | null>(null);
  const verParadasLinha = useCallback((numero: string, destino: string) => {
    setLinhaNoMapa({ numero, destino });
    setActiveTab('map');
  }, []);

  const cardProps = useMemo(() => ({
    stopId, favorites,
    activeAlerts: notifications.activeAlerts,
    lightTheme, theme,
    onToggleFavorite: toggleFavorite,
    onStartLongPress: startLongPress,
    onCancelLongPress: cancelLongPress,
    onRemoveAlert: notifications.removeAlert,
    onShowAlertModal: notifications.setShowAlertModal,
    onShare: (sId: string, lineNumber: string) => {
      trackEvent('share', { kind: 'line', line: lineNumber, stop: sId });
      return shareLine(sId, lineNumber);
    },
    onStartTrip: (line: BusLine) => {
      const sId = line.stopSource ?? stopId;
      trackEvent('trip_start', { line: line.number, stop: sId });
      recordUsage(sId, line.number);
      const coords = getStopCoords(sId);
      tripMode.startTrip(line, sId, coords.nome, coords.lat, coords.lng);
    },
    onVerParadasLinha: (line: BusLine) => verParadasLinha(line.number, line.destination),
  }), [stopId, favorites, notifications.activeAlerts, lightTheme, theme, toggleFavorite, startLongPress, cancelLongPress, notifications.removeAlert, notifications.setShowAlertModal, tripMode.startTrip, verParadasLinha]);

  const groupedFavLines = displayedFavLines.reduce<Record<string, BusLine[]>>((acc, line) => {
    const key = line.stopSource ?? 'desconhecido';
    if (!acc[key]) acc[key] = [];
    acc[key].push(line);
    return acc;
  }, {});

  const suggestionIsFavorite = !!suggestion && favorites.some(f =>
    normalizeStop(f.stopId) === suggestion.stopId && (!suggestion.line || f.lineNumber.toUpperCase() === suggestion.line));

  const getStopCoords = useCallback((stopSource: string) => {
    const normalizedId = stopSource.padStart(5, '0');
    const fromRef = pontosDataRef.current.find(p => p.id === normalizedId);
    if (fromRef) return { ...fromRef, conhecido: true };
    const fromJson = (PONTOS_DATA as Array<{ id: string; lat: number; lng: number; nome: string }>)
      .find(p => p.id === normalizedId);
    if (fromJson) return { ...fromJson, conhecido: true, marker: null as unknown as LeafletMarker };
    const fromExtra = findExtraStop(normalizedId);
    if (fromExtra) return { ...fromExtra, conhecido: true, marker: null as unknown as LeafletMarker };
    return { lat: -16.7200, lng: -49.0900, nome: `Ponto ${stopSource}`, id: stopSource, conhecido: false, marker: null as unknown as LeafletMarker };
  }, []);

  const routineTracking = useRoutineTracking(routinesHook.activeRoutine, performSearch, getStopCoords);

  const toggleMiniMap = useCallback((config: MiniMapConfig) => {
    setActiveMiniMap(prev => prev?.key === config.key ? null : { ...config });
  }, []);

  const shareStop = useCallback(async (pontoId: string, nomePonto: string) => {
    trackEvent('share', { kind: 'stop', stop: pontoId });
    const url = `${window.location.origin}?ponto=${pontoId}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: 'Cadê meu Baú?', text: `Ponto ${pontoId} — ${nomePonto}`, url });
      } else {
        await navigator.clipboard.writeText(url);
        void avisar('Link copiado!');
      }
    } catch { /* cancelado */ }
    haptic(30);
  }, []);

  const goToSearchWithStop = useCallback((pontoId: string) => {
    markSearchSource('map');
    setStopId(pontoId);
    setLineFilter('');
    setDestFilter('');
    setActiveTab('search');
    haptic(40);
    setTimeout(() => handleSearch(pontoId, ''), 120);
  }, [setStopId, setLineFilter, handleSearch]);

  const openSuggestion = useCallback(() => {
    if (!suggestion) return;
    const line = suggestion.line ?? '';
    trackEvent('suggestion_click');
    markSearchSource('suggestion');
    setStopId(suggestion.stopId);
    setLineFilter(line);
    setDestFilter('');
    setActiveTab('search');
    haptic(40);
    setTimeout(() => handleSearch(suggestion.stopId, line), 120);
  }, [suggestion, setStopId, setLineFilter, handleSearch]);

  // ── Map: buscar linhas do ponto ────────────────────────────────────────────
  const buscarLinhasPontoInterno = useCallback(async (pontoId: string) => {
    if (!pontoId) return;

    const cached = pontoCacheRef.current.get(pontoId);
    if (cached && Date.now() - cached.ts < 15000) {
      setStopLines(prev => prev.length === 0 ? cached.data : mergeLines(prev, cached.data));
      setStopLinesLoading(false);
      return;
    }

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      const res = await fetch(`/api/ponto?ponto=${pontoId}`, { signal: controller.signal });
      clearTimeout(timeout);
      if (!res.ok) { setStopLinesError('offline'); setStopLinesLoading(false); return; }
      const data = await res.json();
      if (!data?.horarios?.length) { setStopLinesError('not_found'); setStopLinesLoading(false); return; }

      const norm = (t: unknown) => {
        if (!t) return 'SEM PREVISÃO';
        const s = String(t).trim();
        return (!s || s === '....' || /^[-.\s]+$/.test(s)) ? 'SEM PREVISÃO' : s.replace(/\s*min(utos?)?/gi, '');
      };

      const lines: BusLine[] = data.horarios.map((item: Record<string, unknown>, i: number) => {
        const raw = String(item.linha ?? '').trim();
        return {
          id: `map-${pontoId}-${item.linha}-${i}`,
          number: raw.length === 1 ? `NS${raw}` : raw,
          name: raw, origin: '',
          destination: String(item.destino ?? 'Destino não informado'),
          schedules: [], frequencyMinutes: 0, status: 'Normal' as const,
          nextArrival: norm(item.proximo ?? item.previsao),
          subsequentArrival: norm(item.seguinte),
          stopSource: pontoId,
        };
      });

      pontoCacheRef.current.set(pontoId, { data: lines, ts: Date.now() });
      setStopLines(prev => prev.length === 0 ? lines : mergeLines(prev, lines));
      setStopLinesLoading(false);

      lines.forEach(line => {
        const key = `${pontoId}::${line.number}`;
        const mins = parseTime(line.nextArrival);
        if (mins <= 2 && !notifications.activeAlerts[key]) {
          notifications.sendNotification('Baú chegando!', `Linha ${line.number} chega em ${mins === 0 ? 'AGORA' : `${mins} min`} no ponto ${pontoId}!`);
        }
      });

      const linhasUnicas = [...new Set(lines.map(l => l.number))];
      const liveMap: Record<string, boolean> = {};
      await Promise.all(linhasUnicas.map(async num => {
        try {
          const r = await fetch(`/api/realtimebus?linha=${num}`);
          if (!r.ok) return;
          const d = await r.json();
          if (Array.isArray(d) && d.length > 0) liveMap[num] = true;
        } catch { /* ignora */ }
      }));
      setStopLiveLinesMap(liveMap);
    } catch { setStopLinesError('offline'); setStopLinesLoading(false); }
  }, [mergeLines, notifications]);

  // ── Walking distance ───────────────────────────────────────────────────────
  const walkingMinutes = useMemo(() => {
    if (!selectedStop || !userLocationRef.current) return null;
    const p = pontosDataRef.current.find(pt => pt.id === selectedStop.id);
    if (!p) return null;
    const dLat = p.lat - userLocationRef.current.lat;
    const dLng = p.lng - userLocationRef.current.lng;
    const distM = Math.sqrt(dLat * dLat + dLng * dLng) * 111000;
    const mins = Math.round(distM / 80);
    return mins > 0 ? mins : null;
  }, [selectedStop]);

  // ── Pull to refresh ────────────────────────────────────────────────────────
  // Puxar do topo atualiza a aba ativa (Busca, Favoritos ou saldo do
  // SitPass). Não arma com splash, tour, aviso de favorito, modal ou
  // Modo Viagem abertos.
  const pullBlocked = isSplash || showTour || !!favoriteHint || showAccount ||
    showAlertsPanel || tripMode.isActive || pwa.showIosInstructions ||
    !!notifications.showAlertModal;

  // Toque no logo: volta para a tela inicial — aba Busca com a busca
  // limpa (mesma limpeza de apagar o ponto) e rolagem ao topo. Não
  // dispara por baixo de modal/tour/aviso abertos e não mexe em
  // favoritos, SitPass nem alertas.
  const goHome = useCallback(() => {
    if (pullBlocked) return;
    setActiveTab('search');
    setStopId('');
    setLineFilter('');
    setDestFilter('');
    limparBusca();
    // Rola o contêiner interno (rolar a janela não faz nada aqui, ela
    // não rola). No próximo frame, já com a busca limpa e a
    // altura nova aplicada, para a rolagem suave não ser cancelada
    // pelo encolhimento do conteúdo.
    requestAnimationFrame(() => {
      scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }, [pullBlocked, setStopId, setLineFilter, limparBusca]);
  const pullEnabled = !pullBlocked && (
    (activeTab === 'search' && busLines.length > 0) ||
    (activeTab === 'favs' && favoriteBusLines.length > 0) ||
    (activeTab === 'sitpass' && sitpass.conectado)
  );
  const onPullRefresh = useCallback(async () => {
    if (activeTab === 'search') { markSearchSource('refresh'); await handleSearch(); }
    else if (activeTab === 'favs') await loadFavoritesSchedules(favorites);
    else if (activeTab === 'sitpass') await sitpass.atualizarFavorito();
  }, [activeTab, handleSearch, loadFavoritesSchedules, favorites, sitpass]);
  const { pullOffset, pullDragging, pullRefreshing, pullReady } =
    usePullToRefresh(onPullRefresh, pullEnabled);

  // ── Effects ────────────────────────────────────────────────────────────────
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const ponto = params.get('ponto');
    const linha = params.get('linha');
    if (ponto) { setStopId(ponto); if (linha) setLineFilter(linha); }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      setIsSplash(false);
      if (initialTabParam.current) return; // veio de um atalho do ícone: respeita a aba pedida
      if (favorites.length > 0) setActiveTab('favs');
      else if (!localStorage.getItem(TOUR_DONE_KEY)) setShowTour(true);
    }, SPLASH_DURATION);
    return () => clearTimeout(t);
  }, []); // eslint-disable-line

  // Aviso de casca nova do APK Android: checagem uma vez por abertura,
  // depois do splash e fora do tour. Fora do APK não faz nada (site/PWA/
  // iPhone nunca veem). Ver utils/apkUpdate.ts.
  const apkChecadoRef = useRef(false);
  useEffect(() => {
    if (isSplash || showTour || apkChecadoRef.current) return;
    const t = setTimeout(() => {
      apkChecadoRef.current = true;
      void verificarAtualizacaoApk();
    }, 4000);
    return () => clearTimeout(t);
  }, [isSplash, showTour]);

  // Sem escolha manual, acompanha o tema do aparelho se ele mudar.
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-color-scheme: light)');
    const aoMudar = (e: MediaQueryListEvent) => {
      if (!temaManualRef.current) setLightTheme(e.matches);
    };
    mq.addEventListener?.('change', aoMudar);
    return () => mq.removeEventListener?.('change', aoMudar);
  }, []);

  useEffect(() => {
    if (!editingNickname) return;
    const t = setTimeout(() => { const el = document.getElementById('nickname-input'); if (el) (el as HTMLInputElement).focus(); }, 350);
    return () => clearTimeout(t);
  }, [editingNickname]);

  useEffect(() => { localStorage.setItem('cade_meu_bau_app_favs', JSON.stringify(favorites)); }, [favorites]);

  useEffect(() => {
    if (activeTab === 'favs' && prevTabRef.current !== 'favs' && favorites.length > 0) loadFavoritesSchedules(favorites);
    prevTabRef.current = activeTab;
  }, [activeTab, favorites, loadFavoritesSchedules]);

  const handleSearchRef = useRef(handleSearch);
  const loadFavoritesRef = useRef(loadFavoritesWithCurrentFavs);
  const activeTabRef = useRef(activeTab);
  useEffect(() => { handleSearchRef.current = handleSearch; }, [handleSearch]);
  useEffect(() => { loadFavoritesRef.current = loadFavoritesWithCurrentFavs; }, [loadFavoritesWithCurrentFavs]);
  useEffect(() => { activeTabRef.current = activeTab; }, [activeTab]);

  // ── Voltar ao app atualiza na hora ─────────────────────────────────────
  // Deixou em segundo plano e voltou: a aba ativa refaz a consulta já,
  // sem esperar o ciclo de 20s nem puxar para atualizar. Silencioso:
  // os dados atuais ficam na tela até os novos chegarem (handleSearch e
  // loadFavoritesSchedules só mostram skeleton com a tela vazia).
  // SitPass tem cooldown maior (portal); eventos duplicados da volta
  // (visibilitychange + pageshow + focus) contam uma vez só.
  const voltaRef = useRef({ ultimoDisparoEm: null as number | null, sitpassEm: Date.now() });
  const estadoVoltaRef = useRef({ pullBlocked, busLines, favoriteBusLines, stopId, errorMsg, favorites, sitpass, searchUpdatedAt, favsUpdatedAt, isLoading, isFavoritesLoading });
  estadoVoltaRef.current = { pullBlocked, busLines, favoriteBusLines, stopId, errorMsg, favorites, sitpass, searchUpdatedAt, favsUpdatedAt, isLoading, isFavoritesLoading };
  useEffect(() => {
    const aoVoltar = () => {
      if (document.visibilityState !== 'visible') return;
      const e = estadoVoltaRef.current;
      const aba = activeTabRef.current;
      const acao = decidirAtualizacaoNaVolta({
        aba,
        bloqueado: e.pullBlocked,
        ocupado: aba === 'search' ? e.isLoading : aba === 'favs' ? e.isFavoritesLoading : e.sitpass.favoritoLoading,
        temBusca: !!e.stopId.trim() && (e.busLines.length > 0 || !!e.errorMsg),
        temFavoritos: e.favorites.length > 0 && e.favoriteBusLines.length > 0,
        sitpassConectado: e.sitpass.conectado,
        agora: Date.now(),
        atualizadoEm: { busca: e.searchUpdatedAt, favoritos: e.favsUpdatedAt, sitpass: voltaRef.current.sitpassEm },
        ultimoDisparoEm: voltaRef.current.ultimoDisparoEm,
      });
      if (!acao) return;
      voltaRef.current.ultimoDisparoEm = Date.now();
      if (acao === 'busca') { markSearchSource('refresh'); handleSearchRef.current(); }
      else if (acao === 'favoritos') loadFavoritesRef.current();
      else { voltaRef.current.sitpassEm = Date.now(); void e.sitpass.atualizarFavorito(); }
    };
    document.addEventListener('visibilitychange', aoVoltar);
    window.addEventListener('pageshow', aoVoltar);
    window.addEventListener('focus', aoVoltar);
    return () => {
      document.removeEventListener('visibilitychange', aoVoltar);
      window.removeEventListener('pageshow', aoVoltar);
      window.removeEventListener('focus', aoVoltar);
    };
  }, []);


  useEffect(() => {
    const shouldRun =
      (activeTab === 'search' && busLines.length > 0 && !isLoading) ||
      (activeTab === 'favs' && favoriteBusLines.length > 0 && !isFavoritesLoading);
    if (timerRef.current) clearInterval(timerRef.current);
    if (!shouldRun) { setCountdown(REFRESH_INTERVAL); return; }
    setCountdown(REFRESH_INTERVAL);
    timerRef.current = setInterval(() => {
      setCountdown(prev => {
        if (prev <= 1) {
          if (activeTabRef.current === 'search') { markSearchSource('refresh'); handleSearchRef.current(); }
          else loadFavoritesRef.current();
          return REFRESH_INTERVAL;
        }
        return prev - 1;
      });
    }, 1000);
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [activeTab, busLines.length, favoriteBusLines.length, isLoading, isFavoritesLoading]);

  useEffect(() => {
    if (busLines.length > 0) {
      notifications.checkAlerts(busLines);
      notifications.checkDelayAlerts(busLines, favorites);
      tripMode.updateFromLines(busLines);
    }
  }, [busLines]); // eslint-disable-line

  useEffect(() => {
    if (busLines.length > 0 && activeMiniMap) setMiniMapRefreshKey(k => k + 1);
  }, [busLines]); // eslint-disable-line

  useEffect(() => {
    if (favoriteBusLines.length > 0) {
      notifications.checkAlerts(favoriteBusLines);
      notifications.checkDelayAlerts(favoriteBusLines, favorites);
      tripMode.updateFromLines(favoriteBusLines);
    }
  }, [favoriteBusLines]); // eslint-disable-line

  useEffect(() => {
    if (activeTab !== 'map' || !leafletMapRef.current) return;
    const t = setTimeout(() => leafletMapRef.current!.invalidateSize(), 50);
    return () => clearTimeout(t);
  }, [activeTab]);

  useEffect(() => { selectedStopRef.current = selectedStop; }, [selectedStop]);

  useEffect(() => {
    if (!selectedStop) {
      if (mapRefreshTimerRef.current) clearInterval(mapRefreshTimerRef.current);
      setMapRefreshCountdown(15);
      return;
    }
    setMapRefreshCountdown(15);
    if (mapRefreshTimerRef.current) clearInterval(mapRefreshTimerRef.current);
    mapRefreshTimerRef.current = setInterval(() => {
      setMapRefreshCountdown(prev => {
        if (prev <= 1) {
          const s = selectedStopRef.current;
          if (s) buscarLinhasPontoInterno(s.id);
          return 15;
        }
        return prev - 1;
      });
    }, 1000);
    return () => { if (mapRefreshTimerRef.current) clearInterval(mapRefreshTimerRef.current); };
  }, [selectedStop, buscarLinhasPontoInterno]);

  // ── Map: select stop handler ───────────────────────────────────────────────
  const handleSelectStop = useCallback((stop: { id: string; nome: string }) => {
    setSelectedStop(stop);
    setActiveMiniMap(null);
    setStopLines([]);
    setStopLiveLinesMap({});
    setStopLinesError(null);
    setStopLinesLoading(true);
  }, []);

  const handleCloseStop = useCallback(() => {
    setSelectedStop(null);
    setStopLines([]);
    setActiveMiniMap(null);
  }, []);

  // ── Splash ─────────────────────────────────────────────────────────────────
  if (isSplash) return <SplashScreen lightTheme={lightTheme} />;

  // ── Global styles ──────────────────────────────────────────────────────────
  const globalStyles = `
    @keyframes slideUp { from { opacity:0; transform:translateY(20px); } to { opacity:1; transform:translateY(0); } }
    @keyframes staggerIn { from { opacity:0; transform:translateY(12px); } to { opacity:1; transform:translateY(0); } }
    @keyframes urgencyPulse { 0%,100% { box-shadow: 0 0 0 0 rgba(239,68,68,0); } 50% { box-shadow: 0 0 0 6px rgba(239,68,68,0.3); } }
    .stagger-card { animation: staggerIn 0.3s ease-out both; }
    .page-enter { animation: staggerIn 0.3s ease-out both; }
    .btn-active:active { transform: scale(0.95); opacity: 0.8; }
    .urgent-card { animation: urgencyPulse 1.5s ease-in-out infinite; border-color: rgba(239,68,68,0.5) !important; }
    ::-webkit-scrollbar { display: none; }
    .app-container { -webkit-overflow-scrolling: touch; }

    /* ── Liquid Glass ─────────────────────────────────────────────── */
    .lg-glass {
      position: relative;
      -webkit-backdrop-filter: blur(22px) saturate(180%);
      backdrop-filter: blur(22px) saturate(180%);
    }
    .lg-glass::before {
      content: ''; position: absolute; inset: 0; border-radius: inherit; pointer-events: none;
      background: radial-gradient(130% 150% at 12% 0%, rgba(255,255,255,0.38), rgba(255,255,255,0) 42%);
    }
    .lg-dark {
      background: linear-gradient(135deg, rgba(255,255,255,0.20), rgba(255,255,255,0.06));
      border: 1px solid rgba(255,255,255,0.22);
      box-shadow: inset 0 1px 0 rgba(255,255,255,0.45), inset 0 -1px 0 rgba(255,255,255,0.06),
                  inset 0 0 22px rgba(255,255,255,0.05), 0 12px 32px rgba(0,0,0,0.45);
    }
    .lg-light {
      background: linear-gradient(135deg, rgba(255,255,255,0.72), rgba(255,255,255,0.38));
      border: 1px solid rgba(255,255,255,0.85);
      box-shadow: inset 0 1px 0 rgba(255,255,255,1), inset 0 -1px 0 rgba(0,0,0,0.04),
                  0 10px 28px rgba(0,0,0,0.14);
    }
    .theme-switching, .theme-switching *, .theme-switching *::before, .theme-switching *::after { transition: none !important; }
    .lg-lens { border: 1px solid rgba(255,255,255,0.4); }
    .lg-lens-dark {
      background: linear-gradient(160deg, rgba(255,255,255,0.30), rgba(250,204,21,0.14));
      box-shadow: inset 0 1px 0 rgba(255,255,255,0.65), inset 0 -6px 12px rgba(255,255,255,0.05), 0 4px 14px rgba(0,0,0,0.35);
    }
    .lg-lens-light {
      background: linear-gradient(160deg, rgba(255,255,255,0.95), rgba(253,224,71,0.30));
      border-color: rgba(255,255,255,0.95);
      box-shadow: inset 0 1px 0 #fff, 0 4px 14px rgba(0,0,0,0.12);
    }
    @supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
      .lg-dark { background: rgba(30,41,59,0.92); }
      .lg-light { background: rgba(255,255,255,0.95); }
    }
    @media (prefers-reduced-motion: reduce) { .lg-lens { transition: none !important; } }
    /* Quem pede menos transparência / mais contraste recebe vidro opaco e bordas firmes */
    @media (prefers-reduced-transparency: reduce) {
      .lg-glass { -webkit-backdrop-filter: none; backdrop-filter: none; }
      .lg-glass::before { display: none; }
      .lg-dark { background: #1e2330; }
      .lg-light { background: #ffffff; }
      .lg-lens-dark { background: rgba(251,191,36,0.28); }
      .lg-lens-light { background: #fde68a; }
    }
    @media (prefers-contrast: more) {
      .lg-dark { border-color: rgba(255,255,255,0.65); background: #1e2330; }
      .lg-light { border-color: rgba(0,0,0,0.5); background: #ffffff; }
    }
  `;

  return (
    <div className={`h-screen w-full max-w-full ${theme.bg} ${theme.text} flex flex-col relative overflow-hidden transition-colors duration-300`}>
      <style>{globalStyles}</style>
      <PopupHost theme={theme} lightTheme={lightTheme} />
      <AtualizacaoApkHost theme={theme} lightTheme={lightTheme} />

      {/* ── Modo Viagem ─────────────────────────────────────────────────────── */}
      {tripMode.isActive && tripMode.tripTarget && tripMode.secondsRemaining !== null && (
        <TripModeOverlay
          tripTarget={tripMode.tripTarget}
          secondsRemaining={tripMode.secondsRemaining}
          isArriving={tripMode.isArriving}
          urgencyStatus={tripMode.urgencyStatus}
          userLocation={tripMode.userLocation}
          routeInfo={tripMode.routeInfo}
          locationStatus={tripMode.locationStatus}
          theme={theme}
          lightTheme={lightTheme}
          isVanished={vanishedLines.some(v =>
            v.stopSource.padStart(5, '0') === tripMode.tripTarget!.stopId.padStart(5, '0') &&
            v.number === tripMode.tripTarget!.lineNumber,
          )}
          favoriteStopIds={favorites.map(f => f.stopId)}
          onCancel={() => { trackEvent('trip_cancel'); tripMode.cancelTrip(); }}
        />
      )}

      {/* ── Modals ─────────────────────────────────────────────────────────── */}
      {showTour && (
        <GuidedTour
          step={tourStep}
          lightTheme={lightTheme}
          theme={theme}
          onNext={() => goToTourStep(tourStep + 1)}
          onBack={() => goToTourStep(tourStep - 1)}
          onSkip={finishTour}
          onFinish={finishTour}
        />
      )}

      {favoriteHint && activeTab === 'search' && (
        <FavoriteHintTour
          targetKey={favoriteHint.targetKey}
          lineNumber={favoriteHint.lineNumber}
          lightTheme={lightTheme}
          theme={theme}
          onClose={() => setFavoriteHint(null)}
          onUnavailable={() => setFavoriteHint(null)}
          onShown={() => markFavoriteHintShown(localStorage)}
        />
      )}

      {notifications.showAlertModal && (
        <AlertModal
          lineKey={notifications.showAlertModal}
          notifPermission={notifications.notifPermission}
          theme={theme}
          onClose={() => notifications.setShowAlertModal(null)}
          onSetAlert={(lineKey, minutes) => { trackEvent('alert_create'); return notifications.setAlert(lineKey, minutes); }}
        />
      )}

      {showAlertsPanel && (
        <AlertsPanel
          theme={theme}
          notifPermission={notifications.notifPermission}
          activeAlerts={notifications.activeAlerts}
          recurringAlerts={recurringAlertsHook.recurringAlerts}
          initialStopId={stopId}
          onRemoveAlert={notifications.removeAlert}
          onRemoveRecurring={recurringAlertsHook.removeRecurringAlert}
          onCreateRecurring={async (stopId, lineNumber, minutes, days, walkMinutes) => {
            trackEvent('alert_create');
            const result = await recurringAlertsHook.createRecurringAlert(stopId, lineNumber, minutes, days, walkMinutes);
            if (result.ok && ehAppNativo()) {
              // A confirmação por notificação vem do Worker (FCM/Web
              // Push) ao registrar. Com o app aberto o Android não
              // mostra o push na bandeja, então dentro do APK o modal
              // próprio confirma na tela, sem duplicar no PWA.
              await avisar(
                walkMinutes > 0
                  ? `Linha ${lineNumber.toUpperCase()} no ponto ${stopId}: avisamos quando o baú estiver a ~${walkMinutes} min — a hora de sair de casa, nos dias escolhidos.`
                  : `Linha ${lineNumber.toUpperCase()} no ponto ${stopId}: avisamos quando o baú estiver a ${minutes} min, nos dias escolhidos.`,
                walkMinutes > 0 ? 'Alerta "hora de sair" criado!' : 'Alerta todo dia criado!'
              );
            }
            return result;
          }}
          onClose={() => setShowAlertsPanel(false)}
        />
      )}

      {editingNickname && (
        <NicknameModal
          nicknameInput={nicknameInput}
          lightTheme={lightTheme}
          theme={theme}
          onClose={() => setEditingNickname(null)}
          onSave={saveNickname}
          onRemove={() => { setNicknameInput(''); saveNickname(); }}
          onChange={setNicknameInput}
        />
      )}

      {pwa.showIosInstructions && (
        <IosInstallModal
          platform={pwa.installPlatform}
          theme={theme}
          onClose={() => pwa.setShowIosInstructions(false)}
          onDismiss={pwa.dismissInstallBanner}
          onDownload={pwa.downloadApk}
        />
      )}

      {/* ── Header ─────────────────────────────────────────────────────────── */}
      <AppHeader
        theme={theme}
        lightTheme={lightTheme}
        staleData={staleData}
        activeTab={activeTab}
        busLinesCount={busLines.length}
        favoriteLinesCount={favoriteBusLines.length}
        isLoading={isLoading}
        isFavoritesLoading={isFavoritesLoading}
        countdown={countdown}
        alertCount={Object.keys(notifications.activeAlerts).length + recurringAlertsHook.recurringAlerts.length}
        onOpenAlerts={() => setShowAlertsPanel(true)}
        onToggleTheme={toggleTheme}
        userPhoto={cloud.user?.photo ?? null}
        userInitial={cloud.user ? (cloud.user.name || cloud.user.email).charAt(0).toUpperCase() : null}
        onOpenAccount={() => setShowAccount(true)}
        onGoHome={goHome}
      />

      {showAccount && (
        <AccountPanel
          cloud={cloud}
          vault={vault}
          theme={theme}
          lightTheme={lightTheme}
          onClose={() => setShowAccount(false)}
        />
      )}

      {/* ── Pull-to-refresh indicator ───────────────────────────────────────── */}
      {/* Fixo logo abaixo do cabeçalho (o antigo ficava no fluxo, escondido
          atrás dele) e acompanha o conteúdo descendo com o dedo. */}
      {(pullOffset > 0 || pullRefreshing) && (
        <div
          aria-live="polite"
          className="pointer-events-none fixed left-1/2 z-40 flex items-center gap-2 rounded-full border border-yellow-400/40 bg-black/80 px-3 py-1.5 shadow-lg backdrop-blur"
          style={{
            top: 'calc(env(safe-area-inset-top, 0px) + 76px)',
            transform: `translate(-50%, ${Math.max(0, pullOffset - 44)}px)`,
            opacity: Math.min(1, pullOffset / 40),
            transition: pullDragging ? 'none' : 'transform 0.35s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.25s ease',
          }}
        >
          <svg
            viewBox="0 0 24 24"
            className={`h-4 w-4 text-yellow-400 ${pullRefreshing ? 'animate-spin' : ''}`}
            style={pullRefreshing ? undefined : { transform: `rotate(${pullOffset * 3}deg)` }}
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M21 12a9 9 0 1 1-2.64-6.36" />
            <path d="M21 3v6h-6" />
          </svg>
          <span className="text-[9px] font-black uppercase tracking-widest text-yellow-100">
            {pullRefreshing ? 'Atualizando' : pullReady ? 'Solte para atualizar' : 'Puxe para atualizar'}
          </span>
        </div>
      )}

      {/* ── Main scrollable container ────────────────────────────────────────── */}
      <div
        ref={scrollContainerRef}
        className="flex-grow overflow-y-auto app-container px-4"
        style={{
          // Pull-to-refresh: o conteúdo acompanha o dedo com resistência e
          // volta suave ao soltar (sem transição enquanto o dedo puxa).
          transform: pullOffset > 0 ? `translateY(${pullOffset}px)` : undefined,
          transition: pullDragging ? 'none' : 'transform 0.35s cubic-bezier(0.22, 1, 0.36, 1)',
          willChange: pullOffset > 0 ? 'transform' : undefined,
          paddingTop: 'calc(env(safe-area-inset-top, 0px) + 72px)',
          // A barra de navegação flutuante ocupa 80px acima da safe-area
          // inferior (68px de altura + 12px de folga). O respiro aqui
          // garante que o fim do conteúdo — e nenhum botão — fique
          // escondido atrás dela.
          paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 132px)',
          // O respiro acima só ajuda no FIM da lista: como o container
          // vai até o fim da tela, o conteúdo desliza por baixo da barra
          // em qualquer posição da rolagem — inclusive na posição inicial,
          // onde os botões do primeiro card ficavam atrás dela. A margem
          // abaixo levanta a borda inferior do container para cima da
          // barra (68px de altura + 12px de folga + 12px de respiro), então
          // o conteúdo nunca aparece por baixo dela. O visual flutuante da
          // barra não muda.
          marginBottom: 'calc(env(safe-area-inset-bottom, 0px) + 92px)',
        }}
      >
        <PWABanners pwa={pwa} ocultarInstall={activeTab === 'map'} />

        {suggestion && (
          (activeTab === 'search' && busLines.length === 0 && !isLoading && !errorMsg && !routinesHook.activeRoutine) ||
          (activeTab === 'favs' && !suggestionIsFavorite)
        ) && (
          <div className="mb-5">
            <SuggestionCard
              suggestion={suggestion}
              stopName={getStopCoords(suggestion.stopId).nome}
              theme={theme}
              fetchPreview={performSearch}
              onOpen={openSuggestion}
            />
          </div>
        )}

        {activeTab === 'search' && (
          <SearchTab
            activeRoutine={routinesHook.activeRoutine}
            routineTracking={routineTracking}
            onStartRoutineTrip={cardProps.onStartTrip}
            stopId={stopId}
            lineFilter={lineFilter}
            destFilter={destFilter}
            busLines={busLines}
            displayedBusLines={displayedBusLines}
            vanishedLines={vanishedLines}
            isLoading={isLoading}
            errorMsg={errorMsg}
            updatedAt={searchUpdatedAt}
            searchHistory={searchHistory}
            liveLineMap={liveLineMap}
            activeMiniMap={activeMiniMap}
            miniMapRefreshKey={miniMapRefreshKey}
            lightTheme={lightTheme}
            theme={theme}
            cardProps={cardProps}
            parseTime={parseTime}
            getStopCoords={getStopCoords}
            selectedStop={selectedStop}
            onStopIdChange={handleStopIdChange}
            onLineFilterChange={setLineFilter}
            onDestFilterChange={setDestFilter}
            onSearch={() => { markSearchSource('manual'); handleSearch(); }}
            onNatalDoBemSearch={(stopId, linha) => {
              markSearchSource('manual');
              setStopId(stopId);
              setLineFilter(linha);
              setDestFilter('');
              handleSearch(stopId, linha);
              haptic(40);
            }}
            onReplayTour={() => { setTourStep(0); setActiveTab('search'); setShowTour(true); }}
            onHistorySearch={(id) => { markSearchSource('history'); setStopId(id); handleSearch(id); }}
            onToggleMiniMap={toggleMiniMap}
            onCloseMiniMap={() => setActiveMiniMap(null)}
            nearbyStops={nearbyStops}
            locationStatus={locationStatus}
            favoritoSaldo={sitpass.favoritoSaldo}
            sitpassConectado={sitpass.conectado}
            sitpassTemCartaoSalvo={!!sitpass.favorito || !!sitpass.favoritoSaldo}
            onVerSaldoSitpass={() => setActiveTab('sitpass')}
            onRequestLocation={requestLocation}
            onNearbyStopSearch={(id) => {
              markSearchSource('nearby');
              setStopId(id);
              setLineFilter('');
              setDestFilter('');
              handleSearch(id, '');
              haptic(40);
            }}
          />
        )}

        {activeTab === 'favs' && (
          <FavsTab
            routines={routinesHook.routines}
            onAddRoutine={routinesHook.addRoutine}
            onUpdateRoutine={routinesHook.updateRoutine}
            onRemoveRoutine={routinesHook.removeRoutine}
            favorites={favorites}
            favoriteBusLines={favoriteBusLines}
            displayedFavLines={displayedFavLines}
            groupedFavLines={groupedFavLines}
            liveLineMap={liveLineMap}
            vanishedLines={vanishedLines}
            priorityStop={suggestion?.stopId ?? null}
            isFavoritesLoading={isFavoritesLoading}
            updatedAt={favsUpdatedAt}
            staleData={staleData}
            destFilter={destFilter}
            stopId={stopId}
            removingFavKey={removingFavKey}
            lightTheme={lightTheme}
            theme={theme}
            cardProps={cardProps}
            parseTime={parseTime}
            favoritoSaldo={sitpass.favoritoSaldo}
            onDestFilterChange={setDestFilter}
            onRefresh={loadFavoritesWithCurrentFavs}
            onShareStop={shareStop}
          />
        )}

        {activeTab === 'sitpass' && (
          <SitPassTab
            sitpass={sitpass}
            lightTheme={lightTheme}
            theme={theme}
          />
        )}

        {activeTab === 'route' && (
          <RouteTab theme={theme} lightTheme={lightTheme} />
        )}

        {/* Link interno para a página pública: é o caminho que o Google
            segue da home até a /sobre para ela poder virar sitelink, e
            também serve para quem quer conhecer o app. Âncora com o
            nome da página, sem emoji, nos dois temas. */}
        <footer className="mt-8 pb-2 text-center">
          <a
            href="/sobre"
            onClick={(e) => {
              // Marca a origem para a /sobre mostrar o botao
              // "Voltar para os horarios" so para quem veio do app.
              // O href limpo fica para o Google seguir ate a /sobre.
              e.preventDefault();
              window.location.href = '/sobre?doapp=1';
            }}
            className={`text-xs font-bold underline underline-offset-4 ${theme.subtext}`}
          >
            Sobre o app
          </a>
        </footer>
      </div>

      {/* ── Map tab (fixed, outside scroll container) ────────────────────────── */}
      <MapTab
        activeTab={activeTab}
        theme={theme}
        lightTheme={lightTheme}
        activeMiniMap={activeMiniMap}
        miniMapRefreshKey={miniMapRefreshKey}
        selectedStop={selectedStop}
        stopLines={stopLines}
        stopLinesLoading={stopLinesLoading}
        stopLinesError={stopLinesError}
        stopLiveLinesMap={stopLiveLinesMap}
        mapRefreshCountdown={mapRefreshCountdown}
        showMapOnboarding={showMapOnboarding}
        locationError={locationError}
        walkingMinutes={walkingMinutes}
        parseTime={parseTime}
        onToggleMiniMap={toggleMiniMap}
        onCloseMiniMap={() => setActiveMiniMap(null)}
        onCloseStop={handleCloseStop}
        onGoToSearch={goToSearchWithStop}
        onShareStop={shareStop}
        onMapReady={() => setMapReady(true)}
        onLocationError={() => setLocationError(true)}
        onSelectStop={handleSelectStop}
        onBuscarLinhas={buscarLinhasPontoInterno}
        linhaNoMapa={linhaNoMapa}
        onVerParadasLinha={verParadasLinha}
        onFecharLinhaNoMapa={() => setLinhaNoMapa(null)}
        onDismissOnboarding={() => {
          setShowMapOnboarding(false);
          localStorage.setItem('cade_meu_bau_map_onboarding_done', 'true');
        }}
        mapRef={mapRef}
        leafletMapRef={leafletMapRef}
        markersRef={markersRef}
        pontosDataRef={pontosDataRef}
        leafletLoadingRef={leafletLoadingRef}
        userLocationRef={userLocationRef}
        filtrarMarkersPorRaioRef={filtrarMarkersPorRaioRef}
      />

      {/* ── Bottom nav ──────────────────────────────────────────────────────── */}
      <BottomNav
        activeTab={activeTab}
        favCount={favorites.length}
        theme={theme}
        lightTheme={lightTheme}
        onTabChange={(tab) => { setActiveTab(tab); setDestFilter(''); }}
      />
    </div>
  );
};

export default App;
