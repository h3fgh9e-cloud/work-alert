/* 휴대폰과 태블릿에서 작업을 보고 지시하는 화면. 내용은 이 기기와 PC만 풀 수 있다.
   휴대폰: 아래 메뉴(현황·작업·대화·알림) → 목록 → 내용이 한 칸씩. 태블릿(820px 이상): 메뉴 · 목록 · 내용을 나란히. */
"use strict";
const VER = "28"; // 휴대폰 페이지를 올릴 때마다 올린다. index.html의 ?v= 도 같이 바꾼다
const $ = id => document.getElementById(id), show = (id, v) => { $(id).hidden = !v; };
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} } };
const el = (tag, o = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(o)) k === "class" ? e.className = v : /^(data-|aria-|role$)/.test(k) ? e.setAttribute(k, v) : e[k] = v; e.append(...kids.filter(k => k != null && k !== false && k !== "")); return e; };
const svg = d => { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"); s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true"); s.setAttribute("class", "go"); s.innerHTML = d; return s; };
const GO = '<path d="M9 5l7 7-7 7"/>';
const installed = matchMedia("(display-mode: standalone)").matches, android = /Android/.test(navigator.userAgent);
// 웨일, 삼성 인터넷, 앱 안 브라우저는 연결은 되어도 알림이 안 뜨는 일이 있어 크롬으로 보낸다
const other = android && /Whale|SamsungBrowser|KAKAOTALK|NAVER|EdgA|Firefox|OPR|; wv\)/i.test(navigator.userAgent);
const wideQ = matchMedia("(min-width: 820px)"), wide = () => wideQ.matches;

const hash = location.hash.slice(1);
if (/^B[\w-]{86}\.[\w-]{22}\.[\w-]{43}$/.test(hash)) { if (store.get("qr") !== hash) { store.set("qr", hash); store.set("link", hash); store.set("sub", null); store.set("ok", null); } history.replaceState(null, "", location.pathname); }
const full = store.get("link"), [pub, room, secret] = (full || "").split(".");

let reg = null, tab = "now", detail = null, S = null, T = null, J = null, jid = null, take = null, gateKey = "", timer = 0, skew = 0, busy = false, allDone = false, lastS = 0, lastT = 0, wline = "auto", TK = null;
const filt = { st: "all", lid: "", lname: "", q: "" };
const link = full && !other && !(android && installed) ? new Link(room, secret, () => { sync(); draw(); }) : null;
const NAME = { queued: "순서 대기", working: "작업 중", ask: "승인 필요", done: "결과 확인", stopped: "멈춤", shipped: "완료" }, RANK = ["ask", "done", "stopped", "working", "queued", "shipped"];
const rank = (x, y) => RANK.indexOf(x.status) - RANK.indexOf(y.status) || y.updated - x.updated;
const fail = e => { $("err").textContent = e ? e.message || String(e) : ""; show("err", !!e); if (e) setTimeout(() => { if ($("err").textContent === (e.message || String(e))) show("err", false); }, 7000); };
const clock = n => { if (Number.isFinite(n)) skew = n - Date.now() / 1000; }; // PC와 휴대폰 시계 차이
const secs = t => Math.max(0, Date.now() / 1000 + skew - t);
const ago = t => { const s = secs(t); return s < 60 ? "방금" : s < 3600 ? Math.floor(s / 60) + "분 전" : s < 86400 ? Math.floor(s / 3600) + "시간 전" : Math.floor(s / 86400) + "일 전"; };
const dur = t => { const m = Math.floor(secs(t) / 60); return m < 1 ? "방금 시작" : m < 60 ? m + "분째" : Math.floor(m / 60) + "시간 " + (m % 60) + "분째"; };
const hhmm = d => String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
const when = t => { if (!t) return ""; const d = new Date(t); return d.toDateString() === new Date().toDateString() ? hhmm(d) : `${d.getMonth() + 1}/${d.getDate()} ${hhmm(d)}`; };
const plain = s => (s || "").replace(/```[\s\S]*?(```|$)/g, " ").replace(/[*#`>|]/g, "").replace(/\s+/g, " ").trim();
/* PC와 닿지 않을 때의 이유. off: 업무 공장을 직접 끔, lost: 연결이 끊김(절전, 전원, 인터넷), 빈 값: 모름(예전 판으로 꺼짐) */
const offText = () => link.why === "off" ? ["업무 공장이 꺼져 있어요" + (link.at ? ` · ${when(link.at)}에 끔` : ""), "PC에서 바탕화면의 업무 공장 아이콘을 눌러 켜 주세요. 휴대폰에서는 켤 수 없어요."]
  : link.why === "lost" ? ["PC와 연결이 끊겼어요" + (link.at ? ` · ${when(link.at)}부터` : ""), "PC가 절전 중이거나 꺼졌거나, 인터넷이 끊겼을 수 있어요. 업무 공장은 켜져 있었으니 PC가 깨어나면 저절로 이어져요."]
  : ["PC와 연결되지 않았어요", "업무 공장이 꺼져 있거나 PC가 절전 중이에요. 업무 공장은 PC에서 켜야 해요."];
const phoneName = () => { const m = navigator.userAgent.match(/Android[^;]*;\s*([^;)]+)/); return m && m[1].trim() !== "K" ? m[1].trim() : android ? "갤럭시" : "이 기기"; };
async function readLog() { try { const r = await (await caches.open("work-alert")).match("log"); return r ? await r.json() : []; } catch { return []; } }

/* ---------- 연결과 알림 ---------- */
async function subscribe() {
  if (!("PushManager" in window) || !("Notification" in window)) return null;
  if (await Notification.requestPermission() !== "granted") return null;
  reg ??= await navigator.serviceWorker.ready;
  const old = await reg.pushManager.getSubscription();
  if (old && b64(old.options.applicationServerKey) !== pub) await old.unsubscribe();
  return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: unb64(pub) });
}
const subInfo = s => s ? { e: s.endpoint, p: b64(s.getKey("p256dh")), a: b64(s.getKey("auth")) } : {};
async function join(sub) {
  const first = !link.paired, k = first ? b64(crypto.getRandomValues(new Uint8Array(32))) : undefined, a = { name: phoneName(), k, ...subInfo(sub) };
  if (first) { // QR의 열쇠는 한 번만 쓴다. 여기서 만든 새 열쇠로 바꿔 둘만 아는 것으로 한다
    try { await link.ask("join", a, 25000); } catch (e) { if (!e.late) throw e; }
    await link.swap(k); await link.hello(); if (!link.paired) throw Error("연결하지 못했어요. QR을 다시 찍어 주세요."); store.set("link", [pub, room, k].join("."));
  } else await link.ask("join", a, 25000);
  store.set("sub", sub ? sub.endpoint : null); store.set("ok", "1"); link.paired = true; }
