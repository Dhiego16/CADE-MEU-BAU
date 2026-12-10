import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MENSAGEM_SERVIDOR_FORA_DO_AR,
  estadoConsultaVazio,
  isFalhaFavoritoIndisponivel,
  isFalhaIndisponibilidade,
  isStatusIndisponivel,
  resolverSaldoFavorito,
  valorSaldoMudou,
} from '../utils/sitpass.ts';

// Saldo mantido quando o servidor do SitPass cai — SÓ para o cartão favorito.
// Regra do usuário (10/12): o valor exibido só troca quando o saldo de fato
// mudou; se a atualização do favorito falhar por indisponibilidade, o valor
// antigo fica na tela junto com o aviso de servidor fora do ar. A consulta
// manual NÃO entra nessa regra: ela limpa ao iniciar nova busca e mostra só
// o aviso, sem valor na tela.

const saldoMonetario = (formatado, saldo = '10,00') => ({
  cpf: '00000000000',
  tipoParceria: 'COMUM',
  cartaoNumero: '123',
  cartaoDescricao: 'Bilhete Único',
  tipo_saldo: 'monetario',
  saldo,
  saldo_formatado: formatado,
});

const saldoViagens = (restantes, total = 10) => ({
  cpf: '00000000000',
  tipoParceria: 'ESTUDANTE',
  cartaoNumero: '456',
  cartaoDescricao: 'Passe Livre Estudantil',
  tipo_saldo: 'viagens',
  viagens_usadas: total - restantes,
  viagens_total: total,
  viagens_restantes: restantes,
  saldo_formatado: '',
});

const erroComNome = (nome) => {
  const e = new Error('falhou');
  e.name = nome;
  return e;
};

// ── Classificação de falha de rede/tempo esgotado ──────────────────────────

test('isFalhaIndisponibilidade: AbortError (timeout) e TypeError (sem conexão) são indisponibilidade', () => {
  assert.equal(isFalhaIndisponibilidade(erroComNome('AbortError')), true);
  assert.equal(isFalhaIndisponibilidade(erroComNome('TypeError')), true);
});

test('isFalhaIndisponibilidade: erro genérico ou valor sem Error não é indisponibilidade', () => {
  assert.equal(isFalhaIndisponibilidade(new Error('boom')), false);
  assert.equal(isFalhaIndisponibilidade(erroComNome('SyntaxError')), false);
  assert.equal(isFalhaIndisponibilidade('Sem conexão'), false);
  assert.equal(isFalhaIndisponibilidade(null), false);
});

// ── Classificação de status HTTP ──────────────────────────────────────────

test('isStatusIndisponivel: 502/503/504 são indisponibilidade; 400/404/500 não são', () => {
  for (const s of [502, 503, 504]) assert.equal(isStatusIndisponivel(s), true, `status ${s}`);
  for (const s of [400, 404, 500]) assert.equal(isStatusIndisponivel(s), false, `status ${s}`);
});

// ── Classificação do favorito: 404 do backend é indisponibilidade ─────────

test('isFalhaFavoritoIndisponivel: 404 na atualização do favorito é indisponibilidade, qualquer que seja o texto', () => {
  assert.equal(isFalhaFavoritoIndisponivel(404), true);
  assert.equal(isFalhaFavoritoIndisponivel(404, 'CPF inválido.'), true);
  assert.equal(isFalhaFavoritoIndisponivel(503), true);
});

test('isFalhaFavoritoIndisponivel: erro repassado pelo Worker ("Sitpass retornou erro 404") é indisponibilidade', () => {
  assert.equal(isFalhaFavoritoIndisponivel(500, 'Sitpass retornou erro 404. Tente novamente.'), true);
  assert.equal(isFalhaFavoritoIndisponivel(500, 'Sitpass retornou erro 503. Tente novamente.'), true);
});

test('isFalhaFavoritoIndisponivel: outro erro da API (sem 404 e sem repasse do backend) não é indisponibilidade', () => {
  assert.equal(isFalhaFavoritoIndisponivel(400, 'CPF inválido.'), false);
  assert.equal(isFalhaFavoritoIndisponivel(500, 'Erro ao atualizar cartão favorito.'), false);
  assert.equal(isFalhaFavoritoIndisponivel(200, null), false);
});

// ── Valor só muda quando o saldo muda ─────────────────────────────────────

