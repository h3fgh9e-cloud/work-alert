/* PC와의 암호화된 연결. 열쇠는 QR로만 건네지고, 중계 서버는 내용을 읽지 못한다. */
"use strict";
const RELAY = "wss://work-relay.haircutbshot.workers.dev";
const b64 = b => { let s = ""; for (const x of new Uint8Array(b)) s += String.fromCharCode(x); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
const unb64 = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));

class Link {
  constructor(room, secret, changed) { this.room = room; this.changed = changed; this.pc = null; this.why = ""; this.at = 0; this.paired = null; this.s = null; this.n = 0; this.wait = new Map(); this.ws = null; this.rest = 1000; this.ready = this.keys(unb64(secret)); }
  swap(secret) { this.s = null; return this.ready = this.keys(unb64(secret)); }
  async keys(secret) {
    const k = await crypto.subtle.importKey("raw", secret, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]), mac = t => crypto.subtle.sign("HMAC", k, new TextEncoder().encode(t));
    this.dev = b64(await mac("id")).slice(0, 12);
    this.up = await crypto.subtle.importKey("raw", await mac("up"), "AES-GCM", false, ["encrypt"]);
    this.down = await crypto.subtle.importKey("raw", await mac("down"), "AES-GCM", false, ["decrypt"]);
  }
  async open() {
    await this.ready; clearTimeout(this.t);
    if (this.ws && this.ws.readyState < 2) return;
    const ws = this.ws = new WebSocket(`${RELAY}/r/${this.room}?as=ph`);
    ws.onmessage = e => this.got(e.data, ws).catch(() => {});
    ws.onclose = () => { if (this.ws !== ws) return; clearInterval(this.beat); this.s = null; this.pc = null; for (const w of this.wait.values()) w.no(Error("연결이 끊겼어요. 잠시 뒤에 다시 해 주세요.")); this.wait.clear(); this.changed(); if (!document.hidden) this.t = setTimeout(() => this.open(), this.rest); this.rest = Math.min(20000, this.rest * 2); };
    ws.onopen = () => { this.rest = 1000; clearInterval(this.beat); this.beat = setInterval(() => ws.readyState === 1 && ws.send("ping"), 30000); };
  }
  close() { const ws = this.ws; this.ws = null; clearInterval(this.beat); clearTimeout(this.t); this.s = null; this.pc = null; for (const w of this.wait.values()) w.no(Error("화면이 닫혔어요.")); this.wait.clear(); ws?.close(); }
  async got(raw, ws) {
    if (raw === "pong" || this.ws !== ws) return;
    const m = JSON.parse(raw);
    if ("pc" in m) { const was = this.pc; this.pc = m.pc; this.why = m.why || ""; this.at = m.at || 0; if (!m.pc) this.s = null; this.changed(); if (m.pc && (!was || !this.s)) await this.hello(); return; }
    if (m.d !== this.dev) return;
    const r = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(m.n) }, this.down, unb64(m.c)))), w = this.wait.get(r.id);
    if (!w) return; this.wait.delete(r.id); clearTimeout(w.t);
    r.ok ? w.ok(r.r) : w.no(Object.assign(Error(r.e), { again: r.e === "again" }));
  }
  async raw(m, ms = 15000) {
    if (!this.ws || this.ws.readyState !== 1) throw Error("PC와 연결하는 중이에요. 잠시 뒤에 다시 해 주세요.");
    const id = b64(crypto.getRandomValues(new Uint8Array(9))), iv = crypto.getRandomValues(new Uint8Array(12));
    const c = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, this.up, new TextEncoder().encode(JSON.stringify({ ...m, id })));
    return new Promise((ok, no) => { this.wait.set(id, { ok, no, t: setTimeout(() => { this.wait.delete(id); no(Object.assign(Error("PC가 대답하지 않아요."), { late: true })); }, ms) }); this.ws.send(JSON.stringify({ d: this.dev, n: b64(iv), c: b64(c) })); });
  }
  async hello() {
    try { const r = await this.raw({ op: "hello" }, 6000); this.s = r.s; this.n = 0; this.paired = r.paired; }
    catch (e) { if (e.late && this.pc) this.paired = false; }   // PC가 모르는 열쇠에는 대답하지 않는다. PC와 끊겨서 대답이 없던 것은 빼고
    this.changed();
  }
  /* 차례로 보낸다. 번호가 뒤섞이면 PC가 예전 글로 보고 버린다 */
  ask(op, a, ms) { const go = async () => { if (!this.s) { if (!this.pc) throw Error(this.why === "off" ? "PC의 업무 공장이 꺼져 있어요. PC에서 켜 주세요." : "PC와 연결되지 않았어요. PC가 절전 중이거나 꺼졌을 수 있어요."); await this.hello(); } try { return await this.raw({ op, a, s: this.s, n: ++this.n }, ms); } catch (e) { if (!e.again) throw e; await this.hello(); return this.raw({ op, a, s: this.s, n: ++this.n }, ms); } }; const p = (this.line || Promise.resolve()).then(go, go); this.line = p.catch(() => {}); return p; }
}
