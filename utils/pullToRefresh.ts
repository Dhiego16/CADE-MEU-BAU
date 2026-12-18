// Lógica pura do "puxar para atualizar" (pull-to-refresh).
//
// O conteúdo acompanha o dedo com resistência: anda menos que o dedo e
// tem um teto, como nos apps nativos. Soltar depois do limite dispara a
// atualização; soltar antes, volta sem atualizar.

/** Deslocamento (px, já com resistência) que arma a atualização. */
export const PULL_THRESHOLD = 64;

/** Teto do deslocamento do conteúdo, por mais que puxe. */
export const PULL_MAX = 104;

/** Altura em que o conteúdo "segura" enquanto atualiza. */
export const PULL_HOLD = 56;

/** Resistência: o conteúdo anda 60% do caminho do dedo. */
export function pullOffset(dy: number): number {
  if (!Number.isFinite(dy) || dy <= 0) return 0;
  return Math.min(PULL_MAX, dy * 0.6);
}

/** Passou do limite: soltar agora atualiza. */
export function pullReady(offset: number): boolean {
  return offset >= PULL_THRESHOLD;
}

/** Progresso 0..1 até armar, para girar/esmaecer o indicador. */
export function pullProgress(offset: number): number {
  if (!Number.isFinite(offset) || offset <= 0) return 0;
  return Math.min(1, offset / PULL_THRESHOLD);
}
