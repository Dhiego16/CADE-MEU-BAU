import { useState, useCallback, useEffect, useRef } from 'react';
import { SaldoData, SaldoHistorico } from '../types';
import {
  CartaoPortal,
  SITPASS_EM_MANUTENCAO,
  SITPASS_WORKER_URL,
  cartoesAtivos,
  escolherFavorito,
  formatarSaldoPortal,
  isFalhaIndisponibilidade,
  isStatusIndisponivel,
  MENSAGEM_SERVIDOR_FORA_DO_AR,
  resolverSaldoFavorito,
} from '../utils/sitpass';
import { PortalCreds, clearPortalCreds, hasPortalCreds, loadPortalCreds, savePortalCreds } from '../utils/portalCreds';
import { VAULT_RESTORED_EVENT } from '../utils/vault';
import { markSitpassSaved } from '../utils/analytics';

const FAVORITO_KEY = 'cade_meu_bau_sitpass_favorito';
const SALDO_KEY = 'cade_meu_bau_saldo_historico';

// Cartão SitPass salvo para uso pessoal — sempre atualiza sozinho quando o
// app abre, sem precisar digitar CPF/senha de novo. No fluxo do Portal do
// Bilhete Único, o cartão é identificado pelo crdSnr.
export interface CartaoFavorito {
  cpf: string; // somente dígitos
  cartaoIndex: number; // legado da consulta antiga
  cartaoNumero: string;
  cartaoDescricao: string;
  tipoParceria: string;
  crdSnr?: string; // identificação do cartão na API do portal
}

const horaAgora = (): string =>
  new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

/** Cartão do portal → formato de saldo que o resto do app já entende. */
const paraSaldoData = (cpf: string, cartao: CartaoPortal): SaldoData | null => {
  const formatado = formatarSaldoPortal(cartao.saldo);
  if (!formatado) return null;
  return {
    cpf,
    tipoParceria: 'BILHETE_UNICO',
    cartaoNumero: cartao.numero ?? '',
    cartaoDescricao: cartao.descricao || 'Bilhete Único',
    tipo_saldo: 'monetario',
    // parseSaldoMonetario espera "1.234,56"
    saldo: cartao.saldo!.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
    saldo_formatado: formatado,
  };
};

