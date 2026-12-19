import React from 'react';
import { ActiveTab, ThemeTokens } from '../types';
import { haptic } from '../utils';

interface BottomNavProps {
  activeTab: ActiveTab;
  favCount: number;
  theme: ThemeTokens;
  lightTheme?: boolean;
  onTabChange: (tab: ActiveTab) => void;
}

const NAV_ITEMS = [
  { tab: 'search' as ActiveTab, icon: '/buscar.png', label: 'Busca' },
  { tab: 'favs' as ActiveTab, icon: '/salvos.png', label: 'Favoritos' },
  { tab: 'route' as ActiveTab, icon: '/rota.svg', label: 'Rota' },
  { tab: 'map' as ActiveTab, icon: '/mapa.png', label: 'Mapa' },
  { tab: 'sitpass' as ActiveTab, icon: '/sitpass.png', label: 'SitPass' },
];

// Tab bar flutuante em "Liquid Glass" (compacta, inspirada no reel
// "Liquid glass navigation, 4 ways"): cápsula de vidro translúcido com
// blur + saturação, brilho especular na borda, glow ambiente atrás e uma
// lente de vidro que desliza até a aba ativa com leve elasticidade e
// assentamento líquido. A base do vidro (.lg-glass/.lg-dark/.lg-light)
// fica no App.tsx; aqui ficam só os refinamentos da barra, para a
// mudança caber num arquivo só. Altura (h-14 + p-1.5) e folga inferior
// (12px + safe-area) não mudam: o respiro do conteúdo continua válido
// (ver tests/bottomNavClearance.test.mjs).
const NAV_STYLES = `
  .lg-nav-bar {
    isolation: isolate;
    -webkit-backdrop-filter: blur(24px) saturate(195%) brightness(1.06);
    backdrop-filter: blur(24px) saturate(195%) brightness(1.06);
  }
  /* Borda de vidro: luz no topo, filete embaixo e nas laterais */
  .lg-nav-bar::after {
    content: ''; position: absolute; inset: 0; border-radius: inherit; pointer-events: none;
    background: linear-gradient(180deg, rgba(255,255,255,0.30), rgba(255,255,255,0) 38%,
                rgba(255,255,255,0) 72%, rgba(255,255,255,0.16));
    box-shadow: inset 0 1px 0 rgba(255,255,255,0.55), inset 0 -1px 0 rgba(255,255,255,0.20),
                inset 1px 0 0 rgba(255,255,255,0.14), inset -1px 0 0 rgba(255,255,255,0.14);
  }
  /* Glow ambiente atrás da cápsula: é o que faz o vidro "acender"
     sobre o fundo sólido, já que o conteúdo não passa por baixo dela */
  .lg-nav-glow {
    background: radial-gradient(60% 110% at 50% 50%, rgba(250,204,21,0.30),
                rgba(59,130,246,0.16) 55%, rgba(59,130,246,0) 78%);
    filter: blur(14px);
  }
  .lg-nav-glow-light { opacity: 0.55; }
  .lg-nav-lens { will-change: transform; }
  .lg-nav-lens-dark {
    background: linear-gradient(160deg, rgba(255,255,255,0.40), rgba(250,204,21,0.24) 72%);
    box-shadow: inset 0 1px 0 rgba(255,255,255,0.75), inset 0 -8px 14px rgba(255,255,255,0.06),
                0 6px 18px rgba(0,0,0,0.38), 0 0 0 1px rgba(255,255,255,0.08);
  }
  .lg-nav-lens-light {
    background: linear-gradient(160deg, rgba(255,255,255,1), rgba(253,224,71,0.48) 78%);
    box-shadow: inset 0 1px 0 #fff, inset 0 -6px 12px rgba(217,119,6,0.10),
                0 6px 16px rgba(0,0,0,0.14), 0 0 0 1px rgba(255,255,255,0.6);
  }
  /* Assentamento líquido da lente ao chegar na aba (esticada -> firme) */
  @keyframes lgLensSettle {
    0% { transform: scaleX(1.07); }
    55% { transform: scaleX(0.985); }
    100% { transform: scaleX(1); }
  }
  .lg-nav-lens-inner { animation: lgLensSettle 520ms cubic-bezier(0.34, 1.4, 0.64, 1); }
  .lg-nav-lens-inner::before {
    content: ''; position: absolute; inset: 0; border-radius: inherit; pointer-events: none;
    background: radial-gradient(90% 120% at 50% 0%, rgba(255,255,255,0.55), rgba(255,255,255,0) 55%);
  }
  .lg-nav-btn { -webkit-tap-highlight-color: transparent; touch-action: manipulation; }
  .lg-nav-btn:focus-visible { outline: 2px solid #facc15; outline-offset: -3px; }
  .lg-nav-btn-light:focus-visible { outline-color: #d97706; }
  @media (prefers-reduced-motion: reduce) {
    .lg-nav-lens, .lg-nav-btn, .lg-nav-icon, .lg-nav-label {
      transition: none !important; animation: none !important;
    }
    .lg-nav-lens-inner { animation: none !important; }
    .lg-nav-btn:active { transform: none !important; }
  }
  /* Sem transparência / com mais contraste: vidro opaco, sem glow
     (a base opaca vem de .lg-dark/.lg-light no App.tsx) */
  @media (prefers-reduced-transparency: reduce) {
    .lg-nav-bar { -webkit-backdrop-filter: none; backdrop-filter: none; }
    .lg-nav-bar::after { display: none; }
    .lg-nav-glow { display: none; }
  }
  @media (prefers-contrast: more) {
    .lg-nav-glow { display: none; }
    .lg-nav-btn:focus-visible { outline-width: 3px; }
  }
`;