async function turnOn(b) {
  b.disabled = true; fail();
  try { let sub = null; try { sub = await subscribe(); } catch (e) { fail(Error("알림을 켜지 못했어요. 지시는 할 수 있어요.")); } await join(sub); } catch (e) { fail(e); }
  b.disabled = false; sync(); draw();
}
async function renew() { // 휴대폰이 알림 주소를 바꿨으면 PC에도 알린다
  if (!link.paired || !link.s || !reg || Notification.permission !== "granted" || renew.on) return; renew.on = true;
  try { const s = await reg.pushManager.getSubscription() || await subscribe(); if (s && s.endpoint !== store.get("sub")) await join(s); } catch {} renew.on = false; draw();
}

/* ---------- 받아 오기: 보고 있는 작업은 2초, 현황은 목록이 보일 때 3.5초(안 보이면 12초), VSCode 대화는 8초마다 ---------- */
async function sync() {
  clearTimeout(timer); if (!link || document.hidden) return;
  if (link.paired && link.s && !busy) {
    busy = true;
    try {
      if (detail === "job" && jid) { const id = jid, r = await link.ask("job", { id, rev: J?.id === id ? J.rev : -1, pk: J?.id === id ? J.pk : "" }); clock(r.now); if (id === jid && detail === "job") { if (r.same) J.doing = r.doing; else J = r; } }
      if (detail === "write" && take && TK?.id === take.id && Date.now() - TK.got > 6000) talkLoad(take.id);
      const list = wide() || !detail;
      if (list && tab === "talks" && Date.now() - lastT > 8000) { T = await link.ask("talks"); clock(T.now); lastT = Date.now(); }
      if (Date.now() - lastS > (list && tab !== "talks" ? 3000 : 12000)) { S = await link.ask("state"); clock(S.now); lastS = Date.now(); store.set("last", JSON.stringify({ ...S, seen: Date.now() })); }
    } catch (e) { if (/꺼 두었어요|찾지 못했어요/.test(e.message)) { fail(e); if (detail === "job") history.back(); } }
    busy = false; renew(); draw();
  }
  if (!detail) fresh();
  timer = setTimeout(sync, detail === "job" ? 2000 : 3500);
}

/* 새 판이 올라왔으면 목록만 볼 때 저절로 새로 고친다. 같은 판으로 두 번 고치지는 않는다 */
async function fresh() {
  if (fresh.t > Date.now() - 300000) return; fresh.t = Date.now();
  try { const m = (await (await fetch("app.js?check=" + Date.now(), { cache: "no-store" })).text()).match(/const VER = "(\w+)"/); if (m && m[1] !== VER && store.get("upd") !== m[1] && !detail) { store.set("upd", m[1]); location.reload(); } } catch {}
}

/* ---------- 그리기 ---------- */
function put(box, key, make) { if (box._k === key) return; box._k = key; box.replaceChildren(...make().filter(Boolean)); }
const cached = () => { try { return JSON.parse(store.get("last")); } catch { return null; } };
const list = () => S || (link.pc === false ? cached() : null);
const offBox = L => { const [h, p] = offText(); return el("div", { id: "off", class: link.why }, el("h2", { textContent: h }), el("p", { textContent: p }), L && !S ? el("p", { textContent: `아래는 ${when(L.seen)}에 마지막으로 본 내용이에요. 누르면 PC와 다시 이어진 뒤에 열려요.` }) : null); };
const waitBox = () => link.pc === false ? [offBox(null)] : [el("p", { class: "meta", textContent: "불러오는 중이에요." })];
const sec = (h, s) => el("div", { class: "sec" }, el("h2", { textContent: h }), s ? el("small", { textContent: s }) : null);
const inZone = (j, id, name) => j.lid ? j.lid === id : (j.line || "").includes(name);

