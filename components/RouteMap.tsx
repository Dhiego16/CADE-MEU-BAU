import React, { useEffect, useRef, useState } from 'react';
import { ThemeTokens, LeafletLib, LeafletMap, LeafletMarker } from '../types';
import { loadLeaflet } from '../utils/leaflet';
import { MAP_TILE_URL, MAP_TILE_OPTIONS } from '../utils/mapTiles';
import { escapeHtml } from '../utils/escapeHtml';
import { trajetoMapa, type OpcaoRota, type PontoTrajeto } from '../utils/planejador';
import MapSkeleton, { useMapSkeleton } from './MapSkeleton';
import BotaoGpsMapa from './BotaoGpsMapa';
import { estiloContornoRota, estiloRotaAPe, estiloRotaOnibus } from '../utils/rotaVisual';

export interface RouteMapProps {
  opcao: OpcaoRota;
  /** Posição do usuário (só quando a origem veio de "usar minha localização"). */
  userLoc: { lat: number; lng: number } | null;
  theme: ThemeTokens;
  lightTheme: boolean;
  /** Altura do mapa (padrão 240). Aceita número (px) ou string CSS (ex.: '100%'). */
  height?: number | string;
  /** Quando false, esconde o cabeçalho e a legenda internos (para uso em tela cheia). */
  showChrome?: boolean;
}

const COR_PAPEL: Record<PontoTrajeto['papel'], string> = {
  voce: '#3b82f6',
  embarque: '#22c55e',
  baldeacao: '#fbbf24',
  desembarque: '#ef4444',
};

const ROTULO_PAPEL: Record<PontoTrajeto['papel'], string> = {
  voce: 'Você está aqui',
  embarque: 'Embarque',
  baldeacao: 'Baldeação',
  desembarque: 'Desembarque',
};

function nomeLimpo(p: PontoTrajeto): string {
  return p.nome.replace(/\s*\(\d+\)$/, '');
}

