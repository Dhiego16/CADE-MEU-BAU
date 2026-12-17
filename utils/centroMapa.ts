// Centro do mapa ao vivo quando o ponto pesquisado não está na base.
//
// Ponto cadastrado: centra no ponto (comportamento de sempre).
// Ponto não cadastrado + GPS do usuário: centra na pessoa, para ela se
// situar e ver o ônibus em relação a ela.
// Ponto não cadastrado sem GPS (negado/indisponível): centro padrão de
// Senador Canedo, sem erro na cara do usuário.

export interface Coordenada { lat: number; lng: number }

export const CENTRO_PADRAO: Coordenada = { lat: -16.72, lng: -49.09 };

export type OrigemCentro = 'ponto' | 'usuario' | 'padrao';

export interface CentroMapa extends Coordenada {
  origem: OrigemCentro;
  zoom: number;
}

const valida = (c: Coordenada | null | undefined): c is Coordenada =>
  !!c && Number.isFinite(c.lat) && Number.isFinite(c.lng) &&
  Math.abs(c.lat) <= 90 && Math.abs(c.lng) <= 180 && (c.lat !== 0 || c.lng !== 0);

export function escolherCentroMapa(
  ponto: Coordenada | null | undefined,
  usuario: Coordenada | null | undefined,
): CentroMapa {
  if (valida(ponto)) return { lat: ponto.lat, lng: ponto.lng, origem: 'ponto', zoom: 15 };
  if (valida(usuario)) return { lat: usuario.lat, lng: usuario.lng, origem: 'usuario', zoom: 15 };
  return { ...CENTRO_PADRAO, origem: 'padrao', zoom: 13 };
}

/** Chave de sessão para não insistir no aviso de ponto não cadastrado. */
export function chaveAvisoPontoNaoCadastrado(stopId: string): string {
  return `cade_meu_bau_aviso_ponto_nao_cadastrado_${stopId.padStart(5, '0')}`;
}
