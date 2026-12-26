// StudyLab — TBS 자료·기록 저장
//   서버 모드(로그인 + supabase/003_tbs.sql): 문제는 tbs_problems, 채점은 서버(tbs_submit) — 제출 전에는 정답이 이 브라우저로 오지 않음
//   이 기기 모드(로그인 안 했거나 서버를 못 쓸 때 파일을 직접 불러온 경우): IndexedDB 에만 저장, 채점도 이 브라우저에서
//   상태(state): loading · login(로그인 필요) · notable(표 없음 — SQL 실행 필요) · noaccess(허락 안 된 계정) · error(읽기 실패 — 자료가 없는 게 아님) · empty(정말 없음) · ready
//   읽기에 실패하면 이 기기 기록을 비우거나 서버에 덮어쓰지 않음. 쓰던 답안·제출은 이 기기에 먼저 저장하고 연결되면 올림
import { gradeCells } from "./tbs-core.js";

/* ───────── 이 기기 저장소 (IndexedDB) ───────── */
const DB = "studylab_tbs", STORES = ["problems", "keys", "pages", "attempts", "drafts", "outbox", "revisions"];
let dbp = null;
function open() {
  return dbp || (dbp = new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => STORES.forEach(s => { if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s); });
    r.onsuccess = () => res(r.result); r.onerror = () => { dbp = null; rej(r.error); };
  }));
}
async function tx(store, mode, fn) { const db = await open(); return new Promise((res, rej) => { const t = db.transaction(store, mode), q = fn(t.objectStore(store)); t.oncomplete = () => res(q && "result" in q ? q.result : undefined); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); }); }
export const idb = {
  get: (s, k) => tx(s, "readonly", o => o.get(k)), put: (s, k, v) => tx(s, "readwrite", o => o.put(v, k)), del: (s, k) => tx(s, "readwrite", o => o.delete(k)),
  all: s => tx(s, "readonly", o => o.getAll()), keys: s => tx(s, "readonly", o => o.getAllKeys()), clear: s => tx(s, "readwrite", o => o.clear()),
};
const uuid = () => crypto.randomUUID ? crypto.randomUUID() : "10000000-1000-4000-8000-100000000000".replace(/[018]/g, c => (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16));

export const D = { state: "loading", info: "", mode: "", role: "", problems: [], attempts: [], drafts: {}, pending: 0, on: null };
let client = null, user = null, pageMem = {};
const P = () => (user ? user.id : "local") + "|";                       // 이 기기 안에서도 계정별로 나눔
const emit = () => { if (D.on) D.on(); };
const errKind = e => /permission denied|42501|no access/i.test((e.message || "") + (e.code || "")) ? "noaccess" : /does not exist|schema cache|PGRST20\d|42P01|42883/i.test((e.message || "") + (e.code || "")) ? "notable" : "error";
const need = r => { if (r.error) throw r.error; return r.data; };

