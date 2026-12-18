import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  deriveKey, encryptPayload, decryptPayload, mergePayload, mergePortal, normalizePayload,
} from '../utils/vault.ts';

// Login do Portal do Bilhete Único dentro do cofre criptografado
// (16/12/2026): round-trip, compatibilidade com cofre antigo e as regras
// de mescla que impedem login desconectado/inválido de ressuscitar.

const UID = 'uid-teste';
const LOGIN = { cpf: '12345678901', senha: 'senha-do-portal' };

const payloadBase = (extra = {}) => normalizePayload({
  cpfs: ['12345678901'],
  favorito: null,
  saldo: null,
  portal: null,
  portalAtualizadoEm: 0,
  portalRemovidoEm: 0,
  ...extra,
});

test('round-trip: login do portal entra e sai do cofre cifrado', async () => {
  const salt = Buffer.from(new Uint8Array(16).fill(7)).toString('base64');
  const key = await deriveKey('senha-do-cofre', salt, 1000);
  const payload = payloadBase({ portal: LOGIN, portalAtualizadoEm: 1000 });
  const blob = await encryptPayload(key, UID, payload, salt);
  assert.ok(!blob.ct.includes(LOGIN.senha), 'senha não pode aparecer no texto cifrado');
  const aberto = await decryptPayload(key, UID, blob);
  assert.deepEqual(aberto.portal, LOGIN);
  assert.equal(aberto.portalAtualizadoEm, 1000);
});

test('cofre antigo (sem login) continua abrindo', async () => {
  const salt = Buffer.from(new Uint8Array(16).fill(3)).toString('base64');
  const key = await deriveKey('senha-do-cofre', salt, 1000);
  // Blob no formato antigo: JSON sem os campos do portal, cifrado igual.
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(UID) },
    key,
    new TextEncoder().encode(JSON.stringify({ cpfs: ['12345678901'], favorito: null, saldo: null })),
  );
  const blob = {
    v: 1,
    salt,
    iv: Buffer.from(iv).toString('base64'),
    ct: Buffer.from(ct).toString('base64'),
  };
  const aberto = await decryptPayload(key, UID, blob);
  assert.equal(aberto.portal, null);
  assert.equal(aberto.portalAtualizadoEm, 0);
  assert.equal(aberto.portalRemovidoEm, 0);
  assert.deepEqual(aberto.cpfs, ['12345678901']);
});

test('normalizePayload descarta login malformado', () => {
  assert.equal(normalizePayload({ portal: { cpf: '123', senha: 'x' } }).portal, null);
  assert.equal(normalizePayload({ portal: { cpf: '12345678901', senha: '' } }).portal, null);
  assert.deepEqual(
    normalizePayload({ portal: { cpf: '123.456.789-01', senha: 'x' } }).portal,
    { cpf: '12345678901', senha: 'x' },
  );
});

test('restauração: aparelho sem login recebe o login do cofre', () => {
  const local = payloadBase();
  const remoto = payloadBase({ portal: LOGIN, portalAtualizadoEm: 1000 });
  const merged = mergePayload(local, remoto);
  assert.deepEqual(merged.portal, LOGIN);
});

test('conectar com cofre aberto: login local mais novo entra no cofre', () => {
  const local = payloadBase({ portal: LOGIN, portalAtualizadoEm: 2000 });
  const remoto = payloadBase();
  assert.deepEqual(mergePayload(local, remoto).portal, LOGIN);
});

test('troca de senha do portal atualiza o cofre (login mais novo vence)', () => {
  const local = payloadBase({ portal: { ...LOGIN, senha: 'nova' }, portalAtualizadoEm: 2000 });
  const remoto = payloadBase({ portal: LOGIN, portalAtualizadoEm: 1000 });
  assert.equal(mergePayload(local, remoto).portal.senha, 'nova');
});

test('desconectar remove do cofre e não ressuscita ao desbloquear', () => {
  // Desconectou neste aparelho (marca de remoção), cofre ainda tinha o login.
  const local = payloadBase({ portalRemovidoEm: 2000 });
  const remoto = payloadBase({ portal: LOGIN, portalAtualizadoEm: 1000 });
  const merged = mergePayload(local, remoto);
  assert.equal(merged.portal, null);
  assert.equal(merged.portalRemovidoEm, 2000);
});

test('401 limpa: marca de remoção de outro aparelho apaga o login local antigo', () => {
  const local = payloadBase({ portal: LOGIN, portalAtualizadoEm: 1000 });
  const remoto = payloadBase({ portalRemovidoEm: 2000 });
  assert.equal(mergePayload(local, remoto).portal, null);
});

test('reconectar depois de desconectar volta a valer', () => {
  const local = payloadBase({ portal: LOGIN, portalAtualizadoEm: 3000, portalRemovidoEm: 2000 });
  const remoto = payloadBase({ portalRemovidoEm: 2000 });
  assert.deepEqual(mergePayload(local, remoto).portal, LOGIN);
});

test('mergePortal sem cofre remoto respeita a remoção local', () => {
  const part = mergePortal(
    { portal: LOGIN, portalAtualizadoEm: 1000, portalRemovidoEm: 2000 },
    null,
  );
  assert.equal(part.portal, null);
});

test('textos não prometem mais que a senha nunca vai para a nuvem', () => {
  const arquivos = [
    '../utils/termos.ts',
    '../components/tabs/SitPassTab.tsx',
    '../components/SitpassVaultCard.tsx',
    '../public/landing.html',
  ];
  for (const rel of arquivos) {
    const texto = readFileSync(new URL(rel, import.meta.url), 'utf8');
    assert.ok(!texto.includes('NÃO entra no cofre'), rel);
    assert.ok(!texto.includes('nunca é enviada para a nuvem'), rel);
    assert.ok(!texto.includes('Nada é enviado para a nuvem'), rel);
    assert.ok(!texto.includes('criptografada só neste aparelho'), rel);
  }
});
