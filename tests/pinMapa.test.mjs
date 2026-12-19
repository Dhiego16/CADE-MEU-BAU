import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { pinPontoHtml, pinOnibusHtml, COR_PIN_PONTO } from '../utils/pinMapa.ts';
import { situacaoVeiculo } from '../utils/situacaoVeiculo.ts';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('pin do ponto tem P branco no pin azul', () => {
  const html = pinPontoHtml();
  assert.match(html, new RegExp(`fill="${COR_PIN_PONTO}"`));
  assert.match(html, />P<\/text>/);
});

test('pin do ônibus é inteiro na cor da situação', () => {
  for (const [status, cor] of [['NoHorario', '#22c55e'], ['Atrasado', '#ef4444'], ['Adiantado', '#f97316']]) {
    assert.equal(situacaoVeiculo(status).cor, cor);
    assert.match(pinOnibusHtml(situacaoVeiculo(status).cor), new RegExp(`fill="${cor}"`));
  }
  // Sem situação conhecida: azul do app, sem inventar estado.
  assert.match(pinOnibusHtml(null), /fill="#2563eb"/);
  assert.match(pinOnibusHtml(undefined), /fill="#2563eb"/);
});

test('pins modernos: gradiente, miolo branco e ônibus com volume', () => {
  const ponto = pinPontoHtml();
  assert.match(ponto, /linearGradient/);
  assert.match(ponto, /dominant-baseline="central"/);
  const onibus = pinOnibusHtml('#22c55e');
  assert.match(onibus, /onibusCorpo-22c55e/);
  assert.match(onibus, /onibusVidro/);
  assert.match(onibus, /ellipse/); // sombra/brilho
});

test('mapa de pontos e mini-mapa usam os pins novos, sem anel', () => {
  for (const arquivo of ['components/tabs/MapTab.tsx', 'components/MiniMap.tsx']) {
    const fonte = read(arquivo);
    assert.match(fonte, /pinPontoHtml\(\)/);
    assert.match(fonte, /pinOnibusHtml\(sit\?\.cor\)/);
    assert.doesNotMatch(fonte, /const anel = sit/);
  }
});
