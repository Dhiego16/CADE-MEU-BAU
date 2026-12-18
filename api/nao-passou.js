// "Ônibus não passou": relatos de que o ônibus não passou no ponto/linha.
//
//   POST /api/nao-passou   { k: "12345::110", c: "<id anônimo>" }
//   GET  /api/nao-passou?keys=12345::110,12345::020
//        → { data: { "<key>": { n, d } } }   (só relatos de HOJE, Brasília)
//   GET  /api/nao-passou?hoje=1
//        → { linhas: [{ linha, relatos, aparelhos, pontos }] }  (top 10 de hoje)
//
// Mesmo padrão do "Tá lotado?" (/api/lotacao): relato anônimo, sem dado
// pessoal — só ponto, linha, hora e um id aleatório do aparelho (usado só
// para limitar o spam). Uma linha só entra no painel do dia com ao menos
// 2 relatos de 2 aparelhos diferentes, pra um relato isolado não virar
// "linha com problema".

import { getRealDb } from './_db.js';
import { origemPermitida, chaveRelatoValida, ipDoPedido, hashIp, consumirCotaDiaria } from './_antiAbuso.js';

const KEY_RE = /^\d{1,6}::[0-9A-Za-z_.\-]{1,16}$/;
const CLIENT_RE = /^[0-9A-Za-z\-]{8,64}$/;

const MAX_ITEMS = 60;
const MAX_AGE_MS = 2 * 24 * 3600 * 1000;        // relatos com mais de 2 dias saem
const SAME_DEVICE_GAP_MS = 20 * 60 * 1000;      // um aparelho conta 1x por linha a cada 20 min
const MAX_KEYS_PER_GET = 20;
const MAX_DOCS_SCAN = 500;                      // teto de docs lidos no painel do dia
const MIN_RELATOS_PAINEL = 2;
const MIN_APARELHOS_PAINEL = 2;
const MAX_LINHAS_PAINEL = 10;

const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX_POSTS = 40;                      // por IP, por instância
const rate = new Map();

const docId = (key) => key.replace('::', '_');

/** Dia (AAAA-MM-DD) no horário de Brasília (UTC-3). */
const dayId = (ts = Date.now()) => new Date(ts - 3 * 3600 * 1000).toISOString().slice(0, 10);

function rateLimited(ip) {
  const now = Date.now();
  const r = rate.get(ip);
  if (!r || now - r.start > RATE_WINDOW_MS) {
    if (rate.size > 2000) rate.clear();
    rate.set(ip, { start: now, n: 1 });
    return false;
  }
  r.n += 1;
  return r.n > RATE_MAX_POSTS;
}

/** Relatos de hoje de uma chave: nº de relatos e nº de aparelhos diferentes. */
export function resumoHoje(items, now = Date.now()) {
  const hoje = dayId(now);
  const deHoje = (items ?? []).filter(it => dayId(it.t) === hoje);
  return { n: deHoje.length, d: new Set(deHoje.map(it => it.c)).size };
}

/**
 * Linhas com mais relatos de hoje, a partir dos docs { key, items }.
 * Só entram linhas com ao menos MIN_RELATOS_PAINEL relatos de
 * MIN_APARELHOS_PAINEL aparelhos diferentes. Ordem: mais relatos primeiro.
 */
export function topLinhasHoje(keyDocs, now = Date.now()) {
  const hoje = dayId(now);
  const porLinha = new Map();
  for (const { key, items } of keyDocs) {
    const linha = String(key ?? '').split('::')[1];
    if (!linha) continue;
    const deHoje = (items ?? []).filter(it => dayId(it.t) === hoje);
    if (deHoje.length === 0) continue;
    const ponto = String(key).split('::')[0];
    const acc = porLinha.get(linha) ?? { linha, relatos: 0, aparelhos: new Set(), pontos: new Set() };
    acc.relatos += deHoje.length;
    deHoje.forEach(it => acc.aparelhos.add(it.c));
    acc.pontos.add(ponto);
    porLinha.set(linha, acc);
  }
  return [...porLinha.values()]
    .filter(l => l.relatos >= MIN_RELATOS_PAINEL && l.aparelhos.size >= MIN_APARELHOS_PAINEL)
    .map(l => ({ linha: l.linha, relatos: l.relatos, aparelhos: l.aparelhos.size, pontos: l.pontos.size }))
    .sort((a, b) => b.relatos - a.relatos || b.aparelhos - a.aparelhos)
    .slice(0, MAX_LINHAS_PAINEL);
}

