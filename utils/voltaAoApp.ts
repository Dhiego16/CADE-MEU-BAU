// Atualização ao voltar para o app (pedido do Dhiego, 17/12/2026):
// pesquisou um ponto, deixou o app em segundo plano e voltou — os
// horários atualizam na hora, sem esperar o ciclo automático nem
// puxar para atualizar. Lógica pura da decisão, testável sem DOM.

export type AbaVolta = 'search' | 'favs' | 'sitpass' | 'route' | 'map';

export interface EstadoVolta {
  aba: AbaVolta;
  /** Splash/tour/modal/Modo Viagem aberto: não atualiza por baixo. */
  bloqueado: boolean;
  /** Já existe atualização em andamento daquela aba. */
  ocupado: boolean;
  /** Busca: há ponto pesquisado com resultado (ou aviso) na tela. */
  temBusca: boolean;
  /** Favoritos: há favoritos com previsão na tela. */
  temFavoritos: boolean;
  /** SitPass: conta do portal conectada. */
  sitpassConectado: boolean;
  agora: number;
  /** Última atualização bem-sucedida de cada dado (ms), null = nunca. */
  atualizadoEm: { busca: number | null; favoritos: number | null; sitpass: number | null };
  /** Último disparo por volta ao app (ms), para não duplicar eventos. */
  ultimoDisparoEm: number | null;
}

// Dado com menos disso está fresco: voltar rápido (trocar de app e
// voltar em segundos) não refaz consulta à toa.
export const FRESCOR_MS = 15_000;
// Portal do Bilhete Único: cooldown maior para não martelar o portal.
export const COOLDOWN_SITPASS_MS = 30_000;
// visibilitychange + pageshow + focus podem disparar juntos na volta:
// só o primeiro conta.
export const JANELA_DUPLICADO_MS = 2_000;

function velho(atualizadoEm: number | null, agora: number, limite: number): boolean {
  return atualizadoEm === null || agora - atualizadoEm >= limite;
}

/** O que atualizar ao voltar ao primeiro plano: 'busca' | 'favoritos' | 'sitpass' | null. */
export function decidirAtualizacaoNaVolta(e: EstadoVolta): 'busca' | 'favoritos' | 'sitpass' | null {
  if (e.bloqueado || e.ocupado) return null;
  if (e.ultimoDisparoEm !== null && e.agora - e.ultimoDisparoEm < JANELA_DUPLICADO_MS) return null;

  if (e.aba === 'search') {
    if (!e.temBusca) return null;
    return velho(e.atualizadoEm.busca, e.agora, FRESCOR_MS) ? 'busca' : null;
  }
  if (e.aba === 'favs') {
    if (!e.temFavoritos) return null;
    return velho(e.atualizadoEm.favoritos, e.agora, FRESCOR_MS) ? 'favoritos' : null;
  }
  if (e.aba === 'sitpass') {
    if (!e.sitpassConectado) return null;
    return velho(e.atualizadoEm.sitpass, e.agora, COOLDOWN_SITPASS_MS) ? 'sitpass' : null;
  }
  return null;
}
