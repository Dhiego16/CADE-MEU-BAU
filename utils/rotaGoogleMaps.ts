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
