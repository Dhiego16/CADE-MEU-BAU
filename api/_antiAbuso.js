// Anti-abuso compartilhado das rotas /api que gravam (lotacao, nao-passou,
// historico, eventos). O prefixo "_" faz a Vercel NÃO tratar como rota.
//
// O que isto resolve (análise de 17/12/2026):
// - Origin/Referer explícito de fora dos domínios do app é recusado, igual
//   ao /api/tiles. Ausente ou "null" (APK/WebView, PWA antigo) passa —
//   bloquear ausência quebraria clientes legítimos, e curl sempre pode
//   omitir/forjar o header; o objetivo é barrar abuso casual de navegador.
// - Chave de relato só no formato real: ponto de 5 dígitos + linha curta.
//   NÃO valida contra pontos.json/grafo: ponto fora da base e linha fora
//   do levantamento são relatos legítimos no app (ponto não cadastrado,
//   linhas que a RMTC mostra e o grafo de 45 linhas não cobre).
// - Dedup também por hash do IP: trocar o id de aparelho não burla mais o
//   "1 relato por linha a cada X min" a partir do mesmo IP. Só o hash
//   (12 hex de SHA-256) é guardado, nunca o IP. Troca consciente: pessoas
//   no mesmo Wi-Fi/NAT contam como uma só por linha na janela.
// - Teto diário global de gravações coletivas no Firestore, contado na
//   mesma transação do relato: mesmo com IPs rotacionando, o abuso não
//   esgota a cota gratuita (20 mil escritas/dia) nem derruba o resto.

import { createHash } from 'node:crypto';

const HOSTS_PERMITIDOS = new Set([
  'cademeubau.com.br',
  'www.cademeubau.com.br',
  'admin.cademeubau.com.br',
  'cademeubau.vercel.app',
  'cade-meu-bau-admin.vercel.app',
  'localhost',
  '127.0.0.1',
]);

export function origemPermitida(req) {
  for (const valor of [req.headers?.origin, req.headers?.referer]) {
    if (!valor || valor === 'null') continue;
    try {
      const host = new URL(valor).hostname;
      if (!HOSTS_PERMITIDOS.has(host) && !host.endsWith('.muse.ai')) return false;
    } catch {
      return false;
    }
  }
  return true;
}

const CHAVE_RELATO_RE = /^\d{5}::[0-9A-Za-z]{1,6}$/;
export const chaveRelatoValida = (k) => typeof k === 'string' && CHAVE_RELATO_RE.test(k);

export function ipDoPedido(req) {
  return String(req.headers?.['x-forwarded-for'] ?? 'x').split(',')[0].trim() || 'x';
}

export const hashIp = (ip) =>
  createHash('sha256').update(`cmb:${ip}`).digest('hex').slice(0, 12);

// Teto de gravações coletivas por dia (lotacao + nao-passou + historico).
// Uso real é de dezenas/dia; 4000 é folga enorme e ainda protege a cota.
export const TETO_GRAVACOES_DIA = 4000;

/** Dia (AAAA-MM-DD) em Brasília (UTC-3), para o contador do teto. */
export const diaId = (ts = Date.now()) =>
  new Date(ts - 3 * 3600 * 1000).toISOString().slice(0, 10);

/**
 * Dentro da transação do relato: lê o contador do dia e, se ainda houver
 * folga, agenda o incremento. Devolve false se o teto estourou (a rota
 * responde 429 sem gravar o relato). Precisa ser chamado ANTES de qualquer
 * escrita na transação (regra do Firestore: leituras antes de escritas).
 */
export async function consumirCotaDiaria(tx, db, now = Date.now()) {
  const ref = db.collection('limites').doc(`gravacoes-${diaId(now)}`);
  const snap = await tx.get(ref);
  const total = snap.exists ? (snap.data().total ?? 0) : 0;
  if (total >= TETO_GRAVACOES_DIA) return false;
  tx.set(ref, { total: total + 1, updatedAt: now }, { merge: true });
  return true;
}
