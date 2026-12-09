import React, { useEffect, useSyncExternalStore } from 'react';
import { ThemeTokens } from '../types';
import {
  subscribeNaoPassou, getNaoPassouVersion, getProblemLines, ensureProblemLines,
} from '../utils/naoPassouStore';

// Painel "Linhas com problema hoje" (aba Busca): as linhas com mais relatos
// de passageiros de que o ônibus não passou. Só aparece quando há linhas
// com relatos suficientes (ao menos 2 relatos de 2 aparelhos diferentes);
// sem relatos, o painel some — não ocupa espaço à toa.
const ProblemLinesPanel: React.FC<{ theme: ThemeTokens }> = ({ theme }) => {
  useSyncExternalStore(subscribeNaoPassou, getNaoPassouVersion);
  useEffect(() => { ensureProblemLines(); }, []);
  const linhas = getProblemLines();
  if (!linhas || linhas.length === 0) return null;

  return (
    <div className={`${theme.card} border rounded-[2rem] p-5 space-y-3`}>
      <p className="text-[10px] font-black uppercase tracking-widest text-orange-400 flex items-center gap-2">
        <img src="/alerta.png" alt="" style={{ width: 16, height: 16, objectFit: 'contain' }} />
        Linhas com problema hoje
      </p>
      <p className={`text-[9px] font-bold leading-relaxed ${theme.subtext}`}>
        Relatos de passageiros de que o ônibus não passou. Se a sua linha está
        aqui, considere outra opção ou outro horário.
      </p>
      <div className="space-y-2">
        {linhas.map(l => (
          <div key={l.linha} className="flex items-center gap-3">
            <span className="bg-yellow-400 text-black font-black text-[13px] px-2.5 py-1 rounded-lg shrink-0">
              {l.linha}
            </span>
            <span className={`text-[11px] font-bold ${theme.text}`}>
              {l.relatos} relatos · {l.pontos} {l.pontos === 1 ? 'ponto' : 'pontos'}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};

export default ProblemLinesPanel;
