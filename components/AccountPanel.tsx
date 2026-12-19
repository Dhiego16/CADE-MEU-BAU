import React, { useEffect, useState } from 'react';
import { ThemeTokens } from '../types';
import { CloudSync } from '../hooks/useCloudSync';
import { SitpassVault } from '../hooks/useSitpassVault';
import { isOptedOut, setOptOut } from '../utils/analytics';
import {
  consultarAtualizacaoApk,
  ehAppNativo,
  iniciarDownloadAtualizacao,
  nomeVersaoInstalada,
  pluginAtualizacaoApk,
  versaoInstaladaApk,
} from '../utils/apkUpdate';
import CloudSyncCard from './CloudSyncCard';
import SitpassVaultCard from './SitpassVaultCard';

interface Props {
  cloud: CloudSync;
  vault: SitpassVault;
  theme: ThemeTokens;
  lightTheme: boolean;
  onClose: () => void;
}

/**
 * Painel da conta (botão de perfil no topo): informações da conta Google
 * e o formulário do cofre do SitPass, num lugar só.
 */
const AccountPanel: React.FC<Props> = ({ cloud, vault, theme, lightTheme, onClose }) => {
  const [semContar, setSemContar] = useState<boolean>(() => isOptedOut());
  const noApk = ehAppNativo();
  const [versaoApp, setVersaoApp] = useState<string | null>(() =>
    nomeVersaoInstalada(versaoInstaladaApk(navigator.userAgent, noApk), null),
  );
  const [checando, setChecando] = useState(false);
  const [recadoAtualizacao, setRecadoAtualizacao] = useState<string | null>(null);

  useEffect(() => {
    // Casca nova sabe a própria versão; casca antiga usa o nome conhecido.
    void pluginAtualizacaoApk()?.info()
      .then(info => { if (info.versionName) setVersaoApp(info.versionName); })
      .catch(() => undefined);
  }, []);

  const verificarAtualizacao = async () => {
    if (checando) return;
    setChecando(true);
    setRecadoAtualizacao(null);
    try {
      const { instalada, publicado } = await consultarAtualizacaoApk();
      const nome = nomeVersaoInstalada(instalada, publicado);
      if (nome) setVersaoApp(nome);
      if (publicado && instalada !== null && publicado.versionCode > instalada) {
        onClose();
        iniciarDownloadAtualizacao(publicado);
      } else {
        setRecadoAtualizacao('Você já está na versão mais recente do aplicativo.');
      }
    } catch {
      setRecadoAtualizacao('Não deu para conferir agora. Confira a internet e tente de novo.');
    } finally {
      setChecando(false);
    }
  };

  const alternarSemContar = () => {
    const novo = !semContar;
    setOptOut(novo);
    setSemContar(novo);
  };

  return (
  <div
    className="fixed inset-0 z-[180] flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-4"
    onClick={onClose}
    role="dialog"
    aria-modal="true"
    aria-label="Minha conta"
  >
    <div
      className={`${theme.card} border rounded-[2rem] p-5 w-full max-w-sm space-y-4 max-h-[85vh] overflow-y-auto`}
      style={{ animation: 'slideUp 0.25s ease-out' }}
      onClick={e => e.stopPropagation()}
    >
      <div className="relative flex items-center justify-center">
        <p className={`font-black text-sm uppercase tracking-widest text-center ${theme.text}`}>Minha conta</p>
        <button
          onClick={onClose}
          className={`absolute right-0 w-8 h-8 rounded-full border ${lightTheme ? 'border-gray-200' : 'border-white/10'} ${theme.subtext} font-black active:scale-90 transition-transform`}
          aria-label="Fechar"
        >
          ✕
        </button>
      </div>

      <CloudSyncCard cloud={cloud} theme={theme} lightTheme={lightTheme} />
      {/* Sem login, o card da conta já cobre a entrada; o cofre aparece depois de entrar. */}
      {cloud.user && <SitpassVaultCard vault={vault} cloud={cloud} theme={theme} lightTheme={lightTheme} />}

      {/* Não contar minhas visitas: no PWA instalado não dá pra abrir ?semcontar=1,
          então o interruptor fica aqui. Vale só neste aparelho. */}
      <div className={`flex flex-col items-center text-center gap-3 border-t pt-4 ${lightTheme ? 'border-gray-100' : 'border-white/5'}`}>
        <div>
          <p className={`font-bold text-sm ${theme.text}`}>Não contar minhas visitas neste aparelho</p>
          <p className={`text-xs mt-1 ${theme.subtext}`}>
            Pra quem testa e divulga o app não inflar as estatísticas de uso.
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={semContar}
          aria-label="Não contar minhas visitas neste aparelho"
          onClick={alternarSemContar}
          className={`shrink-0 w-11 h-6 rounded-full p-0.5 transition-colors active:scale-95 ${semContar ? 'bg-yellow-400' : (lightTheme ? 'bg-gray-300' : 'bg-slate-700')}`}
        >
          <span className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${semContar ? 'translate-x-5' : 'translate-x-0'}`} />
        </button>
      </div>

      {/* Atualização da casca do APK: quem adiou o aviso confere por aqui,
          abaixo do "não contar visitas". Fora do APK não aparece — o site
          já se atualiza sozinho. */}
      {noApk && (
        <div className={`border-t pt-4 space-y-3 text-center ${lightTheme ? 'border-gray-100' : 'border-white/5'}`}>
          <p className={`font-bold text-sm ${theme.text}`}>Aplicativo Android</p>
          <button
            type="button"
            onClick={() => void verificarAtualizacao()}
            disabled={checando}
            className="mx-auto block py-2.5 px-4 rounded-2xl font-black btn-active uppercase text-[10px] tracking-[0.15em] bg-yellow-400 text-black shadow-[0_10px_30px_rgba(251,191,36,0.3)] disabled:opacity-60 transition-all"
          >
            {checando ? 'Conferindo...' : 'Verificar atualização'}
          </button>
          {recadoAtualizacao && (
            <p className={`text-xs font-bold text-center ${theme.subtext}`}>{recadoAtualizacao}</p>
          )}
        </div>
      )}

      {/* Versão instalada: rodapé discreto, bem embaixo e centralizado. */}
      {noApk && versaoApp && (
        <p className={`text-[10px] font-bold text-center opacity-60 ${theme.subtext}`}>
          Versão instalada: {versaoApp}
        </p>
      )}
    </div>
  </div>
  );
};

export default AccountPanel;
