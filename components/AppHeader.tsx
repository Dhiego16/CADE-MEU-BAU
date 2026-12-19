import React, { useEffect, useState } from 'react';
import { ThemeTokens } from '../types';
import { haptic } from '../utils';
import { fotoContaUrl } from '../utils/avatar';

interface AppHeaderProps {
  theme: ThemeTokens;
  lightTheme: boolean;
  staleData: boolean;
  activeTab: string;
  busLinesCount: number;
  favoriteLinesCount: number;
  isLoading: boolean;
  isFavoritesLoading: boolean;
  countdown: number;
  alertCount: number;
  onOpenAlerts: () => void;
  onToggleTheme: () => void;
  /** Foto do perfil Google (null = deslogado, mostra ícone de pessoa). */
  userPhoto: string | null;
  userInitial: string | null;
  onOpenAccount: () => void;
  /** Toque no logo: volta para a tela inicial (aba Busca limpa). */
  onGoHome?: () => void;
}

const AppHeader: React.FC<AppHeaderProps> = ({
  theme,
  lightTheme,
  staleData,
  activeTab,
  busLinesCount,
  favoriteLinesCount,
  isLoading,
  isFavoritesLoading,
  countdown,
  alertCount,
  onOpenAlerts,
  onToggleTheme,
  userPhoto,
  userInitial,
  onOpenAccount,
  onGoHome,
}) => {
  const [fotoFalhou, setFotoFalhou] = useState(false);
  useEffect(() => { setFotoFalhou(false); }, [userPhoto]);
  const fotoUrl = fotoContaUrl(userPhoto);
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [showOfflineBanner, setShowOfflineBanner] = useState(false);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      setShowOfflineBanner(false);
    };
    const handleOffline = () => {
      setIsOnline(false);
      setShowOfflineBanner(true);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const showCountdown =
    (activeTab === 'search' && busLinesCount > 0 && !isLoading) ||
    (activeTab === 'favs' && favoriteLinesCount > 0 && !isFavoritesLoading);

  const glass = lightTheme ? 'lg-glass lg-light' : 'lg-glass lg-dark';
  const logoColor = lightTheme ? 'text-amber-600' : 'text-yellow-400';
  const textColor = lightTheme ? 'text-gray-800' : 'text-white';

  return (
    <header
      className="pointer-events-none fixed inset-x-0 top-0 z-50 px-3"
      style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 8px)' }}
    >
      <div className="mx-auto flex w-full max-w-md items-center justify-between gap-1.5">
        {/* Botão flutuante: logo (volta para a tela inicial) */}
        <button
          type="button"
          onClick={() => { onGoHome?.(); haptic(30); }}
          className={`${glass} pointer-events-auto min-w-0 rounded-full px-3 py-2 transition-transform active:scale-95`}
          aria-label="Voltar para a tela inicial"
        >
          <span className={`block font-black italic ${logoColor} truncate text-sm tracking-tighter skew-x-[-10deg] whitespace-nowrap`}>
            CADÊ MEU BAÚ?
          </span>
        </button>

        <div className="flex shrink-0 items-center gap-1.5">
          {/* Botão flutuante: contador (aparece/some com animação) */}
          <div
            className={`${glass} pointer-events-auto flex shrink-0 items-center justify-center gap-1.5 overflow-hidden rounded-full transition-all duration-300 ease-out ${
              showCountdown ? 'w-14 px-2 py-2 opacity-100' : 'w-0 border-transparent px-0 py-2 opacity-0'
            }`}
            aria-hidden={!showCountdown}
          >
            <span className={`h-1.5 w-1.5 shrink-0 rounded-full animate-pulse ${isOnline ? 'bg-emerald-500' : 'bg-red-500'}`} />
            <span className={`w-[3ch] text-center text-[13px] font-black tabular-nums leading-none whitespace-nowrap ${lightTheme ? 'text-amber-700' : 'text-yellow-300'}`}>
              {countdown}s
            </span>
          </div>

          {(isLoading || isFavoritesLoading) && !showCountdown && (
            <div className={`${glass} pointer-events-auto flex h-9 w-9 shrink-0 items-center justify-center rounded-full`}>
              <div className="h-5 w-5 rounded-full border-2 border-yellow-400 border-t-transparent animate-spin" />
            </div>
          )}

          {/* Botão flutuante: alertas */}
          <button
            data-tour="alerts-bell"
            onClick={() => { onOpenAlerts(); haptic(30); }}
            className={`${glass} pointer-events-auto relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-transform active:scale-90`}
            aria-label="Meus alertas"
          >
            <img src={alertCount > 0 ? '/alert_on.png' : '/alert_off.png'} alt="" style={{ width: 20, height: 20, objectFit: 'contain' }} />
            {alertCount > 0 && (
              <span className="absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-yellow-400 px-1 text-[10px] font-black text-black">
                {alertCount}
              </span>
            )}
          </button>

          {/* Botão flutuante: tema */}
          <button
            onClick={() => { onToggleTheme(); haptic(30); }}
            className={`${glass} pointer-events-auto flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-lg transition-transform active:scale-90 ${textColor}`}
            aria-label="Alternar tema"
          >
            {lightTheme ? '🌙' : '☀️'}
          </button>

          {/* Botão flutuante: conta (foto do perfil ou ícone de pessoa) */}
          <button
            data-tour="account-button"
            onClick={() => { onOpenAccount(); haptic(30); }}
            className={`${glass} pointer-events-auto flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full transition-transform active:scale-90`}
            aria-label="Minha conta"
          >
            {fotoUrl && !fotoFalhou ? (
              <img src={fotoUrl} alt="" referrerPolicy="no-referrer" onError={() => setFotoFalhou(true)} className="h-full w-full object-cover" />
            ) : userInitial ? (
              <span className="flex h-full w-full items-center justify-center bg-yellow-400 font-black text-black">
                {userInitial}
              </span>
            ) : (
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" className={textColor} aria-hidden>
                <circle cx="12" cy="8" r="4" />
                <path d="M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5" />
              </svg>
            )}
          </button>
        </div>
      </div>

      {/* Aviso de offline: pílula de vidro vermelha logo abaixo */}
      {(!isOnline || showOfflineBanner || staleData) && (
        <div
          className="pointer-events-none mx-auto mt-2 flex max-w-md items-center justify-center rounded-full px-4 py-2"
          style={{
            background: 'linear-gradient(90deg, rgba(127,29,29,0.88), rgba(153,27,27,0.88))',
            backdropFilter: 'blur(14px)',
            WebkitBackdropFilter: 'blur(14px)',
            border: '1px solid rgba(255,255,255,0.18)',
            animation: 'slideUp 0.3s ease-out',
          }}
        >
          <span className="text-[10px] font-black uppercase tracking-widest text-white animate-pulse">
            {!isOnline
              ? '📡 Sem conexão — os dados podem estar desatualizados'
              : '⚠️ Previsões indisponíveis agora — mostrando o último resultado'}
          </span>
        </div>
      )}
    </header>
  );
};

export default AppHeader;
