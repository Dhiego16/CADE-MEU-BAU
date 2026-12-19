// Tema padrão segue o aparelho (prefers-color-scheme). A escolha manual
// no botão sol/lua manda e fica salva; sem escolha manual, o app acompanha
// o tema do sistema, inclusive se ele mudar com o app aberto.
//
// Legado: antes o tema salvo era gravado a cada abertura, mesmo sem a
// pessoa tocar no botão — e o padrão era sempre escuro. Por isso um
// 'light' salvo antigo só pode ter vindo do botão (escolha manual),
// enquanto um 'dark' salvo antigo é indistinguível do padrão e passa a
// seguir o aparelho. Quem escolher manualmente de novo grava a marca
// TEMA_MANUAL_KEY e nunca mais é sobreposto pelo sistema.

export const TEMA_KEY = 'cade_meu_bau_theme';
export const TEMA_MANUAL_KEY = 'cade_meu_bau_theme_manual';

export function temEscolhaManual(
  salvo: string | null,
  manual: string | null,
): boolean {
  if (manual === '1' && (salvo === 'light' || salvo === 'dark')) return true;
  return salvo === 'light';
}

export function resolverTemaClaro(
  salvo: string | null,
  manual: string | null,
  sistemaClaro: boolean,
): boolean {
  if (manual === '1' && (salvo === 'light' || salvo === 'dark')) {
    return salvo === 'light';
  }
  if (salvo === 'light') return true;
  return sistemaClaro;
}
