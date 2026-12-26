// StudyLab — 공부 사이트 틀 (E-chon과 같은 방식: 빌드 없이 web/ 폴더 그대로 · GitHub에 올리면 Vercel이 자동 배포)
//   맨 위 탭: 미국회계사(TCP·REG·AUD·FAR) · 세무사 2차(준비 중) · 「StudyLab」 로고 = 목표관리(goals-page.js)
//   과목 화면은 mcq-page.js · 규칙은 mcq-core.js · 저장은 store.js(이 브라우저) + sync.js(로그인하면 Supabase — PC·휴대폰 같은 기록)
//   맨 위 오른쪽: ☁ 로그인 / 동기화 상태 (config.js에 Supabase 주소·publishable 키가 있을 때만 보임)
//   주소 끝에 ?demo=1 을 붙이면 샘플 문제로 화면만 봄 (저장 안 함)
import * as C from "./mcq-core.js";
import { S, loadStore, save, keepBeforeRestore, STORE_KEY, hooks } from "./store.js";
import { $, esc, toast, askChoice, modalOpen, closeTopModal, download, openModal } from "./ui.js";
import { createSync } from "./sync.js";
import { SUPABASE_URL, SUPABASE_KEY } from "./config.js";
import { mountStudy, onKey, rebuild } from "./mcq-page.js";
import { mountGoals } from "./goals-page.js";
import { leaveTbs } from "./tbs-page.js";
import * as TBSDB from "./tbs-db.js";

const TOPS = [
  { id: "cpa", label: "미국회계사", subjects: C.SUBJECTS },
  { id: "ktax", label: "세무사 2차", subjects: [] },
];
const app = $("app");

function render() {
  const ui = S.store.ui;
  const home = ui.top === "home";
  const top = home ? { id: "home", subjects: [] } : (TOPS.find(t => t.id === ui.top) || TOPS[0]);
  app.innerHTML = `
    <header class="top">
      <button type="button" class="logo ${home ? "on" : ""}" data-top="home" title="목표관리 — 오늘 할 일 · 주별/월별/연간 목표 · 진행도"><b>S</b>tudyLab</button>
      ${TOPS.map(t => `<div class="nav ${t.id === top.id ? "on" : ""}"><button type="button" data-top="${t.id}">${esc(t.label)}</button></div>`).join("")}
      <div class="who">
        ${S.demo ? `<span class="chip warn" title="샘플 문제로 보는 화면이에요. 고친 내용은 저장되지 않아요">시안 화면 · 저장 안 됨</span>` : ""}
        <span class="bar" id="syncArea"></span>
        <button type="button" class="btn sm" id="btnBackup" title="이 브라우저에 저장된 학습기록 전체를 파일로 받아요">백업 받기</button>
        <button type="button" class="btn sm" id="btnRestore" title="백업 파일(예전 「TCP · MCQ Lab」 백업도 돼요)로 학습기록을 넣어요">복원</button>
        <input type="file" id="restoreFile" accept="application/json,.json" hidden>
      </div>
    </header>
    ${top.subjects.length ? `<nav class="tabs subj">${top.subjects.map(s => `<button type="button" data-subj="${s}" class="${s === ui.subj ? "on" : ""}">${s}</button>`).join("")}</nav>` : ""}
    ${S.notice ? `<div class="notice top-notice">${esc(S.notice)}</div>` : ""}
    <div id="view"></div>`;
  app.querySelectorAll("[data-top]").forEach(b => b.onclick = () => { S.store.ui.top = b.dataset.top; save(); render(); });
  app.querySelectorAll("[data-subj]").forEach(b => b.onclick = () => {
    if (S.store.ui.subj === b.dataset.subj) return;
    S.store.ui.subj = b.dataset.subj; S.store.ui.filter = "all"; save(); render();
  });
  $("btnBackup").onclick = backup;
  $("btnRestore").onclick = () => $("restoreFile").click();
  $("restoreFile").onchange = e => { const f = e.target.files[0]; e.target.value = ""; if (f) restore(f); };
  paintSync();
  if (home || !top.subjects.length) { leaveTbs(); document.body.classList.remove("tbs-ws"); }
  if (home) mountGoals($("view"));
  else if (top.subjects.length) mountStudy($("view"), { onSubject: render });
  else $("view").innerHTML = `<div class="row"><main class="main"><div class="empty card"><b>세무사 2차</b>는 준비 중이에요.<div class="sub" style="margin-top:6px">과목 구성을 정하면 여기에 과목 탭이 생겨요.</div></div></main></div>`;
}

