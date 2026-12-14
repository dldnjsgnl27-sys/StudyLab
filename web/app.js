// StudyLab — 공부 사이트 틀 (E-chon과 같은 방식: 빌드 없이 web/ 폴더 그대로 · GitHub에 올리면 Vercel이 자동 배포)
//   맨 위 탭: 미국회계사(TCP·REG·AUD·FAR) · 세무사 2차(준비 중)
//   과목 화면은 mcq-page.js · 규칙은 mcq-core.js · 저장은 store.js (지금은 이 브라우저 · 나중에 Supabase)
//   주소 끝에 ?demo=1 을 붙이면 샘플 문제로 화면만 봄 (저장 안 함)
import * as C from "./mcq-core.js";
import { S, loadStore, save, keepBeforeRestore, STORE_KEY } from "./store.js";
import { $, esc, toast, askChoice, modalOpen, closeTopModal, download } from "./ui.js";
import { mountStudy, onKey, rebuild } from "./mcq-page.js";

const TOPS = [
  { id: "cpa", label: "미국회계사", subjects: C.SUBJECTS },
  { id: "ktax", label: "세무사 2차", subjects: [] },
];
const app = $("app");

function render() {
  const ui = S.store.ui;
  const top = TOPS.find(t => t.id === ui.top) || TOPS[0];
  app.innerHTML = `
    <header class="top">
      <div class="logo"><b>S</b>tudyLab</div>
      ${TOPS.map(t => `<div class="nav ${t.id === top.id ? "on" : ""}"><button type="button" data-top="${t.id}">${esc(t.label)}</button></div>`).join("")}
      <div class="who">
        ${S.demo ? `<span class="chip warn" title="샘플 문제로 보는 화면이에요. 고친 내용은 저장되지 않아요">시안 화면 · 저장 안 됨</span>` : ""}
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
  if (top.subjects.length) mountStudy($("view"), { onSubject: render });
  else $("view").innerHTML = `<div class="row"><main class="main"><div class="empty card"><b>세무사 2차</b>는 준비 중이에요.<div class="sub" style="margin-top:6px">과목 구성을 정하면 여기에 과목 탭이 생겨요.</div></div></main></div>`;
}

/* ───────── 백업 · 복원 ───────── */
const stamp = () => { const d = new Date(), p = n => String(n).padStart(2, "0"); return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`; };
const hasData = s => Object.keys(s.packs).length || s.rounds.length || Object.keys(s.attempts).length || Object.keys(s.interp).length || Object.keys(s.explain).length
  || Object.keys(s.intent).length || Object.values(s.wordbook).some(a => a.length) || Object.values(s.cards).some(a => a.length) || Object.keys(s.theory).length;
function backup() {
  download(`StudyLab_backup_${stamp()}.json`, JSON.stringify(S.store, null, 2));
  toast("백업 파일을 받았어요");
}
function summary(s) {
  const tbsN = Object.values(s.tbs).reduce((t, a) => t + a.length, 0);
  const notes = Object.keys(s.interp).length + Object.keys(s.explain).length + Object.keys(s.intent).length;
  const words = Object.values(s.wordbook).reduce((t, a) => t + a.length, 0), cards = Object.values(s.cards).reduce((t, a) => t + a.length, 0);
  return `섹션 ${Object.keys(s.packs).length}개 · 회독 ${s.rounds.length}개 · 풀이 기록 ${Object.keys(s.attempts).length}개 · 해석·해설·출제의도 ${notes}개${words ? ` · 영어단어 ${words}개` : ""}${cards ? ` · 개념 카드 ${cards}장` : ""}${tbsN ? ` · TBS ${tbsN}개` : ""}`;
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

/* ───────── 시작 ───────── */
async function start() {
  S.demo = new URLSearchParams(location.search).has("demo") || document.documentElement.dataset.demo === "1";
  if (S.demo) {
    const d = await import("./demo-data.js");
    S.store = C.freshStore();
    Object.assign(S.store, { packs: d.DEMO_PACKS, tbs: d.DEMO_TBS, wordbook: d.DEMO_WORDS, cards: d.DEMO_CARDS, theory: d.DEMO_THEORY, interp: d.DEMO_INTERP, explain: d.DEMO_EXPLAIN, intent: d.DEMO_INTENT });
  } else loadStore();
  rebuild(); render();
}
start();
