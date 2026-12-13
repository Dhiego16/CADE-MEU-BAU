// "Sugerir um ponto" — contribuição da comunidade para expandir a base
// de pontos (pontos.json). A pessoa está no ponto, informa o número da
// placa e o app captura a localização do aparelho; a sugestão vai para
// uma fila de moderação no KV do Worker de alertas (chaves
// `sugestao:<timestamp>:<id>`) e só entra na base depois de aprovada.
//
// Este módulo é a lógica pura (validação) + o envio. O formulário fica
// em components/SugerirPonto.tsx e a rota em worker/cade-meu-bau-alerts.js
// (POST /sugerir-ponto) — as validações daqui são repetidas lá, porque
// quem chama o Worker direto não passa pelo app.

export const SUGERIR_PONTO_URL =
  'https://cade-meu-bau-alerts.cj22233333.workers.dev/sugerir-ponto';

/** Grande Goiânia — mesmo bbox de api/_osmPontos.js (REGIAO). */
export const REGIAO_SUGERIR_PONTO = {
  latMin: -17.15,
  latMax: -16.30,
  lngMin: -49.70,
  lngMax: -48.80,
};

export interface SugestaoPonto {
  /** Número do ponto como está na placa, normalizado para 5 dígitos. */
  numero: string;
  lat: number;
  lng: number;
  /** Nome da rua / referência opcional, já limpa. */
  referencia: string;
}

export type ValidacaoSugestao =
  | { ok: true; dados: SugestaoPonto }
  | { ok: false; erro: string };

/**
 * Normaliza o número digitado: só dígitos, 4 ou 5, completando com zero
 * à esquerda (a placa mostra 1401, a base guarda 01401). null = inválido.
 */
export function normalizarNumeroPonto(entrada: unknown): string | null {
  const texto = String(entrada ?? '').trim();
  if (!/^\d{4,5}$/.test(texto)) return null;
  return texto.padStart(5, '0');
}

export function dentroDaRegiao(lat: unknown, lng: unknown): boolean {
  return (
    typeof lat === 'number' && typeof lng === 'number' &&
    Number.isFinite(lat) && Number.isFinite(lng) &&
    lat >= REGIAO_SUGERIR_PONTO.latMin && lat <= REGIAO_SUGERIR_PONTO.latMax &&
    lng >= REGIAO_SUGERIR_PONTO.lngMin && lng <= REGIAO_SUGERIR_PONTO.lngMax
  );
}

/**
 * Referência é texto livre de estranhos — dado hostil. Sem marcação,
 * aspas, barra invertida nem caracteres de controle, até 80 caracteres
 * (mesma limpeza de limparNome em api/_osmPontos.js). NUNCA renderizar
 * como HTML: nem aqui, nem quando o ponto aprovado entrar na base —
 * nome de parada vai parar em popup do Leaflet, que injeta HTML.
 * O Worker repete esta limpeza; não confiar só no app.
 */
export function limparReferencia(entrada: unknown): string {
  return String(entrada ?? '')
    .replace(/[\u0000-\u001f<>"'`&\\]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
}

/**
 * Valida a sugestão antes de enviar. `idsExistentes` são os números que
 * já estão na base (pontos.json): duplicata é bloqueada com mensagem
 * amigável, não faz sentido enfileirar o que o app já conhece.
 */
export function validarSugestao(
  entrada: { numero?: unknown; lat?: unknown; lng?: unknown; referencia?: unknown },
  idsExistentes: ReadonlySet<string>,
): ValidacaoSugestao {
  const numero = normalizarNumeroPonto(entrada?.numero);
  if (!numero) {
    return { ok: false, erro: 'Digite o número do ponto como está na placa (4 ou 5 dígitos).' };
  }
  if (idsExistentes.has(numero)) {
    return { ok: false, erro: `O ponto ${numero} já está no app. Obrigado mesmo assim!` };
  }
  if (!dentroDaRegiao(entrada?.lat, entrada?.lng)) {
    return {
      ok: false,
      erro: 'Não conseguimos uma localização válida na região de Goiânia. Fique perto do ponto e tente de novo.',
    };
  }
  return {
    ok: true,
    dados: {
      numero,
      lat: Math.round((entrada.lat as number) * 1e6) / 1e6,
      lng: Math.round((entrada.lng as number) * 1e6) / 1e6,
      referencia: limparReferencia(entrada?.referencia),
    },
  };
}

/** Envia a sugestão já validada para a fila de moderação no Worker. */
export async function enviarSugestao(
  dados: SugestaoPonto,
  fetchFn: typeof fetch = fetch,
): Promise<{ ok: boolean; erro?: string }> {
  try {
    const res = await fetchFn(SUGERIR_PONTO_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(dados),
    });
    const corpo = await res.json().catch(() => null);
    if (res.ok && corpo?.ok) return { ok: true };
    return {
      ok: false,
      erro: typeof corpo?.erro === 'string'
        ? corpo.erro
        : 'Não foi possível enviar agora. Tente novamente em alguns minutos.',
    };
  } catch {
    return { ok: false, erro: 'Sem conexão para enviar a sugestão. Tente novamente.' };
  }
}
