import test from 'node:test';
import assert from 'node:assert/strict';
import { unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildSync } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

// A tela de loading não pode conter emoji em lugar nenhum: o fallback do
// logo (quando /logo.png falha) já injetou um 🚍 via innerHTML, e o usuário
// proibiu emoji na interface do app. O teste renderiza o componente de
// verdade (esbuild + renderToStaticMarkup) e garante: marca presente,
// fallback do logo é SVG e nenhum emoji aparece na saída.
const outFile = join(
  fileURLToPath(new URL('../node_modules/.cache/', import.meta.url)),
  `splash-screen-test-${process.pid}.mjs`,
);
buildSync({
  entryPoints: [fileURLToPath(new URL('../components/SplashScreen.tsx', import.meta.url))],
  bundle: true,
  format: 'esm',
  platform: 'node',
  jsx: 'automatic',
  external: ['react', 'react-dom', 'react-dom/server'],
  outfile: outFile,
  logLevel: 'silent',
});

const { default: SplashScreen, BusIcon } = await import(pathToFileURL(outFile).href);
unlinkSync(outFile);

// Faixas de emoji mais comuns (pictogramas, símbolos e emoticons).
const EMOJI_RE = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}]/u;

test('splash: marca presente e nenhum emoji na saída', () => {
  const html = renderToStaticMarkup(React.createElement(SplashScreen));
  assert.ok(html.includes('Cadê meu Baú?'), 'nome da marca visível');
  assert.ok(html.includes('Buscando seu baú...'), 'texto de loading no mesmo espírito');
  assert.ok(html.includes('src="/logo.png"'), 'logo presente');
  assert.ok(!EMOJI_RE.test(html), 'nenhum emoji na tela de loading');
});

test('splash: fallback do logo é um ícone SVG, não emoji', () => {
  const html = renderToStaticMarkup(React.createElement(BusIcon, { className: 'h-24 w-24' }));
  assert.ok(html.includes('<svg'), 'fallback renderiza SVG');
  assert.ok(!EMOJI_RE.test(html), 'ícone sem emoji');
});
