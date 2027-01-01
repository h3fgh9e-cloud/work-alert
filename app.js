/* PC가 보낸 알림을 받는 페이지. 이 페이지에는 서버가 없고, 연결 코드는 이 휴대폰 안에서만 만들어진다. */
"use strict";
const $ = id => document.getElementById(id), show = (id, v) => { $(id).hidden = !v; };
const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64 = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} } };
const installed = matchMedia("(display-mode: standalone)").matches;
// 웨일, 삼성 인터넷, 앱 안 브라우저는 연결은 되어도 알림이 안 뜨는 일이 있어 크롬으로 보낸다
const android = /Android/.test(navigator.userAgent), other = android && /Whale|SamsungBrowser|KAKAOTALK|NAVER|EdgA|Firefox|OPR|; wv\)/i.test(navigator.userAgent);
let reg = null, offer = null, codeOpen = false;

const hash = location.hash.slice(1);
if (/^B[\w-]{86}$/.test(hash)) { if (store.get("key") !== hash) { store.set("key", hash); store.set("linked", ""); } history.replaceState(null, "", location.pathname); }
const key = () => store.get("key");
const fail = e => { $("err").textContent = e ? "잘 되지 않았어요. 인터넷 연결을 확인하고 다시 눌러 주세요. (" + (e.message || e) + ")" : ""; show("err", !!e); };

async function readLog() { try { const r = await (await caches.open("work-alert")).match("log"); return r ? await r.json() : []; } catch { return []; } }
function when(t) { const d = new Date(t), h = String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"); return d.toDateString() === new Date().toDateString() ? h : `${d.getMonth() + 1}/${d.getDate()} ${h}`; }
function phoneName() { const m = navigator.userAgent.match(/Android[^;]*;\s*([^;)]+)/); return m && m[1].trim() !== "K" ? m[1].trim() : /Android/.test(navigator.userAgent) ? "갤럭시" : "이 기기"; }

async function draw() {
  const can = !other && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  const perm = can ? Notification.permission : "", log = await readLog();
  const sub = reg && perm === "granted" ? await reg.pushManager.getSubscription() : null;
  const mine = sub && key() && b64(sub.options.applicationServerKey) === key(), linked = mine && (store.get("linked") === sub.endpoint || log.length > 0);
  show("browser", !can); show("chrome", android);
  $("chrome").href = `intent://${location.host}${location.pathname}${key() ? "#" + key() : ""}#Intent;scheme=https;package=com.android.chrome;end`;
  show("nokey", can && !key());
  show("install", can && !!key() && !installed && !linked); show("add", !!offer); show("how", !offer);
  show("ask", can && !!key() && perm !== "denied" && !mine); show("denied", can && perm === "denied");
  show("code", !!mine && (!linked || codeOpen)); show("again", !!linked && !codeOpen);
  if (mine) $("text").value = "WA1." + b64(new TextEncoder().encode(JSON.stringify({ e: sub.endpoint, p: b64(sub.getKey("p256dh")), a: b64(sub.getKey("auth")), n: phoneName(), k: key().slice(0, 12) })));
  show("share", !!navigator.share);
  $("state").textContent = linked ? "알림을 받고 있어요" : mine ? "코드를 PC에 붙여넣으면 끝나요" : "아직 연결되지 않았어요"; $("state").classList.toggle("on", !!linked);
  show("list", log.length > 0);
  $("log").replaceChildren(...log.map(x => { const li = document.createElement("li"), s = document.createElement("span"), t = document.createElement("time"); s.textContent = x.t; t.textContent = when(x.at); li.append(s, t); return li; }));
  if (linked) store.set("linked", sub.endpoint);
}

async function turnOn() {
  $("on").disabled = true; fail();
  try {
    if (await Notification.requestPermission() === "granted") {
      const old = await reg.pushManager.getSubscription();
      if (old && b64(old.options.applicationServerKey) !== key()) await old.unsubscribe();
      await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: unb64(key()) });
    }
  } catch (e) { fail(e); }
  $("on").disabled = false; draw();
}
async function copy(b, text, label) { try { await navigator.clipboard.writeText(text); b.textContent = "복사했어요"; } catch { $("text").select(); b.textContent = "길게 눌러 복사하세요"; } setTimeout(() => { b.textContent = label; }, 2000); }

$("on").onclick = turnOn;
$("copy").onclick = () => copy($("copy"), $("text").value, "복사");
$("copyurl").onclick = () => copy($("copyurl"), location.href.split("#")[0] + (key() ? "#" + key() : ""), "주소 복사");
$("share").onclick = () => navigator.share({ text: $("text").value }).catch(() => {});
$("again").onclick = () => { codeOpen = true; draw(); };
$("add").onclick = async () => { const o = offer; offer = null; o.prompt(); await o.userChoice; draw(); };
addEventListener("beforeinstallprompt", e => { e.preventDefault(); offer = e; draw(); });
addEventListener("appinstalled", draw);
document.addEventListener("visibilitychange", () => { if (!document.hidden) draw(); });
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.addEventListener("message", draw);
  navigator.serviceWorker.register("sw.js").then(() => navigator.serviceWorker.ready).then(r => { reg = r; draw(); }).catch(fail);
}
draw();
