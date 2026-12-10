import React from 'react';
import { ThemeTokens } from '../types';
import { BusIcon, ClockIcon } from './icons';
import {
  NATAL_DO_BEM_LINHAS,
  NATAL_DO_BEM_TARIFA,
  NATAL_DO_BEM_FIM_TEXTO,
  isNatalDoBemAtivo,
  janelaNatalDoBemHojeLinha,
} from '../utils/natalDoBem';
import { formatarTarifa } from '../utils/tarifa';

// Painel "Natal do Bem — linhas especiais" (aba Busca): as linhas 989
// (gratuita), 990 e 991 para o Centro Cultural Oscar Niemeyer, com os
// dados oficiais da CMTC e da RMTC. Só aparece enquanto o evento está em
// operação (até 03/01/2027); fora do período, o painel some.
//
// Cada linha mostra seus próprios horários e a janela de hoje. A 989 é
// gratuita e direta (sem paradas no trajeto); a 990 e a 991 custam
// R$ 4,30. Intervalo entre partidas só aparece quando a RMTC publica a
// Tabela de Frequência da linha — a 989 não tem tabela (404), então não
// publica intervalo.
//
// O botão "Ver horários ao vivo" só existe quando há um ponto confirmado
// com previsão ao vivo na RMTC (utils/natalDoBem.ts, pontoBusca). A 990
// não tem botão porque nenhum ponto da base do app devolve a linha ao
// vivo. O texto do painel deixa isso claro em vez de levar o usuário
// para uma busca vazia.
const NatalDoBemPanel: React.FC<{
  theme: ThemeTokens;
  onVerHorarios?: (stopId: string, linha: string) => void;
}> = ({ theme, onVerHorarios }) => {
  if (!isNatalDoBemAtivo()) return null;

  return (
    <div className={`${theme.card} border rounded-[2rem] p-5 space-y-3`}>
      <p className="text-[10px] font-black uppercase tracking-widest text-yellow-400 flex items-center gap-2">
        <BusIcon size={16} />
        Natal do Bem — linhas especiais
      </p>
      <p className={`text-[9px] font-bold leading-relaxed ${theme.subtext}`}>
        Ônibus para o Centro Cultural Oscar Niemeyer. 989 gratuita · 990 e 991: {formatarTarifa(NATAL_DO_BEM_TARIFA)} · até {NATAL_DO_BEM_FIM_TEXTO}
      </p>
      <div className="space-y-4">
        {NATAL_DO_BEM_LINHAS.map(l => (
          <div key={l.numero} className="space-y-1.5">
            <div className="flex items-center gap-2">
              <span className="bg-yellow-400 text-black font-black text-[13px] px-2.5 py-1 rounded-lg shrink-0">
                {l.numero}
              </span>
              {l.gratuita && (
                <span className="bg-green-600 text-white font-black text-[9px] px-2 py-1 rounded-lg shrink-0 uppercase tracking-widest">
                  Gratuita
                </span>
              )}
              <span className={`text-[11px] font-bold ${theme.text}`}>
                {l.nome}
              </span>
            </div>
            <p className={`text-[10px] font-bold leading-relaxed ${theme.subtext} pl-1`}>
              Embarque: {l.embarque}
            </p>
            <p className={`text-[10px] font-bold leading-relaxed ${theme.subtext} pl-1 flex items-center gap-1.5`}>
              <ClockIcon size={12} />
              Ter–sex {l.horarioDiasUteis} · sáb, dom e feriados {l.horarioFimSemana} · {janelaNatalDoBemHojeLinha(l)}
            </p>
            {l.intervaloDiasUteisMin && l.intervaloFimSemanaMin && (
              <p className={`text-[10px] font-bold leading-relaxed ${theme.subtext} pl-1`}>
                A cada ~{l.intervaloDiasUteisMin} min em dias úteis e ~{l.intervaloFimSemanaMin} min aos fins de semana e feriados (RMTC).
              </p>
            )}
            {l.pontoBusca && onVerHorarios ? (
              <button
                onClick={() => onVerHorarios(l.pontoBusca as string, l.numero)}
                className="w-full py-2.5 rounded-2xl font-black text-[10px] uppercase tracking-widest flex items-center justify-center gap-2 active:scale-95 transition-all bg-yellow-400 text-black"
              >
                Ver horários ao vivo
              </button>
            ) : (
              <p className={`text-[10px] font-bold leading-relaxed ${theme.subtext} pl-1`}>
                Sem previsão ao vivo por aqui: as paradas deste trajeto ainda
                não estão na base do app.
              </p>
            )}
          </div>
        ))}
      </div>
      <p className={`text-[8px] font-bold leading-relaxed ${theme.subtext}`}>
        Também há traslado gratuito do Shopping Flamboyant ao CCON (iniciativa do shopping, sem número de linha nem horários publicados). Fonte: CMTC / Governo de Goiás.
      </p>
    </div>
  );
};

export default NatalDoBemPanel;
