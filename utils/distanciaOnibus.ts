// Rótulo da distância do ÔNIBUS até o ponto no Modo Viagem.
//
// Essa distância vem do GPS do veículo (feed ao vivo) comparado às
// coordenadas do ponto — não usa a localização do celular. Por isso ela
// continua válida mesmo com o GPS do usuário negado, e o texto precisa
// dizer de quem é a distância: "a 180 m do ponto" sozinho, ao lado do
// selo "Seu GPS negado", era lido como distância do usuário.

export function formatarMetros(m: number): string {
  return m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`;
}

/** Ex.: "Ônibus a 180 m do ponto" / "Ônibus no ponto". */
export function rotuloDistanciaOnibus(distM: number): string {
  return distM < 80 ? 'Ônibus no ponto' : `Ônibus a ${formatarMetros(distM)} do ponto`;
}
