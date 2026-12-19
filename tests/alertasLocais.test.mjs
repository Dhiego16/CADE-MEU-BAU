import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { limparAlertasLocais, JANELA_ALERTA_UNICO_MS } from '../utils/alertasLocais.ts';

const root = fileURLToPath(new URL('../', import.meta.url));
const AGORA = 1_800_000_000_000;

test('alerta disparado no Worker sai da lista local e do selo', () => {
  const r = limparAlertasLocais(
    { '31700::081': 2 },
    { '31700::081': AGORA - 60_000 },
    { '31700::081': 'alert:31700:081:123' },
    new Set(),
    AGORA,
  );
  assert.deepEqual(r.alertas, {});
  assert.deepEqual(r.removidos, ['31700::081']);
});

test('alerta ainda ativo no Worker continua', () => {
  const r = limparAlertasLocais(
    { '31700::081': 2 },
    { '31700::081': AGORA - 60_000 },
    { '31700::081': 'alert:31700:081:123' },
    new Set(['alert:31700:081:123']),
    AGORA,
  );
  assert.deepEqual(r.alertas, { '31700::081': 2 });
  assert.deepEqual(r.removidos, []);
});

test('sem resposta do Worker, alerta dentro da janela continua', () => {
  const r = limparAlertasLocais(
    { '31700::081': 2 },
    { '31700::081': AGORA - 60_000 },
    { '31700::081': 'alert:31700:081:123' },
    null,
    AGORA,
  );
  assert.deepEqual(r.alertas, { '31700::081': 2 });
});

test('alerta com mais de 6h expira mesmo sem chave do Worker', () => {
  const r = limparAlertasLocais(
    { '31700::081': 2 },
    { '31700::081': AGORA - JANELA_ALERTA_UNICO_MS - 1 },
    {},
    null,
    AGORA,
  );
  assert.deepEqual(r.alertas, {});
});

test('alerta antigo sem carimbo ganha carimbo e não some de uma vez', () => {
  const r = limparAlertasLocais({ '31700::081': 2 }, {}, {}, null, AGORA);
  assert.deepEqual(r.alertas, { '31700::081': 2 });
  assert.equal(r.criadosEm['31700::081'], AGORA);
});

test('recorrente não entra na limpeza dos alertas de uma vez', () => {
  const hook = readFileSync(join(root, 'hooks/useNotifications.ts'), 'utf8');
  assert.match(hook, /limparAlertasLocais/);
  assert.doesNotMatch(hook, /recurring/i);
  const push = readFileSync(join(root, 'hooks/usePushNotifications.ts'), 'utf8');
  assert.match(push, /\/alerts\/status/);
});