export function makeHandler(getDb) {
  return async function handler(req, res) {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') return res.status(200).end();

    let db;
    try {
      db = await getDb();
    } catch (err) {
      console.error('nao-passou: Firebase indisponível:', err?.message);
      return res.status(503).json({ erro: 'Relatos de "não passou" indisponíveis.' });
    }

    // ── Painel do dia: linhas com mais relatos hoje ────────────────────────
    if (req.method === 'GET' && req.query?.hoje === '1') {
      try {
        const refs = (await db.collection('nao_passou').listDocuments()).slice(0, MAX_DOCS_SCAN);
        // Firestore.getAll() exige ao menos 1 argumento: coleção vazia volta direto.
        if (refs.length === 0) {
          res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=300');
          return res.json({ linhas: [] });
        }
        const snaps = await db.getAll(...refs);
        const keyDocs = snaps
          .map((snap, i) => {
            // Doc id "ponto_linha" → chave "ponto::linha" (o 1º "_" é o separador).
            const id = refs[i].path.split('/').pop();
            const sep = id.indexOf('_');
            return {
              key: sep === -1 ? id : `${id.slice(0, sep)}::${id.slice(sep + 1)}`,
              items: snap.exists ? (snap.data().items ?? []) : [],
            };
          });
        res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=300');
        return res.json({ linhas: topLinhasHoje(keyDocs) });
      } catch (err) {
        console.error('nao-passou GET hoje:', err?.message);
        return res.status(500).json({ erro: 'Falha ao ler os relatos.' });
      }
    }

    // ── Leitura por chave ──────────────────────────────────────────────────
    if (req.method === 'GET') {
      const keys = String(req.query?.keys ?? '')
        .split(',').map(s => s.trim()).filter(k => KEY_RE.test(k));
      const unique = [...new Set(keys)].slice(0, MAX_KEYS_PER_GET);
      if (unique.length === 0) return res.status(400).json({ erro: 'Informe ?keys=ponto::linha,... ou ?hoje=1' });

      try {
        const refs = unique.map(k => db.collection('nao_passou').doc(docId(k)));
        const snaps = await db.getAll(...refs);
        const now = Date.now();
        const data = {};
        snaps.forEach((snap, i) => {
          data[unique[i]] = resumoHoje(snap.exists ? (snap.data().items ?? []) : [], now);
        });
        res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=300');
        return res.json({ data });
      } catch (err) {
        console.error('nao-passou GET:', err?.message);
        return res.status(500).json({ erro: 'Falha ao ler os relatos.' });
      }
    }

    // ── Gravação ───────────────────────────────────────────────────────────
    if (req.method === 'POST') {
      if (!origemPermitida(req)) return res.status(403).json({ erro: 'Origem não permitida.' });
      const ip = ipDoPedido(req);
      if (rateLimited(ip)) return res.status(429).json({ erro: 'Muitos relatos. Tente mais tarde.' });

      let body = req.body;
      if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = null; } }
      const { k, c } = body ?? {};

      if (!chaveRelatoValida(k)) return res.status(400).json({ erro: 'Chave inválida.' });
      if (typeof c !== 'string' || !CLIENT_RE.test(c)) return res.status(400).json({ erro: 'Id inválido.' });

      const now = Date.now();
      const device = c.slice(0, 12);
      const entry = { t: now, c: device, h: hashIp(ip) };

      try {
        const ref = db.collection('nao_passou').doc(docId(k));
        const result = await db.runTransaction(async (tx) => {
          const snap = await tx.get(ref);
          let items = snap.exists ? (snap.data().items ?? []) : [];
          items = items.filter(it => now - it.t < MAX_AGE_MS);
          if (items.some(it => (it.c === device || it.h === entry.h) && now - it.t < SAME_DEVICE_GAP_MS)) return 'dup';
          if (!(await consumirCotaDiaria(tx, db, now))) return 'teto';
          items.push(entry);
          if (items.length > MAX_ITEMS) items = items.slice(items.length - MAX_ITEMS);
          tx.set(ref, { items, updatedAt: now });
          return 'ok';
        });
        if (result === 'teto') return res.status(429).json({ erro: 'Muitos relatos hoje. Tente amanhã.' });
        return res.status(200).json({ ok: result === 'ok', motivo: result === 'dup' ? 'duplicada' : undefined });
      } catch (err) {
        console.error('nao-passou POST:', err?.message);
        return res.status(500).json({ erro: 'Falha ao gravar o relato.' });
      }
    }

    return res.status(405).json({ erro: 'Método não permitido.' });
  };
}

export default makeHandler(getRealDb);
