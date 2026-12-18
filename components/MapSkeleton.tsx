import React, { useEffect, useRef, useState } from 'react';
import {
  criarControleSkeletonMapa,
  MAP_SKELETON_FADE_MS,
  type ControleSkeletonMapa,
  type EstadoSkeletonMapa,
} from '../utils/mapSkeleton';

// Skeleton de carregamento dos mapas (aba Mapa, mini-mapa, planejador e
// Modo Viagem): grade de quadras/ruas pulsante no estilo do app, some com
// fade quando os tiles desenham. A lógica de mostrar/esconder/timeout fica
// em utils/mapSkeleton.ts; aqui só o visual e a ligação com o Leaflet.

/** Camada de tiles do Leaflet, só o que o skeleton precisa ouvir. */
export interface CamadaTiles {
  on: (evento: string, handler: () => void) => unknown;
  off?: (evento: string, handler: () => void) => unknown;
}

/**
 * Estado do skeleton de um mapa + ligação com a camada de tiles.
 * Chame `ligarTiles(camada)` logo depois de criar o tileLayer; o skeleton
 * some no primeiro tile/`load`, em erro repetido ou no timeout — e não
 * volta em pan/zoom.
 */
export function useMapSkeleton(ativo = true): {
  estadoSkeleton: EstadoSkeletonMapa;
  ligarTiles: (camada: CamadaTiles) => void;
} {
  const [estadoSkeleton, setEstadoSkeleton] = useState<EstadoSkeletonMapa>('visivel');
  const controleRef = useRef<ControleSkeletonMapa | null>(null);
  const camadaRef = useRef<{ camada: CamadaTiles; handlers: Record<string, () => void> } | null>(null);

  // O timeout de segurança só começa quando o mapa entra em cena (a aba
  // Mapa fica montada escondida; sem isso o skeleton expiraria antes de
  // a pessoa abrir a aba pela primeira vez).
  useEffect(() => {
    if (ativo && !controleRef.current) {
      controleRef.current = criarControleSkeletonMapa({ aoMudar: setEstadoSkeleton });
    }
  }, [ativo]);

  useEffect(() => () => {
    controleRef.current?.dispose();
    const ligada = camadaRef.current;
    if (ligada?.camada.off) {
      for (const [evento, handler] of Object.entries(ligada.handlers)) {
        ligada.camada.off(evento, handler);
      }
    }
    camadaRef.current = null;
  }, []);

  const ligarTiles = (camada: CamadaTiles) => {
    const controle = controleRef.current;
    if (!controle || camadaRef.current) return;
    const handlers: Record<string, () => void> = {
      tileload: () => controle.tileCarregado(),
      load: () => controle.tilesCarregados(),
      tileerror: () => controle.erroTile(),
    };
    for (const [evento, handler] of Object.entries(handlers)) camada.on(evento, handler);
    camadaRef.current = { camada, handlers };
  };

  return { estadoSkeleton, ligarTiles };
}

// Quadras simuladas: posições/tamanhos fixos para lembrar um mapa urbano
// sem parecer uma grade perfeita demais.
const QUADRAS: Array<{ top: string; left: string; width: string; height: string }> = [
  { top: '4%', left: '3%', width: '26%', height: '18%' },
  { top: '4%', left: '34%', width: '20%', height: '26%' },
  { top: '4%', left: '59%', width: '38%', height: '15%' },
  { top: '26%', left: '3%', width: '16%', height: '24%' },
  { top: '35%', left: '24%', width: '30%', height: '17%' },
  { top: '24%', left: '59%', width: '17%', height: '28%' },
  { top: '24%', left: '81%', width: '16%', height: '22%' },
  { top: '55%', left: '3%', width: '24%', height: '20%' },
  { top: '57%', left: '32%', width: '18%', height: '30%' },
  { top: '57%', left: '55%', width: '27%', height: '16%' },
  { top: '51%', left: '87%', width: '10%', height: '34%' },
  { top: '80%', left: '3%', width: '32%', height: '16%' },
  { top: '78%', left: '55%', width: '27%', height: '18%' },
];

const PINOS: Array<{ top: string; left: string }> = [
  { top: '30%', left: '42%' },
  { top: '52%', left: '63%' },
  { top: '66%', left: '22%' },
];

interface MapSkeletonProps {
  estado: EstadoSkeletonMapa;
  light: boolean;
  /** Versão enxuta para mapas pequenos (mini-mapa/planejador): sem texto. */
  compacto?: boolean;
}

const MapSkeleton: React.FC<MapSkeletonProps> = ({ estado, light, compacto = false }) => {
  if (estado === 'oculto') return null;

  const fundo = light ? 'bg-gray-100' : 'bg-slate-900';
  const quadra = light ? 'bg-gray-200' : 'bg-slate-800';
  const rua = light ? 'bg-gray-300/70' : 'bg-slate-700/70';

  return (
    <div
      aria-hidden="true"
      className={`absolute inset-0 z-[600] overflow-hidden pointer-events-none ${fundo}`}
      style={{
        opacity: estado === 'sumindo' ? 0 : 1,
        transition: `opacity ${MAP_SKELETON_FADE_MS}ms ease`,
      }}
    >
      <div className="absolute inset-0 animate-pulse">
        {/* Quadras */}
        {QUADRAS.map((q, i) => (
          <div
            key={i}
            className={`absolute rounded-lg ${quadra}`}
            style={{ ...q, animationDelay: `${(i % 5) * 120}ms` }}
          />
        ))}
        {/* Avenidas (faixas diagonais) */}
        <div className={`absolute ${rua}`} style={{ top: '-20%', left: '46%', width: 14, height: '150%', transform: 'rotate(18deg)' }} />
        <div className={`absolute ${rua}`} style={{ top: '44%', left: '-20%', width: '150%', height: 12, transform: 'rotate(-7deg)' }} />
        {/* Pinos simulados */}
        {PINOS.map((p, i) => (
          <div
            key={i}
            className="absolute w-5 h-5 rounded-full bg-yellow-400/50 border-2 border-yellow-400/70"
            style={{ top: p.top, left: p.left, transform: 'translate(-50%, -50%)' }}
          />
        ))}
      </div>

      {/* Centro: ícone do mapa + aviso discreto */}
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-2">
        <img
          src="/mapa.png"
          alt=""
          className={`${compacto ? 'w-7 h-7' : 'w-10 h-10'} object-contain animate-pulse`}
        />
        {!compacto && (
          <p className={`text-[10px] font-black uppercase tracking-widest ${light ? 'text-gray-500' : 'text-slate-400'}`}>
            Carregando mapa...
          </p>
        )}
      </div>
    </div>
  );
};

export default MapSkeleton;
