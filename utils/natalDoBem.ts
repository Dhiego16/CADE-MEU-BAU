// Linhas especiais do Natal do Bem 2026 (CMTC / Governo de Goiás).
//
// Dados confirmados na fonte oficial — NÃO inventar nem interpolar:
// - Agência Goiás de Notícias (Governo de Goiás / CMTC), "Veja como chegar
//   ao Natal do Bem que começa nesta sexta-feira" e "Linhas exclusivas de
//   ônibus vão atender público do Natal do Bem" (nov/2026):
//   https://agencia.go.gov.br/veja-como-chegar-ao-natal-do-bem-que-comeca-nesta-sexta-feira/
//   https://agencia.go.gov.br/linhas-exclusivas-de-onibus-vao-atender-publico-do-natal-do-bem/
//   - 990: T. Praça da Bíblia / Praça Cívica / Oscar Niemeyer; embarque na
//     Plataforma A do Terminal Praça da Bíblia (junto às linhas 021 e 024).
//   - 991: T. Isidória / Flamboyant / Oscar Niemeyer; embarque na
//     Plataforma B do Terminal Isidória.
//   - ter–sex 18h–23h; sáb, dom e feriados 16h–00h; tarifa R$ 4,30;
//     operação de 13/11/2026 a 03/01/2027, de terça a domingo + feriados.
// - Tabela de Frequência da RMTC (rmtcgoiania.com.br, lida em 2026-12-10):
//   990 e 991 com primeira partida 18:00 e última 23:00 (dia útil),
//   23:50 (sábado) e 23:30 (domingo/feriado); intervalo de 60 min em dias
//   úteis e 40 min aos fins de semana e feriados.
//
// Divergência conhecida (não escondida): a Tabela de Frequência da RMTC
// lista a primeira partida das 18:00 mesmo aos fins de semana, enquanto o
// comunicado da CMTC diz que aos fins de semana a operação começa às 16h.
// O painel mostra os horários do comunicado da CMTC (fonte pública da
// edição 2026) e os intervalos da RMTC; a previsão ao vivo, quando houver
// ônibus transmitindo, é a fonte final do horário do próximo ônibus.
//
// Exceções do evento (Agência Goiás, "Natal do Bem 2026 começa nesta
// sexta-feira em Goiânia", seção "Natal do Bem – programação"):
// https://agencia.go.gov.br/natal-do-bem-2026-comeca-nesta-sexta-feira-em-goiania/
// - segunda 21/12/2026: abertura excepcional, no horário habitual;
// - véspera de Natal 24/12: evento das 17h às 21h;
// - 31/12: espaço fechado (sem evento).
// As linhas 990/991 existem só para atender o evento, então a janela de
// hoje segue essas exceções. Atenção: a RMTC/CMTC não publicou horário
// específico das LINHAS para 24/12 — a janela de 17h às 21h é a do evento;
// a previsão ao vivo é a fonte final nesse dia.
//
// Verificação ao vivo (2026-12-10, ~18h, quinta-feira):
// - 991 aparece nas previsões da RMTC nos pontos 01417, 07675, 09121 e
//   09742 (região do Flamboyant), nos dois sentidos — por isso o painel
//   oferece "Ver horários ao vivo" para a 991 no ponto 01417.
// - 990 NÃO apareceu em nenhum ponto da base do app: as paradas do trajeto
//   (Praça Cívica / Av. Universitária / Av. Fued José Sebba) não estão em
//   pontos.json, e o ponto do Terminal Praça da Bíblia (31507) não devolve
//   nenhuma previsão na RMTC. Por isso a 990 não tem botão de busca ao vivo
//   (pontoBusca null) — mostrar um botão para um ponto sem dados seria
//   enganar o usuário. Quando a RMTC passar a expor as paradas da 990,
//   basta preencher pontoBusca com o número confirmado ao vivo.

import { TARIFA_INTEIRA } from './sitpass.ts';

export interface LinhaNatalDoBem {
  numero: string;
  /** Nome oficial da linha, como na RMTC. */
  nome: string;
  /** Onde embarcar (terminal + plataforma, conforme o comunicado da CMTC). */
  embarque: string;
  /**
   * Ponto da base do app com previsão ao vivo confirmada na RMTC para esta
   * linha, ou null quando nenhum ponto conhecido devolve a linha ao vivo.
   */
  pontoBusca: string | null;
}