export function setClient(c, u) { const ch = (u && u.id) !== (user && user.id) || c !== client; client = c; user = u || null; if (ch) return load(); }
export function fail(msg) { D.state = "error"; D.info = msg; emit(); }
async function localRows(store) { const ks = await idb.keys(store), out = {}; for (const k of ks) if (String(k).startsWith(P())) out[String(k).slice(P().length)] = await idb.get(store, k); return out; }
let seq = 0;
export async function load() {
  const my = ++seq; D.state = "loading"; D.info = ""; D.drafts = {}; D.attempts = []; D.problems = []; pageMem = {}; emit();
  let dl = {}, al = {}; try { dl = await localRows("drafts"); al = await localRows("attempts"); } catch (e) { D.info = "이 브라우저는 저장이 막혀 있어요"; }
  if (my !== seq) return; D.drafts = dl;
  if (!user) {
    let list = []; try { list = await idb.all("problems"); } catch (e) { /* 저장 막힘 */ }
    if (my !== seq) return; D.mode = "local"; D.role = "admin";
    D.problems = list.filter(x => x.src === "local").sort((a, b) => a.sort - b.sort); D.attempts = Object.values(al); D.state = D.problems.length ? "ready" : "login"; return emit();
  }
  D.mode = "server";
  try {
    const mem = need(await client.from("tbs_members").select("role")); if (my !== seq) return;
    if (!mem.length) { D.state = "noaccess"; return emit(); }
    D.role = mem[0].role;
    const list = need(await client.from("tbs_problems").select("id,unit,sort,pub,study,version").order("sort")), at = need(await client.from("tbs_attempts").select("*").order("created_at")), dr = need(await client.from("tbs_drafts").select("id,value,upd")); if (my !== seq) return;
    D.problems = list; for (const a of at) al[a.id] = a; D.attempts = Object.values(al).filter(a => !a.queued || !at.some(x => x.id === a.id));
    for (const r of dr) if (!dl[r.id] || Number(r.upd) > Number(dl[r.id].upd || 0)) { dl[r.id] = Object.assign({}, r.value, { upd: Number(r.upd), synced: Number(r.upd) }); idb.put("drafts", P() + r.id, dl[r.id]).catch(() => {}); }
    D.state = list.length ? "ready" : "empty"; emit();
    for (const p of list) idb.put("problems", "s|" + p.id, Object.assign({ src: "server" }, p)).catch(() => {});      // 연결 안 될 때 볼 문제(정답 없음)
    for (const id in dl) if (Number(dl[id].upd || 0) > Number(dl[id].synced || 0)) queueDraft(id);
    flush();
  } catch (e) {
    if (my !== seq) return; const k = errKind(e); D.info = e.message || String(e); D.state = k;
    if (k === "error") { const c = (await idb.all("problems").catch(() => [])).filter(x => x.src === "server").sort((a, b) => a.sort - b.sort); if (c.length) { D.problems = c; D.attempts = Object.values(al); D.state = "ready"; D.offline = true; } retryLater(); }
    emit();
  }
}
let rt = null; function retryLater() { clearTimeout(rt); rt = setTimeout(() => { if (D.offline || D.state === "error") reconnect(); else flush(); }, 30000); }
async function reconnect() { try { need(await client.from("tbs_members").select("role")); D.offline = false; const keep = D.on; await load(); D.on = keep; } catch (e) { retryLater(); } }
if (typeof window !== "undefined") window.addEventListener("online", () => { if (user) reconnect(); });

/* ───────── 쓰던 답안 ───────── */
const timers = {};
export function saveDraft(id, value) {
  const v = Object.assign({}, value, { upd: Date.now(), synced: (D.drafts[id] || {}).synced || 0 }); D.drafts[id] = v;
  const p = idb.put("drafts", P() + id, v).catch(() => { try { localStorage.setItem("studylab_tbs_d|" + P() + id, JSON.stringify(v)); } catch (e) { /* 저장 막힘 */ } });
  if (D.mode === "server") queueDraft(id); return p;
}
function queueDraft(id) { clearTimeout(timers[id]); timers[id] = setTimeout(() => pushDraft(id), 1500); }
async function pushDraft(id) {
  if (!user || D.offline) return; const v = D.drafts[id]; if (!v) return; const { synced, ...value } = v;
  try {
    const cur = need(await client.from("tbs_drafts").select("upd,value").eq("id", id));                    // 먼저 읽어 보고 (읽기 실패면 쓰지 않음)
    if (cur.length && Number(cur[0].upd) > Number(synced || 0) && Number(cur[0].upd) > v.upd) { D.drafts[id] = Object.assign({}, cur[0].value, { upd: Number(cur[0].upd), synced: Number(cur[0].upd) }); return; }   // 다른 기기가 더 나중에 씀
    need(await client.from("tbs_drafts").upsert({ id, value, upd: v.upd }, { onConflict: "owner,id" }));
    if (D.drafts[id]) { D.drafts[id].synced = v.upd; idb.put("drafts", P() + id, D.drafts[id]).catch(() => {}); }
    status("ok");
  } catch (e) { status("offline"); clearTimeout(timers[id]); timers[id] = setTimeout(() => pushDraft(id), 30000); }
}
export function flushDrafts() { for (const id in timers) { clearTimeout(timers[id]); const d = D.drafts[id]; if (d && d.upd > (d.synced || 0)) pushDraft(id); } }
export let net = "ok"; const status = s => { if (net !== s) { net = s; if (D.onNet) D.onNet(s); } };

