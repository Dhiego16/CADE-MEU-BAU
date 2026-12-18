import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const css = readFileSync(join(root, 'index.css'), 'utf8');
const app = readFileSync(join(root, 'App.tsx'), 'utf8');
const html = readFileSync(join(root, 'index.html'), 'utf8');

// Bug (video do Dhiego, iPhone): tocar num campo de texto fazia o Safari
// dar zoom automatico e a pagina ficava ampliada e deslocada de lado,
// mesmo depois de fechar o teclado. Causa: inputs com fonte < 16px.
// Correcao: piso global de 16px nos campos, sem travar o zoom manual.
test('campos de texto tem piso de 16px (sem zoom automatico no iOS)', () => {
  assert.match(css, /input,\s*select,\s*textarea\s*\{[^}]*font-size:\s*max\(16px/);
});

test('zoom manual continua liberado (sem maximum-scale/user-scalable)', () => {
  assert.doesNotMatch(html, /maximum-scale|user-scalable\s*=\s*no/);
});

test('pagina nao rola de lado (overflow-x contido)', () => {
  assert.match(css, /overflow-x:\s*clip/);
  assert.doesNotMatch(app, /w-screen/);
});
