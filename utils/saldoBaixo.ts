// ── Aviso de saldo insuficiente na aba SitPass ───────────────────────────────
// Quando o saldo do cartão ativo exibido na aba fica abaixo do valor da
// passagem (tarifa inteira), a aba abre um aviso no modal próprio do app
// (utils/popup.ts). Para não encher o saco, o aviso aparece uma vez por
// sessão para cada valor de saldo: fechar e reabrir a aba com o mesmo saldo
// não repete o modal; se o saldo mudar e continuar abaixo da passagem,
// avisa de novo. O registro fica só em memória (some ao fechar o app).
// Testado em tests/saldoBaixo.test.mjs.

import { TARIFA_INTEIRA } from './sitpass.ts';

/** true quando o saldo não cobre uma passagem (abaixo da tarifa inteira). */
export function saldoAbaixoDaPassagem(
  saldo: number | null | undefined,
  tarifa: number = TARIFA_INTEIRA,
): boolean {
  return typeof saldo === 'number' && Number.isFinite(saldo) && saldo < tarifa;
}

/** Chave do aviso por valor de saldo, em centavos (evita ruído de float). */
export function chaveAvisoSaldoBaixo(saldo: number): string {
  return `saldo:${Math.round(saldo * 100)}`;
}

const avisadosNaSessao = new Set<string>();

/** true quando deve abrir o modal agora: saldo baixo e ainda não avisado. */
export function deveAvisarSaldoBaixo(
  saldo: number | null | undefined,
  tarifa: number = TARIFA_INTEIRA,
): boolean {
  return saldoAbaixoDaPassagem(saldo, tarifa) && !avisadosNaSessao.has(chaveAvisoSaldoBaixo(saldo as number));
}

/** Registra que o aviso deste valor de saldo já foi mostrado nesta sessão. */
export function marcarAvisoSaldoBaixo(saldo: number): void {
  avisadosNaSessao.add(chaveAvisoSaldoBaixo(saldo));
}

/** Limpa o registro da sessão (usado nos testes). */
export function reiniciarAvisosSaldoBaixo(): void {
  avisadosNaSessao.clear();
}

/**
 * Texto do modal. Com o portal fora do ar, o saldo exibido é o último
 * conhecido — o texto deixa isso claro, sem tratar o valor como atual.
 */
export function mensagemSaldoBaixo(
  saldoFormatado: string,
  ultimoSaldoConhecido: boolean,
  tarifa: number = TARIFA_INTEIRA,
): string {
  const passagem = `R$ ${tarifa.toFixed(2).replace('.', ',')}`;
  if (ultimoSaldoConhecido) {
    return `Pelo último saldo conhecido (${saldoFormatado}), seu cartão não cobre uma passagem de ${passagem}. O portal está fora do ar, então o saldo pode ter mudado. Recarregue antes de embarcar.`;
  }
  return `Seu saldo de ${saldoFormatado} não cobre uma passagem de ${passagem}. Recarregue antes de embarcar.`;
}
