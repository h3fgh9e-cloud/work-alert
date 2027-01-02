/* 휴대폰에서 작업을 보고 지시하는 화면. 내용은 이 휴대폰과 PC만 풀 수 있다. */
"use strict";
const VER = "26"; // 휴대폰 페이지를 올릴 때마다 올린다. index.html의 ?v= 도 같이 바꾼다
const $ = id => document.getElementById(id), show = (id, v) => { $(id).hidden = !v; };
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} } };
const el = (tag, o = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(o)) k === "class" ? e.className = v : k.startsWith("data-") || k === "aria-label" || k === "aria-selected" ? e.setAttribute(k, v) : e[k] = v; e.append(...kids.filter(k => k != null)); return e; };
const installed = matchMedia("(display-mode: standalone)").matches, android = /Android/.test(navigator.userAgent);
// 웨일, 삼성 인터넷, 앱 안 브라우저는 연결은 되어도 알림이 안 뜨는 일이 있어 크롬으로 보낸다
const other = android && /Whale|SamsungBrowser|KAKAOTALK|NAVER|EdgA|Firefox|OPR|; wv\)/i.test(navigator.userAgent);

const hash = location.hash.slice(1);
if (/^B[\w-]{86}\.[\w-]{22}\.[\w-]{43}$/.test(hash)) { if (store.get("qr") !== hash) { store.set("qr", hash); store.set("link", hash); store.set("sub", null); store.set("ok", null); } history.replaceState(null, "", location.pathname); }
const full = store.get("link"), [pub, room, secret] = (full || "").split(".");

