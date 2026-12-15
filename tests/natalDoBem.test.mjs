import test from 'node:test';
import assert from 'node:assert/strict';
import {
  NATAL_DO_BEM_LINHAS,
  NATAL_DO_BEM_INICIO,
  NATAL_DO_BEM_FIM,
  NATAL_DO_BEM_TARIFA,
  NATAL_DO_BEM_HORARIO_DIAS_UTEIS,
  NATAL_DO_BEM_HORARIO_FIM_SEMANA,
  NATAL_DO_BEM_HORARIO_989_DIAS_UTEIS,
  NATAL_DO_BEM_HORARIO_989_FIM_SEMANA,
  NATAL_DO_BEM_INTERVALO_DIAS_UTEIS_MIN,
  NATAL_DO_BEM_INTERVALO_FIM_SEMANA_MIN,
  NATAL_DO_BEM_EXPANDIDO_INICIAL,
  NATAL_DO_BEM_DATAS_ESPECIAIS,
  isNatalDoBemAtivo,
  janelaNatalDoBemHoje,
  janelaNatalDoBemHojeLinha,
  alternarPainelNatalDoBem,
  mostrarPainelNatalDoBem,
} from '../utils/natalDoBem.ts';

// Datas com offset explícito de Brasília para não depender do fuso da máquina.
// 2026-11-13 é sexta (1º dia); 2027-01-03 é domingo (último dia).

test('dados oficiais: 989 gratuita, 990 e 991 com trajetos, embarque e tarifa de R$ 4,30', () => {
  assert.equal(NATAL_DO_BEM_LINHAS.length, 3);
  const l989 = NATAL_DO_BEM_LINHAS.find(l => l.numero === '989');
  const l990 = NATAL_DO_BEM_LINHAS.find(l => l.numero === '990');
  const l991 = NATAL_DO_BEM_LINHAS.find(l => l.numero === '991');
  assert.ok(l989 && l990 && l991);
  assert.equal(l989.nome, 'T. Praça da Bíblia / Praça Cívica / Oscar Niemeyer');
  assert.equal(l989.gratuita, true);
  assert.equal(l989.embarque, 'Praça Cívica — ao lado do ponto do BRT nº 1401, Rua 82 (anel interno), abrigo provisório');
  assert.equal(l990.nome, 'T. Praça da Bíblia / Praça Cívica / Oscar Niemeyer');
  assert.equal(l990.gratuita, false);
  assert.equal(l990.embarque, 'Plataforma A do Terminal Praça da Bíblia');
  assert.equal(l991.nome, 'T. Isidória / Flamboyant / Oscar Niemeyer');
  assert.equal(l991.gratuita, false);
  assert.equal(l991.embarque, 'Plataforma B do Terminal Isidória');
  assert.equal(NATAL_DO_BEM_TARIFA, 4.30);
  assert.equal(NATAL_DO_BEM_INICIO, '2026-11-13');
  assert.equal(NATAL_DO_BEM_FIM, '2027-01-03');
});

test('horários oficiais: 990/991 ter–sex 18h–23h e 989 17h30–23h50; fins de semana', () => {
  assert.equal(NATAL_DO_BEM_HORARIO_DIAS_UTEIS, '18h às 23h');
  assert.equal(NATAL_DO_BEM_HORARIO_FIM_SEMANA, '16h à meia-noite');
  assert.equal(NATAL_DO_BEM_HORARIO_989_DIAS_UTEIS, '17h30 às 23h50');
  assert.equal(NATAL_DO_BEM_HORARIO_989_FIM_SEMANA, '16h às 23h50');
  assert.equal(NATAL_DO_BEM_INTERVALO_DIAS_UTEIS_MIN, 60);
  assert.equal(NATAL_DO_BEM_INTERVALO_FIM_SEMANA_MIN, 40);
  const l989 = NATAL_DO_BEM_LINHAS.find(l => l.numero === '989');
  // A RMTC não publica Tabela de Frequência da 989: sem intervalo inventado.
  assert.equal(l989.intervaloDiasUteisMin, null);
  assert.equal(l989.intervaloFimSemanaMin, null);
});

