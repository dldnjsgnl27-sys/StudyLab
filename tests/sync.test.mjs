// node --test tests/*.test.mjs — 기기 사이 동기화 (web/sync.js) 를 가짜 서버로: PC · 휴대폰 번갈아 쓰기
import { test } from "node:test";
import assert from "node:assert/strict";
import * as C from "../web/mcq-core.js";
import { createSync } from "../web/sync.js";

// ── 가짜 Supabase (study_state 표 · 본인 행만 · rev 조건 update · 끊김 흉내)
function fakeServer() {
  const db = {}, calls = [];
  const srv = { db, calls, offline: false };
  srv.client = (userId, email) => {
    let session = null; const ls = [];
    const fire = (ev) => ls.forEach(f => f(ev, session));
    const q = table => {
      let op = "select", payload = null; const filt = [];
      const b = {
        select() { return b; },
        update(v) { op = "update"; payload = v; return b; },
        insert(v) { op = "insert"; payload = v; return b; },
        eq(c, v) { filt.push([c, v]); return b; },
        then(res, rej) { return Promise.resolve().then(run).then(res, rej); },
      };
      function run() {
        if (srv.offline) return { data: null, error: { message: "Failed to fetch" } };
        if (srv.deny) return { data: null, error: { code: "42501", message: "permission denied for table study_state" } };
        if (!session) return { data: null, error: { message: "로그인 필요" } };
        const mine = db[session.user.id] || (db[session.user.id] = {});
        calls.push(op + ":" + (payload && payload.key || (filt.find(f => f[0] === "key") || [])[1] || "*"));
        if (op === "select") return { data: Object.entries(mine).map(([key, r]) => ({ key, value: JSON.parse(JSON.stringify(r.value)), rev: r.rev })), error: null };
        if (op === "insert") {
          if (mine[payload.key]) return { data: null, error: { code: "23505", message: "duplicate key" } };
          mine[payload.key] = { value: JSON.parse(JSON.stringify(payload.value)), rev: payload.rev };
          return { data: [{ rev: payload.rev }], error: null };
        }
        const key = filt.find(f => f[0] === "key")[1], rev = filt.find(f => f[0] === "rev")[1];
        const row = mine[key];
        if (!row || row.rev !== rev) return { data: [], error: null };
        row.value = JSON.parse(JSON.stringify(payload.value)); row.rev = payload.rev;
        return { data: [{ rev: row.rev }], error: null };
      }
      return b;
    };
    return {
      auth: {
        getSession: async () => ({ data: { session } }),
        onAuthStateChange(cb) { ls.push(cb); cb("INITIAL_SESSION", session); return { data: { subscription: { unsubscribe() {} } } }; },
        signInWithPassword: async () => { session = { user: { id: userId, email } }; fire("SIGNED_IN"); return { data: { session }, error: null }; },
        signOut: async () => { session = null; fire("SIGNED_OUT"); return { error: null }; },
      },
      from: q,
    };
  };
  return srv;
}

