import React, { useState } from 'react';
import {
  ehAppNativo,
  nomeVersaoInstalada,
  versaoInstaladaApk,
} from '../utils/apkUpdate';

// Ícone de ônibus em SVG (nunca emoji). `body` é a cor da carroceria e
// `glass` a cor das janelas/rodas — o mesmo ícone serve como fallback do
// logo (ônibus amarelo sobre o fundo preto) e na pista escura.
export function BusIcon({
  className = '',
  body = '#fbbf24',
  glass = '#000000',
}: {
  className?: string;
  body?: string;
  glass?: string;
}) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <rect x="4" y="16" width="56" height="28" rx="8" fill={body} />
      <rect x="10" y="21" width="13" height="9" rx="2" fill={glass} />
      <rect x="26" y="21" width="10" height="9" rx="2" fill={glass} />
      <rect x="39" y="21" width="11" height="9" rx="2" fill={glass} />
      <rect x="53" y="30" width="4" height="4" rx="1" fill={glass} />
      <circle cx="17" cy="46" r="5.5" fill={glass} />
      <circle cx="17" cy="46" r="2.2" fill={body} />
      <circle cx="47" cy="46" r="5.5" fill={glass} />
      <circle cx="47" cy="46" r="2.2" fill={body} />
    </svg>
  );
}

const SplashScreen: React.FC<{ lightTheme?: boolean }> = ({ lightTheme = false }) => {
  const [logoFailed, setLogoFailed] = useState(false);
  // Dentro do APK, a versão da casca no rodapé da abertura. Fora dele
  // não há versão de casca: não mostrar número nenhum.
  const versao = nomeVersaoInstalada(
    versaoInstaladaApk(
      typeof navigator !== 'undefined' ? navigator.userAgent : '',
      ehAppNativo(),
    ),
    null,
  );

  return (
    <div className={`fixed inset-0 z-[100] flex w-full flex-col items-center justify-center overflow-hidden ${lightTheme ? 'bg-gray-100' : 'bg-black'} px-8 pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)] text-center`}>
      <p className="mb-7 text-[10px] font-bold uppercase tracking-[0.4em] text-slate-500">
        Goiânia • Senador Canedo
      </p>

      <div className="mb-8 flex flex-col items-center animate-[float_2.6s_ease-in-out_infinite]">
        {logoFailed ? (
          <BusIcon className="mb-8 h-40 w-40" />
        ) : (
          <img
            src="/logo.png"
            alt="Cadê meu Baú"
            className="mb-8 h-40 w-40 object-contain"
            onError={() => setLogoFailed(true)}
          />
        )}
        <div className="skew-x-[-12deg] bg-yellow-400 px-6 py-2 text-2xl font-black italic uppercase tracking-tighter text-black shadow-[8px_8px_0px_rgba(251,191,36,0.3)]">
          Cadê meu Baú?
        </div>
      </div>

      <p className="mb-10 text-[11px] font-bold uppercase tracking-[0.3em] text-slate-400">
        Monitor de ônibus em tempo real
      </p>

      {/* Pista: tracejado amarelo deslizando e um ônibus atravessando. */}
      <div className={`relative h-12 w-64 max-w-[75vw] overflow-hidden rounded-full ${lightTheme ? 'bg-black/[0.06]' : 'bg-white/[0.06]'}`}>
        <div className="absolute left-0 right-0 top-1/2 h-[3px] -translate-y-1/2 animate-[road_0.6s_linear_infinite] bg-[linear-gradient(90deg,#fbbf24_55%,transparent_55%)] bg-[length:28px_3px] bg-repeat-x" />
        <div className="absolute top-1/2 -translate-y-1/2 animate-[drive_2.4s_linear_infinite]">
          <BusIcon className="h-9 w-9" />
        </div>
      </div>

      <p className="mt-6 animate-pulse text-[10px] font-black uppercase tracking-[0.5em] text-slate-500">
        Buscando seu baú...
      </p>

      {versao && (
        <p className="absolute bottom-[calc(env(safe-area-inset-bottom)+1.25rem)] left-0 right-0 text-center text-[10px] font-bold tracking-[0.2em] text-slate-600">
          {versao}
        </p>
      )}

      <style>{`
        @keyframes float { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-6px); } }
        @keyframes road { from { background-position-x: 0; } to { background-position-x: -28px; } }
        @keyframes drive { from { left: -44px; } to { left: 100%; } }
      `}</style>
    </div>
  );
};

export default SplashScreen;
