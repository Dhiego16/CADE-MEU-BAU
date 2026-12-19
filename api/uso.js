// Estatísticas de uso públicas (somente leitura), para o painel Admin atualizar ao vivo.
// São apenas contagens agregadas por dia — sem id de aparelho, sem IP, sem dado pessoal —
// por isso o dono optou por deixar sem chave (decisão de 13/12/2026).
//
//   GET /api/uso   → agregados dos últimos 30 dias + atualizadoEm

import { getRealDb } from './_db.js';
import { lerUso, lerUsoHoje } from './_uso.js';

export function makeUsoHandler(getDb) {
  return async function handler(req, res) {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    if (req.method === 'OPTIONS') return res.status(200).end();
    if (req.method !== 'GET') return res.status(405).json({ erro: 'Método não permitido.' });

    try {
      const db = await getDb();
      const hoje = req.query?.hoje === '1' || /[?&]hoje=1(?:&|$)/.test(req.url || '');
      if (hoje) {
        const usoHoje = await lerUsoHoje(db);
        // CDN segura 2s: varios Admins abertos viram 1 leitura de origem a cada 2s.
        res.setHeader('Cache-Control', 'public, s-maxage=2, stale-while-revalidate=5');
        return res.json({ ...usoHoje, atualizadoEm: new Date().toISOString() });
      }
      const uso = await lerUso(db, 30);
      res.setHeader('Cache-Control', 'public, s-maxage=10, stale-while-revalidate=30');
      return res.json({ ...uso, atualizadoEm: new Date().toISOString() });
    } catch (err) {
      console.error('uso GET:', err?.message);
      return res.status(500).json({ erro: 'Falha ao ler as estatísticas.' });
    }
  };
}

export default makeUsoHandler(getRealDb);