async function draw() {
  const ready = !!link && (link.paired || link.paired === null && !!store.get("ok")), perm = "Notification" in window ? Notification.permission : "denied";
  const on = link?.pc && link.s;
  const conn = !link ? "아직 연결되지 않았어요" : link.pc === null ? "연결하는 중" : !link.pc ? offText()[0] : !ready ? "PC를 찾았어요" : "PC와 연결됨";
  show("setup", !ready); show("app", ready); $("sstate").textContent = conn;
  show("nokey", !full && !other && !(android && installed)); show("browser", other); show("remove", android && installed && !other); show("chrome", android);
  show("join", !!link && link.paired === false && !!link.s); show("expired", !!link && link.paired === false && !link.s);
  $("chrome").href = `intent://${location.host}${location.pathname}${full ? "#" + full : ""}#Intent;scheme=https;package=com.android.chrome;end`;
  if (!ready) return;
  $("app").classList.toggle("detail", !!detail);
  document.querySelectorAll("#nav [data-tab]").forEach(b => b.dataset.tab === tab ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current"));
  for (const t of ["now", "jobs", "talks", "log"]) show(t, tab === t);
  $("stitle").textContent = { now: "업무 현황", jobs: "작업", talks: "VSCode 대화", log: "받은 알림" }[tab];
  $("state").textContent = conn; $("state").className = on ? "on" : link.pc === false ? "off" : "";
  show("noalert", perm !== "granted" || !store.get("sub")); show("new", tab === "now" || tab === "jobs"); show("oldpc", !!on && !!S && !(S.api >= 28));
  const need = (list()?.jobs || []).filter(j => j.status === "ask" || j.status === "done").length; $("ncnt").textContent = need; show("ncnt", need > 0); $("ncnt").setAttribute("aria-label", `확인할 것 ${need}건`);
  show("upd", tab === "now" && !!S); if (S) $("upd").textContent = `${hhmm(new Date(lastS))}에 받아 온 내용이에요. 저절로 새로 받아요.`;
  if (tab === "now") drawNow(); else if (tab === "jobs") drawJobs(); else if (tab === "talks") drawTalks(); else await drawLog();
  // 내용 칸
  show("empty", !detail); show("jview", detail === "job"); show("wview", detail === "write"); const hot = detail === "write" && !!take && busyTalk(take); show("wfoot", detail === "write" && !hot); show("wbusy", hot); show("wmodes", !hot); show("wnote", detail === "write" && !!take && !hot); show("tload", detail === "write" && !!take);
  $("title").textContent = !detail ? "작업 내용" : detail === "write" ? (take ? take.name : "지시하기") : J?.title || "작업";
  if (detail === "job") drawJob(); else { for (const x of ["gate", "say", "jstop", "jship", "jfiles", "shipnote"]) show(x, false); const got = take && TK?.id === take.id ? ` · ${hhmm(new Date(TK.got))}에 불러옴` : ""; $("jstate").textContent = detail !== "write" || !take ? "" : link.pc === false ? offText()[0] : (LIVE[take.status] || LIVE.idle)[1] + got; $("jstate").className = detail === "write" && take ? (link.pc === false ? "off" : take.status === "busy" ? "on" : take.status === "waiting" ? "ask" : "") : ""; }
  $("mfoot").classList.toggle("none", ![...$("mfoot").children].some(c => !c.hidden));
  for (const b of ["wgo", "sgo"]) $(b).disabled = !on || !!draw.sending;
  placeTb();
}

/* 작업 카드: 제목, 상태 · 업무 · 시간, 그리고 지금 하는 일이나 마지막 답의 앞부분 */
function jobCard(j, big) {
  const st = j.question ? "답 필요" : NAME[j.status];
  const pv = j.status === "ask" ? (j.question ? "질문에 답해 주세요" : j.asks[0] || "") : j.status === "working" ? (j.now ? "지금: " + j.now : "") : j.status === "queued" ? "앞의 작업이 끝나면 시작해요" : plain(j.last);
  const t = j.status === "working" && j.started ? dur(j.started) : ago(j.updated);
  return el("button", { class: `card ${j.status}${big ? " big" : ""}${detail === "job" && j.id === jid ? " on" : ""}`, "data-job": j.id },
    el("span", { class: "dot" }), el("span", { class: "ct" }, el("b", { textContent: j.title }), el("span", { class: "mt" }, el("em", { textContent: st }), ` · ${j.line || ""} · ${t}`), pv ? el("span", { class: "pv", textContent: pv }) : null), svg(GO));
}
const jobsKey = a => JSON.stringify(a.map(j => [j.id, j.rev, j.status, j.now, j.started ? dur(j.started) : ago(j.updated), j.line, j.lid])) + (detail === "job" ? jid : "");

/* 현황: PC 모니터링 화면을 휴대폰 크기로. 숫자 줄 → 지금 볼 것 → 진행 중 → 업무 구역 → AI 한도 */
function drawNow() {
  const L = list(), off = link.pc === false; $("now").classList.toggle("stale", off && !S);
  if (!L) return put($("now"), "w" + off + link.why, waitBox);
  const a = L.jobs || [], n = s => a.filter(j => s.includes(j.status)).length;
  const see = a.filter(j => ["ask", "done", "stopped"].includes(j.status)).sort(rank), run = a.filter(j => ["working", "queued"].includes(j.status)).sort(rank);
  const kpi = (label, v, c, f) => el("button", { class: (v ? c : "zero"), "data-f": f, "aria-label": `${label} ${v}건 보기` }, el("b", { textContent: v }), el("span", { textContent: label }));
  put($("now"), off + link.why + jobsKey(a) + JSON.stringify([L.lines, L.lim]) + talksKey(L.talks || []), () => [
    off ? offBox(L) : null,
    el("div", { class: "kpi" }, kpi("가동", n(["working"]), "ok", "run"), kpi("대기", n(["queued"]), "", "run"), kpi("확인", n(["ask", "done"]), "wa", "see"), kpi("멈춤", n(["stopped"]), "bad", "see")),
    sec("지금 볼 것", see.length ? `${see.length}건` : ""),
    ...(see.length ? see.map(j => jobCard(j, true)) : [el("p", { class: "calm", textContent: "승인하거나 결과를 볼 작업이 없어요." })]),
    (L.talks || []).length ? sec("최근 VSCode 대화", "누르면 내용이 보여요") : null, ...(L.talks || []).map(talkCard),
    run.length ? sec("진행 중", `${run.length}건`) : null, ...run.map(j => jobCard(j)),
    (L.lines || []).length ? sec("업무 구역", "누르면 그 구역 작업만 보여요") : null, zones(L), ...lims(L)]);
}
function zones(L) {
  if (!(L.lines || []).length) return null;
  return el("div", { class: "zones" }, ...L.lines.map(([id, name]) => {
    const js = (L.jobs || []).filter(j => inZone(j, id, name)), c = s => js.filter(j => s.includes(j.status)).length, w = c(["working"]), q = c(["queued"]), k = c(["ask", "done"]);
    const txt = [w && `가동 ${w}`, q && `대기 ${q}`, k && `확인 ${k}`].filter(Boolean).join(" · ") || "일 없음";
    return el("div", { class: "zone " + (k ? "done" : w ? "working" : "") }, el("button", { "data-lid": id, "data-lname": name }, el("span", { class: "dot" }), el("span", { class: "zn", textContent: name }), el("span", { class: "zs " + (k ? "wa" : w ? "ok" : ""), textContent: txt })), el("button", { class: "sub zgo", "data-wline": id, "aria-label": `${name}에 지시하기`, textContent: "지시" }));
  }));
}
function lims(L) {
  const m = L.lim; if (!m || [m.c5, m.c7, m.g5, m.g7].every(v => v == null)) return [];
  const bar = (n, v) => { const i = el("i"); i.style.width = Math.min(100, v || 0) + "%"; return el("div", { class: v >= 88 ? "hot" : "" }, el("small", { textContent: n }), el("u", {}, i), el("b", { textContent: v == null ? "–" : v + "%" })); };
  return [sec("AI 한도", "지금까지 쓴 양"), el("div", { class: "lim" }, el("span", { textContent: "Claude" }), bar("5시간", m.c5), bar("7일", m.c7), el("span", { textContent: "제미나이" }), bar("5시간", m.g5), bar("7일", m.g7))];
}

/* 작업: 상태 거르기, 업무 구역 거르기, 찾기. 끝난 작업은 처음에 3건만 */
const FILT = [["all", "전체"], ["see", "확인할 것"], ["run", "진행 중"], ["end", "끝남"]], FS = { see: ["ask", "done", "stopped"], run: ["working", "queued"], end: ["shipped"] };
const GROUPS = [["확인할 것", FS.see], ["진행 중", FS.run], ["끝난 작업", FS.end]];
function drawJobs() {
  const L = list(), off = link.pc === false, all = L?.jobs || [], q = filt.q.trim().toLowerCase(); $("jobs").classList.toggle("stale", off && !S);
  put($("fchips"), JSON.stringify([filt.st, filt.lname, all.map(j => j.status)]), () => [...FILT.map(([k, n]) => el("button", { "data-f": k, "aria-pressed": String(filt.st === k), textContent: `${n} ${k === "all" ? all.length : all.filter(j => FS[k].includes(j.status)).length}` })), filt.lid ? el("button", { "data-lid": "", "aria-pressed": "true", "aria-label": `${filt.lname} 거르기 풀기`, textContent: `${filt.lname} · 풀기` }) : null]);
  if (!L) return put($("jlist"), "w" + off + link.why, waitBox);
  let a = [...all].sort(rank);
  if (filt.st !== "all") a = a.filter(j => FS[filt.st].includes(j.status));
  if (filt.lid) a = a.filter(j => inZone(j, filt.lid, filt.lname));
  if (q) a = a.filter(j => `${j.title} ${j.line} ${j.folder || ""}`.toLowerCase().includes(q));
  const some = filt.st !== "all" || filt.lid || q;
  const groups = () => GROUPS.flatMap(([name, st]) => { const g = a.filter(j => st.includes(j.status)); if (!g.length) return []; const cut = st === FS.end && !allDone && !some && g.length > 3; return [el("h2", { class: "grp", textContent: `${name} ${g.length}` }), ...(cut ? g.slice(0, 3) : g).map(j => jobCard(j)), cut ? el("button", { class: "sub more", "data-more": "1", textContent: `끝난 작업 ${g.length - 3}건 더 보기` }) : null]; });
  put($("jlist"), off + link.why + allDone + JSON.stringify(filt) + jobsKey(a), () => [off ? offBox(L) : null, ...(a.length ? groups() : [el("p", { class: "calm", textContent: some ? "조건에 맞는 작업이 없어요." : "아직 작업이 없어요. 지시하기를 눌러 시켜 보세요." })])]);
}

const LIVE = { busy: ["working", "VSCode에서 작업 중"], waiting: ["ask", "VSCode에서 답 기다림"], idle: ["queued", "열려 있음"], "": ["shipped", "닫힘"] };
const busyTalk = t => t.status === "busy" || t.status === "waiting";
const talksKey = a => JSON.stringify(a.map(t => [t.id, t.status, t.name, ago(t.at), t.last])) + (take?.id || "");
function talkCard(t) {
  const [c, n] = LIVE[t.status] || LIVE.idle, pv = plain(t.last);
  return el("button", { class: "card " + c + (take?.id === t.id ? " on" : ""), "data-talk": t.id }, el("span", { class: "dot" }), el("span", { class: "ct" }, el("b", { textContent: t.name }), el("span", { class: "mt" }, el("em", { textContent: n }), " · " + ago(t.at)), pv ? el("span", { class: "pv", textContent: pv }) : null), svg(GO));
}
function drawTalks() {
  if (!T) return put($("talks"), "w" + link.pc + link.why, waitBox);
  const by = {}; for (const t of T.talks) (by[t.folder] ??= []).push(t);
  put($("talks"), talksKey(T.talks), () => [el("p", { class: "meta", textContent: "누르면 지금까지의 대화가 보여요. 작업 중인 대화도 볼 수 있고, 끝나면 이어서 시킬 수 있어요. VSCode에서 닫힌 대화는 같은 대화에, 열려 있는 대화는 복사본으로 이어져요." }),
    ...Object.entries(by).flatMap(([f, ts]) => [el("h2", { class: "grp", textContent: f.replace(/^VSCode 작업 - /, "") }), ...ts.map(talkCard)])]);
}
const ver = () => el("p", { class: "meta ver", textContent: `화면 판 ${VER} · 새 판이 나오면 저절로 바뀌어요` });
async function drawLog() {
  const a = await readLog(); put($("log"), JSON.stringify(a.map(x => x.at)), () => a.length ? a.map(x => el("div", { class: "line" }, el("span", { textContent: x.t }), el("time", { textContent: when(x.at) }))).concat(ver()) : [el("p", { class: "calm", textContent: "아직 받은 알림이 없어요." }), ver()]);
}

/* 답변 글: 굵은 글씨, 목록, 코드 칸만 꾸민다. 글은 모두 글자로만 넣는다 */
function rich(t) {
  const out = []; let code = null;
  const line = s => { const p = []; for (const x of s.split(/(\*\*.+?\*\*|`[^`]+`)/)) p.push(/^\*\*.+\*\*$/.test(x) ? el("b", { textContent: x.slice(2, -2) }) : /^`.+`$/.test(x) ? el("code", { textContent: x.slice(1, -1) }) : x); return p; };
  for (const s of t.replace(/\r/g, "").split("\n")) {
    if (/^\s*```/.test(s)) { if (code) { const txt = code.join("\n"); out.push(el("div", { class: "code" }, el("pre", { textContent: txt }), el("button", { type: "button", class: "sub", "data-copy": "1", textContent: "복사" }))); code = null; } else code = []; continue; }
    if (code) { code.push(s); continue; }
    if (!s.trim() || /^\s*(-{3,}|\|[\s:|-]+\|)\s*$/.test(s)) continue;
    const h = s.match(/^#{1,6}\s+(.*)/), li = s.match(/^\s*(?:[-*]|(\d+\.))\s+(.*)/), tr = s.match(/^\s*\|(.*)\|\s*$/);
    out.push(h ? el("h3", {}, ...line(h[1])) : li ? el("p", { class: "li" }, (li[1] || "•") + " ", ...line(li[2])) : tr ? el("p", { class: "tr" }, ...line(tr[1].split("|").map(c => c.trim()).join("  ·  "))) : el("p", {}, ...line(s)));
  }
  if (code) out.push(el("pre", { textContent: code.join("\n") }));
  return out;
}
function said(t) { const i = t.lastIndexOf("\n\n첨부 파일:\n"); return i < 0 ? t : t.slice(0, i) + "\n\n첨부: " + t.slice(i + 10).split("\n").filter(Boolean).map(f => f.split(/[\\/]/).pop()).join(", "); }
/* 기록 한 묶음을 그린다. 작업 과정(도구 사용)은 건수만 보인다 */
function logKids(log, more) {
  const kids = []; let n = 0; const steps = () => { if (n) kids.push(el("p", { class: "steps", textContent: `작업 과정 ${n}건` })); n = 0; };
  if (more) kids.push(el("p", { class: "steps", textContent: more === true ? "앞의 기록은 길어서 PC에서 봐 주세요" : `앞의 기록 ${more}건은 길어서 PC에서 봐 주세요` }));
  for (const e of log) { if (e.k === "tool") { n++; continue; } steps(); kids.push(e.k === "text" ? el("div", { class: "say ai" }, ...rich(e.x)) : el("div", { class: "say " + e.k, textContent: said(e.x) + (e.w ? "\n(지금 하는 일이 끝나면 이어서 해요)" : "") })); } steps();
  return kids;
}
const M = () => $("mscroll"), toTop = e => { M().scrollTop += e.getBoundingClientRect().top - M().getBoundingClientRect().top - 12; };
function drawJob() {
  const ok = J && J.id === jid, L = $("jlog");
  const st = ok ? (J.pending[0]?.questions ? "답 필요" : NAME[J.status]) + (J.status === "working" && J.doing ? " · " + J.doing : "") : "불러오는 중";
  $("jstate").textContent = link.pc === false ? offText()[0] : st; $("jstate").className = link.pc === false ? "off" : ok && J.pending.length ? "ask" : ok && J.status === "working" ? "on" : "";
  if (!ok) { put(L, "wait", () => [el("p", { class: "meta", textContent: "불러오는 중이에요." })]); $("jplace").textContent = ""; for (const x of ["gate", "say", "jstop", "jship", "jfiles", "shipnote"]) show(x, false); return; }
  $("jplace").textContent = [J.place, J.started ? `${when(J.started * 1000)} 시작` : "", J.status === "working" && J.started ? dur(J.started) : ""].filter(Boolean).join(" · ");
  const key = J.id + ":" + J.rev + ":" + J.pk;
  if (L._k !== key) {
    const m = M(), same = L._k?.startsWith(J.id + ":"), low = m.scrollTop + m.clientHeight > m.scrollHeight - 160;
    L.replaceChildren(...logKids(J.log, J.more)); L._k = key;
    const last = [...L.querySelectorAll(".say.ai")].pop(); if (last && (J.status === "done" || J.status === "shipped")) last.classList.add("last");
    if (!same || low) requestAnimationFrame(() => { J?.status === "done" && last ? toTop(last) : m.scrollTop = m.scrollHeight; });
  }
  show("jfiles", J.files.length > 0); $("jfiles").textContent = "만든 파일(PC에 있어요): " + J.files.join(", ");
  const run = ["working", "ask", "queued"].includes(J.status); show("jstop", run); show("jship", J.status === "done" || J.status === "stopped"); show("shipnote", J.status === "done"); $("jship").textContent = J.status === "done" ? "완료 처리" : "그만두기";
  const p = J.pending[0], gk = p ? p.rid : ""; show("gate", !!p); show("say", !p); if (gk === gateKey) return; gateKey = gk; if (!p) return;
  const G = $("gate");
  if (p.questions) G.replaceChildren(el("h2", { textContent: "질문에 답해 주세요" }), ...p.questions.map((q, i) => el("fieldset", { "data-q": i }, el("legend", { textContent: q.question }), ...q.options.map(o => el("label", { class: "opt" }, el("input", { type: q.multiSelect ? "checkbox" : "radio", name: "q" + i, value: o.label }), el("span", {}, el("b", { textContent: o.label }), o.description ? el("small", { textContent: o.description }) : null))), el("input", { type: "text", placeholder: "직접 답하기", "aria-label": "직접 답하기" }))), el("button", { "data-ans": "allow", textContent: "답 보내기" }));
  else {
    const size = p.parts.reduce((n, [, x]) => n + (x || "").length, 0);
    G.replaceChildren(...[el("h2", { textContent: p.what }), p.path ? el("p", { class: "path", textContent: p.path }) : null,
      p.parts.length ? el("details", { open: size < 300 }, el("summary", { textContent: "무엇을 하는지 보기" }), ...p.parts.flatMap(([t, x, c]) => [el("p", { class: "meta", textContent: t + (c ? " (길어서 앞부분만 보여요. 전체는 PC에서 확인하세요)" : "") }), el("pre", { textContent: x })])) : null,
      J.waits > 1 ? el("p", { class: "meta", textContent: `이 다음에 ${J.waits - 1}건이 더 있어요.` }) : null,
      el("input", { type: "text", id: "why", placeholder: "거절한다면 이유 (선택)", "aria-label": "거절 이유" }),
      el("div", { class: "row" }, el("button", { class: "no", "data-ans": "deny", textContent: "거절" }), el("button", { "data-ans": "allow", textContent: "승인" })),
      el("button", { class: "sub", "data-ans": "auto", textContent: "이 작업은 앞으로 알아서 진행" }),
      p.always ? el("button", { class: "sub", "data-ans": "always", textContent: p.edits ? "이 작업의 파일 수정은 모두 승인" : "이 작업에서 같은 일은 계속 승인" }) : null].filter(Boolean));
  }
  G.scrollTop = 0;
}

/* ---------- 움직이기: 목록 ↔ 내용. 뒤로 가기는 내용을 닫는다 ---------- */
function openDetail(kind) { if (!detail) history.pushState({ d: 1 }, ""); detail = kind; M().scrollTop = 0; show("tobottom", false); draw(); sync(); }
function closeDetail() { detail = null; jid = null; take = null; J = null; show("tobottom", false); draw(); sync(); }
addEventListener("popstate", () => { if (detail) closeDetail(); });
function openJob(id) { jid = id; J = null; gateKey = ""; $("jlog")._k = ""; $("stext").value = ""; grow($("stext")); openDetail("job"); }
async function send(op, a, then) { if (draw.sending) return; draw.sending = true; fail(); draw(); try { const r = await link.ask(op, a, 30000); draw.sending = false; then?.(r); } catch (e) { draw.sending = false; fail(e); } sync(); draw(); }
/* 아래에 붙은 입력 칸은 적는 만큼 늘어난다 */
const grow = t => { t.style.height = ""; if (t.closest(".dock")) t.style.height = Math.min(t.scrollHeight + 2, innerHeight * 0.38) + "px"; };
const placeTb = () => { $("tobottom").style.bottom = ($("mfoot").offsetHeight + 14) + "px"; };
M().addEventListener("scroll", () => { const m = M(); show("tobottom", (detail === "job" || detail === "write" && !!take) && m.scrollTop + m.clientHeight < m.scrollHeight - 700); placeTb(); }, { passive: true });
$("tobottom").onclick = () => M().scrollTo({ top: M().scrollHeight, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });

const MODEHELP = { auto: "위험한 일만 물어보고 나머지는 알아서 진행해요.", edits: "파일 고치기는 알아서 하고, 명령 실행은 물어봐요.", ask: "하는 일마다 승인을 물어봐요." };
const mode = () => document.querySelector("#wmode input:checked")?.value || "auto";
const lineInfo = id => (S?.lines || []).find(l => l[0] === id);
function compose(t, line) {
  take = t; TK = null; wline = line || "auto"; const W = $("wtext");
  show("wlog", !!t); $("wlog").replaceChildren(); if (t) talkLoad(t.id);
  show("wlines", !t); show("wtbox", !t); t ? $("wfoot").prepend(W) : $("wtbox").append(W);
  W.rows = t ? 1 : 7; W.setAttribute("aria-label", t ? "이어서 할 일" : "할 일");
  const m = ["auto", "edits", "ask"].includes(store.get("mode")) ? store.get("mode") : "auto"; document.querySelector(`#wmode input[value="${m}"]`).checked = true; $("wmodehelp").textContent = MODEHELP[m];
  W.value = store.get("draft" + (t?.id || "")) || ""; $("wgo").textContent = t ? "보내기" : "작업 시작"; $("wnote").textContent = t ? `‘${t.name}’ 대화를 이어서 해요. 아래에 적어 보내면 돼요.` : ""; 
  $("wchips").replaceChildren(...[["auto", "알아서 골라 줘"], ...(S?.lines || []).map(l => [l[0], l[1]])].map(([v, n]) => el("label", {}, el("input", { type: "radio", name: "wline", value: v, checked: v === wline }), n)));
  $("wdir").replaceChildren(...(S?.folders || []).map(([v, n]) => el("option", { value: v, textContent: n }))); lineSet();
  openDetail("write"); grow(W);
}
function lineSet() { show("wdirs", wline === "vs" && $("wdir").options.length > 0); if (!take) $("wtext").placeholder = lineInfo(wline)?.[2] || "말하듯이 적어 주세요"; else $("wtext").placeholder = "이어서 할 일"; }
/* VSCode 대화 내용. 처음 열 때, 6초마다, 그리고 새로 불러오기를 누를 때 받는다. 달라진 것이 없으면 PC가 상태만 알려 준다 */
async function talkLoad(id, hand) {
  if (talkLoad.on === id) return; talkLoad.on = id;
  const W = $("wlog"), b = $("tload"), first = TK?.id !== id; if (first) W.replaceChildren(el("p", { class: "meta", textContent: "지금까지의 대화를 불러오는 중이에요." }));
  if (first || hand) { b.disabled = true; b.textContent = "불러오는 중"; }
  try {
    const r = await link.ask("talk", { id, at: first ? 0 : TK.at }, 30000); if (take?.id !== id) return;
    clock(r.now); if (r.status != null) take = { ...take, status: r.status };
    if (!r.same) {
      const m = M(), low = m.scrollTop + m.clientHeight > m.scrollHeight - 160;
      W.replaceChildren(...logKids(r.log, r.more));
      if (first || hand || low) requestAnimationFrame(() => { const last = [...W.querySelectorAll(".say.ai")].pop(); last && !busyTalk(take || {}) ? toTop(last) : m.scrollTop = m.scrollHeight; });
    }
    TK = { id, at: r.same ? TK.at : r.at || 0, got: Date.now() };
    const all = [...W.querySelectorAll(".say.ai")]; all.forEach((x, i) => x.classList.toggle("last", i === all.length - 1 && !busyTalk(take)));
  } catch (e) {
    if (take?.id !== id) return; const why = /할 수 없는 일/.test(e.message) ? "PC의 업무 공장이 예전 판이라 대화 내용을 보내지 못해요. PC에서 창을 닫고 바탕화면 아이콘으로 다시 열어 주세요." : "대화 내용을 불러오지 못했어요. " + e.message;
    if (first) W.replaceChildren(el("p", { class: "calm", textContent: why })); else if (hand) fail(Error(why));
  } finally { if (talkLoad.on === id) { talkLoad.on = null; b.disabled = false; b.textContent = "새로 불러오기"; } draw(); }
}

/* ---------- 누르기 ---------- */
$("wmode").onchange = e => { store.set("mode", e.target.value); $("wmodehelp").textContent = MODEHELP[e.target.value]; };
$("wchips").onchange = e => { wline = e.target.value; lineSet(); };
$("on").onclick = () => turnOn($("on")); $("alerton").onclick = () => Notification.permission === "denied" ? fail(Error("크롬 주소창 왼쪽의 아이콘 → 권한 → 알림에서 허용해 주세요.")) : turnOn($("alerton"));
$("copyurl").onclick = async () => { const b = $("copyurl"); try { await navigator.clipboard.writeText(location.origin + location.pathname + (full ? "#" + full : "")); b.textContent = "복사했어요"; } catch { b.textContent = "복사하지 못했어요"; } setTimeout(() => { b.textContent = "주소 복사"; }, 2000); };
$("tload").onclick = () => take && talkLoad(take.id, true);
$("gate").oninput = () => fail();
$("back").onclick = () => history.back(); $("new").onclick = $("new2").onclick = () => compose(null);
$("q").oninput = () => { filt.q = $("q").value; drawJobs(); };
$("wtext").oninput = () => { store.set("draft" + (take?.id || ""), $("wtext").value || null); grow($("wtext")); placeTb(); }; $("stext").oninput = () => { grow($("stext")); placeTb(); };
$("wgo").onclick = () => { const text = $("wtext").value.trim(), k = "draft" + (take?.id || ""); if (!text) return fail(Error(take ? "이어서 할 일을 적어 주세요." : "할 일을 적어 주세요.")); const done = r => { store.set(k, null); if (detail === "write") openJob(r.id); };
  take ? send("take", { id: take.id, text, mode: mode() }, done) : send("new", { line: wline, mode: mode(), text, ...(!$("wdirs").hidden && { folder: $("wdir").value }) }, done); };
$("say").onsubmit = e => { e.preventDefault(); const text = $("stext").value.trim(); if (!text) return fail(Error("보낼 내용을 적어 주세요.")); send("say", { id: jid, text }, () => { $("stext").value = ""; grow($("stext")); }); };
$("jstop").onclick = () => { const b = $("jstop"); if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = "정말 멈추기"; setTimeout(() => { delete b.dataset.sure; b.textContent = "멈추기"; }, 4000); return; } send("stop", { id: jid }); };
$("jship").onclick = () => send("ship", { id: jid }, () => history.back());
document.addEventListener("click", async e => {
  const b = e.target.closest("button"); if (!b) return; const d = b.dataset;
  if (d.tab) { tab = d.tab; $("sscroll").scrollTop = 0; draw(); return sync(); }
  if (d.job) return openJob(d.job);
  if (d.f) { filt.st = d.f; if (!b.closest("#fchips")) { filt.lid = ""; filt.lname = ""; tab = "jobs"; $("sscroll").scrollTop = 0; } draw(); return; }
  if ("lid" in d) { filt.lid = d.lid; filt.lname = d.lname || ""; if (d.lid) { filt.st = "all"; tab = "jobs"; $("sscroll").scrollTop = 0; } draw(); return; }
  if (d.wline) return compose(null, d.wline);
  if (d.more) { allDone = true; return drawJobs(); }
  if (d.talk) { const t = [...(tab === "talks" ? T?.talks || [] : []), ...(list()?.talks || []), ...(T?.talks || [])].find(t => t.id === d.talk); return t && compose(t); }
  if (d.copy) { try { await navigator.clipboard.writeText(b.previousSibling.textContent); b.textContent = "복사했어요"; } catch { b.textContent = "길게 눌러 복사하세요"; } return; }
  if (d.ans) {
    const p = J?.pending[0]; if (!p) return; const a = { id: jid, rid: p.rid, action: d.ans };
    if (p.questions) { a.answers = {}; for (const f of $("gate").querySelectorAll("[data-q]")) { const own = f.querySelector("[type=text]").value.trim(), v = [...f.querySelectorAll(":checked")].map(x => x.value); if (own) v.push(own); if (!v.length) return fail(Error("답하지 않은 질문이 있어요.")); a.answers[p.questions[f.dataset.q].question] = v.join(", "); } }
    else if (d.ans === "deny") a.message = $("why").value;
    return send("answer", a);
  }
});
wideQ.addEventListener("change", () => draw());
addEventListener("beforeinstallprompt", e => e.preventDefault()); // 설치하면 기본 브라우저가 대신 열려 알림이 끊길 수 있다
document.addEventListener("visibilitychange", () => { if (!link) return; if (document.hidden) { clearTimeout(timer); link.close(); } else { link.open(); draw(); } });
if ("serviceWorker" in navigator) { navigator.serviceWorker.addEventListener("message", draw); navigator.serviceWorker.register("sw.js").then(() => navigator.serviceWorker.ready).then(r => { reg = r; draw(); }).catch(() => {}); }
link?.open(); draw();
