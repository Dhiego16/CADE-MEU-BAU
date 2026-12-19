import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  opacidadePonto,
  zoomAoSelecionarPonto,
  centroParaPontoComPainel,
  ZOOM_PONTO_SELECIONADO,
} from '../utils/pontoSelecionadoMapa.ts';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('com ponto selecionado, só ele fica visível', () => {
  assert.equal(opacidadePonto('31700', '31700', true, true), 1);
  assert.equal(opacidadePonto('31701', '31700', true, true), 0);
  // Mesmo fora do raio ou com a camada Pontos desligada, o selecionado aparece.
  assert.equal(opacidadePonto('31700', '31700', false, false), 1);
  assert.equal(opacidadePonto('31701', '31700', false, false), 0);
});

test('sem seleção, vale camada e raio (fechar o painel traz os outros de volta)', () => {
  assert.equal(opacidadePonto('31700', null, true, true), 1);
  assert.equal(opacidadePonto('31700', null, true, false), 0);
  assert.equal(opacidadePonto('31700', null, false, true), 0);
});

test('zoom ao selecionar aproxima até 17 sem afastar quem já está perto', () => {
  assert.equal(zoomAoSelecionarPonto(undefined), ZOOM_PONTO_SELECIONADO);
  assert.equal(zoomAoSelecionarPonto(14), 17);
  assert.equal(zoomAoSelecionarPonto(18), 18);
  assert.equal(zoomAoSelecionarPonto(20), 18);
});

test('centro desloca para o pin não ficar atrás do painel de horários', () => {
  const [lat, lng] = centroParaPontoComPainel(-16.72, -49.09, 17, 700);
  assert.ok(lat < -16.72, 'centro um pouco ao sul, pin na parte de cima');
  assert.equal(lng, -49.09);
});

test('mapa isola o selecionado, aproxima e restaura ao fechar, sem tocar nos ônibus', () => {
  const mapTab = read('components/tabs/MapTab.tsx');
  assert.match(mapTab, /opacidadePonto\(p\.id, selectedStop\.id/);
  assert.match(mapTab, /zoomAoSelecionarPonto\(map\.getZoom/);
  assert.match(mapTab, /centroParaPontoComPainel\(ponto\.lat, ponto\.lng/);
  // Fechar: paradas da linha voltam e o filtro por raio reaplica.
  assert.match(mapTab, /if \(!selectedStop\) \{[\s\S]*?linhaMarkersRef\.current\.forEach\(m => aplicarVisibilidade\(m, 1\)\)/);
  // Pin escondido não recebe toque.
  assert.match(mapTab, /el\.style\.pointerEvents = opacidade \? '' : 'none'/);
  // Camadas continuam existindo, ônibus ao vivo incluso.
  assert.match(mapTab, /Ônibus ao vivo/);
  assert.match(mapTab, /<BotaoGpsMapa/);
});
