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
// - Linha gratuita 989 (mesmo artigo "Veja como chegar", seção
//   "Transporte gratuito"):
//   - 989: T. Praça da Bíblia / Praça Cívica / Oscar Niemeyer; GRATUITA;
//     ter–sex 17h30–23h50; sáb, dom e feriados 16h–23h50; viagem direta,
//     sem paradas para embarque/desembarque no trajeto.
//   - Embarque: ao lado do ponto do BRT nº 1401, na Rua 82, no anel
//     interno da Praça Cívica, em abrigo provisório; entrada pela porta
//     traseira, sem cobrança de tarifa.
//   - A RMTC NÃO tem Tabela de Frequência da 989 (a página 989.html
//     devolve 404, checado em 2026-12-10) — por isso a 989 não publica
//     intervalo entre partidas neste app: nenhum intervalo foi confirmado.
//   - O mesmo artigo cita outra rota gratuita, iniciativa do Flamboyant
//     Shopping Center, com embarque no shopping e destino ao CCON — sem
//     número de linha nem horários publicados. Ela aparece no painel só
//     como nota, não como linha.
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
// Show de Zé Ramalho em 22/12 e horários especiais confirmados de novo na
// Agência Goiás, "Natal do Bem 2026 tem novas atrações e programação
// gratuita" (relido em 2026-12-15):
// https://agencia.go.gov.br/natal-do-bem-abre-com-novidades-e-atrai-familias-a-goiania/
// - 21/12 (segunda): aberto excepcionalmente, das 18 às 23 horas;
// - 22/12: show de Zé Ramalho;
// - 24/12: das 17 às 21 horas;
// - 31/12: fechado.
// São datas/horários do EVENTO no Centro Cultural Oscar Niemeyer; o painel
// lista como datas especiais do evento, sem afirmar horário de linha novo.
//
// Verificação ao vivo (2026-12-10, ~18h, quinta-feira):
// - 991 aparece nas previsões da RMTC nos pontos 01417, 07675, 09121 e
//   09742 (região do Flamboyant), nos dois sentidos — por isso o painel
//   oferece "Ver horários ao vivo" para a 991 no ponto 01417.
// - 989 aparece ao vivo no ponto 1401 (Praça Cívica): 989 → OSCAR
//   NIEMEYER, 6 min, seguinte 36 min (checado 2026-12-10 18:23). O ponto
//   1401 NÃO está em pontos.json (433 paradas), mas o botão do painel usa
//   o número forçado direto na /api/ponto, então funciona mesmo assim.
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
  /** true quando a linha é gratuita (989); false quando cobra R$ 4,30. */
  gratuita: boolean;
  /** Janela de operação em dias úteis (ter–sex) desta linha. */
  horarioDiasUteis: string;
  /** Janela de operação aos fins de semana e feriados desta linha. */
  horarioFimSemana: string;
  /**
   * Intervalo entre partidas em dias úteis (min), segundo a Tabela de
   * Frequência da RMTC — null quando a RMTC não publica a tabela da linha
   * (caso da 989: a página 989.html devolve 404).
   */
  intervaloDiasUteisMin: number | null;
  /** Intervalo entre partidas aos fins de semana e feriados (min), ou null. */
  intervaloFimSemanaMin: number | null;
  /**
   * Ponto com previsão ao vivo confirmada na RMTC para esta linha, ou null
   * quando nenhum ponto conhecido devolve a linha ao vivo. Não precisa
   * estar em pontos.json: o botão do painel busca o número forçado.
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
/** Janela da 989 gratuita em dias úteis (ter–sex): 17h30 às 23h50. */
export const NATAL_DO_BEM_HORARIO_989_DIAS_UTEIS = '17h30 às 23h50';
/** Janela da 989 gratuita aos fins de semana e feriados: 16h às 23h50. */
export const NATAL_DO_BEM_HORARIO_989_FIM_SEMANA = '16h às 23h50';
/** Intervalo entre partidas em dias úteis, segundo a Tabela de Frequência da RMTC. */
export const NATAL_DO_BEM_INTERVALO_DIAS_UTEIS_MIN = 60;
/** Intervalo entre partidas aos fins de semana e feriados, segundo a RMTC. */
export const NATAL_DO_BEM_INTERVALO_FIM_SEMANA_MIN = 40;