let reg = null, view = "home", tab = "jobs", S = null, T = null, J = null, jid = null, take = null, gateKey = "", timer = 0, skew = 0, busy = false, allDone = false;
const link = full && !other && !(android && installed) ? new Link(room, secret, () => { sync(); draw(); }) : null;
const NAME = { queued: "순서 대기", working: "작업 중", ask: "승인 필요", done: "결과 확인", stopped: "멈춤", shipped: "완료" }, RANK = ["ask", "done", "stopped", "working", "queued", "shipped"];
const fail = e => { $("err").textContent = e ? e.message || String(e) : ""; show("err", !!e); if (e) setTimeout(() => { if ($("err").textContent === (e.message || String(e))) show("err", false); }, 7000); };
const ago = t => { const s = Math.max(0, Date.now() / 1000 + skew - t); return s < 60 ? "방금" : s < 3600 ? Math.floor(s / 60) + "분 전" : s < 86400 ? Math.floor(s / 3600) + "시간 전" : Math.floor(s / 86400) + "일 전"; };
const when = t => { if (!t) return ""; const d = new Date(t), h = String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"); return d.toDateString() === new Date().toDateString() ? h : `${d.getMonth() + 1}/${d.getDate()} ${h}`; };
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

/* ---------- 받아 오기 ---------- */
async function sync() {
  clearTimeout(timer); if (!link || document.hidden) return;
  if (link.paired && link.s && !busy) {
    busy = true;
    try {
      if (view === "job" && jid) { const id = jid, r = await link.ask("job", { id, rev: J?.id === id ? J.rev : -1, pk: J?.id === id ? J.pk : "" }); skew = r.now - Date.now() / 1000; if (id === jid) { if (r.same) J.doing = r.doing; else J = r; } }
      else if (view === "home" && tab === "talks") { T = await link.ask("talks"); skew = T.now - Date.now() / 1000; }
      else if (view !== "job") { S = await link.ask("state"); skew = S.now - Date.now() / 1000; store.set("last", JSON.stringify({ ...S, seen: Date.now() })); }
    } catch (e) { if (/꺼 두었어요|찾지 못했어요/.test(e.message)) { fail(e); if (view === "job") go("home"); } }
    busy = false; renew(); draw();
  }
  if (view === "home") fresh();
  timer = setTimeout(sync, view === "job" ? 2000 : view === "home" && tab === "talks" ? 8000 : 3500);
}

/* 새 판이 올라왔으면 목록 화면에 있을 때 저절로 새로 고친다. 같은 판으로 두 번 고치지는 않는다 */
async function fresh() {
  if (fresh.t > Date.now() - 300000) return; fresh.t = Date.now();
  try { const m = (await (await fetch("app.js?check=" + Date.now(), { cache: "no-store" })).text()).match(/const VER = "(\w+)"/); if (m && m[1] !== VER && store.get("upd") !== m[1] && view === "home") { store.set("upd", m[1]); location.reload(); } } catch {}
}

/* ---------- 그리기 ---------- */
function put(box, key, make) { if (box._k === key) return; box._k = key; box.replaceChildren(...make()); }
async function draw() {
  const ready = !!link && (link.paired || link.paired === null && !!store.get("ok")), perm = "Notification" in window ? Notification.permission : "denied";
  show("setup", !ready); for (const v of ["home", "write", "job"]) show(v, ready && view === v); show("back", ready && view !== "home");
  show("nokey", !full && !other && !(android && installed)); show("browser", other); show("remove", android && installed && !other); show("chrome", android);
  show("join", !!link && link.paired === false && !!link.s); show("expired", !!link && link.paired === false && !link.s);
  $("chrome").href = `intent://${location.host}${location.pathname}${full ? "#" + full : ""}#Intent;scheme=https;package=com.android.chrome;end`;
  $("title").textContent = !ready || view === "home" ? "업무 알림" : view === "write" ? (take ? "이어서 하기" : "지시하기") : J?.title || "작업";
  const on = link?.pc && link.s; $("state").textContent = !link ? "아직 연결되지 않았어요" : link.pc === null ? "연결하는 중" : !link.pc ? offText()[0] : !ready ? "PC를 찾았어요" : view === "job" && J ? (J.pending[0]?.questions ? "답 필요" : NAME[J.status]) + (J.status === "working" && J.doing ? " · " + J.doing : "") : "PC와 연결됨"; $("state").className = on && ready ? (view === "job" && J?.id === jid && J.pending.length ? "ask" : "on") : link?.pc === false ? "off" : "";
  if (view !== "job") { show("jstop", false); show("jship", false); }
  if (!ready) return;
  show("noalert", perm !== "granted" || !store.get("sub"));
  const need = (S?.jobs || []).filter(j => j.status === "ask" || j.status === "done").length; $("jcnt").textContent = need; show("jcnt", need > 0); $("jcnt").setAttribute("aria-label", `확인할 것 ${need}건`);
  for (const t of ["jobs", "talks", "log"]) show(t, tab === t); document.querySelectorAll("[data-tab]").forEach(b => b.setAttribute("aria-selected", b.dataset.tab === tab)); show("new", tab === "jobs");
  if (view === "home") tab === "jobs" ? drawJobs() : tab === "talks" ? drawTalks() : await drawLog();
  if (view === "job") drawJob();
  for (const b of ["wgo", "sgo"]) $(b).disabled = !on || !!draw.sending;
}
const card = (o, c, name, t, s, n) => el("button", { class: "card " + c, ...o }, el("i"), el("b", { textContent: name }), el("span", { textContent: t }), ...[n].flat().filter(Boolean).map(x => el("small", { textContent: x })));
/* 목록은 세 묶음: 내가 볼 것, 진행 중, 끝난 작업(처음엔 3건만) */
const GROUPS = [["확인할 것", ["ask", "done", "stopped"]], ["진행 중", ["working", "queued"]], ["끝난 작업", ["shipped"]]];
function drawJobs() {
  const off = link.pc === false, L = S || off && (() => { try { return JSON.parse(store.get("last")); } catch { return null; } })(), box = () => { const [h, p] = offText(); return el("div", { id: "off", class: link.why }, el("h2", { textContent: h }), el("p", { textContent: p }), L && !S ? el("p", { textContent: `아래는 ${when(L.seen)}에 마지막으로 본 목록이에요. 누르면 PC와 다시 이어진 뒤에 열려요.` }) : null); };
  $("jobs").classList.toggle("stale", off && !S);
  if (!L) return put($("jobs"), "wait" + off + link.why, () => off ? [box()] : [el("p", { textContent: "불러오는 중이에요." })]);
  const a = [...L.jobs].sort((x, y) => RANK.indexOf(x.status) - RANK.indexOf(y.status) || y.updated - x.updated);
  const one = j => card({ "data-job": j.id }, j.status, j.title, (j.question ? "답 필요" : NAME[j.status]) + " · " + ago(j.updated), "", [j.line, j.status === "ask" ? (j.question ? "질문에 답해 주세요" : j.asks[0]) : j.status === "working" ? j.now : ""]);
  const groups = () => GROUPS.flatMap(([name, st]) => { const g = a.filter(j => st.includes(j.status)); if (!g.length) return []; const cut = st[0] === "shipped" && !allDone && g.length > 3; return [el("h2", { class: "grp", textContent: `${name} ${g.length}` }), ...(cut ? g.slice(0, 3) : g).map(one), cut ? el("button", { class: "sub more", "data-more": "1", textContent: `끝난 작업 ${g.length - 3}건 더 보기` }) : null].filter(Boolean); });
  put($("jobs"), off + link.why + allDone + JSON.stringify(a.map(j => [j.id, j.rev, j.status, j.now, ago(j.updated), j.line])), () => [...(off ? [box()] : []), ...(a.length ? groups() : [el("p", { textContent: "아직 작업이 없어요. 아래 버튼으로 시켜 보세요." })])]);
}
const LIVE = { busy: ["working", "작업 중"], waiting: ["ask", "PC에서 답 필요"], idle: ["queued", "열려 있음"], "": ["shipped", "닫힘"] };
function drawTalks() {
  if (!T) return put($("talks"), "wait" + link.pc + link.why, () => link.pc === false ? [el("div", { id: "off" }, el("h2", { textContent: offText()[0] }), el("p", { textContent: offText()[1] }))] : [el("p", { textContent: "불러오는 중이에요." })]);
  put($("talks"), JSON.stringify(T.talks.map(t => [t.id, t.status, t.name, ago(t.at)])), () => [el("p", { textContent: "누르면 지금까지의 대화가 보이고 이어서 시킬 수 있어요. VSCode에서 닫힌 대화는 같은 대화에, 열려 있는 대화는 복사본으로 이어져요." }), ...T.talks.map(t => { const [c, n] = LIVE[t.status] || LIVE.idle; return card({ "data-talk": t.id, disabled: t.status === "busy" || t.status === "waiting" }, c, t.name, n + " · " + ago(t.at), "", t.folder); })]);
}
const ver = () => el("p", { class: "steps ver", textContent: `화면 판 ${VER} · 새 판이 나오면 저절로 바뀌어요` });
async function drawLog() {
  const a = await readLog(); put($("log"), JSON.stringify(a.map(x => x.at)), () => a.length ? a.map(x => { const d = new Date(x.at), h = String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"); return el("div", { class: "line" }, el("span", { textContent: x.t }), el("time", { textContent: d.toDateString() === new Date().toDateString() ? h : `${d.getMonth() + 1}/${d.getDate()} ${h}` })); }).concat(ver()) : [el("p", { textContent: "아직 받은 알림이 없어요." }), ver()]);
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
  if (more) kids.push(el("p", { class: "steps", textContent: more === true ? "앞의 기록은 길어서 PC에서 봐 주세요." : `앞의 기록 ${more}건은 길어서 PC에서 봐 주세요.` }));
  for (const e of log) { if (e.k === "tool") { n++; continue; } steps(); kids.push(e.k === "text" ? el("div", { class: "say" }, ...rich(e.x)) : el("div", { class: "say " + e.k, textContent: said(e.x) + (e.w ? "\n(지금 하는 일이 끝나면 이어서 해요)" : "") })); } steps();
  return kids;
}
function drawJob() {
  $("jplace").textContent = J?.id === jid && J.place || ""; const L = $("jlog"); if (!J || J.id !== jid) { put(L, "wait", () => [el("p", { textContent: "불러오는 중이에요." })]); show("gate", false); return; }
  const key = J.id + ":" + J.rev + ":" + J.pk;
  if (L._k !== key) {
    const same = L._k?.startsWith(J.id + ":"), low = innerHeight + scrollY > document.body.scrollHeight - 160, kids = [];
    kids.push(...logKids(J.log, J.more));
    if (J.files.length) kids.push(el("p", { class: "steps", textContent: "만든 파일(PC에 있어요): " + J.files.join(", ") }));
    L.replaceChildren(...kids); L._k = key;
    if (!same || low) requestAnimationFrame(() => { const last = [...L.querySelectorAll(".say")].pop(); J?.status === "done" && last ? last.scrollIntoView({ block: "start" }) : scrollTo(0, document.body.scrollHeight); });
  }
  const run = ["working", "ask", "queued"].includes(J.status); show("jstop", run); show("jship", J.status === "done" || J.status === "stopped"); show("shipnote", J.status === "done"); $("jship").textContent = J.status === "done" ? "완료 처리" : "그만두기";
  const p = J.pending[0], gk = p ? p.rid : ""; show("gate", !!p); show("say", !p); if (gk === gateKey) return; gateKey = gk; if (!p) return;
  const G = $("gate");
  if (p.questions) G.replaceChildren(el("h2", { textContent: "질문에 답해 주세요" }), ...p.questions.map((q, i) => el("fieldset", { "data-q": i }, el("legend", { textContent: q.question }), ...q.options.map(o => el("label", { class: "opt" }, el("input", { type: q.multiSelect ? "checkbox" : "radio", name: "q" + i, value: o.label }), el("span", {}, el("b", { textContent: o.label }), o.description ? el("small", { textContent: o.description }) : null))), el("input", { type: "text", placeholder: "직접 답하기", "aria-label": "직접 답하기" }))), el("button", { "data-ans": "allow", textContent: "답 보내기" }));
  else G.replaceChildren(el("h2", { textContent: p.what }), p.path ? el("p", { class: "path", textContent: p.path }) : null, ...p.parts.flatMap(([t, x, c]) => [el("p", { textContent: t + (c ? " (길어서 앞부분만 보여요. 전체는 PC에서 확인하세요)" : "") }), el("pre", { textContent: x })]), ...(J.waits > 1 ? [el("p", { textContent: `이 다음에 ${J.waits - 1}건이 더 있어요.` })] : []), el("input", { type: "text", id: "why", placeholder: "거절한다면 이유 (선택)", "aria-label": "거절 이유" }), el("div", { class: "row" }, el("button", { class: "no", "data-ans": "deny", textContent: "거절" }), el("button", { "data-ans": "allow", textContent: "승인" })), el("button", { class: "sub", "data-ans": "auto", textContent: "이 작업은 앞으로 알아서 진행" }), p.always ? el("button", { class: "sub", "data-ans": "always", textContent: p.edits ? "이 작업의 파일 수정은 모두 승인" : "이 작업에서 같은 일은 계속 승인" }) : "");
  requestAnimationFrame(() => G.scrollIntoView({ block: "start" }));
}

/* ---------- 누르기 ---------- */
function go(v, push = true) { if (v === "home") { jid = null; take = null; } view = v; if (push && v !== "home") history.pushState({ v }, ""); scrollTo(0, 0); show("tobottom", false); draw(); sync(); }
/* 아래에 붙은 입력 칸은 적는 만큼 늘어난다 */
const grow = t => { t.style.height = ""; if (t.closest(".dock")) t.style.height = Math.min(t.scrollHeight + 2, innerHeight * 0.4) + "px"; };
const far = () => innerHeight + scrollY < document.documentElement.scrollHeight - 700;
addEventListener("scroll", () => show("tobottom", (view === "job" || view === "write" && !!take) && far()), { passive: true });
$("tobottom").onclick = () => { scrollTo({ top: document.documentElement.scrollHeight, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); };
addEventListener("popstate", () => { if (view !== "home") go("home", false); });
function openJob(id) { jid = id; J = null; gateKey = ""; $("jlog")._k = ""; $("stext").value = ""; grow($("stext")); go("job", view === "home"); }
async function send(op, a, then) { if (draw.sending) return; draw.sending = true; fail(); draw(); try { const r = await link.ask(op, a, 30000); draw.sending = false; then?.(r); } catch (e) { draw.sending = false; fail(e); } sync(); draw(); }
function compose(t) {
  take = t; show("wlog", !!t); $("wlog").replaceChildren(); if (t) talkLoad(t.id);
  /* 이어서 할 때는 대화를 먼저 읽도록 입력 칸을 아래에 붙이고, 자판을 바로 띄우지 않는다 */
  $("write").classList.toggle("chat", !!t); $("wbox").className = t ? "dock" : ""; show("wlab", !t); $("wtext").rows = t ? 1 : 7; $("wtext").placeholder = t ? "이어서 할 일" : "말하듯이 적어 주세요"; $("wtext").setAttribute("aria-label", t ? "이어서 할 일" : "할 일");
  $("wmode").value = ["auto", "edits", "ask"].includes(store.get("mode")) ? store.get("mode") : "auto";
  $("wtext").value = store.get("draft" + (t?.id || "")) || ""; show("wopts", !t); $("wgo").textContent = t ? "보내기" : "작업 시작"; $("wnote").textContent = t ? `‘${t.name}’ 대화를 이어서 해요.` : ""; show("wnote", !!t);
  $("wline").replaceChildren(el("option", { value: "auto", textContent: "알아서" }), ...(S?.lines || []).map(([v, n]) => el("option", { value: v, textContent: n }))); $("wdir").replaceChildren(...(S?.folders || []).map(([v, n]) => el("option", { value: v, textContent: n }))); $("wline").value = "auto"; dirs(); go("write"); grow($("wtext")); if (!t) $("wtext").focus();
}
async function talkLoad(id) {
  const W = $("wlog"); W.replaceChildren(el("p", { class: "steps", textContent: "지금까지의 대화를 불러오는 중이에요." }));
  try { const r = await link.ask("talk", { id }, 30000); if (take?.id !== id) return; W.replaceChildren(...logKids(r.log, r.more)); requestAnimationFrame(() => scrollTo(0, document.documentElement.scrollHeight)); }
  catch (e) { if (take?.id === id) W.replaceChildren(el("p", { class: "steps", textContent: "대화 내용을 불러오지 못했어요. " + e.message })); }
}
$("wmode").onchange = () => store.set("mode", $("wmode").value);
const dirs = () => show("wdirs", $("wline").value === "vs" && $("wdir").options.length); $("wline").onchange = dirs;
$("on").onclick = () => turnOn($("on")); $("alerton").onclick = () => Notification.permission === "denied" ? fail(Error("크롬 주소창 왼쪽의 아이콘 → 권한 → 알림에서 허용해 주세요.")) : turnOn($("alerton"));
$("copyurl").onclick = async () => { const b = $("copyurl"); try { await navigator.clipboard.writeText(location.origin + location.pathname + (full ? "#" + full : "")); b.textContent = "복사했어요"; } catch { b.textContent = "복사하지 못했어요"; } setTimeout(() => { b.textContent = "주소 복사"; }, 2000); };
$("gate").oninput = () => fail();
$("back").onclick = () => history.back(); $("new").onclick = () => compose(null);
$("wtext").oninput = () => { store.set("draft" + (take?.id || ""), $("wtext").value || null); grow($("wtext")); }; $("stext").oninput = () => grow($("stext"));
$("wgo").onclick = () => { const text = $("wtext").value.trim(), k = "draft" + (take?.id || ""); if (!text) return fail(Error("할 일을 적어 주세요.")); const done = r => { store.set(k, null); if (view === "write") openJob(r.id); }; take ? send("take", { id: take.id, text, mode: $("wmode").value }, done) : send("new", { line: $("wline").value, mode: $("wmode").value, text, ...(!$("wdirs").hidden && { folder: $("wdir").value }) }, done); };
$("say").onsubmit = e => { e.preventDefault(); const text = $("stext").value.trim(); if (!text) return fail(Error("보낼 내용을 적어 주세요.")); send("say", { id: jid, text }, () => { $("stext").value = ""; grow($("stext")); }); };
$("jstop").onclick = () => { const b = $("jstop"); if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = "정말 멈추기"; setTimeout(() => { delete b.dataset.sure; b.textContent = "멈추기"; }, 4000); return; } send("stop", { id: jid }); };
$("jship").onclick = () => send("ship", { id: jid }, () => history.back());
document.addEventListener("click", async e => {
  const b = e.target.closest("button"); if (!b) return; const d = b.dataset;
  if (d.tab) { tab = d.tab; draw(); return sync(); }
  if (d.job) return openJob(d.job);
  if (d.more) { allDone = true; return drawJobs(); }
  if (d.talk) return compose(T.talks.find(t => t.id === d.talk));
  if (d.copy) { try { await navigator.clipboard.writeText(b.previousSibling.textContent); b.textContent = "복사했어요"; } catch { b.textContent = "길게 눌러 복사하세요"; } return; }
  if (d.ans) {
    const p = J?.pending[0]; if (!p) return; const a = { id: jid, rid: p.rid, action: d.ans };
    if (p.questions) { a.answers = {}; for (const f of $("gate").querySelectorAll("[data-q]")) { const own = f.querySelector("[type=text]").value.trim(), v = [...f.querySelectorAll(":checked")].map(x => x.value); if (own) v.push(own); if (!v.length) return fail(Error("답하지 않은 질문이 있어요.")); a.answers[p.questions[f.dataset.q].question] = v.join(", "); } }
    else if (d.ans === "deny") a.message = $("why").value;
    return send("answer", a);
  }
});
addEventListener("beforeinstallprompt", e => e.preventDefault()); // 설치하면 기본 브라우저가 대신 열려 알림이 끊길 수 있다
document.addEventListener("visibilitychange", () => { if (!link) return; if (document.hidden) { clearTimeout(timer); link.close(); } else { link.open(); draw(); } });
if ("serviceWorker" in navigator) { navigator.serviceWorker.addEventListener("message", draw); navigator.serviceWorker.register("sw.js").then(() => navigator.serviceWorker.ready).then(r => { reg = r; draw(); }).catch(() => {}); }
link?.open(); draw();
