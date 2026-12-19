import React, { useEffect, useRef, useState, useCallback } from 'react';
import { ThemeTokens, LeafletLib, LeafletMap, LeafletMarker } from '../types';
import { loadLeaflet } from '../utils/leaflet';
import { MAP_TILE_URL, MAP_TILE_OPTIONS } from '../utils/mapTiles';
import { escapeHtml } from '../utils/escapeHtml';
import MapSkeleton, { useMapSkeleton } from './MapSkeleton';
import SugerirPonto from './SugerirPonto';
import { escolherCentroMapa, chaveAvisoPontoNaoCadastrado, Coordenada } from '../utils/centroMapa';
import { situacaoVeiculo, cartaoOnibusHtml } from '../utils/situacaoVeiculo';
import { pinPontoHtml, pinOnibusHtml } from '../utils/pinMapa';

const normDestino = (s: string): string =>
  s.toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Z0-9]/g, '').trim();

const geoDistance = (lat1: number, lng1: number, lat2: number, lng2: number): number => {
  const dLat = lat2 - lat1;
  const dLng = lng2 - lng1;
  return Math.sqrt(dLat * dLat + dLng * dLng);
};

export interface MiniMapProps {
  stopLat: number;
  stopLng: number;
  stopNome: string;
  /** Número do ponto pesquisado. */
  stopId?: string;
  /** false = ponto ainda não cadastrado na base: centra no usuário e avisa. */
  stopConhecido?: boolean;
  lineNumber: string;
  destination: string;
  /** Incrementado pelo pai toda vez que os dados da linha atualizam — dispara novo fetch aqui */
  refreshKey: number;
  onClose: () => void;
  theme: ThemeTokens;
  lightTheme: boolean;
}