/* ───────── 제출·채점 ───────── */
// o: { problem_id, kind, round_id, round, answers, time_ms, meta, result?(변형 문제) } → { attempt, key }  · 연결이 안 되면 { queued: true }
export async function submit(o) {
  const p = Object.assign({ id: uuid(), created_at: new Date().toISOString(), meta: {} }, o);
  if (D.mode !== "server") {
    const k = o.kind === "variant" ? null : await idb.get("keys", o.problem_id), res = o.result || gradeCells(k.key, o.answers);
    const a = Object.assign({}, p, { result: res, score: res.score }); await idb.put("attempts", P() + a.id, a); D.attempts.push(a); return { attempt: a, key: k && k.key };
  }
  await idb.put("outbox", P() + p.id, p).catch(() => {});                                                    // 보내기 전에 이 기기에 먼저
  try { const r = await send(p); return r; }
  catch (e) { if (errKind(e) !== "error") { await idb.del("outbox", P() + p.id).catch(() => {}); throw e; } D.pending++; status("offline"); retryLater(); return { queued: true, id: p.id }; }
}
async function send(p) {
  const r = need(await client.rpc("tbs_submit", { p })); await idb.del("outbox", P() + p.id).catch(() => {});
  const i = D.attempts.findIndex(x => x.id === r.attempt.id); if (i >= 0) D.attempts[i] = r.attempt; else D.attempts.push(r.attempt);
  idb.put("attempts", P() + r.attempt.id, r.attempt).catch(() => {}); status("ok"); return r;
}
export async function flush() {
  if (!user) return 0; let n = 0; const box = await localRows("outbox").catch(() => ({}));
  for (const id in box) { try { await send(box[id]); n++; const q = box[id].problem_id, d = D.drafts[q]; if (d && JSON.stringify(d.ans || {}) === JSON.stringify(box[id].answers)) saveDraft(q, Object.assign({}, d, { ans: {}, elapsed: 0 })); } catch (e) { if (errKind(e) === "error") { retryLater(); break; } } }
  D.pending = Math.max(0, Object.keys(box).length - n); if (n) emit(); return n;
}
// 복습용 정답·해설 (제출한 적이 있는 문제만)
export async function review(id) {
  if (D.mode !== "server") { if (!D.attempts.some(a => a.problem_id === id && a.kind !== "variant")) return null; const k = await idb.get("keys", id); return k ? k.key : null; }
  return need(await client.rpc("tbs_review", { p_id: id }));
}
export async function variantGen(id) {
  if (D.mode !== "server") { const k = await idb.get("keys", id); return k ? k.gen : null; }
  return need(await client.rpc("tbs_gen", { p_id: id }));
}
export async function setMeta(a, patch) {
  a.meta = Object.assign({}, a.meta, patch); await idb.put("attempts", P() + a.id, a).catch(() => {});
  if (D.mode === "server") need(await client.from("tbs_attempts").update({ meta: a.meta }).eq("id", a.id));
}
export async function page(n) {
  if (pageMem[n]) return pageMem[n]; let d = null;
  if (D.mode === "server") { const r = need(await client.from("tbs_pages").select("data").eq("page", n)); d = r.length ? r[0].data : null; } else d = await idb.get("pages", n);
  return (pageMem[n] = d || null);
}

