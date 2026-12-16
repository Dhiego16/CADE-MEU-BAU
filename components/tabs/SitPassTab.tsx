import React, { useState, useCallback, useEffect } from 'react';
import { ThemeTokens } from '../../types';
import { haptic, formatCpf } from '../../utils';
import {
  TARIFA_INTEIRA,
  parseSaldoMonetario,
  SITPASS_EM_MANUTENCAO,
  MENSAGEM_MANUTENCAO_SITPASS,
  MENSAGEM_MANUTENCAO_DADOS_SALVOS,
  MENSAGEM_SERVIDOR_FORA_DO_AR,
  URL_PORTAL_BILHETE_UNICO,
  formatarSaldoPortal,
  CartaoPortal,
} from '../../utils/sitpass';
import TermoPrivacidade from '../TermoPrivacidade';
import { termoJaAceito, registrarAceite } from '../../utils/termos';
import { avisar } from '../../utils/popup';
import {
  deveAvisarSaldoBaixo,
  marcarAvisoSaldoBaixo,
  mensagemSaldoBaixo,
} from '../../utils/saldoBaixo';

// Re-use the hook's return shape via duck-typing to avoid circular imports
interface SitpassHook {
  conectado: boolean;
  conectando: boolean;
  erroConexao: string | null;
  conectar: (cpf: string, senha: string, salvar: boolean) => Promise<boolean>;
  desconectar: () => Promise<void>;
  cartoes: CartaoPortal[];
  cartoesAtivos: CartaoPortal[];
  selecionarFavorito: (crdSnr: string) => void;
  favorito: {
    cpf: string;
    cartaoNumero: string;
    cartaoDescricao: string;
    crdSnr?: string;
  } | null;
  favoritoSaldo: {
    cartaoNumero: string;
    cartaoDescricao: string;
    saldo?: string;
    saldo_formatado: string;
  } | null;
  favoritoDataSaldo: string | null;
  favoritoLoading: boolean;
  favoritoErro: string | null;
  favoritoServidorForaDoAr: boolean;
  favoritoAtualizadoAs: string | null;
  atualizarFavorito: () => Promise<void>;
  saldoHistorico: {
    saldo_formatado: string;
    cartaoDescricao: string;
    data: string;
    hora: string;
  } | null;
}

interface SitPassTabProps {
  sitpass: SitpassHook;
  lightTheme: boolean;
  theme: ThemeTokens;
}

const dataLegivel = (iso: string | null): string | null => {
  if (!iso) return null;
  const d = new Date(iso.replace(' ', 'T'));
  return Number.isNaN(d.getTime()) ? null : d.toLocaleDateString('pt-BR');
};

// Aviso da mudança de consulta (dez/2026), dispensável.
const AVISO_MUDANCA_KEY = 'cade_sitpass_aviso_mudanca_v1';

