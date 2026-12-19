import React, { useEffect, useRef, useState } from 'react';
import { ThemeTokens } from '../types';
import { TripTarget, UserLocation } from '../hooks/useTripMode';
import type { RotaAPe } from '../utils/rotaAPe';
import { haptic } from '../utils';
import { escapeHtml } from '../utils/escapeHtml';
import { LeafletLib, LeafletMap, LeafletMarker } from '../types';
import { loadLeaflet } from '../utils/leaflet';
import { MAP_TILE_URL, MAP_TILE_OPTIONS } from '../utils/mapTiles';
import { PinIcon, ShareIcon, TargetIcon } from './icons';
import { linkWhatsAppViagem, mensagemViagem, textoViagem, URL_SOBRE } from '../utils/compartilharViagem';
import { avaliarDescida, distanciaM, LEITURAS_PARA_CONFIRMAR } from '../utils/avisoDescida';
import { paradasDaLinha } from '../utils/paradasLinha';
import { getPonto } from '../utils/planejador';
import { avisar } from '../utils/popup';
import { trackEvent } from '../utils/analytics';
import MapSkeleton, { useMapSkeleton } from './MapSkeleton';
import { estiloContornoRota, estiloRotaAPe } from '../utils/rotaVisual';
import { formatarMetros, rotuloDistanciaOnibus } from '../utils/distanciaOnibus';

interface TripModeOverlayProps {
  tripTarget: TripTarget;
  secondsRemaining: number;
  isArriving: boolean;
  urgencyStatus: 'ok' | 'hurry' | 'arrived_at_stop';
  userLocation: UserLocation | null;
  routeInfo: RotaAPe | null;
  locationStatus: 'idle' | 'loading' | 'granted' | 'denied';
  theme: ThemeTokens;
  lightTheme: boolean;
  /** A previsão desta linha sumiu do feed antes do horário: provavelmente não vai passar. */
  isVanished?: boolean;
  /** Ids dos pontos favoritos, para oferecer como ponto de descida. */
  favoriteStopIds?: string[];
  onCancel: () => void;
}

const pad = (n: number) => String(n).padStart(2, '0');

const formatTime = (secs: number): { mins: string; seconds: string } => {
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return { mins: pad(m), seconds: pad(s) };
};

const Ring: React.FC<{ progress: number; isArriving: boolean }> = ({ progress, isArriving }) => {
  const r = 44;
  const circumference = 2 * Math.PI * r;
  const offset = circumference * (1 - Math.max(0, Math.min(1, progress)));
  return (
    <svg width="110" height="110" style={{ transform: 'rotate(-90deg)' }}>
      <circle cx="55" cy="55" r={r} fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth="7" />
      <circle
        cx="55" cy="55" r={r} fill="none"
        stroke={isArriving ? '#ef4444' : '#fbbf24'}
        strokeWidth="7"
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={offset}
        style={{ transition: 'stroke-dashoffset 1s linear, stroke 0.5s ease' }}
      />
    </svg>
  );
};

const distMeters = (a: [number, number], b: [number, number]): number => {
  const R = 6371000;
  const dLat = (b[0] - a[0]) * Math.PI / 180;
  const dLng = (b[1] - a[1]) * Math.PI / 180;
  const h = Math.sin(dLat / 2) ** 2 +
    Math.cos(a[0] * Math.PI / 180) * Math.cos(b[0] * Math.PI / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
};

interface LeafletCircle { setLatLng: (l: [number, number]) => void; setRadius: (r: number) => void; remove: () => void }
type LeafletExt = LeafletLib & {
  circle: (latlng: [number, number], opts: object) => { addTo: (m: LeafletMap) => LeafletCircle };
  polyline: (coords: [number, number][], opts: object) => { addTo: (m: LeafletMap) => unknown; remove: () => void };
};
const getL = () => (window as unknown as { L?: LeafletExt }).L;

type BusData = { numero?: string; lat: number; lng: number; destino?: string };
type BusInfo = { status: 'searching' | 'live' | 'lost'; distM: number | null; updatedAt: number | null };

const BUS_POLL_MS = 10000;

const normDestino = (s: string): string =>
  s.toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Z0-9]/g, '').trim();

