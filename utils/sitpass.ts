// ── Tarifa RMTC — atualizar manualmente quando mudar ──────────────────────────
export const TARIFA_INTEIRA = 4.30;

/** Parse seguro do saldo monetário brasileiro (ex: "1.234,56" → 1234.56) */
export const parseSaldoMonetario = (raw: string | undefined): number => {
  if (!raw) return 0;
  return parseFloat(raw.replace(/\./g, '').replace(',', '.')) || 0;
};

// ── Limpeza da consulta ao sair da aba SitPass ───────────────────────────────
// Estado TRANSITÓRIO da consulta (formulário + resultado). limparConsulta()
// zera exatamente estes campos — e nada mais: favorito, cofre, histórico de
// CPFs e último saldo ficam intactos. Testado em tests/sitpassConsulta.test.mjs.
/** Estado vazio da consulta: CPF em branco, sem cartões, sem saldo e sem erro. */
export function estadoConsultaVazio() {
  return {
    cpf: '',
    cpfError: null,
    cartoes: [] as never[],
    cartoesErro: null,
    cartaoUnico: false,
    saldoData: null,
    saldoErro: null,
  };
}
