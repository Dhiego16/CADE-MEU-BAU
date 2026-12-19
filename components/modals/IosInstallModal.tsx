import React from 'react';
import { ThemeTokens } from '../../types';
import { InstallPlatform } from '../../utils/pwaInstall';
import { ShareIcon } from '../icons';

interface IosInstallModalProps {
  /** Plataforma detectada (define os passos). */
  platform?: InstallPlatform;
  /** Legado: usado só se platform não vier. */
  isIosDevice?: boolean;
  theme: ThemeTokens;
  onClose: () => void;
  onDismiss: () => void;
  /** Android: baixa o APK oficial a partir do tutorial. */
  onDownload?: () => void;
}

// Ícone de compartilhar único do app (components/icons.tsx), amarelo e
// alinhado com o texto dos passos.
const shareIcon = <ShareIcon size={14} color="#facc15" style={{ display: 'inline-block', verticalAlign: '-2px' }} />;

const STEPS: Record<InstallPlatform, Array<{ num: number; title: string; desc: React.ReactNode }>> = {
  'iphone-safari': [
    { num: 1, title: 'Toque nos três pontinhos', desc: 'O botão de menu na barra de baixo do Safari, ao lado do endereço do site' },
    { num: 2, title: 'Toque em "Compartilhar"', desc: <>A opção com o ícone {shareIcon} que aparece no menu</> },
    { num: 3, title: 'Role para baixo', desc: 'Procure "Adicionar à Tela de Início"' },
    { num: 4, title: 'Toque em "Adicionar"', desc: 'O app aparecerá na sua tela inicial!' },
  ],
  'ipad-safari': [
    { num: 1, title: 'Toque em Compartilhar', desc: <>O ícone {shareIcon} na barra de ferramentas do Safari, no topo da tela</> },
    { num: 2, title: 'Role para baixo', desc: 'Procure "Adicionar à Tela de Início"' },
    { num: 3, title: 'Toque em "Adicionar"', desc: 'O app aparecerá na sua tela inicial!' },
  ],
  'ios-outro': [
    { num: 1, title: 'Toque em Compartilhar', desc: <>O ícone {shareIcon} ao lado da barra de endereço (ou no menu do navegador)</> },
    { num: 2, title: 'Role para baixo', desc: 'Procure "Adicionar à Tela de Início"' },
    { num: 3, title: 'Toque em "Adicionar"', desc: 'O app aparecerá na sua tela inicial!' },
  ],
  // Android nao instala PWA: o caminho e o APK oficial. O banner abre este
  // tutorial antes de baixar, para o aviso do Play Protect/fonte
  // desconhecida nao pegar a pessoa de surpresa.
  android: [
    { num: 1, title: 'Toque em "Baixar o app agora"', desc: 'Baixa o aplicativo oficial do Cadê Meu Baú para Android, direto do site oficial' },
    { num: 2, title: 'Abra o arquivo baixado', desc: 'Toque na notificação do download ou abra o arquivo cade-meu-bau.apk na pasta Downloads' },
    { num: 3, title: 'O aviso do Android é normal', desc: 'Se aparecer aviso do Play Protect ou de fonte desconhecida, é porque o app é baixado direto do site oficial, e não da loja. Toque em "Mais detalhes" e depois em "Instalar mesmo assim"; se pedir, permita instalar desta fonte só para concluir' },
    { num: 4, title: 'Instale e abra o app', desc: 'Confirme em "Instalar", abra o Cadê Meu Baú e aceite as notificações para receber os alertas' },
    { num: 5, title: 'Apague o ícone antigo', desc: 'Quem usava pelo navegador pode apagar o ícone antigo depois de abrir o app novo e conferir que está tudo certo' },
  ],
  'desktop-chromium': [
    { num: 1, title: 'Clique em instalar', desc: 'O ícone de instalar no canto direito da barra de endereço (ou no menu de três pontinhos)' },
    { num: 2, title: 'Selecione a opção', desc: '"Instalar Cadê Meu Baú..."' },
    { num: 3, title: 'Confirme a instalação', desc: 'Pronto! O app abre como programa, com ícone próprio!' },
  ],
  'desktop-safari': [
    { num: 1, title: 'Abra o menu Arquivo', desc: 'Na barra de menus do Safari, no topo da tela' },
    { num: 2, title: 'Selecione a opção', desc: '"Adicionar ao Dock..."' },
    { num: 3, title: 'Clique em "Adicionar"', desc: 'Pronto! O app fica no Dock, com ícone próprio!' },
  ],
  'desktop-outro': [
    { num: 1, title: 'Abra no Chrome ou Edge', desc: 'Este navegador não instala aplicativos da web' },
    { num: 2, title: 'Clique em instalar', desc: 'O ícone de instalar no canto direito da barra de endereço' },
    { num: 3, title: 'Confirme a instalação', desc: 'Pronto! O app abre como programa, com ícone próprio!' },
  ],
};

const IosInstallModal: React.FC<IosInstallModalProps> = ({ platform, isIosDevice, theme, onClose, onDismiss, onDownload }) => {
  const plat = platform ?? (isIosDevice ? 'iphone-safari' : 'android');
  const steps = STEPS[plat];
  const ehAndroid = plat === 'android';

  return (
    <div
      className="fixed inset-0 bg-black/90 z-[100] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className={`${theme.card} border w-full max-w-sm rounded-[2rem] p-6 space-y-5 max-h-[calc(100dvh-2rem)] overflow-y-auto text-center`}
        onClick={e => e.stopPropagation()}
        style={{ animation: 'slideUp 0.3s ease-out' }}
      >
        <div className="relative flex items-center justify-center">
          <p className="text-[11px] font-black uppercase tracking-widest text-yellow-400 text-center">{ehAndroid ? 'Baixar o app oficial' : 'Como instalar'}</p>
          <button onClick={onClose} className="absolute right-0 p-1 active:scale-95" aria-label="Fechar">
            <img src="/fechar.png" alt="" style={{ width: 20, height: 20, objectFit: 'contain' }} />
          </button>
        </div>

        <div className="space-y-3">
          {steps.map(step => (
            <div key={step.num} className={`flex flex-col items-center text-center gap-2 ${theme.card} border rounded-2xl p-3`}>
              <span className="w-8 h-8 shrink-0 rounded-full bg-yellow-400 text-black font-black text-sm flex items-center justify-center">{step.num}</span>
              <div>
                <p className="font-black text-[11px] uppercase tracking-wide">{step.title}</p>
                <p className={`text-[9px] ${theme.subtext} font-bold mt-0.5`}>{step.desc}</p>
              </div>
            </div>
          ))}
        </div>

        {ehAndroid && onDownload ? (
          <>
            <button
              onClick={onDownload}
              className="w-full bg-yellow-400 text-black py-4 rounded-2xl font-black text-xs uppercase tracking-widest active:scale-95"
            >
              Baixar o app agora
            </button>
            <button
              onClick={() => { onClose(); onDismiss(); }}
              className={`w-full ${theme.card} border py-3 rounded-2xl font-black text-[11px] uppercase tracking-widest active:scale-95`}
            >
              Depois
            </button>
          </>
        ) : (
          <button
            onClick={() => { onClose(); onDismiss(); }}
            className="w-full bg-yellow-400 text-black py-4 rounded-2xl font-black text-xs uppercase tracking-widest"
          >
            Entendi!
          </button>
        )}
      </div>
    </div>
  );
};

export default IosInstallModal;