const MiniMap: React.FC<MiniMapProps> = ({
  stopLat, stopLng, stopNome, stopId, stopConhecido = true, lineNumber, destination,
  refreshKey, onClose, theme, lightTheme,
}) => {
  const mapDivRef = useRef<HTMLDivElement>(null);
  const leafletMapRef = useRef<LeafletMap | null>(null);
  const busMarkerRef = useRef<LeafletMarker | null>(null);
  const outrosBusRef = useRef<LeafletMarker[]>([]);
  const [situacaoProximo, setSituacaoProximo] = useState<string | null>(null);
  const stopMarkerRef = useRef<LeafletMarker | null>(null);
  // AbortController para cancelar fetch ao desmontar ou iniciar novo fetch antes do anterior terminar
  const abortRef = useRef<AbortController | null>(null);
  // Flag para evitar setState em componente já desmontado
  const isMountedRef = useRef(true);

  const [mapReady, setMapReady] = useState(false);
  const { estadoSkeleton, ligarTiles } = useMapSkeleton();
  const [busFound, setBusFound] = useState<boolean | null>(null);
  // Ponto não cadastrado: localização atual do usuário vira o centro.
  const [userCoords, setUserCoords] = useState<Coordenada | null>(null);
  const userCoordsRef = useRef<Coordenada | null>(null);
  const userMarkerRef = useRef<LeafletMarker | null>(null);
  const [avisoFechado, setAvisoFechado] = useState<boolean>(() => {
    if (stopConhecido || !stopId) return true;
    try { return sessionStorage.getItem(chaveAvisoPontoNaoCadastrado(stopId)) === '1'; }
    catch { return false; }
  });
  const fecharAviso = () => {
    setAvisoFechado(true);
    if (stopId) {
      try { sessionStorage.setItem(chaveAvisoPontoNaoCadastrado(stopId), '1'); } catch { /* sessão sem storage */ }
    }
  };
  const [fetching, setFetching] = useState(false);

  const fetchBus = useCallback(async (map: LeafletMap, L: LeafletLib) => {
    // Aborta fetch anterior antes de começar novo
    if (abortRef.current) abortRef.current.abort();
    abortRef.current = new AbortController();
    const { signal } = abortRef.current;

    // Só atualiza estado se o componente ainda estiver montado
    if (!isMountedRef.current) return;
    setFetching(true);

    try {
      const r = await fetch(`/api/realtimebus?linha=${lineNumber}`, { signal });
      if (!r.ok) {
        if (isMountedRef.current && !signal.aborted) setBusFound(false);
        return;
      }
      const onibus = await r.json();

      // Checa abort/unmount após cada await
      if (signal.aborted || !isMountedRef.current) return;

      if (!Array.isArray(onibus) || onibus.length === 0) {
        if (isMountedRef.current) setBusFound(false);
        return;
      }

      type BusData = { lat: number; lng: number; destino?: string; numero?: number; status?: string; acessivel?: boolean };
      const withCoords: BusData[] = onibus.filter((bus: BusData) => bus.lat && bus.lng);
      if (withCoords.length === 0) {
        if (isMountedRef.current) setBusFound(false);
        return;
      }

      const destNorm = normDestino(destination);
      const mesmoDestino = withCoords.filter(bus =>
        normDestino(bus.destino || '').includes(destNorm) || destNorm.includes(normDestino(bus.destino || ''))
      );
      const candidatos = mesmoDestino.length > 0 ? mesmoDestino : withCoords;

      const referencia = escolherCentroMapa(
        stopConhecido ? { lat: stopLat, lng: stopLng } : null,
        userCoordsRef.current,
      );
      const maisProximo = candidatos.reduce<BusData | null>((closest, bus) => {
        if (!closest) return bus;
        return geoDistance(referencia.lat, referencia.lng, bus.lat, bus.lng) < geoDistance(referencia.lat, referencia.lng, closest.lat, closest.lng)
          ? bus : closest;
      }, null);

      if (!maisProximo) {
        if (isMountedRef.current) setBusFound(false);
        return;
      }

      if (!isMountedRef.current || signal.aborted) return;
      setBusFound(true);
      setSituacaoProximo(maisProximo.status ?? null);

      const iconeOnibus = (status?: string, largura = 34) => {
        const sit = situacaoVeiculo(status);
        const altura = Math.round(largura * 44 / 36);
        return L.divIcon({
          html: `<div style="width:${largura}px;height:${altura}px;filter:drop-shadow(0 2px 4px rgba(0,0,0,0.45));">${pinOnibusHtml(sit?.cor)}</div>`,
          className: '', iconSize: [largura, altura], iconAnchor: [largura / 2, altura], popupAnchor: [0, -altura],
        });
      };
      const cartao = (bus: BusData) => cartaoOnibusHtml({
        linha: escapeHtml(lineNumber),
        destino: escapeHtml(bus.destino || destination),
        numero: bus.numero ?? null,
        status: bus.status ?? null,
        acessivel: bus.acessivel ?? null,
      });

      if (busMarkerRef.current) {
        busMarkerRef.current.setLatLng([maisProximo.lat, maisProximo.lng]);
        busMarkerRef.current.setIcon(iconeOnibus(maisProximo.status));
        busMarkerRef.current.setPopupContent(cartao(maisProximo));
      } else {
        busMarkerRef.current = L.marker([maisProximo.lat, maisProximo.lng], { icon: iconeOnibus(maisProximo.status) })
          .addTo(map)
          .bindPopup(cartao(maisProximo));
      }

      // Demais ônibus da linha neste sentido, menores, também tocáveis.
      outrosBusRef.current.forEach(m => m.remove());
      outrosBusRef.current = candidatos
        .filter(bus => bus !== maisProximo)
        .map(bus => L.marker([bus.lat, bus.lng], { icon: iconeOnibus(bus.status, 26) })
          .addTo(map)
          .bindPopup(cartao(bus)));

      // Centraliza o mapa entre a referência (ponto, ou você se o ponto
      // não está cadastrado) e o ônibus.
      const diff = Math.abs(referencia.lat - maisProximo.lat) + Math.abs(referencia.lng - maisProximo.lng);
      if (diff < 0.002) {
        map.setView([referencia.lat, referencia.lng], 15, { animate: true });
      } else {
        map.fitBounds(
          [
            [Math.min(referencia.lat, maisProximo.lat), Math.min(referencia.lng, maisProximo.lng)],
            [Math.max(referencia.lat, maisProximo.lat), Math.max(referencia.lng, maisProximo.lng)],
          ],
          { padding: [40, 40], animate: true, maxZoom: 17 }
        );
      }
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AbortError') return;
      if (isMountedRef.current) setBusFound(false);
    } finally {
      // Só atualiza o spinner se não foi abortado e componente ainda está montado
      if (isMountedRef.current && !signal.aborted) {
        setFetching(false);
      }
    }
  }, [lineNumber, destination, stopLat, stopLng, stopConhecido]);

  // Inicializa o mapa uma única vez ao montar
  useEffect(() => {
    isMountedRef.current = true;


    loadLeaflet().then(() => {
      if (!isMountedRef.current || !mapDivRef.current || leafletMapRef.current) return;
      const L = (window as unknown as { L: LeafletLib }).L;

      const centroInicial = escolherCentroMapa(
        stopConhecido ? { lat: stopLat, lng: stopLng } : null,
        userCoordsRef.current,
      );
      const map = L.map(mapDivRef.current, {
        center: [centroInicial.lat, centroInicial.lng],
        zoom: centroInicial.zoom,
        zoomControl: false,
        attributionControl: false,
      } as object);

      const camadaTiles = L.tileLayer(MAP_TILE_URL, MAP_TILE_OPTIONS);
      ligarTiles(camadaTiles);
      camadaTiles.addTo(map);

      const stopIcon = L.divIcon({
        html: `<div style="width:30px;height:38px;filter:drop-shadow(0 2px 4px rgba(0,0,0,0.45));">${pinPontoHtml()}</div>`,
        className: '', iconSize: [30, 38], iconAnchor: [15, 38], popupAnchor: [0, -38],
      });
      if (stopConhecido) {
        stopMarkerRef.current = L.marker([stopLat, stopLng], { icon: stopIcon })
          .addTo(map)
          .bindPopup(escapeHtml(stopNome));
      }

      leafletMapRef.current = map;
      if (isMountedRef.current) setMapReady(true);
    }).catch(() => {});

    // Cleanup: marca como desmontado, aborta fetch pendente, remove markers e destrói mapa
    return () => {
      isMountedRef.current = false;
      if (abortRef.current) { abortRef.current.abort(); abortRef.current = null; }
      if (busMarkerRef.current) { busMarkerRef.current.remove(); busMarkerRef.current = null; }
      outrosBusRef.current.forEach(m => m.remove()); outrosBusRef.current = [];
      if (stopMarkerRef.current) { stopMarkerRef.current.remove(); stopMarkerRef.current = null; }
      if (userMarkerRef.current) { userMarkerRef.current.remove(); userMarkerRef.current = null; }
      if (leafletMapRef.current) { leafletMapRef.current.remove(); leafletMapRef.current = null; }
    };
  }, []); // eslint-disable-line

  // Ponto não cadastrado: pede a localização atual uma vez e centra nela.
  // Negada/indisponível: fica o centro padrão, sem erro na tela.
  useEffect(() => {
    if (stopConhecido || !navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      pos => {
        if (!isMountedRef.current) return;
        const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        userCoordsRef.current = coords;
        setUserCoords(coords);
      },
      () => { /* sem GPS: centro padrão de Senador Canedo */ },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    );
  }, [stopConhecido]);

  // Marcador "você está aqui" + centraliza quando o GPS chega.
  useEffect(() => {
    if (!userCoords || !mapReady || !leafletMapRef.current) return;
    const L = (window as unknown as { L?: LeafletLib }).L;
    if (!L) return;
    const map = leafletMapRef.current;
    if (userMarkerRef.current) {
      userMarkerRef.current.setLatLng([userCoords.lat, userCoords.lng]);
    } else {
      const userIcon = L.icon({
        iconUrl: '/localizacao.png',
        iconSize: [28, 28],
        iconAnchor: [14, 28],
        popupAnchor: [0, -28],
      });
      userMarkerRef.current = L.marker([userCoords.lat, userCoords.lng], { icon: userIcon })
        .addTo(map)
        .bindPopup('Você está aqui');
    }
    if (!busMarkerRef.current) {
      map.setView([userCoords.lat, userCoords.lng], 15, { animate: true });
    }
  }, [userCoords, mapReady]);

  // Dispara busca toda vez que o mapa estiver pronto OU quando refreshKey mudar
  useEffect(() => {
    if (!mapReady || !leafletMapRef.current) return;
    const L = (window as unknown as { L?: LeafletLib }).L;
    if (!L) return;
    fetchBus(leafletMapRef.current, L);
  }, [mapReady, refreshKey, fetchBus]);

  return (
    <div
      className="mt-2 rounded-[1.5rem] overflow-hidden border"
      style={{
        borderColor: lightTheme ? 'rgba(37,99,235,0.25)' : 'rgba(96,165,250,0.2)',
        background: lightTheme ? 'rgba(239,246,255,1)' : 'rgba(15,23,42,0.9)',
      }}
    >
      <div
        className="flex items-center justify-between px-4 py-2.5"
        style={{ background: lightTheme ? 'rgba(37,99,235,0.1)' : 'rgba(29,78,216,0.35)' }}
      >
        <div className="flex items-center gap-2 min-w-0">
          {fetching
            ? <div className="w-2 h-2 border border-blue-400 border-t-transparent rounded-full animate-spin shrink-0" />
            : busFound !== false
              ? <span className="w-1.5 h-1.5 rounded-full bg-green-400 animate-pulse shrink-0" />
              : null
          }
          <span className="font-black text-[10px] uppercase tracking-widest text-blue-400 truncate">
            Linha {lineNumber} ao vivo
          </span>
          {busFound && situacaoVeiculo(situacaoProximo) && (
            <span className="text-[9px] font-black shrink-0" style={{ color: situacaoVeiculo(situacaoProximo)!.cor }}>
              {situacaoVeiculo(situacaoProximo)!.rotulo}
            </span>
          )}
          {busFound === false && !fetching && (
            <span className={`text-[9px] font-bold ${theme.subtext} shrink-0`}>
              — nenhum ônibus detectado
            </span>
          )}
        </div>
        <button onClick={onClose} className="p-1 active:scale-95 transition-transform shrink-0" aria-label="Fechar mapa ao vivo">
          <img src="/fechar.png" alt="Fechar" style={{ width: 18, height: 18, objectFit: 'contain', opacity: 0.6 }} />
        </button>
      </div>

      {!stopConhecido && !avisoFechado && (
        <div className="flex items-center gap-2 px-4 py-2.5 border-t border-yellow-400/20 bg-yellow-400/10">
          <p className={`flex-1 text-[10px] font-bold leading-relaxed ${theme.subtext}`}>
O ponto {stopId} ainda não está no app. Quer ajudar a cadastrar?
          </p>
          <SugerirPonto
            theme={theme}
            lightTheme={lightTheme}
            numeroInicial={stopId}
            gpsInicial={userCoords}
            compacto
          />
          <button
            onClick={fecharAviso}
            className="p-1 active:scale-95 transition-transform shrink-0"
            aria-label="Fechar aviso de ponto não cadastrado"
          >
            <img src="/fechar.png" alt="Fechar" style={{ width: 14, height: 14, objectFit: 'contain', opacity: 0.6 }} />
          </button>
        </div>
      )}

      <div style={{ position: 'relative' }}>
        <div ref={mapDivRef} style={{ height: 200, width: '100%' }} />
        <MapSkeleton estado={estadoSkeleton} light={lightTheme} compacto />
      </div>
    </div>
  );
};

export default MiniMap;
