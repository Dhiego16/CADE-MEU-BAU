// ─── Balão de lembrete do SitPass nos resultados da busca ────────────────────
// Quando a busca traz resultados, quem ainda não tem nenhum cartão salvo no
// app (nem conectou no Portal do Bilhete Único) vê um balãozinho lembrando
// que dá pra consultar o saldo do SitPass aqui mesmo, com atalho pra aba.
// Quem já tem cartão salvo/favorito ou já conectou não precisa do lembrete,
// e quem fechar no X não vê de novo (dispensa persistida no aparelho).

/** Chave da dispensa do balão (versionada: mudar o texto = nova versão). */
export const SITPASS_LEMBRETE_BUSCA_KEY = 'cade_sitpass_lembrete_busca_v1';

export interface LembreteSitpassBuscaInput {
  /** Cards de linha na tela (busca com resultados, fora de horário não). */
  temResultados: boolean;
  /** Usuário já fechou o balão no X neste aparelho. */
  dispensado: boolean;
  /** Já conectou no Portal do Bilhete Único (credenciais salvas no aparelho). */
  conectadoPortal: boolean;
  /** Já tem cartão salvo/favorito no app (inclusive restaurado do cofre). */
  temCartaoSalvo: boolean;
}

/**
 * Só mostra pra quem pode se beneficiar: resultados na tela, sem dispensa
 * anterior, sem cartão salvo e sem conexão com o portal.
 */
export function mostrarLembreteSitpassBusca({
  temResultados,
  dispensado,
  conectadoPortal,
  temCartaoSalvo,
}: LembreteSitpassBuscaInput): boolean {
  if (!temResultados) return false;
  if (dispensado) return false;
  if (conectadoPortal) return false;
  if (temCartaoSalvo) return false;
  return true;
}

/** true quando o balão já foi dispensado neste aparelho. */
export function lembreteSitpassDispensado(): boolean {
  try { return !!localStorage.getItem(SITPASS_LEMBRETE_BUSCA_KEY); } catch { return false; }
}

/** Persiste a dispensa: o balão não aparece de novo neste aparelho. */
export function dispensarLembreteSitpass(): void {
  try { localStorage.setItem(SITPASS_LEMBRETE_BUSCA_KEY, '1'); } catch { /* */ }
}
