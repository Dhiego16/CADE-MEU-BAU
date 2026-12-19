import React, { useRef, useEffect, useCallback, useState } from 'react';
import { BusLine, ThemeTokens, LeafletLib, LeafletMap, LeafletMarker, PontoDataWithMarker } from '../../types';
import { haptic } from '../../utils';
import { escapeHtml } from '../../utils/escapeHtml';
import MiniMap from '../MiniMap';
import BotaoGpsMapa from '../BotaoGpsMapa';
import MapSkeleton, { useMapSkeleton } from '../MapSkeleton';
import PONTOS_DATA from '../../pontos.json';
import { loadLeaflet } from '../../utils/leaflet';
import { MAP_TILE_URL, MAP_TILE_OPTIONS } from '../../utils/mapTiles';
import { BulbIcon, PinIcon, SearchIcon, ShareIcon, SignalIcon, WalkingIcon } from '../icons';
import { limitesDasParadas, paradasDaLinha } from '../../utils/paradasLinha';
import { situacaoVeiculo, cartaoOnibusHtml } from '../../utils/situacaoVeiculo';
import { pinPontoHtml, pinOnibusHtml } from '../../utils/pinMapa';
import { onibusPertoDaVista } from '../../utils/onibusVisiveis';
import { opacidadePonto, zoomAoSelecionarPonto, centroParaPontoComPainel } from '../../utils/pontoSelecionadoMapa';

interface MiniMapConfig {
  key: string;
  lineNumber: string;
  stopLat: number;
  stopLng: number;
  stopNome: string;
  destination: string;
}

interface MapTabProps {
  activeTab: string;
  theme: ThemeTokens;
  lightTheme: boolean;
  activeMiniMap: MiniMapConfig | null;
  miniMapRefreshKey: number;
  selectedStop: { id: string; nome: string } | null;
  stopLines: BusLine[];
  stopLinesLoading: boolean;
  stopLinesError: string | null;
  stopLiveLinesMap: Record<string, boolean>;
  mapRefreshCountdown: number;
  showMapOnboarding: boolean;
  locationError: boolean;
  walkingMinutes: number | null;
  parseTime: (t?: string) => number;
  onToggleMiniMap: (config: MiniMapConfig) => void;
  onCloseMiniMap: () => void;
  onCloseStop: () => void;
  onGoToSearch: (pontoId: string) => void;
  onShareStop: (pontoId: string, nomePonto: string) => void;
  onMapReady: () => void;
  onLocationError: () => void;
  onSelectStop: (stop: { id: string; nome: string }) => void;
  onBuscarLinhas: (pontoId: string) => void;
  /** Linha cujas paradas conhecidas estão marcadas no mapa (sem traçado). */
  linhaNoMapa: { numero: string; destino: string } | null;
  onVerParadasLinha: (numero: string, destino: string) => void;
  onFecharLinhaNoMapa: () => void;
  onDismissOnboarding: () => void;
  mapRef: React.RefObject<HTMLDivElement | null>;
  leafletMapRef: React.RefObject<LeafletMap | null>;
  markersRef: React.RefObject<LeafletMarker[]>;
  pontosDataRef: React.RefObject<PontoDataWithMarker[]>;
  leafletLoadingRef: React.RefObject<boolean>;
  userLocationRef: React.RefObject<{ lat: number; lng: number } | null>;
  filtrarMarkersPorRaioRef: React.RefObject<((lat: number, lng: number) => void) | null>;
}

// ── Skeleton de linha no painel do ponto ──────────────────────────────────────
const StopLineSkeleton: React.FC<{ light: boolean }> = ({ light }) => (
  <div className={`${light ? 'bg-white border-gray-200' : 'bg-slate-900 border-white/10'} border rounded-2xl px-4 py-3 flex items-center gap-3 animate-pulse`}>
    <div className={`w-14 h-6 rounded-xl ${light ? 'bg-gray-200' : 'bg-slate-700'}`} />
    <div className="flex-1 space-y-2">
      <div className={`h-2 w-16 rounded-full ${light ? 'bg-gray-200' : 'bg-slate-700'}`} />
      <div className={`h-3 w-32 rounded-full ${light ? 'bg-gray-200' : 'bg-slate-700'}`} />
    </div>
    <div className="flex gap-1.5">
      <div className={`w-11 h-10 rounded-xl ${light ? 'bg-gray-200' : 'bg-slate-700'}`} />
      <div className={`w-11 h-10 rounded-xl ${light ? 'bg-gray-100' : 'bg-slate-800'}`} />
    </div>
  </div>
);

