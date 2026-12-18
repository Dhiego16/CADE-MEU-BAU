const WORKER_URL = 'https://cade-meu-bau-alerts.cj22233333.workers.dev';

// Inscrição de push: no PWA/navegador é a PushSubscription do Web Push;
// no APK Android (Capacitor) é o token do Firebase Cloud Messaging.
// O Worker distingue pelo formato e envia pelo canal certo.
export type PushInscricao =
  | PushSubscriptionJSON
  | { fcmToken: string; platform: 'android' };

function ehAppNativo(): boolean {
  const cap = (window as unknown as {
    Capacitor?: { isNativePlatform?: () => boolean };
  }).Capacitor;
  return Boolean(cap?.isNativePlatform?.());
}

let tokenFcmCache: string | null = null;

// Registra o aparelho no FCM (só dentro do APK) e devolve o token.
// Pede a permissão de notificação do Android 13+ pelo plugin nativo.
async function registrarFcm(): Promise<{ token?: string; erro?: string }> {
  if (tokenFcmCache) return { token: tokenFcmCache };
  try {
    const { PushNotifications } = await import('@capacitor/push-notifications');
    let permissao = await PushNotifications.checkPermissions();
    if (permissao.receive === 'prompt' || permissao.receive === 'prompt-with-rationale') {
      permissao = await PushNotifications.requestPermissions();
    }
    if (permissao.receive !== 'granted') return { erro: 'permission_denied' };

    const token = await new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('fcm_timeout')), 20000);
      void PushNotifications.addListener('registration', (t) => {
        clearTimeout(timer);
        resolve(t.value);
      });
      void PushNotifications.addListener('registrationError', (e) => {
        clearTimeout(timer);
        reject(new Error(e.error ?? 'fcm_registration_error'));
      });
      // Toque na notificação abre o ponto/linha do alerta.
      void PushNotifications.addListener('pushNotificationActionPerformed', (acao) => {
        const url = acao.notification.data?.url;
        if (typeof url === 'string' && url.startsWith('/')) {
          window.location.assign(url);
        }
      });
      void PushNotifications.register();
    });
    tokenFcmCache = token;
    return { token };
  } catch (err) {
    return { erro: String(err) };
  }
}

// Obtém a inscrição do canal certo para este aparelho.
async function obterInscricao(): Promise<{ inscricao?: PushInscricao; erro?: string }> {
  if (ehAppNativo()) {
    const { token, erro } = await registrarFcm();
    if (!token) return { erro: erro ?? 'push_unavailable' };
    return { inscricao: { fcmToken: token, platform: 'android' } };
  }
  if (!('Notification' in window)) return { erro: 'push_unavailable' };
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return { erro: 'permission_denied' };
  const subscription = await subscribeToPush();
  if (!subscription) return { erro: 'push_unavailable' };
  return { inscricao: subscription.toJSON() };
}

async function getVapidPublicKey(): Promise<string> {
  const res = await fetch(`${WORKER_URL}/vapid-public-key`);
  const data = await res.json();
  return data.key;
}

function urlBase64ToUint8Array(base64String: string): ArrayBuffer {
  const padding = '='.repeat((4 - base64String.length % 4) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const view = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i++) {
    view[i] = rawData.charCodeAt(i);
  }
  return buffer;
}

async function subscribeToPush(): Promise<PushSubscription | null> {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return null;

  const reg = await navigator.serviceWorker.ready;
  const existing = await reg.pushManager.getSubscription();
  if (existing) return existing;

  const key = await getVapidPublicKey();
  return reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(key),
  });
}

export async function registerAlert(
  stopId: string,
  lineNumber: string,
  thresholdMinutes: number
): Promise<{ ok: boolean; key?: string; error?: string }> {
  try {
    const { inscricao, erro } = await obterInscricao();
    if (!inscricao) return { ok: false, error: erro ?? 'push_unavailable' };

    const res = await fetch(`${WORKER_URL}/alerts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        subscription: inscricao,
        stopId,
        lineNumber,
        thresholdMinutes,
      }),
    });

    const data = await res.json();
    return { ok: true, key: data.key };
  } catch (err) {
    return { ok: false, error: String(err) };
  }
}

export async function unregisterAlert(key: string): Promise<void> {
  try {
    await fetch(`${WORKER_URL}/alerts`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key }),
    });
  } catch { /* ignora */ }
}

// Alerta recorrente ("todo dia"): vive no Worker até o usuário cancelar
// (sem expiração) e dispara no máximo 1x por dia, nos dias escolhidos
// (days: 0=domingo .. 6=sábado).
// walkMinutes: tempo a pé até o ponto — quando informado, o alerta vira
// "hora de sair" e dispara quando o ETA fica menor ou igual a ele.
export async function registerRecurringAlert(
  stopId: string,
  lineNumber: string,
  thresholdMinutes: number,
  days: number[],
  walkMinutes: number = 0
): Promise<{ ok: boolean; key?: string; error?: string }> {
  try {
    const { inscricao, erro } = await obterInscricao();
    if (!inscricao) return { ok: false, error: erro ?? 'push_unavailable' };

    const res = await fetch(`${WORKER_URL}/ralerts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        subscription: inscricao,
        stopId,
        lineNumber,
        thresholdMinutes,
        days,
        ...(walkMinutes > 0 ? { walkMinutes } : {}),
      }),
    });

    const data = await res.json();
    if (!res.ok) return { ok: false, error: data.erro ?? 'worker_error' };
    return { ok: true, key: data.key };
  } catch (err) {
    return { ok: false, error: String(err) };
  }
}

export async function unregisterRecurringAlert(key: string): Promise<void> {
  try {
    await fetch(`${WORKER_URL}/ralerts`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key }),
    });
  } catch { /* ignora */ }
}
