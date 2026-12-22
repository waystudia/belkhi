// Only the pilot service worker imports this script. Never render remote text or links.
self.addEventListener('push', event => {
  event.waitUntil(self.registration.showNotification('Строй Болх', {
    tag:'belkhi-inbox', body:'У вас новое уведомление', renotify:false
  }));
});
self.addEventListener('notificationclick', event => {
  if (event.notification.tag !== 'belkhi-inbox') return;
  event.notification.close();
  event.waitUntil((async () => {
    const url = new URL('#notifications', self.registration.scope).href;
    const windows = await self.clients.matchAll({type:'window', includeUncontrolled:true});
    const inbox = windows.find(client => client.url === url);
    if (inbox) return inbox.focus();
    return self.clients.openWindow(url);
  })());
});
