// Apagar a busca volta ao início.
//
// Quando o usuário apaga totalmente o número do ponto E o filtro de linha
// na aba Busca, o app volta para a tela inicial: pontos próximos + barrinha
// do Natal do Bem de novo. A SearchTab já deriva tudo de
// `busLines`/`isLoading`/`errorMsg` (buscaAtiva e showNearbySection), então
// basta limpar o estado da busca — nenhum componente precisa mudar.

/** true só quando ponto e linha estão vazios (só espaços também conta). */
export function camposBuscaVazios(stopId: string, lineFilter: string): boolean {
  return stopId.trim() === '' && lineFilter.trim() === '';
}
