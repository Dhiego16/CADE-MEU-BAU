import test from 'node:test';
import assert from 'node:assert/strict';
import {
  saldoAbaixoDaPassagem,
  deveAvisarSaldoBaixo,
  marcarAvisoSaldoBaixo,
  reiniciarAvisosSaldoBaixo,
  mensagemSaldoBaixo,
} from '../utils/saldoBaixo.ts';
import { TARIFA_INTEIRA } from '../utils/sitpass.ts';

// Aviso de saldo insuficiente na aba SitPass: modal próprio do app quando o
// saldo do cartão ativo fica abaixo da tarifa inteira (R$ 4,30), uma vez por
// sessão para cada valor de saldo.

test('tarifa de referência é a inteira do app (R$ 4,30)', () => {
  assert.equal(TARIFA_INTEIRA, 4.3);
});

test('saldo abaixo da passagem avisa; igual ou acima, não', () => {
  reiniciarAvisosSaldoBaixo();
  assert.equal(saldoAbaixoDaPassagem(4.29), true);
  assert.equal(saldoAbaixoDaPassagem(0), true);
  assert.equal(saldoAbaixoDaPassagem(4.3), false);
  assert.equal(saldoAbaixoDaPassagem(8.6), false);
  assert.equal(deveAvisarSaldoBaixo(2.0), true);
  assert.equal(deveAvisarSaldoBaixo(4.3), false);
  assert.equal(deveAvisarSaldoBaixo(10), false);
});

test('sem saldo (null/undefined/NaN) não avisa', () => {
  reiniciarAvisosSaldoBaixo();
  assert.equal(deveAvisarSaldoBaixo(null), false);
  assert.equal(deveAvisarSaldoBaixo(undefined), false);
  assert.equal(deveAvisarSaldoBaixo(Number.NaN), false);
});

test('não repete o aviso para o mesmo saldo na mesma sessão', () => {
  reiniciarAvisosSaldoBaixo();
  assert.equal(deveAvisarSaldoBaixo(1.5), true);
  marcarAvisoSaldoBaixo(1.5);
  assert.equal(deveAvisarSaldoBaixo(1.5), false);
  // Mesmo valor com ruído de float continua sendo o mesmo saldo.
  assert.equal(deveAvisarSaldoBaixo(1.5000001), false);
});

test('saldo mudou e continua baixo: avisa de novo', () => {
  reiniciarAvisosSaldoBaixo();
  marcarAvisoSaldoBaixo(3.0);
  assert.equal(deveAvisarSaldoBaixo(3.0), false);
  assert.equal(deveAvisarSaldoBaixo(2.5), true);
});

test('mensagem mostra saldo e valor da passagem, sem emoji', () => {
  const msg = mensagemSaldoBaixo('R$ 2,00', false);
  assert.match(msg, /R\$ 2,00/);
  assert.match(msg, /não cobre uma passagem de R\$ 4,30/);
  assert.doesNotMatch(msg, /\p{Extended_Pictographic}/u);
});

test('com portal fora do ar, mensagem fala em último saldo conhecido', () => {
  const msg = mensagemSaldoBaixo('R$ 1,00', true);
  assert.match(msg, /último saldo conhecido \(R\$ 1,00\)/);
  assert.match(msg, /pode ter mudado/);
  assert.doesNotMatch(msg, /\p{Extended_Pictographic}/u);
});
