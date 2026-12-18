import test from 'node:test';
import assert from 'node:assert/strict';
import { cartoesAtivos, escolherFavorito } from '../utils/sitpass.ts';
import { encryptCreds, decryptCreds } from '../utils/portalCreds.ts';
import { origemPermitida } from '../worker/sitpass.js';

// Consulta pelo Portal do Bilhete Único (13/12/2026): o portal lista todas
// as vias já emitidas para o CPF — as antigas vêm BLOQUEADO e sem saldo.
// Só os cartões ATIVO vão para a tela; o favorito é o escolhido pelo
// usuário (crdSnr) ou o primeiro ativo. As credenciais do portal ficam
// criptografadas no aparelho (AES-GCM); aqui testamos a ida e volta.

const cartao = (over) => ({
  descricao: 'Bilhete Único',
  numero: '07.06.0000000-0',
  cdId: '6',
  crdSnr: '1000000',
  nrVia: 1,
  situacao: 'ATIVO',
  saldo: 10,
  dataSaldo: '2026-06-24 18:39:29',
  ...over,
});

test('cartoesAtivos filtra as vias bloqueadas', () => {
  const lista = [
    cartao({ crdSnr: '5', nrVia: 5, situacao: 'ATIVO', saldo: 1.24 }),
    cartao({ crdSnr: '4', nrVia: 4, situacao: 'BLOQUEADO', saldo: null }),
    cartao({ crdSnr: '3', nrVia: 3, situacao: 'BLOQUEADO', saldo: null }),
  ];
  const ativos = cartoesAtivos(lista);
  assert.equal(ativos.length, 1);
  assert.equal(ativos[0].crdSnr, '5');
});

test('escolherFavorito usa o primeiro ativo sem escolha salva', () => {
  const lista = [
    cartao({ crdSnr: '9', situacao: 'BLOQUEADO', saldo: null }),
    cartao({ crdSnr: '7' }),
    cartao({ crdSnr: '8' }),
  ];
  assert.equal(escolherFavorito(lista, null)?.crdSnr, '7');
  assert.equal(escolherFavorito(lista, undefined)?.crdSnr, '7');
});

test('escolherFavorito respeita o crdSnr escolhido', () => {
  const lista = [cartao({ crdSnr: '7' }), cartao({ crdSnr: '8' })];
  assert.equal(escolherFavorito(lista, '8')?.crdSnr, '8');
});

test('escolherFavorito ignora escolha que virou bloqueada', () => {
  const lista = [
    cartao({ crdSnr: '7', situacao: 'BLOQUEADO', saldo: null }),
    cartao({ crdSnr: '8' }),
  ];
  assert.equal(escolherFavorito(lista, '7')?.crdSnr, '8');
});

test('escolherFavorito sem nenhum ativo retorna null', () => {
  assert.equal(escolherFavorito([], null), null);
  assert.equal(escolherFavorito([cartao({ situacao: 'BLOQUEADO', saldo: null })], null), null);
});

test('credenciais do portal: criptografa e descriptografa', async () => {
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  const creds = { cpf: '12345678901', senha: 'senha-do-portal' };
  const blob = await encryptCreds(key, creds);
  assert.ok(!blob.includes(creds.senha), 'texto cifrado não pode conter a senha');
  assert.ok(!blob.includes(creds.cpf), 'texto cifrado não pode conter o CPF');
  assert.deepEqual(await decryptCreds(key, blob), creds);
});

test('credenciais do portal: chave errada não abre', async () => {
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  const outra = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  const blob = await encryptCreds(key, { cpf: '12345678901', senha: 'x' });
  await assert.rejects(() => decryptCreds(outra, blob));
});

test('Worker só aceita chamadas das origens do app', () => {
  assert.equal(origemPermitida('https://cademeubau.vercel.app'), true);
  assert.equal(origemPermitida('https://cademeubau.com.br'), true);
  assert.equal(origemPermitida('https://www.cademeubau.com.br'), true);
  assert.equal(origemPermitida('https://localhost'), true); // Capacitor Android
  assert.equal(origemPermitida('capacitor://localhost'), true); // Capacitor iOS
  assert.equal(origemPermitida('http://localhost:5173'), true); // dev local
  assert.equal(origemPermitida('https://site-qualquer.com'), false);
  assert.equal(origemPermitida('https://cademeubau.vercel.app.evil.com'), false);
  assert.equal(origemPermitida('https://cademeubau.com.br.evil.com'), false);
  assert.equal(origemPermitida('https://evil-cademeubau.com.br'), false);
  assert.equal(origemPermitida(null), false);
  assert.equal(origemPermitida(undefined), false);
});
