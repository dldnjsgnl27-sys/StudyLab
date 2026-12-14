// StudyLab — 기기 사이 동기화 (Supabase · 로그인한 본인 자료만 — RLS)
//   이 기기 localStorage에 먼저 저장하고, 1.5초 뒤 서버 표 study_state에 올림. 창으로 돌아오면(visible) 서버를 확인, 창을 떠나면(hidden) 바로 올림
//   서버 칸 두 개: main(회독·풀이·해석·개념·출제의도·단어장·카드·이론·화면 위치) · data(올린 문제·TBS — 바뀔 때만 올림)
//   rev(고친 횟수)로 겹침 확인 — 내가 마지막으로 본 rev일 때만 덮어씀:
//     서버 rev가 그대로  → 이 기기 변경을 올림
//     서버 rev가 바뀜    → 이 기기에 안 올린 변경이 없으면 서버 것을 받음 (다른 기기에서 지운 것도 그대로 따라감)
//                         있으면 합치기(mergeStores: 서버 것 우선 + 이 기기에만 있는 것 더함 — 지운 것이 되살아날 수는 있어도 기록이 사라지지는 않음)
//     이 기기에서 이 계정으로 처음 → 이 기기 기록과 서버 기록을 합침 (이 기기 기록은 keepCopy로 한 벌 보관)
//   화면·저장소와는 o.getStore / o.setStore / o.saveLocal 로만 닿음 (시험: tests/sync.test.mjs — 가짜 서버로 두 기기)
import { migrate, mergeStores, hasData } from "./mcq-core.js";

const TABLE = "study_state";
const PARTS = ["data", "main"];
export function splitStore(s) { const { packs, tbs, ...main } = s || {}; return { main, data: { packs: packs || {}, tbs: tbs || {} } }; }
const hasPart = v => !!v && Object.keys(v).some(k => { const x = v[k]; return x && typeof x === "object" ? Object.keys(x).length > 0 : !!x; });
export function joinStore(main, data) { return Object.assign({}, main || {}, { packs: (data && data.packs) || {}, tbs: (data && data.tbs) || {} }); }

