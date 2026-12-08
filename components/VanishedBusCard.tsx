import React from 'react';
import { ThemeTokens } from '../types';
import { VanishedBus } from '../utils/vanishedBuses';

// ── Card do ônibus que "sumiu" ───────────────────────────────────────────────
// A previsão estava na tela e desapareceu do feed da RMTC antes do horário:
// esse horário provavelmente não vai passar. Mostra a última previsão vista,
// há quanto tempo sumiu e qual é a próxima opção (o "seguinte" da última
// leitura). Some sozinho depois de 10 min.
const VanishedBusCard: React.FC<{ vanished: VanishedBus; theme: ThemeTokens }> = ({ vanished, theme }) => {
  const agoMin = Math.max(0, Math.floor((Date.now() - vanished.vanishedAt) / 60_000));
  const agoText = agoMin < 1 ? 'agora mesmo' : agoMin === 1 ? 'há 1 min' : `há ${agoMin} min`;
  const next = (vanished.lastSubsequent ?? '').trim();
  const nextIsClock = /^\d{1,2}:\d{2}$/.test(next);
  const nextIsMinutes = /^\d+$/.test(next);
  const nextText = !next || next.toLowerCase() === 'sem previsão'
    ? null
    : nextIsClock
      ? `às ${next}`
      : nextIsMinutes
        ? `em ~${next} min`
        : next;

  return (
    <div
      className={`${theme.card} border border-orange-500/40 bg-orange-500/5 p-5 rounded-[2.5rem] flex flex-col gap-3 shadow-xl`}
    >
      <div className="flex items-center gap-4 min-w-0">
        <div className="text-4xl font-black text-orange-400 italic w-24 shrink-0 text-center leading-none tracking-tighter">
          {vanished.number}
        </div>
        <div className="min-w-0 flex flex-col justify-center">
          <span className="text-[9px] font-black text-orange-400 uppercase tracking-widest flex items-center gap-1.5">
            <img src="/alerta.png" alt="" style={{ width: 14, height: 14, objectFit: 'contain' }} />
            Esse horário sumiu
          </span>
          <span className={`font-black text-[13px] uppercase ${theme.destText} leading-tight break-words mt-1`}>
            {vanished.destination}
          </span>
          <span className={`text-[8px] font-bold ${theme.stopBadge} uppercase tracking-widest mt-1`}>
            Ponto {vanished.stopSource}
          </span>
        </div>
      </div>
      <p className={`text-[10px] font-bold leading-relaxed ${theme.subtext}`}>
        A previsão de {vanished.lastEtaMin !== null ? `${vanished.lastEtaMin} min` : 'chegada'} sumiu da tabela {agoText} — provavelmente não vai passar.
        {nextText ? ` Próximo: ${nextText}.` : ' Sem próxima opção na última leitura.'}
      </p>
    </div>
  );
};

export default VanishedBusCard;