const BottomNav: React.FC<BottomNavProps> = ({ activeTab, favCount, lightTheme = false, onTabChange }) => {
  const activeIndex = Math.max(0, NAV_ITEMS.findIndex(i => i.tab === activeTab));
  const glass = lightTheme ? 'lg-glass lg-light' : 'lg-glass lg-dark';

  return (
    <nav
      className="fixed left-1/2 z-50 -translate-x-1/2"
      style={{ bottom: 'calc(env(safe-area-inset-bottom, 0px) + 12px)', width: 'min(94vw, 360px)' }}
      aria-label="Navegação principal"
    >
      <style>{NAV_STYLES}</style>
      {/* Glow ambiente atrás da cápsula */}
      <div
        aria-hidden
        className={`lg-nav-glow ${lightTheme ? 'lg-nav-glow-light' : ''} pointer-events-none absolute -inset-x-2 -bottom-2 -top-3 rounded-full`}
      />
      <div className={`${glass} lg-nav-bar relative flex rounded-full p-1.5`}>
        {/* Lente de vidro que desliza entre as abas. Raio de 20px (não
            círculo completo): na altura do rótulo, a curva do círculo
            comia as pontas e o FAVORITOS vazava da lente. */}
        <div
          aria-hidden
          className={`lg-lens lg-nav-lens ${lightTheme ? 'lg-lens-light lg-nav-lens-light' : 'lg-lens-dark lg-nav-lens-dark'} absolute bottom-1.5 left-1.5 top-1.5 rounded-[20px]`}
          style={{
            width: 'calc((100% - 12px) / 5)',
            transform: `translateX(${activeIndex * 100}%)`,
            transition: 'transform 520ms cubic-bezier(0.34, 1.4, 0.64, 1)',
          }}
        >
          {/* key troca a cada aba: reinicia o assentamento líquido */}
          <span key={activeIndex} className="lg-nav-lens-inner absolute inset-0 rounded-[20px]" />
        </div>
        {NAV_ITEMS.map(({ tab, icon, label }) => {
          const active = activeTab === tab;
          const labelColor = active
            ? (lightTheme ? 'text-amber-700' : 'text-yellow-300')
            : (lightTheme ? 'text-gray-600' : 'text-white/60');
          // Rótulo longo (Favoritos/SitPass): mesma altura de fonte,
          // condensado na horizontal para caber dentro da lente ativa
          // sem vazar as pontas, inclusive em tela estreita.
          const longLabel = label.length >= 7;
          const labelSize = longLabel
            ? 'tracking-[0.02em]'
            : 'tracking-[0.05em] min-[380px]:tracking-[0.1em]';
          // Ícone do SitPass é azul bem clarinho: no tema claro ele
          // lavava sobre o vidro branco/lente amarela. Reforça só ele,
          // só no claro; no escuro o azul claro já contrasta.
          const sitpassLight = tab === 'sitpass' && lightTheme;
          const iconFilter = sitpassLight
            ? `saturate(1.6) contrast(1.25) brightness(0.8)${active ? ' drop-shadow(0 2px 6px rgba(250,204,21,0.45))' : ''}`
            : (active ? 'drop-shadow(0 2px 6px rgba(250,204,21,0.45))' : 'saturate(0.85)');
          return (
            <button
              key={tab}
              data-tour={`tab-${tab}`}
              onClick={() => { onTabChange(tab); haptic(30); }}
              aria-label={label}
              aria-current={active ? 'page' : undefined}
              className={`lg-nav-btn ${lightTheme ? 'lg-nav-btn-light' : ''} relative z-10 flex h-14 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-full px-0.5 transition-transform duration-200 active:scale-95`}
            >
              <span
                className="lg-nav-icon relative block transition-all duration-300"
                style={{
                  width: 24,
                  height: 24,
                  transform: active ? 'translateY(-1px) scale(1.12)' : 'scale(1)',
                  opacity: active || sitpassLight ? 1 : 0.72,
                  filter: iconFilter,
                }}
              >
                <img src={icon} alt="" style={{ width: 24, height: 24, objectFit: 'contain' }} />
                {tab === 'favs' && favCount > 0 && (
                  <span className="absolute -right-2 -top-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-yellow-400 px-[3px] text-[8px] font-black leading-none text-black shadow">
                    {favCount > 9 ? '9+' : favCount}
                  </span>
                )}
              </span>
              <span
                className={`lg-nav-label whitespace-nowrap text-[8px] font-black uppercase transition-colors duration-300 min-[380px]:text-[9px] ${labelSize} ${labelColor}`}
                style={longLabel ? { transform: 'scaleX(0.86)' } : undefined}
              >
                {label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};

export default BottomNav;
