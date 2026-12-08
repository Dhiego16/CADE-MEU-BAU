import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyPredictionSource, formatSignalAge, formatClockTime,
} from '../utils/predictionSource.ts';

test('classify: APROX é programado, mesmo com veículo ao vivo', () => {
  assert.equal(classifyPredictionSource('APROX 15', true), 'scheduled');
  assert.equal(classifyPredictionSource('aprox 8', false), 'scheduled');
});

test('classify: horário de tabela HH:MM é programado', () => {
  assert.equal(classifyPredictionSource('12:30', true), 'scheduled');
  assert.equal(classifyPredictionSource('7:40', null), 'scheduled');
});

test('classify: contagem regressiva com veículo ao vivo é ao vivo', () => {
  assert.equal(classifyPredictionSource('5', true), 'live');
  assert.equal(classifyPredictionSource('AGORA', true), 'live');
});

test('classify: contagem sem veículo ao vivo é programado', () => {
  assert.equal(classifyPredictionSource('5', false), 'scheduled');
  assert.equal(classifyPredictionSource('AGORA', false), 'scheduled');
});

test('classify: contagem sem saber do veículo é desconhecido', () => {
  assert.equal(classifyPredictionSource('5', null), 'unknown');
  assert.equal(classifyPredictionSource('AGORA', null), 'unknown');
});

test('classify: sem previsão não tem selo', () => {
  assert.equal(classifyPredictionSource('SEM PREVISÃO', true), 'unknown');
  assert.equal(classifyPredictionSource('', true), 'unknown');
  assert.equal(classifyPredictionSource(null, true), 'unknown');
  assert.equal(classifyPredictionSource(undefined, false), 'unknown');
});

test('formatSignalAge: nunca houve sinal dá null', () => {
  assert.equal(formatSignalAge(null), null);
});

test('formatSignalAge: minutos e horas', () => {
  const now = new Date(2026, 11, 8, 10, 0, 0).getTime();
  assert.equal(formatSignalAge(now - 30_000, now), 'sem sinal há menos de 1 min');
  assert.equal(formatSignalAge(now - 4 * 60_000, now), 'sem sinal há 4 min');
  assert.equal(formatSignalAge(now - 65 * 60_000, now), 'sem sinal há 1 h');
  assert.equal(formatSignalAge(now + 60_000, now), 'sem sinal há menos de 1 min');
});

test('formatClockTime: HH:MM com zero à esquerda', () => {
  assert.equal(formatClockTime(new Date(2026, 11, 8, 7, 40).getTime()), '07:40');
  assert.equal(formatClockTime(new Date(2026, 11, 8, 18, 5).getTime()), '18:05');
});
