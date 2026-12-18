const CACHE_VERSION = 'v12';
const CACHE_NAME = `cade-meu-bau-${CACHE_VERSION}`;

const STATIC_ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
];

const API_PATTERNS = [
  '/api/',
  'rmtcgoiania.com.br',
  'sitpass',
  'realtimebus',
  'workers.dev',
];

const isApiRequest = (url) => API_PATTERNS.some(p => url.includes(p));

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.allSettled(STATIC_ASSETS.map(url => cache.add(new Request(url, { cache: 'reload' })).catch(() => {})))
    ).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then(names => Promise.all(
        names
          .filter(n => n.startsWith('cade-meu-bau-') && n !== CACHE_NAME)
          .map(n => caches.delete(n))
      ))
      .then(() => self.clients.claim())
  );
});

// Login com Google + Firestore: nunca passa pelo cache do service worker
const isCloudRequest = (rawUrl) => {
  try {
    const u = new URL(rawUrl);
    if (u.origin === self.location.origin) return u.pathname.startsWith('/__/'); // proxy do auth
    return /(^|\.)(firestore|identitytoolkit|securetoken|firebaseinstallations)\.googleapis\.com$/.test(u.hostname)
      || u.hostname === 'apis.google.com'
      || u.hostname === 'accounts.google.com'
      || u.hostname.endsWith('.firebaseapp.com')
      || u.hostname.endsWith('.firebaseio.com');
  } catch { return false; }
};

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  if (isCloudRequest(event.request.url)) return;
  // Tiles do mapa: NÃO interceptar. O proxy /api/tiles manda cache de
  // 7 dias e o cache HTTP do navegador precisa agir; se caísse no
  // tratamento de API abaixo (cache: 'no-store'), cada pan/zoom
  // refaria a requisição e anularia o cache dos tiles.
  try {
    if (new URL(event.request.url).pathname === '/api/tiles') return;
  } catch { /* URL inválida: segue o fluxo normal */ }

  const url = event.request.url;

  if (isApiRequest(url)) {
    event.respondWith(
      fetch(event.request, { cache: 'no-store' })
        .catch(() => new Response(JSON.stringify({ erro: 'offline' }), {
          status: 503,
          headers: { 'Content-Type': 'application/json' },
        }))
    );
    return;
  }

  const isNavigate = event.request.mode === 'navigate';
  const isAsset = url.match(/\.(js|css|png|jpg|svg|ico|woff2?)(\?|$)/);

  if (isAsset && new URL(url).origin === self.location.origin) {
    event.respondWith(
      caches.match(event.request).then(cached => {
        const fetchPromise = fetch(event.request).then(res => {
          if (res && res.status === 200) {
            const resClone = res.clone();
            caches.open(CACHE_NAME).then(c => c.put(event.request, resClone));
          }
          return res;
        });
        return cached || fetchPromise;
      })
    );
    return;
  }

  event.respondWith(
    fetch(event.request, isNavigate ? { cache: 'no-cache' } : undefined)
      .then(res => {
        if (res && res.status === 200 && !isNavigate) {
          const resClone = res.clone();
          caches.open(CACHE_NAME).then(c => c.put(event.request, resClone));
        }
        // Mantém a cópia offline do app sempre na versão mais recente vista:
        // sem isso, o /index.html do precache envelhece a cada deploy e uma
        // queda de rede pode ressuscitar HTML/CSP antigos.
        if (res && res.status === 200 && isNavigate
            && new URL(url).pathname !== '/sobre') {
          const resClone = res.clone();
          caches.open(CACHE_NAME).then(c => c.put('/index.html', resClone));
        }
        return res;
      })
      .catch(() =>
        caches.match(event.request).then(cached => {
          if (cached) return cached;
          if (isNavigate) return caches.match('/index.html');
          return new Response('offline', { status: 503 });
        })
      )
  );
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
  if (event.data?.type === 'GET_VERSION') {
    event.source?.postMessage({ type: 'VERSION', version: CACHE_VERSION });
  }
});

self.addEventListener('push', (event) => {
  event.waitUntil(
    // Verifica se o app está aberto e em foco
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
      const appAberto = list.some(c => 
        c.url.startsWith(self.location.origin) && c.visibilityState === 'visible'
      );

      // Se app estiver aberto e visível, não mostra push (ele já notificou)
      if (appAberto) return;

      // Mensagem genérica — usada quando não há payload (ou ele falha)
      let title = 'Baú chegando!';
      let body = 'Seu ônibus está chegando! Abra o app para ver.';
      let url = '/';

      // O Worker manda os dados do ônibus no payload (JSON {title, body, url});
      // se vier texto puro, usa o texto como corpo da notificação.
      try {
        if (event.data) {
          const text = event.data.text();
          if (text) {
            try {
              const data = JSON.parse(text);
              if (data.body) body = data.body;
              if (data.title) title = data.title;
              if (data.url) url = data.url;
            } catch {
              body = text;
            }
          }
        }
      } catch { /* mantém a mensagem genérica */ }

      return self.registration.showNotification(title, {
        body,
        icon: '/icons/icon-192x192.png',
        badge: '/icons/icon-72x72.png',
        vibrate: [200, 100, 200],
        tag: 'cade-meu-bau-alert',
        renotify: true,
        data: { url },
      });
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = event.notification.data?.url
    ? self.location.origin + event.notification.data.url
    : self.location.origin + '/';

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
      const existing = list.find(c => c.url.startsWith(self.location.origin));
      if (existing) { existing.navigate(targetUrl); return existing.focus(); }
      if (clients.openWindow) return clients.openWindow(targetUrl);
    })
  );
});
