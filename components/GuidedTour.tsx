import React, { useEffect, useRef, useState } from 'react';
import type { ActiveTab, ThemeTokens } from '../types';

// A mesma chave do tutorial antigo: quem já viu o tutorial não vê o tour
// de novo na primeira abertura.
export const TOUR_DONE_KEY = 'cade_meu_bau_onboarding_done';

export interface TourStep {
  id: string;
  /** Seletor CSS do elemento a destacar. */
  target: string;
  /** Aba a ativar ao chegar neste passo (null = mantém a aba atual). */
  tab: ActiveTab | null;
  icon: string;
  title: string;
  desc: string;
}

export const TOUR_STEPS: TourStep[] = [
  {
    id: 'search',
    target: '[data-tour="search-field"]',
    tab: 'search',
    icon: '/buscar.png',
    title: 'Busca',
    desc: 'Digite o número do ponto (ex.: 31700) e toque em Localizar Baú para ver a previsão ao vivo.',
  },
  {
    id: 'favs',
    target: '[data-tour="tab-favs"]',
    tab: 'favs',
    icon: '/salvos.png',
    title: 'Favoritos',
    desc: 'Suas linhas salvas aparecem aqui já atualizadas. Segure um card salvo para dar um apelido a ele.',
  },
  {
    id: 'route',
    target: '[data-tour="tab-route"]',
    tab: 'route',
    icon: '/rota.svg',
    title: 'Rota',
    desc: 'Diga de onde você sai e para onde vai: o app monta o trajeto com até uma baldeação e mostra no mapa.',
  },
  {
    id: 'map',
    target: '[data-tour="tab-map"]',
    tab: 'map',
    icon: '/mapa.png',
    title: 'Mapa',
    desc: 'Veja os ônibus se movendo em tempo real e os pontos próximos de você.',
  },
  {
    id: 'sitpass',
    target: '[data-tour="tab-sitpass"]',
    tab: 'sitpass',
    icon: '/sitpass.png',
    title: 'SitPass',
    desc: 'Conecte sua conta do Portal do Bilhete Único para ver o saldo do cartão e receber aviso quando estiver abaixo do valor da passagem.',
  },
  {
    id: 'account',
    target: '[data-tour="account-button"]',
    tab: null,
    icon: '/conta.svg',
    title: 'Sua conta',
    desc: 'Toque na sua foto (ou no ícone de pessoa) para entrar com o Google: favoritos, trajetos e cartões ficam guardados na nuvem, protegidos, em qualquer aparelho.',
  },
  {
    id: 'alerts',
    target: '[data-tour="alerts-bell"]',
    tab: null,
    icon: '/alert_on.png',
    title: 'Alertas',
    desc: 'Toque no sino para criar alertas: o app avisa quando o ônibus estiver a 2, 5, 10 ou 15 minutos, mesmo com o app fechado.',
  },
];

// ── Posicionamento do balão (puro, testável) ───────────────────────────────

export interface TourRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

export interface TourViewport {
  width: number;
  height: number;
}

/**
 * Onde o balão vai: acima do elemento quando ele está na metade de baixo
 * da tela (ex.: abas da barra inferior), abaixo dele quando está em cima
 * (ex.: campo de busca, sino). Sem elemento, vira um cartão na parte de
 * baixo da tela. Sempre preso dentro da viewport.
 */
export function computeTooltipPlacement(
  rect: TourRect | null,
  vp: TourViewport,
  tipWidth: number,
  tipHeight: number,
): { top: number; left: number; place: 'above' | 'below' | 'center' } {
  const margin = 12;
  if (!rect) {
    return {
      top: Math.max(margin, vp.height - tipHeight - margin - 8),
      left: Math.max(margin, (vp.width - tipWidth) / 2),
      place: 'center',
    };
  }
  const centerX = rect.left + rect.width / 2;
  const left = Math.max(margin, Math.min(vp.width - tipWidth - margin, centerX - tipWidth / 2));
  const above = rect.top > vp.height * 0.55;
  let top = above ? rect.top - tipHeight - 12 : rect.top + rect.height + 12;
  top = Math.max(margin, Math.min(vp.height - tipHeight - margin, top));
  return { top, left, place: above ? 'above' : 'below' };
}

interface GuidedTourProps {
  step: number;
  lightTheme: boolean;
  theme: ThemeTokens;
  onNext: () => void;
  onBack: () => void;
  onSkip: () => void;
  onFinish: () => void;
}

const HIGHLIGHT_PAD = 6;

/**
 * Tour guiado de primeira abertura: escurece a tela, recorta um destaque
 * sobre o elemento da vez e mostra um balão com Próximo / Voltar / Pular.
 * O destaque segue o retângulo real do elemento (getBoundingClientRect) e
 * é recalculado em rolagem e resize — funciona no celular e no desktop.
 * Os toques fora do balão são ignorados: a navegação é só pelos botões.
 */
