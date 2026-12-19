import React, { useState } from 'react';
import { BusLine, RoutineItem, ThemeTokens } from '../../types';
import { haptic } from '../../utils';
import { ehAppNativo } from '../../utils/permissaoNotificacao';
import BusLineCard from '../BusLineCard';
import SkeletonCard from '../SkeletonCard';
import MiniMap from '../MiniMap';
import { BusLineCardProps } from '../BusLineCard';
import { NearbyStop } from '../../hooks/useNearbyStops';
import StopSearchAutocomplete from '../StopSearchAutocomplete';
import RoutineCard from '../RoutineCard';
import { DepartureStatus } from '../../hooks/useRoutineTracking';
import SaldoBaixoAviso from '../SaldoBaixoAviso';
import SitpassLembreteBusca from '../SitpassLembreteBusca';
import UpdatedAgo from '../UpdatedAgo';
import VanishedBusCard from '../VanishedBusCard';
import ProblemLinesPanel from '../ProblemLinesPanel';
import NatalDoBemPanel from '../NatalDoBemPanel';
import SugerirPonto from '../SugerirPonto';
import { VanishedBus } from '../../utils/vanishedBuses';
import { chaveAvisoPontoNaoCadastrado } from '../../utils/centroMapa';
import { BanIcon, ChatIcon, CompassIcon, PinIcon, SearchIcon, SignalIcon } from '../icons';

interface MiniMapConfig {
  key: string;
  lineNumber: string;
  stopLat: number;
  stopLng: number;
  stopNome: string;
  stopId?: string;
  stopConhecido?: boolean;
  destination: string;
}

interface RoutineTrackingProps {
  nextArrival?: string;
  subsequentArrival?: string;
  destination?: string;
  isLoading: boolean;
  walkingMinutes: number | null;
  departureStatus: DepartureStatus;
  locationDenied: boolean;
  refreshWalking: () => void;
}

interface SearchTabProps {
  activeRoutine: RoutineItem | null;
  routineTracking: RoutineTrackingProps;
  onStartRoutineTrip: (line: BusLine) => void;
  stopId: string;
  lineFilter: string;
  destFilter: string;
  busLines: BusLine[];
  displayedBusLines: BusLine[];
  /** Previsões que sumiram do feed antes do horário (provavelmente não vão passar). */
  vanishedLines: VanishedBus[];
  isLoading: boolean;
  errorMsg: string | null;
  updatedAt: number | null;
  searchHistory: string[];
  liveLineMap: Record<string, boolean>;
  activeMiniMap: MiniMapConfig | null;
  miniMapRefreshKey: number;
  lightTheme: boolean;
  theme: ThemeTokens;
  cardProps: Omit<BusLineCardProps, 'line' | 'staggerIndex'>;
  parseTime: (t?: string) => number;
  getStopCoords: (id: string) => { lat: number; lng: number; nome: string; id: string; conhecido?: boolean };
  selectedStop: { id: string; nome: string } | null;
  nearbyStops: NearbyStop[];
  locationStatus: 'idle' | 'loading' | 'granted' | 'denied' | 'unavailable';
  favoritoSaldo: {
    tipo_saldo: 'monetario' | 'viagens';
    saldo?: string;
    saldo_formatado: string;
    viagens_restantes?: number;
  } | null;
  onStopIdChange: (val: string) => void;
  onLineFilterChange: (val: string) => void;
  onDestFilterChange: (val: string) => void;
  onSearch: () => void;
  onReplayTour?: () => void;
  /** Busca ao vivo de uma linha especial (ex.: Natal do Bem) num ponto confirmado. */
  onNatalDoBemSearch?: (stopId: string, linha: string) => void;
  onHistorySearch: (id: string) => void;
  onNearbyStopSearch: (id: string) => void;
  onRequestLocation: () => void;
  onToggleMiniMap: (config: MiniMapConfig) => void;
  onCloseMiniMap: () => void;
  /** Já conectou no Portal do Bilhete Único neste aparelho. */
  sitpassConectado: boolean;
  /** Já tem cartão SitPass salvo/favorito no app. */
  sitpassTemCartaoSalvo: boolean;
  /** Leva direto pra aba SitPass (balão de lembrete do saldo). */
  onVerSaldoSitpass: () => void;
}

