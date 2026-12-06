#!/usr/bin/env node
/**
 * Levanta o grafo linha <-> ponto do Cadê Meu Baú a partir do /api/ponto ao vivo.
 *
 * A RMTC só lista, em cada ponto, as linhas com ônibus a caminho naquele
 * momento. Por isso o levantamento depende da hora: rode em horário de pico
 * (manhã/tarde de dia útil) e use --merge para unir levantamentos de horários
 * diferentes — o grafo final é a união de todos eles.
 *
 * Uso:
 *   node scripts/gerar-grafo-linhas.mjs [--saida grafo-linhas.json]
 *     [--merge grafo-linhas.json] [--concorrencia 3]
 *     [--api https://cademeubau.vercel.app] [--apenas N] [--pausa-ms 250]
 *
 * Saída (grafo-linhas.json):
 *   { geradoEm, fonte, totalPontos, pontosComLinhas, totalLinhas,
 *     levantamentos: [ISO...],
 *     porPonto: { "31700": [{ linha: "081", destino: "CALDAZINHA" }] },
 *     porLinha: { "081": ["31700", ...] } }
 *
 * Nada é inventado: só entram linhas e destinos que a RMTC devolveu de verdade.
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

// Caminho absoluto respeitado; relativo resolve a partir da raiz do repo.
const resolverCaminho = (p) => (isAbsolute(p) ? p : join(ROOT, p));

function parseArgs(argv) {
  const args = {
    saida: 'grafo-linhas.json',
    merge: null,
    concorrencia: 3,
    api: 'https://cademeubau.vercel.app',
    apenas: 0,
    pausaMs: 250,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--saida') args.saida = argv[++i];
    else if (a === '--merge') args.merge = argv[++i];
    else if (a === '--concorrencia') args.concorrencia = Math.max(1, parseInt(argv[++i], 10) || 3);
    else if (a === '--api') args.api = argv[++i].replace(/\/$/, '');
    else if (a === '--apenas') args.apenas = Math.max(0, parseInt(argv[++i], 10) || 0);
    else if (a === '--pausa-ms') args.pausaMs = Math.max(0, parseInt(argv[++i], 10) || 0);
    else if (a === '--ajuda' || a === '-h') {
      console.log('Uso: node scripts/gerar-grafo-linhas.mjs [--saida ARQ] [--merge ARQ] [--concorrencia N] [--api URL] [--apenas N] [--pausa-ms N]');
      process.exit(0);
    } else {
      console.error(`Argumento desconhecido: ${a}`);
      process.exit(2);
    }
  }
  return args;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchComTentativas(url, tentativas = 3) {
  let ultimoErro = null;
  for (let t = 0; t < tentativas; t++) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 10000);
      const res = await fetch(url, { signal: ctrl.signal, headers: { 'User-Agent': 'cade-meu-bau/grafo-linhas' } });
      clearTimeout(timer);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (err) {
      ultimoErro = err;
      await sleep(500 * (t + 1));
    }
  }
  throw ultimoErro;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const pontos = JSON.parse(readFileSync(join(ROOT, 'pontos.json'), 'utf-8'));
  const lista = args.apenas > 0 ? pontos.slice(0, args.apenas) : pontos;
  console.log(`Levantando ${lista.length} pontos de ${pontos.length} (concorrência ${args.concorrencia}, api ${args.api})...`);

  const porPonto = {};
  const falhas = [];
  let feitos = 0;

  // Fila simples com N trabalhadores para não martelar a RMTC.
  const fila = [...lista];
  async function trabalhador() {
    while (fila.length > 0) {
      const ponto = fila.shift();
      try {
        const data = await fetchComTentativas(`${args.api}/api/ponto?ponto=${encodeURIComponent(ponto.id)}`);
        const vistos = new Map();
        for (const h of Array.isArray(data?.horarios) ? data.horarios : []) {
          const linha = String(h?.linha ?? '').trim();
          const destino = String(h?.destino ?? '').trim();
          if (!linha) continue;
          vistos.set(`${linha}|${destino}`, { linha, destino });
        }
        porPonto[ponto.id] = [...vistos.values()].sort((a, b) => a.linha.localeCompare(b.linha));
      } catch (err) {
        falhas.push(ponto.id);
        porPonto[ponto.id] = [];
      }
      feitos++;
      if (feitos % 25 === 0) console.log(`  ${feitos}/${lista.length} pontos...`);
      if (args.pausaMs > 0) await sleep(args.pausaMs);
    }
  }

  await Promise.all(Array.from({ length: args.concorrencia }, trabalhador));

  // Une com levantamento anterior, se pedido.
  let levantamentos = [new Date().toISOString()];
  if (args.merge) {
    const anterior = JSON.parse(readFileSync(resolverCaminho(args.merge), 'utf-8'));
    for (const [pontoId, linhas] of Object.entries(anterior.porPonto ?? {})) {
      const atuais = new Map((porPonto[pontoId] ?? []).map((l) => [`${l.linha}|${l.destino}`, l]));
      for (const l of linhas ?? []) atuais.set(`${l.linha}|${l.destino}`, l);
      porPonto[pontoId] = [...atuais.values()].sort((a, b) => a.linha.localeCompare(b.linha));
    }
    levantamentos = [...(anterior.levantamentos ?? []), ...levantamentos];
    console.log(`Mesclado com levantamento anterior (${anterior.geradoEm ?? 'sem data'}).`);
  }

  const porLinha = {};
  let pontosComLinhas = 0;
  for (const [pontoId, linhas] of Object.entries(porPonto)) {
    if (linhas.length > 0) pontosComLinhas++;
    for (const { linha } of linhas) {
      if (!porLinha[linha]) porLinha[linha] = [];
      if (!porLinha[linha].includes(pontoId)) porLinha[linha].push(pontoId);
    }
  }
  for (const ids of Object.values(porLinha)) ids.sort();

  const grafo = {
    geradoEm: new Date().toISOString(),
    fonte: 'api/ponto ao vivo (RMTC Goiânia)',
    totalPontos: Object.keys(porPonto).length,
    pontosComLinhas,
    totalLinhas: Object.keys(porLinha).length,
    levantamentos,
    porPonto,
    porLinha,
  };

  writeFileSync(resolverCaminho(args.saida), JSON.stringify(grafo, null, 2) + '\n', 'utf-8');
  console.log(`\nPronto: ${args.saida}`);
  console.log(`  pontos com linhas: ${pontosComLinhas}/${grafo.totalPontos}`);
  console.log(`  linhas distintas: ${grafo.totalLinhas}`);
  console.log(`  falhas (sem resposta): ${falhas.length}${falhas.length ? ' — ' + falhas.slice(0, 20).join(', ') : ''}`);
  if (falhas.length > lista.length * 0.2) {
    console.error('Muitas falhas — verifique a API antes de usar este grafo.');
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Falha no levantamento:', err);
  process.exit(1);
});
