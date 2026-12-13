import React, { useState, useCallback, useEffect, useRef } from 'react';
import { ThemeTokens } from '../../types';
import { haptic, formatCpf } from '../../utils';
import { ICONS } from '../../utils/icons';
import {
  TARIFA_INTEIRA,
  parseSaldoMonetario,
  SITPASS_EM_MANUTENCAO,
  MENSAGEM_MANUTENCAO_SITPASS,
  MENSAGEM_MANUTENCAO_DADOS_SALVOS,
  URL_PORTAL_BILHETE_UNICO,
  SITPASS_WORKER_URL,
  formatarSaldoPortal,
} from '../../utils/sitpass';
import { VAULT_RESTORED_EVENT } from '../../utils/vault';
import SitpassVaultCard from '../SitpassVaultCard';
import { CloudSync } from '../../hooks/useCloudSync';
import { SitpassVault } from '../../hooks/useSitpassVault';
import { ChatIcon } from '../icons';

const TARIFA_MINIMA = TARIFA_INTEIRA / 2; // meia-passagem

// Re-use the hook's return shape via duck-typing to avoid circular imports
interface SitpassHook {
  cpfSitpass: string;
  cpfError: string | null;
  cartoes: Array<{ index: number; tipoParceria: string; cartaoDescricao: string; cartaoNumero: string }>;
  cartoesLoading: boolean;
  cartoesErro: string | null;
  cartaoUnico: boolean;
  saldoData: {
    cpf: string;
    tipoParceria: string;
    cartaoNumero: string;
    cartaoDescricao: string;
    tipo_saldo: 'monetario' | 'viagens';
    saldo?: string;
    saldo_formatado: string;
    viagens_usadas?: number;
    viagens_total?: number;
    viagens_restantes?: number;
  } | null;
  saldoLoading: boolean;
  saldoErro: string | null;
  consultarSaldo: () => void;
  selecionarCartao: (index: number) => void;
  handleCpfChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  /** Zera o CPF digitado e o resultado da consulta (favorito e cofre intactos). */
  limparConsulta: () => void;
  // favorito (cartão salvo para uso pessoal — sempre atualiza sozinho)
  favorito: {
    cpf: string;
    cartaoIndex: number;
    cartaoNumero: string;
    cartaoDescricao: string;
    tipoParceria: string;
  } | null;
  favoritoSaldo: {
    cpf: string;
    tipoParceria: string;
    cartaoNumero: string;
    cartaoDescricao: string;
    tipo_saldo: 'monetario' | 'viagens';
    saldo?: string;
    saldo_formatado: string;
    viagens_usadas?: number;
    viagens_total?: number;
    viagens_restantes?: number;
  } | null;
  favoritoLoading: boolean;
  favoritoErro: string | null;
  /** true quando a última atualização do favorito falhou por servidor fora do ar */
  favoritoServidorForaDoAr: boolean;
  favoritoAtualizadoAs: string | null;
  salvarComoFavorito: () => void;
  removerFavorito: () => void;
  atualizarFavorito: () => void;
  /** Último saldo consultado (persistente) — exibido na tela de manutenção. */
  saldoHistorico: {
    saldo_formatado: string;
    cartaoDescricao: string;
    data: string;
    hora: string;
  } | null;
}

