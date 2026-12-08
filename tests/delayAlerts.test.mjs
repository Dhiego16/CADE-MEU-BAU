import test from 'node:test';
import assert from 'node:assert/strict';
import { checkDelay, resetDelayTrack, __resetDelayStore, DELAY_THRESHOLD_MIN } from '../utils/delayAlerts.ts';
import { formatClockTime } from '../utils/predictionSource.ts';

const T0 = new Date(2026, 11, 8, 6, 45, 0).getTime(); // 06:45
const KEY = '31700::328';
const MIN = 60_000;

test('checkDelay: primeira leitura só estabelece a base, não avisa', () => {
  __resetDelayStore();
  assert.equal(checkDelay(KEY, '328', '31700', '15', '30', T0), null);
});

test('checkDelay: escorregou 10 min em relação à primeira previsão, avisa', () => {
  __resetDelayStore();
  assert.equal(checkDelay(KEY, '328', '31700', '15', '30', T0), null);
  // 5 min depois, a previsão foi de 15 para 20 min: chegada prevista 07:00 -> 07:10.
  const alert = checkDelay(KEY, '328', '31700', '20', '35', T0 + 5 * MIN);
  assert.ok(alert);
  assert.equal(alert.delayMin, DELAY_THRESHOLD_MIN);
  assert.equal(alert.firstTime, formatClockTime(T0 + 15 * MIN)); // "07:00"
  assert.equal(alert.nextTime, formatClockTime(T0 + 5 * MIN + 35 * MIN)); // "07:25"
  assert.equal(alert.lineNumber, '328');
  assert.equal(alert.stopSource, '31700');
});

test('checkDelay: escorregou menos que 10 min, não avisa', () => {
  __resetDelayStore();
  checkDelay(KEY, '328', '31700', '15', '30', T0);
  // 5 min depois, previsão 17 min: chegada prevista 07:00 -> 07:07.
  assert.equal(checkDelay(KEY, '328', '31700', '17', '30', T0 + 5 * MIN), null);
});

test('checkDelay: ônibus no horário não avisa (ETA cai junto com o tempo)', () => {
  __resetDelayStore();
  checkDelay(KEY, '328', '31700', '15', '30', T0);
  // 5 min depois, ETA 10 min: chegada prevista continua 07:00.
  assert.equal(checkDelay(KEY, '328', '31700', '10', '25', T0 + 5 * MIN), null);
  // 10 min depois, ETA 5 min: chegada prevista continua 07:00.
  assert.equal(checkDelay(KEY, '328', '31700', '5', '20', T0 + 10 * MIN), null);
});

test('checkDelay: avisa uma só vez por ônibus', () => {
  __resetDelayStore();
  checkDelay(KEY, '328', '31700', '15', '30', T0);
  assert.ok(checkDelay(KEY, '328', '31700', '20', '35', T0 + 5 * MIN));
  // Atrasou ainda mais (25 min): já avisado, não repete.
  assert.equal(checkDelay(KEY, '328', '31700', '25', '40', T0 + 10 * MIN), null);
});

test('checkDelay: ônibus novo no lugar recomeça o acompanhamento', () => {
  __resetDelayStore();
  checkDelay(KEY, '328', '31700', '15', '30', T0);
  // Previsão pula de 15 para 60 min: é outro ônibus; recomeça sem avisar.
  assert.equal(checkDelay(KEY, '328', '31700', '60', '75', T0 + 5 * MIN), null);
  // Esse novo ônibus escorrega 10 min depois: aí sim avisa.
  assert.ok(checkDelay(KEY, '328', '31700', '65', '80', T0 + 10 * MIN));
});

test('checkDelay: sem previsão não mexe no acompanhamento', () => {
  __resetDelayStore();
  checkDelay(KEY, '328', '31700', '15', '30', T0);
  assert.equal(checkDelay(KEY, '328', '31700', 'SEM PREVISÃO', '30', T0 + 5 * MIN), null);
  // Quando volta, a base continua a primeira previsão.
  assert.ok(checkDelay(KEY, '328', '31700', '20', '35', T0 + 5 * MIN));
});

test('checkDelay: próxima opção em HH:MM e sem próxima opção', () => {
  __resetDelayStore();
  checkDelay(KEY, '328', '31700', '15', '07:40', T0);
  const alert = checkDelay(KEY, '328', '31700', '20', '07:40', T0 + 5 * MIN);
  assert.equal(alert?.nextTime, '07:40');

  __resetDelayStore();
  checkDelay(KEY, '328', '31700', '15', 'SEM PREVISÃO', T0);
  const noNext = checkDelay(KEY, '328', '31700', '20', 'SEM PREVISÃO', T0 + 5 * MIN);
  assert.equal(noNext?.nextTime, null);
});

test('checkDelay: resetDelayTrack esquece o acompanhamento', () => {
  __resetDelayStore();
  checkDelay(KEY, '328', '31700', '15', '30', T0);
  resetDelayTrack(KEY);
  // Depois do reset, a próxima leitura vira a nova base.
  assert.equal(checkDelay(KEY, '328', '31700', '20', '35', T0 + 5 * MIN), null);
});
