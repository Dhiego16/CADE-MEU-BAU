// Tarifa e integração no planejador de rota.
//
// Valores confirmados na fonte oficial da RMTC (Bilhete Único):
// https://bilheteunico.rmtcgoiania.com.br/ (lida em 2026-12-08)
// - tarifa vigente: R$ 4,30 (1º embarque; demais utilizações integradas gratuitas)
// - janela de integração: 2h30 (150 min) contadas a partir do 1º embarque
// - até 4 integrações gratuitas dentro da janela, em qualquer ônibus/terminal/estação
// - a integração só vale entre ônibus diferentes e só para o Cartão Fácil
//   (Bilhete Único) — outros cartões SitPass não têm o benefício.
//
// Os tempos aqui são ESTIMATIVAS do planejador (distância em linha reta × 1,4
// a ~18 km/h), não medição real: a tela deixa isso claro.

import { TARIFA_INTEIRA } from './sitpass.ts';
import { distanciaMetros, estimarTrajetoMin, type OpcaoRota } from './planejador.ts';

export const JANELA_INTEGRACAO_MIN = 150; // 2h30, a partir do 1º embarque
export const MAX_INTEGRACOES_GRATUITAS = 4;

export function formatarTarifa(valor: number = TARIFA_INTEIRA): string {
  return `R$ ${valor.toFixed(2).replace('.', ',')}`;
}

export interface AvaliacaoIntegracao {
  /** true quando a rota tem baldeação (precisa da integração pra valer 1 tarifa). */
  precisaIntegrar: boolean;
  /** true quando a 2ª embarcação acontece dentro da janela de 2h30 (estimativa). */
  cabeNaJanela: boolean;
  /** Minutos estimados do 1º embarque até o 2º embarque; null quando não há baldeação. */
  minutosAteTroca: number | null;
}

/**
 * Avalia se a baldeação cabe na janela de integração. A janela conta a partir
 * do 1º embarque, então o que importa é o tempo do 1º embarque até o ponto
 * de troca (1ª perna de ônibus + tempo de troca) — a espera pelo 1º ônibus
 * e a caminhada até o ponto NÃO contam.
 */
export function avaliarIntegracao(opcao: OpcaoRota): AvaliacaoIntegracao {
  if (opcao.tipo === 'direta' || !opcao.baldeacao) {
    return { precisaIntegrar: false, cabeNaJanela: true, minutosAteTroca: null };
  }
  const perna1Min = estimarTrajetoMin(
    distanciaMetros(opcao.embarque.lat, opcao.embarque.lng, opcao.baldeacao.lat, opcao.baldeacao.lng),
  );
  const minutosAteTroca = perna1Min + opcao.trocaMin;
  return {
    precisaIntegrar: true,
    cabeNaJanela: minutosAteTroca <= JANELA_INTEGRACAO_MIN,
    minutosAteTroca,
  };
}
