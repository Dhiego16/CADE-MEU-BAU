import test from 'node:test';
import assert from 'node:assert/strict';
import {
  distanciaM,
  minutosAPe,
  deveRecalcularRota,
  urlRotaAPe,
  parseRespostaRota,
  rotaRetaFallback,
} from '../utils/rotaAPe.ts';

// Trajeto a pé do usuário até o ponto no Modo Viagem: rota real pelas ruas
// (OSRM a pé via /api/route), recálculo só ao andar >50 m e fallback em
// linha reta marcada como aproximada quando o serviço falha.

const PONTO = { lat: -16.7336, lng: -49.0850 }; // Senador Canedo, aprox.
const PERTO = { lat: -16.7339, lng: -49.0852 }; // ~40 m do ponto
const LONGE = { lat: -16.7400, lng: -49.0900 }; // ~860 m do ponto

test('distância e minutos a pé (80 m/min, mínimo 1)', () => {
  assert.equal(distanciaM(PONTO, PONTO), 0);
  const d = distanciaM(LONGE, PONTO);
  assert.ok(d > 700 && d < 1000, `distância inesperada: ${d}`);
  assert.equal(minutosAPe(0), 1);
  assert.equal(minutosAPe(80), 1);
  assert.equal(minutosAPe(800), 10);
});

test('recalcula na primeira busca e só depois de andar >50 m', () => {
  assert.equal(deveRecalcularRota(null, LONGE), true);
  // Andou ~40 m: não recalcula (não martela o serviço de roteamento).
  assert.equal(deveRecalcularRota(PONTO, PERTO), false);
  // Andou bem mais que 50 m: recalcula.
  assert.equal(deveRecalcularRota(LONGE, PONTO), true);
});

test('URL do proxy leva origem e destino', () => {
  const url = urlRotaAPe(LONGE, PONTO);
  assert.match(url, /^\/api\/route\?/);
  assert.match(url, /startLat=-16\.74/);
  assert.match(url, /endLng=-49\.085/);
});

test('parse da resposta do /api/route monta a rota real', () => {
  const rota = parseRespostaRota({
    distanceM: 960,
    coordinates: [[-49.09, -16.74], [-49.087, -16.737], [-49.085, -16.7336]],
    fonte: 'OSRM/OpenStreetMap',
  });
  assert.equal(rota.distanceM, 960);
  assert.equal(rota.walkingMinutes, 12);
  assert.equal(rota.coordinates.length, 3);
  assert.equal(rota.aproximada, false);
});

test('resposta inválida ou vazia vira null (cai para o fallback)', () => {
  assert.equal(parseRespostaRota(null), null);
  assert.equal(parseRespostaRota({}), null);
  assert.equal(parseRespostaRota({ distanceM: 100, coordinates: [[-49, -16]] }), null);
  assert.equal(parseRespostaRota({ distanceM: '100', coordinates: [[-49, -16], [-49.1, -16.1]] }), null);
  assert.equal(parseRespostaRota({ distanceM: 100, coordinates: [[-49, -16], [999, 999]] }), null);
});

test('fallback é linha reta marcada como aproximada', () => {
  const rota = rotaRetaFallback(LONGE, PONTO);
  assert.equal(rota.aproximada, true);
  assert.deepEqual(rota.coordinates, [[LONGE.lng, LONGE.lat], [PONTO.lng, PONTO.lat]]);
  assert.ok(rota.distanceM > 700);
  assert.equal(rota.walkingMinutes, minutosAPe(rota.distanceM));
});
