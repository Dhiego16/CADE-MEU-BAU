import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SITPASS_EM_MANUTENCAO,
  MENSAGEM_MANUTENCAO_SITPASS,
  MENSAGEM_MANUTENCAO_DADOS_SALVOS,
  URL_PORTAL_BILHETE_UNICO,
  SITPASS_WORKER_URL,
  formatarSaldoPortal,
} from '../utils/sitpass.ts';

// Manutenção da aba SitPass (13/12/2026): o site do SitPass mudou e o
// endpoint antigo de consulta (/servicosonline/consultasaldo/cartoes)
// saiu do ar (404 no Worker). Com a flag ligada, a aba mostra a tela de
// manutenção e nenhuma consulta é feita ao servidor; favorito, cofre,
// histórico de CPFs e último saldo ficam intactos. Ao religar a consulta
// por um novo caminho, a flag volta para false e este teste deve ser
// atualizado junto.

test('aba SitPass fora de manutenção: consulta pelo portal no ar', () => {
  assert.equal(SITPASS_EM_MANUTENCAO, false);
});

test('mensagem de manutenção explica a queda sem prometer prazo', () => {
  assert.match(MENSAGEM_MANUTENCAO_SITPASS, /site do SitPass mudou/);
  assert.match(MENSAGEM_MANUTENCAO_SITPASS, /consulta de saldo saiu do ar/);
});

test('mensagem garante que os dados salvos continuam guardados', () => {
  assert.match(MENSAGEM_MANUTENCAO_DADOS_SALVOS, /continuam guardados/);
});

test('alternativa oficial é o Portal do Bilhete Único', () => {
  assert.equal(URL_PORTAL_BILHETE_UNICO, 'https://bilheteunico.sitpass.com.br/');
});

test('nova consulta passa pelo Worker SitPass', () => {
  assert.equal(SITPASS_WORKER_URL, 'https://sitpass.cj22233333.workers.dev');
});

test('saldo numérico do portal vira moeda brasileira', () => {
  assert.equal(formatarSaldoPortal(12.9).replace(/\u00a0/g, ' '), 'R$ 12,90');
  assert.equal(formatarSaldoPortal(0).replace(/\u00a0/g, ' '), 'R$ 0,00');
  assert.equal(formatarSaldoPortal(1234.56).replace(/\u00a0/g, ' '), 'R$ 1.234,56');
});

test('saldo ausente ou inválido não inventa valor', () => {
  assert.equal(formatarSaldoPortal(null), null);
  assert.equal(formatarSaldoPortal(undefined), null);
  assert.equal(formatarSaldoPortal(NaN), null);
});
