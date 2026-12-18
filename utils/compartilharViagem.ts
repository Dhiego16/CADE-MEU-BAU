// Compartilhar a viagem (Modo Viagem): texto pronto para mandar para
// alguém acompanhar. Privacidade: só linha, destino e tempo estimado que
// o app já mostra — nunca a localização precisa/GPS da pessoa.

export const URL_SOBRE = 'https://cademeubau.com.br/sobre';

export interface DadosViagem {
  linha: string;
  destino?: string;
  /** Minutos estimados até chegar (null/undefined = sem estimativa). */
  minutos?: number | null;
  /** Nome do ponto de descida escolhido, se houver. */
  pontoDescida?: string;
}

/** Texto da mensagem, sem o link (o link vai separado no share). */
export function textoViagem({ linha, destino, minutos, pontoDescida }: DadosViagem): string {
  const destinoTxt = destino?.trim() ? ` (${destino.trim()})` : '';
  let texto = `Estou no ônibus da linha ${linha}${destinoTxt}`;
  if (pontoDescida?.trim()) texto += `, desço em ${pontoDescida.trim()}`;
  if (minutos !== null && minutos !== undefined && Number.isFinite(minutos)) {
    const m = Math.max(0, Math.round(minutos));
    texto += m <= 1 ? ', chego já já' : `, chego em ~${m} min`;
  }
  return `${texto}. Acompanhe pelo Cadê Meu Baú:`;
}

/** Mensagem completa (texto + link principal /sobre). */
export function mensagemViagem(dados: DadosViagem): string {
  return `${textoViagem(dados)} ${URL_SOBRE}`;
}

/** Link direto do WhatsApp com a mensagem pronta. */
export function linkWhatsAppViagem(dados: DadosViagem): string {
  return `https://wa.me/?text=${encodeURIComponent(mensagemViagem(dados))}`;
}