// ── 기기 하나 (자기 localStorage · 자기 기록)
function device(srv, name, start, shared) {
  const ls = shared || new Map();
  const storage = { getItem: k => ls.has(k) ? ls.get(k) : null, setItem: (k, v) => ls.set(k, String(v)) };
  const d = { name, store: C.migrate(start || C.freshStore()), remote: 0, states: [], kept: 0 };
  d.save = () => { storage.setItem("studylab_store_v1", JSON.stringify(d.store)); d.sync.changed(); };
  d.sync = createSync({
    client: srv.client("u1", "me@example.com"), storage, metaKey: "studylab_sync_v1", debounceMs: 5, pullGapMs: 0,
    getStore: () => d.store, setStore: s => { d.store = s; }, saveLocal: () => d.save(),
    onRemote: () => { d.remote++; }, onStatus: s => d.states.push(s), keepCopy: () => { d.kept++; },
  });
  d.ls = ls;
  d.login = async () => { await d.sync.start(); await d.sync.signIn("me@example.com", "pw"); await settle(d); };
  return d;
}
const settle = async d => { for (let i = 0; i < 6; i++) { await new Promise(r => setTimeout(r, 15)); await d.sync.idle(); } };
const words = d => (d.store.wordbook.TCP2 || []).map(w => w.term).sort();
const pack = { label: "TCP 2", subject: "TCP", questions: [{ number: "T2-1", options: { A: 1, B: 2, C: 3, D: 4 }, answer: "A" }, { number: "T2-2", options: { A: 1, B: 2, C: 3, D: 4 }, answer: "B" }] };
function pcStart() {
  const s = C.freshStore();
  s.packs.TCP2 = pack; s.rounds.push({ id: "r1", section: "TCP2", name: "1회독", createdAt: 1 });
  s.attempts["r1::T2-1"] = { picked: "A", correct: true, timeMs: 1000, at: 1 };
  s.wordbook.TCP2 = [{ id: "w1", term: "basis", meaning: "취득가액", done: false, at: 1 }];
  return s;
}

test("PC 첫 로그인 → 서버에 올림 · 휴대폰 첫 로그인 → 받음", async () => {
  const srv = fakeServer(), pc = device(srv, "pc", pcStart()), ph = device(srv, "phone");
  await pc.login();
  assert.deepEqual(Object.keys(srv.db.u1).sort(), ["data", "main"]);
  assert.equal(srv.db.u1.main.value.attempts["r1::T2-1"].picked, "A");
  assert.equal(srv.db.u1.data.value.packs.TCP2.questions.length, 2);
  assert.equal(pc.kept, 0);                                                     // 서버가 비어 있었으니 합칠 것 없음
  await ph.login();
  assert.equal(ph.remote, 1);
  assert.deepEqual(words(ph), ["basis"]);
  assert.equal(ph.store.packs.TCP2.questions.length, 2);
  assert.equal(ph.states.at(-1), "ok");
});

test("번갈아 쓰기: 휴대폰에서 푼 것 → PC 창으로 돌아오면 보임 · 문제 데이터는 바뀔 때만 올림", async () => {
  const srv = fakeServer(), pc = device(srv, "pc", pcStart()), ph = device(srv, "phone");
  await pc.login(); await ph.login();
  srv.calls.length = 0;
  ph.store.attempts["r1::T2-2"] = { picked: "C", correct: false, timeMs: 2000, at: 2 };
  ph.store.ui.q.TCP2 = "T2-2";
  ph.save(); await settle(ph);
  assert.deepEqual(srv.calls, ["update:main"]);                                 // data(문제)는 그대로라 안 올림
  assert.equal(srv.db.u1.main.rev, 2);
  await pc.sync.pull("focus"); await settle(pc);
  assert.equal(pc.store.attempts["r1::T2-2"].picked, "C");
  assert.equal(pc.store.ui.q.TCP2, "T2-2");                                     // 휴대폰에서 보던 문제부터 이어서
  // 지운 것도 따라감 (겹침이 없을 때)
  pc.store.wordbook.TCP2 = []; pc.save(); await settle(pc);
  await ph.sync.pull("focus"); await settle(ph);
  assert.deepEqual(words(ph), []);
});

