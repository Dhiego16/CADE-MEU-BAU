import test from 'node:test';
import assert from 'node:assert/strict';
import { unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildSync } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

// Bug: o campo de ponto do formulário "Novo alerta todo dia" chegava
// pré-preenchido (ex.: 31700, o ponto da busca atual) e o app não o
// reconhecia — "NÚMERO DO PONTO INVÁLIDO" ao criar, só validando depois
// de apagar e redigitar. Causa: o painel não recebia o valor inicial
// (o estado nascia vazio) e a validação só existia no onChange.
// O teste renderiza o painel de verdade (esbuild + renderToStaticMarkup):
// abrir com o ponto pré-preenchido tem que mostrar o nome do ponto e
// deixar a criação habilitada sem digitar nada.

const outFile = join(
  fileURLToPath(new URL('../node_modules/.cache/', import.meta.url)),
  `alerts-panel-test-${process.pid}.mjs`,
);
buildSync({
  entryPoints: [fileURLToPath(new URL('../components/modals/AlertsPanel.tsx', import.meta.url))],
  bundle: true,
  format: 'esm',
  platform: 'node',
  jsx: 'automatic',
  external: ['react', 'react-dom', 'react-dom/server'],
  outfile: outFile,
  logLevel: 'silent',
});

const { default: AlertsPanel, sanitizeStopId } = await import(pathToFileURL(outFile).href);
unlinkSync(outFile);

const theme = { card: 'card', subtext: 'sub' };

function renderPanel(props = {}) {
  return renderToStaticMarkup(React.createElement(AlertsPanel, {
    theme,
    notifPermission: 'default',
    activeAlerts: {},
    recurringAlerts: [],
    onRemoveAlert: () => {},
    onRemoveRecurring: () => {},
    onCreateRecurring: async () => ({ ok: true }),
    onClose: () => {},
    ...props,
  }));
}

test('painel de alertas: ponto pré-preenchido mostra o nome e deixa criar sem digitar', () => {
  const html = renderPanel({ initialStopId: '31700' });
  assert.ok(html.includes('value="31700"'), 'campo de ponto com o valor inicial');
  assert.ok(html.includes('Term. Sen. Canedo - Saida (31700)'), 'nome do ponto visível ao abrir');
  assert.ok(html.includes('Criar alerta todo dia'), 'botão de criar presente');
  assert.ok(!html.includes('disabled=""'), 'criação habilitada (botão sem disabled)');
});

test('painel de alertas: sem ponto inicial, nenhum nome aparece', () => {
  const html = renderPanel();
  assert.ok(html.includes('value=""'), 'campo de ponto vazio');
  assert.ok(!html.includes('Term. Sen. Canedo'), 'nenhum nome de ponto exibido');
});

test('sanitizeStopId: mesma higienização do onChange para o valor inicial', () => {
  assert.equal(sanitizeStopId('31700'), '31700');
  assert.equal(sanitizeStopId('31a700x!'), '31700');
  assert.equal(sanitizeStopId('31700123'), '317001');
  assert.equal(sanitizeStopId(''), '');
});
