// ─── Popup próprio do app ─────────────────────────────────────────────────────
// Substitui window.confirm/alert (popup padrão do navegador) por um modal
// no visual do Cadê Meu Baú, renderizado pelo <PopupHost/> no App.
// Uso: if (await confirmar({ titulo, mensagem })) { ... }
//      await avisar('Link copiado!');

export interface PopupPedido {
  titulo?: string;
  mensagem: string;
  textoConfirmar?: string;
  textoCancelar?: string;
  /** Botão de confirmar em vermelho (ação destrutiva). */
  perigo?: boolean;
  /** Só um botão (aviso), sem cancelar. */
  somenteAviso?: boolean;
}

export const POPUP_EVENT = 'cade-popup';

interface PopupDetalhe extends PopupPedido {
  resolver: (ok: boolean) => void;
}

function pedir(pedido: PopupPedido): Promise<boolean> {
  return new Promise(resolver => {
    const detalhe: PopupDetalhe = { ...pedido, resolver };
    window.dispatchEvent(new CustomEvent<PopupDetalhe>(POPUP_EVENT, { detail: detalhe }));
  });
}

export const confirmar = (pedido: PopupPedido): Promise<boolean> => pedir(pedido);

export const avisar = (mensagem: string, titulo?: string): Promise<boolean> =>
  pedir({ mensagem, titulo, somenteAviso: true, textoConfirmar: 'Entendi' });