export const NATAL_DO_BEM_LINHAS: LinhaNatalDoBem[] = [
  {
    numero: '989',
    nome: 'T. Praça da Bíblia / Praça Cívica / Oscar Niemeyer',
    embarque: 'Praça Cívica — ao lado do ponto do BRT nº 1401, Rua 82 (anel interno), abrigo provisório',
    gratuita: true,
    horarioDiasUteis: NATAL_DO_BEM_HORARIO_989_DIAS_UTEIS,
    horarioFimSemana: NATAL_DO_BEM_HORARIO_989_FIM_SEMANA,
    intervaloDiasUteisMin: null,
    intervaloFimSemanaMin: null,
    pontoBusca: '1401',
  },
  {
    numero: '990',
    nome: 'T. Praça da Bíblia / Praça Cívica / Oscar Niemeyer',
    embarque: 'Plataforma A do Terminal Praça da Bíblia',
    gratuita: false,
    horarioDiasUteis: NATAL_DO_BEM_HORARIO_DIAS_UTEIS,
    horarioFimSemana: NATAL_DO_BEM_HORARIO_FIM_SEMANA,
    intervaloDiasUteisMin: NATAL_DO_BEM_INTERVALO_DIAS_UTEIS_MIN,
    intervaloFimSemanaMin: NATAL_DO_BEM_INTERVALO_FIM_SEMANA_MIN,
    pontoBusca: null,
  },
  {
    numero: '991',
    nome: 'T. Isidória / Flamboyant / Oscar Niemeyer',
    embarque: 'Plataforma B do Terminal Isidória',
    gratuita: false,
    horarioDiasUteis: NATAL_DO_BEM_HORARIO_DIAS_UTEIS,
    horarioFimSemana: NATAL_DO_BEM_HORARIO_FIM_SEMANA,
    intervaloDiasUteisMin: NATAL_DO_BEM_INTERVALO_DIAS_UTEIS_MIN,
    intervaloFimSemanaMin: NATAL_DO_BEM_INTERVALO_FIM_SEMANA_MIN,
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
 * - 2026-12-21 (segunda): abertura excepcional, no horário habitual
 *   (cada linha usa a sua janela de dia útil).
 * - 2026-12-24 (quinta): evento das 17h às 21h (janela fixa p/ as linhas).
 * - 2026-12-31 (quinta): espaço fechado, sem evento.
 */
export const NATAL_DO_BEM_EXCECOES_FIXAS: Record<string, string> = {
  '2026-12-24': '17h às 21h',
};

/** Dias de abertura excepcional (segundas que abrem): 21/12/2026. */
export const NATAL_DO_BEM_DIAS_ABERTURA_EXCEPCIONAL = ['2026-12-21'];

/** Dias sem operação por exceção do evento (31/12/2026: espaço fechado). */
export const NATAL_DO_BEM_DIAS_FECHADOS = ['2026-12-31'];

export interface DataEspecialNatalDoBem {
  /** Data ISO (AAAA-MM-DD) da data especial. */
  data: string;
  /** Rótulo curto exibido no painel, ex.: "21/12 (segunda)". */
  rotulo: string;
  /** O que acontece nesse dia no evento (Centro Cultural Oscar Niemeyer). */
  descricao: string;
}

/**
 * Datas especiais de dezembro do EVENTO no Centro Cultural Oscar Niemeyer
 * (Agência Goiás / Governo de Goiás, oficial — ver cabeçalho deste arquivo).
 * São datas do evento, não horários novos das linhas 989/990/991.
 */
export const NATAL_DO_BEM_DATAS_ESPECIAIS: DataEspecialNatalDoBem[] = [
  {
    data: '2026-12-21',
    rotulo: '21/12 (segunda)',
    descricao: 'Abertura excepcional do evento, das 18h às 23h — segunda normalmente é fechado.',
  },
  {
    data: '2026-12-22',
    rotulo: '22/12 (terça)',
    descricao: 'Show de Zé Ramalho.',
  },
  {
    data: '2026-12-24',
    rotulo: '24/12 (quinta)',
    descricao: 'Véspera de Natal: evento em horário reduzido, das 17h às 21h.',
  },
  {
    data: '2026-12-31',
    rotulo: '31/12 (quinta)',
    descricao: 'Fechado — sem evento nesse dia.',
  },
];

/**
 * Janela de operação de hoje, em Brasília, para as janelas dadas:
 * segunda-feira não há operação (o evento funciona de terça a domingo),
 * exceto a abertura excepcional de 21/12; sábado e domingo usam a janela
 * de fim de semana; terça a sexta, a de dias úteis; 24/12 segue o horário
 * do evento (17h–21h) e 31/12 não há operação (espaço fechado). Feriados
 * seguem a janela de fim de semana — o texto do painel já avisa isso.
 */
function janelaHojePara(horarioDiasUteis: string, horarioFimSemana: string, agora: Date): string {
  const hoje = dataBrasilia(agora);
  if (NATAL_DO_BEM_DIAS_FECHADOS.includes(hoje)) return 'Sem operação hoje';
  const fixa = NATAL_DO_BEM_EXCECOES_FIXAS[hoje];
  if (fixa) return `Hoje: ${fixa}`;
  const dia = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Sao_Paulo',
    weekday: 'short',
  }).format(agora);
  if (dia === 'Mon' && !NATAL_DO_BEM_DIAS_ABERTURA_EXCEPCIONAL.includes(hoje)) return 'Sem operação hoje';
  if (dia === 'Sat' || dia === 'Sun') return `Hoje: ${horarioFimSemana}`;
  return `Hoje: ${horarioDiasUteis}`;
}

/** Janela de hoje das linhas pagas 990/991. */
export function janelaNatalDoBemHoje(agora: Date = new Date()): string {
  return janelaHojePara(NATAL_DO_BEM_HORARIO_DIAS_UTEIS, NATAL_DO_BEM_HORARIO_FIM_SEMANA, agora);
}

/** Janela de hoje de uma linha (a 989 tem janelas próprias). */
export function janelaNatalDoBemHojeLinha(linha: LinhaNatalDoBem, agora: Date = new Date()): string {
  return janelaHojePara(linha.horarioDiasUteis, linha.horarioFimSemana, agora);
}

/** Estado inicial do painel na Busca: recolhido — só a barrinha com o nome. */
export const NATAL_DO_BEM_EXPANDIDO_INICIAL = false;

/** Alterna o painel entre recolhido e expandido ao tocar na barrinha. */
export function alternarPainelNatalDoBem(expandido: boolean): boolean {
  return !expandido;
}

/**
 * true quando a barrinha do Natal do Bem deve aparecer na Busca: só
 * enquanto o evento está em operação e sem busca ativa. Assim que o
 * usuário pesquisa um ponto (resultado na tela, busca carregando ou erro
 * de busca), o balão some por completo — nem a barrinha aparece.
 */
export function mostrarPainelNatalDoBem(
  { buscaAtiva, agora = new Date() }: { buscaAtiva: boolean; agora?: Date },
): boolean {
  return !buscaAtiva && isNatalDoBemAtivo(agora);
}
