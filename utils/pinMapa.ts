// Pins do mapa no nosso desenho: mesmo formato de pin para ponto e ônibus.
// Ponto: pin azul com "P" branco. Ônibus: pin inteiro na cor da situação
// (verde no horário, vermelho atrasado, laranja adiantado; sem situação
// conhecida, azul do app — não inventa estado).

export const COR_PIN_PONTO = '#2563eb';
export const COR_PIN_ONIBUS_SEM_SITUACAO = '#2563eb';

const pinSvg = (cor: string, miolo: string): string =>
  `<svg viewBox="0 0 36 44" width="100%" height="100%" aria-hidden="true">` +
  `<path d="M18 42.5C18 42.5 3.5 28.5 3.5 16.5a14.5 14.5 0 1 1 29 0C32.5 28.5 18 42.5 18 42.5Z" fill="${cor}" stroke="#ffffff" stroke-width="2"/>` +
  miolo +
  `</svg>`;

/** HTML do pin de ponto de parada: "P" no miolo. */
export function pinPontoHtml(cor: string = COR_PIN_PONTO, corTexto: string = '#ffffff'): string {
  return pinSvg(
    cor,
    `<text x="18" y="22" text-anchor="middle" font-family="Arial, sans-serif" font-size="16" font-weight="900" fill="${corTexto}">P</text>`,
  );
}

/** HTML do pin de ônibus ao vivo: pin inteiro na cor da situação. */
export function pinOnibusHtml(corSituacao: string | null | undefined): string {
  const cor = corSituacao ?? COR_PIN_ONIBUS_SEM_SITUACAO;
  const miolo =
    `<circle cx="18" cy="16.5" r="10" fill="#ffffff"/>` +
    // Frente do ônibus simplificada, na cor do pin.
    `<g fill="${cor}">` +
    `<rect x="11.5" y="10" width="13" height="11" rx="2.5"/>` +
    `<rect x="13" y="11.8" width="10" height="4" rx="1" fill="#ffffff"/>` +
    `<circle cx="14.6" cy="18.6" r="1.3" fill="#ffffff"/>` +
    `<circle cx="21.4" cy="18.6" r="1.3" fill="#ffffff"/>` +
    `</g>`;
  return pinSvg(cor, miolo);
}
