import React, { useEffect, useRef, useState } from 'react';
import { ThemeTokens } from '../../types';
import { GpsIcon, PinIcon } from '../icons';
import { avisar } from '../../utils/popup';
import { montarUrlRotaGoogleMaps, montarUrlEsquemaGoogleMaps, ehIosStandalone } from '../../utils/rotaGoogleMaps';

interface RouteTabProps {
  theme: ThemeTokens;
  lightTheme: boolean;
}

interface Lado {
  /** true = usar a localização atual (GPS) neste lado. */
  gps: boolean;
  texto: string;
}

// Aba Rota: origem e destino, e a rota de ônibus abre pronta no
// Google Maps (transporte público), como no app da RMTC.
const RouteTab: React.FC<RouteTabProps> = ({ theme }) => {
  const [origem, setOrigem] = useState<Lado>({ gps: true, texto: '' });
  const [destino, setDestino] = useState<Lado>({ gps: false, texto: '' });
  const [buscando, setBuscando] = useState(false);
  // Coordenadas já buscadas: com elas na mão, o toque abre o Maps de
  // forma síncrona. No iPhone (PWA), window.open depois de um await
  // perde o gesto do usuário e o Safari bloqueia sem mostrar nada.
  const coordsRef = useRef<{ valor: string; em: number } | null>(null);

  const inverter = () => {
    setOrigem(destino);
    setDestino(origem);
  };

  const pegarGps = (): Promise<string> =>
    new Promise((resolve, reject) => {
      if (!navigator.geolocation) {
        reject(new Error('sem gps'));
        return;
      }
      navigator.geolocation.getCurrentPosition(
        pos => resolve(`${pos.coords.latitude},${pos.coords.longitude}`),
        reject,
        { enableHighAccuracy: true, timeout: 10000 },
      );
    });

  // Busca o GPS assim que a aba abre (origem já vem "Minha
  // localização"), pra o toque no botão não precisar esperar.
  useEffect(() => {
    if (!origem.gps && !destino.gps) return;
    let vivo = true;
    pegarGps()
      .then(coords => {
        if (vivo) coordsRef.current = { valor: coords, em: Date.now() };
      })
      .catch(() => {
        // Sem permissão agora: o aviso aparece ao tocar no botão.
      });
    return () => {
      vivo = false;
    };
    // Só na abertura da aba; inverter/trocar lado não refaz a busca.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const abrirMaps = (origemFinal: string, destinoFinal: string) => {
    const url = montarUrlRotaGoogleMaps(origemFinal, destinoFinal);
    const standalone =
      (navigator as Navigator & { standalone?: boolean }).standalone === true ||
      window.matchMedia('(display-mode: standalone)').matches;
    if (ehIosStandalone(navigator.userAgent, standalone)) {
      // App do Google Maps direto: o PWA fica limpo atrás e a volta
      // não prende na folha interna do Safari. Se o app não estiver
      // instalado, nada abre e caímos no link web.
      let saiu = false;
      const marcar = () => { saiu = true; };
      document.addEventListener('visibilitychange', marcar, { once: true });
      window.addEventListener('pagehide', marcar, { once: true });
      window.location.href = montarUrlEsquemaGoogleMaps(origemFinal, destinoFinal);
      window.setTimeout(() => {
        document.removeEventListener('visibilitychange', marcar);
        window.removeEventListener('pagehide', marcar);
        if (!saiu && !document.hidden) {
          const janela = window.open(url, '_blank', 'noopener');
          if (!janela) window.location.href = url;
        }
      }, 1600);
      return;
    }
    // Síncrono, dentro do gesto do toque: é o que o iOS exige.
    const janela = window.open(url, '_blank', 'noopener');
    if (!janela) window.location.href = url;
  };

  const verRotas = () => {
    if (!origem.gps && !origem.texto.trim()) {
      void avisar('Digite a origem.');
      return;
    }
    if (!destino.gps && !destino.texto.trim()) {
      void avisar('Digite o destino.');
      return;
    }
    const precisaGps = origem.gps || destino.gps;
    const cache = coordsRef.current;
    if (!precisaGps || (cache && Date.now() - cache.em < 120000)) {
      abrirMaps(
        origem.gps ? cache!.valor : origem.texto,
        destino.gps ? cache!.valor : destino.texto,
      );
      return;
    }
    // Sem coordenadas ainda: abre a janela já, no toque, e aponta
    // ela pro Maps quando o GPS responder.
    const standaloneIos = ehIosStandalone(
      navigator.userAgent,
      (navigator as Navigator & { standalone?: boolean }).standalone === true ||
        window.matchMedia('(display-mode: standalone)').matches,
    );
    const janela = standaloneIos ? null : window.open('about:blank', '_blank');
    setBuscando(true);
    pegarGps()
      .then(coords => {
        coordsRef.current = { valor: coords, em: Date.now() };
        const url = montarUrlRotaGoogleMaps(
          origem.gps ? coords : origem.texto,
          destino.gps ? coords : destino.texto,
        );
        if (standaloneIos) abrirMaps(origem.gps ? coords : origem.texto, destino.gps ? coords : destino.texto);
        else if (janela && !janela.closed) janela.location.href = url;
        else window.location.href = url;
      })
      .catch(() => {
        if (janela && !janela.closed) janela.close();
        void avisar('Localização negada. Permita a localização ou digite o endereço.');
      })
      .finally(() => setBuscando(false));
  };

  const campo = (
    rotulo: string,
    lado: Lado,
    setLado: React.Dispatch<React.SetStateAction<Lado>>,
    placeholder: string,
  ) => (
    <div className="text-left">
      <label className={`text-xs font-black uppercase tracking-widest ${theme.subtext}`}>{rotulo}</label>
      <div className="relative mt-1">
        <input
          type="text"
          value={lado.gps ? 'Minha localização' : lado.texto}
          placeholder={placeholder}
          onChange={e => setLado({ gps: false, texto: e.target.value })}
          className={`w-full ${theme.input} border rounded-2xl pl-11 pr-12 py-4 font-bold outline-none focus:border-yellow-400 transition-all`}
        />
        <span className="absolute left-4 top-1/2 -translate-y-1/2 text-yellow-400">
          <PinIcon size={18} />
        </span>
        <button
          type="button"
          aria-label="Usar minha localização"
          onClick={() => setLado({ gps: true, texto: '' })}
          className={`absolute right-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full flex items-center justify-center ${lado.gps ? 'text-yellow-400' : theme.subtext}`}
        >
          <GpsIcon size={20} />
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex flex-col items-center text-center pt-6">
      <div className={`${theme.card} border rounded-3xl px-6 py-8 flex flex-col gap-4 w-full max-w-sm`}>
        <div className="flex flex-col items-center gap-2">
          <img src="/rota.svg" alt="" style={{ width: 48, height: 48, objectFit: 'contain' }} />
          <h2 className={`font-black text-lg ${theme.text}`}>Rota</h2>
        </div>

        {campo('Origem', origem, setOrigem, 'De onde você sai?')}

        <button
          type="button"
          aria-label="Inverter origem e destino"
          onClick={inverter}
          className="self-center w-10 h-10 rounded-full bg-yellow-400 text-black flex items-center justify-center btn-active"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M7 4v13" />
            <path d="m3.5 13.5 3.5 3.5 3.5-3.5" />
            <path d="M17 20V7" />
            <path d="m13.5 10.5 3.5-3.5 3.5 3.5" />
          </svg>
        </button>

        {campo('Destino', destino, setDestino, 'Para onde você vai?')}

        <button
          type="button"
          onClick={verRotas}
          disabled={buscando}
          className="w-full bg-yellow-400 text-black py-4 rounded-2xl font-black btn-active uppercase text-sm tracking-[0.15em] shadow-[0_10px_30px_rgba(251,191,36,0.3)] disabled:opacity-50 transition-all"
        >
          {buscando ? 'Buscando localização...' : 'Ver rotas de ônibus no Google Maps'}
        </button>
      </div>
    </div>
  );
};

export default RouteTab;