// ── Card de ponto próximo ─────────────────────────────────────────────────────
const NearbyStopCard: React.FC<{
  stop: NearbyStop;
  theme: ThemeTokens;
  light: boolean;
  onPress: () => void;
}> = ({ stop, theme, light, onPress }) => (
  <button
    onClick={onPress}
    className={`${theme.card} border rounded-2xl px-4 py-3 flex items-center gap-3 w-full active:scale-95 transition-all hover:border-yellow-400/50`}
    style={{ animation: 'staggerIn 0.3s ease-out both' }}
  >
    <div className="shrink-0 w-10 h-10 rounded-xl bg-yellow-400/10 border border-yellow-400/20 flex items-center justify-center">
      <img src="/ponto.png" alt="" style={{ width: 20, height: 20, objectFit: 'contain' }} />
    </div>
    <div className="flex-1 min-w-0 text-left">
      <p className={`text-[9px] font-black uppercase tracking-widest ${theme.subtext} mb-0.5`}>
        Ponto {stop.id}
      </p>
      <p className={`font-black text-[12px] truncate ${theme.destText}`}>
        {stop.nome.replace(/\s*\(\d+\)$/, '')}
      </p>
    </div>
    <div className="shrink-0 text-right">
      <p className="font-black text-sm text-emerald-400">
        ~{stop.walkingMinutes} min
      </p>
      <p className={`text-[8px] font-bold ${theme.subtext}`}>
        {stop.distanceM < 1000
          ? `${Math.round(stop.distanceM)}m`
          : `${(stop.distanceM / 1000).toFixed(1)}km`}
      </p>
    </div>
  </button>
);

