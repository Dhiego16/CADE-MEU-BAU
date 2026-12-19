// Limpeza dos alertas de uma vez guardados no aparelho.
//
// O alerta de uma vez vive no Worker por no máximo 6h (TTL do KV) e
// some de lá assim que dispara. Sem sincronizar, a cópia local ficava
// para sempre em Meus Alertas e o sino seguia com selo depois do
// disparo. A regra aqui decide o que continua vivo:
//
// - criado há mais de 6h: expirou, sai;
// - tem chave do Worker e o Worker diz que ela não existe mais:
//   já disparou (ou expirou lá), sai;
// - sem chave do Worker (registro falhou, alerta só local): fica até
//   expirar pela idade ou disparar com o app aberto;
// - sem carimbo de criação (alerta antigo, de antes desta limpeza):
//   ganha o carimbo de agora na primeira conferência e segue a regra.
//
// Alerta recorrente ("todo dia") não passa por aqui: ele vive até a
// pessoa cancelar.

export const JANELA_ALERTA_UNICO_MS = 6 * 60 * 60 * 1000;

export interface LimpezaAlertas {
  alertas: Record<string, number>;
  criadosEm: Record<string, number>;
  removidos: string[];
}

export function limparAlertasLocais(
  alertas: Record<string, number>,
  criadosEm: Record<string, number>,
  chavesWorker: Record<string, string>,
  chavesAtivasWorker: ReadonlySet<string> | null,
  agora: number,
): LimpezaAlertas {
  const vivos: Record<string, number> = {};
  const carimbos: Record<string, number> = {};
  const removidos: string[] = [];

  for (const [chave, minutos] of Object.entries(alertas)) {
    const criadoEm = criadosEm[chave] ?? agora;
    const expirou = agora - criadoEm > JANELA_ALERTA_UNICO_MS;
    const chaveWorker = chavesWorker[chave];
    const disparou = Boolean(
      chaveWorker && chavesAtivasWorker && !chavesAtivasWorker.has(chaveWorker),
    );
    if (expirou || disparou) {
      removidos.push(chave);
      continue;
    }
    vivos[chave] = minutos;
    carimbos[chave] = criadoEm;
  }

  return { alertas: vivos, criadosEm: carimbos, removidos };
}
