import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { ThemeTokens } from '../types';
import { haptic } from '../utils';
import { computeTooltipPlacement, TourRect, TourViewport } from './GuidedTour';
import { CheckIcon, CloseIcon, StarIcon } from './icons';

interface FavoriteHintTourProps {
  /** Chave do card destacado, no formato ponto::linha. */
  targetKey: string;
  lineNumber: string;
  lightTheme: boolean;
  theme: ThemeTokens;
  onClose: () => void;
  /** Destaque apareceu de verdade: o App grava o dia da exibição. */
  onShown: () => void;
  /** O botão sumiu da tela (resultado trocou): fecha sem insistir. */
  onUnavailable: () => void;
}

const HIGHLIGHT_PAD = 7;

function findFavoriteButton(targetKey: string): HTMLElement | null {
  const buttons = document.querySelectorAll<HTMLElement>('[data-favorite-button]');
  for (const button of buttons) {
    if (button.dataset.favoriteKey === targetKey) return button;
  }
  return null;
}

/**
 * Aviso em formato de tour guiado apontando para a estrela de favoritar.
 * Diferente do tour de primeira abertura, ele NÃO bloqueia a tela: o
 * escurecimento e o recorte ignoram toques, então tocar na estrela
 * destacada favorita a linha (e o App fecha o aviso ao ver o favorito).
 */
const FavoriteHintTour: React.FC<FavoriteHintTourProps> = ({
  targetKey, lineNumber, lightTheme, theme, onClose, onShown, onUnavailable,
}) => {
  const [rect, setRect] = useState<TourRect | null>(null);
  const [tipSize, setTipSize] = useState({ w: 340, h: 320 });
  const [vp, setVp] = useState<TourViewport>({ width: 390, height: 844 });
  const tipRef = useRef<HTMLDivElement | null>(null);
  const unavailableRef = useRef(onUnavailable);
  unavailableRef.current = onUnavailable;
  const shownRef = useRef(false);
  const onShownRef = useRef(onShown);
  onShownRef.current = onShown;

  const measure = useCallback((scrollToTarget: boolean): boolean => {
    if (typeof document === 'undefined') return false;
    const el = findFavoriteButton(targetKey);
    if (!el) return false;
    if (scrollToTarget) {
      try { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch { /* ignore */ }
    }
    const r = el.getBoundingClientRect();
    setRect({ top: r.top, left: r.left, width: r.width, height: r.height });
    return true;
  }, [targetKey]);

  // Acha o botão, rola até ele e acompanha rolagem/resize enquanto aberto.
  useEffect(() => {
    let cancelled = false;
    let tries = 0;
    const timers: number[] = [];

    const start = () => {
      if (cancelled) return;
      setVp({ width: window.innerWidth, height: window.innerHeight });
      if (measure(true)) {
        if (!shownRef.current) {
          shownRef.current = true;
          onShownRef.current();
        }
        // Re-mede depois da rolagem suave terminar.
        timers.push(window.setTimeout(() => { if (!cancelled) measure(false); }, 450));
        return;
      }
      tries += 1;
      if (tries <= 5) timers.push(window.setTimeout(start, 200));
      else unavailableRef.current();
    };
    start();

    const onResize = () => {
      setVp({ width: window.innerWidth, height: window.innerHeight });
      measure(false);
    };
    const onScroll = () => measure(false);
    window.addEventListener('resize', onResize);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      cancelled = true;
      timers.forEach(t => window.clearTimeout(t));
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [measure]);

  // Tamanho real do balão, para posicionar sem sair da tela.
  useEffect(() => {
    const el = tipRef.current;
    if (!el) return;
    const w = el.offsetWidth || 340;
    const h = el.offsetHeight || 320;
    setTipSize(prev => (prev.w === w && prev.h === h ? prev : { w, h }));
  });

  // Esc fecha (desktop).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const placement = computeTooltipPlacement(rect, vp, tipSize.w, tipSize.h);
  const pad = HIGHLIGHT_PAD;
  const close = () => { haptic(20); onClose(); };

  const benefits = [
    'Ela fica na aba Favoritos, já atualizada, sem buscar o ponto de novo.',
    'Entrando com o Google, seus favoritos acompanham você em outro aparelho.',
    'Dá para criar um trajeto (Casa → Trabalho) e ser avisado se ela atrasar.',
  ];

  return (
    <div
      className="fixed inset-0 z-[90] pointer-events-none"
      role="dialog"
      aria-label="Dica: favorite esta linha"
      style={{ animation: 'slideUp 0.3s ease-out' }}
    >
      {rect ? (
        <>
          {/* Áreas escuras ao redor do recorte (não seguram toque) */}
          <div className="absolute bg-black/70" style={{ top: 0, left: 0, right: 0, height: Math.max(0, rect.top - pad) }} />
          <div className="absolute bg-black/70" style={{ top: rect.top + rect.height + pad, left: 0, right: 0, bottom: 0 }} />
          <div className="absolute bg-black/70" style={{ top: rect.top - pad, left: 0, width: Math.max(0, rect.left - pad), height: rect.height + pad * 2 }} />
          <div className="absolute bg-black/70" style={{ top: rect.top - pad, right: 0, width: Math.max(0, vp.width - rect.left - rect.width - pad), height: rect.height + pad * 2 }} />
          {/* Anel de destaque sobre a estrela */}
          <div
            className="absolute border-2 border-yellow-400 rounded-2xl animate-pulse"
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
        <div className="absolute inset-0 bg-black/70" />
      )}

      {/* Balão */}
      <div
        ref={tipRef}
        className={`${theme.card} border absolute w-[min(92vw,340px)] rounded-[2rem] p-5 shadow-2xl pointer-events-auto`}
        style={{ top: placement.top, left: placement.left }}
      >
        <button
          onClick={close}
          aria-label="Fechar dica de favoritos"
          className={`absolute top-3 right-3 p-2 rounded-full active:scale-90 transition-transform ${theme.subtext} ${lightTheme ? 'bg-gray-100' : 'bg-white/5'}`}
        >
          <CloseIcon size={16} />
        </button>

        <div className="space-y-3 pr-6">
          <div className="flex items-center gap-2 text-yellow-400">
            <StarIcon size={24} />
            <p className={`font-black text-base uppercase tracking-tight leading-tight ${theme.text}`}>
              Favorite esta linha
            </p>
          </div>
          <p className={`text-sm ${theme.subtext} leading-relaxed`}>
            Toque na estrela destacada para guardar a linha {lineNumber}:
          </p>
          <ul className="space-y-2">
            {benefits.map(benefit => (
              <li key={benefit} className={`flex items-start gap-2 text-[13px] leading-relaxed ${theme.subtext}`}>
                <span className="text-yellow-400 shrink-0 mt-0.5">
                  <CheckIcon size={15} />
                </span>
                <span>{benefit}</span>
              </li>
            ))}
          </ul>
        </div>

        <button
          onClick={close}
          className="mt-4 w-full bg-yellow-400 text-black py-3.5 rounded-2xl font-black text-xs uppercase tracking-widest active:scale-95 transition-transform"
        >
          Entendi
        </button>
      </div>
    </div>
  );
};

export default FavoriteHintTour;