test('ponto de busca ao vivo: 989 e 991 têm ponto confirmado; 990 não tem (sem dado inventado)', () => {
  const l989 = NATAL_DO_BEM_LINHAS.find(l => l.numero === '989');
  const l990 = NATAL_DO_BEM_LINHAS.find(l => l.numero === '990');
  const l991 = NATAL_DO_BEM_LINHAS.find(l => l.numero === '991');
  assert.equal(l989.pontoBusca, '1401');
  assert.equal(l991.pontoBusca, '01417');
  assert.equal(l990.pontoBusca, null);
});

test('isNatalDoBemAtivo: fora do período é falso; dentro é verdadeiro', () => {
  assert.equal(isNatalDoBemAtivo(new Date('2026-11-12T12:00:00-03:00')), false);
  assert.equal(isNatalDoBemAtivo(new Date('2026-11-13T12:00:00-03:00')), true);
  assert.equal(isNatalDoBemAtivo(new Date('2026-12-10T18:00:00-03:00')), true);
  assert.equal(isNatalDoBemAtivo(new Date('2027-01-03T12:00:00-03:00')), true);
  assert.equal(isNatalDoBemAtivo(new Date('2027-01-04T12:00:00-03:00')), false);
});

test('janelaNatalDoBemHoje: segunda sem operação; quinta dia útil; sábado fim de semana', () => {
  assert.equal(janelaNatalDoBemHoje(new Date('2026-12-14T12:00:00-03:00')), 'Sem operação hoje');
  assert.equal(janelaNatalDoBemHoje(new Date('2026-12-10T12:00:00-03:00')), 'Hoje: 18h às 23h');
  assert.equal(janelaNatalDoBemHoje(new Date('2026-12-12T12:00:00-03:00')), 'Hoje: 16h à meia-noite');
  assert.equal(janelaNatalDoBemHoje(new Date('2026-12-13T12:00:00-03:00')), 'Hoje: 16h à meia-noite');
});

test('janelaNatalDoBemHoje: exceções do evento (21/12 abre; 24/12 17h–21h; 31/12 fechado)', () => {
  // 2026-12-21 é segunda: abertura excepcional no horário habitual.
  assert.equal(janelaNatalDoBemHoje(new Date('2026-12-21T12:00:00-03:00')), 'Hoje: 18h às 23h');
  // 2026-12-24 é quinta: evento das 17h às 21h.
  assert.equal(janelaNatalDoBemHoje(new Date('2026-12-24T12:00:00-03:00')), 'Hoje: 17h às 21h');
  // 2026-12-31 é quinta: espaço fechado, sem operação.
  assert.equal(janelaNatalDoBemHoje(new Date('2026-12-31T12:00:00-03:00')), 'Sem operação hoje');
});

test('janelaNatalDoBemHojeLinha: 989 usa as janelas próprias; 990 segue as pagas', () => {
  const l989 = NATAL_DO_BEM_LINHAS.find(l => l.numero === '989');
  const l990 = NATAL_DO_BEM_LINHAS.find(l => l.numero === '990');
  // Quinta 10/12: dia útil — 989 17h30–23h50, 990 18h–23h.
  assert.equal(janelaNatalDoBemHojeLinha(l989, new Date('2026-12-10T12:00:00-03:00')), 'Hoje: 17h30 às 23h50');
  assert.equal(janelaNatalDoBemHojeLinha(l990, new Date('2026-12-10T12:00:00-03:00')), 'Hoje: 18h às 23h');
  // Sábado 12/12: fim de semana — 989 16h–23h50, 990 16h à meia-noite.
  assert.equal(janelaNatalDoBemHojeLinha(l989, new Date('2026-12-12T12:00:00-03:00')), 'Hoje: 16h às 23h50');
  assert.equal(janelaNatalDoBemHojeLinha(l990, new Date('2026-12-12T12:00:00-03:00')), 'Hoje: 16h à meia-noite');
  // Segunda 21/12: abertura excepcional no horário habitual de cada linha.
  assert.equal(janelaNatalDoBemHojeLinha(l989, new Date('2026-12-21T12:00:00-03:00')), 'Hoje: 17h30 às 23h50');
  // 24/12: janela do evento para todas; 31/12: fechado para todas.
  assert.equal(janelaNatalDoBemHojeLinha(l989, new Date('2026-12-24T12:00:00-03:00')), 'Hoje: 17h às 21h');
  assert.equal(janelaNatalDoBemHojeLinha(l989, new Date('2026-12-31T12:00:00-03:00')), 'Sem operação hoje');
});

