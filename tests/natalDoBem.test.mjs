import test from 'node:test';
import assert from 'node:assert/strict';
import {
  NATAL_DO_BEM_LINHAS,
  NATAL_DO_BEM_INICIO,
  NATAL_DO_BEM_FIM,
  NATAL_DO_BEM_TARIFA,
  NATAL_DO_BEM_HORARIO_DIAS_UTEIS,
  NATAL_DO_BEM_HORARIO_FIM_SEMANA,
  NATAL_DO_BEM_INTERVALO_DIAS_UTEIS_MIN,
  NATAL_DO_BEM_INTERVALO_FIM_SEMANA_MIN,
  isNatalDoBemAtivo,
  janelaNatalDoBemHoje,
} from '../utils/natalDoBem.ts';

// Datas com offset explícito de Brasília para não depender do fuso da máquina.
// 2026-11-13 é sexta (1º dia); 2027-01-03 é domingo (último dia).

test('dados oficiais: 990 e 991 com trajetos, embarque e tarifa de R$ 4,30', () => {
  assert.equal(NATAL_DO_BEM_LINHAS.length, 2);
  const l990 = NATAL_DO_BEM_LINHAS.find(l => l.numero === '990');
  const l991 = NATAL_DO_BEM_LINHAS.find(l => l.numero === '991');
  assert.ok(l990 && l991);
  assert.equal(l990.nome, 'T. Praça da Bíblia / Praça Cívica / Oscar Niemeyer');
  assert.equal(l990.embarque, 'Plataforma A do Terminal Praça da Bíblia');
  assert.equal(l991.nome, 'T. Isidória / Flamboyant / Oscar Niemeyer');
  assert.equal(l991.embarque, 'Plataforma B do Terminal Isidória');
  assert.equal(NATAL_DO_BEM_TARIFA, 4.30);
  assert.equal(NATAL_DO_BEM_INICIO, '2026-11-13');
  assert.equal(NATAL_DO_BEM_FIM, '2027-01-03');
});

test('horários oficiais: ter–sex 18h–23h; sáb/dom/feriados 16h–00h; intervalos RMTC', () => {
  assert.equal(NATAL_DO_BEM_HORARIO_DIAS_UTEIS, '18h às 23h');
  assert.equal(NATAL_DO_BEM_HORARIO_FIM_SEMANA, '16h à meia-noite');
  assert.equal(NATAL_DO_BEM_INTERVALO_DIAS_UTEIS_MIN, 60);
  assert.equal(NATAL_DO_BEM_INTERVALO_FIM_SEMANA_MIN, 40);
});

test('ponto de busca ao vivo: 991 tem ponto confirmado; 990 não tem (sem dado inventado)', () => {
  const l990 = NATAL_DO_BEM_LINHAS.find(l => l.numero === '990');
  const l991 = NATAL_DO_BEM_LINHAS.find(l => l.numero === '991');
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
