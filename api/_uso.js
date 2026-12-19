// Leitura agregada da coleção `eventos` (contagens por dia, sem dado pessoal).
// Compartilhado entre o GET protegido de /api/eventos e o GET público de /api/uso.
// O prefixo "_" faz a Vercel NÃO tratar este arquivo como uma rota.

/** Dia (AAAA-MM-DD) no horário de Brasília (UTC-3). */
export const dayId = (ts = Date.now()) => new Date(ts - 3 * 3600 * 1000).toISOString().slice(0, 10);

const bump = (obj, key, n = 1) => { obj[key] = (obj[key] ?? 0) + n; };

function topN(map, n = 10) {
  return Object.entries(map).sort((a, b) => b[1] - a[1]).slice(0, n).map(([nome, total]) => ({ nome, total }));
}

/** Agrega os últimos `dias` dias da coleção `eventos` no formato do painel. */
export async function lerUso(db, dias) {
  const ids = Array.from({ length: dias }, (_, i) => dayId(Date.now() - i * 24 * 3600 * 1000));
  const snaps = await db.getAll(...ids.map(id => db.collection('eventos').doc(id)));
  const porDia = {};
  const total = { eventos: {}, linhas: {}, pontos: {}, abas: {}, origens: {}, lotacao: {}, tipos: {}, horas: {}, versoesApk: {} };
  snaps.forEach((snap, i) => {
    if (!snap.exists) return;
    const d = snap.data();
    porDia[ids[i]] = d.eventos ?? {};
    for (const g of Object.keys(total)) {
      for (const [k, n] of Object.entries(d[g] ?? {})) bump(total[g], k, Number(n) || 0);
    }
  });
  return {
    dias,
    totais: total.eventos,
    porDia,
    porHora: total.horas,
    topLinhas: topN(total.linhas),
    topPontos: topN(total.pontos),
    abas: total.abas,
    origensDeBusca: total.origens,
    lotacao: total.lotacao,
    versoesApk: total.versoesApk,
  };
}

/** Só o dia de hoje (1 leitura) — para o Admin atualizar quase em tempo real sem reler 30 dias. */
export async function lerUsoHoje(db) {
  const dia = dayId();
  const snap = await db.collection('eventos').doc(dia).get();
  const d = snap.exists ? snap.data() : {};
  return { dia, eventos: d.eventos ?? {}, versoesApkHoje: d.versoesApk ?? {} };
}