const GuidedTour: React.FC<GuidedTourProps> = ({
  step, lightTheme, theme, onNext, onBack, onSkip, onFinish,
}) => {
  const current = TOUR_STEPS[Math.max(0, Math.min(TOUR_STEPS.length - 1, step))];
  const isLast = step >= TOUR_STEPS.length - 1;
  const [rect, setRect] = useState<TourRect | null>(null);
  const [tipSize, setTipSize] = useState({ w: 340, h: 280 });
  const [vp, setVp] = useState<TourViewport>({ width: 390, height: 844 });
  const tipRef = useRef<HTMLDivElement | null>(null);

  // Mede o elemento da vez e rola até ele quando preciso.
  useEffect(() => {
    let cancelled = false;
    let tries = 0;
    const measure = () => {
      if (cancelled || typeof document === 'undefined') return;
      const el = document.querySelector(current.target) as HTMLElement | null;
      if (!el) {
        tries += 1;
        if (tries <= 3) window.setTimeout(measure, 300);
        else setRect(null);
        return;
      }
      try { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch { /* ignore */ }
      const r = el.getBoundingClientRect();
      setRect({ top: r.top, left: r.left, width: r.width, height: r.height });
      // Re-medir depois da rolagem suave terminar.
      window.setTimeout(() => {
        if (cancelled) return;
        const el2 = document.querySelector(current.target) as HTMLElement | null;
        if (!el2) return;
        const r2 = el2.getBoundingClientRect();
        setRect({ top: r2.top, left: r2.left, width: r2.width, height: r2.height });
      }, 400);
    };
    measure();
    const onResize = () => {
      setVp({ width: window.innerWidth, height: window.innerHeight });
      measure();
    };
    const onScroll = () => measure();
    window.addEventListener('resize', onResize);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      cancelled = true;
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [current.target]);

  // Tamanho do balão (para posicionar sem sair da tela).
  useEffect(() => {
    const el = tipRef.current;
    if (!el) return;
    const w = el.offsetWidth || 340;
    const h = el.offsetHeight || 280;
    setTipSize(prev => (prev.w === w && prev.h === h ? prev : { w, h }));
  });

  // Viewport real na primeira medição.
  useEffect(() => {
    setVp({ width: window.innerWidth, height: window.innerHeight });
  }, []);

  // Esc fecha o tour (desktop).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onSkip(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onSkip]);

  const placement = computeTooltipPlacement(rect, vp, tipSize.w, tipSize.h);
  const pad = HIGHLIGHT_PAD;

  return (
    <div
      className="fixed inset-0 z-[200]"
      role="dialog"
      aria-label="Tour guiado"
      style={{ animation: 'slideUp 0.3s ease-out' }}
    >
      {rect ? (
        <>
          {/* Áreas escuras ao redor do recorte */}
          <div className="absolute bg-black/75" style={{ top: 0, left: 0, right: 0, height: Math.max(0, rect.top - pad) }} />
          <div className="absolute bg-black/75" style={{ top: rect.top + rect.height + pad, left: 0, right: 0, bottom: 0 }} />
          <div className="absolute bg-black/75" style={{ top: rect.top - pad, left: 0, width: Math.max(0, rect.left - pad), height: rect.height + pad * 2 }} />
          <div className="absolute bg-black/75" style={{ top: rect.top - pad, right: 0, width: Math.max(0, vp.width - rect.left - rect.width - pad), height: rect.height + pad * 2 }} />
          {/* Recorte transparente (engole toques no elemento destacado) */}
          <div
            className="absolute"
            style={{ top: rect.top - pad, left: rect.left - pad, width: rect.width + pad * 2, height: rect.height + pad * 2 }}
          />
          {/* Anel de destaque */}
          <div
            className="absolute border-2 border-yellow-400 rounded-2xl animate-pulse pointer-events-none"
            style={{
              top: rect.top - pad,
              left: rect.left - pad,
              width: rect.width + pad * 2,
              height: rect.height + pad * 2,
              boxShadow: '0 0 0 4px rgba(251,191,36,0.25), 0 0 30px rgba(251,191,36,0.45)',
            }}
          />
        </>
      ) : (
        <div className="absolute inset-0 bg-black/75" />
      )}

      {/* Balão */}
      <div
        ref={tipRef}
        className={`${theme.card} border absolute w-[min(92vw,340px)] rounded-[2rem] p-5 space-y-4 shadow-2xl`}
        style={{ top: placement.top, left: placement.left }}
      >
        <div className="flex justify-center gap-2">
          {TOUR_STEPS.map((s, i) => (
            <div
              key={s.id}
              className={`h-1.5 rounded-full transition-all duration-300 ${i === step ? 'w-6 bg-yellow-400' : `w-1.5 ${lightTheme ? 'bg-gray-300' : 'bg-white/20'}`}`}
            />
          ))}
        </div>

        <div className="text-center space-y-3">
          <img src={current.icon} alt="" className="mx-auto" style={{ width: 56, height: 56, objectFit: 'contain' }} />
          <p className={`font-black text-lg uppercase tracking-tight leading-tight ${theme.text}`}>
            {current.title}
          </p>
          <p className={`text-sm ${theme.subtext} leading-relaxed`}>{current.desc}</p>
          <p className={`text-[10px] font-black uppercase tracking-widest ${theme.subtext} opacity-60`}>
            Passo {step + 1} de {TOUR_STEPS.length}
          </p>
        </div>

        <div className="flex gap-3">
          {step > 0 && (
            <button
              onClick={onBack}
              className={`flex-1 py-4 rounded-2xl font-black text-xs uppercase tracking-widest border ${theme.subtext} ${lightTheme ? 'border-gray-300' : 'border-white/10'}`}
            >
              Voltar
            </button>
          )}
          <button
            onClick={() => { if (isLast) onFinish(); else onNext(); }}
            className="flex-1 bg-yellow-400 text-black py-4 rounded-2xl font-black text-xs uppercase tracking-widest active:scale-95 transition-transform"
          >
            {isLast ? 'Vamos lá!' : 'Próximo →'}
          </button>
        </div>

        <button
          onClick={onSkip}
          className={`w-full text-center text-[9px] font-black uppercase tracking-widest ${theme.subtext} opacity-40`}
        >
          Pular tour
        </button>
      </div>
    </div>
  );
};

export default GuidedTour;
