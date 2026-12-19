import React, { useRef, useState } from 'react';
import { LeafletLib, LeafletMap, LeafletMarker } from '../types';
import { haptic } from '../utils';
import { avisar } from '../utils/popup';
import { MSG_GPS_NEGADO, zoomAoCentralizar } from '../utils/botaoGps';
import { TargetIcon } from './icons';

interface BotaoGpsMapaProps {
  /** Mapa Leaflet atual (null enquanto não carregou). */
  getMap: () => LeafletMap | null;
  lightTheme: boolean;
  /** Distância da base do mapa, em px (acima do controle de zoom quando houver). */
  bottom?: number;
  /** Marcador da posição já existente, para reaproveitar em vez de duplicar. */
  marcadorRef?: React.RefObject<LeafletMarker | null>;
  /** Avisa a posição obtida (ex.: refiltrar pontos próximos). */
  onPosicao?: (lat: number, lng: number) => void;
}

/**
 * Botão flutuante de GPS: volta à localização atual, centraliza, aproxima
 * e mostra o marcador da posição. Negado/sem GPS: modal próprio curto.
 */
const BotaoGpsMapa: React.FC<BotaoGpsMapaProps> = ({
  getMap, lightTheme, bottom = 88, marcadorRef, onPosicao,
}) => {
  const [buscando, setBuscando] = useState(false);
  const marcadorProprioRef = useRef<LeafletMarker | null>(null);

  const voltar = () => {
    haptic(30);
    const map = getMap();
    if (!map || buscando) return;
    if (!navigator.geolocation) {
      void avisar(MSG_GPS_NEGADO, 'Localização');
      return;
    }
    setBuscando(true);
    navigator.geolocation.getCurrentPosition(
      pos => {
        setBuscando(false);
        const { latitude, longitude } = pos.coords;
        const L = (window as unknown as { L?: LeafletLib }).L;
        const ref = marcadorRef ?? marcadorProprioRef;
        if (L) {
          if (ref.current) {
            ref.current.setLatLng([latitude, longitude]);
          } else {
            const userIcon = L.divIcon({
              html: `<div style="width:20px;height:20px;background:#3b82f6;border-radius:50%;border:3px solid #fff;box-shadow:0 0 0 3px rgba(59,130,246,0.4);"></div>`,
              className: '', iconSize: [20, 20], iconAnchor: [10, 10],
            });
            ref.current = L.marker([latitude, longitude], { icon: userIcon, zIndexOffset: 1100 })
              .addTo(map)
              .bindPopup('Você está aqui');
          }
        }
        map.setView([latitude, longitude], zoomAoCentralizar(map.getZoom?.()), { animate: true });
        onPosicao?.(latitude, longitude);
      },
      () => {
        setBuscando(false);
        void avisar(MSG_GPS_NEGADO, 'Localização');
      },
      { timeout: 8000, enableHighAccuracy: true, maximumAge: 10000 },
    );
  };

  return (
    <button
      onClick={voltar}
      aria-label="Voltar à minha localização"
      title="Voltar à minha localização"
      className={`absolute right-3 z-[1000] w-11 h-11 rounded-full border flex items-center justify-center active:scale-95 transition-all ${
        lightTheme
          ? 'bg-white/90 text-slate-800 border-slate-300/70 shadow-lg'
          : 'bg-black/70 text-white border-white/20 shadow-lg'
      }`}
      style={{ bottom, backdropFilter: 'blur(8px)' }}
    >
      {buscando ? (
        <div className={`w-5 h-5 border-2 ${lightTheme ? 'border-slate-400' : 'border-white/50'} border-t-transparent rounded-full animate-spin`} />
      ) : (
        <TargetIcon size={22} />
      )}
    </button>
  );
};

export default BotaoGpsMapa;