const SitPassTab: React.FC<SitPassTabProps> = ({ sitpass, lightTheme, theme }) => {
  const [cpf, setCpf] = useState('');
  const [senha, setSenha] = useState('');
  const [salvarConta, setSalvarConta] = useState(true);
  const [confirmandoDesconexao, setConfirmandoDesconexao] = useState(false);
  const [avisoVisivel, setAvisoVisivel] = useState<boolean>(() => {
    try { return !localStorage.getItem(AVISO_MUDANCA_KEY); } catch { return true; }
  });
  const [termoAceito, setTermoAceito] = useState<boolean>(() => termoJaAceito('sitpass'));

  const fecharAviso = useCallback(() => {
    try { localStorage.setItem(AVISO_MUDANCA_KEY, '1'); } catch { /* */ }
    setAvisoVisivel(false);
    haptic(10);
  }, []);

  // Aviso de saldo insuficiente: modal próprio do app quando o saldo do
  // cartão ativo não cobre uma passagem, uma vez por sessão para cada
  // valor de saldo (utils/saldoBaixo.ts). Com o portal fora do ar, o
  // texto deixa claro que é o último saldo conhecido.
  const saldoAtual = sitpass.favoritoSaldo?.saldo;
  const saldoAtualFormatado = sitpass.favoritoSaldo?.saldo_formatado;
  const servidorForaDoAr = sitpass.favoritoServidorForaDoAr;
  useEffect(() => {
    if (!saldoAtual || !saldoAtualFormatado) return;
    const valor = parseSaldoMonetario(saldoAtual);
    if (!deveAvisarSaldoBaixo(valor)) return;
    marcarAvisoSaldoBaixo(valor);
    void avisar(mensagemSaldoBaixo(saldoAtualFormatado, servidorForaDoAr), 'Saldo insuficiente');
  }, [saldoAtual, saldoAtualFormatado, servidorForaDoAr]);

  const conectar = useCallback(async () => {
    if (cpf.replace(/\D/g, '').length !== 11 || !senha || !termoAceito || sitpass.conectando) return;
    registrarAceite('sitpass');
    const ok = await sitpass.conectar(cpf, senha, salvarConta);
    setSenha('');
    if (ok) haptic(30);
  }, [cpf, senha, salvarConta, termoAceito, sitpass]);

  const bordaSuave = lightTheme ? 'border-gray-200 bg-gray-50' : 'border-white/10 bg-white/5';

  // ── Manutenção (chave de emergência): nenhuma consulta é feita ──────────
  if (SITPASS_EM_MANUTENCAO) {
    const ultimoSaldo = sitpass.favoritoSaldo?.saldo_formatado ?? sitpass.saldoHistorico?.saldo_formatado ?? null;
    return (
      <div className="page-enter space-y-5">
        <div className={`${theme.card} border rounded-[2.5rem] p-6 space-y-4`} style={{ animation: 'slideUp 0.3s ease-out' }}>
          <div className="flex flex-col items-center text-center space-y-3 py-2">
            <img src="/alerta.png" alt="" style={{ width: 44, height: 44, objectFit: 'contain' }} />
            <p className={`font-black text-base uppercase tracking-widest ${theme.text}`}>SitPass em manutenção</p>
            <p className={`text-[11px] font-bold leading-relaxed ${theme.subtext}`}>{MENSAGEM_MANUTENCAO_SITPASS}</p>
            <p className={`text-[11px] font-bold leading-relaxed ${theme.subtext}`}>{MENSAGEM_MANUTENCAO_DADOS_SALVOS}</p>
          </div>
          {ultimoSaldo && (
            <div className={`border ${bordaSuave} rounded-2xl p-4 flex items-center justify-between gap-3`}>
              <p className={`text-[9px] font-black uppercase tracking-widest ${theme.subtext} opacity-60`}>Último saldo consultado</p>
              <span className="text-2xl font-black text-yellow-400 shrink-0">{ultimoSaldo}</span>
            </div>
          )}
          <a
            href={URL_PORTAL_BILHETE_UNICO}
            target="_blank"
            rel="noopener noreferrer"
            className="block w-full text-center bg-yellow-400 text-black py-4 rounded-2xl font-black btn-active uppercase text-xs tracking-[0.2em] shadow-[0_10px_30px_rgba(251,191,36,0.3)] transition-all"
          >
            Abrir Portal do Bilhete Único
          </a>
        </div>
      </div>
    );
  }

  const saldoValor = sitpass.favoritoSaldo?.saldo ? parseSaldoMonetario(sitpass.favoritoSaldo.saldo) : null;
  const saldoBaixo = saldoValor != null && saldoValor < TARIFA_INTEIRA;
  const outrosAtivos = sitpass.cartoesAtivos.filter(c => c.crdSnr !== sitpass.favorito?.crdSnr);
  const bloqueados = sitpass.cartoes.length - sitpass.cartoesAtivos.length;
  const dataSaldo = dataLegivel(sitpass.favoritoDataSaldo);
  const mostrandoConsulta = sitpass.conectado || sitpass.cartoes.length > 0;

  return (
    <div className="page-enter space-y-5">
      {avisoVisivel && (
        <div className="border border-yellow-500/40 bg-yellow-500/10 rounded-[2rem] p-5 space-y-2" style={{ animation: 'slideUp 0.3s ease-out' }}>
          <p className="font-black text-[11px] uppercase tracking-widest text-yellow-400">A consulta de saldo mudou</p>
          <p className={`text-[11px] font-bold leading-relaxed ${theme.subtext}`}>
            O site do SitPass foi refeito e a consulta antiga saiu do ar. Agora o saldo vem da sua
            conta no Portal do Bilhete Único (site oficial do SitPass): conecte com seu CPF e a
            senha do portal e o saldo volta a atualizar sozinho.
          </p>
          <button
            onClick={fecharAviso}
            className="text-[10px] font-black uppercase tracking-widest text-yellow-400 underline underline-offset-2"
          >
            Entendi
          </button>
        </div>
      )}

      <div className={`${theme.card} border rounded-[2.5rem] p-6 space-y-4`} style={{ animation: 'slideUp 0.3s ease-out' }}>
        {mostrandoConsulta ? (
          <>
            {/* ── Conta conectada: saldo do cartão favorito ── */}
            <div className="flex items-center gap-3">
              <img src="/sitpass.png" alt="" style={{ width: 40, height: 40, objectFit: 'contain' }} />
              <div className="min-w-0">
                <p className={`font-black text-sm uppercase tracking-widest ${theme.text} truncate`}>
                  {sitpass.favorito?.cartaoDescricao || 'Bilhete Único'}
                </p>
                <p className={`text-[10px] font-bold ${theme.subtext}`}>
                  {sitpass.favorito?.cartaoNumero ? `Nº ${sitpass.favorito.cartaoNumero}` : ''}
                  {sitpass.favoritoAtualizadoAs ? ` · atualizado às ${sitpass.favoritoAtualizadoAs}` : ''}
                </p>
              </div>
            </div>

            <div className={`border ${bordaSuave} rounded-2xl p-5 text-center space-y-1`}>
              <p className={`text-[9px] font-black uppercase tracking-widest ${theme.subtext} opacity-60`}>Saldo</p>
              {sitpass.favoritoSaldo ? (
                <p className={`text-4xl font-black ${saldoBaixo ? 'text-red-400' : 'text-yellow-400'}`}>
                  {sitpass.favoritoSaldo.saldo_formatado}
                </p>
              ) : (
                <p className={`text-2xl font-black ${theme.subtext}`}>
                  {sitpass.favoritoLoading ? 'Consultando...' : (sitpass.saldoHistorico?.saldo_formatado ?? '—')}
                </p>
              )}
              {dataSaldo && (
                <p className={`text-[10px] font-bold ${theme.subtext}`}>
                  Último saldo registrado no sistema em {dataSaldo}
                </p>
              )}
              {saldoBaixo && (
                <p className="text-[10px] font-bold text-red-400">
                  Abaixo da tarifa inteira. Recarregue antes de embarcar.
                </p>
              )}
            </div>

            {sitpass.favoritoServidorForaDoAr && (
              <div className="border border-yellow-500/30 bg-yellow-500/10 text-yellow-400 p-4 rounded-2xl flex items-start gap-3">
                <img src="/alerta.png" alt="" style={{ width: 20, height: 20, objectFit: 'contain', flexShrink: 0 }} />
                <p className="text-[10px] font-bold opacity-80">{MENSAGEM_SERVIDOR_FORA_DO_AR}</p>
              </div>
            )}
            {sitpass.favoritoErro && (
              <div className="border border-red-500/30 bg-red-500/10 text-red-400 p-4 rounded-2xl flex items-start gap-3">
                <img src="/alerta.png" alt="" style={{ width: 20, height: 20, objectFit: 'contain', flexShrink: 0 }} />
                <p className="text-[10px] font-bold opacity-80">{sitpass.favoritoErro}</p>
              </div>
            )}

            {outrosAtivos.length > 0 && (
              <div className="space-y-2">
                <p className={`text-[9px] font-black uppercase tracking-widest ${theme.subtext} opacity-60`}>Outros cartões ativos</p>
                {outrosAtivos.map(c => (
                  <div key={c.crdSnr ?? c.numero} className={`border ${bordaSuave} rounded-2xl p-4 flex items-center justify-between gap-3`}>
                    <div className="min-w-0">
                      <p className={`font-black text-sm uppercase ${theme.saldoText} truncate`}>{c.descricao}</p>
                      <p className={`text-[9px] font-bold ${theme.subtext}`}>
                        {c.numero ? `Nº ${c.numero}` : ''}{c.nrVia ? ` · ${c.nrVia}ª via` : ''}
                      </p>
                    </div>
                    <div className="text-right shrink-0 space-y-1">
                      <p className="font-black text-yellow-400">{formatarSaldoPortal(c.saldo) ?? '—'}</p>
                      {c.crdSnr && (
                        <button
                          onClick={() => { sitpass.selecionarFavorito(c.crdSnr!); haptic(20); }}
                          className={`text-[9px] font-black uppercase tracking-widest ${theme.subtext} underline underline-offset-2`}
                        >
                          Usar este
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
            {bloqueados > 0 && (
              <p className={`text-[10px] font-bold ${theme.subtext} text-center`}>
                {bloqueados} {bloqueados === 1 ? 'via antiga bloqueada' : 'vias antigas bloqueadas'} não {bloqueados === 1 ? 'é exibida' : 'são exibidas'}.
              </p>
            )}

            <button
              onClick={() => { void sitpass.atualizarFavorito(); haptic(20); }}
              disabled={sitpass.favoritoLoading || !sitpass.conectado}
              className="w-full bg-yellow-400 text-black py-4 rounded-2xl font-black btn-active uppercase text-xs tracking-[0.2em] shadow-[0_10px_30px_rgba(251,191,36,0.3)] disabled:opacity-50 transition-all"
            >
              {sitpass.favoritoLoading ? 'Atualizando...' : 'Atualizar saldo'}
            </button>

            {sitpass.conectado && (
              confirmandoDesconexao ? (
                <div className="flex gap-2">
                  <button
                    onClick={() => { void sitpass.desconectar(); setConfirmandoDesconexao(false); haptic(20); }}
                    className="flex-1 border border-red-500/40 text-red-400 py-3 rounded-2xl font-black btn-active uppercase text-[10px] tracking-[0.2em] transition-all"
                  >
                    Desconectar mesmo
                  </button>
                  <button
                    onClick={() => setConfirmandoDesconexao(false)}
                    className={`flex-1 border ${lightTheme ? 'border-gray-200' : 'border-white/10'} ${theme.subtext} py-3 rounded-2xl font-black btn-active uppercase text-[10px] tracking-[0.2em] transition-all`}
                  >
                    Cancelar
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => setConfirmandoDesconexao(true)}
                  className={`w-full text-[10px] font-black uppercase tracking-widest ${theme.subtext} py-1`}
                >
                  Desconectar conta
                </button>
              )
            )}
          </>
        ) : (
          <>
            {/* ── Sem conta conectada: conectar Portal do Bilhete Único ── */}
            <div className="flex flex-col items-center text-center space-y-3 py-2">
              <img src="/sitpass.png" alt="" style={{ width: 48, height: 48, objectFit: 'contain' }} />
              <p className={`font-black text-base uppercase tracking-widest ${theme.text}`}>Saldo do Bilhete Único</p>
              <p className={`text-[11px] font-bold leading-relaxed ${theme.subtext}`}>
                A consulta mudou: agora o saldo vem da sua conta no Portal do Bilhete Único.
                Conecte com o CPF e a senha que você criou no portal e o saldo atualiza sozinho.
              </p>
            </div>

            {sitpass.saldoHistorico && (
              <div className={`border ${bordaSuave} rounded-2xl p-4 flex items-center justify-between gap-3`}>
                <div className="min-w-0">
                  <p className={`text-[9px] font-black uppercase tracking-widest ${theme.subtext} opacity-60`}>Último saldo consultado</p>
                  <p className={`text-[9px] font-bold ${theme.subtext} opacity-60`}>
                    {sitpass.saldoHistorico.cartaoDescricao} · {sitpass.saldoHistorico.data} às {sitpass.saldoHistorico.hora}
                  </p>
                </div>
                <span className="text-2xl font-black text-yellow-400 shrink-0">{sitpass.saldoHistorico.saldo_formatado}</span>
              </div>
            )}

            <input
              type="text"
              inputMode="numeric"
              placeholder="CPF 000.000.000-00"
              value={cpf}
              onChange={e => setCpf(formatCpf(e.target.value))}
              maxLength={14}
              autoComplete="off"
              className={`w-full ${theme.input} border rounded-2xl px-4 py-3 font-black outline-none transition-all placeholder:text-slate-700 focus:border-yellow-400`}
            />
            <input
              type="password"
              placeholder="Senha do Portal do Bilhete Único"
              value={senha}
              onChange={e => setSenha(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && conectar()}
              autoComplete="off"
              className={`w-full ${theme.input} border rounded-2xl px-4 py-3 font-black outline-none transition-all placeholder:text-slate-700 focus:border-yellow-400`}
            />

            <label className="flex items-center gap-3 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={salvarConta}
                onChange={e => setSalvarConta(e.target.checked)}
                className="w-5 h-5 accent-yellow-400"
              />
              <span className={`text-[11px] font-bold ${theme.subtext}`}>
                Salvar para atualizar sozinho
              </span>
            </label>
            <p className={`text-[10px] font-bold leading-relaxed ${theme.subtext}`}>
              A senha fica criptografada neste aparelho e é usada apenas para consultar
              o saldo no portal oficial. Se você entrar com o Google e ativar o cofre,
              o login também fica guardado nele, criptografado com a senha do cofre —
              sem ela, ninguém consegue ler.
            </p>

            <TermoPrivacidade termoId="sitpass" aceito={termoAceito} onChange={setTermoAceito} theme={theme} lightTheme={lightTheme} />

            <button
              onClick={conectar}
              disabled={sitpass.conectando || cpf.replace(/\D/g, '').length !== 11 || !senha || !termoAceito}
              className="w-full bg-yellow-400 text-black py-4 rounded-2xl font-black btn-active uppercase text-xs tracking-[0.2em] shadow-[0_10px_30px_rgba(251,191,36,0.3)] disabled:opacity-50 transition-all"
            >
              {sitpass.conectando ? 'Conectando...' : 'Conectar e consultar saldo'}
            </button>

            {sitpass.erroConexao && (
              <div className="border border-red-500/30 bg-red-500/10 text-red-400 p-4 rounded-2xl flex items-start gap-3">
                <img src="/alerta.png" alt="" style={{ width: 20, height: 20, objectFit: 'contain', flexShrink: 0 }} />
                <p className="text-[10px] font-bold opacity-80">{sitpass.erroConexao}</p>
              </div>
            )}

            <p className={`text-[10px] font-bold leading-relaxed ${theme.subtext} text-center`}>
              Ainda não tem conta no portal? Crie com seu CPF — é grátis e leva um minuto.
            </p>
            <a
              href={URL_PORTAL_BILHETE_UNICO}
              target="_blank"
              rel="noopener noreferrer"
              className={`block w-full text-center border ${lightTheme ? 'border-gray-200' : 'border-white/10'} ${theme.text} py-4 rounded-2xl font-black btn-active uppercase text-xs tracking-[0.2em] transition-all`}
            >
              Criar conta no Portal do Bilhete Único
            </a>
          </>
        )}
      </div>
    </div>
  );
};

export default SitPassTab;
