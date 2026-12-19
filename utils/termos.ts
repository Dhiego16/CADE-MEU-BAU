// ─── Termos de uso e privacidade (LGPD) dos acessos pessoais ─────────────────
// Um termo para cada acesso que envolve dado pessoal: conta Google
// (favoritos/trajetos na nuvem), cofre do SitPass (cartões na nuvem) e
// consulta de saldo pelo Portal do Bilhete Único. O aceite fica registrado
// neste aparelho com a versão; se o texto mudar, a versão sobe e o app
// pede o aceite de novo.

export type TermoId = 'conta' | 'cofre' | 'sitpass';

export interface Termo {
  versao: string;
  titulo: string;
  rotuloAceite: string;
  paragrafos: string[];
}

const BASE = [
  'O Cadê Meu Baú é um aplicativo independente, sem vínculo com o SitPass, a Redemob ou a RMTC.',
];

export const TERMOS: Record<TermoId, Termo> = {
  conta: {
    versao: '2026-12-13',
    titulo: 'Termo de uso e privacidade — conta e favoritos',
    rotuloAceite: 'Li e aceito o termo de uso e privacidade (LGPD) da conta e dos favoritos na nuvem.',
    paragrafos: [
      ...BASE,
      'Ao entrar com o Google, o app recebe seu nome, e-mail e foto de perfil da conta Google, usados apenas para identificar você dentro do app.',
      'Seus favoritos (pontos e linhas) e trajetos salvos são guardados na nuvem (Firebase, do Google) ligados à sua conta, com a única finalidade de sincronizar entre os seus aparelhos. Nenhum dado é vendido ou usado para publicidade.',
      'Base legal (LGPD): seu consentimento, dado ao aceitar este termo e entrar com a conta. Você pode revogar a qualquer momento: "Sair" interrompe a sincronização neste aparelho e "Apagar dados da nuvem" exclui favoritos, trajetos e o cofre guardados na nuvem e "Excluir minha conta" apaga também a conta do app (nos dois casos, os dados continuam neste aparelho).',
      'Seus direitos (LGPD): acessar, corrigir e excluir seus dados — favoritos e trajetos você edita e apaga no próprio app, e a exclusão da nuvem é imediata pelo botão acima.',
    ],
  },
  cofre: {
    versao: '2026-12-16',
    titulo: 'Termo de uso e privacidade — cofre de cartões',
    rotuloAceite: 'Li e aceito o termo de uso e privacidade (LGPD) do cofre de cartões na nuvem.',
    paragrafos: [
      ...BASE,
      'O cofre guarda seus CPFs salvos, o cartão favorito, o último saldo consultado e — se você conectar a conta do Portal do Bilhete Único — o login do portal (CPF e senha), para você ter esses dados e a conexão em qualquer aparelho.',
      'Tudo é criptografado neste aparelho com a senha que você criar, antes de subir para a nuvem (Firebase, do Google). A senha nunca sai do aparelho e ninguém — nem o desenvolvedor do app — consegue ler o conteúdo guardado. Se você esquecer a senha, não há como recuperar.',
      'O login do Portal do Bilhete Único só entra no cofre criptografado com a senha do cofre: sem essa senha, ninguém consegue lê-lo, nem na nuvem. Sem conta e cofre, ele fica criptografado somente neste aparelho. Ao desconectar a conta do portal no app, o login também é apagado do cofre.',
      'Base legal (LGPD): seu consentimento, dado ao aceitar este termo e ativar o cofre. Você pode revogar a qualquer momento em "Apagar da nuvem", o que exclui o cofre guardado (os dados continuam neste aparelho).',
      'Seus direitos (LGPD): acessar, corrigir e excluir seus dados, tudo pelo próprio app.',
    ],
  },
  sitpass: {
    versao: '2026-12-16',
    titulo: 'Termo de uso e privacidade — saldo SitPass',
    rotuloAceite: 'Li e aceito o termo de uso e privacidade (LGPD), incluindo o uso do site oficial do SitPass para consultar meu saldo.',
    paragrafos: [
      'O Cadê Meu Baú é um aplicativo independente, sem vínculo com o SitPass, a Redemob ou o Portal do Bilhete Único.',
      'Para mostrar seu saldo, o app usa o site oficial do SitPass (Portal do Bilhete Único, bilheteunico.sitpass.com.br) com o CPF e a senha que você mesmo criou lá. A consulta é feita em seu nome, como se você estivesse acessando o portal.',
      'Dados usados: seu CPF, a senha do portal, o número do cartão e o saldo. A finalidade é somente consultar e exibir o saldo do seu cartão.',
      'Sua senha fica criptografada neste aparelho. Nosso servidor intermediário apenas repassa a consulta ao portal oficial por conexão segura e não grava sua senha. Se você entrar com o Google e ativar o cofre, o login do portal, o número do cartão favorito e o último saldo são guardados na nuvem criptografados com a sua senha do cofre — sem ela, ninguém consegue ler. Sem conta e cofre, nada disso sai do aparelho.',
      'Base legal (LGPD): seu consentimento, dado ao aceitar este termo e conectar a conta. Você pode revogar a qualquer momento tocando em "Desconectar conta", o que apaga a senha deste aparelho e também do cofre, se houver.',
      'Seus direitos (LGPD): acessar, corrigir e excluir seus dados pelo próprio app, com exclusão imediata ao desconectar. A conta do portal em si é administrada pelo SitPass/Redemob, nos canais oficiais deles.',
      'O saldo exibido é o último registrado no sistema do SitPass e pode não refletir usos ou recargas muito recentes. Confira sempre no validador do ônibus.',
    ],
  },
};

// O termo do SitPass nasceu com esta chave; mantida para não pedir o
// aceite de novo de quem já aceitou.
const chaveAceite = (id: TermoId): string =>
  id === 'sitpass' ? 'cade_sitpass_termo_aceite' : `cade_termo_${id}_aceite`;

export function termoJaAceito(id: TermoId): boolean {
  try {
    return JSON.parse(localStorage.getItem(chaveAceite(id)) || 'null')?.versao === TERMOS[id].versao;
  } catch {
    return false;
  }
}

export function registrarAceite(id: TermoId): void {
  try {
    localStorage.setItem(chaveAceite(id), JSON.stringify({ versao: TERMOS[id].versao, em: new Date().toISOString() }));
  } catch { /* sem espaço: pede de novo na próxima */ }
}
