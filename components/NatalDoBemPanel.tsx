import React from 'react';
import { ThemeTokens } from '../types';
import { BusIcon, ClockIcon } from './icons';
import {
  NATAL_DO_BEM_LINHAS,
  NATAL_DO_BEM_TARIFA,
  NATAL_DO_BEM_FIM_TEXTO,
  NATAL_DO_BEM_HORARIO_DIAS_UTEIS,
  NATAL_DO_BEM_HORARIO_FIM_SEMANA,
  NATAL_DO_BEM_INTERVALO_DIAS_UTEIS_MIN,
  NATAL_DO_BEM_INTERVALO_FIM_SEMANA_MIN,
  isNatalDoBemAtivo,
  janelaNatalDoBemHoje,
} from '../utils/natalDoBem';
import { formatarTarifa } from '../utils/tarifa';

// Painel "Natal do Bem — linhas especiais" (aba Busca): as linhas 990 e 991
// para o Centro Cultural Oscar Niemeyer, com os dados oficiais da CMTC e da
// RMTC. Só aparece enquanto o evento está em operação (até 03/01/2027);
// fora do período, o painel some — não ocupa espaço à toa.
//
// O botão "Ver horários ao vivo" só existe quando há um ponto confirmado
// com previsão ao vivo na RMTC (utils/natalDoBem.ts, pontoBusca). A 990 não
// tem botão porque nenhum ponto da base do app devolve a linha ao vivo —
// as paradas do trajeto não estão na base e o ponto do terminal não
// devolve previsões. O texto do painel deixa isso claro em vez de levar o
// usuário para uma busca vazia.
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
        Ônibus para o Centro Cultural Oscar Niemeyer. Tarifa {formatarTarifa(NATAL_DO_BEM_TARIFA)} · até {NATAL_DO_BEM_FIM_TEXTO} · {janelaNatalDoBemHoje()}
      </p>
      <div className="space-y-4">
        {NATAL_DO_BEM_LINHAS.map(l => (
          <div key={l.numero} className="space-y-1.5">
            <div className="flex items-center gap-2">
              <span className="bg-yellow-400 text-black font-black text-[13px] px-2.5 py-1 rounded-lg shrink-0">
                {l.numero}
              </span>
              <span className={`text-[11px] font-bold ${theme.text}`}>
                {l.nome}
              </span>
            </div>
            <p className={`text-[10px] font-bold leading-relaxed ${theme.subtext} pl-1`}>
              Embarque: {l.embarque}
            </p>
            <p className={`text-[10px] font-bold leading-relaxed ${theme.subtext} pl-1 flex items-center gap-1.5`}>
              <ClockIcon size={12} />
              Ter–sex {NATAL_DO_BEM_HORARIO_DIAS_UTEIS} · sáb, dom e feriados {NATAL_DO_BEM_HORARIO_FIM_SEMANA}
            </p>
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
        A cada ~{NATAL_DO_BEM_INTERVALO_DIAS_UTEIS_MIN} min em dias úteis e ~{NATAL_DO_BEM_INTERVALO_FIM_SEMANA_MIN} min aos fins de semana e feriados (RMTC). Fonte: CMTC / Governo de Goiás.
      </p>
    </div>
  );
};

export default NatalDoBemPanel;
