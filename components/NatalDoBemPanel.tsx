import React, { useState } from 'react';
import { ThemeTokens } from '../types';
import { BusIcon, ChevronDownIcon, ClockIcon } from './icons';
import {
  NATAL_DO_BEM_LINHAS,
  NATAL_DO_BEM_DATAS_ESPECIAIS,
  NATAL_DO_BEM_TARIFA,
  NATAL_DO_BEM_FIM_TEXTO,
  NATAL_DO_BEM_EXPANDIDO_INICIAL,
  alternarPainelNatalDoBem,
  mostrarPainelNatalDoBem,
  janelaNatalDoBemHojeLinha,
} from '../utils/natalDoBem';
import { formatarTarifa } from '../utils/tarifa';

// Painel "Natal do Bem — linhas especiais" (aba Busca): as linhas 989
// (gratuita), 990 e 991 para o Centro Cultural Oscar Niemeyer, com os
// dados oficiais da CMTC e da RMTC. Só aparece enquanto o evento está em
// operação (até 03/01/2027); fora do período, o painel some.
//
// O painel começa recolhido: só uma barrinha compacta com o nome. Tocar
// nela expande e mostra o conteúdo completo embaixo; tocar de novo
// recolhe. Quando o usuário pesquisa um ponto (resultado na tela, busca
// carregando ou erro de busca), o balão some por completo — nem a
// barrinha aparece.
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
  /** true quando há busca ativa na Busca: o balão some por completo. */
  buscaAtiva?: boolean;
  onVerHorarios?: (stopId: string, linha: string) => void;
}> = ({ theme, buscaAtiva, onVerHorarios }) => {
  const [expandido, setExpandido] = useState(NATAL_DO_BEM_EXPANDIDO_INICIAL);

  if (!mostrarPainelNatalDoBem({ buscaAtiva: !!buscaAtiva })) return null;

  return (
    <div className={`${theme.card} border rounded-[2rem] ${expandido ? 'p-5 space-y-3' : 'p-2'}`}>
      <button
        type="button"
        onClick={() => setExpandido(alternarPainelNatalDoBem)}
        aria-expanded={expandido}
        className="w-full flex items-center gap-2 px-3 py-2 rounded-3xl active:scale-[0.98] transition-all"
      >
        <span className="text-yellow-400 flex items-center shrink-0">
          <BusIcon size={16} />
        </span>
        <span className="flex-1 text-left text-[10px] font-black uppercase tracking-widest text-yellow-400">
          Natal do Bem — linhas especiais
        </span>
        <span className={`text-yellow-400 flex items-center shrink-0 transition-transform ${expandido ? 'rotate-180' : ''}`}>
          <ChevronDownIcon size={16} />
        </span>
      </button>
      {expandido && (
        <>
          <p className={`text-[9px] font-bold leading-relaxed ${theme.subtext}`}>
            Ônibus para o Centro Cultural Oscar Niemeyer. 989 gratuita · 990 e 991: {formatarTarifa(NATAL_DO_BEM_TARIFA)} · até {NATAL_DO_BEM_FIM_TEXTO}
          </p>
          <div className="space-y-1.5">
            <p className="text-[10px] font-black uppercase tracking-widest text-yellow-400 flex items-center gap-1.5">
              <ClockIcon size={12} />
              Datas especiais de dezembro
            </p>
            {NATAL_DO_BEM_DATAS_ESPECIAIS.map(d => (
              <p key={d.data} className={`text-[10px] font-bold leading-relaxed ${theme.subtext} pl-1`}>
                <span className={`font-black ${theme.text}`}>{d.rotulo}:</span> {d.descricao}
              </p>
            ))}
          </div>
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
        </>
      )}
    </div>
  );
};

export default NatalDoBemPanel;
