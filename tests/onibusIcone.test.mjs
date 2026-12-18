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

test('marcador do ônibus é o SVG novo na paleta do app', () => {
  assert.ok(existsSync(join(raiz, 'public/onibus.svg')));
  const svg = ler('public/onibus.svg');
  assert.match(svg, /#2563eb/); // azul da rota
  assert.match(svg, /#facc15/); // amarelo do app
  assert.match(svg, /viewBox="0 0 48 48"/);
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
  assert.match(ler('components/MiniMap.tsx'), /iconUrl: '\/onibus\.svg'/);
  assert.match(ler('utils/icons.ts'), /onibusLive:\s+'\/onibus\.svg'/);
});
