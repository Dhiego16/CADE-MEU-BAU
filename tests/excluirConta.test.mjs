import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const ler = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('excluir conta: botão em Minha conta com confirmação forte', () => {
  const card = ler('components/CloudSyncCard.tsx');
  assert.match(card, /Excluir minha conta/);
  assert.match(card, /titulo: 'Excluir minha conta'/);
  assert.match(card, /titulo: 'Tem certeza\?'/);
  assert.match(card, /textoConfirmar: 'Excluir conta'/);
  assert.match(card, /cloud\.deleteAccount\(\)/);
});

test('excluir conta: apaga nuvem e usuário, reautentica se login antigo', () => {
  const cloud = ler('utils/cloud.ts');
  assert.match(cloud, /export async function deleteAccount/);
  assert.match(cloud, /deleteCloudData\(uid\)/);
  assert.match(cloud, /deleteUser\(atual\)/);
  assert.match(cloud, /requires-recent-login/);
  assert.match(cloud, /reauthenticateWith/);
});