test('datas especiais de dezembro: 21/12 abre, 22/12 Zé Ramalho, 24/12 reduzido, 31/12 fechado', () => {
  // Agência Goiás (Governo de Goiás), oficial — datas do evento no CCON.
  assert.deepEqual(
    NATAL_DO_BEM_DATAS_ESPECIAIS.map(d => d.data),
    ['2026-12-21', '2026-12-22', '2026-12-24', '2026-12-31'],
  );
  const por = data => NATAL_DO_BEM_DATAS_ESPECIAIS.find(d => d.data === data);
  assert.match(por('2026-12-21').rotulo, /21\/12 \(segunda\)/);
  assert.match(por('2026-12-21').descricao, /Abertura excepcional.*18h às 23h/);
  assert.match(por('2026-12-22').descricao, /Show de Zé Ramalho/);
  assert.match(por('2026-12-24').descricao, /17h às 21h/);
  assert.match(por('2026-12-31').descricao, /Fechado/);
  // Todas dentro da validade do painel (até 03/01/2027) e sem emoji.
  for (const d of NATAL_DO_BEM_DATAS_ESPECIAIS) {
    assert.ok(d.data >= NATAL_DO_BEM_INICIO && d.data <= NATAL_DO_BEM_FIM);
    assert.doesNotMatch(`${d.rotulo} ${d.descricao}`, /\p{Extended_Pictographic}/u);
  }
  // Validade mantida: visível em 03/01/2027, some em 04/01/2027.
  assert.equal(mostrarPainelNatalDoBem({ buscaAtiva: false, agora: new Date('2027-01-03T12:00:00-03:00') }), true);
  assert.equal(mostrarPainelNatalDoBem({ buscaAtiva: false, agora: new Date('2027-01-04T12:00:00-03:00') }), false);
});

test('painel compacto: começa recolhido (só a barrinha) e alterna ao tocar', () => {
  // Estado inicial: recolhido — só o nome aparece.
  assert.equal(NATAL_DO_BEM_EXPANDIDO_INICIAL, false);
  // Tocar na barrinha expande; tocar de novo recolhe.
  assert.equal(alternarPainelNatalDoBem(false), true);
  assert.equal(alternarPainelNatalDoBem(true), false);
});

test('mostrarPainelNatalDoBem: aparece sem busca no período; some com busca ativa ou fora do período', () => {
  const dentro = new Date('2026-12-10T18:00:00-03:00');
  // Sem busca e dentro do evento: a barrinha aparece.
  assert.equal(mostrarPainelNatalDoBem({ buscaAtiva: false, agora: dentro }), true);
  // Com busca ativa (resultado, carregando ou erro): some por completo.
  assert.equal(mostrarPainelNatalDoBem({ buscaAtiva: true, agora: dentro }), false);
  // Fora do período (após 03/01/2027): some mesmo sem busca.
  const fora = new Date('2027-01-04T12:00:00-03:00');
  assert.equal(mostrarPainelNatalDoBem({ buscaAtiva: false, agora: fora }), false);
  assert.equal(mostrarPainelNatalDoBem({ buscaAtiva: true, agora: fora }), false);
});
