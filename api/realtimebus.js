const cache = new Map();
const CACHE_DURATION = 10 * 1000;
const CACHE_MAX_ENTRIES = 200;

// Busca um veículo pelo número na lista de ônibus em operação.
// Retorna o ônibus ou null quando ele não está rodando (fora de serviço,
// em intervalo ou número inexistente — a RMTC não distingue os casos).
export function findBusByNumero(onibus, numero) {
  return onibus.find(bus => bus.numero === numero) ?? null;
}

const STATUS_FALADO = {
  NoHorario: 'no horário',
  Atrasado: 'atrasado',
  Adiantado: 'adiantado',
};

// Frase pronta para ser falada (atalho da Siri na moto): status traduzido
// ("NoHorario" viraria leitura estranha) e abreviações comuns do destino
// expandidas. O restante do destino vai como a RMTC entrega.
export function mensagemDoOnibus(bus) {
  const destino = String(bus.destino ?? '')
    .replace(/^T\s+/, 'Terminal ')
    .replace(/^JD\s+/, 'Jardim ')
    .replace(/^PCA\s+/, 'Praça ')
    .replace(/^PQ\s+/, 'Parque ');
  const status = STATUS_FALADO[bus.status] ?? String(bus.status ?? '').toLowerCase();
  return `Ônibus ${bus.numero}, linha ${bus.linha}, sentido ${destino}, ${status}.`;
}

export default async function handler(req, res) {
  // Consulta por número do veículo: /api/realtimebus?numero=50101
  // Retorna só aquele ônibus, ou { erro } quando ele não está disponível.
  // Pensado para atalhos/automações que não querem filtrar a frota inteira.
  // Sempre responde 200 com um campo `mensagem` pronto para ser falado:
  // a ação "Obter conteúdo de URL" dos Atalhos pode interromper o atalho
  // num HTTP de erro antes de ler o corpo, e aí o "não disponível" nunca
  // seria falado. Ponto e espaço no número são limpos aqui no servidor,
  // então o atalho não precisa filtrar o texto ditado.
  if (req.query.numero !== undefined) {
    const numeroRaw = String(req.query.numero).replace(/\D/g, '');
    if (!numeroRaw || numeroRaw.length > 6) {
      return res.status(200).json({ erro: 'Número inválido.', mensagem: 'Não entendi o número do ônibus.' });
    }
    try {
      const onibus = await fetchOnibus('000');
      // Frota vazia é queda do tempo real da RMTC, não ônibus indisponível.
      if (onibus.length === 0) {
        return res.status(200).json({ erro: 'Tempo real indisponível no momento.', mensagem: 'Tempo real indisponível no momento.' });
      }
      const bus = findBusByNumero(onibus, Number(numeroRaw));
      if (!bus) {
        return res.status(200).json({ erro: 'Ônibus não disponível.', mensagem: `Ônibus ${Number(numeroRaw)} não disponível.` });
      }
      res.setHeader('Cache-Control', 's-maxage=10, stale-while-revalidate=20');
      return res.status(200).json({ ...bus, mensagem: mensagemDoOnibus(bus) });
    } catch (err) {
      return res.status(200).json({ erro: err.message, mensagem: 'Tempo real indisponível no momento.' });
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