interface SitPassTabProps {
  sitpass: SitpassHook;
  vault: SitpassVault;
  cloud: CloudSync;
  lightTheme: boolean;
  theme: ThemeTokens;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

const formatarDescricaoCartao = (descricao: string, tipoParceria: string) =>
  tipoParceria === 'ESTUDANTE' ? 'Passe Livre Estudantil' : descricao;

const iconePorTipo = (tipoParceria: string) => {
  if (tipoParceria === 'ESTUDANTE') return ICONS.cartaoEstudante;
  if (tipoParceria === 'PLT')       return ICONS.cartaoTrabalhador;
  return ICONS.sitpass;
};

/** Timestamp legível da última consulta */
const agora = (): string => {
  const d = new Date();
  return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
};

// ── Componente ────────────────────────────────────────────────────────────────

const SitPassTab: React.FC<SitPassTabProps> = ({ sitpass, vault, cloud, lightTheme, theme }) => {
  const [consultadoAs, setConsultadoAs] = useState<string | null>(null);

  // Teste da nova consulta via Portal do Bilhete Único (fase de manutenção):
  // CPF + senha criados pelo usuário no portal. A senha não é salva em
  // lugar nenhum — vai só nesta consulta e é descartada.
  const [cpfPortal, setCpfPortal] = useState('');
  const [senhaPortal, setSenhaPortal] = useState('');
  const [testandoPortal, setTestandoPortal] = useState(false);
  const [erroPortal, setErroPortal] = useState<string | null>(null);
  const [resultadoPortal, setResultadoPortal] = useState<{
    cartoes: Array<{
      descricao: string | null;
      numero: string | number | null;
      saldo: number | null;
      dataSaldo: string | null;
      bruto: unknown;
    }>;
  } | null>(null);

  const testarPortal = useCallback(async () => {
    const cpfLimpo = cpfPortal.replace(/\D/g, '');
    if (cpfLimpo.length !== 11 || !senhaPortal || testandoPortal) return;
    setTestandoPortal(true);
    setErroPortal(null);
    setResultadoPortal(null);
    try {
      const res = await fetch(`${SITPASS_WORKER_URL}/saldo-portal`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cpf: cpfLimpo, senha: senhaPortal }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        setErroPortal(data?.erro ?? 'Não foi possível consultar o portal. Tente novamente.');
      } else {
        setResultadoPortal(data);
        haptic(30);
      }
    } catch {
      setErroPortal('Não foi possível falar com o servidor de consulta. Tente novamente.');
    } finally {
      setTestandoPortal(false);
      setSenhaPortal('');
    }
  }, [cpfPortal, senhaPortal, testandoPortal]);

