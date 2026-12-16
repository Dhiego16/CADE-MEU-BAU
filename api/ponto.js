import { parseHorarios, layoutReconhecido } from './_parseHorarios.js';

// Cache simples
const cache = new Map();
const CACHE_DURATION = 30 * 1000;
const CACHE_MAX_ENTRIES = 200;

// ─── Mensagem falada (atalho da Siri) ───────────────────────────────────────
// A resposta ganha um campo `mensagem` pronto para ser falado, no mesmo
// espírito da consulta por número do veículo em /api/realtimebus: o atalho
// só busca a URL e fala o campo, sem montar frase nem filtrar lista.

function expandirDestino(destino) {
  return String(destino ?? '')
    .replace(/^T\s+/, 'Terminal ')
    .replace(/^JD\s+/, 'Jardim ')
    .replace(/^PCA\s+/, 'Praça ')
    .replace(/^PQ\s+/, 'Parque ');
}

// "41" → minutos; "31Aprox." → minutos aproximados; "AGORA" → 0;
// "12:30" → horário de tabela; "---"/vazio → sem previsão (null).
function interpretarTempo(valor) {
  const t = String(valor ?? '').trim();
  if (!t || t === '---') return null;
  if (/agora/i.test(t)) return { minutos: 0, aprox: false };
  const relogio = t.match(/^(\d{1,2}):(\d{2})$/);
  if (relogio) return { relogio: `${relogio[1]}:${relogio[2]}` };
  const numero = t.match(/\d+/);
  if (!numero) return null;
  return { minutos: Number(numero[0]), aprox: /aprox/i.test(t) };
}

function falarTempo(tempo) {
  if (!tempo) return null;
  if (tempo.relogio) return `às ${tempo.relogio}`;
  if (tempo.minutos === 0) return 'chegando agora';
  const unidade = tempo.minutos === 1 ? 'minuto' : 'minutos';
  return tempo.aprox
    ? `em aproximadamente ${tempo.minutos} ${unidade}`
    : `em ${tempo.minutos} ${unidade}`;
}

function fraseDaLinha(h) {
  const proximo = falarTempo(interpretarTempo(h.proximo));
  const seguinte = falarTempo(interpretarTempo(h.seguinte));
  let frase = `Linha ${h.linha}, sentido ${expandirDestino(h.destino)}`;
  frase += proximo ? `: próximo ${proximo}` : ': sem previsão do próximo';
  if (seguinte) frase += `, o seguinte ${seguinte}`;
  return frase;
}

export function mensagemHorarios(horarios, linhaDesejada) {
  if (!horarios || horarios.length === 0) {
    return linhaDesejada
      ? `Sem previsão pra linha ${linhaDesejada} nesse ponto agora.`
      : 'Sem previsão de ônibus nesse ponto agora.';
  }
  if (linhaDesejada) {
    // Uma entrada por sentido; fala todos (normalmente um ou dois).
    return horarios.map(fraseDaLinha).join('. ') + '.';
  }
  // Sem filtro: os três próximos a passar, do mais perto pro mais longe.
  const ordenados = [...horarios].sort((a, b) => {
    const ta = interpretarTempo(a.proximo)?.minutos ?? Infinity;
    const tb = interpretarTempo(b.proximo)?.minutos ?? Infinity;
    return ta - tb;
  });
  return 'Próximos ônibus nesse ponto: ' + ordenados.slice(0, 3).map(fraseDaLinha).join('; ') + '.';
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');

  if (req.method === 'OPTIONS') return res.status(200).end();

  const { ponto: pontoRaw, linha } = req.query;

  if (!pontoRaw) {
    return res.json({
      message: '🚌 API de Horários de Ônibus - RMTC Goiânia',
      uso: {
        'Todas as linhas': '/api/ponto?ponto=12345',
        'Linha específica': '/api/ponto?ponto=12345&linha=020',
      },
    });
  }

  // Ponto e espaço são limpos aqui (número ditado pra Siri vem como "31.700").
  const ponto = String(pontoRaw).replace(/\D/g, '');
  if (!/^\d{1,6}$/.test(ponto)) {
    return res.status(400).json({
      erro: 'Ponto inválido. Use apenas números.',
      mensagem: 'Não entendi o número do ponto.',
    });
  }

  const linhaDesejada = linha ? linha.replace(/\D/g, '') : null;
  const cacheKey = `${ponto}-${linhaDesejada || 'todas'}`;

  const cached = cache.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < CACHE_DURATION) {
    return res.json({ ...cached.data, fromCache: true });
  }

  try {
    const { horarios, layoutOk } = await buscarHorarios(ponto, linhaDesejada);
    const resultado = {
      ponto,
      linha: linhaDesejada || 'todas',
      timestamp: new Date().toISOString(),
      horarios,
      mensagem: mensagemHorarios(horarios, linhaDesejada),
    };
    // Sem a tabela conhecida e sem nenhuma linha: pode ser ponto sem previsão agora OU a RMTC mudou o HTML.
    // Não muda o comportamento do app; só deixa rastro nos logs da Vercel e um campo pra diagnóstico.
    if (!layoutOk && horarios.length === 0) {
      resultado.aviso = 'layout_desconhecido';
      console.error(`[ponto] HTML da RMTC sem a tabela esperada (ponto ${ponto}) — layout pode ter mudado.`);
    }
    if (cache.size >= CACHE_MAX_ENTRIES) cache.delete(cache.keys().next().value);
    cache.set(cacheKey, { timestamp: Date.now(), data: resultado });
    res.setHeader('Cache-Control', 's-maxage=15, stale-while-revalidate=30');
    res.json(resultado);
  } catch (err) {
    console.error('Erro:', err);
    res.status(500).json({
      erro: 'Erro ao buscar horários',
      mensagem: 'Não consegui consultar os horários agora.',
    });
  }
}

async function buscarHorarios(ponto, linhaDesejada) {
  const url = `https://www.rmtcgoiania.com.br/index.php?option=com_rmtclinhas&view=pedhorarios&format=raw&ponto=${ponto}`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);

  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0',
        'Referer': 'https://www.rmtcgoiania.com.br/',
      },
    });
    clearTimeout(timeout);
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${res.statusText}`);
    const html = await res.text();
    return { horarios: parseHorarios(html, linhaDesejada), layoutOk: layoutReconhecido(html) };
  } catch (err) {
    clearTimeout(timeout);
    throw err;
  }
}