const MapTab: React.FC<MapTabProps> = ({
  activeTab, theme, lightTheme,
  activeMiniMap, miniMapRefreshKey,
  selectedStop, stopLines, stopLinesLoading, stopLinesError, stopLiveLinesMap,
  mapRefreshCountdown, showMapOnboarding, locationError, walkingMinutes,
  parseTime, onToggleMiniMap, onCloseMiniMap, onCloseStop,
  onGoToSearch, onShareStop, onMapReady, onLocationError,
  onSelectStop, onBuscarLinhas, onDismissOnboarding,
  linhaNoMapa, onVerParadasLinha, onFecharLinhaNoMapa,
  mapRef, leafletMapRef, markersRef, pontosDataRef, leafletLoadingRef,
  userLocationRef, filtrarMarkersPorRaioRef,
}) => {
  const [mapLoaded, setMapLoaded] = useState(false);
  const { estadoSkeleton, ligarTiles } = useMapSkeleton(activeTab === 'map');
  const [locating, setLocating] = useState(false);
  const [camadaPontos, setCamadaPontos] = useState(true);
  const [camadaOnibus, setCamadaOnibus] = useState(false);
  const camadaPontosRef = useRef(true);
  const onibusMarkersRef = useRef<LeafletMarker[]>([]);
  const userMarkerRef = useRef<LeafletMarker | null>(null);
  const selectedStopRef = useRef<{ id: string; nome: string } | null>(null);
  const ultimoZoomPontoRef = useRef<string | null>(null);

  // Pin escondido também não recebe toque: opacidade 0 sozinha continua clicável no Leaflet.
  const aplicarVisibilidade = useCallback((marker: LeafletMarker, opacidade: number) => {
    marker.setOpacity(opacidade);
    const el = marker.getElement?.();
    if (el) {
      el.style.pointerEvents = opacidade ? '' : 'none';
      el.style.visibility = opacidade ? '' : 'hidden';
    }
  }, []);

  useEffect(() => {
    if (activeTab !== 'map' || leafletMapRef.current || leafletLoadingRef.current) return;
    leafletLoadingRef.current = true;

    const seenIds = new Set<string>();
    const PONTOS = (PONTOS_DATA as Array<{ id: string; lat: number; lng: number; nome: string }>)
      .filter(p => { if (seenIds.has(p.id)) return false; seenIds.add(p.id); return true; });


    let moveEndHandler: (() => void) | null = null;

    loadLeaflet().then(() => {
      if (!mapRef.current || leafletMapRef.current) { leafletLoadingRef.current = false; return; }
      const L = (window as unknown as { L: LeafletLib }).L;

      const map = L.map(mapRef.current, { center: [-16.7200, -49.0900], zoom: 14, zoomControl: false });
      const camadaTiles = L.tileLayer(MAP_TILE_URL, MAP_TILE_OPTIONS);
      ligarTiles(camadaTiles);
      camadaTiles.addTo(map);
      L.control.zoom({ position: 'bottomright' }).addTo(map);

      const pontoIcon = L.divIcon({
        html: `<div style="width:34px;height:42px;filter:drop-shadow(0 2px 4px rgba(0,0,0,0.45));">${pinPontoHtml()}</div>`,
        className: '', iconSize: [34, 42], iconAnchor: [17, 42], popupAnchor: [0, -42],
      });

      const calcDist = (lat1: number, lng1: number, lat2: number, lng2: number) => {
        const R = 6371000;
        const dLat = (lat2 - lat1) * Math.PI / 180;
        const dLng = (lng2 - lng1) * Math.PI / 180;
        const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLng / 2) ** 2;
        return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
      };

      const filtrarMarkersPorRaio = (userLat: number, userLng: number) => {
        const selecionadoId = selectedStopRef.current?.id ?? null;
        pontosDataRef.current.forEach(p => {
          const d = calcDist(userLat, userLng, p.lat, p.lng);
          aplicarVisibilidade(p.marker, opacidadePonto(p.id, selecionadoId, camadaPontosRef.current, d <= 500));
        });
      };
      filtrarMarkersPorRaioRef.current = filtrarMarkersPorRaio;

      PONTOS.forEach(ponto => {
        const marker = L.marker([ponto.lat, ponto.lng], { icon: pontoIcon, opacity: 0 })
          .addTo(map)
          .on('click', () => {
            onSelectStop({ id: ponto.id, nome: ponto.nome });
            onBuscarLinhas(ponto.id);
            haptic(40);
          });
        markersRef.current.push(marker);
        pontosDataRef.current.push({ ...ponto, marker });
      });

      moveEndHandler = () => {
        const c = map.getCenter();
        filtrarMarkersPorRaio(c.lat, c.lng);
      };
      map.on('moveend', moveEndHandler);
      map.on('zoomend', moveEndHandler);
      map.on('dragend', moveEndHandler);
      leafletMapRef.current = map;

      // Mapa carregado — remove skeleton
      setMapLoaded(true);
      onMapReady();

      if (navigator.geolocation) {
        setLocating(true);
        navigator.geolocation.getCurrentPosition(pos => {
          const { latitude, longitude } = pos.coords;
          userLocationRef.current = { lat: latitude, lng: longitude };
          const userIcon = L.divIcon({
            html: `<div style="width:20px;height:20px;background:#3b82f6;border-radius:50%;border:3px solid #fff;box-shadow:0 0 0 3px rgba(59,130,246,0.4);"></div>`,
            className: '', iconSize: [20, 20], iconAnchor: [10, 10],
          });
          userMarkerRef.current = L.marker([latitude, longitude], { icon: userIcon, zIndexOffset: 1100 }).addTo(map).bindPopup('Você está aqui');
          map.setView([latitude, longitude], 15);
          filtrarMarkersPorRaio(latitude, longitude);
          setLocating(false);
        }, () => {
          onLocationError();
          pontosDataRef.current.forEach(p => aplicarVisibilidade(p.marker, opacidadePonto(p.id, selectedStopRef.current?.id ?? null, camadaPontosRef.current, true)));
          setLocating(false);
        }, { timeout: 8000, enableHighAccuracy: true });
      } else {
        pontosDataRef.current.forEach(p => aplicarVisibilidade(p.marker, opacidadePonto(p.id, selectedStopRef.current?.id ?? null, camadaPontosRef.current, true)));
      }
    }).catch(() => { leafletLoadingRef.current = false; });

    return () => {
      if (leafletMapRef.current && moveEndHandler) {
        leafletMapRef.current.off('moveend', moveEndHandler);
        leafletMapRef.current.off('zoomend', moveEndHandler);
      }
    };
  }, [activeTab]); // eslint-disable-line

  // ── Paradas da linha como marcadores (sem traçado) ────────────────────────
  // A ordem real das paradas não é conhecida (levantamento do /api/ponto),
  // então nada de linha ligando os marcadores — só os pontos no mapa.
  const paradasLinha = linhaNoMapa ? paradasDaLinha(linhaNoMapa.numero) : [];
  const linhaMarkersRef = useRef<LeafletMarker[]>([]);

  useEffect(() => {
    const limpar = () => {
      linhaMarkersRef.current.forEach(m => m.remove());
      linhaMarkersRef.current = [];
    };
    if (activeTab !== 'map' || !linhaNoMapa || !mapLoaded || !leafletMapRef.current) {
      limpar();
      return;
    }
    const L = (window as unknown as { L: LeafletLib }).L;
    const map = leafletMapRef.current;
    const paradas = paradasDaLinha(linhaNoMapa.numero);
    const paradaIcon = L.divIcon({
      html: `<div style="width:32px;height:40px;filter:drop-shadow(0 2px 4px rgba(0,0,0,0.45));">${pinPontoHtml('#facc15', '#111827')}</div>`,
      className: '', iconSize: [32, 40], iconAnchor: [16, 40], popupAnchor: [0, -40],
    });
    paradas.forEach(parada => {
      const marker = L.marker([parada.lat, parada.lng], { icon: paradaIcon, zIndexOffset: 1000 })
        .addTo(map)
        .bindPopup(`<strong>${escapeHtml(parada.nome)}</strong><br/>Ponto nº ${escapeHtml(parada.id)} · linha ${escapeHtml(linhaNoMapa.numero)}<br/>Toque no marcador para ver os horários deste ponto.`)
        .on('click', () => {
          onSelectStop({ id: parada.id, nome: parada.nome });
          onBuscarLinhas(parada.id);
          haptic(40);
        });
      (marker as LeafletMarker & { pontoId?: string }).pontoId = parada.id;
      linhaMarkersRef.current.push(marker);
    });
    const limites = limitesDasParadas(paradas);
    if (limites) map.fitBounds(limites, { padding: [48, 48] });
    return limpar;
  }, [activeTab, linhaNoMapa, mapLoaded]); // eslint-disable-line

  // ── Ponto selecionado: só ele visível, com zoom nele ─────────────────────
  // Ao fechar o painel, os outros pontos voltam (camada e raio de sempre).
  // A camada Ônibus ao vivo não entra aqui: continua como estiver.
  useEffect(() => {
    selectedStopRef.current = selectedStop;
    if (!mapLoaded || !leafletMapRef.current) return;
    const map = leafletMapRef.current;
    if (!selectedStop) {
      ultimoZoomPontoRef.current = null;
      linhaMarkersRef.current.forEach(m => aplicarVisibilidade(m, 1));
      const c = map.getCenter();
      filtrarMarkersPorRaioRef.current?.(c.lat, c.lng);
      return;
    }
    pontosDataRef.current.forEach(p =>
      aplicarVisibilidade(p.marker, opacidadePonto(p.id, selectedStop.id, camadaPontosRef.current, true)));
    linhaMarkersRef.current.forEach(m =>
      aplicarVisibilidade(m, (m as LeafletMarker & { pontoId?: string }).pontoId === selectedStop.id ? 1 : 0));
    if (ultimoZoomPontoRef.current === selectedStop.id) return;
    ultimoZoomPontoRef.current = selectedStop.id;
    const ponto = pontosDataRef.current.find(p => p.id === selectedStop.id)
      ?? paradasLinha.find(p => p.id === selectedStop.id);
    if (!ponto) return;
    const zoom = zoomAoSelecionarPonto(map.getZoom?.());
    const centro = centroParaPontoComPainel(ponto.lat, ponto.lng, zoom, mapRef.current?.clientHeight ?? 600);
    map.setView(centro, zoom, { animate: true });
  }, [selectedStop, mapLoaded, activeTab]); // eslint-disable-line

  // ── Camada de ônibus ao vivo (só perto da vista, situação por cor) ───────
  useEffect(() => {
    camadaPontosRef.current = camadaPontos;
    if (!mapLoaded || !leafletMapRef.current) return;
    // Com ponto selecionado, o filtro mantém só ele visível.
    const c = leafletMapRef.current.getCenter();
    filtrarMarkersPorRaioRef.current?.(c.lat, c.lng);
  }, [camadaPontos, mapLoaded]); // eslint-disable-line

  useEffect(() => {
    const limpar = () => { onibusMarkersRef.current.forEach(m => m.remove()); onibusMarkersRef.current = []; };
    if (activeTab !== 'map' || !camadaOnibus || !mapLoaded || !leafletMapRef.current) { limpar(); return; }
    let vivo = true;
    type OnibusFrota = { lat?: number; lng?: number; linha?: string; destino?: string; numero?: number; status?: string; acessivel?: boolean };
    let frotaCache: OnibusFrota[] = [];
    const iconesPorCor = new Map<string, object>();

    // Só os ônibus perto da vista (~1 km do centro): frota toda travava o mapa.
    // Arrastar/zoom refiltra do cache, sem buscar de novo.
    const renderizar = () => {
      if (!vivo || !leafletMapRef.current) return;
      const L = (window as unknown as { L: LeafletLib }).L;
      const map = leafletMapRef.current;
      limpar();
      onibusMarkersRef.current = onibusPertoDaVista(frotaCache, map.getCenter())
        .map(b => {
          const sit = situacaoVeiculo(b.status);
          const chaveIcone = sit?.cor ?? 'sem-situacao';
          let icon = iconesPorCor.get(chaveIcone);
          if (!icon) {
            icon = L.divIcon({
              html: `<div style="width:32px;height:40px;filter:drop-shadow(0 2px 4px rgba(0,0,0,0.45));">${pinOnibusHtml(sit?.cor)}</div>`,
              className: '', iconSize: [32, 40], iconAnchor: [16, 40], popupAnchor: [0, -40],
            });
            iconesPorCor.set(chaveIcone, icon);
          }
          return L.marker([b.lat as number, b.lng as number], { icon, zIndexOffset: 500 })
            .addTo(map)
            .bindPopup(cartaoOnibusHtml({
              linha: escapeHtml(String(b.linha ?? '')),
              destino: escapeHtml(b.destino ?? ''),
              numero: b.numero ?? null,
              status: b.status ?? null,
              acessivel: b.acessivel ?? null,
            }));
        });
    };

    const buscar = async () => {
      try {
        const r = await fetch('/api/realtimebus?linha=000');
        if (!r.ok || !vivo) return;
        const frota = await r.json();
        if (!Array.isArray(frota) || !vivo) return;
        frotaCache = frota;
        renderizar();
      } catch { /* tempo real fora: camada fica vazia, sem erro na tela */ }
    };
    const map = leafletMapRef.current;
    map.on('moveend', renderizar);
    map.on('zoomend', renderizar);
    buscar();
    const timer = setInterval(buscar, 30000);
    return () => {
      vivo = false;
      clearInterval(timer);
      map.off('moveend', renderizar);
      map.off('zoomend', renderizar);
      limpar();
    };
  }, [activeTab, camadaOnibus, mapLoaded]); // eslint-disable-line

  const getColor = (t: string) => {
    if (!t || t === 'SEM PREVISÃO') return 'bg-slate-800 text-slate-500';
    if (t.toLowerCase().includes('agora')) return 'bg-red-600 text-white';
    const m = parseInt(t) || 999;
    if (m <= 3) return 'bg-red-600 text-white';
    if (m <= 8) return 'bg-yellow-500 text-black';
    return 'bg-emerald-500 text-white';
  };

  return (
    <div style={{ position: 'fixed', top: 'calc(env(safe-area-inset-top, 0px) + 68px)', left: 0, right: 0, bottom: 'calc(env(safe-area-inset-bottom, 0px) + 84px)', zIndex: 40, display: activeTab === 'map' ? 'block' : 'none' }}>
      
      {/* Mapa real */}
      <div ref={mapRef} style={{ width: '100%', height: '100%' }} />

      {/* Skeleton do mapa enquanto não carregou */}
      <MapSkeleton estado={estadoSkeleton} light={lightTheme} />

      {/* Faixas do topo do mapa, empilhadas para não se cobrirem */}
      <div className="absolute top-3 left-3 right-3 z-[1000] flex flex-col gap-2 pointer-events-none">

      {/* Badge de localização sendo buscada */}
      {mapLoaded && locating && (
        <div
          className="self-center flex items-center gap-2 px-4 py-2 rounded-2xl border border-blue-500/30 bg-blue-500/10"
          style={{ backdropFilter: 'blur(8px)' }}
        >
          <div className="w-3 h-3 border-2 border-blue-400 border-t-transparent rounded-full animate-spin" />
          <span className="text-[9px] font-black uppercase tracking-widest text-blue-400">
            Buscando localização...
          </span>
        </div>
      )}

      {/* Paradas da linha marcadas no mapa */}
      {linhaNoMapa && mapLoaded && (
        <div
          className="self-start max-w-full pointer-events-auto flex items-center gap-3 pl-4 pr-2 py-2 rounded-2xl border border-yellow-400/40 bg-black/70 text-white"
          style={{ backdropFilter: 'blur(8px)' }}
        >
          <img src="/mapa.png" alt="" style={{ width: 20, height: 20, objectFit: 'contain' }} className="shrink-0" />
          <div className="min-w-0">
            <p className="text-[10px] font-black uppercase tracking-widest text-yellow-400 truncate">
              Linha {linhaNoMapa.numero}{linhaNoMapa.destino ? ` · ${linhaNoMapa.destino}` : ''}
            </p>
            <p className="text-[9px] font-bold text-white/70">
              {paradasLinha.length} paradas conhecidas marcadas · toque numa parada para ver os horários
            </p>
          </div>
          <button
            onClick={() => { onFecharLinhaNoMapa(); haptic(30); }}
            className="shrink-0 p-1.5 rounded-xl bg-white/10 border border-white/15 active:scale-95 transition-all"
            aria-label="Fechar paradas da linha"
          >
            <img src="/fechar.png" alt="" style={{ width: 14, height: 14, objectFit: 'contain' }} />
          </button>
        </div>
      )}

      {/* Camadas do mapa */}
      {mapLoaded && (
        <div className="self-end pointer-events-auto flex gap-1.5">
          {([
            { rotulo: 'Pontos', ativo: camadaPontos, alternar: () => setCamadaPontos(v => !v) },
            { rotulo: 'Ônibus ao vivo', ativo: camadaOnibus, alternar: () => setCamadaOnibus(v => !v) },
          ]).map(c => (
            <button
              key={c.rotulo}
              onClick={() => { haptic(30); c.alternar(); }}
              aria-pressed={c.ativo}
              className={`px-3 py-1.5 rounded-full border text-[9px] font-black uppercase tracking-widest active:scale-95 transition-all ${c.ativo ? 'bg-yellow-400 text-black border-yellow-400' : 'bg-black/70 text-white/70 border-white/20'}`}
              style={{ backdropFilter: 'blur(8px)' }}
            >
              {c.rotulo}
            </button>
          ))}
        </div>
      )}

      {/* Location error */}
      {locationError && (
        <div
          className="border border-yellow-500/30 bg-yellow-500/10 text-yellow-400 px-4 py-3 rounded-2xl text-[10px] font-black uppercase tracking-widest flex items-center justify-center gap-2"
          style={{ backdropFilter: 'blur(8px)' }}
        >
          <PinIcon size={12} className="shrink-0" /> Localização negada — mostrando Senador Canedo
        </div>
      )}

      </div>


      {/* Botão de GPS: voltar à localização atual (acima do zoom, sem cobrir as camadas do topo) */}
      {mapLoaded && (
        <BotaoGpsMapa
          getMap={() => leafletMapRef.current}
          lightTheme={lightTheme}
          marcadorRef={userMarkerRef}
          onPosicao={(lat, lng) => {
            userLocationRef.current = { lat, lng };
            filtrarMarkersPorRaioRef.current?.(lat, lng);
          }}
        />
      )}

      {/* Map onboarding */}
      {showMapOnboarding && mapLoaded && (
        <div
          className="absolute inset-0 bg-black/70 z-[1001] flex items-end justify-center p-4"
          onClick={onDismissOnboarding}
        >
          <div
            className={`${theme.card} border w-full max-w-sm rounded-[2rem] p-6 space-y-4`}
            onClick={e => e.stopPropagation()}
            style={{ animation: 'slideUp 0.3s ease-out' }}
          >
            <div className="text-center space-y-3">
              <img src="/mapa.png" alt="" style={{ width: 40, height: 40, objectFit: 'contain' }} />
              <p className={`font-black text-base uppercase tracking-tight leading-tight ${theme.text}`}>Mapa de Pontos</p>
              <p className={`text-sm ${theme.subtext} leading-relaxed`}>
                Toque em qualquer marcador no mapa para ver as linhas que passam naquele ponto.
              </p>
              <div className="bg-yellow-400/10 border border-yellow-400/20 rounded-2xl px-4 py-3">
                <p className="text-[11px] font-bold text-yellow-400 leading-relaxed inline-flex items-start gap-1.5">
                  <BulbIcon size={14} className="shrink-0 mt-0.5" /> Use o ícone de lupa no painel para abrir o ponto diretamente na busca!
                </p>
              </div>
            </div>
            <button
              onClick={() => { onDismissOnboarding(); haptic(40); }}
              className="w-full bg-yellow-400 text-black py-4 rounded-2xl font-black text-xs uppercase tracking-widest active:scale-95 transition-transform"
            >
              Entendi!
            </button>
          </div>
        </div>
      )}

      {/* Stop panel */}
      {selectedStop && (
        <div
          className={`absolute left-0 right-0 z-[1000] ${theme.card} border-t rounded-t-[2rem]`}
          style={{ bottom: 0, animation: 'slideUp 0.3s ease-out', maxHeight: '75%', display: 'flex', flexDirection: 'column' }}
          onTouchStart={e => {
            const startY = e.touches[0].clientY;
            const el = e.currentTarget;
            let lastY = startY;
            const onMove = (ev: TouchEvent) => { const dy = ev.touches[0].clientY - startY; lastY = ev.touches[0].clientY; if (dy > 0) el.style.transform = `translateY(${dy}px)`; };
            const onEnd = () => { const dy = lastY - startY; el.style.transform = ''; if (dy > 80) onCloseStop(); document.removeEventListener('touchmove', onMove); document.removeEventListener('touchend', onEnd); };
            document.addEventListener('touchmove', onMove, { passive: true });
            document.addEventListener('touchend', onEnd);
          }}
        >
          <div className="flex justify-center pt-3 pb-1 shrink-0 cursor-grab">
            <div className={`w-10 h-1 rounded-full ${lightTheme ? 'bg-gray-300' : 'bg-white/20'}`} />
          </div>

          <div className="flex items-start justify-between px-5 pt-2 pb-3 shrink-0">
            <div className="flex-1 min-w-0">
              <p className={`text-[8px] font-black uppercase tracking-widest ${theme.subtext} flex items-center gap-1`}><PinIcon size={10} /> Ponto selecionado</p>
              <div className="flex items-center gap-2 mt-1">
                <p className="font-black text-base text-yellow-400 truncate">{selectedStop.nome}</p>
                <button
                  onClick={() => onGoToSearch(selectedStop.id)}
                  className="shrink-0 p-1.5 rounded-xl bg-yellow-400/15 border border-yellow-400/30 active:scale-95 transition-all flex items-center justify-center text-yellow-400"
                  aria-label="Buscar este ponto"
                ><SearchIcon size={16} /></button>
                <button
                  onClick={() => onShareStop(selectedStop.id, selectedStop.nome)}
                  className="shrink-0 p-1.5 rounded-xl bg-white/5 border border-white/10 active:scale-95 transition-all flex items-center justify-center"
                  aria-label="Compartilhar ponto"
                ><ShareIcon size={16} /></button>
              </div>
              <div className="flex items-center gap-3 mt-0.5">
                <p className={`text-[10px] font-bold ${theme.subtext}`}>Nº {selectedStop.id}</p>
                {walkingMinutes !== null && (
                  <p className="text-[9px] font-black text-emerald-400 flex items-center gap-1"><WalkingIcon size={12} /> ~{walkingMinutes} min a pé</p>
                )}
              </div>
            </div>
            <div className="flex items-center gap-3 shrink-0 ml-2">
              {!stopLinesLoading && (
                <div className="flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  <span className={`text-[9px] font-black tabular-nums ${theme.subtext}`}>{mapRefreshCountdown}s</span>
                </div>
              )}
              <button onClick={onCloseStop} className="p-1 active:scale-95" aria-label="Fechar painel">
                <img src="/fechar.png" alt="" style={{ width: 20, height: 20, objectFit: 'contain' }} />
              </button>
            </div>
          </div>

          <div style={{ overflowY: 'auto', flex: 1, paddingBottom: '12px' }} className="px-5 space-y-2">
            {/* Skeleton das linhas enquanto carrega */}
            {stopLinesLoading && (
              <>
                <div className="flex items-center gap-2 py-1 mb-1">
                  <div className="w-3 h-3 border-2 border-yellow-400 border-t-transparent rounded-full animate-spin shrink-0" />
                  <p className={`text-[9px] font-black uppercase tracking-widest ${theme.subtext}`}>Buscando linhas...</p>
                </div>
                {[0, 1, 2].map(i => (
                  <StopLineSkeleton key={i} light={lightTheme} />
                ))}
              </>
            )}

            {stopLinesError && !stopLinesLoading && (
              <div className="border border-red-500/30 bg-red-500/10 rounded-2xl px-4 py-3 flex items-center gap-3">
                <span className="shrink-0 text-red-400 flex items-center"><SignalIcon size={20} /></span>
                <div>
                  <p className="text-[10px] font-black text-red-400 uppercase tracking-widest">
                    {stopLinesError === 'offline' ? 'Sem conexão' : 'Nenhuma linha encontrada'}
                  </p>
                  <p className={`text-[9px] font-bold mt-0.5 ${theme.subtext}`}>
                    {stopLinesError === 'offline'
                      ? 'Verifique sua internet e tente novamente'
                      : 'Este ponto pode estar inativo no momento'}
                  </p>
                </div>
              </div>
            )}

            {!stopLinesLoading && stopLines.map(line => {
              const miniKey = `map-${line.number}-${selectedStop.id}`;
              const isMapMiniActive = activeMiniMap?.key === miniKey;
              const stopCoordsMap = pontosDataRef.current.find(p => p.id === selectedStop.id);
              const isUrgent = parseTime(line.nextArrival) <= 2;

              return (
                <div key={line.id}>
                  <div className={`${theme.card} border rounded-2xl px-4 py-3 flex items-center gap-3 ${isUrgent ? 'urgent-card' : ''}`}>
                    <span className="text-yellow-400 font-black text-xl w-14 text-center shrink-0">{line.number}</span>
                    <div className="flex-1 min-w-0">
                      <p className={`text-[9px] font-black uppercase tracking-widest ${theme.subtext}`}>Indo para</p>
                      <p className={`font-black text-[11px] uppercase truncate ${theme.destText}`}>{line.destination}</p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <div className="flex gap-1.5">
                        <div className={`${getColor(line.nextArrival ?? '')} rounded-xl px-2 py-1.5 text-center min-w-[44px]`}>
                          <p className="font-black text-sm leading-none">{line.nextArrival === 'SEM PREVISÃO' ? '—' : line.nextArrival}</p>
                          <p className="text-[6px] font-black uppercase opacity-70 mt-0.5">min</p>
                        </div>
                        <div className={`${getColor(line.subsequentArrival ?? '')} rounded-xl px-2 py-1.5 text-center min-w-[44px] opacity-80`}>
                          <p className="font-black text-sm leading-none">{line.subsequentArrival === 'SEM PREVISÃO' ? '—' : line.subsequentArrival}</p>
                          <p className="text-[6px] font-black uppercase opacity-70 mt-0.5">min</p>
                        </div>
                      </div>
                      {stopLiveLinesMap[line.number] && stopCoordsMap && (
                        <button
                          onClick={() => {
                            haptic(40);
                            onToggleMiniMap({
                              key: miniKey,
                              lineNumber: line.number,
                              stopLat: stopCoordsMap.lat,
                              stopLng: stopCoordsMap.lng,
                              stopNome: selectedStop.nome,
                              destination: line.destination,
                            });
                          }}
                          className={`rounded-xl p-2 transition-all active:scale-95 border ${isMapMiniActive ? 'bg-blue-600 border-blue-500' : 'bg-blue-600/15 border-blue-500/30'}`}
                          aria-label="Ver ao vivo"
                        >
                          <img src="/onibus.svg" alt="Ao vivo" style={{ width: 18, height: 18, objectFit: 'contain' }} />
                        </button>
                      )}
                      <button
                        onClick={() => { haptic(40); onVerParadasLinha(line.number, line.destination); }}
                        className="rounded-xl p-2 transition-all active:scale-95 border bg-yellow-400/15 border-yellow-400/30"
                        aria-label={`Ver paradas da linha ${line.number} no mapa`}
                        title="Ver paradas da linha no mapa"
                      >
                        <img src="/mapa.png" alt="Paradas no mapa" style={{ width: 18, height: 18, objectFit: 'contain' }} />
                      </button>
                    </div>
                  </div>

                  {isMapMiniActive && activeMiniMap && stopCoordsMap && (
                    <MiniMap
                      key={activeMiniMap.key}
                      stopLat={stopCoordsMap.lat}
                      stopLng={stopCoordsMap.lng}
                      stopNome={selectedStop.nome}
                      lineNumber={line.number}
                      destination={line.destination}
                      refreshKey={miniMapRefreshKey}
                      onClose={onCloseMiniMap}
                      theme={theme}
                      lightTheme={lightTheme}
                    />
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

export default MapTab;