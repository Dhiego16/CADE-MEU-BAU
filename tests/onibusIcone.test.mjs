import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const raiz = new URL('..', import.meta.url).pathname;
const ler = (p) => readFileSync(join(raiz, p), 'utf8');

function arquivos(dir) {
  return readdirSync(join(raiz, dir), { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? arquivos(join(dir, e.name)) : [join(dir, e.name)]);
}

test('marcador do ônibus é o pin moderno novo', () => {
  assert.ok(existsSync(join(raiz, 'public/onibus.svg')));
  const svg = ler('public/onibus.svg');
  assert.match(svg, /#2563eb/); // azul do app
  assert.match(svg, /viewBox="0 0 40 48"/);
  assert.match(svg, /onibusVidro/); // para-brisa do desenho novo
});

test('pin do ponto é o "P" moderno novo', () => {
  assert.ok(existsSync(join(raiz, 'public/ponto.svg')));
  const svg = ler('public/ponto.svg');
  assert.match(svg, /viewBox="0 0 40 48"/);
  assert.match(svg, />P<\/text>/);
});

test('nenhum lugar usa mais o PNG antigo do ponto', () => {
  const alvos = [...arquivos('components'), ...arquivos('utils'), ...arquivos('hooks'), 'App.tsx', 'public/landing.html'];
  for (const arq of alvos) {
    if (!/\.(tsx?|html)$/.test(arq)) continue;
    assert.ok(!ler(arq).includes('ponto.png'), `${arq} ainda usa ponto.png`);
  }
});

test('nenhum lugar usa mais o PNG antigo do ônibus', () => {
  const alvos = [...arquivos('components'), ...arquivos('utils'), 'App.tsx', 'public/landing.html'];
  for (const arq of alvos) {
    if (!/\.(tsx?|html)$/.test(arq)) continue;
    assert.ok(!ler(arq).includes('onibus_realtime'), `${arq} ainda usa onibus_realtime.png`);
  }
});

test('Modo Viagem e mini-mapa usam o marcador novo', () => {
  assert.match(ler('components/TripModeOverlay.tsx'), /\/onibus\.svg/);
  assert.match(ler('components/TripModeOverlay.tsx'), /\/ponto\.svg/);
  assert.match(ler('components/MiniMap.tsx'), /pinOnibusHtml/);
  assert.match(ler('utils/icons.ts'), /onibusLive:\s+'\/onibus\.svg'/);
  assert.match(ler('utils/icons.ts'), /pontoMapa:\s+'\/ponto\.svg'/);
});