const TripModeOverlay: React.FC<TripModeOverlayProps> = ({
  tripTarget, secondsRemaining, isArriving, urgencyStatus,
  userLocation, routeInfo, locationStatus,
  theme, lightTheme, isVanished = false, favoriteStopIds = [], onCancel,
}) => {
  const totalSecs = tripTarget.minutesWhenSet * 60;
  const progress = secondsRemaining / Math.max(totalSecs, 1);
  const { mins, seconds } = formatTime(secondsRemaining);
  const prevArrivingRef = useRef(false);
  const mapDivRef = useRef<HTMLDivElement>(null);
  const leafletMapRef = useRef<LeafletMap | null>(null);
  const userMarkerRef = useRef<LeafletMarker | null>(null);
  const userCircleRef = useRef<LeafletCircle | null>(null);
  const stopMarkerRef = useRef<LeafletMarker | null>(null);
  const busMarkerRef = useRef<LeafletMarker | null>(null);
  const otherBusMarkersRef = useRef<Map<string, LeafletMarker>>(new Map());
  const routeLayerRef = useRef<Array<{ remove: () => void }>>([]);
  const isMountedRef = useRef(true);
  const busIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const animRef = useRef<number | null>(null);

  const userPosRef = useRef<[number, number] | null>(null);
  const busPosRef = useRef<[number, number] | null>(null);
  const lastFitUserRef = useRef<[number, number] | null>(null);
  const prevDistRef = useRef<Map<string, number>>(new Map());
  const missRef = useRef(0);
  const followingRef = useRef(true);

  const [mapReady, setMapReady] = useState(false);
  const { estadoSkeleton, ligarTiles } = useMapSkeleton();
  const [following, setFollowing] = useState(true);
  const [busInfo, setBusInfo] = useState<BusInfo>({ status: 'searching', distM: null, updatedAt: null });

  // ── Compartilhar viagem + aviso de descida ────────────────────────────────
  type PontoDescida = { id: string; nome: string; lat: number; lng: number };
  const [descida, setDescida] = useState<PontoDescida | null>(null);
  const [escolhendoDescida, setEscolhendoDescida] = useState(false);
  const [buscaDescida, setBuscaDescida] = useState('');
  const [estadoDescida, setEstadoDescida] = useState<'longe' | 'perto' | 'chegou'>('longe');
  const [distDescidaM, setDistDescidaM] = useState<number | null>(null);
  const [gpsFracoDescida, setGpsFracoDescida] = useState(false);
  const [menuCompartilhar, setMenuCompartilhar] = useState(false);
  const leiturasDescidaRef = useRef(0);
  const avisouDescidaRef = useRef<Set<string>>(new Set());
  const audioRef = useRef<AudioContext | null>(null);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);

  const dadosViagem = {
    linha: tripTarget.lineNumber,
    destino: tripTarget.destination,
    minutos: Math.ceil(secondsRemaining / 60),
    pontoDescida: descida?.nome,
  };

  const compartilharViagem = async () => {
    haptic(30);
    trackEvent('share', { kind: 'line', line: tripTarget.lineNumber, stop: tripTarget.stopId });
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Cadê Meu Baú', text: textoViagem(dadosViagem), url: URL_SOBRE });
      } catch { /* pessoa cancelou */ }
    } else {
      setMenuCompartilhar(v => !v);
    }
  };

  const copiarViagem = async () => {
    setMenuCompartilhar(false);
    try {
      await navigator.clipboard.writeText(mensagemViagem(dadosViagem));
      void avisar('Texto da viagem copiado!');
    } catch {
      void avisar('Não consegui copiar neste aparelho. Use o botão do WhatsApp.');
    }
  };

  // Som curto de aviso (criado no toque de escolher o ponto, para o
  // navegador liberar o áudio). iOS não vibra pelo navegador: som + tela.
  const tocarAviso = (vezes: number) => {
    try {
      const ctx = audioRef.current;
      if (!ctx) return;
      void ctx.resume();
      for (let i = 0; i < vezes; i++) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.frequency.value = 880;
        gain.gain.setValueAtTime(0.25, ctx.currentTime + i * 0.35);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.35 + 0.3);
        osc.connect(gain).connect(ctx.destination);
        osc.start(ctx.currentTime + i * 0.35);
        osc.stop(ctx.currentTime + i * 0.35 + 0.32);
      }
    } catch { /* sem som neste aparelho */ }
  };

  const escolherDescida = (ponto: PontoDescida) => {
    try {
      if (!audioRef.current) {
        const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (AC) audioRef.current = new AC();
      }
    } catch { /* segue sem som */ }
    leiturasDescidaRef.current = 0;
    avisouDescidaRef.current.clear();
    setEstadoDescida('longe');
    setDistDescidaM(null);
    setDescida(ponto);
    setEscolhendoDescida(false);
    setBuscaDescida('');
    haptic([40, 30, 80]);
  };

  const cancelarDescida = () => {
    setDescida(null);
    setEstadoDescida('longe');
    setDistDescidaM(null);
    leiturasDescidaRef.current = 0;
    avisouDescidaRef.current.clear();
    haptic(30);
  };

  // Mantém a tela ligada enquanto o aviso de descida está armado
  // (o GPS do navegador para com a tela apagada).
  useEffect(() => {
    if (!descida) return;
    let ativo = true;
    const pedirWakeLock = async () => {
      try {
        const nav = navigator as Navigator & { wakeLock?: { request: (t: string) => Promise<{ release: () => Promise<void> }> } };
        if (nav.wakeLock && !document.hidden) {
          const lock = await nav.wakeLock.request('screen');
          if (ativo) wakeLockRef.current = lock;
          else void lock.release();
        }
      } catch { /* aparelho sem wake lock */ }
    };
    void pedirWakeLock();
    const onVisible = () => { if (!document.hidden) void pedirWakeLock(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      ativo = false;
      document.removeEventListener('visibilitychange', onVisible);
      void wakeLockRef.current?.release().catch(() => {});
      wakeLockRef.current = null;
    };
  }, [descida]);

  // Avalia cada leitura de GPS contra o ponto de descida. Exige leituras
  // seguidas dentro do raio e avisa uma vez por estágio (perto/chegou).
  useEffect(() => {
    if (!userLocation) { setDistDescidaM(null); setGpsFracoDescida(false); return; }
    if (!descida) return;
    const av = avaliarDescida(userLocation, descida);
    setDistDescidaM(av.distancia);
    setGpsFracoDescida(av.gpsFraco);
    if (av.estado === 'longe') { leiturasDescidaRef.current = 0; return; }
    leiturasDescidaRef.current += 1;
    if (leiturasDescidaRef.current < LEITURAS_PARA_CONFIRMAR) return;
    if (avisouDescidaRef.current.has(av.estado)) return;
    avisouDescidaRef.current.add(av.estado);
    setEstadoDescida(av.estado);
    if (av.estado === 'chegou') {
      haptic([400, 150, 400, 150, 600]);
      tocarAviso(3);
    } else {
      haptic([250, 120, 250]);
      tocarAviso(2);
    }
  }, [userLocation, descida]); // eslint-disable-line

  const mesmoPonto = (id: string) => id.padStart(5, '0') === tripTarget.stopId.padStart(5, '0');
  const favoritosDescida: PontoDescida[] = [...new Set(favoriteStopIds)]
    .filter(id => !mesmoPonto(id))
    .map(id => getPonto(id))
    .filter((p): p is PontoDescida => !!p);
  const paradasDescida: PontoDescida[] = paradasDaLinha(tripTarget.lineNumber)
    .filter(p => !mesmoPonto(p.id) && !favoritosDescida.some(f => f.id === p.id))
    .sort((a, b) =>
      distanciaM({ lat: tripTarget.stopLat, lng: tripTarget.stopLng }, a) -
      distanciaM({ lat: tripTarget.stopLat, lng: tripTarget.stopLng }, b));
  const filtroDescida = buscaDescida.trim().toLowerCase();
  const filtrarDescida = (lista: PontoDescida[]) => !filtroDescida ? lista
    : lista.filter(p => p.nome.toLowerCase().includes(filtroDescida) || p.id.includes(filtroDescida));

  const arrived = secondsRemaining === 0;
  const atStop = urgencyStatus === 'arrived_at_stop';
  const hurry = urgencyStatus === 'hurry';

  useEffect(() => {
    if (isArriving && !prevArrivingRef.current) haptic([200, 100, 200, 100, 200]);
    prevArrivingRef.current = isArriving;
  }, [isArriving]);

  useEffect(() => {
    if (atStop) haptic([300, 100, 300, 100, 300]);
  }, [atStop]);

  // ── Enquadra você + ponto + ônibus ao mesmo tempo ─────────────────────────
  const fitAll = (animate = true) => {
    const map = leafletMapRef.current;
    if (!map) return;
    const pts: [number, number][] = [[tripTarget.stopLat, tripTarget.stopLng]];
    if (userPosRef.current) pts.push(userPosRef.current);
    if (busPosRef.current) pts.push(busPosRef.current);
    if (pts.length === 1) { map.setView(pts[0], 16, { animate }); return; }
    const lats = pts.map(p => p[0]);
    const lngs = pts.map(p => p[1]);
    map.fitBounds(
      [[Math.min(...lats), Math.min(...lngs)], [Math.max(...lats), Math.max(...lngs)]],
      { padding: [50, 50], maxZoom: 17, animate }
    );
  };

  const recenter = () => {
    followingRef.current = true;
    setFollowing(true);
    fitAll();
    haptic(30);
  };

  // Move o ônibus suavemente até a nova posição (em vez de pular)
  const moveBusMarker = (to: [number, number]) => {
    const marker = busMarkerRef.current;
    const from = busPosRef.current;
    busPosRef.current = to;
    if (!marker || !from) return;
    if (animRef.current) cancelAnimationFrame(animRef.current);
    const t0 = performance.now();
    const dur = 1500;
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / dur);
      marker.setLatLng([from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k]);
      if (k < 1) animRef.current = requestAnimationFrame(step);
    };
    animRef.current = requestAnimationFrame(step);
  };

  const clearBusMarkers = () => {
    if (animRef.current) { cancelAnimationFrame(animRef.current); animRef.current = null; }
    if (busMarkerRef.current) { busMarkerRef.current.remove(); busMarkerRef.current = null; }
    otherBusMarkersRef.current.forEach(m => m.remove());
    otherBusMarkersRef.current.clear();
    busPosRef.current = null;
  };

  const registerMiss = () => {
    missRef.current += 1;
    // Só dá o ônibus como sem sinal depois de 2 falhas seguidas (evita piscar)
    if (missRef.current >= 2 && isMountedRef.current) {
      clearBusMarkers();
      setBusInfo({ status: 'lost', distM: null, updatedAt: null });
    }
  };

  // ── Fetch ônibus ao vivo ──────────────────────────────────────────────────
  const fetchBus = async (map: LeafletMap, L: LeafletExt) => {
    if (document.hidden) return;
    if (abortRef.current) abortRef.current.abort();
    abortRef.current = new AbortController();
    const { signal } = abortRef.current;
    const stopPos: [number, number] = [tripTarget.stopLat, tripTarget.stopLng];

    try {
      const res = await fetch(`/api/realtimebus?linha=${tripTarget.lineNumber}`, { signal });
      if (!isMountedRef.current || signal.aborted) return;
      if (!res.ok) { registerMiss(); return; }
      const onibus = await res.json();
      if (!isMountedRef.current || signal.aborted) return;

      const withCoords: BusData[] = (Array.isArray(onibus) ? onibus : [])
        .filter((b: BusData) => b.lat && b.lng)
        .map((b: BusData) => ({ ...b, lat: Number(b.lat), lng: Number(b.lng) }));
      if (!withCoords.length) { registerMiss(); return; }

      const destNorm = normDestino(tripTarget.destination);
      const mesmoDestino = withCoords.filter(b =>
        normDestino(b.destino ?? '').includes(destNorm) || destNorm.includes(normDestino(b.destino ?? ''))
      );
      const candidatos = mesmoDestino.length > 0 ? mesmoDestino : withCoords;

      // Distância de cada candidato ao ponto, e se está se aproximando
      const rated = candidatos.map((bus, i) => {
        const key = bus.numero ?? `idx-${i}`;
        const d = distMeters(stopPos, [bus.lat, bus.lng]);
        const prev = prevDistRef.current.get(key);
        const approaching = prev === undefined || d < prev - 15;
        return { bus, key, d, approaching };
      });
      rated.forEach(r => prevDistRef.current.set(r.key, r.d));

      // Prefere o mais próximo que está vindo em direção ao ponto
      const pool = rated.some(r => r.approaching) ? rated.filter(r => r.approaching) : rated;
      const tracked = pool.reduce((best, r) => (r.d < best.d ? r : best), pool[0]);

      missRef.current = 0;
      setBusInfo({ status: 'live', distM: tracked.d, updatedAt: Date.now() });

      // Ônibus principal (o que está vindo)
      const trackedPos: [number, number] = [tracked.bus.lat, tracked.bus.lng];
      if (busMarkerRef.current) {
        moveBusMarker(trackedPos);
      } else {
        const busIcon = L.divIcon({
          html: '<div class="trip-bus"><span class="trip-bus-ring"></span><img src="/onibus.svg" alt="" /></div>',
          className: '',
          iconSize: [40, 40],
          iconAnchor: [20, 38],
          popupAnchor: [0, -38],
        } as object);
        busMarkerRef.current = L.marker(trackedPos, { icon: busIcon, zIndexOffset: 1000 })
          .addTo(map)
          .bindPopup(`Linha ${escapeHtml(tripTarget.lineNumber)}`);
        busPosRef.current = trackedPos;
      }

      // Outros ônibus da mesma linha (bolinhas menores)
      const seen = new Set<string>();
      rated.forEach(r => {
        if (r.key === tracked.key) return;
        seen.add(r.key);
        const pos: [number, number] = [r.bus.lat, r.bus.lng];
        const existing = otherBusMarkersRef.current.get(r.key);
        if (existing) {
          existing.setLatLng(pos);
        } else {
          const dot = L.divIcon({
            html: '<div class="trip-bus-other"></div>',
            className: '',
            iconSize: [14, 14],
            iconAnchor: [7, 7],
          } as object);
          otherBusMarkersRef.current.set(r.key, L.marker(pos, { icon: dot }).addTo(map));
        }
      });
      otherBusMarkersRef.current.forEach((m, k) => {
        if (!seen.has(k)) { m.remove(); otherBusMarkersRef.current.delete(k); }
      });

      if (followingRef.current) fitAll();
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AbortError') return;
      if (isMountedRef.current) registerMiss();
    }
  };

  // ── Inicializa mapa ────────────────────────────────────────────────────────
  useEffect(() => {
    isMountedRef.current = true;
    let onVisible: (() => void) | null = null;


    loadLeaflet().then(() => {
      if (!isMountedRef.current || !mapDivRef.current || leafletMapRef.current) return;
      const L = getL();
      if (!L) return;

      const map = L.map(mapDivRef.current, {
        center: [tripTarget.stopLat, tripTarget.stopLng],
        zoom: 16,
        zoomControl: false,
        attributionControl: false,
      } as object);

      const camadaTiles = L.tileLayer(MAP_TILE_URL, MAP_TILE_OPTIONS);
      ligarTiles(camadaTiles);
      camadaTiles.addTo(map);

      // Destino destacado combinando com a rota azul: selo azul com anel
      // branco e o ícone do ponto dentro.
      const stopIcon = L.divIcon({
        html: '<div class="trip-destino"><img src="/ponto.png" alt="" /></div>',
        className: '',
        iconSize: [40, 40],
        iconAnchor: [20, 20],
      } as object);
      stopMarkerRef.current = L.marker([tripTarget.stopLat, tripTarget.stopLng], { icon: stopIcon, zIndexOffset: 950 })
        .addTo(map)
        .bindPopup(escapeHtml(tripTarget.stopNome));

      // Se o usuário arrastar o mapa, para de reenquadrar sozinho (aparece "Centralizar")
      map.on('dragstart', () => { followingRef.current = false; setFollowing(false); });

      leafletMapRef.current = map;
      setMapReady(true);

      // Ônibus imediato e a cada 10s (pausa com o app em segundo plano)
      fetchBus(map, L);
      busIntervalRef.current = setInterval(() => {
        if (isMountedRef.current) fetchBus(map, L);
      }, BUS_POLL_MS);
      onVisible = () => { if (!document.hidden && isMountedRef.current) fetchBus(map, L); };
      document.addEventListener('visibilitychange', onVisible);
    }).catch(() => {});

    return () => {
      isMountedRef.current = false;
      if (onVisible) document.removeEventListener('visibilitychange', onVisible);
      if (abortRef.current) { abortRef.current.abort(); abortRef.current = null; }
      if (busIntervalRef.current) { clearInterval(busIntervalRef.current); busIntervalRef.current = null; }
      clearBusMarkers();
      if (userMarkerRef.current) { userMarkerRef.current.remove(); userMarkerRef.current = null; }
      if (userCircleRef.current) { userCircleRef.current.remove(); userCircleRef.current = null; }
      if (stopMarkerRef.current) { stopMarkerRef.current.remove(); stopMarkerRef.current = null; }
      routeLayerRef.current.forEach((l) => l.remove()); routeLayerRef.current = [];
      if (leafletMapRef.current) { leafletMapRef.current.remove(); leafletMapRef.current = null; }
    };
  }, []); // eslint-disable-line

  // ── Atualiza posição do usuário no mapa ───────────────────────────────────
  // Depende de mapReady: se o GPS responder antes do mapa carregar, desenha assim que ficar pronto.
  useEffect(() => {
    if (!userLocation) {
      // Sem posição válida (ex.: GPS negado depois de concedido): nada de
      // marcador velho fingindo ser onde a pessoa está.
      if (userMarkerRef.current) { userMarkerRef.current.remove(); userMarkerRef.current = null; }
      if (userCircleRef.current) { userCircleRef.current.remove(); userCircleRef.current = null; }
      userPosRef.current = null;
      lastFitUserRef.current = null;
      return;
    }
    if (!mapReady) return;
    const L = getL();
    const map = leafletMapRef.current;
    if (!L || !map) return;

    const pos: [number, number] = [userLocation.lat, userLocation.lng];
    userPosRef.current = pos;

    if (userMarkerRef.current) {
      userMarkerRef.current.setLatLng(pos);
    } else {
      const userIcon = L.divIcon({
        html: '<div class="trip-user"><span class="trip-user-ring"></span><span class="trip-user-dot"></span></div>',
        className: '',
        iconSize: [22, 22],
        iconAnchor: [11, 11],
      } as object);
      userMarkerRef.current = L.marker(pos, { icon: userIcon, zIndexOffset: 900 }).addTo(map);
    }

    // Círculo de precisão do GPS (só se for razoável)
    if (userLocation.accuracy <= 300) {
      if (userCircleRef.current) {
        userCircleRef.current.setLatLng(pos);
        userCircleRef.current.setRadius(userLocation.accuracy);
      } else {
        userCircleRef.current = L.circle(pos, {
          radius: userLocation.accuracy, color: '#3b82f6', weight: 1, opacity: 0.4,
          fillColor: '#3b82f6', fillOpacity: 0.1, interactive: false,
        }).addTo(map);
      }
    }

    // Reenquadra só na primeira posição ou se você andou mais de 25 m
    const moved = lastFitUserRef.current ? distMeters(lastFitUserRef.current, pos) : Infinity;
    if (followingRef.current && moved > 25) {
      lastFitUserRef.current = pos;
      fitAll();
    }
  }, [userLocation, mapReady]); // eslint-disable-line

  // ── Desenha rota no mapa ──────────────────────────────────────────────────
  useEffect(() => {
    if (!routeInfo) {
      routeLayerRef.current.forEach((l) => l.remove());
      routeLayerRef.current = [];
      return;
    }
    if (!mapReady || !leafletMapRef.current) return;
    const L = getL();
    if (!L) return;

    routeLayerRef.current.forEach((l) => l.remove());
    routeLayerRef.current = [];

    const latLngs = routeInfo.coordinates.map(([lng, lat]) => [lat, lng] as [number, number]);
    // Rota a pé em azul grosso com contorno claro por baixo (estilo dos apps
    // de entrega, na paleta do app). Fallback em linha reta: o mesmo azul,
    // tracejado — é só um guia de direção, não o caminho a pé.
    const contorno = L.polyline(latLngs, estiloContornoRota(routeInfo.aproximada) as object);
    contorno.addTo(leafletMapRef.current);
    const line = L.polyline(latLngs, estiloRotaAPe(routeInfo.aproximada) as object);
    line.addTo(leafletMapRef.current);
    routeLayerRef.current = [
      contorno as { remove: () => void },
      line as { remove: () => void },
    ];
  }, [routeInfo, mapReady]);

  const bgGradient = atStop
    ? 'linear-gradient(160deg, #052005 0%, #0f3d0f 100%)'
    : hurry || isArriving
      ? 'linear-gradient(160deg, #1a0505 0%, #3d0f0f 100%)'
      : 'linear-gradient(160deg, #0a0a0a 0%, #1a1a2e 100%)';

  const accentColor = atStop ? '#22c55e' : hurry || isArriving ? '#ef4444' : '#fbbf24';

  const statusLabel = arrived
    ? 'Chegou!'
    : atStop
      ? 'Você está no ponto!'
      : hurry
        ? 'CORRE! Baú chega antes de você'
        : isArriving
          ? 'Chegando agora'
          : 'Modo viagem ativo';

  return (
    <div
      className="fixed inset-0 z-[200] flex flex-col"
      // paddingTop: o mapa começa abaixo da barra de status/Dynamic Island. A faixa
      // fica com a cor sólida do fundo, então o blur automático do iOS 26 não aparece
      // e o aviso de status deixa de ficar escondido atrás do notch.
      style={{ background: bgGradient, transition: 'background 1s ease', paddingTop: 'env(safe-area-inset-top, 0px)' }}
    >
      <style>{`
        @keyframes tripPulse { 0%,100%{opacity:1;transform:scale(1)} 50%{opacity:0.7;transform:scale(0.97)} }
        @keyframes tripBounce { 0%,100%{transform:translateY(0)} 50%{transform:translateY(-8px)} }
        @keyframes tripRing { 0%{transform:scale(0.5);opacity:0.7} 100%{transform:scale(2.2);opacity:0} }
        .trip-bus { position:relative; width:40px; height:40px; }
        .trip-bus img { position:relative; width:36px; height:36px; object-fit:contain; z-index:2; }
        .trip-bus-ring { position:absolute; left:2px; top:2px; width:36px; height:36px; border-radius:50%; background:rgba(251,191,36,0.55); animation:tripRing 1.8s ease-out infinite; z-index:1; }
        .trip-bus-other { width:12px; height:12px; border-radius:50%; background:#fbbf24; border:2px solid #fff; opacity:0.75; box-shadow:0 0 4px rgba(0,0,0,0.4); }
        .trip-user { position:relative; width:22px; height:22px; }
        .trip-user-dot { position:absolute; left:3px; top:3px; width:16px; height:16px; border-radius:50%; background:#3b82f6; border:3px solid #fff; box-shadow:0 1px 4px rgba(0,0,0,0.4); z-index:2; }
        .trip-destino { width:40px; height:40px; border-radius:50%; background:#2563eb; border:3px solid #fff; box-shadow:0 2px 10px rgba(0,0,0,0.45); display:flex; align-items:center; justify-content:center; }
        .trip-destino img { width:24px; height:24px; object-fit:contain; }
        .trip-user-ring { position:absolute; left:0; top:0; width:22px; height:22px; border-radius:50%; background:rgba(59,130,246,0.5); animation:tripRing 2s ease-out infinite; z-index:1; }
      `}</style>

      {/* ── Mapa ─────────────────────────────────────────────────────────── */}
      <div style={{ flex: '1', position: 'relative', minHeight: 0 }}>
        <div ref={mapDivRef} style={{ width: '100%', height: '100%' }} />
        <MapSkeleton estado={estadoSkeleton} light={false} />

        {/* Status badge */}
        <div
          className="absolute top-3 left-1/2 -translate-x-1/2 z-[1000] px-4 py-2 rounded-2xl flex items-center gap-2"
          style={{ background: 'rgba(0,0,0,0.75)', backdropFilter: 'blur(8px)', border: `1px solid ${accentColor}40`, whiteSpace: 'nowrap' }}
        >
          <div className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: accentColor, animation: 'tripPulse 1s ease-in-out infinite' }} />
          <span className="text-[9px] font-black uppercase tracking-widest" style={{ color: accentColor }}>
            {statusLabel}
          </span>
        </div>

        {/* Ônibus em tempo real */}
        <div
          className="absolute left-1/2 top-14 z-[1000] -translate-x-1/2 px-3 py-1.5 rounded-2xl flex items-center gap-2"
          style={{ background: 'rgba(0,0,0,0.75)', backdropFilter: 'blur(8px)', whiteSpace: 'nowrap',
            border: `1px solid ${busInfo.status === 'lost' ? 'rgba(239,68,68,0.4)' : 'rgba(251,191,36,0.35)'}` }}
        >
          {busInfo.status === 'searching' && (
            <span className="text-[9px] font-black uppercase tracking-widest" style={{ color: 'rgba(255,255,255,0.6)' }}>
              Procurando o ônibus...
            </span>
          )}
          {busInfo.status === 'lost' && (
            <span className="text-[9px] font-black uppercase tracking-widest text-red-400">
              Ônibus sem sinal no momento
            </span>
          )}
          {busInfo.status === 'live' && busInfo.distM !== null && busInfo.updatedAt !== null && (
            <span className="inline-flex items-center gap-1.5 text-[9px] font-black uppercase tracking-widest text-yellow-400">
              <img src="/bau.svg" alt="" style={{ width: 15, height: 15, objectFit: 'contain' }} />
              {rotuloDistanciaOnibus(busInfo.distM)}
              <span style={{ color: 'rgba(255,255,255,0.45)' }}>
                {' '}· há {Math.max(0, Math.round((Date.now() - busInfo.updatedAt) / 1000))}s
              </span>
            </span>
          )}
        </div>

        {/* Centralizar (aparece depois que você mexe no mapa) */}
        {!following && (
          <button
            onClick={recenter}
            className="lg-glass lg-dark absolute bottom-3 right-3 z-[1000] flex items-center gap-1.5 rounded-full px-4 py-2.5 text-[9px] font-black uppercase tracking-widest text-yellow-300 active:scale-95"
            aria-label="Centralizar mapa"
          >
            <TargetIcon size={12} /> Centralizar
          </button>
        )}

        {/* GPS status */}
        {locationStatus === 'loading' && (
          <div className="absolute bottom-3 left-3 z-[1000] flex items-center gap-2 px-3 py-2 rounded-xl"
            style={{ background: 'rgba(0,0,0,0.7)' }}>
            <div className="w-3 h-3 border-2 border-blue-400 border-t-transparent rounded-full animate-spin" />
            <span className="text-[9px] font-black text-blue-400 uppercase tracking-widest">Buscando GPS...</span>
          </div>
        )}
        {locationStatus === 'denied' && (
          <div className="absolute bottom-3 left-3 z-[1000] px-3 py-2 rounded-xl"
            style={{ background: 'rgba(0,0,0,0.7)' }}>
            <span className="text-[9px] font-black text-red-400 uppercase tracking-widest">Seu GPS negado</span>
          </div>
        )}
      </div>

      {/* ── Painel inferior ───────────────────────────────────────────────── */}
      <div
        className="shrink-0 px-4 pt-4 pb-8 flex flex-col gap-3"
        style={{ background: 'rgba(0,0,0,0.85)', backdropFilter: 'blur(12px)' }}
      >
        <div className="flex items-center gap-3">
          {/* Countdown ring */}
          <div className="relative shrink-0 flex items-center justify-center" style={{ width: 110, height: 110 }}>
            <Ring progress={progress} isArriving={isArriving || hurry} />
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              {arrived ? (
                <img src="/bau.svg" alt="" style={{ width: 34, height: 34, objectFit: 'contain', animation: 'tripBounce 0.8s ease-in-out infinite' }} />
              ) : (
                <>
                  <span className="font-black tabular-nums leading-none" style={{ fontSize: 24, color: accentColor, letterSpacing: '-0.02em' }}>
                    {mins}:{seconds}
                  </span>
                  <span className="text-[7px] font-black uppercase tracking-widest mt-0.5" style={{ color: 'rgba(255,255,255,0.4)' }}>
                    restante
                  </span>
                </>
              )}
            </div>
          </div>

          {/* Info */}
          <div className="flex-1 min-w-0 flex flex-col gap-2">
            <div>
              <p className="text-[8px] font-black uppercase tracking-widest" style={{ color: 'rgba(255,255,255,0.4)' }}>
                Linha {tripTarget.lineNumber}
              </p>
              <p className="font-black text-sm text-white uppercase leading-tight truncate">
                {tripTarget.destination}
              </p>
              <p className="text-[9px] font-bold mt-0.5" style={{ color: 'rgba(255,255,255,0.35)' }}>
                Ponto {tripTarget.stopId}
              </p>
            </div>

            <div className="flex gap-2">
              {routeInfo && (
                <div
                  className="flex-1 rounded-xl px-3 py-2"
                  style={{
                    background: hurry ? 'rgba(239,68,68,0.15)' : 'rgba(59,130,246,0.15)',
                    border: `1px solid ${hurry ? 'rgba(239,68,68,0.3)' : 'rgba(59,130,246,0.3)'}`,
                  }}
                >
                  <p className="text-[7px] font-black uppercase tracking-widest" style={{ color: hurry ? '#ef4444' : '#3b82f6' }}>
                    A pé
                  </p>
                  <p className="font-black text-sm" style={{ color: hurry ? '#ef4444' : '#3b82f6' }}>
                    ~{routeInfo.walkingMinutes} min
                  </p>
                  <p className="text-[7px] font-bold opacity-60" style={{ color: hurry ? '#ef4444' : '#3b82f6' }}>
                    {routeInfo.distanceM < 1000
                      ? `${Math.round(routeInfo.distanceM)}m`
                      : `${(routeInfo.distanceM / 1000).toFixed(1)}km`}
                    {routeInfo.aproximada ? ' em linha reta' : ' pelas ruas · OSRM'}
                  </p>
                </div>
              )}

              <div
                className="flex-1 rounded-xl px-3 py-2"
                style={{ background: 'rgba(251,191,36,0.1)', border: '1px solid rgba(251,191,36,0.25)' }}
              >
                <p className="text-[7px] font-black uppercase tracking-widest text-yellow-400">Ônibus</p>
                <p className="font-black text-sm text-yellow-400">
                  ~{Math.ceil((secondsRemaining ?? 0) / 60)} min
                </p>
                <p className="text-[7px] font-bold text-yellow-400 opacity-60">
                  Est. original: {tripTarget.minutesWhenSet}m
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Compartilhar viagem + aviso de descida */}
        <div className="flex gap-2">
          <button
            onClick={() => void compartilharViagem()}
            className="flex-1 py-3 rounded-2xl font-black text-[10px] uppercase tracking-widest active:scale-95 transition-all flex items-center justify-center gap-2"
            style={{ background: 'rgba(250,204,21,0.15)', color: '#facc15', border: '1px solid rgba(250,204,21,0.4)' }}
          >
            <ShareIcon size={14} color="#facc15" /> Compartilhar viagem
          </button>
          <button
            onClick={() => { setEscolhendoDescida(v => !v); haptic(30); }}
            className="flex-1 py-3 rounded-2xl font-black text-[10px] uppercase tracking-widest active:scale-95 transition-all flex items-center justify-center gap-2"
            style={{ background: descida ? 'rgba(34,197,94,0.18)' : 'rgba(255,255,255,0.08)', color: descida ? '#4ade80' : 'rgba(255,255,255,0.75)', border: `1px solid ${descida ? 'rgba(34,197,94,0.45)' : 'rgba(255,255,255,0.15)'}` }}
          >
            <PinIcon size={14} /> {descida ? 'Trocar descida' : 'Avisar minha descida'}
          </button>
        </div>

        {menuCompartilhar && (
          <div className="flex gap-2">
            <a
              href={linkWhatsAppViagem(dadosViagem)}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setMenuCompartilhar(false)}
              className="flex-1 py-3 rounded-2xl font-black text-[10px] uppercase tracking-widest text-center active:scale-95 transition-all"
              style={{ background: '#22c55e', color: '#052005' }}
            >
              Mandar no WhatsApp
            </a>
            <button
              onClick={() => void copiarViagem()}
              className="flex-1 py-3 rounded-2xl font-black text-[10px] uppercase tracking-widest active:scale-95 transition-all"
              style={{ background: 'rgba(255,255,255,0.1)', color: '#fff', border: '1px solid rgba(255,255,255,0.2)' }}
            >
              Copiar texto
            </button>
          </div>
        )}

        {escolhendoDescida && (
          <div className="w-full rounded-2xl p-3 flex flex-col gap-2" style={{ background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.12)' }}>
            <p className="text-[9px] font-black uppercase tracking-widest text-yellow-400">Onde você vai descer?</p>
            <input
              value={buscaDescida}
              onChange={e => setBuscaDescida(e.target.value)}
              placeholder="Buscar pelo nome ou número do ponto"
              className="w-full rounded-xl px-3 py-2.5 text-sm font-bold text-white outline-none"
              style={{ background: 'rgba(0,0,0,0.45)', border: '1px solid rgba(255,255,255,0.15)' }}
            />
            <div className="flex flex-col gap-1 overflow-y-auto" style={{ maxHeight: 180 }}>
              {filtrarDescida(favoritosDescida).map(p => (
                <button key={`fav-${p.id}`} onClick={() => escolherDescida(p)}
                  className="text-left rounded-xl px-3 py-2.5 active:scale-[0.98] transition-all"
                  style={{ background: 'rgba(250,204,21,0.12)', border: '1px solid rgba(250,204,21,0.3)' }}>
                  <span className="block text-[11px] font-black text-white leading-tight">{p.nome}</span>
                  <span className="block text-[8px] font-bold uppercase tracking-widest text-yellow-400">Favorito · Ponto {p.id}</span>
                </button>
              ))}
              {filtrarDescida(paradasDescida).slice(0, 30).map(p => (
                <button key={p.id} onClick={() => escolherDescida(p)}
                  className="text-left rounded-xl px-3 py-2.5 active:scale-[0.98] transition-all"
                  style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.08)' }}>
                  <span className="block text-[11px] font-black text-white leading-tight">{p.nome}</span>
                  <span className="block text-[8px] font-bold uppercase tracking-widest" style={{ color: 'rgba(255,255,255,0.4)' }}>Ponto {p.id}</span>
                </button>
              ))}
              {filtrarDescida(favoritosDescida).length === 0 && filtrarDescida(paradasDescida).length === 0 && (
                <p className="text-[10px] font-bold py-2" style={{ color: 'rgba(255,255,255,0.5)' }}>
                  Nenhum ponto conhecido desta linha na base. Favorite o ponto de descida na busca para ele aparecer aqui.
                </p>
              )}
            </div>
            <p className="text-[8px] font-bold leading-relaxed" style={{ color: 'rgba(255,255,255,0.45)' }}>
              O aviso funciona com o app aberto e a tela ligada. A lista mostra os pontos conhecidos da linha na base do app, que pode não ter todas as paradas.
            </p>
          </div>
        )}

        {descida && estadoDescida === 'longe' && (
          <div className="w-full rounded-2xl p-3 flex items-center gap-3" style={{ background: 'rgba(34,197,94,0.12)', border: '1px solid rgba(34,197,94,0.35)' }}>
            <div className="flex-1 min-w-0">
              <p className="text-[8px] font-black uppercase tracking-widest text-green-400">Aviso de descida ligado</p>
              <p className="font-black text-xs text-white leading-tight truncate">{descida.nome}</p>
              <p className="text-[8px] font-bold text-green-400/70">
                {locationStatus === 'denied'
                  ? 'Seu GPS está negado — libere a localização para o aviso funcionar'
                  : gpsFracoDescida
                    ? 'GPS fraco no momento — o aviso pode atrasar'
                    : distDescidaM !== null
                      ? `Faltam ${formatarMetros(distDescidaM)} · aviso a 400 m`
                      : 'Aguardando GPS...'}
                {' '}· mantenha o app aberto e a tela ligada
              </p>
            </div>
            <button onClick={cancelarDescida}
              className="shrink-0 rounded-xl px-3 py-2 text-[9px] font-black uppercase tracking-widest active:scale-95"
              style={{ background: 'rgba(255,255,255,0.1)', color: '#fff', border: '1px solid rgba(255,255,255,0.2)' }}>
              Cancelar aviso
            </button>
          </div>
        )}

        {descida && estadoDescida !== 'longe' && (
          <div
            role="alert"
            className="w-full rounded-2xl p-4 text-center"
            style={{
              background: estadoDescida === 'chegou' ? '#22c55e' : '#facc15',
              animation: 'tripPulse 0.9s ease-in-out infinite',
            }}
          >
            <p className="font-black text-base uppercase tracking-wider" style={{ color: '#052005' }}>
              {estadoDescida === 'chegou' ? 'É o seu ponto! Desça agora' : 'Prepare-se para descer'}
            </p>
            <p className="text-[10px] font-black mt-0.5" style={{ color: 'rgba(5,32,5,0.75)' }}>
              {descida.nome}{distDescidaM !== null ? ` · a ${formatarMetros(distDescidaM)}` : ''}
            </p>
            <button onClick={cancelarDescida}
              className="mt-3 rounded-xl px-4 py-2 text-[9px] font-black uppercase tracking-widest active:scale-95"
              style={{ background: 'rgba(0,0,0,0.8)', color: '#fff' }}>
              Entendi, desligar aviso
            </button>
          </div>
        )}

        {/* Horário sumiu da previsão */}
        {isVanished && (
          <div
            className="w-full rounded-2xl p-3 text-center"
            style={{ background: 'rgba(249,115,22,0.15)', border: '1px solid rgba(249,115,22,0.4)' }}
          >
            <p className="font-black text-sm text-orange-400 uppercase tracking-wider">
              Esse horário sumiu da previsão
            </p>
            <p className="text-[9px] font-bold text-orange-400/70 mt-0.5">
              Provavelmente não vai passar — considere a próxima opção
            </p>
          </div>
        )}

        {/* Chegou no ponto */}
        {atStop && (
          <div
            className="w-full rounded-2xl p-3 text-center"
            style={{ background: 'rgba(34,197,94,0.15)', border: '1px solid rgba(34,197,94,0.3)' }}
          >
            <p className="font-black text-sm text-green-400 uppercase tracking-wider">
              Você está no ponto!
            </p>
            <p className="text-[9px] font-bold text-green-400/60 mt-0.5">
              Aguarde o ônibus chegar
            </p>
          </div>
        )}

        {/* Ônibus chegou */}
        {arrived && !atStop && (
          <div
            className="w-full rounded-2xl p-3 text-center"
            style={{ background: 'rgba(239,68,68,0.15)', border: '1px solid rgba(239,68,68,0.3)' }}
          >
            <p className="font-black text-sm text-red-400 uppercase tracking-wider">Seu baú chegou!</p>
            <p className="text-[9px] font-bold text-red-400/60 mt-0.5">Prepare-se para embarcar</p>
          </div>
        )}

        <button
          onClick={() => { onCancel(); haptic(40); }}
          className="w-full py-4 rounded-2xl font-black text-xs uppercase tracking-widest active:scale-95 transition-all"
          style={{
            background: arrived || atStop ? accentColor : 'rgba(255,255,255,0.08)',
            color: arrived || atStop ? '#000' : 'rgba(255,255,255,0.5)',
            border: arrived || atStop ? 'none' : '1px solid rgba(255,255,255,0.1)',
          }}
        >
          {arrived || atStop ? 'Concluir viagem' : 'Cancelar modo viagem'}
        </button>
      </div>
    </div>
  );
};

export default TripModeOverlay;