/* ───────── 백업 · 복원 ───────── */
const stamp = () => { const d = new Date(), p = n => String(n).padStart(2, "0"); return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`; };
const hasData = C.hasData;
function backup() {
  download(`StudyLab_backup_${stamp()}.json`, JSON.stringify(S.store, null, 2));
  toast("백업 파일을 받았어요");
}
function summary(s) {
  const tbsN = Object.values(s.tbs).reduce((t, a) => t + a.length, 0);
  const notes = Object.keys(s.interp).length + Object.keys(s.explain).length + Object.keys(s.intent).length;
  const words = Object.values(s.wordbook).reduce((t, a) => t + a.length, 0), cards = Object.values(s.cards).reduce((t, a) => t + a.length, 0);
  const goals = C.countGoals(s.goals);
  return `섹션 ${Object.keys(s.packs).length}개 · 회독 ${s.rounds.length}개 · 풀이 기록 ${Object.keys(s.attempts).length}개 · 해석·해설·출제의도 ${notes}개${words ? ` · 영어단어 ${words}개` : ""}${cards ? ` · 개념 카드 ${cards}장` : ""}${tbsN ? ` · TBS ${tbsN}개` : ""}${goals ? ` · 목표·할 일 ${goals}개` : ""}`;
}
async function restore(file) {
  let data;
  try { data = JSON.parse(await file.text()); } catch (e) { toast("복원 실패: JSON 파일이 아니에요"); return; }
  if (!C.looksLikeBackup(data)) { toast("백업 파일이 아니에요 — 문제 데이터는 왼쪽 「＋ 문제 데이터 올리기」로 올려요"); return; }
  const inc = C.migrate(data);
  const isOld = data.app !== "studylab";
  const cur = !!hasData(S.store);
  const choice = await askChoice("백업 복원",
    `${isOld ? "예전 「MCQ Lab」 백업이에요.\n" : ""}백업 내용: ${summary(inc)}\n` +
    (cur ? `지금 기록: ${summary(S.store)}\n\n· 합치기 — 지금 기록은 그대로 두고, 백업에만 있는 것을 더해요\n· 통째로 바꾸기 — 지금 기록을 백업으로 바꿔요 (지금 기록은 백업 파일로 먼저 받아 둬요)` : "\n지금 이 사이트에는 기록이 없어요."),
    cur ? [{ label: "취소", value: null }, { label: "통째로 바꾸기", value: "replace", kind: "danger" }, { label: "합치기", value: "merge", kind: "primary" }]
        : [{ label: "취소", value: null }, { label: "복원", value: "replace", kind: "primary" }]);
  if (!choice) return;
  keepBeforeRestore();
  if (choice === "replace" && cur) download(`StudyLab_복원전_${stamp()}.json`, JSON.stringify(S.store, null, 2));
  if (choice === "merge") {
    const ui = S.store.ui;
    S.store = C.mergeStores(S.store, inc);
    // 지금 과목에 문제가 없으면, 백업에서 문제가 있는 과목으로
    const banks = C.buildBanks(S.store);
    if (!C.sectionsOf(S.store, banks, ui.subj).some(x => x.ready)) {
      const sj = C.SUBJECTS.find(x => C.sectionsOf(S.store, banks, x).some(y => y.ready));
      if (sj) { S.store.ui.subj = sj; S.store.ui.top = "cpa"; }
    }
  } else S.store = inc;
  S.blocked = false; S.notice = "";
  save(); rebuild(); render();
  toast(choice === "merge" ? "백업을 합쳤어요" : "백업으로 바꿨어요");
}

/* ───────── 키보드 · 다른 창 ───────── */
document.addEventListener("keydown", e => {
  if (modalOpen()) { if (e.key === "Escape") closeTopModal(); return; }
  const t = e.target;
  if (t && (t.tagName === "TEXTAREA" || t.tagName === "INPUT" || t.tagName === "SELECT" || t.isContentEditable)) return;
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (S.store.ui.top === "cpa") onKey(e);
});
// 같은 PC에서 창을 두 개 열었을 때: 다른 창이 저장하면 이 창도 그 기록으로 (옛 기록으로 덮어쓰지 않게)
window.addEventListener("storage", e => {
  if (S.demo || e.key !== STORE_KEY || !e.newValue) return;
  try {
    const ui = S.store.ui;
    S.store = C.migrate(JSON.parse(e.newValue)); S.store.ui = ui;
    rebuild();
    const a = document.activeElement;
    if (modalOpen() || (a && (a.tagName === "TEXTAREA" || (a.tagName === "INPUT" && a.type !== "file")))) return;
    render(); toast("다른 창에서 바뀐 기록을 불러왔어요");
  } catch (err) { console.warn(err); }
});

/* ───────── 기기 사이 동기화 (Supabase) ───────── */
const SB_URL = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";
const syncOn = !!(SUPABASE_URL && SUPABASE_KEY);
let sync = null, syncSt = { s: "off" }, syncFail = "";
const busyTyping = () => { const a = document.activeElement; return modalOpen() || !!(a && (a.tagName === "TEXTAREA" || (a.tagName === "INPUT" && a.type !== "file" && a.type !== "checkbox"))); };
const hhmm = t => { const d = new Date(t); return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"); };
function paintSync() {
  const el = $("syncArea"); if (!el) return;
  if (!syncOn || S.demo) { el.innerHTML = ""; return; }
  if (!sync) {
    el.innerHTML = syncFail ? `<span class="chip err" title="${esc(syncFail)}">⚠ 동기화 안 됨</span>` : `<span class="chip gray">☁ 준비 중…</span>`;
    return;
  }
  const u = sync.user;
  if (!u) {
    el.innerHTML = `<button type="button" class="btn sm" id="btnLogin" title="로그인하면 PC·휴대폰에서 같은 기록을 이어서 써요">☁ 로그인</button>`;
    $("btnLogin").onclick = openLogin; return;
  }
  const L = { ok: ["ok", "☁ 동기화됨" + (syncSt.at ? " " + hhmm(syncSt.at) : "")], pending: ["gray", "☁ 저장 대기"], saving: ["gray", "☁ 맞추는 중…"],
    offline: ["err", /권한 설정/.test(syncSt.info || "") ? "⚠ Supabase 권한 필요" : /표가 없어요/.test(syncSt.info || "") ? "⚠ Supabase 표 없음" : "⚠ 서버 연결 안 됨"] }[syncSt.s] || ["gray", "☁"];
  const tip = syncSt.s === "offline"
    ? `이 기기에는 그대로 저장되고 있어요. 연결되면 자동으로 올려요.\n(${syncSt.info || ""})\nSupabase 무료 프로젝트는 1주일 안 쓰면 잠들어요 — 대시보드에서 다시 켜면 돼요`
    : `${u.email || ""} — PC·휴대폰 같은 기록`;
  el.innerHTML = `<span class="chip ${L[0]}" title="${esc(tip)}">${L[1]}</span><button type="button" class="lnk u" id="btnLogout" style="font-size:12px">로그아웃</button>`;
  $("btnLogout").onclick = async () => { await sync.signOut(); toast("로그아웃했어요 — 이 기기 기록은 그대로예요"); paintSync(); };
}
function openLogin() {
  const m = openModal("☁ 로그인 — PC·휴대폰 같은 기록", `
    <div class="sub">Supabase에 만든 StudyLab 계정으로 로그인해요. 기기마다 한 번만 하면 돼요.</div>
    <label class="fld col">이메일<input class="inp" id="lgEmail" type="email" autocomplete="username"></label>
    <label class="fld col">비밀번호<input class="inp" id="lgPw" type="password" autocomplete="current-password"></label>
    <div class="sub" id="lgMsg" style="color:var(--err-fg);min-height:16px"></div>
    <div class="bar"><button type="button" class="btnp" id="lgGo">로그인</button></div>
    <div class="sub">처음 로그인하면 이 기기 기록과 서버 기록을 합쳐요 (어느 쪽도 지우지 않아요).</div>`, { width: 420 });
  const go = async () => {
    const email = $("lgEmail").value.trim(), pw = $("lgPw").value;
    if (!email || !pw) { $("lgMsg").textContent = "이메일과 비밀번호를 써 주세요"; return; }
    $("lgGo").disabled = true; $("lgMsg").textContent = "";
    try {
      const { error } = await sync.signIn(email, pw);
      if (error) { $("lgMsg").textContent = /invalid/i.test(error.message) ? "이메일 또는 비밀번호가 맞지 않아요" : "로그인 실패: " + error.message; $("lgGo").disabled = false; return; }
      m.close(); toast("로그인했어요 — 기록을 맞추는 중이에요");
    } catch (e) { $("lgMsg").textContent = "서버에 연결하지 못했어요 — 인터넷 연결을 확인해 주세요"; $("lgGo").disabled = false; }
  };
  $("lgGo").onclick = go;
  [$("lgEmail"), $("lgPw")].forEach(i => i.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); go(); } }));
  $("lgEmail").focus();
}
async function startSync() {
  if (S.demo) return;
  if (!syncOn) { TBSDB.setClient(null, null); return; }
  paintSync();
  let client;
  try {
    const { createClient } = await import(SB_URL);
    client = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true, storageKey: "studylab-auth" } });
  } catch (e) { syncFail = "동기화 도구를 불러오지 못했어요 — 인터넷 연결을 확인하고 새로고침해 주세요. (이 기기에는 그대로 저장돼요)"; paintSync(); TBSDB.fail(syncFail); return; }
  let mem = {};                                     // 저장이 막힌 브라우저용
  const storage = { getItem: k => { try { return localStorage.getItem(k); } catch (e) { return mem[k] ?? null; } }, setItem: (k, v) => { mem[k] = v; try { localStorage.setItem(k, v); } catch (e) { /* 메모리로 */ } } };
  sync = createSync({
    client, storage, metaKey: "studylab_sync_v1",
    getStore: () => S.store,
    setStore: st => { S.store = st; },
    saveLocal: () => save(),
    keepCopy: () => { try { localStorage.setItem(STORE_KEY + "_before_sync", JSON.stringify(S.store)); } catch (e) { /* 공간 부족 */ } },
    onStatus: (s, info) => {
      if (s === "offline" && /permission denied/i.test(info || "")) info = "Supabase 권한 설정이 필요해요 — SQL Editor에서 supabase/002_grants.sql을 실행해 주세요 (이 기기 기록은 그대로 있어요)";
      else if (s === "offline" && /does not exist|schema cache|PGRST20\d|relation/i.test(info || "")) info = "Supabase에 표가 없어요 — SQL Editor에서 supabase/001_study_state.sql을 실행해 주세요";
      if (s === "offline" && info !== syncSt.info) toast(/권한 설정|표가 없어요/.test(info) ? info : "서버에 못 올렸어요 — 이 기기에는 저장돼요. 연결되면 자동으로 올려요");
      syncSt = { s, info, at: s === "ok" ? info : syncSt.at }; paintSync();
    },
    onRemote: reason => {
      rebuild();
      if (busyTyping()) { toast("다른 기기 기록을 받았어요 — 쓰던 것을 저장하면 화면에 보여요"); return; }
      render();
      toast(reason === "login" ? "서버 기록과 맞췄어요" : reason === "conflict" ? "다른 기기 기록과 합쳤어요" : "다른 기기에서 공부한 기록을 불러왔어요");
    },
  });
  client.auth.onAuthStateChange((ev, session) => { setTimeout(() => TBSDB.setClient(client, session ? session.user : null), 0); });      // TBS 문제·기록 (tbs-db.js)
  hooks.afterSave = () => sync.changed();
  document.addEventListener("visibilitychange", () => { if (!sync.user) return; if (document.hidden) sync.flush(); else sync.pull("focus"); });
  window.addEventListener("pagehide", () => { if (sync.user) sync.flush(); });
  try { await sync.start(); } catch (e) { syncSt = { s: "offline", info: e.message }; }
  paintSync();
}

/* ───────── 시작 ───────── */
async function start() {
  S.demo = new URLSearchParams(location.search).has("demo") || document.documentElement.dataset.demo === "1";
  if (S.demo) {
    const d = await import("./demo-data.js");
    S.store = C.freshStore();
    Object.assign(S.store, { packs: d.DEMO_PACKS, tbs: d.DEMO_TBS, wordbook: d.DEMO_WORDS, cards: d.DEMO_CARDS, theory: d.DEMO_THEORY, interp: d.DEMO_INTERP, explain: d.DEMO_EXPLAIN, intent: d.DEMO_INTENT });
  } else loadStore();
  rebuild(); render();
  startSync();
}
start();
