// 소식 초안이 오면 알림을 띄웁니다. 알림을 켠 관리자의 브라우저에만 설치됩니다. 화면을 저장하거나 바꾸지 않습니다.
self.addEventListener('push', (e) => {
  let x = {};
  try { x = e.data.json(); } catch { /* 읽을 수 없는 알림 */ }
  e.waitUntil(self.registration.showNotification(x.title || '새 알림', { body: x.body || '', icon: 'assets/icon-192.png', tag: 'yeeul-news', renotify: true, data: x.url || 'admin.html#news' }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  // 우리 홈페이지 주소만 엽니다.
  const url = new URL(e.notification.data, self.registration.scope), to = url.href.startsWith(self.registration.scope) ? url.href : self.registration.scope;
  e.waitUntil(self.clients.openWindow(to));
});
