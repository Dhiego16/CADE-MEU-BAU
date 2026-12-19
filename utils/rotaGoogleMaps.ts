// Rota no Google Maps: monta o link de direções no transporte público.
// Origem/destino podem ser coordenadas ("lat,lng" do GPS) ou texto digitado.

export function montarUrlRotaGoogleMaps(origem: string, destino: string): string {
  const params = new URLSearchParams({
    api: '1',
    origin: origem.trim(),
    destination: destino.trim(),
    travelmode: 'transit',
  });
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

// Esquema do app Google Maps (iOS): abre o app direto e o PWA fica
// limpo atrás. Sem isso, o link web vira folha interna do Safari no
// PWA e, ao voltar, o app fica preso na tela de carregamento do Google.
export function montarUrlEsquemaGoogleMaps(origem: string, destino: string): string {
  const params = new URLSearchParams({
    saddr: origem.trim(),
    daddr: destino.trim(),
    directionsmode: 'transit',
  });
  return `comgooglemaps://?${params.toString()}`;
}

// PWA instalado no iPhone: é só nele que a folha interna prende a volta.
export function ehIosStandalone(ua: string, standalone: boolean): boolean {
  return standalone && /iPhone|iPad|iPod/.test(ua);
}
