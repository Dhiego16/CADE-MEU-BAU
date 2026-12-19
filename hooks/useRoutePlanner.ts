import { useCallback, useState } from 'react';
import {
  distanciaMetros,
  estimarTrajetoMin,
  getPonto,
  parseMinutos,
  planejarRota,
  pontoMaisProximo,
  type OpcaoRota,
  type PontoInfo,
} from '../utils/planejador';

export interface OpcaoRotaViva extends OpcaoRota {
  /** Minutos até a próxima saída útil na origem (previsão real) ou null. */
  esperaMin: number | null;
  /** Sentido (destino) da linha na origem, como vem da RMTC. */
  sentido: string;
  /** Próxima saída da 2ª linha no ponto de troca (só baldeação) ou null. */
  trocaEsperaMin: number | null;
}

export type LocStatus = 'idle' | 'buscando' | 'ok' | 'negado' | 'sem-ponto' | 'erro';

interface HorarioVivo {
  linha: string;
  destino: string;
  proximo: string;
  seguinte: string;
}

async function buscarHorarios(pontoId: string): Promise<HorarioVivo[]> {
  try {
    const r = await fetch(`/api/ponto?ponto=${encodeURIComponent(pontoId)}`);
    if (!r.ok) return [];
    const data = await r.json();
    return Array.isArray(data?.horarios) ? data.horarios : [];
  } catch {
    return [];
  }
}

/**
 * Próxima saída da linha que o usuário ainda consegue pegar, chegando ao
 * ponto daqui a `chegadaMin` minutos. Se o próximo já passou, tenta o
 * seguinte; se os dois já passaram, devolve null (sem previsão útil).
 */
function proximaSaidaUtil(horarios: HorarioVivo[], linha: string, chegadaMin: number): number | null {
  const h = horarios.find((x) => x.linha === linha);
  if (!h) return null;
  const p = parseMinutos(h.proximo);
  if (p !== null && p >= chegadaMin) return p;
  const s = parseMinutos(h.seguinte);
  if (s !== null && s >= chegadaMin) return s;
  return null;
}

const TROCA_MIN = 5;

export function useRoutePlanner() {
  const [origemId, setOrigemIdState] = useState<string | null>(null);
  const [destinoId, setDestinoIdState] = useState<string | null>(null);
  const [userLoc, setUserLoc] = useState<{ lat: number; lng: number } | null>(null);
  const [locStatus, setLocStatus] = useState<LocStatus>('idle');
  const [opcoes, setOpcoes] = useState<OpcaoRotaViva[] | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const setOrigemId = useCallback((id: string | null) => {
    setOrigemIdState(id);
    setOpcoes(null);
    setErro(null);
  }, []);

  const setDestinoId = useCallback((id: string | null) => {
    setDestinoIdState(id);
    setOpcoes(null);
    setErro(null);
  }, []);

  const usarMinhaLocalizacao = useCallback(() => {
    if (!navigator.geolocation) {
      setLocStatus('erro');
      return;
    }
    setLocStatus('buscando');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        setUserLoc({ lat: latitude, lng: longitude });
        const ponto = pontoMaisProximo(latitude, longitude, 2000);
        if (ponto) {
          setOrigemIdState(ponto.id);
          setOpcoes(null);
          setLocStatus('ok');
        } else {
          setLocStatus('sem-ponto');
        }
      },
      () => { setLocStatus('negado'); setUserLoc(null); },
      { timeout: 8000, enableHighAccuracy: true },
    );
  }, []);

  const trocar = useCallback(() => {
    setOrigemIdState(destinoId);
    setDestinoIdState(origemId);
    setOpcoes(null);
    setErro(null);
  }, [origemId, destinoId]);

  const limpar = useCallback(() => {
    setOrigemIdState(null);
    setDestinoIdState(null);
    setUserLoc(null);
    setLocStatus('idle');
    setOpcoes(null);
    setErro(null);
  }, []);

  const buscar = useCallback(async () => {
    if (!origemId || !destinoId) return;
    setIsLoading(true);
    setErro(null);
    try {
      const base = planejarRota(origemId, destinoId, { usuario: userLoc ?? undefined });
      if (base.length === 0) {
        setOpcoes([]);
        return;
      }
      // Previsão real só nos pontos necessários (origem + trocas distintas).
      const pontosNecessarios = [
        ...new Set([origemId, ...base.filter((o) => o.baldeacao).map((o) => o.baldeacao!.id)]),
      ];
      const mapa = new Map<string, HorarioVivo[]>();
      await Promise.all(
        pontosNecessarios.map(async (id) => {
          mapa.set(id, await buscarHorarios(id));
        }),
      );
      const vivas: OpcaoRotaViva[] = base.map((opcao) => {
        const horariosOrigem = mapa.get(opcao.embarque.id) ?? [];
        const esperaMin = proximaSaidaUtil(horariosOrigem, opcao.linhas[0], opcao.caminhadaMin);
        const sentido = horariosOrigem.find((h) => h.linha === opcao.linhas[0])?.destino ?? '';
        let trocaEsperaMin: number | null = null;
        if (opcao.tipo === 'baldeacao' && opcao.baldeacao) {
          const t1 = estimarTrajetoMin(
            distanciaMetros(opcao.embarque.lat, opcao.embarque.lng, opcao.baldeacao.lat, opcao.baldeacao.lng),
          );
          const chegadaTroca = opcao.caminhadaMin + t1 + TROCA_MIN;
          trocaEsperaMin = proximaSaidaUtil(
            mapa.get(opcao.baldeacao.id) ?? [],
            opcao.linhas[1],
            chegadaTroca,
          );
        }
        return { ...opcao, esperaMin, sentido, trocaEsperaMin };
      });
      setOpcoes(vivas);
    } catch {
      setErro('Não consegui buscar as rotas agora. Tente novamente.');
    } finally {
      setIsLoading(false);
    }
  }, [origemId, destinoId, userLoc]);

  const origem: PontoInfo | undefined = origemId ? getPonto(origemId) : undefined;
  const destino: PontoInfo | undefined = destinoId ? getPonto(destinoId) : undefined;

  return {
    origemId,
    destinoId,
    origem,
    destino,
    userLoc,
    locStatus,
    opcoes,
    isLoading,
    erro,
    setOrigemId,
    setDestinoId,
    usarMinhaLocalizacao,
    trocar,
    limpar,
    buscar,
  };
}
