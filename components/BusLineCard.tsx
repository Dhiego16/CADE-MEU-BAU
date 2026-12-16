import React, { memo, useEffect, useState, useSyncExternalStore } from 'react';
import { BusLine, FavoriteItem, ThemeTokens } from '../types';
import { haptic } from '../utils';
import TimeDisplay from './TimeDisplay';
import {
  getPredictionInsight, getPredictionVersion, subscribePredictions, PredictionInsight, bucketFor,
} from '../utils/predictionHistory';
import { classifyPredictionSource, formatSignalAge, PredictionSource } from '../utils/predictionSource';
import {
  getLastLiveAt, getLiveSignalVersion, subscribeLiveSignal, liveSignalKey,
} from '../utils/liveSignal';
import { reportCrowd, CrowdLevel } from '../utils/crowdApi';
import {
  subscribeCrowd, getCrowdVersion, getCrowd, ensureCrowd, crowdLabel, canReportCrowd, markReportedCrowd,
} from '../utils/crowdStore';
import { trackEvent } from '../utils/analytics';
import NaoPassouRow from './NaoPassouRow';
import { temParadasDaLinha } from '../utils/paradasLinha';
import { ShareIcon } from './icons';

const CONF_LABEL = { alta: 'alta', media: 'média', baixa: 'baixa' } as const;
const CONF_DOTS = { alta: 3, media: 2, baixa: 1 } as const;
const TONE_CLASS = {
  late: 'text-yellow-400',
  early: 'text-sky-400',
  ok: 'text-emerald-400',
  learning: '',
} as const;

const PredictionBadge: React.FC<{ insight: PredictionInsight; subtextClass: string }> = ({ insight, subtextClass }) => {
  if (insight.tone === 'learning') {
    return (
      <div className={`text-[8px] font-bold uppercase tracking-widest text-center ${subtextClass} opacity-70`}>
        Aprendendo esta linha… {insight.samples}/{insight.needed} chegadas medidas
      </div>
    );
  }
  const dots = CONF_DOTS[insight.confidence];
  return (
    <div
      className={`text-[9px] font-black uppercase tracking-widest text-center flex items-center justify-center gap-1.5 flex-wrap ${TONE_CLASS[insight.tone]}`}
      title={insight.scope === 'global'
        ? `Baseado em ${insight.samples} chegadas medidas por usuários do app`
        : `Baseado em ${insight.samples} chegadas medidas neste aparelho`}
    >
      <span>{insight.label}</span>
      <span className={`${subtextClass} font-bold`}>
        · confiança {CONF_LABEL[insight.confidence]} {'●'.repeat(dots)}{'○'.repeat(3 - dots)}
      </span>
    </div>
  );
};

const CROWD_TEXT = {
  vazio: { text: 'Costuma estar vazio nesse horário', cls: 'text-emerald-400' },
  cheio: { text: 'Costuma estar cheio nesse horário', cls: 'text-yellow-400' },
  lotado: { text: 'Costuma estar lotado nesse horário', cls: 'text-red-400' },
} as const;

const CROWD_OPTIONS: Array<{ level: CrowdLevel; label: string; dot: string }> = [
  { level: 1, label: 'Vazio', dot: 'bg-emerald-500' },
  { level: 2, label: 'Cheio', dot: 'bg-yellow-400' },
  { level: 3, label: 'Lotado', dot: 'bg-red-500' },
];

