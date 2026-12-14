import React, { useState } from 'react';
import { ThemeTokens } from '../types';
import { haptic } from '../utils';
import {
  dispensarLembreteSitpass,
  lembreteSitpassDispensado,
  mostrarLembreteSitpassBusca,
} from '../utils/sitpassLembrete';

interface SitpassLembreteBuscaProps {
  /** Cards de linha na tela (resultados da busca). */
  temResultados: boolean;
  /** Já conectou no Portal do Bilhete Único neste aparelho. */
  conectadoPortal: boolean;
  /** Já tem cartão salvo/favorito no app. */
  temCartaoSalvo: boolean;
  theme: ThemeTokens;
  /** Leva direto pra aba SitPass. */
  onVerSaldo: () => void;
}

// Balão discreto nos resultados da busca lembrando que dá pra consultar o
// saldo do SitPass no app. Só pra quem não tem nenhum cartão salvo nem
// conectou no portal; fechável no X e a dispensa fica salva no aparelho.
const SitpassLembreteBusca: React.FC<SitpassLembreteBuscaProps> = ({
  temResultados,
  conectadoPortal,
  temCartaoSalvo,
  theme,
  onVerSaldo,
}) => {
  const [dispensado, setDispensado] = useState<boolean>(() => lembreteSitpassDispensado());

  const mostrar = mostrarLembreteSitpassBusca({
    temResultados,
    dispensado,
    conectadoPortal,
    temCartaoSalvo,
  });
  if (!mostrar) return null;

  const fechar = () => {
    haptic(30);
    dispensarLembreteSitpass();
    setDispensado(true);
  };

  return (
    <div
      className="border border-yellow-500/30 bg-yellow-500/10 rounded-2xl px-4 py-3 flex items-center gap-3"
      style={{ animation: 'slideUp 0.3s ease-out' }}
    >
      <img
        src="/sitpass.png"
        alt=""
        style={{ width: 26, height: 26, objectFit: 'contain', flexShrink: 0 }}
      />
      <div className="flex-1 min-w-0">
        <p className={`text-[10px] font-bold leading-relaxed ${theme.destText}`}>
          Você pode consultar o saldo do seu SitPass aqui no app.
        </p>
        <button
          onClick={() => { haptic(40); onVerSaldo(); }}
          className="mt-1 text-[9px] font-black uppercase tracking-widest text-yellow-400 underline active:scale-95 transition-all"
        >
          Ver meu saldo
        </button>
      </div>
      <button
        onClick={fechar}
        aria-label="Fechar lembrete do SitPass"
        className="shrink-0 w-7 h-7 rounded-full flex items-center justify-center active:scale-90 transition-all"
      >
        <img src="/fechar.png" alt="" style={{ width: 14, height: 14, objectFit: 'contain', opacity: 0.6 }} />
      </button>
    </div>
  );
};

export default SitpassLembreteBusca;
