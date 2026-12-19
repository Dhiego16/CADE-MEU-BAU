import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Segurar um botão/link no iPhone abria o pop-up do link (Dhiego,
// 19/12/2026): só o toque pode funcionar.

test('app inteiro bloqueia o pop-up de toque segurado do iOS', () => {
  const index = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(index, /-webkit-touch-callout:\s*none/);
  assert.match(index, /-webkit-user-select:\s*none/);
});

test('comprar crédito é botão, não link, e abre o WhatsApp no toque', () => {
  const aba = readFileSync(new URL('../components/tabs/SitPassTab.tsx', import.meta.url), 'utf8');
  const inicio = aba.indexOf('const BotaoCreditoWhatsApp');
  const fim = aba.indexOf('const SitPassTab');
  const botao = aba.slice(inicio, fim);
  assert.match(botao, /<button/);
  assert.doesNotMatch(botao, /<a\s/);
  assert.doesNotMatch(botao, /href=/);
  // Abertura síncrona no toque (iOS bloqueia fora do gesto), com queda
  // para navegação direta se a janela for barrada.
  assert.match(botao, /window\.open\(URL_WHATSAPP_CREDITO, '_blank', 'noopener,noreferrer'\)/);
  assert.match(botao, /window\.location\.href = URL_WHATSAPP_CREDITO/);
});
