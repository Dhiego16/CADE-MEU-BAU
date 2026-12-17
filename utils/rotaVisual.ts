// Visual compartilhado das linhas de rota sobre o mapa (Modo Viagem e
// planejador): linha grossa com pontas/junções redondas e um contorno claro
// por baixo, como nos apps de entrega, para destacar sobre qualquer mapa.
// A pé é azul (paleta do app); o trecho de ônibus do planejador segue
// amarelo. Sem traçado inventado: aqui só muda o desenho da linha que já
// existe (rota OSRM a pé ou reta entre pontos do planejador).

export interface EstiloLinhaRota {
  color: string;
  weight: number;
  opacity: number;
  lineCap: 'round';
  lineJoin: 'round';
  dashArray?: string;
  interactive: false;
}

export const COR_ROTA_A_PE = '#2563eb';
export const COR_ROTA_ONIBUS = '#fbbf24';
export const COR_CONTORNO_ROTA = '#ffffff';

/** Contorno claro desenhado sob a linha principal. */
export function estiloContornoRota(tracejada = false): EstiloLinhaRota {
  return {
    color: COR_CONTORNO_ROTA,
    weight: 10,
    opacity: 0.95,
    lineCap: 'round',
    lineJoin: 'round',
    ...(tracejada ? { dashArray: '2, 10' } : {}),
    interactive: false,
  };
}

/**
 * Linha principal da rota a pé: azul grossa e contínua quando é a rota real
 * pelas ruas; azul tracejada quando é o fallback aproximado (linha reta).
 */
export function estiloRotaAPe(aproximada = false): EstiloLinhaRota {
  return {
    color: COR_ROTA_A_PE,
    weight: 6,
    opacity: 0.95,
    lineCap: 'round',
    lineJoin: 'round',
    ...(aproximada ? { dashArray: '2, 10' } : {}),
    interactive: false,
  };
}

/** Trecho de ônibus do planejador: amarelo grosso, mesmo contorno claro. */
export function estiloRotaOnibus(): EstiloLinhaRota {
  return {
    color: COR_ROTA_ONIBUS,
    weight: 6,
    opacity: 0.95,
    lineCap: 'round',
    lineJoin: 'round',
    interactive: false,
  };
}
