import test from 'node:test';
import assert from 'node:assert/strict';
import { estadoConsultaVazio } from '../utils/sitpass.ts';

// Limpeza da consulta SitPass ao sair da aba: o estado vazio é o contrato
// do que limparConsulta() zera — CPF, erro, cartões, saldo e erros — e nada
// além disso (favorito, cofre, histórico de CPFs e último saldo não entram).

test('estadoConsultaVazio: CPF em branco, sem cartões, sem saldo e sem erro', () => {
  assert.deepEqual(estadoConsultaVazio(), {
    cpf: '',
    cpfError: null,
    cartoes: [],
    cartoesErro: null,
    cartaoUnico: false,
    saldoData: null,
    saldoErro: null,
  });
});

test('estadoConsultaVazio: não inclui favorito, cofre, histórico nem último saldo', () => {
  const chaves = Object.keys(estadoConsultaVazio()).sort();
  assert.deepEqual(chaves, [
    'cartaoUnico', 'cartoes', 'cartoesErro', 'cpf', 'cpfError', 'saldoData', 'saldoErro',
  ]);
  for (const proibida of ['favorito', 'favoritoSaldo', 'vault', 'saldoHistorico', 'cpfsSalvos']) {
    assert.ok(!chaves.includes(proibida), `não deve limpar ${proibida}`);
  }
});

test('estadoConsultaVazio: cada chamada devolve um objeto novo', () => {
  const a = estadoConsultaVazio();
  const b = estadoConsultaVazio();
  assert.notEqual(a, b);
  assert.notEqual(a.cartoes, b.cartoes);
});