// o: { client, storage, metaKey, getStore(), setStore(s), saveLocal(), onRemote(reason), onStatus(state, info), keepCopy(why), debounceMs, pullGapMs }
export function createSync(o) {
  let user = null, timer = null, chain = Promise.resolve(), lastPull = 0;
  const last = {};                                   // 마지막으로 서버와 맞춘 내용(JSON) — 이 창 메모리
  const debounce = o.debounceMs == null ? 1500 : o.debounceMs, gap = o.pullGapMs == null ? 3000 : o.pullGapMs;
  let mem = null;                                    // 저장이 막힌 브라우저(일부 휴대폰 사생활 모드)에서는 메모리로
  const fresh = () => ({ owner: null, rev: {}, dirty: {} });
  const readMeta = () => {
    let raw; try { raw = o.storage.getItem(o.metaKey); } catch (e) { return mem ? JSON.parse(JSON.stringify(mem)) : fresh(); }
    try { const m = JSON.parse(raw || "null"); if (m && typeof m === "object") return { owner: m.owner || null, rev: m.rev || {}, dirty: m.dirty || {} }; } catch (e) { /* 깨짐 */ }
    return mem ? JSON.parse(JSON.stringify(mem)) : fresh();
  };
  let M = readMeta();
  const writeMeta = () => { mem = JSON.parse(JSON.stringify(M)); try { o.storage.setItem(o.metaKey, JSON.stringify(M)); } catch (e) { /* 메모리로 계속 */ } };
  let retryT = null, retryMs = 30000;              // 연결 안 되면 30초 → 1분 → … 5분마다 다시 시도
  const status = (s, info) => {
    if (s === "offline" && user) { clearTimeout(retryT); retryT = setTimeout(() => serial(() => pullNow("retry")), retryMs); if (retryT && retryT.unref) retryT.unref(); retryMs = Math.min(retryMs * 2, 300000); }
    else if (s === "ok") { clearTimeout(retryT); retryMs = 30000; }
    if (o.onStatus) o.onStatus(s, info);
  };
  const json = v => JSON.stringify(v);
  const serial = fn => (chain = chain.then(() => fn().catch(err => status("offline", err && err.message || String(err)))));

  async function start() {
    const { data } = await o.client.auth.getSession();
    user = data && data.session ? data.session.user : null;
    o.client.auth.onAuthStateChange((ev, session) => {
      const u = session ? session.user : null;
      if (u && (!user || user.id !== u.id)) { user = u; serial(() => pullNow("login")); }
      else if (!u && user) { user = null; clearTimeout(timer); status("out"); }
    });
    if (user) await serial(() => pullNow("start")); else status("out");
  }

  // 이 기기에 저장할 때마다 (store.js save → 여기)
  function changed() {
    if (!user) return;
    M = readMeta();
    if (M.owner !== user.id) return;                 // 아직 첫 맞추기 전
    const p = splitStore(o.getStore()); let any = false;
    for (const k of PARTS) if (!M.dirty[k] && json(p[k]) !== last[k]) { M.dirty[k] = true; any = true; }
    if (any) writeMeta();
    if (PARTS.some(k => M.dirty[k])) { status("pending"); clearTimeout(timer); timer = setTimeout(() => serial(pushNow), debounce); }
  }

  async function pushNow(depth) {
    if (!user) return;
    M = readMeta();
    if (M.owner !== user.id) return pullNow("first", depth);
    const p = splitStore(o.getStore());
    for (const k of PARTS) {
      if (!M.dirty[k]) continue;
      const j = json(p[k]), base = Number(M.rev[k]) || 0;
      status("saving");
      const res = base
        ? await o.client.from(TABLE).update({ value: JSON.parse(j), rev: base + 1, updated_at: new Date().toISOString() }).eq("key", k).eq("rev", base).select("rev")
        : await o.client.from(TABLE).insert({ key: k, value: JSON.parse(j), rev: 1 }).select("rev");
      if (res.error) {
        if (res.error.code === "23505") return pullNow("conflict", depth);          // 다른 기기가 먼저 만듦
        status("offline", res.error.message); return;
      }
      if (!res.data || !res.data.length) return pullNow("conflict", depth);        // 다른 기기가 먼저 고침
      M = readMeta(); M.rev[k] = res.data[0].rev;
      M.dirty[k] = json(splitStore(o.getStore())[k]) !== j;                          // 올리는 사이에 또 바뀌었으면 다시
      last[k] = j; writeMeta();
    }
    if (PARTS.some(k => M.dirty[k])) { status("pending"); clearTimeout(timer); timer = setTimeout(() => serial(pushNow), 300); }
    else status("ok", Date.now());
  }

  async function pullNow(reason, depth) {
    if (!user) return;
    depth = (depth || 0) + 1;
    if (depth > 4) { status("offline", "서버와 맞추기가 계속 겹쳐요 — 잠시 뒤 다시 해 볼게요"); return; }
    status("saving");
    const res = await o.client.from(TABLE).select("key,value,rev");
    if (res.error) { status("offline", res.error.message); return; }
    lastPull = Date.now();
    const rows = {}; for (const r of res.data || []) rows[r.key] = r;
    const local = o.getStore(), lp = splitStore(local);
    M = readMeta();
    if (M.owner !== user.id) {                        // 이 기기 · 이 계정 첫 맞추기
      const has = !!hasData(local);
      if (has && (rows.main || rows.data) && o.keepCopy) o.keepCopy("first-login");
      M = { owner: user.id, rev: {}, dirty: { main: has, data: has && (Object.keys(lp.data.packs).length > 0 || Object.keys(lp.data.tbs).length > 0) } };
    }
    const act = {};
    for (const k of PARTS) {
      const cloudRev = rows[k] ? Number(rows[k].rev) : 0, base = Number(M.rev[k]) || 0;
      if (!rows[k]) act[k] = M.dirty[k] || base ? "push" : "same";                   // 서버에 칸이 없으면 이 기기 것으로 새로 만듦
      else act[k] = cloudRev === base ? (M.dirty[k] ? "push" : "same") : (M.dirty[k] ? "merge" : "take");
    }
    let next = local;
    if (PARTS.some(k => act[k] === "merge")) {
      const cloudFull = migrate(joinStore(rows.main ? rows.main.value : lp.main, rows.data ? rows.data.value : lp.data));
      const merged = splitStore(mergeStores(cloudFull, migrate(local)));
      const pick = k => act[k] === "merge" ? merged[k] : act[k] === "take" ? rows[k].value : lp[k];
      next = migrate(joinStore(pick("main"), pick("data")));
    } else if (PARTS.some(k => act[k] === "take")) {
      next = migrate(joinStore(act.main === "take" ? rows.main.value : lp.main, act.data === "take" ? rows.data.value : lp.data));
    }
    const np = splitStore(next);
    for (const k of PARTS) {
      M.rev[k] = rows[k] ? Number(rows[k].rev) : 0;
      M.dirty[k] = act[k] === "merge" || (act[k] === "push" && (!!rows[k] || hasPart(lp[k])));
      if (!M.dirty[k]) last[k] = json(np[k]);
    }
    writeMeta();
    if (next !== local) { o.setStore(next); o.saveLocal(); if (o.onRemote) o.onRemote(reason, act); }
    if (PARTS.some(k => M.dirty[k])) return pushNow(depth);
    status("ok", Date.now());
  }

  return {
    start,
    changed,
    get user() { return user; },
    flush: () => { clearTimeout(timer); return serial(pushNow); },                                   // 창을 떠날 때
    pull: reason => (Date.now() - lastPull < gap ? chain : serial(() => pullNow(reason || "focus"))),  // 창으로 돌아올 때 (gap 안에 또 오면 건너뜀)
    signIn: (email, password) => o.client.auth.signInWithPassword({ email, password }),
    signOut: async () => { await serial(pushNow); return o.client.auth.signOut(); },
    idle: () => chain,
  };
}
