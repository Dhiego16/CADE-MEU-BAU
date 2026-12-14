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

// A fiação no App é o que faz a função existir: apagar o ponto no
// formulário passa pelo handler que limpa a busca (não pelo setStopId cru).
import { readFileSync } from 'node:fs';

test('App fia onStopIdChange no handler que limpa a busca', () => {
  const app = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');
  assert.match(app, /onStopIdChange=\{handleStopIdChange\}/);
  assert.match(app, /camposBuscaVazios\(val, ''\)[\s\S]*?limparBusca\(\)/);
});
