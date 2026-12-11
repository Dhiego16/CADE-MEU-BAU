import test from 'node:test';
import assert from 'node:assert/strict';
import { camposBuscaVazios } from '../utils/limparBusca.ts';

// Apagar ponto e linha volta ao início: só os dois vazios disparam a limpeza.

test('ponto e linha vazios: volta ao início', () => {
  assert.equal(camposBuscaVazios('', ''), true);
});

test('só espaços também conta como vazio', () => {
  assert.equal(camposBuscaVazios('   ', '  '), true);
});

test('ponto preenchido: não limpa', () => {
  assert.equal(camposBuscaVazios('31700', ''), false);
});

test('linha preenchida: não limpa', () => {
  assert.equal(camposBuscaVazios('', '328'), false);
});

test('ponto e linha preenchidos: não limpa', () => {
  assert.equal(camposBuscaVazios('31700', '328'), false);
});
