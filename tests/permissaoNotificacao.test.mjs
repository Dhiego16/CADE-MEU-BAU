import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  APK_PACOTE,
  textoNotificacoesBloqueadas,
  textoPermissaoNegada,
  textoPushIndisponivel,
  urlConfiguracoesApp,
} from '../utils/permissaoNotificacao.ts';

// Foto do moto g22 (18/12/2026): dentro do APK o modal mandava ativar
// a notificação "nas configurações do navegador" e o alerta morria na
// permissão do navegador (sempre negada na WebView) antes de pedir a
// nativa. Estes testes travam os dois lados da correção.
const root = fileURLToPath(new URL('../', import.meta.url));
const ler = (p) => readFileSync(join(root, p), 'utf8');

test('dentro do APK nenhum texto fala em navegador', () => {
  for (const texto of [
    textoPermissaoNegada(true),
    textoNotificacoesBloqueadas(true),
    textoPushIndisponivel(true),
  ]) {
    assert.doesNotMatch(texto, /navegador/i);
  }
  assert.match(textoPermissaoNegada(true), /Configurações do celular/);
  assert.match(textoPermissaoNegada(true), /Apps/);
  assert.match(textoPermissaoNegada(true), /Cadê Meu Baú/);
  assert.match(textoPermissaoNegada(true), /Notificações/);
});

test('fora do APK a orientação continua sendo a do navegador', () => {
  assert.match(textoPermissaoNegada(false), /configurações do navegador/);
  assert.match(textoNotificacoesBloqueadas(false), /configurações do navegador/);
  assert.match(textoPushIndisponivel(false), /tela inicial/);
});

test('atalho abre a tela do app nas Configurações do Android', () => {
  const url = urlConfiguracoesApp();
  assert.match(url, /^intent:\/\//);
  assert.match(url, /android\.settings\.APPLICATION_DETAILS_SETTINGS/);
  assert.ok(url.includes(`package:${APK_PACOTE}`));
});

test('pedido de permissão usa o canal nativo dentro do APK', () => {
  const push = ler('hooks/usePushNotifications.ts');
  assert.match(push, /export async function pedirPermissaoNotificacao/);
  assert.match(push, /PushNotifications\.requestPermissions\(\)/);
  assert.match(push, /ehAppNativo\(\)/);

  const notif = ler('hooks/useNotifications.ts');
  // O alerta de uma vez não pode mais barrar na permissão do navegador.
  assert.match(notif, /pedirPermissaoNotificacao\(\)/);
  assert.doesNotMatch(notif, /Notification\.requestPermission/);
  assert.doesNotMatch(notif, /configurações do navegador/);
  // Modal próprio com atalho pras configurações + Entendi.
  assert.match(notif, /Abrir configurações/);
  assert.match(notif, /textoCancelar: 'Entendi'/);
});

test('painéis de alerta usam os textos por canal', () => {
  for (const arquivo of [
    'components/modals/AlertsPanel.tsx',
    'components/modals/AlertModal.tsx',
  ]) {
    const fonte = ler(arquivo);
    assert.doesNotMatch(fonte, /configurações do navegador/);
    assert.match(fonte, /textoNotificacoesBloqueadas\(ehAppNativo\(\)\)/);
  }
  assert.match(ler('components/modals/AlertsPanel.tsx'), /textoPermissaoNegada\(ehAppNativo\(\)\)/);
});
