// Included in the generated /sw.js. Only accept the notification centre's
// hash routes, including a vault report's YYYY-MM-DD:round identifier.
const pushRoutes = new Set([
  '#/notifications', '#/notifications/notices', '#/ranking', '#/games/achievements', '#/stock',
  '#/shop/lotto', '#/shop/speetto', '#/game/wake', '#/game/offwork', '#/game/luck',
  '#/play/bingo', '#/play/yacht', '#/play/toilet', '#/play/catchmind', '#/play/vault',
]);
function pushLink(link) {
  if (typeof link === 'string' && (pushRoutes.has(link) || /^#\/play\/vault\/\d{4}-\d{2}-\d{2}:(?:0?[1-9]|1\d|2[0-4])$/.test(link))) return link;
  return '#/notifications';
}

// A pre-push version can stay active while a new worker waits for open tabs.
self.addEventListener('message', event => {
  if (event.data?.type === 'push-ready') event.ports[0]?.postMessage(true);
});

self.addEventListener('push', event => {
  // Safari requires an immediate, visible notification, even in the foreground.
  let message;
  try { message = event.data?.json(); } catch { /* Show the generic message below. */ }
  const title = typeof message?.title === 'string' ? message.title.trim() : '';
  const body = typeof message?.body === 'string' ? message.body.trim() : '';
  // A turn replaces the earlier notice for the same game. Chrome replaces a
  // tag silently unless asked to alert again, and rejects renotify without one.
  event.waitUntil(self.registration.showNotification(title || '예굼방 아케이드', {
    body: body || '새 알림이 있어요.', icon: '/icons/icon-192.png', data: { link: pushLink(message?.link) },
    ...(typeof message?.tag === 'string' && message.tag && { tag: message.tag, renotify: true }),
  }));
});

// After a hash change WindowClient.url can still refer to the initial page.
// Ask the app which tab is already there or safe to reuse. A sleeping or old
// app cannot hold up the user's click indefinitely.
function pushDestination(client, link) {
  return new Promise(resolve => {
    const { port1, port2 } = new MessageChannel();
    const done = status => {
      clearTimeout(timeout);
      port1.close();
      resolve({ client, status });
    };
    const timeout = setTimeout(() => done(null), 300);
    port1.onmessage = event => done(event.data);
    try { client.postMessage({ type: 'push-check', link }, [port2]); }
    catch { done(null); }
  });
}

async function openPush(link) {
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  const app = windows.filter(client => {
    const url = new URL(client.url);
    return client.frameType !== 'nested' && url.origin === self.location.origin && (url.pathname === '/' || url.pathname === '/index.html');
  });
  const replies = await Promise.all(app.map(client => pushDestination(client, link)));
  const existing = replies.find(reply => reply.status === 'here') ?? replies.find(reply => reply.status === 'idle');
  if (existing) {
    try {
      await existing.client.focus();
      if (existing.status === 'idle') existing.client.postMessage({ type: 'push-open', link });
      return;
    } catch { /* The tab closed while the notification was being tapped. */ }
  }
  await self.clients.openWindow(new URL('/' + link, self.location.origin).href);
}

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil(openPush(pushLink(event.notification.data?.link)));
});
