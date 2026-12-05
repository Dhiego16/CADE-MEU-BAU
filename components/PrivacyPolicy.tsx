import React from 'react';
import type { ThemeTokens } from '../types';
import type { ConsentChoice } from '../utils/ga4';

interface PrivacyPolicyProps {
  theme: ThemeTokens;
  lightTheme: boolean;
  consent: ConsentChoice | null;
  onAccept: () => void;
  onRefuse: () => void;
  onClose: () => void;
}

const CONTACT_EMAIL = 'diegordiasdrd@gmail.com';

// Política de Privacidade do Cadê meu Baú (LGPD — Lei nº 13.709/2018).
// Não inventa endereço, CNPJ, DPO ou qualquer dado que não exista no projeto:
// o responsável é o desenvolvedor e o contato é o e-mail dele.
const PrivacyPolicy: React.FC<PrivacyPolicyProps> = ({ theme, lightTheme, consent, onAccept, onRefuse, onClose }) => {
  const sectionTitle = `mt-5 text-xs font-black uppercase tracking-widest ${theme.text}`;
  const body = `mt-1 text-sm leading-relaxed ${theme.subtext}`;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center bg-black/70 p-4 sm:items-center"
      role="dialog"
      aria-label="Política de Privacidade"
      onClick={onClose}
    >
      <div
        className={`max-h-[85vh] w-full max-w-md overflow-y-auto rounded-[2rem] border p-5 ${theme.card}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <h2 className={`text-lg font-black italic tracking-tighter ${theme.text}`}>
            Política de Privacidade
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border text-base active:scale-90 transition-transform ${
              lightTheme ? 'border-gray-300 text-gray-700' : 'border-white/20 text-white/80'
            }`}
          >
            ✕
          </button>
        </div>
        <p className={body}>
          Última atualização: 5 de dezembro de 2026.
        </p>

        <h3 className={sectionTitle}>Quem é o responsável</h3>
        <p className={body}>
          O Cadê meu Baú é um aplicativo de horários de ônibus de Goiânia e Senador Canedo,
          desenvolvido por Dhiego Rodrigues. Para falar sobre privacidade, escreva para{' '}
          <a className="font-bold text-yellow-500 underline underline-offset-2" href={`mailto:${CONTACT_EMAIL}`}>
            {CONTACT_EMAIL}
          </a>.
        </p>

        <h3 className={sectionTitle}>O que coletamos e por quê</h3>
        <p className={body}>
          <strong className={theme.text}>Medição de uso (Google Analytics 4), só com o seu consentimento:</strong>{' '}
          as páginas do app que você visita, o tipo de aparelho e de navegador e a cidade e a região
          aproximadas. O Google Analytics não guarda o seu endereço IP. Serve para entender como o
          app é usado e melhorar o serviço.
        </p>
        <p className={body}>
          <strong className={theme.text}>Contagem própria de uso, sempre anônima:</strong>{' '}
          só quantidades por dia — quantas buscas foram feitas e quais linhas e pontos foram mais
          buscados. Nenhum dado que identifique você é guardado aqui.
        </p>
        <p className={body}>
          <strong className={theme.text}>Conta Google, só para quem entra com o Google:</strong>{' '}
          o nome e o e-mail da conta, usados para salvar os seus favoritos e sincronizar entre
          aparelhos.
        </p>
        <p className={body}>
          <strong className={theme.text}>Saldo do SitPass:</strong> o CPF digitado por você fica
          guardado com criptografia só no seu aparelho, para consultar o saldo. O CPF não é enviado
          aos nossos servidores.
        </p>
        <p className={body}>
          <strong className={theme.text}>Localização:</strong> usada só no seu aparelho para mostrar
          os pontos próximos. Ela não é enviada nem guardada.
        </p>
        <p className={body}>
          <strong className={theme.text}>Horários:</strong> o app consulta os horários no site da
          RMTC. Nenhum dado seu vai nessa consulta.
        </p>

        <h3 className={sectionTitle}>Base legal (LGPD)</h3>
        <p className={body}>
          A medição do Google Analytics usa o seu <strong className={theme.text}>consentimento</strong>{' '}
          (art. 7º, I da LGPD) — você pode aceitar ou recusar, e mudar de ideia quando quiser.
          Os favoritos e a sincronização usam os dados necessários para prestar o serviço que você
          pediu (art. 7º, V).
        </p>

        <h3 className={sectionTitle}>Por quanto tempo os dados ficam</h3>
        <p className={body}>
          Os dados do Google Analytics ficam retidos conforme a configuração da propriedade do
          Google Analytics. As contagens próprias ficam guardadas como histórico anônimo. Os dados
          da sua conta ficam enquanto você mantiver a sincronização ativa — apagar os dados do app
          remove os dados guardados no aparelho.
        </p>

        <h3 className={sectionTitle}>Seus direitos</h3>
        <p className={body}>
          Você pode pedir o acesso, a correção ou a exclusão dos seus dados. É só escrever para{' '}
          <a className="font-bold text-yellow-500 underline underline-offset-2" href={`mailto:${CONTACT_EMAIL}`}>
            {CONTACT_EMAIL}
          </a>{' '}
          e a gente responde em até 15 dias, como prevê a LGPD.
        </p>

        <h3 className={sectionTitle}>Como mudar a sua escolha</h3>
        <p className={body}>
          Toque no botão de privacidade no topo do app para abrir esta tela e mudar a sua escolha a
          qualquer momento. Ao recusar, nenhum dado novo vai para o Google Analytics.
        </p>

        <div className={`mt-6 rounded-2xl border p-4 ${lightTheme ? 'border-gray-200 bg-gray-50' : 'border-white/10 bg-white/5'}`}>
          <p className={`text-xs font-black uppercase tracking-widest ${theme.text}`}>
            Sua escolha atual: {consent === 'aceito' ? 'Aceito' : consent === 'recusado' ? 'Recusado' : 'Ainda não escolheu'}
          </p>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={onRefuse}
              className={`flex-1 rounded-2xl border py-3 text-xs font-black uppercase tracking-widest active:scale-95 transition-transform ${
                lightTheme ? 'border-gray-300 text-gray-700' : 'border-white/20 text-white/80'
              }`}
            >
              Recusar
            </button>
            <button
              type="button"
              onClick={onAccept}
              className="flex-1 rounded-2xl bg-yellow-400 py-3 text-xs font-black uppercase tracking-widest text-black active:scale-95 transition-transform"
            >
              Aceitar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default PrivacyPolicy;