test("둘 다 인터넷 끊긴 채 고침 → 다시 연결되면 합쳐서 둘 다 남음", async () => {
  const srv = fakeServer(), pc = device(srv, "pc", pcStart()), ph = device(srv, "phone");
  await pc.login(); await ph.login();
  srv.offline = true;
  pc.store.wordbook.TCP2.push({ id: "wA", term: "accrual", meaning: "발생주의", done: false, at: 5 }); pc.save(); await settle(pc);
  assert.equal(pc.states.at(-1), "offline");
  srv.offline = false;
  ph.store.wordbook.TCP2.push({ id: "wB", term: "deferral", meaning: "이연", done: false, at: 6 }); ph.save(); await settle(ph);
  await pc.sync.flush(); await settle(pc);                                     // PC 올리려다 겹침 → 받아서 합친 뒤 올림
  assert.deepEqual(words(pc), ["accrual", "basis", "deferral"]);
  assert.deepEqual(srv.db.u1.main.value.wordbook.TCP2.map(w => w.term).sort(), ["accrual", "basis", "deferral"]);
  await ph.sync.pull("focus"); await settle(ph);
  assert.deepEqual(words(ph), ["accrual", "basis", "deferral"]);
  assert.equal(pc.states.at(-1), "ok");
});

test("휴대폰에 이미 기록이 있는데 처음 로그인 → 서버 것과 합침(한 벌 보관)", async () => {
  const srv = fakeServer(), pc = device(srv, "pc", pcStart());
  await pc.login();
  const own = C.freshStore(); own.wordbook.TCP2 = [{ id: "wP", term: "phone-only", meaning: "폰", done: false, at: 9 }];
  const ph = device(srv, "phone", own);
  await ph.login();
  assert.equal(ph.kept, 1);
  assert.deepEqual(words(ph), ["basis", "phone-only"]);
  assert.equal(ph.store.packs.TCP2.questions.length, 2);                       // 서버의 문제도 받음
  await pc.sync.pull("focus"); await settle(pc);
  assert.deepEqual(words(pc), ["basis", "phone-only"]);
});

test("문제 데이터를 새로 올리면 data 칸만 다시 올림 · 창을 닫았다 열어도 안 올린 변경은 남음", async () => {
  const srv = fakeServer(), pc = device(srv, "pc", pcStart());
  await pc.login();
  srv.calls.length = 0;
  pc.store.packs.TCP3 = { label: "TCP 3", subject: "TCP", questions: [{ number: "T3-1", options: { A: 1, B: 2, C: 3, D: 4 }, answer: "D" }] };
  pc.save(); await settle(pc);
  assert.ok(srv.calls.includes("update:data"));
  assert.ok(srv.db.u1.data.value.packs.TCP3);
  // 끊긴 채 고치고 창을 닫음 → 같은 기기에서 다시 열면 그때 올라감
  srv.offline = true;
  pc.store.explain["T2-1"] = "끊긴 채 쓴 개념"; pc.save(); await settle(pc);
  srv.offline = false;
  const reopened = device(srv, "pc-again", JSON.parse(pc.ls.get("studylab_store_v1")), pc.ls);
  await reopened.login();
  assert.equal(reopened.kept, 0);                                              // 같은 계정 · 같은 기기 → 처음 합치기 아님
  assert.equal(srv.db.u1.main.value.explain["T2-1"], "끊긴 채 쓴 개념");
});

test("「permission denied for table study_state」: 이 기기 기록은 그대로 → 권한 고친 뒤 다시 맞추면 전부 올라감", async () => {
  const srv = fakeServer(); srv.deny = true;
  const pc = device(srv, "pc", pcStart()), before = JSON.stringify(pc.store);
  await pc.login();
  assert.equal(pc.states.at(-1), "offline");
  assert.equal(JSON.stringify(pc.store), before);                              // 이 기기 기록은 안 바뀜
  assert.equal(srv.db.u1 && Object.keys(srv.db.u1).length || 0, 0);
  pc.store.explain["T2-1"] = "권한 고치기 전에 쓴 개념"; pc.save(); await settle(pc);
  srv.deny = false;                                                             // 002_grants.sql 실행
  await pc.sync.pull("retry"); await settle(pc);
  assert.equal(pc.states.at(-1), "ok");
  assert.equal(srv.db.u1.main.value.explain["T2-1"], "권한 고치기 전에 쓴 개념");
  assert.equal(srv.db.u1.data.value.packs.TCP2.questions.length, 2);
  assert.equal(pc.kept, 0);
});
