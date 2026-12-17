// Lógica do skeleton (animação de carregamento) dos mapas.
//
// O skeleton aparece no carregamento inicial de cada mapa e some com
// transição suave quando o mapa desenha: no evento `load` da camada de
// tiles (todos os tiles visíveis carregados) ou, se ele não vier, no
// primeiro tile que carregar. Se a rede falhar, some mesmo assim —
// depois de alguns erros de tile sem nenhum sucesso, ou no timeout de
// segurança — para nunca ficar preso cobrindo o mapa. Depois que some,
// não volta: pan/zoom carregando tile novo não reexibe o skeleton.

export type EstadoSkeletonMapa = 'visivel' | 'sumindo' | 'oculto';

/** Tempo máximo do skeleton, mesmo se nenhum tile responder. */
export const MAP_SKELETON_TIMEOUT_MS = 8000;
/** Duração do fade ao sumir (combinar com a transição no componente). */
export const MAP_SKELETON_FADE_MS = 450;
/** Erros de tile seguidos (sem nenhum sucesso) para desistir do skeleton. */
export const MAP_SKELETON_MAX_ERROS = 4;

export interface ControleSkeletonMapa {
  estado: () => EstadoSkeletonMapa;
  /** Um tile carregou (evento `tileload` do Leaflet). */
  tileCarregado: () => void;
  /** Todos os tiles visíveis carregaram (evento `load` do Leaflet). */
  tilesCarregados: () => void;
  /** Um tile falhou (evento `tileerror` do Leaflet). */
  erroTile: () => void;
  /** Cancela timers e para de avisar (desmontagem do componente). */
  dispose: () => void;
}

interface OpcoesControle {
  aoMudar: (estado: EstadoSkeletonMapa) => void;
  timeoutMs?: number;
  fadeMs?: number;
  maxErros?: number;
  agendar?: (fn: () => void, ms: number) => unknown;
  cancelar?: (id: unknown) => void;
}

export function criarControleSkeletonMapa(opcoes: OpcoesControle): ControleSkeletonMapa {
  const timeoutMs = opcoes.timeoutMs ?? MAP_SKELETON_TIMEOUT_MS;
  const fadeMs = opcoes.fadeMs ?? MAP_SKELETON_FADE_MS;
  const maxErros = opcoes.maxErros ?? MAP_SKELETON_MAX_ERROS;
  const agendar = opcoes.agendar ?? ((fn, ms) => setTimeout(fn, ms));
  const cancelar = opcoes.cancelar ?? ((id) => clearTimeout(id as ReturnType<typeof setTimeout>));

  let estado: EstadoSkeletonMapa = 'visivel';
  let erros = 0;
  let descartado = false;
  let timerTimeout: unknown = null;
  let timerFade: unknown = null;

  const mudar = (novo: EstadoSkeletonMapa) => {
    if (descartado || estado === novo) return;
    estado = novo;
    opcoes.aoMudar(estado);
  };

  const sumir = () => {
    if (descartado || estado !== 'visivel') return;
    if (timerTimeout !== null) { cancelar(timerTimeout); timerTimeout = null; }
    mudar('sumindo');
    timerFade = agendar(() => { timerFade = null; mudar('oculto'); }, fadeMs);
  };

  // Segurança: mesmo sem nenhum evento de tile (Leaflet nem carregou,
  // rede morta), o skeleton sai da frente no timeout.
  timerTimeout = agendar(() => { timerTimeout = null; sumir(); }, timeoutMs);

  return {
    estado: () => estado,
    tileCarregado: sumir,
    tilesCarregados: sumir,
    erroTile: () => {
      if (estado !== 'visivel') return;
      erros += 1;
      if (erros >= maxErros) sumir();
    },
    dispose: () => {
      descartado = true;
      if (timerTimeout !== null) { cancelar(timerTimeout); timerTimeout = null; }
      if (timerFade !== null) { cancelar(timerFade); timerFade = null; }
    },
  };
}
