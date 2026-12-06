import test from 'node:test';
import assert from 'node:assert/strict';
import { brasiliaParts, shouldFireRecurring, nextBusMinutes } from '../worker/cade-meu-bau-alerts.js';

// Decisão de disparo do alerta recorrente ("todo dia").
// 2026-12-06 foi um domingo — as datas fixas abaixo usam isso.

// --- brasiliaParts: dia e dia da semana em Brasília (UTC-3) ---

test('brasiliaParts: 01:00 UTC de domingo é sábado 22:00 em Brasília', () => {
  assert.deepEqual(brasiliaParts(Date.UTC(2026, 11, 6, 1, 0, 0)), { date: '2026-12-05', weekday: 6 });
});

test('brasiliaParts: 04:00 UTC de domingo é domingo 01:00 em Brasília', () => {
  assert.deepEqual(brasiliaParts(Date.UTC(2026, 11, 6, 4, 0, 0)), { date: '2026-12-06', weekday: 0 });
});

test('brasiliaParts: virada do dia às 03:00 UTC', () => {
  assert.deepEqual(brasiliaParts(Date.UTC(2026, 11, 7, 2, 59, 0)), { date: '2026-12-06', weekday: 0 });
  assert.deepEqual(brasiliaParts(Date.UTC(2026, 11, 7, 3, 0, 0)), { date: '2026-12-07', weekday: 1 });
});

// --- shouldFireRecurring: dia da semana + 1x por dia ---

const DOMINGO_01H = Date.UTC(2026, 11, 6, 4, 0, 0); // domingo, 01:00 em Brasília

test('shouldFireRecurring: dispara no dia escolhido quando ainda não disparou hoje', () => {
  assert.equal(shouldFireRecurring([0], null, DOMINGO_01H), true);
  assert.equal(shouldFireRecurring([0, 1, 2, 3, 4, 5, 6], null, DOMINGO_01H), true);
});

test('shouldFireRecurring: não dispara duas vezes no mesmo dia', () => {
  assert.equal(shouldFireRecurring([0], '2026-12-06', DOMINGO_01H), false);
});

test('shouldFireRecurring: dispara de novo no dia seguinte', () => {
  assert.equal(shouldFireRecurring([0], '2026-12-05', DOMINGO_01H), true);
});

test('shouldFireRecurring: não dispara fora dos dias escolhidos', () => {
  assert.equal(shouldFireRecurring([1, 2, 3, 4, 5], null, DOMINGO_01H), false);
  assert.equal(shouldFireRecurring([1], '2026-12-05', DOMINGO_01H), false);
});

test('shouldFireRecurring: sem dias não dispara', () => {
  assert.equal(shouldFireRecurring([], null, DOMINGO_01H), false);
  assert.equal(shouldFireRecurring(null, null, DOMINGO_01H), false);
});

// --- nextBusMinutes: sem previsão não dispara ---

test('nextBusMinutes: sem horários ou SEM PREVISÃO retorna null', () => {
  assert.equal(nextBusMinutes([]), null);
  assert.equal(nextBusMinutes(null), null);
  assert.equal(nextBusMinutes([{ proximo: 'SEM PREVISÃO' }]), null);
  assert.equal(nextBusMinutes([{ proximo: '' }]), null);
  assert.equal(nextBusMinutes([{ proximo: undefined }]), null);
});

test('nextBusMinutes: "agora" vale 0 e minutos são extraídos', () => {
  assert.equal(nextBusMinutes([{ proximo: 'agora' }]), 0);
  assert.equal(nextBusMinutes([{ proximo: 'Chegando agora' }]), 0);
  assert.equal(nextBusMinutes([{ proximo: '12 min' }]), 12);
  assert.equal(nextBusMinutes([{ proximo: '5' }]), 5);
  assert.equal(nextBusMinutes([{ proximo: 'sem número' }]), null);
});
