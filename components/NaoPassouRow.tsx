import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { haptic } from '../utils';
import { reportNaoPassou } from '../utils/naoPassouApi';
import {
  subscribeNaoPassou, getNaoPassouVersion, getNaoPassou, ensureNaoPassou,
  naoPassouLabel, canReportNaoPassou, markReportedNaoPassou,
} from '../utils/naoPassouStore';
import { trackEvent } from '../utils/analytics';

// "Ônibus não passou": um toque relata que o ônibus não passou neste
// ponto/linha. Mostra quantos já relataram hoje, quando houver relatos
// suficientes de aparelhos diferentes. Mesmo padrão do "Tá lotado?".
const NaoPassouRow: React.FC<{ cardKey: string; lineNumber: string; stopId: string; subtextClass: string }> = ({
  cardKey, lineNumber, stopId, subtextClass,
}) => {
  useSyncExternalStore(subscribeNaoPassou, getNaoPassouVersion);
  useEffect(() => { ensureNaoPassou(cardKey); }, [cardKey]);
  const [msg, setMsg] = useState<string | null>(null);
  const label = naoPassouLabel(getNaoPassou(cardKey));

  const report = () => {
    if (!canReportNaoPassou(cardKey)) { setMsg('Você já relatou há pouco. Obrigado!'); }
    else {
      markReportedNaoPassou(cardKey);
      void reportNaoPassou(cardKey);
      trackEvent('nao_passou_report', { line: lineNumber, stop: stopId });
      haptic(40);
      setMsg('Obrigado pelo relato!');
    }
    setTimeout(() => setMsg(null), 4000);
  };

  return (
    <div className="flex flex-col items-center gap-2">
      {label && (
        <div className="text-[9px] font-black uppercase tracking-widest text-center flex items-center justify-center gap-1.5 text-orange-400">
          <img src="/alerta.png" alt="" style={{ width: 14, height: 14, objectFit: 'contain' }} />
          <span>{label.reports} relatos de que não passou hoje</span>
        </div>
      )}
      {msg ? (
        <div className="text-[9px] font-black uppercase tracking-widest text-emerald-400">{msg}</div>
      ) : (
        <button
          onClick={e => { e.stopPropagation(); report(); haptic(20); }}
          className={`text-[9px] font-black uppercase tracking-widest underline underline-offset-2 opacity-70 active:opacity-100 flex items-center gap-1.5 ${subtextClass}`}
        >
          <img src="/alerta.png" alt="" style={{ width: 14, height: 14, objectFit: 'contain' }} />
          Ônibus não passou
        </button>
      )}
    </div>
  );
};

export default NaoPassouRow;
