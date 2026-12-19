// ── Tarifa RMTC — atualizar manualmente quando mudar ──────────────────────────
import type { SaldoData } from '../types';

export const TARIFA_INTEIRA = 4.30;

/** Parse seguro do saldo monetário brasileiro (ex: "1.234,56" → 1234.56) */
export const parseSaldoMonetario = (raw: string | undefined): number => {
  if (!raw) return 0;
  return parseFloat(raw.replace(/\./g, '').replace(',', '.')) || 0;
};

// ── Limpeza da consulta ao sair da aba SitPass ───────────────────────────────
// Estado TRANSITÓRIO da consulta (formulário + resultado). limparConsulta()
// zera exatamente estes campos — e nada mais: favorito, cofre, histórico de
// CPFs e último saldo ficam intactos. Testado em tests/sitpassConsulta.test.mjs.
/** Estado vazio da consulta: CPF em branco, sem cartões, sem saldo e sem erro. */
export function estadoConsultaVazio() {
  return {
    cpf: '',
    cpfError: null,
    cartoes: [] as never[],
    cartoesErro: null,
    cartaoUnico: false,
    saldoData: null,
    saldoErro: null,
  };
}

// ── Saldo mantido quando o servidor cai (só vale para o cartão favorito) ─────
// Regra do usuário (10/12): a aba mostra sempre o último saldo conhecido; o
// valor só troca quando o saldo de fato mudou. Se o servidor do SitPass cair,
// o valor antigo fica na tela junto com um aviso. A consulta manual NÃO entra
// nessa regra: ela limpa ao iniciar nova busca e mostra só o aviso.
// Testado em tests/sitpassSaldoOffline.test.mjs.

/** Mensagem de indisponibilidade — nunca usar para CPF inválido ou erro da API. */
export const MENSAGEM_SERVIDOR_FORA_DO_AR =
  'O servidor do SitPass está fora do ar. Tente novamente mais tarde.';

/**
 * Falha de rede/tempo esgotado no fetch: AbortError (nosso timeout de 10s)
 * ou TypeError (o navegador não conseguiu falar com o servidor). Qualquer
 * outro erro (ex.: resposta inválida) não é indisponibilidade.
 */
export const isFalhaIndisponibilidade = (err: unknown): boolean => {
  if (!(err instanceof Error)) return false;
  return err.name === 'AbortError' || err.name === 'TypeError';
};

/** Status HTTP de indisponibilidade do servidor (não de erro do pedido). */
export const isStatusIndisponivel = (status: number): boolean =>
  status === 502 || status === 503 || status === 504;

/**
 * Para o cartão favorito, a atualização falhou por indisponibilidade quando
 * o servidor não responde (502/503/504) OU quando o backend do SitPass
 * devolve 404. O Worker repassa esse 404 como status HTTP 404 ou dentro do
 * texto do erro (ex.: "Sitpass retornou erro 404. Tente novamente."). Um
 * CPF que já funcionava antes não vira inválido do nada: 404 na atualização
 * do favorito é o backend fora do ar, não CPF errado. Na consulta manual
 * essa regra NÃO vale — lá o erro aparece como veio (sem valor na tela).
 */
export const isFalhaFavoritoIndisponivel = (status: number, erroApi?: string | null): boolean =>
  isStatusIndisponivel(status) ||
  status === 404 ||
  (typeof erroApi === 'string' && /Sitpass retornou erro \d+/.test(erroApi));

/** O valor que a tela mostra: monetário usa o formatado; viagens, as restantes. */
export const valorExibidoSaldo = (s: SaldoData): string =>
  s.tipo_saldo === 'viagens'
    ? `viagens:${s.viagens_restantes ?? 0}/${s.viagens_total ?? 0}`
    : `valor:${s.saldo_formatado}`;

/** true quando o saldo retornado é diferente do anterior (ou não havia anterior). */
export const valorSaldoMudou = (anterior: SaldoData | null, novo: SaldoData): boolean =>
  !anterior || valorExibidoSaldo(anterior) !== valorExibidoSaldo(novo);

export type ResultadoAtualizacaoFavorito =
  | { ok: true; data: SaldoData }
  | { ok: false; indisponivel: boolean };

