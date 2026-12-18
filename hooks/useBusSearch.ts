import { useState, useCallback, useRef, useEffect } from 'react';
import { BusLine, FavoriteItem, SearchResult } from '../types';
import { normalizeTime, REFRESH_INTERVAL, MAX_HISTORY, BASE_URL } from '../utils';
import { recordStopObservations, refreshGlobalInsights } from '../utils/predictionHistory';
import { recordUsage, normalizeLine, normalizeStop } from '../utils/usage';
import { trackEvent, consumeSearchSource, SearchSource } from '../utils/analytics';
import { BUSCA_OK_EVENT, markSuccessfulSearch } from '../utils/pwaInstall';
import { saveLastResult, loadLastResult } from '../utils/lastResult';
import { mapPontoResponse } from '../utils/mapPontoResponse';
import { detectVanished, mergeVanished, VanishedBus } from '../utils/vanishedBuses';
import { resetDelayTrack } from '../utils/delayAlerts';
import { recordLiveLines } from '../utils/liveSignal';

export interface CompletedSearch {
  /** Cresce a cada busca concluída com resultado (distingue buscas repetidas). */
  id: number;
  source: SearchSource;
  stopId: string;
  lineFilter: string;
}

export function useBusSearch() {
  const [busLines, setBusLines] = useState<BusLine[]>([]);
  const [favoriteBusLines, setFavoriteBusLines] = useState<BusLine[]>([]);
  const [stopId, setStopId] = useState('');
  const [lineFilter, setLineFilter] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isFavoritesLoading, setIsFavoritesLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [countdown, setCountdown] = useState(REFRESH_INTERVAL);
  const [staleData, setStaleData] = useState(false);
  // Momento (ms) da última leitura bem-sucedida: alimenta o "atualizado há X s"
  const [searchUpdatedAt, setSearchUpdatedAt] = useState<number | null>(null);
  const [favsUpdatedAt, setFavsUpdatedAt] = useState<number | null>(null);
  const [searchHistory, setSearchHistory] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem('cade_meu_bau_search_history') || '[]'); } catch { return []; }
  });
  const [liveLineMap, setLiveLineMap] = useState<Record<string, boolean>>({});
  // Última busca que terminou com linhas na tela e de onde ela veio. É o
  // gatilho do aviso de favoritar: só busca manual conta, atualização
  // automática entra como 'refresh' e nunca dispara o aviso.
  const [lastCompletedSearch, setLastCompletedSearch] = useState<CompletedSearch | null>(null);
  const completedSearchIdRef = useRef(0);
  const [inactiveStops, setInactiveStops] = useState<Set<string>>(new Set());
  // Linhas cuja previsão sumiu do feed antes do horário (provavelmente não vão passar)
  const [vanishedLines, setVanishedLines] = useState<VanishedBus[]>([]);

  // Últimas linhas renderizadas, para comparar com a próxima leitura e
  // detectar sumiços. Espelho via efeito porque os callbacks não fecham
  // sobre o estado atual das linhas.
  const searchLinesRef = useRef<BusLine[]>([]);
  const favLinesRef = useRef<BusLine[]>([]);
  useEffect(() => { searchLinesRef.current = busLines; }, [busLines]);
  useEffect(() => { favLinesRef.current = favoriteBusLines; }, [favoriteBusLines]);

  const isSearchingRef = useRef(false);
  const isFavSearchingRef = useRef(false);
  const lastQueryRef = useRef('');
  // Quantos favoritos estão na tela agora (decide se vale usar o cache do aparelho na abertura sem rede)
  const favLinesCountRef = useRef(0);
  favLinesCountRef.current = favoriteBusLines.length;

  // ─── AbortController para cancelar fetches de realtime stale ─────────────
  // Mantemos uma ref com o controller da última rodada de buscas de realtime.
  // Ao iniciar uma nova busca principal, abortamos a rodada anterior para evitar
  // que Promises antigas sobrescrevam o liveLineMap com dados desatualizados.
  const realtimeAbortRef = useRef<AbortController | null>(null);

  // ─── Geração de busca — impede que fetches de rodadas antigas gravem estado ─
  // Cada chamada a handleSearch incrementa essa geração. Os callbacks assíncronos
  // comparam a geração no momento em que foram criados com a geração atual; se
  // diferirem, a busca foi substituída e os resultados são descartados.
  const searchGenerationRef = useRef(0);

  const performSearch = useCallback(async (sId: string, lFilter: string, allowCache = false): Promise<SearchResult> => {
    if (!sId) return { lines: [], error: 'invalid_stop' };
    // Sem rede/RMTC: se permitido, devolve a última previsão boa (com a idade) em vez de tela vazia
    const offlineResult = (): SearchResult => {
      if (allowCache) {
        const cached = loadLastResult(sId, lFilter);
        if (cached) return { lines: cached.lines, error: 'offline', cachedAt: cached.t };
      }
      return { lines: [], error: 'offline' };
    };
    try {
      let url = `${BASE_URL}?ponto=${sId.trim()}`;
      if (lFilter.trim()) url += `&linha=${lFilter.trim()}`;

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(timeout);

      if (res.status === 404) return { lines: [], error: 'not_found' };
      if (!res.ok) return offlineResult();

      const data = await res.json();

      // Classifica a resposta: vazio pode ser "sem ônibus agora" ou "fonte mudou o formato".
      // A RMTC devolve a mesma tabela vazia para ponto inexistente e para ponto sem ônibus
      // no momento, então vazio nunca vira "ponto não encontrado" aqui.
      const outcome = mapPontoResponse(data, lFilter);
      if (outcome.error) {
        return { lines: [], error: outcome.error, layoutUnknown: outcome.layoutUnknown };
      }
      const parsedLines: BusLine[] = (data.horarios as Array<Record<string, unknown>>).map((item: Record<string, unknown>, index: number) => {
          const rawLinha = String(item.linha ?? '').trim();
          const formattedLinha = rawLinha.length === 1 ? `NS${rawLinha}` : rawLinha;
          return {
            id: `api-${sId}-${item.linha}-${index}`,
            number: formattedLinha,
            name: formattedLinha,
            origin: '',
            destination: String(item.destino ?? 'Destino não informado'),
            schedules: [],
            frequencyMinutes: 0,
            status: 'Normal' as const,
            nextArrival: normalizeTime(item.proximo ?? item.previsao),
            subsequentArrival: normalizeTime(item.seguinte),
            stopSource: sId.padStart(5, '0'),
          };
        });
      // Alimenta o histórico de previsão (aprende com cada leitura)
      try {
        recordStopObservations(sId.padStart(5, '0'), parsedLines);
        void refreshGlobalInsights(parsedLines.map(l => `${l.stopSource}::${l.number}`));
      } catch { /* nunca quebra a busca */ }
      saveLastResult(sId, lFilter, parsedLines);
      return { lines: parsedLines };
    } catch {
      return offlineResult();
    }
  }, []);

  const addToHistory = useCallback((id: string) => {
    if (!id.trim()) return;
    setSearchHistory(prev => {
      const next = [id, ...prev.filter(h => h !== id)].slice(0, MAX_HISTORY);
      localStorage.setItem('cade_meu_bau_search_history', JSON.stringify(next));
      return next;
    });
  }, []);

  // ─── Merge inteligente: atualiza apenas linhas que mudaram ───────────────
  const mergeLines = useCallback((prev: BusLine[], next: BusLine[]): BusLine[] => {
    if (prev.length !== next.length) return next;
    const prevMap = new Map(prev.map(l => [`${l.stopSource}::${l.number}`, l]));
    let changed = false;
    const merged = next.map(newLine => {
      const key = `${newLine.stopSource}::${newLine.number}`;
      const oldLine = prevMap.get(key);
      if (!oldLine) { changed = true; return newLine; }
      if (
        oldLine.nextArrival === newLine.nextArrival &&
        oldLine.subsequentArrival === newLine.subsequentArrival &&
        oldLine.destination === newLine.destination
      ) {
        return oldLine;
      }
      changed = true;
      return { ...oldLine, nextArrival: newLine.nextArrival, subsequentArrival: newLine.subsequentArrival };
    });
    return changed ? merged : prev;
  }, []);

  // ─── Realtime: quais linhas têm veículo transmitindo agora ───────────────
  // Devolve { numero: true } só para as linhas com pelo menos um ônibus ao
  // vivo. Falha de rede numa linha só tira ela do mapa, sem quebrar as outras.
  const fetchLiveMap = useCallback(async (lineNumbers: string[], signal?: AbortSignal): Promise<Record<string, boolean>> => {
    const liveMap: Record<string, boolean> = {};
    await Promise.all(lineNumbers.map(async (num) => {
      if (signal?.aborted) return;
      try {
        const r = await fetch(`/api/realtimebus?linha=${num}`, signal ? { signal } : undefined);
        if (!r.ok) return;
        const data = await r.json();
        if (Array.isArray(data) && data.length > 0) liveMap[num] = true;
      } catch (err) {
        // AbortError é esperado quando uma nova busca cancela a anterior
        if (err instanceof Error && err.name === 'AbortError') return;
        // outros erros de rede: apenas ignora, não interrompe as demais
      }
    }));
    return liveMap;
  }, []);

  const handleSearch = useCallback(async (
    forcedId?: string,
    forcedFilter?: string,
  ) => {
    const idToSearch = forcedId ?? stopId;
    if (!idToSearch || isSearchingRef.current) return;
    isSearchingRef.current = true;
    const searchSource = consumeSearchSource();

    // ── Incrementa geração e aborta fetches de realtime anteriores ──────────
    const currentGeneration = ++searchGenerationRef.current;
    if (realtimeAbortRef.current) {
      realtimeAbortRef.current.abort();
    }
    const realtimeController = new AbortController();
    realtimeAbortRef.current = realtimeController;

    // Mesma consulta da anterior? Então, se a RMTC falhar, dá pra manter o último resultado.
    const queryKey = `${idToSearch.trim()}|${(forcedFilter ?? lineFilter).trim()}`;
    const sameQuery = lastQueryRef.current === queryKey;
    lastQueryRef.current = queryKey;
    if (!sameQuery) setSearchUpdatedAt(null);

    setBusLines(prev => { if (prev.length === 0) setIsLoading(true); return prev; });
    setErrorMsg(null);
    setStaleData(false);
    // Limpa o mapa de linhas ao vivo ao iniciar nova busca
    setLiveLineMap({});
    setCountdown(REFRESH_INTERVAL);

    try {
      const { lines, error, cachedAt } = await performSearch(idToSearch, forcedFilter ?? lineFilter, !sameQuery);

      // Se uma busca mais nova já começou, descarta este resultado
      if (currentGeneration !== searchGenerationRef.current) return;

      if (error === 'offline' && sameQuery) {
        // RMTC/internet falhou: mantém na tela o último resultado (com o aviso de defasagem)
        setBusLines(prev => prev);
      } else {
        setBusLines(prev => prev.length === 0 ? lines : mergeLines(prev, lines));
      }
      if (!error && lines.length > 0) setSearchUpdatedAt(Date.now());
      else if (error === 'offline' && cachedAt) setSearchUpdatedAt(cachedAt);
      if (error === 'offline') { setStaleData(true); setErrorMsg('offline'); }
      else if (error === 'not_found') setErrorMsg('not_found');
      else if (error === 'no_lines') setErrorMsg('no_lines');
      else if (error === 'no_buses') setErrorMsg('no_buses');
      else if (error === 'layout_unknown') setErrorMsg('layout_unknown');
      else if (error === 'invalid_stop') setErrorMsg('invalid_stop');

      // Contagem de buscas: a pessoa pesquisou, conta — mesmo sem ônibus
      // agora (madrugada), ponto sem linhas ou não encontrado. Antes o
      // evento só saía dentro do bloco de sucesso (lines.length > 0), e
      // busca fora do horário de operação nunca aparecia nas estatísticas.
      // Só não conta atualização automática nem repetição da mesma consulta.
      if (!sameQuery && searchSource !== 'refresh') {
        trackEvent('search', {
          stop: normalizeStop(idToSearch) ?? undefined,
          line: normalizeLine((forcedFilter ?? lineFilter).trim()) ?? undefined,
          src: searchSource,
        });
      }

      if (lines.length > 0 && !error) {
        // Atualização automática não substitui a busca do usuário: se um
        // modal estava aberto quando a busca manual terminou, o aviso de
        // favoritar continua podendo aparecer quando ele fechar.
        if (searchSource !== 'refresh') {
          completedSearchIdRef.current += 1;
          setLastCompletedSearch({
            id: completedSearchIdRef.current,
            source: searchSource,
            stopId: idToSearch,
            lineFilter: (forcedFilter ?? lineFilter).trim(),
          });
        }
        const now = Date.now();
        // Ônibus que sumiu: compara com a leitura anterior. Só vale na mesma
        // consulta (mesmo ponto/filtro) e com o feed vivo; falha de rede ou
        // troca de ponto nunca gera "sumiu".
        if (sameQuery) {
          const fresh = detectVanished(searchLinesRef.current, lines, now);
          if (fresh.length > 0) {
            fresh.forEach(v => resetDelayTrack(v.key));
            setVanishedLines(prev => mergeVanished(prev, fresh, lines, now));
          } else {
            setVanishedLines(prev => mergeVanished(prev, [], lines, now));
          }
        }

        // Valor visto: a busca deu resultado — o banner de instalação pode aparecer.
        try {
          markSuccessfulSearch(localStorage);
          window.dispatchEvent(new Event(BUSCA_OK_EVENT));
        } catch { /* nunca quebra a busca */ }
        addToHistory(idToSearch);
        // Hábito de uso (sugestão por horário): só busca com resultado e
        // quando a consulta muda, pra atualização automática não contar.
        if (!sameQuery && searchSource !== 'refresh') {
          const lineUsed = (forcedFilter ?? lineFilter).trim();
          recordUsage(idToSearch, lineUsed);
        }

        // ── Fetches de realtime com AbortController compartilhado ───────────
        const linhasUnicas = [...new Set(lines.map(l => l.number))];
        const liveMap = await fetchLiveMap(linhasUnicas, realtimeController.signal);

        // Verifica novamente se a geração ainda é a atual antes de gravar
        if (currentGeneration !== searchGenerationRef.current) return;
        if (!realtimeController.signal.aborted) {
          recordLiveLines(lines, liveMap, Date.now());
          setLiveLineMap(liveMap);
        }
      }
    } catch {
      if (currentGeneration === searchGenerationRef.current) {
        setStaleData(true);
        setErrorMsg('offline');
      }
    } finally {
      if (currentGeneration === searchGenerationRef.current) {
        setIsLoading(false);
        setCountdown(REFRESH_INTERVAL);
      }
      isSearchingRef.current = false;
    }
  }, [stopId, lineFilter, performSearch, addToHistory, mergeLines, fetchLiveMap]);

  // ─── Limpar busca: volta à tela inicial ─────────────────────────────────
  // Apagar ponto e linha na Busca descarta o resultado na tela (pontos
  // próximos + barrinha do Natal do Bem voltam, pois a SearchTab deriva
  // tudo de busLines/isLoading/errorMsg). Não toca no histórico.
  const limparBusca = useCallback(() => {
    // Geração nova: qualquer busca em voo tem o resultado descartado.
    searchGenerationRef.current += 1;
    if (realtimeAbortRef.current) {
      realtimeAbortRef.current.abort();
    }
    setBusLines([]);
    setErrorMsg(null);
    setVanishedLines([]);
    setLiveLineMap({});
    setSearchUpdatedAt(null);
    setStaleData(false);
    setIsLoading(false);
    setCountdown(REFRESH_INTERVAL);
    lastQueryRef.current = '';
    setLastCompletedSearch(null);
  }, []);

  // ─── FIX CRÍTICO: aceita favs como parâmetro ─────────────────────────────
  const loadFavoritesSchedules = useCallback(async (favs: FavoriteItem[]) => {
    if (favs.length === 0) return;
    if (isFavSearchingRef.current) return;
    isFavSearchingRef.current = true;
    setFavoriteBusLines(prev => { if (prev.length === 0) setIsFavoritesLoading(true); return prev; });
    setStaleData(false);
    try {
      const useCache = favLinesCountRef.current === 0; // abertura sem nada na tela: aceita o último resultado salvo
      const results = await Promise.all(favs.map(fav => performSearch(fav.stopId, fav.lineNumber, useCache)));
      const allLines = results.flatMap(r => r.lines);
      const hasOffline = results.some(r => r.error === 'offline');
      const newInactive = new Set<string>();
      results.forEach((r, i) => {
        if (r.error === 'not_found' || r.error === 'inactive_stop') {
          newInactive.add(favs[i].stopId);
        }
      });
      setInactiveStops(newInactive);
      if (allLines.length > 0) {
        // Favoritos carregados com ônibus na tela: também é valor visto.
        try {
          markSuccessfulSearch(localStorage);
          window.dispatchEvent(new Event(BUSCA_OK_EVENT));
        } catch { /* nunca quebra o carregamento */ }
      }
      setFavoriteBusLines(prev => {
        // Favoritos cuja consulta falhou continuam na tela com o último valor conhecido
        const kept = prev.filter(l => favs.some((fav, i) =>
          results[i].error === 'offline' &&
          l.stopSource === fav.stopId.padStart(5, '0') &&
          l.number === fav.lineNumber,
        ));
        const combined = kept.length > 0 ? [...allLines, ...kept] : allLines;
        return prev.length === 0 ? combined : mergeLines(prev, combined);
      });
      // Ônibus que sumiu nos favoritos + sinal ao vivo (selo do card).
      // Só vale quando nenhuma consulta falhou: offline não é sumiço.
      if (!hasOffline && allLines.length > 0) {
        const now = Date.now();
        const fresh = detectVanished(favLinesRef.current, allLines, now);
        if (fresh.length > 0) {
          fresh.forEach(v => resetDelayTrack(v.key));
          setVanishedLines(prev => mergeVanished(prev, fresh, allLines, now));
        } else {
          setVanishedLines(prev => mergeVanished(prev, [], allLines, now));
        }
        const linhasUnicas = [...new Set(allLines.map(l => l.number))];
        const favLiveMap = await fetchLiveMap(linhasUnicas);
        recordLiveLines(allLines, favLiveMap, Date.now());
        setLiveLineMap(prev => ({ ...prev, ...favLiveMap }));
      }
      if (hasOffline) {
        setStaleData(true);
        const cachedTimes = results.map(r => r.cachedAt).filter((t): t is number => typeof t === 'number');
        if (cachedTimes.length > 0) setFavsUpdatedAt(prev => prev ?? Math.min(...cachedTimes));
      } else setFavsUpdatedAt(Date.now());
    } catch { setStaleData(true); }
    finally { setIsFavoritesLoading(false); setCountdown(REFRESH_INTERVAL); isFavSearchingRef.current = false; }
  }, [performSearch, mergeLines, fetchLiveMap]);

  return {
    busLines,
    setBusLines,
    favoriteBusLines,
    setFavoriteBusLines,
    vanishedLines,
    stopId,
    setStopId,
    lineFilter,
    setLineFilter,
    isLoading,
    isFavoritesLoading,
    errorMsg,
    setErrorMsg,
    countdown,
    setCountdown,
    staleData,
    setStaleData,
    searchUpdatedAt,
    favsUpdatedAt,
    lastCompletedSearch,
    searchHistory,
    liveLineMap,
    setLiveLineMap,
    inactiveStops,
    isSearchingRef,
    isFavSearchingRef,
    performSearch,
    mergeLines,
    handleSearch,
    limparBusca,
    loadFavoritesSchedules,
  };
}
