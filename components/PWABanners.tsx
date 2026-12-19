import React from 'react';
import { UsePWAReturn } from '../hooks/usePWA';
import { haptic } from '../utils';

interface PWABannersProps {
  pwa: UsePWAReturn;
  /** Esconde o convite de instalação (ex.: aba Mapa, para não cobrir o mapa). */
  ocultarInstall?: boolean;
}

const PWABanners: React.FC<PWABannersProps> = ({ pwa, ocultarInstall }) => (
  <>
    {pwa.showUpdateBanner && (
      <div style={{ animation: 'slideUp 0.4s ease-out' }}>
        <div className="bg-emerald-500 rounded-[2rem] p-4 flex items-center gap-3 shadow-[0_8px_30px_rgba(16,185,129,0.4)]">
          <img src="/alert_on.png" alt="" style={{ width: 32, height: 32, objectFit: 'contain', flexShrink: 0 }} />
          <div className="flex-1 min-w-0">
            <p className="font-black text-white text-[11px] uppercase tracking-wider leading-tight">
              Nova versão disponível!
            </p>
            <p className="text-white/70 text-[9px] font-bold uppercase tracking-widest leading-tight mt-0.5">
              Toque para atualizar agora
            </p>
          </div>
          <button
            onClick={() => { pwa.applyUpdate(); haptic(50); }}
            className="bg-white text-emerald-600 font-black text-[10px] uppercase tracking-widest px-3 py-2 rounded-xl active:scale-95 shrink-0"
          >
            Atualizar
          </button>
        </div>
      </div>
    )}

    {pwa.showInstallBanner && !ocultarInstall && (
      <div
        className="fixed left-4 right-4 z-40 mx-auto max-w-md"
        style={{
          bottom: 'calc(env(safe-area-inset-bottom, 0px) + 92px)',
          animation: 'slideUp 0.4s ease-out',
        }}
        role="complementary"
        aria-label={pwa.offer === 'apk' ? 'Baixar o aplicativo oficial' : 'Instalar o aplicativo'}
      >
        <div className="bg-yellow-400 rounded-[1.5rem] p-3 flex items-center gap-3 shadow-[0_8px_30px_rgba(251,191,36,0.45)]">
          <img src="/logo.png" alt="" style={{ width: 40, height: 40, objectFit: 'contain', flexShrink: 0, borderRadius: 12 }} />
          <div className="flex-1 min-w-0">
            <p className="font-black text-black text-[12px] uppercase tracking-wider leading-tight">
              {pwa.offer === 'apk' ? 'Baixe o app oficial' : 'Instale o Cadê Meu Baú'}
            </p>
            <p className="text-black/65 text-[10px] font-bold leading-tight mt-0.5">
              {pwa.offer === 'apk'
                ? 'Alertas de ônibus chegando mesmo com o app fechado e a tela bloqueada'
                : 'Abre rápido da tela inicial e avisa quando seu ônibus estiver chegando'}
            </p>
          </div>
          <button
            onClick={pwa.handleInstall}
            className="bg-black text-yellow-400 font-black text-[10px] uppercase tracking-widest px-3 py-2.5 rounded-xl active:scale-95 shrink-0"
          >
            {pwa.offer === 'apk' ? 'Baixar o app' : 'Instalar grátis'}
          </button>
          <button
            onClick={pwa.dismissInstallBanner}
            className="text-black/60 p-1.5 active:scale-95 shrink-0"
            aria-label="Lembrar depois"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
      </div>
    )}
  </>
);

export default PWABanners;
