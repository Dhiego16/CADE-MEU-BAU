// Pins do mapa no nosso desenho: mesmo formato de pin para ponto e ônibus.
// Ponto: pin azul com "P" no miolo branco. Ônibus: pin inteiro na cor da
// situação (verde no horário, vermelho atrasado, laranja adiantado; sem
// situação conhecida, azul do app — não inventa estado).
// Desenho moderno: gradiente suave, brilho no topo, miolo branco com sombra
// interna leve e contorno branco — legível em tamanho pequeno, nos dois temas.

export const COR_PIN_PONTO = '#2563eb';
export const COR_PIN_ONIBUS_SEM_SITUACAO = '#2563eb';

/** Clareia (positivo) ou escurece (negativo) uma cor #rrggbb. */
function tom(cor: string, quantidade: number): string {
  const hex = cor.replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(hex)) return cor;
  const canal = (i: number) => {
    const v = parseInt(hex.slice(i, i + 2), 16);
    const alvo = quantidade >= 0 ? 255 : 0;
    const misturado = Math.round(v + (alvo - v) * Math.abs(quantidade));
    return misturado.toString(16).padStart(2, '0');
  };
  return `#${canal(0)}${canal(2)}${canal(4)}`;
}

const pinSvg = (cor: string, miolo: string): string => {
  const idGradiente = `pinGrad-${cor.replace('#', '')}`;
  const caminho = 'M20 46.5C20 46.5 5.8 33 5.8 19.2a14.2 14.2 0 1 1 28.4 0C34.2 33 20 46.5 20 46.5Z';
  return (
    `<svg viewBox="0 0 40 48" width="100%" height="100%" aria-hidden="true">` +
    `<defs><linearGradient id="${idGradiente}" x1="0" y1="0" x2="0" y2="1">` +
    `<stop offset="0%" stop-color="${tom(cor, 0.28)}"/>` +
    `<stop offset="55%" stop-color="${cor}"/>` +
    `<stop offset="100%" stop-color="${tom(cor, -0.18)}"/>` +
    `</linearGradient></defs>` +
    // Base sólida na cor (fallback) + gradiente por cima.
    `<path d="${caminho}" fill="${cor}"/>` +
    `<path d="${caminho}" fill="url(#${idGradiente})" stroke="#ffffff" stroke-width="2.4" stroke-linejoin="round"/>` +
    // Brilho suave no topo do pin.
    `<ellipse cx="14.5" cy="11.5" rx="5.2" ry="3" fill="#ffffff" opacity="0.35" transform="rotate(-24 14.5 11.5)"/>` +
    // Miolo branco com anel sutil.
    `<circle cx="20" cy="19.2" r="10.6" fill="#ffffff"/>` +
    `<circle cx="20" cy="19.2" r="10.6" fill="none" stroke="rgba(15,23,42,0.10)" stroke-width="1"/>` +
    miolo +
    `</svg>`
  );
};

/** HTML do pin de ponto de parada: "P" bem centralizado no miolo branco. */
export function pinPontoHtml(cor: string = COR_PIN_PONTO, corTexto?: string): string {
  const corP = corTexto ?? cor;
  return pinSvg(
    cor,
    `<text x="20" y="19.2" text-anchor="middle" dominant-baseline="central" font-family="Arial, Helvetica, sans-serif" font-size="15" font-weight="900" letter-spacing="-0.5" fill="${corP}">P</text>`,
  );
}

/** HTML do pin de ônibus ao vivo: pin inteiro na cor da situação, ônibus com volume. */
export function pinOnibusHtml(corSituacao: string | null | undefined): string {
  const cor = corSituacao ?? COR_PIN_ONIBUS_SEM_SITUACAO;
  const idCorpo = `onibusCorpo-${cor.replace('#', '')}`;
  const miolo =
    `<defs><linearGradient id="${idCorpo}" x1="0" y1="0" x2="0" y2="1">` +
    `<stop offset="0%" stop-color="${tom(cor, 0.38)}"/>` +
    `<stop offset="45%" stop-color="${cor}"/>` +
    `<stop offset="100%" stop-color="${tom(cor, -0.22)}"/>` +
    `</linearGradient>` +
    `<linearGradient id="onibusVidro" x1="0" y1="0" x2="0" y2="1">` +
    `<stop offset="0%" stop-color="#e0f2fe"/>` +
    `<stop offset="100%" stop-color="#bae6fd"/>` +
    `</linearGradient></defs>` +
    // Sombra suave embaixo do ônibus (volume 3D).
    `<ellipse cx="20" cy="27.6" rx="7.6" ry="1.7" fill="rgba(15,23,42,0.20)"/>` +
    // Rodas atrás da carroceria.
    `<rect x="13.8" y="24.2" width="3.8" height="3" rx="1.4" fill="#1e293b"/>` +
    `<rect x="22.4" y="24.2" width="3.8" height="3" rx="1.4" fill="#1e293b"/>` +
    // Carroceria com gradiente e contorno suave.
    `<rect x="12.4" y="11.8" width="15.2" height="13.4" rx="3.8" fill="${cor}"/>` +
    `<rect x="12.4" y="11.8" width="15.2" height="13.4" rx="3.8" fill="url(#${idCorpo})" stroke="rgba(15,23,42,0.14)" stroke-width="0.8"/>` +
    // Para-brisa com brilho diagonal.
    `<rect x="14.2" y="13.6" width="11.6" height="5" rx="1.8" fill="url(#onibusVidro)"/>` +
    `<path d="M16.4 18.6 L19.6 13.6 L21.8 13.6 L18.6 18.6 Z" fill="#ffffff" opacity="0.55"/>` +
    // Faixa clara e grade.
    `<rect x="14.2" y="19.6" width="11.6" height="1.5" rx="0.75" fill="#ffffff" opacity="0.75"/>` +
    // Faróis com halo.
    `<circle cx="15.7" cy="22.9" r="1.7" fill="#fef9c3" opacity="0.65"/>` +
    `<circle cx="24.3" cy="22.9" r="1.7" fill="#fef9c3" opacity="0.65"/>` +
    `<circle cx="15.7" cy="22.9" r="1.05" fill="#ffffff"/>` +
    `<circle cx="24.3" cy="22.9" r="1.05" fill="#ffffff"/>` +
    // Brilho no teto.
    `<ellipse cx="17.4" cy="13" rx="3.6" ry="1.1" fill="#ffffff" opacity="0.5" transform="rotate(-10 17.4 13)"/>`;
  return pinSvg(cor, miolo);
}
