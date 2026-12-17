import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COR_ROTA_A_PE,
  estiloContornoRota,
  estiloRotaAPe,
  estiloRotaOnibus,
} from '../utils/rotaVisual.ts';

// Visual da rota sobre o mapa: azul grosso com contorno claro por baixo
// (Modo Viagem e planejador). Fallback aproximado segue azul, tracejado.

test('rota a pé real é azul grossa, contínua e com pontas redondas', () => {
  const estilo = estiloRotaAPe(false);
  assert.equal(estilo.color, COR_ROTA_A_PE);
  assert.ok(estilo.weight >= 6);
  assert.equal(estilo.lineCap, 'round');
  assert.equal(estilo.lineJoin, 'round');
  assert.equal(estilo.dashArray, undefined);
});

test('fallback aproximado mantém o azul, tracejado', () => {
  const estilo = estiloRotaAPe(true);
  assert.equal(estilo.color, COR_ROTA_A_PE);
  assert.ok(estilo.dashArray);
});

test('contorno é claro, mais grosso que a linha e acompanha o tracejado', () => {
  const contorno = estiloContornoRota(false);
  assert.equal(contorno.color, '#ffffff');
  assert.ok(contorno.weight > estiloRotaAPe(false).weight);
  assert.equal(contorno.dashArray, undefined);
  assert.equal(estiloContornoRota(true).dashArray, estiloRotaAPe(true).dashArray);
});

test('trecho de ônibus do planejador segue amarelo grosso', () => {
  const estilo = estiloRotaOnibus();
  assert.equal(estilo.color, '#fbbf24');
  assert.ok(estilo.weight >= 6);
  assert.equal(estilo.dashArray, undefined);
});