const SearchTab: React.FC<SearchTabProps> = ({
  activeRoutine, routineTracking, onStartRoutineTrip,
  stopId, lineFilter, destFilter,
  busLines, displayedBusLines, vanishedLines, isLoading, errorMsg, updatedAt,
  searchHistory, liveLineMap, activeMiniMap, miniMapRefreshKey,
  lightTheme, theme, cardProps, parseTime, getStopCoords, selectedStop,
  nearbyStops, locationStatus, favoritoSaldo,
  onStopIdChange, onLineFilterChange, onDestFilterChange,
  onSearch, onReplayTour, onNatalDoBemSearch, onHistorySearch, onNearbyStopSearch, onRequestLocation,
  onToggleMiniMap, onCloseMiniMap,
  sitpassConectado, sitpassTemCartaoSalvo, onVerSaldoSitpass,
}) => {
  const handleKeyDown = (e: React.KeyboardEvent) => { if (e.key === 'Enter') onSearch(); };

  const showNearbySection = busLines.length === 0 && !isLoading && !errorMsg;

  // Busca ativa: resultado na tela, busca carregando ou erro de busca.
  // Enquanto houver, a barrinha do Natal do Bem some por completo.
  const buscaAtiva = busLines.length > 0 || isLoading || !!errorMsg;

  // Sumidos deste ponto (e do filtro de destino, quando ativo).
  const currentStop = (selectedStop?.id ?? stopId).padStart(5, '0');
  const destQ = destFilter.trim().toUpperCase();
  const visibleVanished = vanishedLines.filter(v =>
    v.stopSource.padStart(5, '0') === currentStop &&
    (!destQ || v.destination.toUpperCase().includes(destQ) || v.number.toUpperCase().includes(destQ)),
  );

  // Aviso de saldo baixo: aparece ao abrir direto num trajeto favorito ou
  // assim que uma busca de horário traz resultados.
  const mostrarAvisoSaldo = !!activeRoutine || (!isLoading && displayedBusLines.length > 0);

  // Convite para cadastrar o ponto pesquisado quando ele ainda não está
  // na base (mesmo aviso do mapa ao vivo, agora também na busca): vale
  // quando a RMTC devolve horários ou quando o ponto existe mas está sem
  // ônibus agora. Ponto cadastrado, inexistente ou busca em andamento
  // não mostram nada, e fechar não repete na sessão para o mesmo ponto
  // (mesma chave do aviso do ao vivo: fechar num lugar silencia o outro).
  const [avisoPontoFechadoId, setAvisoPontoFechadoId] = useState<string | null>(null);
  const pontoBuscadoBruto = isLoading
    ? null
    : (busLines[0]?.stopSource ?? (errorMsg === 'no_buses' ? stopId : null));
  const pontoBuscadoDigitos = (pontoBuscadoBruto ?? '').replace(/\D/g, '');
  const pontoBuscadoId = pontoBuscadoDigitos.length >= 4 && pontoBuscadoDigitos.length <= 5
    ? pontoBuscadoDigitos.padStart(5, '0')
    : null;
  const pontoBuscadoNaoCadastrado = !!pontoBuscadoId
    && getStopCoords(pontoBuscadoId).conhecido === false;
  const avisoPontoJaFechado = !!pontoBuscadoId && (
    avisoPontoFechadoId === pontoBuscadoId
    || (() => {
      try { return sessionStorage.getItem(chaveAvisoPontoNaoCadastrado(pontoBuscadoId)) === '1'; }
      catch { return false; }
    })()
  );
  const fecharAvisoPonto = () => {
    if (!pontoBuscadoId) return;
    setAvisoPontoFechadoId(pontoBuscadoId);
    try { sessionStorage.setItem(chaveAvisoPontoNaoCadastrado(pontoBuscadoId), '1'); }
    catch { /* sessão sem storage */ }
  };

  const errors: Record<string, { icon: string; title: string; desc: string; color: string }> = {
    offline:      { icon: '/informacao.png', title: 'Sem conexão',         desc: 'Verifique sua internet e tente novamente.',               color: 'border-slate-500/30 text-slate-400 bg-slate-500/10' },
    not_found:    { icon: '/ponto.png',        title: 'Ponto não encontrado', desc: `O ponto "${stopId}" não existe ou está inativo.`,         color: 'border-yellow-500/30 text-yellow-400 bg-yellow-500/10' },
    no_buses:     { icon: '/relogio.svg',    title: 'Sem ônibus agora',     desc: `Nenhum ônibus previsto para o ponto "${stopId}" neste momento — pode ser fora do horário de operação. Tente novamente mais tarde.`, color: 'border-yellow-500/30 text-yellow-400 bg-yellow-500/10' },
    layout_unknown: { icon: '/alerta.png',   title: 'Horários desatualizados', desc: 'A fonte dos horários mudou o formato e não conseguimos ler as previsões agora. Tente novamente em alguns minutos.', color: 'border-orange-500/30 text-orange-400 bg-orange-500/10' },
    no_lines:     { icon: '/onibus.svg', title: 'Linha não opera aqui', desc: `A linha "${lineFilter}" não para neste ponto agora.`, color: 'border-orange-500/30 text-orange-400 bg-orange-500/10' },
    invalid_stop: { icon: '/alerta.png',    title: 'Número inválido',      desc: 'Digite um número de ponto válido. Ex: 31700',             color: 'border-red-500/30 text-red-400 bg-red-500/10' },
  };

  return (
    <div className="page-enter space-y-5">
      {/* ── Aviso de saldo baixo (cartão SitPass favorito) ────────────────── */}
      {mostrarAvisoSaldo && <SaldoBaixoAviso favoritoSaldo={favoritoSaldo} theme={theme} />}

      {/* ── Trajeto ativo ──────────────────────────────────────────────────── */}
      {activeRoutine && (
        <RoutineCard
          routine={activeRoutine}
          theme={theme}
          lightTheme={lightTheme}
          nextArrival={routineTracking.nextArrival}
          subsequentArrival={routineTracking.subsequentArrival}
          destination={routineTracking.destination}
          isLoading={routineTracking.isLoading}
          walkingMinutes={routineTracking.walkingMinutes}
          departureStatus={routineTracking.departureStatus}
          locationDenied={routineTracking.locationDenied}
          onRefreshWalking={routineTracking.refreshWalking}
          onStartTrip={onStartRoutineTrip}
        />
      )}

      {/* Search form */}
      <div data-tour="search-field" className={`${theme.inputWrap} border p-5 rounded-[2.5rem] shadow-2xl space-y-4`}>
  <div className="flex gap-2">
    <div className="flex-[3] relative">
      <span className={`absolute left-4 top-2 text-[8px] font-black ${theme.subtext} uppercase pointer-events-none`}>
        Número do Ponto
      </span>
      <input
        type="text"
        inputMode="numeric"
        placeholder="Ex: 31700"
        value={stopId}
        onChange={e => onStopIdChange(e.target.value)}
        onKeyDown={handleKeyDown}
        className={`w-full ${theme.input} border rounded-2xl px-4 pt-6 pb-3 font-black outline-none focus:border-yellow-400 transition-all placeholder:text-slate-700 text-xl`}
      />
    </div>
    <div className="flex-[2] relative">
      <span className={`absolute left-0 top-2 text-[8px] font-black ${theme.subtext} uppercase text-center w-full pointer-events-none`}>
        Linha (OPCIONAL)
      </span>
      <input
        type="text"
        placeholder="Ex: 327"
        value={lineFilter}
        onChange={e => onLineFilterChange(e.target.value)}
        onKeyDown={handleKeyDown}
        className={`w-full ${theme.input} border rounded-2xl px-4 pt-6 pb-3 font-black outline-none focus:border-yellow-400 transition-all placeholder:text-slate-700 text-xl text-center`}
      />
    </div>
  </div>

  {/* ── Busca por nome ─────────────────────────────────────────────── */}
  <div className={`border-t pt-3 ${lightTheme ? 'border-gray-100' : 'border-white/5'}`}>
    <span className={`block text-[8px] font-black ${theme.subtext} uppercase tracking-widest mb-2 px-1`}>
      Ou buscar por nome
    </span>
    <StopSearchAutocomplete
      theme={theme}
      lightTheme={lightTheme}
      onSelectStop={(id) => {
        onStopIdChange(id);
        onLineFilterChange('');
        onSearch();
      }}
    />
  </div>

        {busLines.length > 0 && (
          <div className="relative">
            <span className={`absolute left-4 top-2 text-[8px] font-black ${theme.subtext} uppercase pointer-events-none`}>
              Filtrar destino
            </span>
            <input
              type="text"
              placeholder="Ex: Terminal, Centro..."
              value={destFilter}
              onChange={e => onDestFilterChange(e.target.value)}
              className={`w-full ${theme.input} border rounded-2xl px-4 pt-6 pb-3 font-black outline-none focus:border-yellow-400 transition-all placeholder:text-slate-700 text-sm`}
            />
            {destFilter && (
              <button onClick={() => onDestFilterChange('')} className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-500 text-lg">×</button>
            )}
          </div>
        )}

        <button
          onClick={onSearch}
          disabled={isLoading}
          className="w-full bg-yellow-400 text-black py-5 rounded-2xl font-black btn-active uppercase text-sm tracking-[0.2em] shadow-[0_10px_30px_rgba(251,191,36,0.3)] disabled:opacity-50 transition-all"
        >
          {isLoading ? 'Rastreando...' : 'Localizar Baú'}
        </button>

        {searchHistory.length > 0 && busLines.length === 0 && !isLoading && (
          <div>
            <p className={`text-[8px] font-black ${theme.subtext} uppercase tracking-widest mb-2 px-1`}>
              Buscas Recentes
            </p>
            <div className="flex flex-wrap gap-2">
              {searchHistory.map(h => (
                <button
                  key={h}
                  onClick={() => { onHistorySearch(h); haptic(30); }}
                  className={`${theme.historyBtn} border text-xs font-black px-3 py-2 rounded-xl active:scale-95 transition-transform tracking-wider inline-flex items-center gap-1.5`}
                >
                  <PinIcon size={11} /> {h}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* ── Sugerir um ponto (contribuição da comunidade) ─────────────────── */}
      {/* Logo abaixo da busca/buscas recentes, acima do Natal do Bem e dos
          pontos próximos: visível na tela inicial sem rolar. Some com busca
          ativa para não competir com os resultados. */}
      {!buscaAtiva && <SugerirPonto theme={theme} lightTheme={lightTheme} />}

      {/* ── Linhas com problema hoje (só aparece quando há relatos) ─────── */}
      <ProblemLinesPanel theme={theme} />

      {/* ── Natal do Bem (só a barrinha; some com busca ativa) ─────────── */}
      <NatalDoBemPanel theme={theme} onVerHorarios={onNatalDoBemSearch} buscaAtiva={buscaAtiva} />

      {/* ── Seção de pontos próximos ────────────────────────────────────────── */}
      {showNearbySection && (
        <div className="space-y-3">
          <div className="flex items-center justify-between px-1">
            <p className={`text-[10px] font-black uppercase tracking-widest ${theme.subtext} flex items-center gap-2`}>
              <CompassIcon size={12} /> Pontos próximos
            </p>
            {locationStatus === 'granted' && nearbyStops.length > 0 && (
              <span className="text-[8px] font-black text-emerald-400 uppercase tracking-widest">
                GPS ativo
              </span>
            )}
          </div>

          {/* Idle — nunca pediu permissão */}
          {locationStatus === 'idle' && (
            <button
              onClick={() => { onRequestLocation(); haptic(30); }}
              className={`w-full ${theme.card} border rounded-2xl px-4 py-4 flex items-center gap-3 active:scale-95 transition-all hover:border-yellow-400/50`}
            >
              <div className="w-10 h-10 rounded-xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center shrink-0 text-blue-400">
                <SignalIcon size={18} />
              </div>
              <div className="flex-1 text-left">
                <p className="font-black text-[11px] text-blue-400 uppercase tracking-widest">
                  Usar minha localização
                </p>
                <p className={`text-[9px] font-bold mt-0.5 ${theme.subtext}`}>
                  Encontrar pontos de ônibus próximos a você
                </p>
              </div>
              <span className="text-blue-400 font-black text-lg shrink-0">›</span>
            </button>
          )}

          {/* Loading GPS */}
          {locationStatus === 'loading' && (
            <div className={`${theme.card} border rounded-2xl px-4 py-4 flex items-center gap-3`}>
              <div className="w-5 h-5 border-2 border-blue-400 border-t-transparent rounded-full animate-spin shrink-0" />
              <p className={`text-[10px] font-black uppercase tracking-widest ${theme.subtext}`}>
                Buscando sua localização...
              </p>
            </div>
          )}

          {/* Negado */}
          {locationStatus === 'denied' && (
            <div className={`${theme.card} border border-red-500/20 rounded-2xl px-4 py-4 flex items-start gap-3`}>
              <span className="shrink-0 mt-0.5 text-red-400 flex items-center"><BanIcon size={20} /></span>
              <div>
                <p className="font-black text-[11px] text-red-400 uppercase tracking-widest">
                  Localização bloqueada
                </p>
                <p className={`text-[9px] font-bold mt-1 ${theme.subtext} leading-relaxed`}>
                  {ehAppNativo()
                    ? 'Ative a permissão de localização em Configurações do celular > Apps > Cadê Meu Baú > Permissões para ver os pontos próximos.'
                    : 'Ative a permissão de localização nas configurações do navegador para ver os pontos próximos.'}
                </p>
              </div>
            </div>
          )}

          {/* Indisponível */}
          {locationStatus === 'unavailable' && (
            <div className={`${theme.card} border rounded-2xl px-4 py-3`}>
              <p className={`text-[10px] font-black uppercase tracking-widest ${theme.subtext}`}>
                GPS não disponível neste dispositivo
              </p>
            </div>
          )}

          {/* Pontos encontrados */}
          {locationStatus === 'granted' && nearbyStops.length > 0 && (
            <div className="space-y-2">
              {nearbyStops.map(stop => (
                <NearbyStopCard
                  key={stop.id}
                  stop={stop}
                  theme={theme}
                  light={lightTheme}
                  onPress={() => { onNearbyStopSearch(stop.id); haptic(40); }}
                />
              ))}
            </div>
          )}

          {/* GPS ativo mas nenhum ponto próximo */}
          {locationStatus === 'granted' && nearbyStops.length === 0 && (
            <div className={`${theme.card} border rounded-2xl px-4 py-4 flex items-start gap-3`}>
              <span className="shrink-0 text-yellow-400 flex items-center"><SearchIcon size={20} /></span>
              <div>
                <p className="font-black text-[11px] text-yellow-400 uppercase tracking-widest">
                  Nenhum ponto próximo
                </p>
                <p className={`text-[9px] font-bold mt-1 ${theme.subtext} leading-relaxed`}>
                  Não encontramos pontos num raio de 2km. Digite o número do ponto manualmente.
                </p>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Error */}
      {errorMsg && (() => {
        const e = errors[errorMsg] ?? errors['offline'];
        return (
          <div className={`border p-4 rounded-2xl flex items-start gap-3 ${e.color}`}>
            {e.icon.startsWith('/') ? (
              <img src={e.icon} alt="" style={{ width: 28, height: 28, objectFit: 'contain', flexShrink: 0 }} />
            ) : (
              <span style={{ fontSize: 24, flexShrink: 0, lineHeight: 1 }}>{e.icon}</span>
            )}
            <div>
              <p className="font-black text-[11px] uppercase tracking-widest">{e.title}</p>
              <p className="text-[9px] font-bold mt-1 opacity-80 leading-relaxed">{e.desc}</p>
              {errorMsg === 'offline' && (
                <button onClick={onSearch} className="mt-2 text-[9px] font-black uppercase tracking-widest underline opacity-70">
                  Tentar novamente →
                </button>
              )}
            </div>
          </div>
        );
      })()}

      {/* Skeletons */}
      {isLoading && [0, 1, 2].map(i => (
        <div key={i} className="stagger-card" style={{ animationDelay: `${i * 80}ms` }}>
          <SkeletonCard light={lightTheme} />
        </div>
      ))}

      {!isLoading && busLines.length > 0 && (
        <UpdatedAgo updatedAt={updatedAt} theme={theme} failing={errorMsg === 'offline'} />
      )}

      {/* Lembrete do saldo SitPass: só com resultados e sem cartão salvo */}
      <SitpassLembreteBusca
        temResultados={!isLoading && displayedBusLines.length > 0}
        conectadoPortal={sitpassConectado}
        temCartaoSalvo={sitpassTemCartaoSalvo}
        theme={theme}
        onVerSaldo={onVerSaldoSitpass}
      />

      {/* Convite: ponto pesquisado ainda não cadastrado na base */}
      {pontoBuscadoNaoCadastrado && !avisoPontoJaFechado && pontoBuscadoId && (
        <div className="flex items-center gap-2 px-4 py-3 rounded-2xl border border-yellow-400/30 bg-yellow-400/10">
          <img src="/ponto.png" alt="" style={{ width: 20, height: 20, objectFit: 'contain' }} className="shrink-0" />
          <p className={`flex-1 text-[10px] font-bold leading-relaxed ${theme.subtext}`}>
            O ponto {pontoBuscadoId} ainda não está cadastrado no app.
            Quer ajudar a cadastrar? Assim ele aparece no mapa e nos
            pontos próximos.
          </p>
          <SugerirPonto
            theme={theme}
            lightTheme={lightTheme}
            numeroInicial={pontoBuscadoId}
            compacto
          />
          <button
            onClick={fecharAvisoPonto}
            className="p-1 active:scale-95 transition-transform shrink-0"
            aria-label="Fechar aviso de ponto não cadastrado"
          >
            <img src="/fechar.png" alt="Fechar" style={{ width: 14, height: 14, objectFit: 'contain', opacity: 0.6 }} />
          </button>
        </div>
      )}

      {/* Lines */}
      {!isLoading && (
        <div className="space-y-3">
          {displayedBusLines.map((line, i) => {
            const sId = (selectedStop?.id ?? line.stopSource ?? stopId).padStart(5, '0');
            const miniKey = `${line.number}-${sId}`;
            const stopCoords = getStopCoords(sId);
            const isActive = activeMiniMap?.key === miniKey;
            const isUrgent = parseTime(line.nextArrival) <= 2;

            return (
              <div key={line.id} className="stagger-card" style={{ animationDelay: `${i * 60}ms` }}>
                <div className={isUrgent ? 'urgent-card rounded-[2.5rem]' : ''}>
                  <BusLineCard line={line} staggerIndex={i} isLive={liveLineMap[line.number] ?? null} {...cardProps} />
                </div>

                {liveLineMap[line.number] && (
                  <button
                    onClick={() => {
                      haptic(40);
                      onToggleMiniMap({
                        key: miniKey,
                        lineNumber: line.number,
                        stopLat: stopCoords.lat,
                        stopLng: stopCoords.lng,
                        stopNome: selectedStop?.nome ?? stopCoords.nome ?? `Ponto ${sId}`,
                        stopId: sId,
                        stopConhecido: stopCoords.conhecido !== false,
                        destination: line.destination,
                      });
                    }}
                    className={`w-full mt-1 py-2.5 rounded-2xl font-black text-[10px] uppercase tracking-widest flex items-center justify-center gap-2 active:scale-95 transition-all ${isActive ? 'bg-blue-700 text-white' : 'bg-blue-600/15 text-blue-400 border border-blue-500/30'}`}
                  >
                    <img src="/onibus.svg" alt="" style={{ width: 16, height: 16, objectFit: 'contain' }} />
                    {isActive ? 'Fechar mapa ao vivo' : `Ver linha ${line.number} ao vivo`}
                    {!isActive && <span className="w-1.5 h-1.5 rounded-full bg-green-400 animate-pulse" />}
                  </button>
                )}

                {isActive && activeMiniMap && (
                  <MiniMap
                    key={activeMiniMap.key}
                    stopLat={activeMiniMap.stopLat}
                    stopLng={activeMiniMap.stopLng}
                    stopNome={activeMiniMap.stopNome}
                    stopId={activeMiniMap.stopId}
                    stopConhecido={activeMiniMap.stopConhecido}
                    lineNumber={activeMiniMap.lineNumber}
                    destination={activeMiniMap.destination}
                    refreshKey={miniMapRefreshKey}
                    onClose={onCloseMiniMap}
                    theme={theme}
                    lightTheme={lightTheme}
                  />
                )}
              </div>
            );
          })}

          {busLines.length > 0 && displayedBusLines.length === 0 && destFilter && (
            <div className="border border-yellow-500/30 bg-yellow-500/10 rounded-2xl px-4 py-4 text-center">
              <p className="font-black text-[11px] text-yellow-400 uppercase tracking-widest">
                Nenhuma linha para "{destFilter}"
              </p>
              <button onClick={() => onDestFilterChange('')} className="mt-2 text-[9px] font-black uppercase tracking-widest text-yellow-400 underline">
                Limpar filtro
              </button>
            </div>
          )}

          {/* Horários que sumiram do feed antes da hora */}
          {visibleVanished.map(v => (
            <div key={v.key} className="stagger-card">
              <VanishedBusCard vanished={v} theme={theme} />
            </div>
          ))}

          {busLines.length === 0 && !errorMsg && !showNearbySection && (
            <div className="py-20 text-center opacity-10 flex flex-col items-center">
              <img src="/onibus.svg" alt="" className="mb-6" style={{ width: 90, height: 90, objectFit: 'contain', opacity: 0.15 }} />
              <p className={`font-black text-[12px] uppercase tracking-[0.5em] px-10 leading-relaxed ${theme.subtext}`}>
                Aguardando número do ponto...
              </p>
            </div>
          )}
        </div>
      )}
        <a
  href="https://forms.gle/JwtHNRw7pjaZtfV19"
  target="_blank"
  rel="noopener noreferrer"
  onClick={() => haptic(30)}
  className={`flex items-center justify-center gap-2 w-full py-4 rounded-2xl border ${lightTheme ? 'border-gray-200 text-gray-400' : 'border-white/5 text-slate-600'} transition-all font-black text-[10px] uppercase tracking-widest`}
>
  <ChatIcon size={14} /> Algo errado? Me avisa
</a>
      {onReplayTour && (
        <button
          onClick={() => { onReplayTour(); haptic(30); }}
          className={`flex items-center justify-center gap-2 w-full py-4 rounded-2xl border ${lightTheme ? 'border-gray-200 text-gray-400' : 'border-white/5 text-slate-600'} transition-all font-black text-[10px] uppercase tracking-widest active:scale-95`}
        >
          <img src="/informacao.png" alt="" style={{ width: 16, height: 16, objectFit: 'contain' }} />
          Ver o tour novamente
        </button>
      )}
    </div>
  );
};

export default SearchTab;
