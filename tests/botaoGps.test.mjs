import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { zoomAoCentralizar, ZOOM_GPS, MSG_GPS_NEGADO } from '../utils/botaoGps.ts';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('zoom do GPS aproxima até 16 sem afastar quem já está perto', () => {
  assert.equal(zoomAoCentralizar(undefined), ZOOM_GPS);
  assert.equal(zoomAoCentralizar(12), 16);
  assert.equal(zoomAoCentralizar(17), 17);
  assert.equal(zoomAoCentralizar(20), 18);
});

test('botão de GPS usa modal próprio ao negar, sem popup do navegador', () => {
  const comp = read('components/BotaoGpsMapa.tsx');
  assert.match(comp, /avisar\(MSG_GPS_NEGADO/);
  assert.doesNotMatch(comp, /window\.(alert|confirm)/);
  assert.match(comp, /aria-label="Voltar à minha localização"/);
  assert.ok(MSG_GPS_NEGADO.length < 120);
});

test('mapa de pontos e mapa da rota têm o botão sem cobrir as camadas', () => {
  const mapTab = read('components/tabs/MapTab.tsx');
  assert.match(mapTab, /<BotaoGpsMapa/);
  assert.match(mapTab, /marcadorRef=\{userMarkerRef\}/);
  // Camadas continuam no topo; o botão fica embaixo, acima do zoom.
  assert.match(mapTab, /Ônibus ao vivo/);
  const routeMap = read('components/RouteMap.tsx');
  assert.match(routeMap, /<BotaoGpsMapa[\s\S]*?bottom=\{12\}/);
});
