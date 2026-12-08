import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectVanished, mergeVanished, VANISHED_TTL_MS,
} from '../utils/vanishedBuses.ts';

const NOW = new Date(2026, 11, 8, 10, 0, 0).getTime();
const line = (number, nextArrival, subsequentArrival = '25', stopSource = '31700') => ({
  id: `api-${stopSource}-${number}-0`,
  number,
  name: number,
  origin: '',
  destination: 'TERMINAL CANEDO',
  schedules: [],
  frequencyMinutes: 0,
  status: 'Normal',
  nextArrival,
  subsequentArrival,
  stopSource,
});

test('detectVanished: linha com 12 min que some da tabela some mesmo', () => {
  const out = detectVanished(
    [line('328', '12', '25'), line('327', '8')],
    [line('327', '7')],
    NOW,
  );
  assert.equal(out.length, 1);
  assert.equal(out[0].number, '328');
  assert.equal(out[0].key, '31700::328');
  assert.equal(out[0].lastEtaMin, 12);
  assert.equal(out[0].lastSubsequent, '25');
  assert.equal(out[0].destination, 'TERMINAL CANEDO');
  assert.equal(out[0].vanishedAt, NOW);
});

test('detectVanished: ETA de 1 min sumindo é chegada, não sumiço', () => {
  const out = detectVanished([line('328', '1')], [], NOW);
  assert.deepEqual(out, []);
  assert.deepEqual(detectVanished([line('328', 'AGORA')], [line('327', '5')], NOW), []);
});

test('detectVanished: leitura nova vazia (feed morto ou madrugada) não gera sumiço', () => {
  assert.deepEqual(detectVanished([line('328', '12')], [], NOW), []);
  assert.deepEqual(detectVanished([], [line('327', '5')], NOW), []);
});

test('detectVanished: linha que fica SEM PREVISÃO na tabela sumiu', () => {
  const out = detectVanished(
    [line('328', '12')],
    [line('328', 'SEM PREVISÃO')],
    NOW,
  );
  assert.equal(out.length, 1);
  assert.equal(out[0].number, '328');
});

test('detectVanished: linha que vira APROX continua com previsão, não sumiu', () => {
  const out = detectVanished(
    [line('328', '12')],
    [line('328', 'APROX 15')],
    NOW,
  );
  assert.deepEqual(out, []);
});

test('detectVanished: previsão sem número antes não conta', () => {
  assert.deepEqual(
    detectVanished([line('328', 'SEM PREVISÃO')], [line('327', '5')], NOW),
    [],
  );
});

test('mergeVanished: expira depois do TTL e tira a linha que voltou', () => {
  const old = {
    key: '31700::328', stopSource: '31700', number: '328', destination: 'X',
    lastEtaMin: 12, lastSubsequent: '25', vanishedAt: NOW - VANISHED_TTL_MS - 1000,
  };
  const back = {
    key: '31700::327', stopSource: '31700', number: '327', destination: 'X',
    lastEtaMin: 8, lastSubsequent: '20', vanishedAt: NOW - 60_000,
  };
  const fresh = {
    key: '31700::329', stopSource: '31700', number: '329', destination: 'X',
    lastEtaMin: 15, lastSubsequent: '30', vanishedAt: NOW,
  };
  const out = mergeVanished([old, back], [fresh], [line('327', '6')], NOW);
  assert.deepEqual(out.map(v => v.number), ['329']);
});

test('mergeVanished: não duplica a mesma linha, vale o primeiro sumiço', () => {
  const first = {
    key: '31700::328', stopSource: '31700', number: '328', destination: 'X',
    lastEtaMin: 12, lastSubsequent: '25', vanishedAt: NOW - 120_000,
  };
  const again = { ...first, vanishedAt: NOW };
  const out = mergeVanished([first], [again], [line('327', '5')], NOW);
  assert.equal(out.length, 1);
  assert.equal(out[0].vanishedAt, NOW - 120_000);
});
