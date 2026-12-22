// 휴대폰 알림만 맡는다. 화면은 저장하지 않아 늘 최신이 열린다.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("push", (e) => {
  const n = e.data ? e.data.json() : {};
  e.waitUntil(self.clients.matchAll({ type: "window" }).then((l) => {
    // 크롬은 어플을 보고 있을 때 알림을 생략해도 된다. 아이폰은 늘 띄워야 알림이 끊기지 않는다.
    if (l.some((c) => c.focused) && navigator.userAgent.includes("Chrome/")) return;
    return self.registration.showNotification(n.title || "정호커 업무 어플", { body: n.body, icon: "icon-192.png", badge: "icon-192.png", tag: n.url, renotify: !!n.url, data: n.url || "" });
  }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL("./#/" + e.notification.data, self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (l) => {
    if (!l[0]) return self.clients.openWindow(url);
    await l[0].focus();
    l[0].postMessage({ open: e.notification.data });
  }));
});