export function useSitpass() {
  // Conta do portal conectada neste aparelho (credenciais salvas cifradas)
  const [conectado, setConectado] = useState<boolean>(() => hasPortalCreds());
  const [cartoes, setCartoes] = useState<CartaoPortal[]>([]);
  const [conectando, setConectando] = useState(false);
  const [erroConexao, setErroConexao] = useState<string | null>(null);

  const [saldoHistorico, setSaldoHistorico] = useState<SaldoHistorico | null>(() => {
    try { return JSON.parse(localStorage.getItem(SALDO_KEY) || 'null'); } catch { return null; }
  });

  // ── Cartão favorito (uso pessoal, persistente) ───────────────────────────
  const [favorito, setFavorito] = useState<CartaoFavorito | null>(() => {
    try { return JSON.parse(localStorage.getItem(FAVORITO_KEY) || 'null'); } catch { return null; }
  });
  const [favoritoSaldo, setFavoritoSaldo] = useState<SaldoData | null>(null);
  const [favoritoDataSaldo, setFavoritoDataSaldo] = useState<string | null>(null);
  const [favoritoLoading, setFavoritoLoading] = useState(false);
  const [favoritoErro, setFavoritoErro] = useState<string | null>(null);
  // true quando a última atualização falhou por servidor fora do ar — o
  // saldo antigo fica na tela junto com o aviso (regra do usuário, 10/12).
  const [favoritoServidorForaDoAr, setFavoritoServidorForaDoAr] = useState(false);
  const [favoritoAtualizadoAs, setFavoritoAtualizadoAs] = useState<string | null>(null);
  const consultandoRef = useRef(false);

  const aplicarResultado = useCallback((cpf: string, lista: CartaoPortal[]) => {
    setCartoes(lista);
    const escolhido = escolherFavorito(lista, favorito?.crdSnr);
    if (!escolhido) {
      setFavoritoErro('Nenhum cartão ativo encontrado nesta conta do portal.');
      return;
    }
    const novoFavorito: CartaoFavorito = {
      cpf,
      cartaoIndex: 0,
      cartaoNumero: escolhido.numero ?? '',
      cartaoDescricao: escolhido.descricao || 'Bilhete Único',
      tipoParceria: 'BILHETE_UNICO',
      crdSnr: escolhido.crdSnr ?? undefined,
    };
    try { localStorage.setItem(FAVORITO_KEY, JSON.stringify(novoFavorito)); } catch { /* */ }
    setFavorito(novoFavorito);

    const saldoData = paraSaldoData(cpf, escolhido);
    if (saldoData) {
      setFavoritoSaldo(prev => resolverSaldoFavorito(prev, { ok: true, data: saldoData }).saldo);
      setFavoritoDataSaldo(escolhido.dataSaldo);
      setFavoritoAtualizadoAs(horaAgora());
      const agora = new Date();
      const historico: SaldoHistorico = {
        saldo_formatado: saldoData.saldo_formatado,
        cartaoDescricao: saldoData.cartaoDescricao,
        data: agora.toLocaleDateString('pt-BR'),
        hora: horaAgora(),
      };
      setSaldoHistorico(historico);
      try { localStorage.setItem(SALDO_KEY, JSON.stringify(historico)); } catch { /* */ }
    }
    setFavoritoErro(null);
    setFavoritoServidorForaDoAr(false);
  }, [favorito?.crdSnr]);

  /**
   * Consulta o portal via Worker. Retorna a lista de cartões ou lança
   * { indisponivel, mensagem } — indisponivel=true só para queda de
   * servidor/rede (o saldo antigo fica na tela com aviso).
   */
  const consultarPortal = useCallback(async (creds: PortalCreds): Promise<CartaoPortal[]> => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20000);
    try {
      const res = await fetch(`${SITPASS_WORKER_URL}/saldo-portal`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cpf: creds.cpf, senha: creds.senha }),
        signal: controller.signal,
      });
      clearTimeout(timeout);
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        throw {
          status: res.status,
          indisponivel: isStatusIndisponivel(res.status),
          mensagem: data?.erro ?? 'Não foi possível consultar o portal. Tente novamente.',
        };
      }
      return Array.isArray(data.cartoes) ? data.cartoes : [];
    } catch (err: unknown) {
      clearTimeout(timeout);
      if (err && typeof err === 'object' && 'mensagem' in err) throw err;
      throw {
        indisponivel: isFalhaIndisponibilidade(err),
        mensagem: isFalhaIndisponibilidade(err)
          ? MENSAGEM_SERVIDOR_FORA_DO_AR
          : 'Não foi possível consultar o portal. Tente novamente.',
      };
    }
  }, []);

  /** Conecta a conta do portal (formulário da aba) e já consulta o saldo. */
  const conectar = useCallback(async (cpf: string, senha: string, salvar: boolean): Promise<boolean> => {
    if (SITPASS_EM_MANUTENCAO || conectando) return false;
    const creds: PortalCreds = { cpf: cpf.replace(/\D/g, ''), senha };
    setConectando(true);
    setErroConexao(null);
    try {
      const lista = await consultarPortal(creds);
      if (salvar) {
        const salvou = await savePortalCreds(creds);
        if (salvou) markSitpassSaved(); // contagem anônima pro Admin (sem dado pessoal)
        setConectado(salvou);
        if (!salvou) setErroConexao('Saldo consultado, mas não foi possível salvar a conta neste aparelho.');
      }
      aplicarResultado(creds.cpf, lista);
      return true;
    } catch (err) {
      const e = err as { mensagem?: string };
      setErroConexao(e.mensagem ?? 'Não foi possível consultar o portal. Tente novamente.');
      return false;
    } finally {
      setConectando(false);
    }
  }, [conectando, consultarPortal, aplicarResultado]);

  /** Atualiza o saldo com as credenciais salvas (abertura do app / botão). */
  const atualizarFavorito = useCallback(async () => {
    if (SITPASS_EM_MANUTENCAO || consultandoRef.current) return;
    const creds = await loadPortalCreds();
    if (!creds) { setConectado(false); return; }
    consultandoRef.current = true;
    setFavoritoLoading(true);
    try {
      const lista = await consultarPortal(creds);
      aplicarResultado(creds.cpf, lista);
    } catch (err) {
      const e = err as { status?: number; indisponivel?: boolean; mensagem?: string };
      if (e.status === 401) {
        // A senha salva não confere mais (trocada no portal, por exemplo).
        // Para de tentar sozinho para não travar a conta por excesso de
        // tentativas: apaga as credenciais e volta para o formulário.
        await clearPortalCreds();
        setConectado(false);
        setCartoes([]);
        setFavoritoErro(null);
        setFavoritoServidorForaDoAr(false);
        setErroConexao('A senha salva não confere mais com o portal. Conecte de novo com a senha atual.');
        return;
      }
      // Regra do usuário (10/12): queda do servidor mantém o último saldo
      // na tela junto com o aviso; outro erro mostra a mensagem do portal.
      setFavoritoSaldo(prev => resolverSaldoFavorito(prev, { ok: false, indisponivel: !!e.indisponivel }).saldo);
      setFavoritoServidorForaDoAr(!!e.indisponivel);
      setFavoritoErro(e.indisponivel ? null : (e.mensagem ?? 'Não foi possível atualizar o saldo.'));
    } finally {
      consultandoRef.current = false;
      setFavoritoLoading(false);
    }
  }, [consultarPortal, aplicarResultado]);

  /** Troca o cartão favorito entre os ativos já consultados. */
  const selecionarFavorito = useCallback((crdSnr: string) => {
    const escolhido = cartoesAtivos(cartoes).find(c => c.crdSnr === crdSnr);
    if (!escolhido || !favorito) return;
    const novoFavorito: CartaoFavorito = {
      ...favorito,
      cartaoNumero: escolhido.numero ?? '',
      cartaoDescricao: escolhido.descricao || 'Bilhete Único',
      crdSnr: escolhido.crdSnr ?? undefined,
    };
    try { localStorage.setItem(FAVORITO_KEY, JSON.stringify(novoFavorito)); } catch { /* */ }
    setFavorito(novoFavorito);
    const saldoData = paraSaldoData(favorito.cpf, escolhido);
    if (saldoData) {
      setFavoritoSaldo(saldoData);
      setFavoritoDataSaldo(escolhido.dataSaldo);
      setFavoritoAtualizadoAs(horaAgora());
    }
  }, [cartoes, favorito]);

  /** Desconecta a conta do portal neste aparelho (apaga credenciais e favorito). */
  const desconectar = useCallback(async () => {
    await clearPortalCreds();
    try { localStorage.removeItem(FAVORITO_KEY); } catch { /* */ }
    setConectado(false);
    setCartoes([]);
    setFavorito(null);
    setFavoritoSaldo(null);
    setFavoritoDataSaldo(null);
    setFavoritoErro(null);
    setFavoritoServidorForaDoAr(false);
    setFavoritoAtualizadoAs(null);
    setErroConexao(null);
  }, []);

  // Ao abrir o app com conta conectada, atualiza o saldo sozinho
  useEffect(() => {
    if (conectado) void atualizarFavorito();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // O cofre na nuvem restaurou dados neste aparelho: relê favorito e saldo.
  // Se a restauração trouxe a conexão do portal (login guardado no cofre),
  // já atualiza o saldo sozinho, sem pedir CPF/senha.
  const conectadoRef = useRef(conectado);
  useEffect(() => { conectadoRef.current = conectado; }, [conectado]);
  useEffect(() => {
    const reload = () => {
      try { setSaldoHistorico(JSON.parse(localStorage.getItem(SALDO_KEY) || 'null')); } catch { setSaldoHistorico(null); }
      try { setFavorito(JSON.parse(localStorage.getItem(FAVORITO_KEY) || 'null')); } catch { setFavorito(null); }
      const agoraConectado = hasPortalCreds();
      setConectado(agoraConectado);
      if (agoraConectado && !conectadoRef.current) void atualizarFavorito();
      if (!agoraConectado && conectadoRef.current) {
        // Desconectou em outro aparelho e o cofre propagou a remoção.
        setCartoes([]);
        setFavoritoSaldo(null);
        setFavoritoDataSaldo(null);
        setFavoritoAtualizadoAs(null);
      }
      conectadoRef.current = agoraConectado;
    };
    window.addEventListener(VAULT_RESTORED_EVENT, reload);
    return () => window.removeEventListener(VAULT_RESTORED_EVENT, reload);
  }, [atualizarFavorito]);

  return {
    // conta do portal
    conectado,
    conectando,
    erroConexao,
    conectar,
    desconectar,
    cartoes,
    cartoesAtivos: cartoesAtivos(cartoes),
    selecionarFavorito,
    // favorito / saldo (formato que o resto do app já usa)
    favorito,
    favoritoSaldo,
    favoritoDataSaldo,
    favoritoLoading,
    favoritoErro,
    favoritoServidorForaDoAr,
    favoritoAtualizadoAs,
    atualizarFavorito,
    saldoHistorico,
  };
}
