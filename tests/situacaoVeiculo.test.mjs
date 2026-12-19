import { test } from 'node:test';
import assert from 'node:assert/strict';
import { situacaoVeiculo, cartaoOnibusHtml } from '../utils/situacaoVeiculo.ts';

test('situações da RMTC viram rótulo e cor', () => {
  assert.equal(situacaoVeiculo('NoHorario').rotulo, 'No horário');
  assert.equal(situacaoVeiculo('Atrasado').rotulo, 'Atrasado');
  assert.equal(situacaoVeiculo('Adiantado').rotulo, 'Adiantado');
});

test('situação desconhecida não inventa selo', () => {
  assert.equal(situacaoVeiculo('ForaServico'), null);
  assert.equal(situacaoVeiculo(null), null);
  assert.equal(situacaoVeiculo(undefined), null);
});

test('cartão do ônibus só mostra o que a fonte entrega', () => {
  const html = cartaoOnibusHtml({ linha: '081', destino: 'CALDAZINHA', numero: 40217, status: 'Atrasado', acessivel: true });
  assert.match(html, /Linha 081/);
  assert.match(html, /Veículo 40217/);
  assert.match(html, /Atrasado/);
  assert.match(html, /Acessível/);
  const sem = cartaoOnibusHtml({ linha: '342', destino: 'TERRAS ALPHA', numero: null, status: null, acessivel: false });
  assert.doesNotMatch(sem, /Veículo|Acessível|horário/);
});
