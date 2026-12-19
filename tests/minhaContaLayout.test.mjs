import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const conta = readFileSync(new URL('../components/AccountPanel.tsx', import.meta.url), 'utf8');
const nuvem = readFileSync(new URL('../components/CloudSyncCard.tsx', import.meta.url), 'utf8');
const termo = readFileSync(new URL('../components/TermoPrivacidade.tsx', import.meta.url), 'utf8');

test('Minha conta: tudo centralizado', () => {
  assert.match(conta, /justify-center/);
  assert.match(conta, /flex flex-col items-center text-center/);
  assert.match(nuvem, /flex flex-col items-center gap-2 text-center/);
  assert.match(nuvem, /centralizado \/>/);
  assert.match(termo, /centralizado/);
  assert.match(termo, /justify-center text-center/);
});

test('Minha conta: verificar atualização abaixo do não contar visitas e versão no rodapé', () => {
  const naoContar = conta.indexOf('Não contar minhas visitas neste aparelho');
  const verificar = conta.indexOf('Verificar atualização');
  const versao = conta.indexOf('Versão instalada:');
  assert.ok(naoContar > -1 && verificar > naoContar && versao > verificar);
  assert.match(conta, /text-\[10px\] font-bold text-center opacity-60/);
});