/**
 * Decide o que acontece com o cartão favorito após uma atualização:
 * - sucesso com valor diferente → troca o saldo, sem aviso;
 * - sucesso com valor igual → mantém o saldo anterior (mesma referência);
 * - falha por indisponibilidade → mantém o saldo anterior e sinaliza o aviso;
 * - falha por outro erro da API → mantém o saldo anterior, sem aviso de queda.
 */
export function resolverSaldoFavorito(
  anterior: SaldoData | null,
  resultado: ResultadoAtualizacaoFavorito,
): { saldo: SaldoData | null; servidorForaDoAr: boolean } {
  if (!resultado.ok) return { saldo: anterior, servidorForaDoAr: resultado.indisponivel };
  return {
    saldo: valorSaldoMudou(anterior, resultado.data) ? resultado.data : anterior,
    servidorForaDoAr: false,
  };
}

// ── Manutenção da aba SitPass (13/12/2026) ───────────────────────────────────
// O site do SitPass mudou e o endpoint antigo de consulta de saldo
// (/servicosonline/consultasaldo/cartoes) saiu do ar — o Worker recebe 404.
// A consulta nova é pelo Portal do Bilhete Único (CPF + senha da conta do
// usuário), testada e funcionando em 13/12/2026; a manutenção foi desligada
// no mesmo dia. A flag fica como chave de emergência: ligada, a aba volta
// para a tela de manutenção e nenhuma consulta é feita.
// Testado em tests/sitpassManutencao.test.mjs.
export const SITPASS_EM_MANUTENCAO = false;

export const MENSAGEM_MANUTENCAO_SITPASS =
  'Consulta de saldo indisponível agora. Tente novamente mais tarde.';

export const MENSAGEM_MANUTENCAO_DADOS_SALVOS =
  'Seu cartão favorito e seus dados salvos continuam guardados aqui.';

export const URL_PORTAL_BILHETE_UNICO = 'https://bilheteunico.sitpass.com.br/';

// Comprar crédito do Bilhete Único pelo WhatsApp (link oficial informado
// pelo Dhiego em 19/12/2026), já com a mensagem pronta.
export const URL_WHATSAPP_CREDITO =
  'https://wa.me/556231108938?text=' +
  encodeURIComponent('Olá, quero comprar crédito para o Bilhete Único.');

// ── Nova consulta via Portal do Bilhete Único ────────────────────────────────
// O portal pede CPF + senha de conta criada pelo próprio usuário. O app
// manda as credenciais para o Worker (POST /saldo-portal), que faz login
// na API do portal, lista os cartões e devolve o saldo de cada um. A
// senha não é gravada no servidor; no aparelho, só entra no cofre
// criptografado quando o usuário optar por salvar.
export const SITPASS_WORKER_URL = 'https://sitpass.cj22233333.workers.dev';

/** Saldo numérico da API do portal → "R$ 1.234,56". null quando não veio. */
export const formatarSaldoPortal = (saldo: number | null | undefined): string | null => {
  if (typeof saldo !== 'number' || !Number.isFinite(saldo)) return null;
  return saldo.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
};

/** Cartão como a API do portal devolve (via Worker /saldo-portal). */
export interface CartaoPortal {
  descricao: string;
  numero: string | null;
  cdId: string | null;
  crdSnr: string | null;
  nrVia: number | null;
  situacao: string | null;
  saldo: number | null;
  dataSaldo: string | null;
}

/**
 * O portal lista todas as vias já emitidas para o CPF; as antigas vêm
 * BLOQUEADO e sem saldo. Para a tela, só os ATIVO interessam.
 */
export const cartoesAtivos = (cartoes: CartaoPortal[]): CartaoPortal[] =>
  cartoes.filter(c => c.situacao === 'ATIVO');

/** Cartão favorito entre os ativos: o escolhido (crdSnr) ou o primeiro ativo. */
export const escolherFavorito = (
  cartoes: CartaoPortal[],
  crdSnrFavorito: string | null | undefined,
): CartaoPortal | null => {
  const ativos = cartoesAtivos(cartoes);
  if (ativos.length === 0) return null;
  return ativos.find(c => c.crdSnr != null && c.crdSnr === crdSnrFavorito) ?? ativos[0];
};
