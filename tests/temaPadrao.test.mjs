import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolverTemaClaro, temEscolhaManual } from '../utils/temaPadrao.ts';

// Tema padrão segue o aparelho; escolha manual no botão sol/lua manda.
const root = fileURLToPath(new URL('../', import.meta.url));
const app = readFileSync(join(root, 'App.tsx'), 'utf8');
const index = readFileSync(join(root, 'index.html'), 'utf8');
const splash = readFileSync(join(root, 'components/SplashScreen.tsx'), 'utf8');

test('primeira abertura segue o aparelho', () => {
  assert.equal(resolverTemaClaro(null, null, true), true);
  assert.equal(resolverTemaClaro(null, null, false), false);
  assert.equal(temEscolhaManual(null, null), false);
});

test('escolha manual salva manda sobre o aparelho', () => {
  assert.equal(resolverTemaClaro('dark', '1', true), false);
  assert.equal(resolverTemaClaro('light', '1', false), true);
  assert.equal(temEscolhaManual('dark', '1'), true);
});

test('legado: light salvo era escolha manual, dark salvo segue o aparelho', () => {
  assert.equal(resolverTemaClaro('light', null, false), true);
  assert.equal(resolverTemaClaro('dark', null, true), true);
  assert.equal(resolverTemaClaro('dark', null, false), false);
});

test('app lê prefers-color-scheme, acompanha mudança e só salva no botão', () => {
  assert.match(app, /matchMedia\('\(prefers-color-scheme: light\)'\)/);
  assert.match(app, /addEventListener\?\.\('change'/);
  assert.match(app, /TEMA_MANUAL_KEY, '1'/);
  assert.doesNotMatch(app, /useEffect\(\(\) => \{ localStorage\.setItem\('cade_meu_bau_theme'/);
});

test('sem piscar tema errado: index decide antes de pintar e splash acompanha', () => {
  assert.match(index, /prefers-color-scheme: light/);
  assert.match(index, /tema-claro/);
  assert.match(splash, /lightTheme/);
  assert.match(app, /<SplashScreen lightTheme=\{lightTheme\} \/>/);
});