/* ───────── 관리자: 넣기 · 고치기 · 이력 · 내보내기 ───────── */
export async function adminGet(id) { if (D.mode === "server") return need(await client.rpc("tbs_admin_get", { p_id: id })); const p = await idb.get("problems", "l|" + id), k = await idb.get("keys", id); return { id, unit: p.unit, sort: p.sort, pub: p.pub, study: p.study, key: k.key, gen: k.gen, version: p.version }; }
export async function adminSave(p, note) {
  let v;
  if (D.mode === "server") v = need(await client.rpc("tbs_admin_save", { p, p_note: note || "" }));
  else {
    const old = await idb.get("problems", "l|" + p.id); v = 1;
    if (old) { const o = await adminGet(p.id); const s = x => JSON.stringify([x.pub, x.study, x.key, x.gen || null]); if (s(o) === s(p)) return o.version; v = o.version + 1; const rid = Date.now(); await idb.put("revisions", rid, { rid, id: p.id, version: o.version, note: note || "", saved_at: new Date().toISOString(), snapshot: o }); }
    await idb.put("problems", "l|" + p.id, { src: "local", id: p.id, unit: p.unit, sort: p.sort, pub: p.pub, study: p.study, version: v }); await idb.put("keys", p.id, { key: p.key, gen: p.gen || null });
  }
  const row = { src: D.mode === "server" ? "server" : "local", id: p.id, unit: p.unit, sort: p.sort, pub: p.pub, study: p.study, version: v }, i = D.problems.findIndex(x => x.id === p.id);
  if (i >= 0) D.problems[i] = row; else D.problems.push(row); D.problems.sort((a, b) => a.sort - b.sort); return v;
}
export async function revisions(id) { if (D.mode === "server") return need(await client.rpc("tbs_admin_revisions", { p_id: id })); return (await idb.all("revisions")).filter(r => r.id === id).sort((a, b) => b.rid - a.rid); }
export async function restore(rid, id) { if (D.mode === "server") { need(await client.rpc("tbs_admin_restore", { p_rid: rid })); await load(); return; } const r = await idb.get("revisions", rid); await adminSave(r.snapshot, "복원 v" + r.version); }
export function checkFile(j) {
  if (j && j.app === "studylab-tbs-pages" && j.pages) return { kind: "pages", n: Object.keys(j.pages).length };
  const list = Array.isArray(j) ? j : j && j.problems; if (!Array.isArray(list) || !list.length) throw new Error("TBS 파일이 아니에요");
  const bad = list.filter(p => !(p && p.id && p.unit && p.pub && Array.isArray(p.pub.tables) && p.key && p.key.cells)); if (bad.length) throw new Error("빠진 내용이 있는 문제: " + bad.map(b => (b && b.id) || "?").join(", "));
  return { kind: "problems", n: list.length, list, fresh: list.filter(p => !D.problems.some(x => x.id === p.id)).length };
}
export async function importFile(j, onStep) {
  const c = checkFile(j); let i = 0, up = 0;
  if (c.kind === "pages") { for (const n in j.pages) { if (D.mode === "server") need(await client.rpc("tbs_admin_page", { p_page: Number(n), p_data: j.pages[n] })); else await idb.put("pages", Number(n), j.pages[n]); if (onStep) onStep(++i, c.n); } pageMem = {}; return c; }
  for (const p of c.list) { const before = (D.problems.find(x => x.id === p.id) || {}).version; const v = await adminSave({ id: p.id, unit: p.unit, sort: p.sort || 0, pub: p.pub, study: p.study || {}, key: p.key, gen: p.gen || null }, "파일 가져오기"); if (v !== before) up++; if (onStep) onStep(++i, c.n); }
  D.state = "ready"; return Object.assign(c, { changed: up });
}
export async function exportAll() { const out = []; for (const p of D.problems) { const { version, ...x } = await adminGet(p.id); out.push(x); } return { app: "studylab-tbs", version: 1, made: new Date().toISOString(), problems: out }; }