/** Primeiro dia de operação (13/11/2026). */
export const NATAL_DO_BEM_INICIO = '2026-11-13';
/** Último dia de operação (03/01/2027). */
export const NATAL_DO_BEM_FIM = '2027-01-03';
export const NATAL_DO_BEM_INICIO_TEXTO = '13/11/2026';
export const NATAL_DO_BEM_FIM_TEXTO = '03/01/2027';

/** Tarifa por embarque, igual à tarifa vigente (R$ 4,30). */
export const NATAL_DO_BEM_TARIFA = TARIFA_INTEIRA;

/** Janela de operação em dias úteis (ter–sex): 18h às 23h. */
export const NATAL_DO_BEM_HORARIO_DIAS_UTEIS = '18h às 23h';
/** Janela de operação aos fins de semana e feriados: 16h à meia-noite. */
export const NATAL_DO_BEM_HORARIO_FIM_SEMANA = '16h à meia-noite';
/** Intervalo entre partidas em dias úteis, segundo a Tabela de Frequência da RMTC. */
export const NATAL_DO_BEM_INTERVALO_DIAS_UTEIS_MIN = 60;
/** Intervalo entre partidas aos fins de semana e feriados, segundo a RMTC. */
export const NATAL_DO_BEM_INTERVALO_FIM_SEMANA_MIN = 40;

export const NATAL_DO_BEM_LINHAS: LinhaNatalDoBem[] = [
  {
    numero: '990',
    nome: 'T. Praça da Bíblia / Praça Cívica / Oscar Niemeyer',
    embarque: 'Plataforma A do Terminal Praça da Bíblia',
    pontoBusca: null,
  },
  {
    numero: '991',
    nome: 'T. Isidória / Flamboyant / Oscar Niemeyer',
    embarque: 'Plataforma B do Terminal Isidória',
    pontoBusca: '01417',
  },
];

/** Data (AAAA-MM-DD) em America/Sao_Paulo. */
function dataBrasilia(agora: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(agora);
}

/** true enquanto o Natal do Bem está em operação (13/11/2026 a 03/01/2027). */
export function isNatalDoBemAtivo(agora: Date = new Date()): boolean {
  const hoje = dataBrasilia(agora);
  return hoje >= NATAL_DO_BEM_INICIO && hoje <= NATAL_DO_BEM_FIM;
}

/**
 * Exceções de funcionamento do evento (Agência Goiás, oficial):
 * - 2026-12-21 (segunda): abertura excepcional, no horário habitual.
 * - 2026-12-24 (quinta): evento das 17h às 21h.
 * - 2026-12-31 (quinta): espaço fechado, sem evento.
 */
export const NATAL_DO_BEM_EXCECOES: Record<string, string> = {
  '2026-12-21': NATAL_DO_BEM_HORARIO_DIAS_UTEIS,
  '2026-12-24': '17h às 21h',
};

/** Dias sem operação por exceção do evento (31/12/2026: espaço fechado). */
export const NATAL_DO_BEM_DIAS_FECHADOS = ['2026-12-31'];

/**
 * Janela de operação de hoje, em Brasília: segunda-feira não há operação
 * (o evento funciona de terça a domingo), exceto a abertura excepcional
 * de 21/12; sábado e domingo usam a janela de fim de semana; terça a
 * sexta, a de dias úteis; 24/12 segue o horário do evento (17h–21h) e
 * 31/12 não há operação (espaço fechado). Feriados seguem a janela de
 * fim de semana — o texto do painel já avisa isso.
 */
export function janelaNatalDoBemHoje(agora: Date = new Date()): string {
  const hoje = dataBrasilia(agora);
  if (NATAL_DO_BEM_DIAS_FECHADOS.includes(hoje)) return 'Sem operação hoje';
  const excecao = NATAL_DO_BEM_EXCECOES[hoje];
  if (excecao) return `Hoje: ${excecao}`;
  const dia = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Sao_Paulo',
    weekday: 'short',
  }).format(agora);
  if (dia === 'Mon') return 'Sem operação hoje';
  if (dia === 'Sat' || dia === 'Sun') return `Hoje: ${NATAL_DO_BEM_HORARIO_FIM_SEMANA}`;
  return `Hoje: ${NATAL_DO_BEM_HORARIO_DIAS_UTEIS}`;
}
