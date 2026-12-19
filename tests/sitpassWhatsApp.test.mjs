import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { URL_WHATSAPP_CREDITO } from '../utils/sitpass.ts';

// Comprar crédito pelo WhatsApp (link oficial informado pelo Dhiego em
// 19/12/2026): botão na aba SitPass, com ou sem cartão conectado.

test('link do WhatsApp é o oficial, com mensagem pronta', () => {
  assert.equal(
    URL_WHATSAPP_CREDITO,
    'https://wa.me/556231108938?text=' +
      encodeURIComponent('Olá, quero comprar crédito para o Bilhete Único.'),
  );
});

test('aba SitPass mostra o botão nos estados conectado, sem conta e manutenção', () => {
  const aba = readFileSync(new URL('../components/tabs/SitPassTab.tsx', import.meta.url), 'utf8');
  assert.match(aba, /Comprar crédito/);
  assert.match(aba, /Pelo WhatsApp, com Pix/);
  assert.equal((aba.match(/BotaoCreditoWhatsApp/g) || []).length, 3);
  // Acima de tudo na aba (pedido do Dhiego em 19/12/2026): primeiro
  // elemento nos dois estados, antes do cartão principal e do aviso.
  assert.ok(aba.indexOf('<BotaoCreditoWhatsApp') < aba.indexOf('SitPass em manutenção'));
  assert.ok(aba.lastIndexOf('<BotaoCreditoWhatsApp') < aba.indexOf('A consulta de saldo mudou'));
});

test('/sobre menciona comprar crédito pelo WhatsApp', () => {
  const sobre = readFileSync(new URL('../public/landing.html', import.meta.url), 'utf8');
  assert.match(sobre, /comprar crédito pelo WhatsApp/);
});
