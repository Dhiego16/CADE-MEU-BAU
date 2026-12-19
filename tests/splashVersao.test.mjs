import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { nomeVersaoInstalada, versaoInstaladaApk } from '../utils/apkUpdate.ts';

// Splash de abertura mostra só o número da versão da casca, discreto e
// centralizado, e só dentro do APK. Fora dele, nenhum número inventado.
const root = fileURLToPath(new URL('../', import.meta.url));
const splash = readFileSync(join(root, 'components/SplashScreen.tsx'), 'utf8');

test('versão da casca conhecida pelo marcador', () => {
  assert.equal(nomeVersaoInstalada(202612188, null), '1.2.7');
  assert.equal(nomeVersaoInstalada(202612187, null), '1.2.6');
  // Casca atual e futuras: o número não pode sumir da abertura.
  assert.equal(nomeVersaoInstalada(202612190, null), '1.2.9');
  assert.equal(nomeVersaoInstalada(202612191, null), '1.2.10');
});

test('fora do APK não há versão para mostrar', () => {
  assert.equal(versaoInstaladaApk('Mozilla/5.0 (iPhone)', false), null);
  assert.equal(nomeVersaoInstalada(null, null), null);
});

test('splash mostra a versão só quando existe, centralizada no rodapé', () => {
  assert.match(splash, /\{versao && \(/);
  assert.match(splash, /text-center text-\[10px\][^"]*text-slate-600/);
});