  // Ao sair da aba o componente desmonta: limpa o CPF digitado e o resultado
  // da consulta (saldo etc.) — ao voltar, a tela está limpa. Favorito, cofre
  // e histórico de CPFs não são tocados (limparConsulta só zera o transitório).
  useEffect(() => () => { sitpass.limparConsulta(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const [cpfsSalvos, setCpfsSalvos] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem('sitpass_cpfs_salvos') || '[]'); } catch { return []; }
  });

  // Cofre na nuvem restaurou os dados neste aparelho: recarrega a lista de CPFs
  useEffect(() => {
    const reload = () => {
      try { setCpfsSalvos(JSON.parse(localStorage.getItem('sitpass_cpfs_salvos') || '[]')); } catch { setCpfsSalvos([]); }
    };
    window.addEventListener(VAULT_RESTORED_EVENT, reload);
    return () => window.removeEventListener(VAULT_RESTORED_EVENT, reload);
  }, []);

  // ── Wrappers com side-effects locais ────────────────────────────────────────

  // Atualiza o timestamp "Consultado às" sempre que um saldo novo chega —
  // cobre tanto o clique manual quanto a busca automática ao completar o CPF.
  useEffect(() => {
    if (sitpass.saldoData) setConsultadoAs(agora());
  }, [sitpass.saldoData]);

  // Salva o CPF no histórico assim que uma consulta é concluída com sucesso
  useEffect(() => {
    if (!sitpass.saldoData) return;
    const cpf = sitpass.cpfSitpass;
    if (!cpf) return;
    setCpfsSalvos(prev => {
      if (prev[0] === cpf) return prev;
      const sem = prev.filter(c => c !== cpf);
      const novo = [cpf, ...sem].slice(0, 3);
      try { localStorage.setItem('sitpass_cpfs_salvos', JSON.stringify(novo)); } catch { /* */ }
      return novo;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sitpass.saldoData]);

  const handleConsultar = useCallback(() => {
    if (sitpass.cpfError || sitpass.cpfSitpass.length < 14) return;
    sitpass.consultarSaldo();
  }, [sitpass]);

  const handleVoltarParaCartoes = useCallback(() => {
    // Reseta apenas saldoData via consultarSaldo sem recarregar cartões —
    // se o hook não expõe reset direto, re-consulta é o caminho mais seguro.
    sitpass.consultarSaldo();
  }, [sitpass]);

  const handleCpfSalvo = useCallback((cpf: string) => {
    // Injeta o CPF salvo no input simulando um evento de change
    const nativeInputValueSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
    const input = document.getElementById('sitpass-cpf-input') as HTMLInputElement | null;
    if (input && nativeInputValueSetter) {
      nativeInputValueSetter.call(input, cpf);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
    haptic(20);
  }, []);

  const removerCpfSalvo = useCallback((cpf: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setCpfsSalvos(prev => {
      const novo = prev.filter(c => c !== cpf);
      try { localStorage.setItem('sitpass_cpfs_salvos', JSON.stringify(novo)); } catch { /* */ }
      return novo;
    });
    haptic(10);
  }, []);

  const isLoading = sitpass.cartoesLoading || sitpass.saldoLoading;

  // ── Manutenção (13/12/2026): site do SitPass mudou, consulta fora do ar ──
  // Nenhuma consulta é feita; favorito, cofre e último saldo ficam intactos.
  if (SITPASS_EM_MANUTENCAO) {
    const ultimoSaldo = sitpass.favoritoSaldo?.saldo_formatado ?? sitpass.saldoHistorico?.saldo_formatado ?? null;
    return (
      <div className="page-enter space-y-5">
        <SitpassVaultCard vault={vault} cloud={cloud} theme={theme} lightTheme={lightTheme} />

        <div className={`${theme.card} border rounded-[2.5rem] p-6 space-y-4`} style={{ animation: 'slideUp 0.3s ease-out' }}>
          <div className="flex flex-col items-center text-center space-y-3 py-2">
            <img src="/alerta.png" alt="" style={{ width: 44, height: 44, objectFit: 'contain' }} />
            <p className={`font-black text-base uppercase tracking-widest ${theme.text}`}>SitPass em manutenção</p>
            <p className={`text-[11px] font-bold leading-relaxed ${theme.subtext}`}>{MENSAGEM_MANUTENCAO_SITPASS}</p>
            <p className={`text-[11px] font-bold leading-relaxed ${theme.subtext}`}>{MENSAGEM_MANUTENCAO_DADOS_SALVOS}</p>
          </div>

          {ultimoSaldo && (
            <div className={`border ${lightTheme ? 'border-gray-200 bg-gray-50' : 'border-white/10 bg-white/5'} rounded-2xl p-4 flex items-center justify-between gap-3`}>
              <div className="min-w-0">
                <p className={`text-[9px] font-black uppercase tracking-widest ${theme.subtext} opacity-60`}>Último saldo consultado</p>
                {sitpass.saldoHistorico && (
                  <p className={`text-[9px] font-bold ${theme.subtext} opacity-60`}>
                    {sitpass.saldoHistorico.cartaoDescricao} · {sitpass.saldoHistorico.data} às {sitpass.saldoHistorico.hora}
                  </p>
                )}
              </div>
              <span className="text-2xl font-black text-yellow-400 shrink-0">{ultimoSaldo}</span>
            </div>
          )}

          <p className={`text-[10px] font-bold leading-relaxed ${theme.subtext} text-center`}>
            Enquanto isso, o saldo aparece no validador do ônibus, nos pontos de recarga e no Portal do Bilhete Único.
          </p>
          <a
            href={URL_PORTAL_BILHETE_UNICO}
            target="_blank"
            rel="noopener noreferrer"
            className="block w-full text-center bg-yellow-400 text-black py-4 rounded-2xl font-black btn-active uppercase text-xs tracking-[0.2em] shadow-[0_10px_30px_rgba(251,191,36,0.3)] transition-all"
          >
            Abrir Portal do Bilhete Único
          </a>

          {/* Teste da nova consulta: CPF + senha do portal, sem salvar nada */}
          <div className={`border-t ${lightTheme ? 'border-gray-200' : 'border-white/10'} pt-4 space-y-3`}>
            <p className={`font-black text-[10px] uppercase tracking-widest ${theme.text}`}>Testar a nova consulta</p>
            <p className={`text-[10px] font-bold leading-relaxed ${theme.subtext}`}>
              Já criou sua conta no Portal do Bilhete Único? Digite o CPF e a senha do portal para testar.
              A senha não é salva — ela é usada só nesta consulta e descartada.
            </p>
            <input
              type="text"
              inputMode="numeric"
              placeholder="CPF 000.000.000-00"
              value={cpfPortal}
              onChange={e => setCpfPortal(formatCpf(e.target.value))}
              maxLength={14}
              autoComplete="off"
              className={`w-full ${theme.input} border rounded-2xl px-4 py-3 font-black outline-none transition-all placeholder:text-slate-700 focus:border-yellow-400`}
            />
            <input
              type="password"
              placeholder="Senha do portal"
              value={senhaPortal}
              onChange={e => setSenhaPortal(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && testarPortal()}
              autoComplete="off"
              className={`w-full ${theme.input} border rounded-2xl px-4 py-3 font-black outline-none transition-all placeholder:text-slate-700 focus:border-yellow-400`}
            />
            <button
              onClick={testarPortal}
              disabled={testandoPortal || cpfPortal.replace(/\D/g, '').length !== 11 || !senhaPortal}
              className="w-full bg-yellow-400 text-black py-4 rounded-2xl font-black btn-active uppercase text-xs tracking-[0.2em] shadow-[0_10px_30px_rgba(251,191,36,0.3)] disabled:opacity-50 transition-all"
            >
              {testandoPortal ? 'Consultando...' : 'Consultar saldo'}
            </button>

            {erroPortal && (
              <div className="border border-red-500/30 bg-red-500/10 text-red-400 p-4 rounded-2xl flex items-start gap-3">
                <img src="/alerta.png" alt="" style={{ width: 20, height: 20, objectFit: 'contain', flexShrink: 0 }} />
                <p className="text-[10px] font-bold opacity-80">{erroPortal}</p>
              </div>
            )}

            {resultadoPortal && (
              <div className="space-y-2">
                {resultadoPortal.cartoes.length === 0 && (
                  <p className={`text-[10px] font-bold ${theme.subtext}`}>Login funcionou, mas nenhum cartão foi encontrado nesta conta.</p>
                )}
                {resultadoPortal.cartoes.map((c, i) => (
                  <div key={i} className={`border ${lightTheme ? 'border-gray-200 bg-gray-50' : 'border-white/10 bg-white/5'} rounded-2xl p-4 flex items-center justify-between gap-3`}>
                    <div className="min-w-0">
                      <p className={`font-black text-sm uppercase ${theme.saldoText} truncate`}>{c.descricao ?? 'Bilhete Único'}</p>
                      <p className={`text-[9px] font-bold ${theme.subtext}`}>
                        {c.numero != null ? `Nº ${c.numero}` : ''}
                        {c.dataSaldo ? ` · saldo de ${new Date(c.dataSaldo).toLocaleDateString('pt-BR')}` : ''}
                      </p>
                    </div>
                    <span className="text-2xl font-black text-yellow-400 shrink-0">
                      {formatarSaldoPortal(c.saldo) ?? '—'}
                    </span>
                  </div>
                ))}
                <details>
                  <summary className={`text-[9px] font-black uppercase tracking-widest ${theme.subtext} opacity-60 cursor-pointer`}>
                    Detalhes técnicos do teste
                  </summary>
                  <pre className={`text-[9px] ${theme.subtext} whitespace-pre-wrap break-all mt-2`}>
                    {JSON.stringify(resultadoPortal, null, 2)}
                  </pre>
                </details>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ── Render ───────────────────────────────────────────────────────────────────
  return (
    <div className="page-enter space-y-5">

      <SitpassVaultCard vault={vault} cloud={cloud} theme={theme} lightTheme={lightTheme} />

      {/* ── Cartão favorito (uso pessoal) — sempre atualiza sozinho ao abrir ── */}
      {sitpass.favorito ? (
        <div className={`${theme.card} border rounded-[2.5rem] p-6 space-y-4`} style={{ animation: 'slideUp 0.3s ease-out' }}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <img src={ICONS.favorito} alt="" style={{ width: 14, height: 14, objectFit: 'contain', flexShrink: 0 }} />
              <p className={`text-[9px] font-black uppercase tracking-widest ${theme.subtext} opacity-60 truncate`}>Seu cartão</p>
            </div>
            <div className="flex items-center gap-4 shrink-0">
              <button
                onClick={() => sitpass.atualizarFavorito()}
                disabled={sitpass.favoritoLoading}
                className={`text-[9px] font-black uppercase tracking-widest ${theme.subtext} opacity-60 active:opacity-100 disabled:opacity-30 transition-opacity`}
              >
                {sitpass.favoritoLoading ? 'Atualizando...' : '↻ Atualizar'}
              </button>
              <button
                onClick={() => { haptic(20); sitpass.removerFavorito(); }}
                className="text-[9px] font-black uppercase tracking-widest text-red-400/70 active:text-red-400 transition-colors"
              >
                Remover
              </button>
            </div>
          </div>

          {sitpass.favoritoLoading && !sitpass.favoritoSaldo && (
            <div className="flex items-center justify-center gap-3 py-6">
              <div className="w-5 h-5 border-2 border-yellow-400 border-t-transparent rounded-full animate-spin" />
              <p className={`text-[10px] font-black uppercase tracking-widest ${theme.subtext}`}>Atualizando...</p>
            </div>
          )}

          {sitpass.favoritoServidorForaDoAr && !sitpass.favoritoSaldo && (
            <div className="border border-yellow-500/30 bg-yellow-500/10 text-yellow-400 p-4 rounded-2xl flex items-start gap-3">
              <img src="/alerta.png" alt="" style={{ width: 20, height: 20, objectFit: 'contain', flexShrink: 0 }} />
              <p className="text-[9px] font-bold opacity-80">O servidor do SitPass está fora do ar. Tente novamente mais tarde.</p>
            </div>
          )}

          {sitpass.favoritoErro && !sitpass.favoritoSaldo && (
            <div className="border border-red-500/30 bg-red-500/10 text-red-400 p-4 rounded-2xl flex items-start gap-3">
              <img src="/alerta.png" alt="" style={{ width: 20, height: 20, objectFit: 'contain', flexShrink: 0 }} />
              <p className="text-[9px] font-bold opacity-80">{sitpass.favoritoErro}</p>
            </div>
          )}

          {sitpass.favoritoSaldo && (
            <>
              <div className="flex items-center gap-3">
                <img src={iconePorTipo(sitpass.favoritoSaldo.tipoParceria)} alt="" style={{ width: 44, height: 44, objectFit: 'contain', borderRadius: 8, flexShrink: 0 }} />
                <div className="flex-1 min-w-0">
                  <p className={`font-black text-sm uppercase ${theme.saldoText} truncate`}>
                    {formatarDescricaoCartao(sitpass.favoritoSaldo.cartaoDescricao, sitpass.favoritoSaldo.tipoParceria)}
                  </p>
                  <p className={`text-[9px] font-bold ${theme.subtext}`}>Nº {sitpass.favoritoSaldo.cartaoNumero}</p>
                </div>
                {sitpass.favoritoSaldo.tipo_saldo === 'viagens' ? (
                  <span className="text-2xl font-black text-yellow-400 shrink-0 text-right">
                    {sitpass.favoritoSaldo.viagens_restantes}
                    <span className={`text-xs font-black ${theme.subtext} opacity-50`}>/{sitpass.favoritoSaldo.viagens_total}</span>
                  </span>
                ) : (
                  <span className="text-2xl font-black text-yellow-400 shrink-0">{sitpass.favoritoSaldo.saldo_formatado}</span>
                )}
              </div>
              {sitpass.favoritoAtualizadoAs && (
                <p className={`text-[8px] font-black uppercase tracking-widest ${theme.subtext} opacity-40`}>
                  Atualizado às {sitpass.favoritoAtualizadoAs}
                </p>
              )}
              {sitpass.favoritoServidorForaDoAr && (
                <div className="border border-yellow-500/30 bg-yellow-500/10 text-yellow-400 p-4 rounded-2xl flex items-start gap-3">
                  <img src="/alerta.png" alt="" style={{ width: 20, height: 20, objectFit: 'contain', flexShrink: 0 }} />
                  <p className="text-[9px] font-bold opacity-80">O servidor do SitPass está fora do ar. O valor acima é o último saldo consultado.</p>
                </div>
              )}
            </>
          )}
        </div>
      ) : (
        <div className={`border border-dashed ${lightTheme ? 'border-gray-300 bg-gray-50' : 'border-white/15 bg-white/5'} rounded-[2rem] p-5 flex items-start gap-3`}>
          <img src={ICONS.favorito} alt="" style={{ width: 22, height: 22, objectFit: 'contain', flexShrink: 0, opacity: 0.6, marginTop: 2 }} />
          <div>
            <p className={`font-black text-[10px] uppercase tracking-widest ${theme.text}`}>Cadastre seu cartão</p>
            <p className={`text-[9px] font-bold leading-relaxed ${theme.subtext} mt-1`}>
              Digite seu CPF abaixo e, depois de ver o saldo, toque em "Definir como favorito". Assim ele atualiza sozinho toda vez que você abrir o app.
            </p>
          </div>
        </div>
      )}

      {/* ── CPF input ──────────────────────────────────────────────────────── */}
      <div className={`${theme.inputWrap} border p-5 rounded-[2.5rem] shadow-2xl space-y-4`}>
        <div className="relative">
          <span className={`absolute left-4 top-2 text-[8px] font-black ${theme.subtext} uppercase pointer-events-none`}>CPF</span>
          <input
            id="sitpass-cpf-input"
            type="text"
            inputMode="numeric"
            placeholder="000.000.000-00"
            value={sitpass.cpfSitpass}
            onChange={sitpass.handleCpfChange}
            onKeyDown={e => e.key === 'Enter' && handleConsultar()}
            maxLength={14}
            className={`w-full ${theme.input} border rounded-2xl px-4 pt-6 pb-3 font-black outline-none transition-all placeholder:text-slate-700 text-xl ${sitpass.cpfError ? 'border-red-500' : 'focus:border-yellow-400'}`}
          />
          {sitpass.cpfError && (
            <p className="text-[9px] font-black text-red-400 uppercase tracking-widest mt-2 px-1">{sitpass.cpfError}</p>
          )}
        </div>

        {/* Histórico de CPFs */}
        {cpfsSalvos.length > 0 && !sitpass.cpfSitpass && (
          <div className="space-y-1">
            <p className={`text-[8px] font-black uppercase tracking-widest ${theme.subtext} opacity-50 px-1`}>Consultados recentemente</p>
            {cpfsSalvos.map(cpf => (
              <div
                key={cpf}
                onClick={() => handleCpfSalvo(cpf)}
                className={`flex items-center justify-between w-full px-4 py-2.5 rounded-xl border ${lightTheme ? 'border-gray-200 bg-gray-50 active:bg-gray-100' : 'border-white/10 bg-white/5 active:bg-white/10'} cursor-pointer transition-all`}
              >
                <span className={`font-black text-sm tracking-wider ${theme.text}`}>{cpf}</span>
                <button
                  onClick={e => removerCpfSalvo(cpf, e)}
                  className={`text-[10px] font-black ${theme.subtext} opacity-40 hover:opacity-80 transition-opacity px-1`}
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
        )}

        <button
          onClick={handleConsultar}
          disabled={isLoading || !!sitpass.cpfError || sitpass.cpfSitpass.length < 14}
          className="w-full bg-yellow-400 text-black py-5 rounded-2xl font-black btn-active uppercase text-sm tracking-[0.2em] shadow-[0_10px_30px_rgba(251,191,36,0.3)] disabled:opacity-50 transition-all"
        >
          {sitpass.cartoesLoading ? 'Buscando cartões...' : sitpass.saldoLoading ? 'Consultando...' : 'Consultar Saldo'}
        </button>
      </div>

      {/* ── Erro cartões ───────────────────────────────────────────────────── */}
      {sitpass.cartoesErro && (
        <div className="border border-red-500/30 bg-red-500/10 text-red-400 p-4 rounded-2xl flex items-start gap-3">
          <img src="/alerta.png" alt="" style={{ width: 24, height: 24, objectFit: 'contain', flexShrink: 0 }} />
          <div className="flex-1 min-w-0">
            <p className="font-black text-[11px] uppercase tracking-widest">Erro</p>
            <p className="text-[9px] font-bold mt-1 opacity-80">{sitpass.cartoesErro}</p>
          </div>
        </div>
      )}

      {/* ── Lista de cartões ───────────────────────────────────────────────── */}
      {sitpass.cartoes.length > 1 && (
        <div className="space-y-3" style={{ animation: 'slideUp 0.3s ease-out' }}>
          <p className={`text-[10px] font-black uppercase tracking-widest ${theme.subtext} px-1`}>Selecione o cartão</p>
          {sitpass.cartoes.map(cartao => (
            <button
              key={cartao.index}
              onClick={() => sitpass.selecionarCartao(cartao.index)}
              disabled={sitpass.saldoLoading}
              className={`w-full ${theme.card} border rounded-[2rem] p-5 flex items-center gap-4 active:scale-95 transition-all hover:border-yellow-400/50 disabled:opacity-50`}
            >
              <img src={iconePorTipo(cartao.tipoParceria)} alt="" style={{ width: 40, height: 40, objectFit: 'contain', borderRadius: 8, flexShrink: 0 }} />
              <div className="flex-1 text-left min-w-0">
                <p className="font-black text-sm uppercase text-yellow-400 truncate">
                  {formatarDescricaoCartao(cartao.cartaoDescricao, cartao.tipoParceria)}
                </p>
                <p className={`text-[9px] font-bold ${theme.subtext} mt-0.5`}>Nº {cartao.cartaoNumero}</p>
                <p className={`text-[8px] font-black uppercase tracking-widest ${theme.subtext} opacity-50 mt-0.5`}>{cartao.tipoParceria}</p>
              </div>
              <span className="text-yellow-400 font-black text-lg shrink-0">›</span>
            </button>
          ))}
        </div>
      )}

      {/* ── Loading saldo ──────────────────────────────────────────────────── */}
      {sitpass.saldoLoading && (
        <div className="flex items-center justify-center gap-3 py-8">
          <div className="w-6 h-6 border-2 border-yellow-400 border-t-transparent rounded-full animate-spin" />
          <p className={`text-[10px] font-black uppercase tracking-widest ${theme.subtext}`}>Consultando saldo...</p>
        </div>
      )}

      {/* ── Erro saldo ─────────────────────────────────────────────────────── */}
      {sitpass.saldoErro && (
        <div className="border border-red-500/30 bg-red-500/10 text-red-400 p-4 rounded-2xl flex items-start gap-3">
          <img src="/alerta.png" alt="" style={{ width: 24, height: 24, objectFit: 'contain', flexShrink: 0 }} />
          <div>
            <p className="font-black text-[11px] uppercase tracking-widest">Erro</p>
            <p className="text-[9px] font-bold mt-1 opacity-80">{sitpass.saldoErro}</p>
          </div>
        </div>
      )}

      {/* ── Resultado saldo ────────────────────────────────────────────────── */}
      {sitpass.saldoData && !sitpass.saldoLoading && (
        <div className="border border-yellow-400/20 bg-yellow-400/5 rounded-[2.5rem] p-6 space-y-4" style={{ animation: 'slideUp 0.3s ease-out' }}>

          {/* Cabeçalho do cartão */}
          <div className="flex items-center gap-3">
            <img src={iconePorTipo(sitpass.saldoData.tipoParceria)} alt="" style={{ width: 48, height: 48, objectFit: 'contain', borderRadius: 8 }} />
            <div className="flex-1 min-w-0">
              <p className={`text-[8px] font-black uppercase tracking-widest ${theme.subtext}`}>{sitpass.saldoData.tipoParceria}</p>
              <p className={`font-black text-sm uppercase ${theme.saldoText} truncate`}>
                {formatarDescricaoCartao(sitpass.saldoData.cartaoDescricao, sitpass.saldoData.tipoParceria)}
              </p>
              <p className={`text-[9px] font-bold ${theme.subtext}`}>Nº {sitpass.saldoData.cartaoNumero}</p>
            </div>
          </div>

          <div className={`${theme.divider} h-px w-full`} />

          {/* Saldo por viagens */}
          {sitpass.saldoData.tipo_saldo === 'viagens' ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className={`text-[10px] font-black uppercase tracking-widest ${theme.subtext}`}>Viagens restantes</span>
                <span className="text-4xl font-black text-yellow-400">
                  {sitpass.saldoData.viagens_restantes}
                  <span className={`text-lg font-black ${theme.subtext} opacity-50`}>/{sitpass.saldoData.viagens_total}</span>
                </span>
              </div>
              <div className={`w-full h-2 rounded-full ${lightTheme ? 'bg-gray-200' : 'bg-white/10'}`}>
                <div
                  className="h-2 rounded-full bg-yellow-400 transition-all duration-500"
                  style={{ width: `${((sitpass.saldoData.viagens_restantes ?? 0) / (sitpass.saldoData.viagens_total ?? 1)) * 100}%` }}
                />
              </div>
              {(sitpass.saldoData.viagens_restantes ?? 0) <= 5 && (
                <div className="border border-red-500/30 bg-red-500/10 rounded-2xl px-4 py-3 flex items-start gap-2">
                  <img src="/alerta.png" alt="" style={{ width: 20, height: 20, objectFit: 'contain', flexShrink: 0, marginTop: 2 }} />
                  <p className="text-[9px] font-bold leading-relaxed text-red-400">Poucas viagens restantes. Recarregue seu cartão.</p>
                </div>
              )}
            </div>
          ) : (
            /* Saldo monetário */
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className={`text-[10px] font-black uppercase tracking-widest ${theme.subtext}`}>Saldo disponível</span>
                <span className="text-4xl font-black text-yellow-400">{sitpass.saldoData.saldo_formatado}</span>
              </div>
              {(() => {
                const n = parseSaldoMonetario(sitpass.saldoData.saldo);
                if (n < TARIFA_MINIMA) return (
                  <div className="border border-red-500/30 bg-red-500/10 rounded-2xl px-4 py-3 flex items-start gap-2">
                    <img src="/alerta.png" alt="" style={{ width: 20, height: 20, objectFit: 'contain', flexShrink: 0, marginTop: 2 }} />
                    <p className="text-[9px] font-bold leading-relaxed text-red-400">
                      Saldo insuficiente para qualquer passagem. Recarregue antes de embarcar.
                    </p>
                  </div>
                );
                if (n < TARIFA_INTEIRA) return (
                  <div className="border border-yellow-500/30 bg-yellow-500/10 rounded-2xl px-4 py-3 flex items-start gap-2">
                    <img src="/alerta.png" alt="" style={{ width: 20, height: 20, objectFit: 'contain', flexShrink: 0, marginTop: 2 }} />
                    <p className="text-[9px] font-bold leading-relaxed text-yellow-400">
                      Saldo insuficiente para a tarifa inteira (R$ {TARIFA_INTEIRA.toFixed(2).replace('.', ',')}). Recarregue antes de embarcar.
                    </p>
                  </div>
                );
                return null;
              })()}
            </div>
          )}

          {/* Nota de não-tempo-real + timestamp */}
          <div className={`border ${lightTheme ? 'border-gray-200 bg-gray-50' : 'border-white/5 bg-black/20'} rounded-2xl px-4 py-3 flex items-start gap-2`}>
            <img src="/informacao.png" alt="" style={{ width: 20, height: 20, objectFit: 'contain', flexShrink: 0, marginTop: 2 }} />
            <div className="space-y-0.5">
              <p className={`text-[9px] font-bold leading-relaxed ${theme.subtext}`}>
                O saldo não é em tempo real — é o último valor registrado no sistema do SitPass.
              </p>
              {consultadoAs && (
                <p className={`text-[8px] font-black uppercase tracking-widest ${theme.subtext} opacity-40`}>
                  Consultado às {consultadoAs}
                </p>
              )}
            </div>
          </div>

          {/* ── Favoritar este cartão (uso pessoal) ────────────────────────── */}
          {(() => {
            const cpfLimpo = sitpass.cpfSitpass.replace(/\D/g, '');
            const jaEhFavorito = !!sitpass.favorito
              && sitpass.favorito.cpf === cpfLimpo
              && sitpass.favorito.cartaoNumero === sitpass.saldoData!.cartaoNumero;

            if (jaEhFavorito) {
              return (
                <div className="flex items-center justify-center gap-2 py-1">
                  <img src={ICONS.favorito} alt="" style={{ width: 13, height: 13, objectFit: 'contain' }} />
                  <p className={`text-[9px] font-black uppercase tracking-widest ${theme.subtext} opacity-50`}>Este é o seu cartão favorito</p>
                </div>
              );
            }
            return (
              <button
                onClick={() => { haptic(30); sitpass.salvarComoFavorito(); }}
                className="w-full py-3 rounded-2xl font-black text-[10px] uppercase tracking-widest border border-yellow-400/40 text-yellow-400 active:scale-95 transition-all flex items-center justify-center gap-2"
              >
                <img src={ICONS.noFavorito} alt="" style={{ width: 13, height: 13, objectFit: 'contain' }} />
                Definir como cartão favorito
              </button>
            );
          })()}

          {/* Botão voltar — só faz sentido quando o CPF tem mais de 1 cartão.
              Se só existe 1, recarregaria a mesma consulta à toa, então não exibe. */}
          {!sitpass.cartaoUnico && (
            <button
              onClick={handleVoltarParaCartoes}
              disabled={isLoading}
              className={`w-full py-3 rounded-2xl font-black text-[10px] uppercase tracking-widest border ${lightTheme ? 'border-gray-300 text-gray-500' : 'border-white/10 text-slate-500'} active:scale-95 transition-all disabled:opacity-50`}
            >
              ← Escolher outro cartão
            </button>
          )}
        </div>
      )}

      {/* ── Empty state ────────────────────────────────────────────────────── */}
      {!sitpass.saldoData && !sitpass.saldoErro && !sitpass.cartoesLoading && !sitpass.saldoLoading && sitpass.cartoes.length === 0 && !sitpass.cartoesErro && (
        <div className="py-16 text-center flex flex-col items-center">
          <img src="/sitpass.png" alt="" className="mb-6" style={{ width: 100, height: 100, objectFit: 'contain', opacity: 0.2, borderRadius: 12 }} />
          <p className={`font-black text-[12px] uppercase tracking-[0.5em] px-10 leading-relaxed ${theme.subtext} opacity-20`}>
            Digite seu CPF para consultar o saldo
          </p>
        </div>
      )}

      {/* ── Feedback link ──────────────────────────────────────────────────── */}
      <a
        href="https://forms.gle/JwtHNRw7pjaZtfV19"
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => haptic(30)}
        className={`flex items-center justify-center gap-2 w-full py-4 rounded-2xl border ${lightTheme ? 'border-gray-200 text-gray-400' : 'border-white/5 text-slate-600'} transition-all font-black text-[10px] uppercase tracking-widest`}
      >
        <ChatIcon size={14} /> Algo errado? Me avisa
      </a>
    </div>
  );
};

export default SitPassTab;
