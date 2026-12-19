import React, { useEffect, useRef, useState } from 'react';
import { ThemeTokens } from '../types';
import { haptic } from '../utils';
import { POPUP_EVENT, PopupPedido } from '../utils/popup';

interface Props {
  theme: ThemeTokens;
  lightTheme: boolean;
}

interface PedidoAtual extends PopupPedido {
  resolver: (ok: boolean) => void;
}

/** Modal de confirmação/aviso no visual do app (substitui o popup do navegador). */
const PopupHost: React.FC<Props> = ({ theme, lightTheme }) => {
  const [atual, setAtual] = useState<PedidoAtual | null>(null);
  const fila = useRef<PedidoAtual[]>([]);

  useEffect(() => {
    const aoPedir = (e: Event) => {
      const pedido = (e as CustomEvent<PedidoAtual>).detail;
      setAtual(prev => {
        if (prev) { fila.current.push(pedido); return prev; }
        return pedido;
      });
    };
    window.addEventListener(POPUP_EVENT, aoPedir);
    return () => window.removeEventListener(POPUP_EVENT, aoPedir);
  }, []);

  if (!atual) return null;

  const responder = (ok: boolean) => {
    haptic(20);
    atual.resolver(ok);
    setAtual(fila.current.shift() ?? null);
  };

  return (
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
      onClick={() => responder(false)}
      role="alertdialog"
      aria-modal="true"
      aria-label={atual.titulo ?? atual.mensagem}
    >
      <div
        className={`${theme.card} border rounded-[2rem] p-6 w-full max-w-sm space-y-4 text-center`}
        style={{ animation: 'slideUp 0.25s ease-out' }}
        onClick={e => e.stopPropagation()}
      >
        {atual.titulo && (
          <p className={`font-black text-sm uppercase tracking-widest ${theme.text}`}>{atual.titulo}</p>
        )}
        <p className={`text-[12px] font-bold leading-relaxed whitespace-pre-line ${theme.subtext}`}>{atual.mensagem}</p>
        <div className="flex gap-2">
          {!atual.somenteAviso && (
            <button
              onClick={() => responder(false)}
              className={`flex-1 border ${lightTheme ? 'border-gray-200' : 'border-white/10'} ${theme.subtext} py-3.5 rounded-2xl font-black btn-active uppercase text-[10px] tracking-[0.2em] transition-all`}
            >
              {atual.textoCancelar ?? 'Cancelar'}
            </button>
          )}
          <button
            onClick={() => responder(true)}
            className={`flex-1 py-3.5 rounded-2xl font-black btn-active uppercase text-[10px] tracking-[0.2em] transition-all ${
              atual.perigo
                ? 'bg-red-500 text-white shadow-[0_10px_30px_rgba(239,68,68,0.35)]'
                : 'bg-yellow-400 text-black shadow-[0_10px_30px_rgba(251,191,36,0.3)]'
            }`}
          >
            {atual.textoConfirmar ?? 'Confirmar'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default PopupHost;
