// Aviso guiado para favoritar a linha buscada.
//
// Regra combinada: só depois de uma busca manual com resultado, só para
// quem ainda não tem nenhuma linha favoritada e no máximo uma vez por dia
// neste aparelho. A data gravada é a da exibição (não a do fechamento),
// para recarregar o app não fazer o aviso voltar no mesmo dia.

export const FAVORITE_HINT_LAST_SHOWN_KEY = 'cade_meu_bau_aviso_favorito_dia';

export interface FavoriteHintStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface FavoriteHintDecisionInput {
  /** Origem da última busca concluída ('manual', 'history', 'nearby'...). */
  searchSource: string | null | undefined;
  /** Quantidade de linhas favoritas agora. */
  favoritesCount: number;
  /** Quantidade de linhas visíveis no resultado agora. */
  visibleLinesCount: number;
  isLoading: boolean;
  hasError: boolean;
  /** Outro tour/modal aberto (ou splash) bloqueia a exibição. */
  blocked: boolean;
  /** Dia local da última exibição, no formato YYYY-MM-DD. */
  lastShownDate: string | null | undefined;
  /** Dia local de hoje, no formato YYYY-MM-DD. */
  today: string;
}

/** Dia local (não UTC) em YYYY-MM-DD: "uma vez por dia" é o dia do usuário. */
export function localDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function shouldShowFavoriteHint(input: FavoriteHintDecisionInput): boolean {
  return (
    input.searchSource === 'manual' &&
    input.favoritesCount === 0 &&
    input.visibleLinesCount > 0 &&
    !input.isLoading &&
    !input.hasError &&
    !input.blocked &&
    input.lastShownDate !== input.today
  );
}

export function readFavoriteHintLastShown(
  storage: FavoriteHintStorage,
): string | null {
  try {
    return storage.getItem(FAVORITE_HINT_LAST_SHOWN_KEY);
  } catch {
    return null;
  }
}

export function markFavoriteHintShown(
  storage: FavoriteHintStorage,
  today: string = localDateKey(),
): void {
  try {
    storage.setItem(FAVORITE_HINT_LAST_SHOWN_KEY, today);
  } catch {
    /* sem armazenamento: o aviso pode voltar, mas nunca quebra a busca */
  }
}

function normalizeLineNumber(value: string): string {
  const clean = value.trim().toUpperCase();
  // 081 e 81 são a mesma linha para quem digitou a busca.
  return clean.replace(/^0+(?=\d)/, '');
}

/**
 * Linha cujo botão de favoritar recebe o destaque: a linha digitada na
 * busca, quando ela está entre os resultados visíveis; senão, a primeira
 * linha visível. Sem resultado visível, não há aviso.
 */
export function chooseFavoriteHintLine<T extends { number: string }>(
  visibleLines: T[],
  searchedLine: string,
): T | null {
  if (visibleLines.length === 0) return null;
  const wanted = normalizeLineNumber(searchedLine);
  if (wanted) {
    const exact = visibleLines.find(
      line => normalizeLineNumber(line.number) === wanted,
    );
    if (exact) return exact;
  }
  return visibleLines[0];
}
