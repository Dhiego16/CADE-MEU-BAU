import { useCallback, useEffect, useRef, useState } from 'react';
import { haptic } from '../utils';
import { PULL_HOLD, pullOffset, pullReady } from '../utils/pullToRefresh';

// Puxar para atualizar com transição: o conteúdo acompanha o dedo com
// resistência (utils/pullToRefresh), o indicador aparece abaixo do
// cabeçalho e, ao soltar depois do limite, o conteúdo segura enquanto
// os dados atualizam e depois volta suave. Soltar antes do limite só
// volta, sem atualizar.
//
// O gesto só começa com a rolagem no topo e fora de mapa, campos e
// diálogos; `enabled` desliga em abas sem o que atualizar e com modal,
// tour ou aviso abertos (quem decide é o App).

const IGNORED_SELECTOR =
  'input, textarea, select, [contenteditable="true"], .leaflet-container, [role="dialog"]';

export function usePullToRefresh(
  onRefresh: () => void | Promise<void>,
  enabled: boolean,
) {
  const [offset, setOffset] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const startRef = useRef<{ x: number; y: number } | null>(null);
  const offsetRef = useRef(0);
  const refreshingRef = useRef(false);
  const readyRef = useRef(false);
  const onRefreshRef = useRef(onRefresh);
  onRefreshRef.current = onRefresh;
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;

  const setOffsetBoth = useCallback((value: number) => {
    offsetRef.current = value;
    setOffset(value);
  }, []);

  useEffect(() => {
    const container = () => document.querySelector<HTMLElement>('.app-container');

    const onTouchStart = (e: TouchEvent) => {
      if (!enabledRef.current || refreshingRef.current) return;
      if (e.touches.length !== 1) return;
      const el = container();
      if (!el || el.scrollTop > 0) return;
      const target = e.target as Element | null;
      if (target?.closest?.(IGNORED_SELECTOR)) return;
      startRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      readyRef.current = false;
    };

    const onTouchMove = (e: TouchEvent) => {
      const start = startRef.current;
      if (!start || refreshingRef.current) return;
      const dy = e.touches[0].clientY - start.y;
      const dx = e.touches[0].clientX - start.x;
      // Gesto mais horizontal que vertical não é puxar para atualizar.
      if (offsetRef.current === 0 && Math.abs(dx) > Math.abs(dy)) {
        startRef.current = null;
        return;
      }
      const el = container();
      if (dy <= 0 || (el && el.scrollTop > 0)) {
        if (offsetRef.current !== 0) setOffsetBoth(0);
        setDragging(false);
        return;
      }
      // Puxando do topo: assume o gesto para o navegador não rolar junto.
      e.preventDefault();
      setDragging(true);
      const next = pullOffset(dy);
      setOffsetBoth(next);
      const ready = pullReady(next);
      if (ready && !readyRef.current) haptic(15);
      readyRef.current = ready;
    };

    const finish = () => {
      const wasDragging = startRef.current !== null && offsetRef.current > 0;
      startRef.current = null;
      setDragging(false);
      if (!wasDragging) {
        if (offsetRef.current !== 0) setOffsetBoth(0);
        return;
      }
      if (!pullReady(offsetRef.current)) {
        setOffsetBoth(0);
        return;
      }
      haptic(40);
      refreshingRef.current = true;
      setRefreshing(true);
      setOffsetBoth(PULL_HOLD);
      const startedAt = Date.now();
      Promise.resolve()
        .then(() => onRefreshRef.current())
        .catch(() => { /* a aba já mostra o erro dela */ })
        .then(() => {
          // Segura o indicador um mínimo para a transição ser percebida.
          const wait = Math.max(0, 650 - (Date.now() - startedAt));
          window.setTimeout(() => {
            refreshingRef.current = false;
            setRefreshing(false);
            setOffsetBoth(0);
          }, wait);
        });
    };

    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('touchend', finish);
    window.addEventListener('touchcancel', finish);
    return () => {
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', finish);
      window.removeEventListener('touchcancel', finish);
    };
  }, [setOffsetBoth]);

  return {
    /** Quanto o conteúdo desceu (px, com resistência). */
    pullOffset: offset,
    /** Dedo ainda puxando: sem transição, segue o dedo. */
    pullDragging: dragging,
    /** Atualizando depois de soltar: indicador girando. */
    pullRefreshing: refreshing,
    /** Passou do limite: soltar atualiza. */
    pullReady: pullReady(offset),
  };
}
