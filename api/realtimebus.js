const cache = new Map();
const CACHE_DURATION = 10 * 1000;
const CACHE_MAX_ENTRIES = 200;

// Busca um veículo pelo número na lista de ônibus em operação.
// Retorna o ônibus ou null quando ele não está rodando (fora de serviço,
// em intervalo ou número inexistente — a RMTC não distingue os casos).
export function findBusByNumero(onibus, numero) {
  return onibus.find(bus => bus.numero === numero) ?? null;
}

export default async function handler(req, res) {
  // Consulta por número do veículo: /api/realtimebus?numero=50101
  // Retorna só aquele ônibus, ou { erro } quando ele não está disponível.
  // Pensado para atalhos/automações que não querem filtrar a frota inteira.
  if (req.query.numero !== undefined) {
    const numeroRaw = String(req.query.numero).replace(/\D/g, '');
    if (!numeroRaw || numeroRaw.length > 6) {
      return res.status(400).json({ erro: 'Número inválido.' });
    }
    try {
      const onibus = await fetchOnibus('000');
      // Frota vazia é queda do tempo real da RMTC, não ônibus indisponível.
      if (onibus.length === 0) {
        return res.status(503).json({ erro: 'Tempo real indisponível no momento.' });
      }
      const bus = findBusByNumero(onibus, Number(numeroRaw));
      if (!bus) {
        return res.status(404).json({ erro: 'Ônibus não disponível.' });
      }
      res.setHeader('Cache-Control', 's-maxage=10, stale-while-revalidate=20');
      return res.status(200).json(bus);
    } catch (err) {
      return res.status(err.status ?? 500).json({ erro: err.message });
    }
  }

  const raw = String(req.query.linha ?? '000').replace(/\D/g, '');
  if (!raw || raw.length > 4) {
    return res.status(400).json({ erro: 'Linha inválida.' });
  }
  const linha = raw.padStart(3, '0');

  try {
    const onibus = await fetchOnibus(linha);
    res.setHeader('Cache-Control', 's-maxage=10, stale-while-revalidate=20');
    return res.status(200).json(onibus);
  } catch (err) {
    return res.status(err.status ?? 500).json({ erro: err.message });
  }
}

// Lista de ônibus em operação da linha ('000' = todas), com cache de 10s.
// Erros sobem como Error com .status (502 da RMTC, 500 de rede/timeout).
async function fetchOnibus(linha) {
  const now = Date.now();
  const cached = cache.get(linha);
  if (cached && now - cached.time < CACHE_DURATION) {
    return cached.data;
  }

  const params = new URLSearchParams({
    option: 'com_rmtclinhas',
    view: 'cconaweb',
    format: 'json',
    linha,
  });

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);

  try {
    const response = await fetch(`https://rmtcgoiania.com.br/index.php?${params}`, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0',
        'X-Requested-With': 'XMLHttpRequest',
        'Referer': 'https://rmtcgoiania.com.br/',
      },
    });
    clearTimeout(timeout);

    if (!response.ok) {
      const err = new Error(`RMTC respondeu HTTP ${response.status}`);
      err.status = 502;
      throw err;
    }

    const data = await response.json();

    const onibus = (data.onibus || [])
      .filter(bus => bus.Situacao !== 'ForaServico' && bus.Situacao !== 'Intervalo')
      .map(bus => ({
        numero: bus.Numero,
        lat: bus.Latitude,
        lng: bus.Longitude,
        destino: bus.Destino?.DestinoCurto || 'N/A',
        status: bus.Situacao,
        linha: bus.Linha?.LinhaNumero,
      }));

    if (cache.size >= CACHE_MAX_ENTRIES) cache.delete(cache.keys().next().value);
    cache.set(linha, { data: onibus, time: now });

    return onibus;
  } catch (err) {
    clearTimeout(timeout);
    if (err.status) throw err;
    const wrapped = new Error(err instanceof Error ? err.message : 'Erro ao buscar ônibus');
    wrapped.status = 500;
    throw wrapped;
  }
}
