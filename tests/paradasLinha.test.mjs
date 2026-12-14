import test from 'node:test';
import assert from 'node:assert/strict';
import {
  limitesDasParadas,
  normalizarNumeroLinha,
  paradasDaLinha,
  temParadasDaLinha,
} from '../utils/paradasLinha.ts';

const PONTOS = new Map([
  ['A', { id: 'A', lat: -16.7, lng: -49.1, nome: 'Ponto A' }],
  ['B', { id: 'B', lat: -16.71, lng: -49.09, nome: 'Ponto B' }],
  ['C', { id: 'C', lat: -16.72, lng: -49.08, nome: 'Ponto C' }],
]);

const GRAFO_TESTE = {
  geradoEm: '2026-12-06T00:00:00.000Z',
  totalPontos: 3,
  pontosComLinhas: 3,
  totalLinhas: 3,
  porPonto: {},
  porLinha: {
    '009': ['A', 'B', 'A'], // duplicata de propósito
    '328': ['B', 'C', 'SEM-COORD'],
    NS1: ['C'],
  },
};

const base = { grafo: GRAFO_TESTE, resolverPonto: (id) => PONTOS.get(id) };

test('normalizarNumeroLinha: zeros à esquerda e espaços não mudam a linha', () => {
  assert.equal(normalizarNumeroLinha('009'), '9');
  assert.equal(normalizarNumeroLinha(' 328 '), '328');
  assert.equal(normalizarNumeroLinha('ns1'), 'NS1');
  assert.equal(normalizarNumeroLinha(''), '');
});

test('paradasDaLinha: casa "9" com a chave "009" e remove duplicatas', () => {
  const paradas = paradasDaLinha('9', base);
  assert.deepEqual(paradas.map(p => p.id), ['A', 'B']);
});

test('paradasDaLinha: ignora parada sem coordenadas na base', () => {
  const paradas = paradasDaLinha('328', base);
  assert.deepEqual(paradas.map(p => p.id), ['B', 'C']);
});

test('paradasDaLinha: linha fora do levantamento devolve vazio', () => {
  assert.deepEqual(paradasDaLinha('999', base), []);
  assert.deepEqual(paradasDaLinha('', base), []);
});

test('temParadasDaLinha: exige pelo menos 2 paradas conhecidas', () => {
  assert.equal(temParadasDaLinha('328', base), true);
  assert.equal(temParadasDaLinha('NS1', base), false);
  assert.equal(temParadasDaLinha('999', base), false);
});

test('limitesDasParadas: enquadra todas as paradas; vazio é null', () => {
  assert.deepEqual(limitesDasParadas(paradasDaLinha('328', base)), [[-16.72, -49.09], [-16.71, -49.08]]);
  assert.equal(limitesDasParadas([]), null);
});

test('base real: linha 328 tem paradas conhecidas com coordenadas', () => {
  const paradas = paradasDaLinha('328');
  assert.ok(paradas.length >= 10, `esperava 10+ paradas, veio ${paradas.length}`);
  for (const p of paradas) {
    assert.ok(Number.isFinite(p.lat) && Number.isFinite(p.lng), `parada ${p.id} sem coordenadas`);
    assert.ok(p.nome.length > 0);
  }
  assert.equal(new Set(paradas.map(p => p.id)).size, paradas.length, 'sem duplicatas');
});
