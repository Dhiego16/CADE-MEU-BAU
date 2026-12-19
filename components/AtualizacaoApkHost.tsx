import React, { useEffect, useRef, useState } from 'react';
import { ThemeTokens } from '../types';
import { haptic } from '../utils';
import {
  ATUALIZACAO_APK_EVENT,
  ApkPublicado,
  apkGuardadoServe,
  pluginAtualizacaoApk,
} from '../utils/apkUpdate';

interface Props {
  theme: ThemeTokens;
  lightTheme: boolean;
}

type Estado = 'baixando' | 'concluido' | 'permissao' | 'erro';

function formatarMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
}

/**
 * Telinha de atualização do APK dentro do próprio app: baixa a casca
 * nova com barra de progresso (plugin nativo) e, ao concluir, abre o
 * instalador do Android para instalar por cima — sem navegador.
 */
const AtualizacaoApkHost: React.FC<Props> = ({ theme, lightTheme }) => {
  const [publicado, setPublicado] = useState<ApkPublicado | null>(null);
  const [estado, setEstado] = useState<Estado>('baixando');
  const [percentual, setPercentual] = useState(0);
  const [baixados, setBaixados] = useState(0);
  const [total, setTotal] = useState(0);
  const [jaBaixado, setJaBaixado] = useState(false);
  const baixandoRef = useRef(false);

  const baixar = async (alvo: ApkPublicado) => {
    const plugin = pluginAtualizacaoApk();
    if (!plugin || baixandoRef.current) return;
    baixandoRef.current = true;
    setJaBaixado(false);
    setEstado('baixando');
    setPercentual(0);
    setBaixados(0);
    setTotal(0);
    let ouvinte: { remove: () => Promise<void> } | null = null;
    try {
      ouvinte = await plugin.addListener('progresso', progresso => {
        setPercentual(Math.max(0, Math.min(100, Math.round(progresso.percentual))));
        setBaixados(progresso.baixados);
        setTotal(progresso.total);
      });
      await plugin.baixar({ url: alvo.url });
      setPercentual(100);
      setEstado('concluido');
    } catch {
      setEstado('erro');
    } finally {
      baixandoRef.current = false;
      void ouvinte?.remove().catch(() => undefined);
    }
  };

  // Se a versão anunciada já foi baixada antes e a pessoa não instalou,
  // oferece instalar direto do arquivo guardado, sem baixar de novo.
  const preparar = async (alvo: ApkPublicado) => {
    const plugin = pluginAtualizacaoApk();
    try {
      const guardado = await plugin?.baixado?.();
      if (guardado && apkGuardadoServe(guardado, alvo)) {
        setJaBaixado(true);
        setPercentual(100);
        setEstado('concluido');
        return;
      }
    } catch { /* arquivo guardado ilegível: baixa de novo */ }
    void baixar(alvo);
  };

  useEffect(() => {
    const aoPedir = (e: Event) => {
      const alvo = (e as CustomEvent<{ publicado: ApkPublicado }>).detail?.publicado;
      if (!alvo) return;
      setPublicado(alvo);
      void preparar(alvo);
    };
    window.addEventListener(ATUALIZACAO_APK_EVENT, aoPedir);
    return () => window.removeEventListener(ATUALIZACAO_APK_EVENT, aoPedir);
    // baixar usa só refs/setState estáveis; registrar uma vez basta.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!publicado) return null;

  const fechar = () => {
    if (estado === 'baixando') return;
    haptic(20);
    setPublicado(null);
  };

  const instalar = async () => {
    const plugin = pluginAtualizacaoApk();
    if (!plugin) return;
    haptic(20);
    try {
      const resultado = await plugin.instalar();
      if (resultado.precisaPermissao) {
        setEstado('permissao');
      } else {
        setPublicado(null);
      }
    } catch {
      setEstado('erro');
    }
  };

  const botaoPrincipal =
    'flex-1 py-3.5 rounded-2xl font-black btn-active uppercase text-[10px] tracking-[0.2em] transition-all bg-yellow-400 text-black shadow-[0_10px_30px_rgba(251,191,36,0.3)] disabled:opacity-60';
  const botaoSecundario = `flex-1 border ${lightTheme ? 'border-gray-200' : 'border-white/10'} ${theme.subtext} py-3.5 rounded-2xl font-black btn-active uppercase text-[10px] tracking-[0.2em] transition-all`;

  return (
    <div
      className="fixed inset-0 z-[210] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
      role="alertdialog"
      aria-modal="true"
      aria-label="Atualização do aplicativo"
    >
      <div
        className={`${theme.card} border rounded-[2rem] p-6 w-full max-w-sm space-y-4 text-center`}
        style={{ animation: 'slideUp 0.25s ease-out' }}
      >
        <p className={`font-black text-sm uppercase tracking-widest ${theme.text}`}>
          Atualização do aplicativo
        </p>

        {estado === 'baixando' && (
          <>
            <p className={`text-[12px] font-bold leading-relaxed ${theme.subtext}`}>
              Baixando a versão {publicado.versionName} aqui dentro do app, sem
              abrir o navegador.
            </p>
            <div
              className={`h-3 rounded-full overflow-hidden ${lightTheme ? 'bg-gray-200' : 'bg-white/10'}`}
              role="progressbar"
              aria-valuenow={percentual}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className="h-full bg-yellow-400 rounded-full transition-all duration-300"
                style={{ width: `${percentual}%` }}
              />
            </div>
            <p className={`text-[12px] font-black ${theme.text}`}>
              {percentual}%
              {total > 0 && (
                <span className={theme.subtext}>
                  {' '}· {formatarMb(baixados)} de {formatarMb(total)}
                </span>
              )}
            </p>
            <button className={botaoPrincipal} disabled>
              Baixando...
            </button>
          </>
        )}

        {estado === 'concluido' && (
          <>
            <p className={`text-[12px] font-bold leading-relaxed ${theme.subtext}`}>
{jaBaixado
                ? `A versão ${publicado.versionName} já está baixada neste aparelho. Toque em instalar e confirme no Android: ela`
                : 'Download concluído. Toque em instalar e confirme no Android: a'}
              versão {publicado.versionName} instala por cima, sem desinstalar e
              sem perder favoritos e alertas.
            </p>
            <div className="flex gap-2">
              <button onClick={fechar} className={botaoSecundario}>
                Depois
              </button>
              <button onClick={() => void instalar()} className={botaoPrincipal}>
                Instalar agora
              </button>
            </div>
          </>
        )}

        {estado === 'permissao' && (
          <>
            <p className={`text-[12px] font-bold leading-relaxed ${theme.subtext}`}>
              O Android pede uma permissão para o app instalar a atualização.
              Na tela que abriu, permita instalar aplicativos desta fonte,
              volte aqui e toque em instalar de novo.
            </p>
            <div className="flex gap-2">
              <button onClick={fechar} className={botaoSecundario}>
                Depois
              </button>
              <button onClick={() => void instalar()} className={botaoPrincipal}>
                Já permiti, instalar
              </button>
            </div>
          </>
        )}

        {estado === 'erro' && (
          <>
            <p className={`text-[12px] font-bold leading-relaxed ${theme.subtext}`}>
              Não deu para baixar ou instalar agora. Confira a internet e tente
              de novo; seus favoritos e alertas continuam como estão.
            </p>
            <div className="flex gap-2">
              <button onClick={fechar} className={botaoSecundario}>
                Fechar
              </button>
              <button onClick={() => void baixar(publicado)} className={botaoPrincipal}>
                Tentar de novo
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default AtualizacaoApkHost;