// ── Selo "ao vivo" vs "programado" ──────────────────────────────────────────
// A contagem da RMTC pode ser tempo real (veículo transmitindo) ou só o
// horário da tabela. O selo diz qual é; quando é programado, mostra há
// quanto tempo não há sinal do veículo. Sem saber se há veículo ao vivo,
// volta o comportamento antigo (Online/Offline pelo "APROX").
const SourceBadge: React.FC<{ source: PredictionSource; lastLiveAt: number | null; subtextClass: string }> = ({
  source, lastLiveAt, subtextClass,
}) => {
  if (source === 'live') {
    return (
      <div className="text-[9px] font-bold uppercase tracking-widest flex items-center gap-1 text-emerald-400">
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
        Ao vivo
      </div>
    );
  }
  if (source === 'scheduled') {
    const age = formatSignalAge(lastLiveAt);
    return (
      <div className={`text-[9px] font-bold uppercase tracking-widest flex items-center gap-1 ${subtextClass}`}>
        <span className="w-1.5 h-1.5 rounded-full bg-slate-500" />
        Programado{age ? ` · ${age}` : ' · sem sinal do veículo'}
      </div>
    );
  }
  return null;
};

// "Tá lotado?": mostra o que a comunidade costuma relatar e deixa você relatar em 2 toques.
const CrowdRow: React.FC<{ cardKey: string; lineNumber: string; stopId: string; subtextClass: string }> = ({
  cardKey, lineNumber, stopId, subtextClass,
}) => {
  useSyncExternalStore(subscribeCrowd, getCrowdVersion);
  useEffect(() => { ensureCrowd(cardKey); }, [cardKey]);
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const label = crowdLabel(getCrowd(cardKey));

  const report = (level: CrowdLevel) => {
    setOpen(false);
    if (!canReportCrowd(cardKey)) { setMsg('Você já relatou há pouco. Obrigado!'); }
    else {
      markReportedCrowd(cardKey);
      void reportCrowd(cardKey, level, bucketFor());
      trackEvent('lotacao_report', { line: lineNumber, stop: stopId, nivel: level });
      haptic(40);
      setMsg('Obrigado pelo relato!');
    }
    setTimeout(() => setMsg(null), 4000);
  };

  return (
    <div className="flex flex-col items-center gap-2">
      {label && (
        <div className={`text-[9px] font-black uppercase tracking-widest text-center flex items-center justify-center gap-1.5 ${CROWD_TEXT[label.level].cls}`}>
          <img src="/pessoas.svg" alt="" style={{width:14, height:14, objectFit:'contain'}} />
          <span>{CROWD_TEXT[label.level].text}</span>
          <span className={`${subtextClass} font-bold`}> · {label.reports} relatos</span>
        </div>
      )}
      {msg && <div className="text-[9px] font-black uppercase tracking-widest text-emerald-400">{msg}</div>}
      {!msg && !open && (
        <button
          onClick={e => { e.stopPropagation(); setOpen(true); haptic(20); }}
          className={`text-[9px] font-black uppercase tracking-widest underline underline-offset-2 opacity-70 active:opacity-100 flex items-center gap-1.5 ${subtextClass}`}
        >
          <img src="/pessoas.svg" alt="" style={{width:14, height:14, objectFit:'contain'}} />
          Relatar lotação
        </button>
      )}
      {open && (
        <div className="flex items-center gap-2 flex-wrap justify-center">
          {CROWD_OPTIONS.map(o => (
            <button
              key={o.level}
              onClick={e => { e.stopPropagation(); report(o.level); }}
              className="border border-white/15 bg-white/5 rounded-full px-3 py-1.5 text-[10px] font-black active:scale-95 transition-transform flex items-center gap-1.5"
            >
              <span className={`inline-block w-2.5 h-2.5 rounded-full ${o.dot}`} />
              {o.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

export interface BusLineCardProps {
  line: BusLine;
  isRemoving?: boolean;
  staggerIndex?: number;
  stopId: string;
  favorites: FavoriteItem[];
  activeAlerts: Record<string, number>;
  lightTheme: boolean;
  theme: ThemeTokens;
  onToggleFavorite: (line: BusLine) => void;
  onStartLongPress: (key: string, nickname?: string) => void;
  onCancelLongPress: () => void;
  onRemoveAlert: (key: string) => void;
  onShowAlertModal: (key: string) => void;
  onShare: (stopId: string, lineNumber: string) => void;
  onStartTrip?: (line: BusLine) => void;
  /** Abre a aba Mapa com os marcadores das paradas conhecidas da linha. */
  onVerParadasLinha?: (line: BusLine) => void;
  /** true = veículo da linha transmitindo agora; false = sem veículo ao vivo; null/undefined = ainda sem saber. */
  isLive?: boolean | null;
}

const BusLineCard = memo(({
  line, isRemoving = false, staggerIndex = 0,
  stopId, favorites, activeAlerts, lightTheme: _lightTheme, theme,
  onToggleFavorite, onStartLongPress, onCancelLongPress,
  onRemoveAlert, onShowAlertModal, onShare, onStartTrip, onVerParadasLinha, isLive = null,
}: BusLineCardProps) => {
  const sId = line.stopSource ?? stopId;
  const key = `${sId}::${line.number}`;
  const isFav = favorites.some(f => f.stopId === sId && f.lineNumber === line.number);
  const favItem = favorites.find(f => f.stopId === sId && f.lineNumber === line.number);
  useSyncExternalStore(subscribePredictions, getPredictionVersion);
  const insight = getPredictionInsight(key);
  useSyncExternalStore(subscribeLiveSignal, getLiveSignalVersion);
  const source = classifyPredictionSource(line.nextArrival, isLive);
  const lastLiveAt = source === 'scheduled' ? getLastLiveAt(liveSignalKey(sId, line.number)) : null;

  return (
    <div
      className={`${theme.card} border p-5 rounded-[2.5rem] flex flex-col gap-4 shadow-xl active:scale-[0.98]`}
      style={{
        opacity: isRemoving ? 0 : 1,
        transform: isRemoving ? 'scale(0.92) translateY(-8px)' : undefined,
        transition: 'opacity 0.35s ease, transform 0.35s ease',
        animationDelay: `${staggerIndex * 60}ms`,
      }}
      onTouchStart={() => isFav && onStartLongPress(key, favItem?.nickname)}
      onTouchEnd={onCancelLongPress}
      onTouchMove={onCancelLongPress}
      onMouseDown={() => isFav && onStartLongPress(key, favItem?.nickname)}
      onMouseUp={onCancelLongPress}
      onMouseLeave={onCancelLongPress}
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4 min-w-0">
          <div className="text-4xl font-black text-yellow-400 italic w-24 shrink-0 text-center leading-none tracking-tighter drop-shadow-[0_2px_10px_rgba(251,191,36,0.2)]">
            {line.number}
          </div>
          <div className="min-w-0 flex flex-col justify-center">
            {favItem?.nickname && (
              <span className="text-[9px] font-black text-yellow-400 uppercase tracking-widest mb-0.5 flex items-center gap-1">
                <img src="/editar.png" alt="" style={{width:14, height:14, objectFit:"contain"}} /> {favItem.nickname}
              </span>
            )}
            <div className="mb-1 pr-2 min-w-0 flex flex-col">
              <span className={`text-[9px] font-bold ${theme.subtext} uppercase tracking-widest`}>INDO PARA:</span>
              <span className={`font-black text-[13px] uppercase ${theme.destText} leading-tight break-words`}>{line.destination}</span>
            </div>
            {line.stopSource && (
              <div className={`text-[8px] font-bold ${theme.stopBadge} uppercase tracking-widest mb-1 flex items-center gap-1`}>
                <img src="/localizacao.png" alt="" style={{width:12, height:12, objectFit:"contain"}} /> <span>PONTO {line.stopSource}</span>
              </div>
            )}
            {source === 'unknown' ? (
              <div className={`text-[9px] font-bold uppercase tracking-widest flex items-center gap-1 ${theme.subtext}`}>
                <span className={`w-1.5 h-1.5 rounded-full ${line.nextArrival?.toLowerCase().includes('aprox') ? 'bg-red-500' : 'bg-emerald-500'}`} />
                {line.nextArrival?.toLowerCase().includes('aprox') ? 'Offline' : 'Online agora'}
              </div>
            ) : (
              <SourceBadge source={source} lastLiveAt={lastLiveAt} subtextClass={theme.subtext} />
            )}
          </div>
        </div>
        <div className="flex flex-col items-center gap-2 shrink-0">
          <button
            onClick={e => { e.stopPropagation(); onToggleFavorite(line); }}
            className="transition-all duration-200 active:scale-150 p-2"
            data-favorite-button
            data-favorite-key={key}
            aria-label={isFav ? `Desfavoritar linha ${line.number}` : `Favoritar linha ${line.number}`}
            title={isFav ? 'Remover dos favoritos' : 'Favoritar linha'}
          >
            <img
              src={isFav ? '/favorito.png' : '/no_favorito.png'}
              alt="Favorito"
              style={{width:28, height:28, objectFit:'contain', opacity: isFav ? 1 : 0.4}}
            />
          </button>
          <button
            onClick={e => {
              e.stopPropagation();
              if (activeAlerts[key]) { onRemoveAlert(key); }
              else { onShowAlertModal(key); }
              haptic(30);
            }}
            className="p-1.5 transition-all active:scale-125"
            title={activeAlerts[key] ? `Alerta: ${activeAlerts[key]} min — toque para remover` : 'Criar alerta'}
          >
            <img
              src={activeAlerts[key] ? '/alert_on.png' : '/alert_off.png'}
              alt="Alerta"
              style={{width:24, height:24, objectFit:'contain', opacity: activeAlerts[key] ? 1 : 0.4}}
            />
          </button>
          <button
            onClick={e => { e.stopPropagation(); onShare(sId, line.number); haptic(30); }}
            className="p-1.5 transition-all active:scale-125"
            aria-label="Compartilhar linha"
          >
            <ShareIcon size={24} color="#facc15" style={{ opacity: 0.5 }} />
          </button>
{onStartTrip && (
  <button
    onClick={e => { e.stopPropagation(); onStartTrip(line); haptic(40); }}
    className="p-1.5 transition-all active:scale-125"
    title="Iniciar modo viagem"
  >
    <img src="/localizacao.png" alt="Viagem" style={{width:24, height:24, objectFit:'contain', opacity:0.5}} />
  </button>
)}
        </div>
      </div>
      <div className="flex gap-2">
        <div className={`flex-1 ${theme.timeCard1} rounded-[1.5rem] p-4 border flex flex-col items-center justify-center min-h-[95px]`}>
          <span className={`block text-[8px] font-black ${theme.subtext} uppercase tracking-widest mb-2`}>Chega em:</span>
          <TimeDisplay timeStr={line.nextArrival ?? 'SEM PREVISÃO'} isNext={true} />
        </div>
        <div className={`flex-1 ${theme.timeCard2} rounded-[1.5rem] p-4 border flex flex-col items-center justify-center min-h-[95px] opacity-90`}>
          <span className={`block text-[8px] font-black ${theme.subtext} uppercase tracking-widest mb-2`}>Próximo em:</span>
          <TimeDisplay timeStr={line.subsequentArrival ?? 'SEM PREVISÃO'} isNext={false} />
        </div>
      </div>
      {insight && <PredictionBadge insight={insight} subtextClass={theme.subtext} />}
      {onVerParadasLinha && temParadasDaLinha(line.number) && (
        <button
          onClick={e => { e.stopPropagation(); haptic(40); onVerParadasLinha(line); }}
          className="self-center flex items-center gap-2 border border-yellow-400/30 bg-yellow-400/10 text-yellow-400 rounded-full px-4 py-2 text-[10px] font-black uppercase tracking-widest active:scale-95 transition-transform"
        >
          <img src="/mapa.png" alt="" style={{ width: 16, height: 16, objectFit: 'contain' }} />
          Ver paradas no mapa
        </button>
      )}
      <CrowdRow cardKey={key} lineNumber={line.number} stopId={sId} subtextClass={theme.subtext} />
      <NaoPassouRow cardKey={key} lineNumber={line.number} stopId={sId} subtextClass={theme.subtext} />
    </div>
  );
});

export default BusLineCard;
