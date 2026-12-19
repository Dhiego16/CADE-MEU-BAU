import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { onibusPertoDaVista, distanciaMetros, RAIO_ONIBUS_VISIVEL_M } from '../utils/onibusVisiveis.ts';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

// Centro em Senador Canedo; ~0,005° de latitude ≈ 556 m.
const centro = { lat: -16.7335, lng: -49.085 };

test('só ônibus dentro de ~1 km do centro da vista', () => {
  assert.equal(RAIO_ONIBUS_VISIVEL_M, 1000);
  const frota = [
    { numero: 1, lat: centro.lat + 0.004, lng: centro.lng }, // ~445 m
    { numero: 2, lat: centro.lat + 0.02, lng: centro.lng }, // ~2,2 km: fora
    { numero: 3, lat: centro.lat, lng: centro.lng }, // no centro
    { numero: 4 }, // sem posição
    { numero: 5, lat: 0, lng: 0 }, // posição inválida
  ];
  const visiveis = onibusPertoDaVista(frota, centro);
  assert.deepEqual(visiveis.map(b => b.numero), [3, 1]); // mais perto primeiro
});

test('teto de marcadores mantém os mais próximos', () => {
  const frota = Array.from({ length: 200 }, (_, i) => ({
    numero: i,
    lat: centro.lat + i * 0.00004, // até ~890 m
    lng: centro.lng,
  }));
  const visiveis = onibusPertoDaVista(frota, centro);
  assert.equal(visiveis.length, 120);
  assert.equal(visiveis[0].numero, 0);
});

test('distância aproximada confere', () => {
  const d = distanciaMetros(centro.lat, centro.lng, centro.lat + 0.009, centro.lng);
  assert.ok(d > 950 && d < 1050, `esperava ~1 km, veio ${d}`);
});

test('mapa refiltra do cache ao arrastar, sem buscar a frota de novo', () => {
  const fonte = read('components/tabs/MapTab.tsx');
  assert.match(fonte, /onibusPertoDaVista\(frotaCache, map\.getCenter\(\)\)/);
  assert.match(fonte, /map\.on\('moveend', renderizar\)/);
  assert.match(fonte, /map\.on\('zoomend', renderizar\)/);
  assert.match(fonte, /map\.off\('moveend', renderizar\)/);
});