const RouteMap: React.FC<RouteMapProps> = ({ opcao, userLoc, theme, lightTheme, height = 240, showChrome = true }) => {
  const mapDivRef = useRef<HTMLDivElement>(null);
  const leafletMapRef = useRef<LeafletMap | null>(null);
  const camadasRef = useRef<Array<LeafletMarker | { remove: () => void }>>([]);
  const isMountedRef = useRef(true);

  const [mapReady, setMapReady] = useState(false);
  const { estadoSkeleton, ligarTiles } = useMapSkeleton();

  const limparCamadas = () => {
    camadasRef.current.forEach((c) => c.remove());
    camadasRef.current = [];
  };

  // Desenha (ou redesenha) o trajeto da opção selecionada.
  const desenhar = (map: LeafletMap, L: LeafletLib) => {
    limparCamadas();
    const { pontos, pernas } = trajetoMapa(opcao, userLoc);

    // Trechos com contorno claro por baixo: ônibus em amarelo cheio, a pé
    // em azul tracejado (mesmo visual da rota do Modo Viagem).
    for (const perna of pernas) {
      const tracejada = perna.tipo === 'ape';
      const contorno = L.polyline([perna.de, perna.para], estiloContornoRota(tracejada));
      contorno.addTo(map);
      camadasRef.current.push(contorno);
      const linha = L.polyline([perna.de, perna.para], tracejada
        ? estiloRotaAPe(true)
        : estiloRotaOnibus());
      linha.addTo(map);
      camadasRef.current.push(linha);
    }

    // Marcadores numerados na ordem do trajeto (só os pontos de ônibus).
    let numero = 0;
    for (const ponto of pontos) {
      if (ponto.papel === 'voce') {
        const userIcon = L.divIcon({
          html: `<div style="width:20px;height:20px;background:#3b82f6;border-radius:50%;border:3px solid #fff;box-shadow:0 0 0 3px rgba(59,130,246,0.4);"></div>`,
          className: '', iconSize: [20, 20], iconAnchor: [10, 10],
        });
        const marcador = L.marker([ponto.lat, ponto.lng], { icon: userIcon, zIndexOffset: 900 })
          .addTo(map)
          .bindPopup('<b>Você está aqui</b>');
        camadasRef.current.push(marcador);
        continue;
      }
      numero += 1;
      const cor = COR_PAPEL[ponto.papel];
      const icone = L.divIcon({
        html: `<div style="width:28px;height:28px;background:${escapeHtml(cor)};border-radius:50%;border:2px solid #fff;display:flex;align-items:center;justify-content:center;color:#000;font-weight:900;font-size:13px;box-shadow:0 2px 8px rgba(0,0,0,0.4);">${escapeHtml(numero)}</div>`,
        className: '', iconSize: [28, 28], iconAnchor: [14, 14], popupAnchor: [0, -14],
      });
      const rotulo = ROTULO_PAPEL[ponto.papel];
      const marcador = L.marker([ponto.lat, ponto.lng], { icon: icone, zIndexOffset: 800 })
        .addTo(map)
        .bindPopup(`<b>${escapeHtml(rotulo)}</b><br>${escapeHtml(nomeLimpo(ponto))}${ponto.id ? `<br>Ponto nº ${escapeHtml(ponto.id)}` : ''}`);
      camadasRef.current.push(marcador);
    }

    // Enquadra todos os pontos do trajeto.
    const lats = pontos.map((p) => p.lat);
    const lngs = pontos.map((p) => p.lng);
    if (pontos.length === 1) {
      map.setView([pontos[0].lat, pontos[0].lng], 15, { animate: true });
    } else {
      map.fitBounds(
        [
          [Math.min(...lats), Math.min(...lngs)],
          [Math.max(...lats), Math.max(...lngs)],
        ],
        { padding: [40, 40], animate: true, maxZoom: 16 },
      );
    }
  };

  // Inicializa o mapa uma única vez ao montar.
  useEffect(() => {
    isMountedRef.current = true;

    loadLeaflet().then(() => {
      if (!isMountedRef.current || !mapDivRef.current || leafletMapRef.current) return;
      const L = (window as unknown as { L: LeafletLib }).L;

      const map = L.map(mapDivRef.current, {
        center: [opcao.embarque.lat, opcao.embarque.lng],
        zoom: 14,
        zoomControl: false,
        attributionControl: false,
      } as object);

      const camadaTiles = L.tileLayer(MAP_TILE_URL, MAP_TILE_OPTIONS);
      ligarTiles(camadaTiles);
      camadaTiles.addTo(map);

      leafletMapRef.current = map;
      if (isMountedRef.current) setMapReady(true);
    }).catch(() => {});

    return () => {
      isMountedRef.current = false;
      limparCamadas();
      if (leafletMapRef.current) { leafletMapRef.current.remove(); leafletMapRef.current = null; }
    };
  }, []); // eslint-disable-line

  // Redesenha quando a opção selecionada (ou a localização) muda.
  useEffect(() => {
    if (!mapReady || !leafletMapRef.current) return;
    const L = (window as unknown as { L?: LeafletLib }).L;
    if (!L) return;
    // Recalcula o tamanho do contêiner (importante quando o mapa acaba
    // de aparecer numa tela cheia, após a animação de layout).
    leafletMapRef.current.invalidateSize();
    desenhar(leafletMapRef.current, L);
  }, [mapReady, opcao, userLoc]); // eslint-disable-line

  const areaMapa = (
    <div style={{ position: 'relative', height, width: '100%' }}>
      <div ref={mapDivRef} style={{ height: '100%', width: '100%' }} />
      <MapSkeleton estado={estadoSkeleton} light={lightTheme} compacto />
      {mapReady && (
        <BotaoGpsMapa getMap={() => leafletMapRef.current} lightTheme={lightTheme} bottom={12} />
      )}
    </div>
  );

  // Modo tela cheia: só o mapa, sem moldura interna (o cabeçalho com
  // Voltar e a legenda ficam na tela que envolve o componente).
  if (!showChrome) {
    return <div className="h-full w-full overflow-hidden">{areaMapa}</div>;
  }

  return (
    <div
      className="rounded-[1.5rem] overflow-hidden border"
      style={{
        borderColor: lightTheme ? 'rgba(37,99,235,0.25)' : 'rgba(96,165,250,0.2)',
        background: lightTheme ? 'rgba(239,246,255,1)' : 'rgba(15,23,42,0.9)',
      }}
    >
      <div
        className="flex items-center gap-2 px-4 py-2.5"
        style={{ background: lightTheme ? 'rgba(37,99,235,0.1)' : 'rgba(29,78,216,0.35)' }}
      >
        <span className="flex items-center gap-1.5 font-black text-[10px] uppercase tracking-widest text-blue-400">
          <img src="/mapa.png" alt="" className="h-[13px] w-[13px] shrink-0 object-contain" />
          Trajeto no mapa
        </span>
        <span className={`text-[9px] font-bold ${theme.subtext} ml-auto`}>
          toque nos números para ver o ponto
        </span>
      </div>

      {areaMapa}

      <p className={`px-4 py-2.5 text-[10px] font-bold ${theme.subtext} leading-relaxed`}>
        O trecho azul tracejado é a pé.
      </p>
    </div>
  );
};

export default RouteMap;
