// Foto da conta Google servida pela própria origem (/api/foto).
//
// Por quê: a foto (lh3.googleusercontent.com) aparecia quebrada no painel
// Minha conta e no botão de perfil em cademeubau.com.br, mesmo com a CSP
// liberando *.googleusercontent.com e referrerPolicy="no-referrer" — o
// mesmo padrão dos tiles do mapa, que só desenharam quando passaram a vir
// pela própria origem. O proxy só aceita host do Google (api/foto.js) e,
// se mesmo assim falhar, os componentes caem para a inicial do nome.

export function fotoContaUrl(photo: string | null | undefined): string | null {
  if (!photo) return null;
  try {
    const u = new URL(photo);
    if (u.protocol === 'https:' && u.hostname.endsWith('.googleusercontent.com')) {
      return `/api/foto?u=${encodeURIComponent(photo)}`;
    }
    return photo;
  } catch {
    return null;
  }
}
