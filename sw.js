/* 알림을 받아 띄우고, 최근 30건의 제목과 시각만 이 휴대폰에 남긴다. */
"use strict";
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
let line = Promise.resolve(); // 알림이 한꺼번에 와도 기록이 겹쳐 지워지지 않게 차례로 적는다
async function keep(x) {
  const c = await caches.open("work-alert"), r = await c.match("log"), old = r ? await r.json() : [];
  await c.put("log", new Response(JSON.stringify([x, ...old].slice(0, 30))));
  for (const w of await self.clients.matchAll({ type: "window" })) w.postMessage("log");
}
self.addEventListener("push", e => {
  let d = {}; try { d = e.data.json(); } catch {}
  const title = d.t || "확인할 것이 있어요";
  line = line.then(() => self.registration.pushManager.getSubscription()).then(s => keep({ t: title, at: Date.now(), s: s ? s.endpoint.slice(-24) : "" })).catch(() => {});
  e.waitUntil(Promise.all([line, self.registration.showNotification(title, { body: d.b || "PC에서 확인해 주세요.", icon: "icon-192.png", badge: "badge.png", tag: d.g || "work", renotify: true, vibrate: [180, 80, 180], lang: "ko" })]));
});
self.addEventListener("notificationclick", e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(w => w.length ? w[0].focus() : self.clients.openWindow("./")));
});
