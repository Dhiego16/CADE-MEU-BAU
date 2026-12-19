import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Atalhos ao pressionar e segurar o ícone: os do PWA (manifest) não
// migram sozinhos para a casca; o APK declara os mesmos três como
// atalhos estáticos do Android, abrindo na aba certa (?tab=...).
const root = fileURLToPath(new URL('../', import.meta.url));
const preparar = readFileSync(join(root, 'scripts/android_preparar.py'), 'utf8');
const manifest = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8'));

test('PWA e APK têm os mesmos atalhos: Buscar, Favoritos e SitPass', () => {
  assert.deepEqual(
    manifest.shortcuts.map(s => s.url),
    ['/?tab=search', '/?tab=favs', '/?tab=sitpass'],
  );
  for (const aba of ['search', 'favs', 'sitpass']) {
    assert.match(preparar, new RegExp(`https://cademeubau\\.com\\.br/\\?tab=\\{aba\\}`));
    assert.ok(preparar.includes(`"${aba}"`), `aba ${aba} no android_preparar`);
  }
});

test('casca gera shortcuts.xml, meta-data e abertura da aba', () => {
  assert.match(preparar, /android\.app\.shortcuts/);
  assert.match(preparar, /@xml\/shortcuts/);
  assert.match(preparar, /ic_shortcut_/);
  assert.match(preparar, /abrirAtalho\(getIntent\(\)\)/);
  assert.match(preparar, /onNewIntent/);
});
