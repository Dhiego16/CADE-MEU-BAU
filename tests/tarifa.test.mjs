import test from 'node:test';
import assert from 'node:assert/strict';
import {
  JANELA_INTEGRACAO_MIN, MAX_INTEGRACOES_GRATUITAS,
  formatarTarifa, avaliarIntegracao,
} from '../utils/tarifa.ts';

// Pontos sintéticos: a ~1 km um do outro (perna curta) e a ~33 km (perna longa).
// 1º embarque (-16.6, -49.2); troca perto (-16.61, -49.21); troca longe (-16.9, -49.2).
const EMBARQUE = { id: '31700', lat: -16.6, lng: -49.2, nome: 'Origem' };
const TROCA_PERTO = { id: '09005', lat: -16.61, lng: -49.21, nome: 'Troca perto' };
const TROCA_LONGE = { id: '09006', lat: -16.9, lng: -49.2, nome: 'Troca longe' };
const DESTINO = { id: '12345', lat: -16.62, lng: -49.22, nome: 'Destino' };

const direta = {
  tipo: 'direta', linhas: ['328'], embarque: EMBARQUE, baldeacao: null,
  desembarque: DESTINO, caminhadaMin: 5, trajetoMin: 20, trocaMin: 0, totalMin: 25,
};
const baldeacaoPerto = {
  tipo: 'baldeacao', linhas: ['328', '283'], embarque: EMBARQUE, baldeacao: TROCA_PERTO,
  desembarque: DESTINO, caminhadaMin: 5, trajetoMin: 25, trocaMin: 5, totalMin: 35,
};
const baldeacaoLonge = {
  tipo: 'baldeacao', linhas: ['328', '283'], embarque: EMBARQUE, baldeacao: TROCA_LONGE,
  desembarque: DESTINO, caminhadaMin: 5, trajetoMin: 200, trocaMin: 5, totalMin: 210,
};

test('constantes da integração: janela de 2h30 e até 4 integrações gratuitas', () => {
  assert.equal(JANELA_INTEGRACAO_MIN, 150);
  assert.equal(MAX_INTEGRACOES_GRATUITAS, 4);
});

test('formatarTarifa: R$ 4,30 por padrão', () => {
  assert.equal(formatarTarifa(), 'R$ 4,30');
  assert.equal(formatarTarifa(2.15), 'R$ 2,15');
});

test('avaliarIntegracao: direta não precisa integrar', () => {
  assert.deepEqual(avaliarIntegracao(direta), {
    precisaIntegrar: false, cabeNaJanela: true, minutosAteTroca: null,
  });
});

test('avaliarIntegracao: baldeação perto cabe na janela de 2h30', () => {
  const r = avaliarIntegracao(baldeacaoPerto);
  assert.equal(r.precisaIntegrar, true);
  assert.equal(r.cabeNaJanela, true);
  assert.ok(r.minutosAteTroca !== null && r.minutosAteTroca > 5 && r.minutosAteTroca <= 150);
});

test('avaliarIntegracao: baldeação longe (1ª perna > 2h30) não cabe na janela', () => {
  const r = avaliarIntegracao(baldeacaoLonge);
  assert.equal(r.precisaIntegrar, true);
  assert.equal(r.cabeNaJanela, false);
  assert.ok(r.minutosAteTroca !== null && r.minutosAteTroca > 150);
});

test('avaliarIntegracao: a espera pelo 1º ônibus e a caminhada não contam', () => {
  // Mesmo com 60 min de espera + 30 min a pé, o que conta é só 1ª perna + troca.
  const longaEspera = { ...baldeacaoPerto, caminhadaMin: 30 };
  const r = avaliarIntegracao(longaEspera);
  assert.equal(r.cabeNaJanela, true);
  assert.equal(r.minutosAteTroca, avaliarIntegracao(baldeacaoPerto).minutosAteTroca);
});