test('valorSaldoMudou: sem saldo anterior, qualquer saldo é mudança', () => {
  assert.equal(valorSaldoMudou(null, saldoMonetario('R$ 10,00')), true);
});

test('valorSaldoMudou: mesmo valor formatado não é mudança; valor diferente é', () => {
  assert.equal(valorSaldoMudou(saldoMonetario('R$ 10,00'), saldoMonetario('R$ 10,00')), false);
  assert.equal(valorSaldoMudou(saldoMonetario('R$ 10,00'), saldoMonetario('R$ 8,00')), true);
});

test('valorSaldoMudou: viagens comparam as restantes (e o total)', () => {
  assert.equal(valorSaldoMudou(saldoViagens(5), saldoViagens(5)), false);
  assert.equal(valorSaldoMudou(saldoViagens(5), saldoViagens(4)), true);
  assert.equal(valorSaldoMudou(saldoViagens(5, 10), saldoViagens(5, 12)), true);
});

test('valorSaldoMudou: trocar o tipo de saldo é mudança', () => {
  assert.equal(valorSaldoMudou(saldoMonetario('R$ 10,00'), saldoViagens(5)), true);
});

// ── Decisão do favorito ───────────────────────────────────────────────────

test('resolverSaldoFavorito: sucesso com valor igual mantém o saldo anterior (mesma referência) e sem aviso', () => {
  const anterior = saldoMonetario('R$ 10,00');
  const r = resolverSaldoFavorito(anterior, { ok: true, data: saldoMonetario('R$ 10,00') });
  assert.equal(r.saldo, anterior);
  assert.equal(r.servidorForaDoAr, false);
});

test('resolverSaldoFavorito: sucesso com valor diferente troca o saldo e sem aviso', () => {
  const anterior = saldoMonetario('R$ 10,00');
  const novo = saldoMonetario('R$ 5,70');
  const r = resolverSaldoFavorito(anterior, { ok: true, data: novo });
  assert.equal(r.saldo, novo);
  assert.equal(r.servidorForaDoAr, false);
});

test('resolverSaldoFavorito: falha por indisponibilidade mantém o valor antigo e sinaliza o aviso', () => {
  const anterior = saldoMonetario('R$ 10,00');
  const r = resolverSaldoFavorito(anterior, { ok: false, indisponivel: true });
  assert.equal(r.saldo, anterior);
  assert.equal(r.servidorForaDoAr, true);
});

test('resolverSaldoFavorito: falha por outro erro da API mantém o valor antigo, sem aviso de queda', () => {
  const anterior = saldoMonetario('R$ 10,00');
  const r = resolverSaldoFavorito(anterior, { ok: false, indisponivel: false });
  assert.equal(r.saldo, anterior);
  assert.equal(r.servidorForaDoAr, false);
});

test('resolverSaldoFavorito: falha por indisponibilidade sem saldo anterior não inventa valor', () => {
  const r = resolverSaldoFavorito(null, { ok: false, indisponivel: true });
  assert.equal(r.saldo, null);
  assert.equal(r.servidorForaDoAr, true);
});

// ── Mensagem e contrato da consulta manual ────────────────────────────────

test('MENSAGEM_SERVIDOR_FORA_DO_AR: diz que o servidor está fora do ar, sem emoji', () => {
  assert.match(MENSAGEM_SERVIDOR_FORA_DO_AR, /fora do ar/);
  assert.doesNotMatch(MENSAGEM_SERVIDOR_FORA_DO_AR, /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u);
});

test('consulta manual: o estado limpo não tem saldo — falha mostra só o aviso, sem valor', () => {
  // A consulta manual limpa o saldo ao iniciar nova busca (estadoConsultaVazio)
  // e o erro de indisponibilidade usa só a mensagem de servidor fora do ar.
  assert.equal(estadoConsultaVazio().saldoData, null);
  assert.equal(isFalhaIndisponibilidade(erroComNome('TypeError')), true);
});

test('CPF inválido nunca vira aviso de servidor fora do ar', () => {
  assert.equal(isStatusIndisponivel(400), false);
  assert.equal(isFalhaIndisponibilidade(new Error('CPF inválido. Verifique os dígitos.')), false);
  assert.equal(isFalhaFavoritoIndisponivel(400, 'CPF inválido.'), false);
});
