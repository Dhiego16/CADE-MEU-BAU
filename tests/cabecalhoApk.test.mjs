import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const header = readFileSync(join(root, 'components/AppHeader.tsx'), 'utf8');
const usePWA = readFileSync(join(root, 'hooks/usePWA.ts'), 'utf8');

// Bugs (fotos do Dhiego, APK no moto g22, 18/12/2026): com a pilula de
// segundos em dois digitos (12s, 14s) o icone de conta no canto direito
// ficava cortado pela borda, e o banner amarelo de instalar o PWA
// aparecia dentro do APK, onde nao faz sentido.
test('cabecalho compacto cabe em ~360px sem cortar o icone de conta', () => {
  assert.match(header, /fixed inset-x-0 top-0 z-50 px-3/);
  assert.match(header, /justify-between gap-1\.5/);
  assert.match(header, /min-w-0 rounded-full px-3 py-2/);
  assert.match(header, /truncate text-sm/);
  assert.match(header, /showCountdown \? 'w-14 px-2 py-2/);
  assert.doesNotMatch(header, /h-10 w-10/);
  assert.equal((header.match(/h-9 w-9 shrink-0/g) || []).length, 4);
  // Spinner nao soma largura junto da pilula de segundos.
  assert.match(header, /\(isLoading \|\| isFavoritesLoading\) && !showCountdown/);
});

test('convite de instalacao desligado dentro do APK em todas as vias', () => {
  assert.match(usePWA, /ehAppNativo\(\)/);
  assert.match(usePWA, /appNativo \|\|\s+isStandaloneInstalled/);
  assert.match(usePWA, /if \(appNativo \|\| \(isInstalled && offer !== 'apk'\)\) return;/);
  assert.match(usePWA, /if \(appNativo \|\| installedRef\.current/);
  assert.match(usePWA, /appNativo,\n        snoozed:/);
  assert.match(usePWA, /const handleInstall = async \(\) => \{\s+if \(appNativo\) return;/);
  assert.match(usePWA, /setShowIosInstructions: \(v: boolean\) => \{ if \(!appNativo \|\| !v\)/);
});
