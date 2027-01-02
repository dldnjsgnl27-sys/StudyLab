// StudyLab — 과목 화면 (미국회계사 › TCP·REG·AUD·FAR 공통)
//   왼쪽: 섹션 목록(진도) · ＋ 문제 등록(붙여넣기·JSON·Word) · 📋 학습자료 통합 등록(GPT 정리 붙여넣기 한 번 → 문제·해석·개념·출제의도·영어단어장·개념 카드)
//   가운데 탭: MCQ(회독·오답 복습·즐겨찾기·해석·개념(예전 해설)·출제의도) · TBS(과목별) · 이론정리(섹션 × 단원 1~6: 이론 노트 / 개념 카드) · 영어단어장(섹션별·과목 전체)
//   카드 공부 화면(영어단어장·개념 카드 공용)은 flash.js
//   예전 「TCP · MCQ Lab」 규칙 그대로: 처음 푼 답이 성적(attempts, 안 바뀜) · 「오답만」에서 다시 풀기는 retry(성적 미반영)
//   규칙·읽기는 mcq-core.js, 저장은 store.js
import * as C from "./mcq-core.js";
import { S, save } from "./store.js";
import { $, esc, toast, askConfirm, openModal } from "./ui.js";
import { flashView } from "./flash.js";
import { mountTbs, leaveTbs } from "./tbs-page.js";

const TAB_LABEL = { summary: "총괄표", mcq: "MCQ", tbs: "TBS", theory: "이론정리", wordbook: "영어단어장" };
const FILTER_LABEL = { all: "전체", wrong: "오답만", fav: "즐겨찾기만" };

let host = null, hooks = {}, BANKS = {};
let uiOpen = { interp: false, words: false, explain: false };   // 해석·단어·개념 펼침 (화면에서만 · 한 번에 하나만)
let flash = null;                                  // 카드 공부 중이면 { ctl } — 탭·섹션을 바꾸면 끝남
let qStart = 0;                                    // 지금 문제를 연 시각 (풀이 시간)
let tbsState = { key: "", idx: 0, ans: {}, graded: false, reveal: {} };
let thUnit = 1;

const st = () => S.store, U = () => S.store.ui;
export function rebuild() { BANKS = C.buildBanks(st()); }
const sectionsOf = (sj, opt) => C.sectionsOf(st(), BANKS, sj || U().subj, opt);
function curSec() {
  const sj = U().subj, list = sectionsOf(sj);
  let id = U().sec[sj];
  if (!list.some(x => x.id === id)) {
    const pick = list.find(x => x.ready) || list[0];
    id = pick ? pick.id : null;
    if (id) U().sec[sj] = id; else delete U().sec[sj];
  }
  return id;
}
const bankAll = sec => BANKS[sec === undefined ? curSec() : sec] || [];
const bank = sec => bankAll(sec).filter(q => !C.isReview(q));
const roundsOf = sec => { const s = sec === undefined ? curSec() : sec; return st().rounds.filter(r => r.section === s); };
function roundIdOf(sec, create) {
  if (!sec) return null;
  const rs = roundsOf(sec); let rid = U().round[sec];
  if (rs.some(r => r.id === rid)) return rid;
  if (rs.length) rid = rs[0].id;
  else if (create && bank(sec).length) { const r = { id: C.newId("r"), section: sec, name: "1회독", createdAt: Date.now() }; st().rounds.push(r); rid = r.id; save(); }
  else return null;
  U().round[sec] = rid;
  return rid;
}
const curRound = () => roundIdOf(curSec(), true);
// 부분회독은 별도 회독 ID로 저장한다. 이전 회독에는 range가 없다.
function inRange(q, r) {
  return !r?.range || (q.n >= r.range.from && q.n <= r.range.to);
}
function roundBank(sec = curSec(), id = roundIdOf(sec, false)) {
  const r = roundsOf(sec).find(x => x.id === id);
  return bank(sec).filter(q => inRange(q, r));
}
function selectRound(id) {
  const sec = curSec();
  U().round[sec] = id;
  U().filter = "all";
  const list = getList();
  const q = list.find(x => !attemptOf(x.qid)) || list[0];
  if (q) U().q[sec] = q.qid;
  resetPanels(); save(); renderSide(); renderMcq();
}
function startPart(from, to) {
  const section = curSec(), range = { from, to };
  if (![from, to].every(n => Number.isSafeInteger(n) && n > 0) || from > to)
    return "시작과 끝 번호를 1 이상의 정수로 순서대로 입력하세요.";
  const items = bank(section).filter(q => inRange(q, { range }));
  if (!items.some(q => q.n === from) || !items.some(q => q.n === to))
    return "시작과 끝에는 풀이 가능한 문제 번호를 입력하세요.";
  const serial = roundsOf(section).filter(r => r.range?.from === from && r.range.to === to).length + 1;
  const name = "부분 " + from + "~" + to + "번 · " + serial + "회";
  const id = C.newId("r");
  st().rounds.push({ id, section, range, name, createdAt: Date.now() });
  selectRound(id);
  toast(name + " · " + items.length + "문항을 시작해요");
}
function openPart() {
  const sec = curSec(), items = bank(sec);
  if (!items.length) return;
  const min = Math.min(...items.map(q => q.n)), max = Math.max(...items.map(q => q.n));
  const current = roundsOf(sec).find(r => r.id === curRound())?.range;
  const m = openModal("부분회독 · " + secLabel(sec), `
    <form id="partForm" novalidate>
      <p class="sub">기존 회독을 보존하고 선택한 번호만 미풀이로 시작해요. 회독 목록에서 언제든 돌아갈 수 있어요.</p>
      <div class="bar">
        <label class="fld">시작 번호 <input id="partFrom" class="inp" type="number" min="1" inputmode="numeric" style="width:90px" value="${current?.from ?? min}"></label>
        <label class="fld">끝 번호 <input id="partTo" class="inp" type="number" min="1" inputmode="numeric" style="width:90px" placeholder="${max}" value="${current?.to ?? ""}"></label>
      </div>
      <p class="sub" id="partInfo" role="status"></p>
      <button class="btnp" type="submit">부분회독 시작</button>
    </form>`, { width: 500 });
  const f = $("partForm"), a = $("partFrom"), b = $("partTo"), info = $("partInfo");
  f.oninput = () => {
    const n = items.filter(q => q.n >= a.valueAsNumber && q.n <= b.valueAsNumber).length;
    info.textContent = "등록 범위 " + min + "~" + max + "번 · " + (b.value ? "선택 " + n + "문항" : "끝 번호까지 포함해요");
  };
  f.onsubmit = e => {
    e.preventDefault();
    if (curSec() !== sec) return m.close();
    const error = startPart(a.valueAsNumber, b.valueAsNumber);
    if (error) info.textContent = error;
    else m.close();
  };
  f.oninput(); b.focus(); b.select();
}
function nextStudyRound() {
  const part = roundsOf().find(r => r.id === curRound())?.range;
  if (!part) return addRound();
  const error = startPart(part.from, part.to);
  if (error) toast(error);
}
const aKey = qid => curRound() + "::" + qid;
const attemptOf = qid => { const r = curRound(); return r ? st().attempts[r + "::" + qid] : undefined; };
const retryOf = qid => { const r = curRound(); return r ? st().retry[r + "::" + qid] : undefined; };
const qById = qid => bankAll().find(q => q.qid === qid);
const secLabel = id => { const s = sectionsOf(U().subj, { withHidden: true }).find(x => x.id === id); return s ? s.label : id; };
const resetPanels = () => { uiOpen = { interp: false, words: false, explain: false }; };
// 글자 크기 (문제·해석·카드·이론 글) — 가−/가＋ · 저장됨 (U().fs 0~4)
const FS = [0.9, 1, 1.12, 1.25, 1.4], FS_DEF = 2;
const fsIdx = () => { const i = Number(U().fs); return Number.isInteger(i) && i >= 0 && i < FS.length ? i : FS_DEF; };
function applyFs() { document.documentElement.style.setProperty("--fs", FS[fsIdx()]); }

/* ═════════ 틀 ═════════ */
export function mountStudy(el, h) { host = el; hooks = h || {}; rebuild(); applyFs(); renderAll(); }

// TCP의 TBS 탭은 tbs-page.js (지금 고른 섹션의 시뮬레이션만) · 다른 과목은 예전 TBS 탭(renderTbs) 그대로
const tbsHere = () => U().subj === "TCP" && U().tab === "tbs";
function renderAll() {
  if (!host) return;
  if (U().tbsOn) { U().tab = "tbs"; }                 // 잠깐 있던 왼쪽 TBS 메뉴를 보고 있었으면 TBS 탭으로
  delete U().tbsOn;
  if (!tbsHere()) { leaveTbs(); document.body.classList.remove("tbs-ws"); }
  host.innerHTML = `<div class="row">
    <aside class="side" id="side"></aside>
    <main class="main">
      <div class="card sheet">
        <div class="tabs in" id="inTabs">${C.TABS.map(t => `<button type="button" data-tab="${t}" class="${U().tab === t ? "on" : ""}">${TAB_LABEL[t]}</button>`).join("")}
          <button type="button" class="btn sm tabs-end" id="btnStats">통계</button></div>
        <div class="panel" id="pane"></div>
      </div>
    </main></div>`;
  $("inTabs").querySelectorAll("[data-tab]").forEach(b => b.onclick = () => {
    U().tab = b.dataset.tab; save();
    $("inTabs").querySelectorAll("[data-tab]").forEach(x => x.classList.toggle("on", x === b));
    renderPane();
  });
  $("btnStats").onclick = openStats;
  const pane = $("pane");
  pane.addEventListener("change", e => { if (e.target.id === "mSec") selectSection(e.target.value); });
  pane.addEventListener("click", e => { if (e.target.closest("[data-up]")) openRegister("mcq"); });
  renderSide(); renderPane();
}

function renderSide() {
  const el = $("side"); if (!el) return;
  const sj = U().subj, list = sectionsOf(sj), cur = curSec();
  const hiddenN = sectionsOf(sj, { withHidden: true }).filter(x => x.hidden).length;
  const rows = list.map(s => {
    let sub, bar = "";
    if (!s.ready) sub = `<span class="sub">문제 없음${s.review ? ` · 검토 필요 ${s.review}` : ""}</span>`;
    else {
      const rid = roundIdOf(s.id, false);
      const r = rid ? C.roundStats(st(), roundBank(s.id, rid), rid) : { solved: 0, acc: 0 };
      const rn = rid ? ((st().rounds.find(x => x.id === rid) || {}).name || "") : "1회독";
      sub = `<span class="sub">${s.total}문항 · ${esc(rn)} ${r.solved}/${r.total}${r.solved ? ` · ${r.acc}%` : ""}${s.review ? ` · 검토 필요 ${s.review} 제외` : ""}</span>`;
      bar = `<span class="track"><span class="fill" style="width:${Math.round(r.solved / Math.max(1, r.total) * 100)}%"></span></span>`;
    }
    return `<div class="client ${s.id === cur ? "on" : ""}"><button type="button" class="pick" data-sec="${esc(s.id)}"><span class="nm">${esc(s.label)}</span>${sub}${bar}</button></div>`;
  }).join("");
  el.innerHTML = `
    <div class="sgrp list"><div class="sec">${esc(sj)} 섹션</div>
      <div class="clients">${rows || `<div class="sub">아직 섹션이 없어요</div>`}</div></div>
    <div class="sgrp tools">
      <button type="button" class="btnp" id="btnData" title="문제를 붙여넣거나 JSON·Word 파일로 — 새 번호만 추가돼요">＋ 문제 등록</button>
      <button type="button" class="btn" id="btnBulk" title="ChatGPT 정리를 붙여넣으면 문제 원문·정답·해석·직독직해·단어·개념·출제의도·플래시카드를 번호대로 한 번에">📋 학습자료 통합 등록</button>
      ${hiddenN ? `<button type="button" class="lnk u" id="btnUnhide">숨긴 섹션 다시 보기 (${hiddenN})</button>` : ""}
    </div>`;
  el.querySelectorAll("[data-sec]").forEach(b => b.onclick = () => selectSection(b.dataset.sec));
  $("btnData").onclick = () => openRegister("mcq");
  $("btnBulk").onclick = () => openRegister("all");
  const uh = $("btnUnhide"); if (uh) uh.onclick = unhideSections;
}

function selectSection(id) {
  U().sec[U().subj] = id; U().filter = "all"; resetPanels();
  roundIdOf(id, true); save(); renderSide(); renderPane();
}
// 좁은 화면(휴대폰)에서는 왼쪽 목록 대신 이 선택상자
function secPicker() {
  const list = sectionsOf(); if (!list.length) return "";
  const cur = curSec();
  return `<label class="fld only-m">섹션 <select class="inp" id="mSec">${list.map(s => `<option value="${esc(s.id)}" ${s.id === cur ? "selected" : ""}>${esc(s.label)}${s.ready ? "" : " (문제 없음)"}</option>`).join("")}</select></label>`;
}
function firstHint() {
  const how = `왼쪽 <b>＋ 문제 등록</b>(붙여넣기·JSON·Word)이나 <b>📋 학습자료 통합 등록</b>(ChatGPT 정리 붙여넣기)으로 문제를 넣으면 나타나요.`;
  if (Object.keys(st().packs).length) return how;
  return how + `<br>예전 「TCP · MCQ Lab」 기록이 있으면: 예전 파일에서 <b>백업</b> → 여기 맨 위 <b>복원</b> → <b>합치기</b>`;
}
function emptyBox(title, sub, up) {
  return `<div class="empty card">${title}${sub ? `<div class="sub" style="margin-top:6px;line-height:1.7">${sub}</div>` : ""}${up ? `<div style="margin-top:14px"><button type="button" class="btnp" data-up>＋ 문제 등록</button></div>` : ""}</div>`;
}
function renderPane() {
  flash = null;                                      // 다른 화면을 그리면 카드 공부는 끝
  const t = U().tab;
  if (!tbsHere()) { leaveTbs(); document.body.classList.remove("tbs-ws"); }
  if (t === "summary") renderSummary(); else if (t === "tbs") { if (tbsHere()) mountTbs($("pane"), { unit: curSec(), label: secLabel(curSec()), reset: renderAll, picker: secPicker, legacy: renderTbs }); else renderTbs(); }
 else if (t === "theory") renderTheory(); else if (t === "wordbook") renderWordbook(); else renderMcq();
}

/* ═════════ 총괄표 (섹션 문제별: 가장 최근 정답 · 해석 · 회독횟수 · 정답률 · 평균 풀이시간) ═════════
   맨 위: 진도율(지금 회독 · 한 번이라도 푼 문제) · 1회독 걸리는 시간(평균 풀이시간 × 문항 수 · 다 푼 회독의 실제 시간)
   표 머리글 누르면 정렬 · 문제번호 누르면 그 문제로 · 해석 ✓ 누르면 해석 펼친 채로 */
let sumSort = { k: "n", dir: 1 };
const SUM_COLS = [["n", "문제"], ["latest", "가장 최근 정답"], ["interp", "해석"], ["rounds", "회독횟수"], ["acc", "정답률"], ["avg", "평균 풀이시간"]];
function summaryRows(sec) {
  const rs = roundsOf(sec);
  return bank(sec).map(q => {
    const atts = rs.map(r => ({ r, a: st().attempts[r.id + "::" + q.qid] })).filter(x => x.a);
    const latest = atts.slice().sort((x, y) => (y.a.at || 0) - (x.a.at || 0))[0] || null;
    const ok = atts.filter(x => x.a.correct).length, timed = atts.filter(x => x.a.timeMs > 0);
    const ip = st().interp[q.qid];
    return { q, n: q.n, latest, rounds: atts.length, ok, acc: atts.length ? ok / atts.length : null,
      avg: timed.length ? timed.reduce((t, x) => t + x.a.timeMs, 0) / timed.length : null, interp: !!(ip && (ip.full || ip.literal)) };
  });
}
function renderSummary() {
  const pane = $("pane"); if (!pane) return;
  const sec = curSec();
  if (!sec) { pane.innerHTML = emptyBox(`${esc(U().subj)}에 아직 섹션이 없어요.`, firstHint(), true); return; }
  const b = bank(sec);
  if (!b.length) { pane.innerHTML = secPicker() + emptyBox("이 섹션에 아직 문제가 없어요.", firstHint(), true); return; }
  const rows = summaryRows(sec), rs = roundsOf(sec), rid = roundIdOf(sec, false), total = b.length;
  const cur = rid ? C.roundStats(st(), roundBank(sec, rid), rid) : { solved: 0, timeMs: 0, acc: 0 };
  const curName = rid ? ((rs.find(r => r.id === rid) || {}).name || "") : "1회독";
  const ever = rows.filter(r => r.rounds).length;
  const timed = rows.filter(r => r.avg != null), avgAll = timed.length ? timed.reduce((t, r) => t + r.avg, 0) / timed.length : 0;
  const allAtt = rows.reduce((t, r) => t + r.rounds, 0), allOk = rows.reduce((t, r) => t + r.ok, 0);
  const full = rs.filter(r => !r.range).map(r => ({ r, s: C.roundStats(st(), b, r.id) })).filter(x => x.s.solved === total);
  const lastFull = full[full.length - 1];
  const pct = Math.round(cur.solved / Math.max(1, cur.total ?? total) * 100);
  const val = (r, k) => k === "latest" ? (r.latest ? (r.latest.a.correct ? 2 : 1) : 0) : k === "interp" ? (r.interp ? 1 : 0) : r[k] == null ? -1 : r[k];
  const sorted = rows.slice().sort((x, y) => (val(x, sumSort.k) - val(y, sumSort.k)) * sumSort.dir || x.n - y.n);
  pane.innerHTML = `${secPicker()}
    <div class="bar"><span class="sec">${esc(secLabel(sec))} 총괄표</span><span class="sub">${total}문항 · 회독 ${rs.length}개</span></div>
    <div class="sum-top">
      <div class="sum-box"><span class="sub">진도율 · ${esc(curName)}</span><b>${pct}%</b><span class="sub">${cur.solved} / ${cur.total ?? total}문항</span><span class="track"><span class="fill" style="width:${pct}%"></span></span></div>
      <div class="sum-box"><span class="sub">한 번이라도 푼 문제</span><b>${Math.round(ever / total * 100)}%</b><span class="sub">${ever} / ${total}문항</span></div>
      <div class="sum-box"><span class="sub">1회독 걸리는 시간 (예상)</span><b>${avgAll ? C.fmtTime(avgAll * total) : "–"}</b><span class="sub">${avgAll ? `평균 ${C.fmtTime(avgAll)} × ${total}문항` : "푼 문제가 생기면 계산해요"}</span></div>
      <div class="sum-box"><span class="sub">${lastFull ? `다 푼 회독 실제 시간 · ${esc(lastFull.r.name)}` : "지금 회독 누적 풀이시간"}</span><b>${lastFull ? C.fmtTime(lastFull.s.timeMs) : (cur.timeMs ? C.fmtTime(cur.timeMs) : "–")}</b><span class="sub">${lastFull ? `다 푼 회독 ${full.length}개` : "아직 다 푼 회독 없음"}</span></div>
      <div class="sum-box"><span class="sub">전체 정답률</span><b>${allAtt ? Math.round(allOk / allAtt * 100) + "%" : "–"}</b><span class="sub">풀이 ${allAtt}번 중 ${allOk}번 정답</span></div>
    </div>
    <div class="scroll sum-table"><table class="tb"><thead><tr>${SUM_COLS.map(([k, l]) => `<th class="${k === "n" || k === "latest" ? "" : "r"} srt" data-k="${k}" title="눌러서 정렬">${l}${sumSort.k === k ? (sumSort.dir > 0 ? " ▲" : " ▼") : ""}</th>`).join("")}</tr></thead>
      <tbody>${sorted.map(r => {
        const L = r.latest;
        const latest = L ? `<span class="chip ${L.a.correct ? "ok" : "err"}" title="${esc(L.r.name)}${L.a.correct ? "" : ` · 정답 ${esc(r.q.answer)}`}">${L.a.correct ? "✓" : "✗"} ${esc(L.a.picked)}</span>${L.a.correct ? "" : `<span class="sub"> 정답 ${esc(r.q.answer)}</span>`} <span class="sub">${esc(L.r.name)}</span>` : `<span class="sub">안 풂</span>`;
        return `<tr><td><button type="button" class="lnk u qlink" data-go="${esc(r.q.qid)}">${esc(r.q.qid)}</button></td><td>${latest}</td>
          <td class="r">${r.interp ? `<button type="button" class="lnk u" data-go="${esc(r.q.qid)}" data-p="interp" title="해석 보기">✓</button>` : `<span class="sub">—</span>`}</td>
          <td class="r">${r.rounds}</td><td class="r">${r.acc == null ? "–" : `${Math.round(r.acc * 100)}%`}<span class="sub"> ${r.rounds ? `(${r.ok}/${r.rounds})` : ""}</span></td>
          <td class="r">${r.avg == null ? "–" : C.fmtTime(r.avg)}</td></tr>`;
      }).join("")}</tbody></table></div>`;
  pane.querySelectorAll("th.srt").forEach(th => th.onclick = () => { const k = th.dataset.k; sumSort = { k, dir: sumSort.k === k ? -sumSort.dir : (k === "acc" || k === "latest" ? 1 : k === "n" ? 1 : -1) }; renderSummary(); });
  pane.querySelectorAll("[data-go]").forEach(a => a.onclick = () => goToQuestion(sec, a.dataset.go, a.dataset.p || null));
}

/* ═════════ MCQ ═════════ */
function renderMcq() {
  const pane = $("pane"); if (!pane) return;
  const sec = curSec();
  if (!sec) { pane.innerHTML = emptyBox(`${esc(U().subj)}에 아직 섹션이 없어요.`, firstHint(), true); qStart = 0; return; }
  const ready = bank().length > 0, rid = curRound(), rs = roundsOf();
  pane.innerHTML = `${secPicker()}
    <div class="bar">
      <label class="fld">회독 <select class="inp" id="roundSel" ${ready ? "" : "disabled"}></select></label>
      <button type="button" class="btn" id="btnAddRound" ${ready ? "" : "disabled"}>＋ 새 회독</button>
      <button type="button" class="btn" id="btnPartRound" ${ready ? "" : "disabled"}>부분회독</button>
      <button type="button" class="btn" id="btnResetRound" ${rid ? "" : "disabled"}>회독 초기화</button>
      <button type="button" class="btn" id="btnDelRound" ${rs.length > 1 && (rs.find(r => r.id === rid)?.range || rs.filter(r => !r.range).length > 1) ? "" : `disabled title="전체 회독은 하나 이상 남겨 주세요"`}>회독 삭제</button>
      <button type="button" class="lnk u grow" id="btnHideSec" title="목록에서만 숨겨요 — 문제·학습기록은 그대로이고 「숨긴 섹션 다시 보기」로 되돌려요">섹션 숨기기</button>
    </div>
    <div class="summary" id="statsBar"></div>
    <div class="seg" id="filterChips">${C.FILTERS.map(f => `<button type="button" data-f="${f}" class="${U().filter === f ? "on" : ""}">${FILTER_LABEL[f]}</button>`).join("")}</div>
    <div id="qView"></div>`;
  fillRoundSel();
  $("roundSel").onchange = e => selectRound(e.target.value);
  $("btnPartRound").onclick = openPart;
  $("btnAddRound").onclick = addRound;
  $("btnResetRound").onclick = resetRound;
  $("btnDelRound").onclick = delRound;
  $("btnHideSec").onclick = hideSection;
  $("filterChips").querySelectorAll("[data-f]").forEach(b => b.onclick = () => setFilter(b.dataset.f));
  renderQuestion();
}
function fillRoundSel() {
  const el = $("roundSel"); if (!el) return;
  const rid = curRound();
  el.innerHTML = roundsOf().map(r => { const x = C.roundStats(st(), roundBank(curSec(), r.id), r.id); return `<option value="${esc(r.id)}" ${r.id === rid ? "selected" : ""}>${esc(r.name)} · ${x.solved}/${x.total} (${x.acc}%)</option>`; }).join("");
}
function renderStatsBar() {
  const el = $("statsBar"); if (!el) return;
  const rid = roundIdOf(curSec(), false);
  const s = rid ? C.roundStats(st(), roundBank(curSec(), rid), rid) : { solved: 0, correct: 0, wrong: 0, acc: 0, timeMs: 0, total: bank().length };
  el.innerHTML = `<div><span class="sub">풀이</span><b>${s.solved}<small>/${s.total}</small></b></div>
    <div><span class="sub">정답</span><b class="g">${s.correct}</b></div>
    <div><span class="sub">오답</span><b class="r">${s.wrong}</b></div>
    <div><span class="sub">정답률</span><b class="b">${s.acc}%</b></div>
    <div><span class="sub">회독 풀이시간</span><b>${s.timeMs ? C.fmtTime(s.timeMs) : "–"}</b></div>`;
}
function markChips() { const el = $("filterChips"); if (el) el.querySelectorAll("[data-f]").forEach(b => b.classList.toggle("on", b.dataset.f === U().filter)); }

function getList() {
  const f = U().filter;
  return roundBank().filter(q => {
    if (f === "wrong") {
      const a = attemptOf(q.qid); if (!a || a.correct !== false) return false;   // 성적표 오답만
      const r = retryOf(q.qid); if (r && r.correct) return false;                 // 다시 풀어 맞히면 빠짐
    }
    if (f === "fav" && !st().fav[q.qid]) return false;
    return true;
  }).sort((a, b) => a.n - b.n || a.qid.localeCompare(b.qid, undefined, { numeric: true }));
}
function remainingWrong() {
  return roundBank().filter(q => { const a = attemptOf(q.qid); if (!a || a.correct !== false) return false; const r = retryOf(q.qid); return !(r && r.correct); }).length;
}
function histHtml(qid) {
  const rid = curRound();
  return roundsOf().filter(r => inRange(qById(qid), r)).map(r => {
    const a = st().attempts[r.id + "::" + qid];
    const res = a ? (a.correct ? "ok" : "bad") : "none";
    return `<span class="rb ${res} ${r.id === rid ? "cur" : ""}" title="${esc(r.name)}">${esc(r.name)}<i>${res === "ok" ? "✓" : res === "bad" ? "✗" : "–"}</i></span>`;
  }).join("");
}

function renderQuestion() {
  renderStatsBar(); markChips();
  const view = $("qView"); if (!view) return;
  const sec = curSec();
  if (!bank().length) { view.innerHTML = emptyBox("이 섹션에 아직 문제가 없어요.", firstHint(), true); qStart = 0; return; }
  const list = getList();
  if (!list.length) {
    if (U().filter === "wrong") {
      view.innerHTML = `<div class="empty card">🎉 이 회독에서 다시 풀 오답이 없어요.<div class="sub" style="margin-top:6px">다 맞혔거나 아직 오답이 없어요.</div>
        <div class="bar" style="justify-content:center;margin-top:14px"><button type="button" class="btnp" id="eNext">＋ 다음 회독 시작</button><button type="button" class="btn" id="eAll">전체 문제로</button></div></div>`;
      $("eNext").onclick = nextStudyRound; $("eAll").onclick = () => setFilter("all");
    } else view.innerHTML = emptyBox("이 조건에 해당하는 문제가 없어요.", "필터를 바꿔 보세요.");
    qStart = 0; return;
  }
  let q = roundBank().find(x => x.qid === U().q[sec]);
  if (!q) { q = list[0]; U().q[sec] = q.qid; }
  const inList = list.some(x => x.qid === q.qid);
  const attempt = attemptOf(q.qid), graded = !!attempt;
  const retryMode = U().filter === "wrong" && graded && attempt.correct === false;
  const answered = graded && !retryMode;                 // 다시 풀기 중에는 처음 고른 답을 안 보여줌
  const known = !!st().known[q.qid], fav = !!st().fav[q.qid];
  const choices = ["A", "B", "C", "D"].map(L => {
    let cls = "choice", mk = "";
    if (answered) {
      cls += " locked";
      if (L === q.answer) { cls += " correct"; mk = "정답"; }
      if (L === attempt.picked && attempt.picked !== q.answer) { cls += " wrong"; mk = "내 선택"; }
    }
    return `<button type="button" class="${cls}" data-choice="${L}"><span class="key">${L}</span><span class="txt">${esc(q.choices[L])}</span>${mk ? `<span class="mk">${mk}</span>` : ""}</button>`;
  }).join("");
  const qT = attempt && attempt.timeMs ? Math.round(attempt.timeMs / 1000) : 0;
  const hist = histHtml(q.qid);
  let banner = "";
  if (U().filter === "all" && list.every(x => attemptOf(x.qid))) {
    const rw = remainingWrong();
    banner = rw > 0
      ? `<div class="banner"><span><b>✅ 전체 풀이 완료!</b> 남은 오답 ${rw}문항</span><button type="button" class="btnp sm" id="bWrong">오답만 복습하기 →</button></div>`
      : `<div class="banner done"><span><b>🎉 완벽해요!</b> 이 회독의 오답이 없어요.</span><button type="button" class="btnp sm" id="bNext">＋ 다음 회독</button></div>`;
  }
  const idx = list.findIndex(x => x.qid === q.qid);
  view.innerHTML = `${banner}
    <div class="qcard">
      <div class="qtop">
        <span class="qno">${esc(q.qid)}</span>
        <span class="qtime" title="이 문제를 이 회독에서 푼 시간">${answered ? "✓ " : ""}⏱ ${qT ? qT + "s" : (retryMode ? "재도전" : "–")}</span>
        ${q.code ? `<span class="qcode">${esc(q.code)}</span>` : ""}
        ${q.status && q.status !== "OK" ? `<span class="chip warn" title="스캔 원문에 인식 오류가 있을 수 있어요. 정답·보기는 확인된 문제예요.">⚠ 원문 참고용</span>` : ""}
        <span class="grow"></span>
        <span class="fsz" title="글자 크기"><button type="button" class="icon" data-fs="-1" ${fsIdx() <= 0 ? "disabled" : ""} title="글자 작게">가−</button><button type="button" class="icon" data-fs="1" ${fsIdx() >= FS.length - 1 ? "disabled" : ""} title="글자 크게">가＋</button></span>
        <button type="button" class="icon known ${known ? "on" : ""}" id="btnKnown" title="아는 문제">${known ? "✅" : "✓"}</button>
        <button type="button" class="icon fav ${fav ? "on" : ""}" id="btnFav" title="즐겨찾기">${fav ? "★" : "☆"}</button>
      </div>
      ${hist ? `<div class="qhist">${hist}</div>` : ""}
      ${retryMode ? `<div class="retrybar">🔁 오답 복습 중 — 맞히면 이 회독 오답 목록에서 빠져요. <b>성적(오답수·정답률)은 처음 기록 그대로예요.</b></div>` : ""}
      <div class="qbody">
        <div class="stem">${esc(q.stem)}</div>
        <div class="choices" id="choices">${choices}</div>
        <div class="result" id="resultArea"></div>
        <div class="aux">
          <div class="bar">${PANELS.map(k => `<button type="button" class="mini ${uiOpen[k] ? "on" : ""} ${hasNote(k, q.qid) ? "has" : ""}" data-panel="${k}" title="${hasNote(k, q.qid) ? "저장된 내용 있음" : "아직 비어 있음"}">${PANEL_LABEL[k]}</button>`).join("")}</div>
          ${PANELS.map(k => `<div class="npanel ${uiOpen[k] ? "show" : ""}" id="${k}Panel"></div>`).join("")}
        </div>
      </div>
      <div class="qnav">
        <button type="button" class="btn" id="btnPrev" ${inList && idx <= 0 ? "disabled" : ""}>← 이전</button>
        <label class="fld">이동 <select class="inp" id="jumpSel">${list.map(x => `<option value="${esc(x.qid)}" ${x.qid === q.qid ? "selected" : ""}>${esc(x.qid)}</option>`).join("")}</select></label>
        <span class="sub">${inList ? `${idx + 1} / ${list.length}` : "지금 필터 밖 문제"}</span>
        <span class="grow"></span>
        <button type="button" class="btnp" id="btnNext" ${inList && idx >= list.length - 1 ? "disabled" : ""}>다음 →</button>
      </div>
    </div>`;
  const bw = $("bWrong"); if (bw) bw.onclick = () => setFilter("wrong");
  const bn = $("bNext"); if (bn) bn.onclick = nextStudyRound;
  $("choices").onclick = e => { const b = e.target.closest("[data-choice]"); if (b) answer(b.dataset.choice); };
  $("btnKnown").onclick = e => { const b = e.currentTarget; if (st().known[q.qid]) delete st().known[q.qid]; else st().known[q.qid] = true; save(); b.classList.toggle("on", !!st().known[q.qid]); b.textContent = st().known[q.qid] ? "✅" : "✓"; };
  $("btnFav").onclick = e => { const b = e.currentTarget; if (st().fav[q.qid]) delete st().fav[q.qid]; else st().fav[q.qid] = true; save(); b.classList.toggle("on", !!st().fav[q.qid]); b.textContent = st().fav[q.qid] ? "★" : "☆"; };
  view.querySelectorAll("[data-panel]").forEach(b => b.onclick = () => {          // 하나 누르면 열려 있던 칸은 닫힘 · 열린 칸을 다시 누르면 닫힘
    const k = b.dataset.panel, open = !uiOpen[k];
    resetPanels(); uiOpen[k] = open;
    for (const x of PANELS) { const el = $(x + "Panel"); if (el) el.classList.toggle("show", !!uiOpen[x]); }
    view.querySelectorAll("[data-panel]").forEach(x => x.classList.toggle("on", !!uiOpen[x.dataset.panel]));
  });
  view.querySelectorAll("[data-fs]").forEach(b => b.onclick = () => {
    U().fs = Math.max(0, Math.min(FS.length - 1, fsIdx() + Number(b.dataset.fs))); applyFs(); save();
    view.querySelector('[data-fs="-1"]').disabled = fsIdx() <= 0; view.querySelector('[data-fs="1"]').disabled = fsIdx() >= FS.length - 1;
  });
  $("btnPrev").onclick = () => go(-1);
  $("btnNext").onclick = () => go(1);
  $("jumpSel").onchange = e => { U().q[sec] = e.target.value; resetPanels(); save(); renderQuestion(); };
  if (answered) showResult(q, attempt);
  buildInterpPanel(q); buildWordsPanel(q); buildConceptPanel(q);
  qStart = answered ? 0 : Date.now();
}
function showResult(q, attempt) {
  const ra = $("resultArea");
  ra.className = "result show " + (attempt.correct ? "r-ok" : "r-bad");
  ra.innerHTML = attempt.correct ? "✅ 정답이에요." : `❌ 오답이에요. 정답: ${esc(q.answer)} <span class="sub">· 「오답만」에서 다시 풀 수 있어요</span>`;
}

function answer(letter) {
  const sec = curSec(); const box = $("choices");
  if (!sec || !box) return;
  const q = roundBank().find(x => x.qid === U().q[sec]); if (!q) return;
  const graded = attemptOf(q.qid);
  const retryMode = U().filter === "wrong" && graded && graded.correct === false;
  if (retryMode) { if (box.querySelector(".choice.locked")) return; answerRetry(letter, q); return; }
  if (graded) return;                                    // 이 회독에서 이미 채점됨 (성적표는 안 바뀜)
  const timeMs = qStart ? Date.now() - qStart : 0;
  st().attempts[aKey(q.qid)] = { picked: letter, correct: letter === q.answer, timeMs, at: Date.now() };
  save(); qStart = 0;
  fillRoundSel(); renderSide(); renderQuestion();
}
// 오답 복습 다시 풀기 — 성적표(attempts)는 건드리지 않음
function answerRetry(letter, q) {
  const correct = letter === q.answer;
  st().retry[aKey(q.qid)] = { picked: letter, correct, at: Date.now() };
  save();
  $("choices").querySelectorAll(".choice").forEach(el => {
    el.classList.add("locked");
    const old = el.querySelector(".mk"); if (old) old.remove();
    if (el.dataset.choice === letter) { el.classList.add(correct ? "correct" : "wrong"); el.insertAdjacentHTML("beforeend", `<span class="mk">${correct ? "정답" : "내 선택"}</span>`); }
  });
  const ra = $("resultArea");
  ra.className = "result show " + (correct ? "r-ok" : "r-bad");
  if (correct) {
    ra.innerHTML = `✅ 정답! 오답 목록에서 빠져요. <button type="button" class="lnk u" id="btnRetryNext">다음 오답 →</button>`;
    $("btnRetryNext").onclick = () => advanceWrong(q.qid);
  } else {
    ra.innerHTML = `❌ 오답: 정답은 ${esc(q.answer)}. 성적(오답수)은 그대로예요. <button type="button" class="lnk u" id="btnRetryAgain">다시 풀기</button>`;
    $("btnRetryAgain").onclick = () => { delete st().retry[aKey(q.qid)]; save(); renderQuestion(); };
  }
  qStart = 0;
}
function advanceWrong(fromQid) {
  const list = getList(), sec = curSec();
  if (!list.length) { U().q[sec] = fromQid; renderQuestion(); return; }
  const curN = (qById(fromQid) || {}).n || 0;
  U().q[sec] = (list.find(x => x.n > curN) || list[0]).qid;
  resetPanels(); save(); renderQuestion();
}
function go(delta) {
  const list = getList(), sec = curSec(); if (!list.length || !sec) return;
  let idx = list.findIndex(x => x.qid === U().q[sec]);
  if (idx === -1) {
    const curN = (qById(U().q[sec]) || {}).n || 0;
    U().q[sec] = delta > 0 ? (list.find(x => x.n > curN) || list[0]).qid : ([...list].reverse().find(x => x.n < curN) || list[list.length - 1]).qid;
  } else U().q[sec] = list[Math.max(0, Math.min(list.length - 1, idx + delta))].qid;
  resetPanels(); save(); renderQuestion();
}
function setFilter(f) {
  U().filter = f;
  const list = getList(), sec = curSec();
  if (sec && list.length && !list.some(x => x.qid === U().q[sec])) U().q[sec] = list[0].qid;
  resetPanels(); save(); renderQuestion();
}

/* ── 해석 · 단어 · 개념(+출제의도) ── 한 번에 하나만 열림 */
const PANELS = ["interp", "words", "explain"];
const PANEL_LABEL = { interp: "해석", words: "단어", explain: "개념" };    // explain = 예전 「해설」 · 개념 칸 안에 출제의도(intent)도 · 단어 = interp.words (저장 이름은 그대로)
function hasNote(k, qid) {
  if (k === "interp") { const d = st().interp[qid]; return !!(d && (d.full || d.literal)); }
  if (k === "words") { const d = st().interp[qid]; return !!(d && String(d.words || "").trim()); }
  if (k === "explain") return !!(st().explain[qid] || st().intent[qid]);
  return !!st()[k][qid];
}
const nseg = (t, v) => `<div class="nseg"><h4>${t}</h4>${v ? `<div class="val">${esc(v)}</div>` : `<div class="none">저장된 내용 없음</div>`}</div>`;
function buildInterpPanel(q) {
  const p = $("interpPanel"); if (!p) return;
  const d = st().interp[q.qid] || { full: "", literal: "", words: "" };
  p.innerHTML = nseg("전체해석", d.full) + nseg("직독직해", d.literal) +
    `<div class="bar"><button type="button" class="btn" id="btnInterpEdit">해석 입력/수정</button></div>`;
  $("btnInterpEdit").onclick = () => openInterpEdit(q);
}
function openInterpEdit(q) {
  const p = $("interpPanel");
  const d = st().interp[q.qid] || { full: "", literal: "", words: "" };
  p.innerHTML = `<div class="elab">전체해석</div><textarea class="edit" id="edFull" rows="4"></textarea>
    <div class="elab">직독직해</div><textarea class="edit" id="edLit" rows="4"></textarea>
    <div class="bar"><button type="button" class="btnp" id="edSave">저장</button><button type="button" class="btn" id="edCancel">취소</button></div>`;
  $("edFull").value = d.full || ""; $("edLit").value = d.literal || "";
  $("edFull").focus();
  $("edSave").onclick = () => { st().interp[q.qid] = { full: $("edFull").value.trim(), literal: $("edLit").value.trim(), words: (st().interp[q.qid] || {}).words || "" }; save(); buildInterpPanel(q); markHas("interp", q.qid); toast("해석을 저장했어요"); };   // 단어는 「단어」 탭에서
  $("edCancel").onclick = () => buildInterpPanel(q);
}
function markHas(k, qid) { const b = document.querySelector(`[data-panel="${k}"]`); if (b) { const h = hasNote(k, qid); b.classList.toggle("has", h); b.title = h ? "저장된 내용 있음" : "아직 비어 있음"; } }
// 개념 칸 — 개념 + 출제의도 (직접 써요) · 개념의 「용어 | 설명」 줄은 개념 카드로 만들 수 있음
function buildConceptPanel(q) {
  const p = $("explainPanel"); if (!p) return;
  const lines = C.cardLines(st().explain[q.qid]), unit = cardUnit();
  p.innerHTML = nseg("개념", st().explain[q.qid] || "") + nseg("출제의도", st().intent[q.qid] || "") + `<div class="bar"><button type="button" class="btn" data-edit>개념 · 출제의도 입력/수정</button>
    ${lines.length ? `<span class="grow"></span><label class="fld">단원 <select class="inp" data-unit>${unitOpts(unit)}</select></label><button type="button" class="btnp" data-cards title="「용어 | 설명」 줄 ${lines.length}개를 개념 카드로 (이미 있는 앞면은 건너뜀)">🃏 개념 카드로 ${lines.length}장</button>` : ""}</div>`;
  p.querySelector("[data-edit]").onclick = () => openConceptEdit(q);
  const cb = p.querySelector("[data-cards]");
  if (cb) cb.onclick = () => {
    const u = Number(p.querySelector("[data-unit]").value) || 1; U().cardUnit = u;
    const r = addCards(q.section, u, lines.map(c => Object.assign({ q: q.qid }, c)));
    toast(r.added ? `${secLabel(q.section)} 단원 ${u}에 개념 카드 ${r.added}장${r.dup ? ` · 이미 있는 ${r.dup}장 건너뜀` : ""}` : "이미 다 카드로 있어요");
  };
}
function openConceptEdit(q) {
  const p = $("explainPanel");
  p.innerHTML = `<div class="elab">개념 <span class="sub">이 문제의 핵심 개념 — 「용어 | 설명」으로 쓴 줄은 개념 카드로 만들 수 있어요</span></div><textarea class="edit" id="edCon" rows="7"></textarea>
    <div class="elab">출제의도 <span class="sub">이 문제로 무엇을 묻는지 · 함정 포인트</span></div><textarea class="edit" id="edInt" rows="3"></textarea>
    <div class="bar"><button type="button" class="btnp" id="edConSave">저장</button><button type="button" class="btn" id="edConCancel">취소</button><span class="sub">Ctrl+Enter = 저장</span></div>`;
  $("edCon").value = st().explain[q.qid] || ""; $("edInt").value = st().intent[q.qid] || ""; $("edCon").focus();
  const doSave = () => {
    for (const [k, id] of [["explain", "edCon"], ["intent", "edInt"]]) { const v = $(id).value.trim(); if (v) st()[k][q.qid] = v; else delete st()[k][q.qid]; }
    save(); buildConceptPanel(q); markHas("explain", q.qid); toast("개념을 저장했어요");
  };
  $("edConSave").onclick = doSave;
  $("edConCancel").onclick = () => buildConceptPanel(q);
  ["edCon", "edInt"].forEach(id => $(id).addEventListener("keydown", e => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); doSave(); } }));
}
const cardUnit = () => { const u = Number(U().cardUnit); return u >= 1 && u <= C.THEORY_UNITS ? u : 1; };
const unitOpts = u => Array.from({ length: C.THEORY_UNITS }, (_, i) => `<option value="${i + 1}" ${u === i + 1 ? "selected" : ""}>${i + 1}</option>`).join("");
// 단어 탭 — 이 문제의 단어(interp.words)를 한 줄씩: ＋ = 영어단어장에 넣기 · ✕ = 이 문제에서 지우기(이 문제에서 넣은 영어단어장 항목도 같이)
const qWords = qid => C.parseWords((st().interp[qid] || {}).words || "");
function setQWords(qid, list) {
  const d = Object.assign({ full: "", literal: "", words: "" }, st().interp[qid] || {});
  d.words = list.map(w => w.mean ? `${w.term} | ${w.mean}` : w.term).join("\n");
  if (!d.full && !d.literal && !d.words) delete st().interp[qid]; else st().interp[qid] = d;
}
const inBook = (sec, term) => (st().wordbook[sec] || []).find(w => String(w.term).toLowerCase() === String(term).toLowerCase());
function buildWordsPanel(q) {
  const p = $("wordsPanel"); if (!p) return;
  const list = qWords(q.qid), sec = q.section, left = list.filter(w => !inBook(sec, w.term)).length;
  p.innerHTML = `<div class="nseg"><h4>단어 <span class="sub">${list.length}개${list.length ? " · ＋ 누르면 영어단어장에 · ✕ 누르면 지워요" : ""}</span></h4>
    ${list.length ? `<div class="qwords">${list.map((w, i) => { const b = inBook(sec, w.term); return `<div class="qw ${b ? "in" : ""}">
      <span class="term">${esc(w.term)}</span><span class="mean">${esc(w.mean || "—")}</span>
      ${b ? `<span class="chip ok" title="영어단어장에 있어요">✓ 단어장</span>` : `<button type="button" class="icon add" data-wadd="${i}" title="영어단어장에 추가">＋</button>`}
      <button type="button" class="icon del" data-wdel="${i}" title="이 단어 지우기 (이 문제에서 넣은 영어단어장 단어도 같이)">✕</button></div>`; }).join("")}</div>` : `<div class="none">저장된 단어 없음</div>`}</div>
    <div class="bar"><input class="inp" id="qwT" placeholder="단어·표현" autocomplete="off" style="flex:1 1 140px"><input class="inp" id="qwM" placeholder="뜻" autocomplete="off" style="flex:2 1 180px">
      <button type="button" class="btn" id="qwAdd">이 문제에 추가</button>${left > 1 ? `<button type="button" class="btnp" id="qwAll">＋ 전부 단어장에 (${left})</button>` : ""}</div>`;
  p.querySelectorAll("[data-wadd]").forEach(b => b.onclick = () => {
    const w = list[Number(b.dataset.wadd)]; addWords(sec, [{ term: w.term, mean: w.mean, q: q.qid }]);
    buildWordsPanel(q); toast(`「${w.term}」 영어단어장에 넣었어요`);
  });
  p.querySelectorAll("[data-wdel]").forEach(b => b.onclick = () => {
    const w = list[Number(b.dataset.wdel)], bk = inBook(sec, w.term);
    setQWords(q.qid, list.filter((_, i) => i !== Number(b.dataset.wdel)));
    const fromHere = bk && bk.q === q.qid;
    if (fromHere) st().wordbook[sec] = (st().wordbook[sec] || []).filter(x => x !== bk);
    save(); buildWordsPanel(q); markHas("words", q.qid);
    toast(`「${w.term}」 지웠어요${fromHere ? " (영어단어장에서도)" : bk ? " — 영어단어장 단어는 다른 곳에서 넣은 거라 그대로 둬요" : ""}`);
  });
  const addOne = () => {
    const term = $("qwT").value.trim(), mean = $("qwM").value.trim(); if (!term) { $("qwT").focus(); return; }
    if (list.some(w => w.term.toLowerCase() === term.toLowerCase())) { toast("이 문제에 이미 있는 단어예요"); return; }
    setQWords(q.qid, [...list, { term, mean }]); save(); buildWordsPanel(q); markHas("words", q.qid); $("qwT").focus();
  };
  $("qwAdd").onclick = addOne;
  $("qwT").addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); $("qwM").focus(); } });
  $("qwM").addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); addOne(); } });
  const all = $("qwAll"); if (all) all.onclick = () => { const r = addWords(sec, list.filter(w => !inBook(sec, w.term)).map(w => ({ term: w.term, mean: w.mean, q: q.qid }))); buildWordsPanel(q); toast(`영어단어장에 ${r.added}개 넣었어요`); };
}

/* ── 회독 · 섹션 ── */
function addRound() {
  const sec = curSec(); if (!sec || !bank().length) return;
  const name = C.nextRoundName(roundsOf(sec));
  const r = { id: C.newId("r"), section: sec, name, createdAt: Date.now() };
  st().rounds.push(r); U().round[sec] = r.id; U().filter = "all";
  const list = getList(); if (list.length) U().q[sec] = list[0].qid;
  resetPanels(); save(); renderSide(); renderMcq(); toast(name + "을 시작해요");
}
async function resetRound() {
  const sec = curSec(), rid = roundIdOf(sec, false); const r = st().rounds.find(x => x.id === rid); if (!r) return;
  if (!(await askConfirm(`「${r.name}」의 풀이 기록(정오답·시간)을 지울까요?\n회독 자체는 남아요.`, "초기화"))) return;
  for (const k of ["attempts", "retry"]) Object.keys(st()[k]).forEach(key => { if (key.startsWith(r.id + "::")) delete st()[k][key]; });
  U().filter = "all"; const b = getList(); if (b.length) U().q[sec] = b[0].qid;
  resetPanels(); save(); renderSide(); renderMcq(); toast("이 회독을 초기화했어요");
}
async function delRound() {
  const sec = curSec(), rs = roundsOf(sec);
  if (rs.length <= 1) { toast("회독은 최소 1개 있어야 해요"); return; }
  const r = rs.find(x => x.id === roundIdOf(sec, false)); if (!r) return;
  if (!r.range && rs.every(x => x === r || x.range)) { toast("전체 회독은 하나 이상 남겨 주세요"); return; }
  if (!(await askConfirm(`「${r.name}」을(를) 삭제할까요?\n이 회독의 정오답·시간 기록이 사라져요.`, "삭제"))) return;
  for (const k of ["attempts", "retry"]) Object.keys(st()[k]).forEach(key => { if (key.startsWith(r.id + "::")) delete st()[k][key]; });
  st().rounds = st().rounds.filter(x => x.id !== r.id);
  U().round[sec] = roundsOf(sec)[0].id; U().filter = "all";
  resetPanels(); save(); renderSide(); renderMcq();
}
async function hideSection() {
  const sec = curSec(); if (!sec) return;
  if (!(await askConfirm(`「${secLabel(sec)}」을(를) 목록에서 숨길까요?\n문제·학습기록(회독·정오답·이론·암기장)은 그대로 있고, 「숨긴 섹션 다시 보기」로 되돌릴 수 있어요.`, "숨기기", false))) return;
  if (!st().hiddenSections.includes(sec)) st().hiddenSections.push(sec);
  delete U().sec[U().subj]; curSec(); U().filter = "all"; resetPanels();
  save(); renderSide(); renderPane(); toast(`「${secLabel(sec)}」을(를) 숨겼어요`);
}
async function unhideSections() {
  const hid = sectionsOf(U().subj, { withHidden: true }).filter(x => x.hidden);
  if (!hid.length) return;
  if (!(await askConfirm(`숨긴 섹션을 다시 보여줄까요?\n(${hid.map(x => x.label).join(", ")})`, "다시 보기", false))) return;
  const ids = new Set(hid.map(x => x.id));
  st().hiddenSections = st().hiddenSections.filter(x => !ids.has(x));
  const cur = sectionsOf().find(x => x.id === curSec());
  if (!cur || !cur.ready) { const back = hid.find(x => x.ready); if (back) { U().sec[U().subj] = back.id; roundIdOf(back.id, true); } }   // 빈 섹션에 머물러 있으면 되돌린 섹션으로
  save(); renderSide(); renderPane(); toast("숨긴 섹션을 다시 보여줘요");
}

/* ═════════ 통계 ═════════ */
function openStats() {
  const sj = U().subj, sec = curSec();
  const secRows = sectionsOf(sj).map(s => {
    const cur = s.id === sec ? ` class="cur"` : "";
    if (!s.ready) return `<tr${cur}><td>${esc(s.label)}</td><td colspan="4" class="sub">문제 없음</td></tr>`;
    const b = bank(s.id), rounds = roundsOf(s.id); let best = 0; const ever = new Set();
    for (const r of rounds) { const x = C.roundStats(st(), roundBank(s.id, r.id), r.id); if (x.acc > best) best = x.acc; for (const q of b) if (st().attempts[r.id + "::" + q.qid]) ever.add(q.qid); }
    return `<tr${cur}><td>${esc(s.label)}</td><td class="r">${b.length}</td><td class="r">${rounds.length}</td><td class="r">${ever.size}/${b.length}</td><td class="r">${best}%</td></tr>`;
  }).join("");
  const rRows = sec ? roundsOf(sec).map(r => { const x = C.roundStats(st(), roundBank(sec, r.id), r.id); return `<tr><td>${esc(r.name)}</td><td class="r">${x.solved}/${x.total}</td><td class="r">${x.correct}</td><td class="r">${x.wrong}</td><td class="r">${x.acc}%</td><td class="r">${x.avg ? x.avg + "s" : "–"}</td></tr>`; }).join("") : "";
  openModal(`${sj} 학습 통계`, `
    <div class="sec">섹션별 요약</div>
    <div class="scroll"><table class="tb"><thead><tr><th>섹션</th><th class="r">문항수</th><th class="r">회독수</th><th class="r">한 번이라도 푼 문제</th><th class="r">최고 정답률</th></tr></thead><tbody>${secRows || `<tr><td colspan="5" class="sub">섹션이 없어요</td></tr>`}</tbody></table></div>
    ${sec ? `<div class="sec" style="margin-top:18px">회독별 (${esc(secLabel(sec))})</div>
    <div class="scroll"><table class="tb"><thead><tr><th>회독</th><th class="r">풀이</th><th class="r">정답</th><th class="r">오답</th><th class="r">정답률</th><th class="r">평균시간</th></tr></thead><tbody>${rRows || `<tr><td colspan="6" class="sub">아직 회독이 없어요</td></tr>`}</tbody></table></div>` : ""}`);
}

/* ═════════ 등록 — 「＋ 문제 등록」 · 「📋 학습자료 통합 등록」 (붙여넣기만으로 됨 · 파일은 선택) ═════════
   규칙: mcq-core.js parseStudyText(글) · jsonEntries(JSON) → planRegistration(미리보기·검사) → applyRegistration(넣기)
   문제는 추가만 (같은 번호는 「새 내용으로 수정」을 고를 때만) · 회독·풀이 기록은 그대로 · 단어·카드는 겹치면 건너뜀 */
const REG_HELP = {
  mcq:
`문제를 붙여넣으면 번호마다 나눠서 넣어요. JSON도 그대로 붙여넣기 돼요 (파일은 선택).
  T2-11. MCQ-04752        ← 번호 (MCQ ID는 있으면)
  문제 지문 …
  A. 보기 A
  B. 보기 B
  C. 보기 C
  D. 보기 D
  정답: B                 ← 없으면 「검토 필요」로 넣고 출제에서 빼요
· 문제 사이는 빈 줄 · 섹션은 번호로 자동 (T2- → TCP2 · R1- → REG1 · A3- → AUD3 · F1- → FAR1)
· 이미 있는 문제와 회독·풀이 기록은 그대로 — 새 번호만 추가돼요`,
  all:
`ChatGPT 정리를 그대로 붙여넣으면 번호마다 각 메뉴에 들어가요 (굵은 글씨 ** · 코드 블록 표시가 있어도 돼요).
  T2-11. MCQ-04752
  문제: 지문 … / A. … B. … C. … D. … / 정답: C      → 처음 보는 번호면 문제로 등록
  전체해석 · 직독직해                              → 해석
  암기단어 (한 줄에 「단어 | 뜻」)                  → 문제의 「단어」 탭 (＋ 누르면 영어단어장)
  개념 · 출제의도 (넣으면)                          → 개념 칸 (직접 써도 돼요)
  플래시카드 (Q. 질문 / A. 답변 두 줄씩)            → 개념 카드
· 있는 칸만 넣어도 돼요 · 이미 있는 번호는 아래 「유지 / 수정」대로 · 같은 단어·카드는 한 번만 · 회독·풀이 기록은 그대로`,
};
const ST_LABEL = { new: ["ok", "새 문제"], update: ["warn", "수정"], keep: ["gray", "기존 유지"], same: ["gray", "변경 없음"], notes: ["ok", "자료 추가"], error: ["err", "오류"] };
function openRegister(kind) {
  const all = kind === "all", sec = curSec();
  const m = openModal(all ? "📋 학습자료 통합 등록" : "＋ 문제 등록", `
    <div class="fmt">${esc(REG_HELP[all ? "all" : "mcq"])}</div>
    <textarea class="edit" id="rgText" rows="10" placeholder="${all ? "ChatGPT 정리를 그대로 붙여넣으세요" : "문제를 붙여넣으세요 (글 또는 JSON)"}"></textarea>
    <div class="bar"><span class="sub">파일에서 불러오기 (선택)</span>
      ${all ? `<input type="file" id="rgFile" accept=".txt,.md,.docx,text/plain" hidden><button type="button" class="btn sm" data-pick="rgFile">📄 파일 (.docx · .txt · .md)</button>`
        : `<input type="file" id="rgFile" accept="application/json,.json,.txt,.md,.docx,text/plain" hidden><button type="button" class="btn sm" data-pick="rgFile">📄 JSON · Word · 텍스트 파일</button>`}
      <span class="sub" id="rgName"></span></div>
    <div class="col-gap">
      ${all ? "" : `<label class="fld">섹션 지정 (선택) <input class="inp" id="rgSec" placeholder="비우면 번호로 자동 (T2-1 → TCP2)" style="min-width:240px"></label>`}
      <div class="opt rg-opt">같은 번호 문제가 이미 있으면 <label><input type="radio" name="rgSame" value="keep" checked> 기존 문제 유지</label><label><input type="radio" name="rgSame" value="update"> 새 내용으로 수정</label></div>
      ${all ? `<div class="opt rg-opt">해석·개념 <label><input type="radio" name="rgNote" value="fill" checked> 비어 있는 칸만 채움</label><label><input type="radio" name="rgNote" value="over"> 덮어쓰기</label></div>
      <label class="opt"><input type="checkbox" id="rgWords" ${U().regWords ? "checked" : ""}> 암기단어를 영어단어장에도 바로 넣기 <span class="sub">(끄면 문제의 「단어」 탭에만 — ＋로 골라 넣어요)</span></label>
      <label class="opt"><input type="checkbox" id="rgCards" checked> 플래시카드 → 개념 카드 · 단원 <select class="inp sm" id="rgUnit">${unitOpts(cardUnit())}</select></label>
      <label class="opt"><input type="checkbox" id="rgConcept" checked> 플래시카드 칸이 없는 문제는 개념의 「용어 | 설명」 줄을 카드로</label>` : ""}
    </div>
    <div class="bar"><button type="button" class="btn" id="rgPrev">미리보기·검사</button><button type="button" class="btnp" id="rgGo" disabled>등록</button><span class="sub" id="rgSum"></span></div>
    <div id="rgOut"></div>`, { width: 900 });
  let plan = null, meta = null, timer = null;
  const val = id => $(id) ? $(id).value : "";
  const opts = () => ({
    subj: U().subj, curSec: sec, secOverride: all ? "" : val("rgSec"), meta,
    sameMode: m.body.querySelector('[name="rgSame"]:checked').value,
    noteMode: all ? m.body.querySelector('[name="rgNote"]:checked').value : "fill",
    useNotes: all, words: all && $("rgWords").checked, cards: all && $("rgCards").checked, conceptCards: all && $("rgConcept").checked,
    cardUnit: all ? Number($("rgUnit").value) || 1 : cardUnit(),
  });
  const preview = () => {
    if (!m.el.isConnected) return;                    // 창을 닫은 뒤 늦게 온 미리보기는 무시
    const text = $("rgText").value, out = $("rgOut");
    plan = null; $("rgGo").disabled = true; $("rgSum").textContent = "";
    if (!text.trim()) { out.innerHTML = ""; return; }
    let entries, probs = [], how;
    try {
      if (C.looksLikeJSON(text)) { if (all) throw new Error("JSON은 「＋ 문제 등록」에 붙여넣어 주세요"); const j = C.jsonEntries(text); entries = j.entries; meta = j.meta; probs = j.problems; how = "JSON"; }
      else { entries = C.parseStudyText(text); meta = null; how = "글"; }
    } catch (e) { out.innerHTML = `<div class="notice">읽기 실패: ${esc(e.message)}</div>`; return; }
    if (!entries.length) { out.innerHTML = `<div class="notice">문제 번호를 못 찾았어요 — 번호(예: T2-11)를 한 줄에 따로 써 주세요.</div>`; return; }
    plan = C.planRegistration(st(), entries, opts());
    const c = plan.counts;
    $("rgSum").textContent = `${how} ${entries.length}문제 — ` + [c.new && `새 문제 ${c.new}`, c.update && `수정 ${c.update}`, c.keep && `기존 유지 ${c.keep}`, c.same && `변경 없음 ${c.same}`, c.notes && `자료 추가 ${c.notes}`,
      all && `단어 ${c.words}`, all && `카드 ${c.cards}`, c.error && `오류 ${c.error}`].filter(Boolean).join(" · ");
    $("rgGo").disabled = !c.usable;
    $("rgGo").textContent = c.error && c.usable ? `오류 ${c.error}개 빼고 등록` : "등록";
    const other = [...new Set(plan.items.filter(i => i.status === "new").map(i => C.subjectOfSection(st(), i.sec) || C.subjectFromId(i.sec)).filter(sj => sj && sj !== U().subj))];
    out.innerHTML = (probs.length ? `<div class="notice">JSON 확인 필요 ${probs.length}건: ${esc(probs.slice(0, 5).join(", "))}${probs.length > 5 ? " …" : ""}</div>` : "")
      + (other.length ? `<div class="notice">${esc(other.join("·"))} 탭에도 들어가요</div>` : "")
      + `<div class="scroll rg-list"><table class="tb"><thead><tr><th>번호</th><th>섹션</th><th>상태</th><th>들어갈 것</th><th>확인할 것</th></tr></thead><tbody>${plan.items.map(it => {
        const L = ST_LABEL[it.status] || ["gray", it.status];
        return `<tr><td><b>${esc(it.qid)}</b></td><td class="sub">${esc(it.sec)}</td><td><span class="chip ${L[0]}">${L[1]}</span></td><td>${esc(it.parts.join(" · ") || "—")}</td><td class="sub">${esc([...it.errors, ...it.warns].join(" / "))}</td></tr>`;
      }).join("")}</tbody></table></div>`;
  };
  const soon = () => { clearTimeout(timer); timer = setTimeout(preview, 250); };
  $("rgText").addEventListener("input", soon);
  m.body.querySelectorAll("input[type=radio], input[type=checkbox], select").forEach(x => x.addEventListener("change", preview));
  if ($("rgSec")) $("rgSec").addEventListener("input", soon);
  $("rgPrev").onclick = preview;
  m.body.querySelector("[data-pick]").onclick = () => $("rgFile").click();
  $("rgFile").onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    $("rgName").textContent = f.name + " 읽는 중…";
    try { $("rgText").value = await C.readTextFile(f); $("rgName").textContent = f.name + " ✓"; preview(); }
    catch (err) { $("rgName").textContent = f.name + " ✗"; toast(C.fileError(err)); }
    e.target.value = "";
  };
  $("rgGo").onclick = () => {
    preview(); if (!plan || !plan.counts.usable) return;
    const o = opts(); if (all) { U().cardUnit = o.cardUnit; U().regWords = $("rgWords").checked; }
    const d = C.applyRegistration(st(), plan, o);
    rebuild();
    // 지금 섹션에 문제가 없으면 새로 넣은 섹션으로
    const firstNew = plan.items.find(i => i.status === "new");
    let moved = false;
    if (firstNew && !bank(sec || "").length) {
      const sj = C.subjectOfSection(st(), firstNew.sec) || U().subj;
      moved = sj !== U().subj; U().subj = sj; U().sec[sj] = firstNew.sec; U().filter = "all";
    }
    clearTimeout(timer); roundIdOf(curSec(), true); resetPanels(); save(); m.close();
    if (moved && hooks.onSubject) hooks.onSubject(); else { renderSide(); renderPane(); }
    toast(`등록했어요 — 새 문제 ${d.new}${d.update ? ` · 수정 ${d.update}` : ""}${all ? ` · 자료 ${d.notes} · 단어 ${d.words} · 카드 ${d.cards}` : ""}`);
  };
  $("rgText").focus();
}

/* ═════════ TBS (과목별) ═════════ */
const TBS_KEYS = ["A", "B", "C", "D", "E", "F", "G", "H"];
const tbsList = () => Array.isArray(st().tbs[U().subj]) ? st().tbs[U().subj] : [];
function renderTbs() {
  const pane = $("pane"); if (!pane) return;
  const sj = U().subj;
  if (tbsState.key !== sj) tbsState = { key: sj, idx: 0, ans: {}, graded: false, reveal: {} };
  const list = tbsList();
  const upBar = `<button type="button" class="btnp" id="tbsPaste" title="TBS JSON을 붙여넣어 등록 (같은 번호는 갱신)">📋 TBS 붙여넣기</button><button type="button" class="btn" id="tbsUpload">📄 TBS 파일 (JSON)</button><input type="file" id="tbsFile" accept="application/json,.json" hidden>`;
  if (!list.length) {
    pane.innerHTML = `<div class="bar">${upBar}<span class="sub">${esc(sj)} TBS · 여러 파일로 나눠 올려도 돼요 (번호 기준으로 추가·갱신)</span></div>
      ${emptyBox(`아직 ${esc(sj)} TBS 문제가 없어요.`, "TBS JSON을 「📋 TBS 붙여넣기」로 붙여넣거나 파일로 올리면 여기서 풀 수 있어요.")}`;
    wireTbsUpload(); return;
  }
  if (tbsState.idx >= list.length || tbsState.idx < 0) tbsState.idx = 0;
  const t = list[tbsState.idx];
  const isParts = Array.isArray(t.parts) && t.parts.length;
  const exH = (t.exhibits || []).map((e, i) => `<div class="tbs-ex"><b>${esc(e.title || ("자료 " + (i + 1)))}</b><div>${esc(e.content || "")}</div></div>`).join("");
  let bodyH = "", actionsH = "", scoreH = "";
  if (isParts) {
    const graded = tbsState.graded; let total = 0, correct = 0;
    bodyH = t.parts.map((part, pi) => {
      const colA = (part.columns && part.columns[0]) || "항목", colB = (part.columns && part.columns[1]) || "답";
      const rowsH = (part.rows || []).map((row, ri) => {
        const cid = `p${pi}r${ri}`, type = C.tbsType(row, t), opts = C.tbsOpts(row, t), val = tbsState.ans[cid];
        let res = null; if (graded) { res = C.tbsGrade(row, type, val); total++; if (res === true) correct++; }
        let cell;
        if (type === "dropdown" && opts) cell = `<select class="inp tbs-in" data-cell="${cid}" ${graded ? "disabled" : ""}><option value="">— 선택 —</option>${opts.map(o => `<option value="${esc(o)}" ${String(val || "") === String(o) ? "selected" : ""}>${esc(o)}</option>`).join("")}</select>`;
        else cell = `<input class="inp tbs-in" type="text" ${type === "numeric" ? `inputmode="decimal" placeholder="숫자 입력"` : `placeholder="입력"`} data-cell="${cid}" value="${esc(val || "")}" ${graded ? "disabled" : ""}>`;
        const mark = graded ? (res === true ? `<span class="tbs-mk ok">✓ 정답</span>` : res === false ? `<span class="tbs-mk bad">✗ 정답: ${esc(row.answer)}</span>` : `<span class="tbs-mk none">미입력 · 정답: ${esc(row.answer)}</span>`) : "";
        const rc = graded ? (res === true ? "g-ok" : res === false ? "g-bad" : "g-none") : "";
        return `<tr class="${rc}"><td class="tbs-a">${esc(row.prompt)}</td><td>${cell}${mark}</td></tr>`;
      }).join("");
      return `<div class="tbs-part"><div class="sec">${esc(part.title || ("Part " + (pi + 1)))}</div>${part.instruction ? `<div class="sub pre">${esc(part.instruction)}</div>` : ""}
        <div class="scroll"><table class="tb tbs-table"><thead><tr><th>${esc(colA)}</th><th>${esc(colB)}</th></tr></thead><tbody>${rowsH}</tbody></table></div></div>`;
    }).join("");
    actionsH = `<div class="bar">${graded ? `<button type="button" class="btn" id="tbsReset">다시 풀기</button>` : `<button type="button" class="btnp" id="tbsGrade">채점</button>`}</div>`;
    scoreH = graded ? `<div class="tbs-score">채점 결과: ${correct} / ${total}</div>` : "";
  } else {
    bodyH = (t.items || []).map((it, i) => {
      const rv = tbsState.reveal[i], hasOpt = it.options && typeof it.options === "object" && Object.keys(it.options).length;
      if (hasOpt) {
        const opts = TBS_KEYS.filter(L => it.options[L] != null).map(L => {
          let cls = "choice", mk = "";
          if (rv) { cls += " locked"; if (L === it.answer) { cls += " correct"; mk = "정답"; } if (L === rv.pick && rv.pick !== it.answer) { cls += " wrong"; mk = "내 선택"; } }
          return `<button type="button" class="${cls}" data-ti="${i}" data-tc="${L}"><span class="key">${L}</span><span class="txt">${esc(it.options[L])}</span>${mk ? `<span class="mk">${mk}</span>` : ""}</button>`;
        }).join("");
        return `<div class="tbs-item"><div class="tbs-prompt">${esc(it.prompt)}</div><div class="choices">${opts}</div></div>`;
      }
      return `<div class="tbs-item"><div class="tbs-prompt">${esc(it.prompt)}</div>${rv ? `<div class="result show r-ok">정답: <b>${esc(it.answer)}</b></div>` : `<button type="button" class="mini" data-tr="${i}">정답 보기</button>`}</div>`;
    }).join("");
  }
  pane.innerHTML = `
    <div class="bar">${upBar}
      <label class="fld">문항 <select class="inp" id="tbsJump">${list.map((x, i) => `<option value="${i}" ${i === tbsState.idx ? "selected" : ""}>${esc(x.number || ("TBS " + (i + 1)))}</option>`).join("")}</select></label>
      <span class="sub">${tbsState.idx + 1} / ${list.length}</span>
      <button type="button" class="lnk u grow danger-t" id="tbsClear">${esc(sj)} TBS 전체 삭제</button>
    </div>
    <div class="qcard">
      <div class="qtop"><span class="qno">${esc(t.number || ("TBS " + (tbsState.idx + 1)))}</span>${t.code ? `<span class="qcode">${esc(t.code)}</span>` : ""}${t.title ? `<span class="sub">${esc(t.title)}</span>` : ""}
        ${t.status && t.status !== "OK" ? `<span class="chip warn">⚠ 원문 참고용</span>` : ""}</div>
      <div class="qbody">
        ${t.scenario ? `<div class="tbs-scn">${esc(t.scenario)}</div>` : ""}${exH}
        <div id="tbsBody">${bodyH}</div>${actionsH}${scoreH}
        ${t.explain ? `<div class="aux"><div class="bar"><button type="button" class="mini" id="tbsExpBtn">해설</button></div><div class="npanel" id="tbsExpPanel">${nseg("해설", t.explain)}</div></div>` : ""}
      </div>
      <div class="qnav"><button type="button" class="btn" id="tbsPrev" ${tbsState.idx <= 0 ? "disabled" : ""}>← 이전</button><span class="grow"></span><button type="button" class="btnp" id="tbsNext" ${tbsState.idx >= list.length - 1 ? "disabled" : ""}>다음 →</button></div>
    </div>`;
  pane.querySelectorAll("[data-cell]").forEach(el => { const upd = () => { tbsState.ans[el.dataset.cell] = el.value; }; el.addEventListener("input", upd); el.addEventListener("change", upd); });
  const eb = $("tbsExpBtn"); if (eb) eb.onclick = () => { $("tbsExpPanel").classList.toggle("show"); eb.classList.toggle("on"); };
  wireTbsUpload();
  const goT = idx => { tbsState = { key: sj, idx, ans: {}, graded: false, reveal: {} }; renderTbs(); };
  $("tbsJump").onchange = e => goT(Number(e.target.value));
  $("tbsPrev").onclick = () => goT(Math.max(0, tbsState.idx - 1));
  $("tbsNext").onclick = () => goT(Math.min(list.length - 1, tbsState.idx + 1));
  $("tbsClear").onclick = async () => { if (await askConfirm(`올린 ${sj} TBS 문제를 모두 삭제할까요?\n(다시 올리면 돼요)`, "삭제")) { st().tbs[sj] = []; save(); goT(0); toast("TBS를 모두 삭제했어요"); } };
  const gB = $("tbsGrade"); if (gB) gB.onclick = () => { tbsState.graded = true; renderTbs(); };
  const rB = $("tbsReset"); if (rB) rB.onclick = () => goT(tbsState.idx);
  pane.querySelectorAll("[data-tc]").forEach(b => b.onclick = () => { const i = Number(b.dataset.ti); if (tbsState.reveal[i]) return; tbsState.reveal[i] = { pick: b.dataset.tc }; renderTbs(); });
  pane.querySelectorAll("[data-tr]").forEach(b => b.onclick = () => { tbsState.reveal[Number(b.dataset.tr)] = {}; renderTbs(); });
}
function tbsAdd(text) {
  const data = JSON.parse(text);
  const arr = Array.isArray(data) ? data : (data.tbs || data.questions || []);
  if (!Array.isArray(arr) || !arr.length) throw new Error("TBS 항목을 찾지 못했어요 (tbs 배열 확인)");
  const sj = U().subj, r = C.tbsMerge(tbsList(), arr);
  st().tbs[sj] = r.list; save();
  tbsState = { key: sj, idx: 0, ans: {}, graded: false, reveal: {} }; renderTbs();
  toast(`TBS 등록: 추가 ${r.added}개${r.upd ? `, 갱신 ${r.upd}개` : ""}`);
}
function openTbsPaste() {
  const m = openModal(`📋 ${U().subj} TBS 붙여넣기`, `<div class="fmt">TBS JSON을 그대로 붙여넣으세요. 같은 번호(number)는 새 내용으로 갱신, 새 번호는 추가돼요.
  [ { "number": "TBS-1", "title": "…", "scenario": "…", "parts": [ { "title": "Part 1", "rows": [ { "prompt": "…", "type": "numeric", "answer": 21000 } ] } ] } ]</div>
    <textarea class="edit" id="tpText" rows="12" placeholder="여기에 붙여넣으세요"></textarea>
    <div class="preview" id="tpPrev" hidden></div>
    <div class="bar"><button type="button" class="btnp" id="tpGo">등록</button></div>`, { width: 720 });
  const check = () => {
    const box = $("tpPrev"); box.hidden = false;
    try { const d = JSON.parse($("tpText").value); const arr = Array.isArray(d) ? d : (d.tbs || d.questions || []); const have = new Set(tbsList().map(x => x.number));
      const nums = arr.map((x, i) => String(x.number || x.qid || "T-" + (tbsList().length + i + 1)));
      box.textContent = `TBS ${arr.length}개 — 새로 ${nums.filter(n => !have.has(n)).length} · 갱신 ${nums.filter(n => have.has(n)).length}`; return true; }
    catch (e) { box.textContent = "JSON 형식이 아니에요: " + e.message; return false; }
  };
  $("tpText").addEventListener("input", () => { if ($("tpText").value.trim()) check(); });
  $("tpGo").onclick = () => { if (!check()) return; try { tbsAdd($("tpText").value); m.close(); } catch (e) { toast(e.message); } };
  $("tpText").focus();
}
function wireTbsUpload() {
  const pb = $("tbsPaste"); if (pb) pb.onclick = openTbsPaste;
  const btn = $("tbsUpload"), inp = $("tbsFile"); if (!btn || !inp) return;
  btn.onclick = () => inp.click();
  inp.onchange = async e => {
    const f = e.target.files[0]; e.target.value = ""; if (!f) return;
    try { tbsAdd(await f.text()); } catch (err) { toast("불러오기 실패: " + (err.message || "JSON 형식을 확인하세요")); }
  };
}

/* ═════════ 이론정리 (섹션 × 단원 1~6) — 📝 이론 노트 / 🃏 개념 카드 ═════════ */
const thKey = (sec, unit) => sec + "::u" + (unit || 1);
const cardsOf = sec => st().cards[sec] || [];
function renderTheory() {
  const pane = $("pane"); if (!pane) return;
  const sec = curSec();
  if (!sec) { pane.innerHTML = emptyBox(`${esc(U().subj)}에 아직 섹션이 없어요.`, "섹션이 생기면 섹션마다 단원 1~6 이론 노트와 개념 카드를 만들 수 있어요.", true); return; }
  if (!(thUnit >= 1 && thUnit <= C.THEORY_UNITS)) thUnit = 1;
  const mode = U().thMode === "cards" ? "cards" : "note";
  const all = cardsOf(sec);
  const chips = Array.from({ length: C.THEORY_UNITS }, (_, i) => {
    const u = i + 1, has = (st().theory[thKey(sec, u)] || "").trim() ? " ✔" : "", n = all.filter(c => c.unit === u).length;
    return `<button type="button" data-u="${u}" class="${u === thUnit ? "on" : ""}" title="✔ 노트 있음 · 숫자 = 카드 수">단원 ${u}${has}${n ? ` · ${n}장` : ""}</button>`;
  }).join("");
  pane.innerHTML = `${secPicker()}
    <div class="bar"><span class="sec">${esc(secLabel(sec))} 이론정리</span>
      <span class="seg grow" id="thMode"><button type="button" data-v="note" class="${mode === "note" ? "on" : ""}">📝 이론 노트</button><button type="button" data-v="cards" class="${mode === "cards" ? "on" : ""}">🃏 개념 카드 ${all.length}</button></span></div>
    <div class="seg" id="thUnits">${chips}</div>
    <div id="thBox"></div>`;
  $("thUnits").querySelectorAll("[data-u]").forEach(b => b.onclick = () => { thUnit = Number(b.dataset.u); renderTheory(); });
  $("thMode").querySelectorAll("[data-v]").forEach(b => b.onclick = () => { U().thMode = b.dataset.v; save(); renderTheory(); });
  if (mode === "cards") renderCards(sec); else renderNote(sec);
}
function renderNote(sec) {
  const text = st().theory[thKey(sec, thUnit)] || "";
  $("thBox").innerHTML = `<div class="bar"><button type="button" class="btnp" id="thEdit">✏️ 단원 ${thUnit} 입력/수정</button><button type="button" class="btn" id="thImport">📄 파일/붙여넣기로 불러오기</button>
      ${text.trim() ? `<button type="button" class="btn grow" id="thToCards" title="「용어: 설명」 줄 · 제목과 그 아래 내용 · Q/A를 찾아 카드 후보로 보여줘요">✨ 이 노트로 개념 카드 만들기</button>` : ""}</div>
    <div class="th-doc ${text ? "" : "none"}" id="thDoc"></div>`;
  $("thDoc").textContent = text || `단원 ${thUnit}에 저장된 이론이 없어요. 「입력/수정」으로 작성하세요.`;
  $("thEdit").onclick = () => openTheoryEdit(sec, thUnit);
  $("thImport").onclick = () => openTheoryImport(sec, thUnit);
  const tc = $("thToCards"); if (tc) tc.onclick = () => openCardsFromTheory(sec, thUnit);
}
function openTheoryEdit(sec, unit) {
  const key = thKey(sec, unit);
  $("thBox").innerHTML = `<div class="elab">이론 노트 — ${esc(secLabel(sec))} · 단원 ${unit} <span class="sub">「용어: 설명」 · 「## 제목」 · 「Q: / A:」로 쓰면 개념 카드로 바꾸기 좋아요</span></div>
    <textarea class="edit th-edit" id="thArea"></textarea>
    <div class="bar"><button type="button" class="btnp" id="thSave">저장</button><button type="button" class="btn" id="thCancel">취소</button></div>`;
  $("thArea").value = st().theory[key] || ""; $("thArea").focus();
  $("thSave").onclick = () => { st().theory[key] = $("thArea").value.trim(); save(); renderTheory(); toast("이론을 저장했어요"); };
  $("thCancel").onclick = renderTheory;
}
function openTheoryImport(sec, unit) {
  const key = thKey(sec, unit);
  $("thBox").innerHTML = `<div class="elab">파일/붙여넣기로 이론 채우기 — ${esc(secLabel(sec))} · 단원 ${unit}</div>
    <div class="bar"><input type="file" id="thFile" accept=".txt,.md,.docx,text/plain" hidden><button type="button" class="btn" id="thPick">📄 파일 선택 (.docx / .txt / .md)</button><span class="sub" id="thName"></span></div>
    <textarea class="edit th-edit" id="thImp" placeholder="여기에 붙여넣거나 파일을 고르세요."></textarea>
    <label class="opt"><input type="checkbox" id="thAppend"> 기존 내용 뒤에 이어 붙이기 (끄면 바꿔 써요)</label>
    <div class="bar"><button type="button" class="btnp" id="thImpSave">적용</button><button type="button" class="btn" id="thImpCancel">취소</button></div>`;
  $("thPick").onclick = () => $("thFile").click();
  $("thFile").onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    $("thName").textContent = f.name + " 읽는 중…";
    try { $("thImp").value = await C.readTextFile(f); $("thName").textContent = f.name + " ✓"; }
    catch (err) { $("thName").textContent = f.name + " ✗"; toast(C.fileError(err)); }
    e.target.value = "";
  };
  $("thImpSave").onclick = async () => {
    const inc = $("thImp").value.trim(); if (!inc) { toast("내용이 없어요"); return; }
    const prev = st().theory[key] || "";
    if (prev.trim() && !$("thAppend").checked && !(await askConfirm(`단원 ${unit}에 이미 쓴 이론이 있어요. 새 내용으로 바꿔 쓸까요?\n(이어 붙이려면 「취소」 후 「이어 붙이기」를 켜세요)`, "바꿔 쓰기"))) return;
    st().theory[key] = $("thAppend").checked && prev ? prev + "\n\n" + inc : inc;
    save(); renderTheory(); toast("이론을 저장했어요");
  };
  $("thImpCancel").onclick = renderTheory;
}

/* ── 개념 카드 ── */
const CF_LABEL = { all: "전체", left: "모르는 카드", known: "아는 카드" };
const cardScope = () => U().fcScope === "sec" ? "sec" : "unit";
const scopedCards = sec => cardScope() === "sec" ? cardsOf(sec) : cardsOf(sec).filter(c => c.unit === thUnit);
const cardFilter = () => ["all", "left", "known"].includes(U().fcFilter) ? U().fcFilter : "all";
const passCard = (c, f) => f === "left" ? !c.known : f === "known" ? !!c.known : true;
function renderCards(sec) {
  const box = $("thBox"), scope = cardScope(), filt = cardFilter();
  const list = scopedCards(sec), nLeft = list.filter(c => !c.known).length;
  const rows = list.filter(c => passCard(c, filt));
  const noteHas = (st().theory[thKey(sec, thUnit)] || "").trim();
  box.innerHTML = `
    <div class="bar">
      <button type="button" class="btnp" id="cAdd">＋ 카드 추가</button>
      <button type="button" class="btn" id="cBulk">여러 개 붙여넣기</button>
      <button type="button" class="btn" id="cFromTh" ${noteHas ? `title="단원 ${thUnit} 이론 노트에서 카드 후보를 찾아요"` : `disabled title="단원 ${thUnit} 이론 노트가 비어 있어요"`}>✨ 이론 노트에서 만들기</button>
      <span class="seg grow" id="cScope"><button type="button" data-v="unit" class="${scope === "unit" ? "on" : ""}">단원 ${thUnit}</button><button type="button" data-v="sec" class="${scope === "sec" ? "on" : ""}">섹션 전체</button></span>
    </div>
    <div id="cForm"></div>
    <div class="bar">
      <span class="seg" id="cFilt">${["all", "left", "known"].map(f => `<button type="button" data-f="${f}" class="${filt === f ? "on" : ""}">${CF_LABEL[f]} ${f === "all" ? list.length : f === "left" ? nLeft : list.length - nLeft}</button>`).join("")}</span>
      <label class="opt"><input type="checkbox" id="fcShuf" ${U().fcShuffle ? "checked" : ""}> 섞기</label>
      <span class="grow"></span>
      <button type="button" class="btnp" id="cStudy" ${rows.length ? "" : `disabled title="공부할 카드가 없어요"`}>▶ 카드 공부 ${rows.length}장</button>
    </div>
    ${rows.length ? `<div class="cgrid">${rows.map(c => cardHtml(c, scope)).join("")}</div>`
      : emptyBox(list.length ? "이 조건에 해당하는 카드가 없어요." : `${scope === "unit" ? "단원 " + thUnit + "에" : "이 섹션에"} 아직 개념 카드가 없어요.`,
        list.length ? "" : "「＋ 카드 추가」로 하나씩, 「여러 개 붙여넣기」로 한꺼번에, 「이론 노트에서 만들기」로 노트에서 자동으로 만들 수 있어요.")}`;
  $("cAdd").onclick = () => openAddCard(sec);
  $("cBulk").onclick = () => openCardBulk(sec);
  $("cFromTh").onclick = () => openCardsFromTheory(sec, thUnit);
  $("cScope").querySelectorAll("[data-v]").forEach(b => b.onclick = () => { U().fcScope = b.dataset.v; save(); renderCards(sec); });
  $("cFilt").querySelectorAll("[data-f]").forEach(b => b.onclick = () => { U().fcFilter = b.dataset.f; save(); renderCards(sec); });
  $("fcShuf").onchange = e => { U().fcShuffle = e.target.checked; save(); };
  $("cStudy").onclick = () => {
    const pick = scopedCards(sec).filter(c => passCard(c, cardFilter()));
    startFlash(`${secLabel(sec)} · ${cardScope() === "unit" ? "단원 " + thUnit : "섹션 전체"} 개념 카드`,
      pick.map(c => ({ id: c.id, front: C.stripQ(c.front), back: C.stripA(c.back), tag: cardScope() === "sec" ? "단원 " + c.unit : "" })),
      (id, known) => { const c = cardsOf(sec).find(x => x.id === id); if (c) { c.known = known; c.seen = (c.seen || 0) + 1; c.last = Date.now(); save(); } }, ["Q.", "A."]);
  };
  box.querySelectorAll(".ccard [data-act]").forEach(b => b.onclick = async () => {
    const el = b.closest(".ccard"), c = cardsOf(sec).find(x => x.id === el.dataset.id); if (!c) return;
    if (b.dataset.act === "goq") { goToQuestion(sec, c.q, "explain"); return; }
    if (b.dataset.act === "del") { if (await askConfirm(`이 카드를 삭제할까요?\n「${c.front.slice(0, 60)}」`, "삭제")) { st().cards[sec] = cardsOf(sec).filter(x => x.id !== c.id); save(); renderTheory(); } }
    else editCardInline(el, sec, c);
  });
}
function cardHtml(c, scope) {
  const s = c.known ? ["ok", "아는 카드"] : c.seen ? ["err", "모름"] : ["gray", "새 카드"];
  return `<div class="ccard" data-id="${esc(c.id)}">
    <div class="cf qa"><b>Q.</b><span>${esc(C.stripQ(c.front))}</span></div><div class="cb qa"><b>A.</b><span>${esc(C.stripA(c.back) || "—")}</span></div>
    <div class="bar"><span class="chip ${s[0]}">${s[1]}</span>${scope === "sec" ? `<span class="chip gray">단원 ${c.unit}</span>` : ""}${c.q ? `<button type="button" class="chip q" data-act="goq" title="이 개념이 나온 문제로 가기">${esc(c.q)}</button>` : ""}<span class="grow"></span>
      <button type="button" class="btn sm" data-act="edit">수정</button><button type="button" class="btn sm" data-act="del">삭제</button></div></div>`;
}
function addCards(sec, unit, list) {
  const arr = st().cards[sec] || (st().cards[sec] = []); let added = 0, dup = 0;
  for (const c of list) {
    if (!String(c.front || "").trim()) continue;
    if (arr.some(x => x.unit === unit && C.sameText(x.front, c.front))) { dup++; continue; }
    arr.push(Object.assign({ id: C.newId("c"), unit, front: C.stripQ(c.front).trim(), back: C.stripA(c.back).trim(), known: false, seen: 0, at: Date.now() }, c.q ? { q: c.q } : {})); added++;
  }
  save(); return { added, dup };
}
function openAddCard(sec) {
  const f = $("cForm"); if (!f) return;
  f.innerHTML = `<div class="card cform">
    <label class="fld col">Q. 질문<textarea class="edit" id="cfF" rows="2" placeholder="예) Basis 의 뜻은?"></textarea></label>
    <label class="fld col">A. 답변<textarea class="edit" id="cfB" rows="4" placeholder="예) 손익을 계산할 때 기준이 되는 금액"></textarea></label>
    <div class="bar"><button type="button" class="btnp" id="cfSave">저장하고 다음 카드</button><button type="button" class="btn" id="cfClose">닫기</button><span class="sub">단원 ${thUnit}에 들어가요 · Ctrl+Enter = 저장</span></div></div>`;
  const doSave = () => {
    const front = $("cfF").value.trim(); if (!front) { toast("앞면을 써 주세요"); $("cfF").focus(); return; }
    const r = addCards(sec, thUnit, [{ front, back: $("cfB").value }]);
    if (!r.added) { toast("같은 앞면 카드가 이미 있어요"); return; }
    U().thMode = "cards"; renderTheory(); openAddCard(sec); toast("카드를 만들었어요");
  };
  $("cfSave").onclick = doSave;
  $("cfClose").onclick = () => { f.innerHTML = ""; };
  ["cfF", "cfB"].forEach(id => $(id).addEventListener("keydown", e => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); doSave(); } }));
  $("cfF").focus();
}
function editCardInline(el, sec, c) {
  el.innerHTML = `<textarea class="edit" rows="2"></textarea><textarea class="edit" rows="4"></textarea>
    <div class="bar"><label class="fld">단원 <select class="inp">${Array.from({ length: C.THEORY_UNITS }, (_, i) => `<option value="${i + 1}" ${c.unit === i + 1 ? "selected" : ""}>${i + 1}</option>`).join("")}</select></label>
      <span class="grow"></span><button type="button" class="btnp sm" data-a="save">저장</button><button type="button" class="btn sm" data-a="cancel">취소</button></div>`;
  const [tf, tb] = el.querySelectorAll("textarea"); tf.value = c.front; tb.value = c.back || ""; tf.focus();
  el.querySelector('[data-a="save"]').onclick = () => {
    const front = tf.value.trim(); if (!front) { toast("앞면을 써 주세요"); return; }
    c.front = front; c.back = tb.value.trim(); c.unit = Number(el.querySelector("select").value) || c.unit; save(); renderTheory(); toast("고쳤어요");
  };
  el.querySelector('[data-a="cancel"]').onclick = renderTheory;
}
const CARD_FORMAT =
`Q.와 A.를 두 줄로 쓰면 카드 하나예요 (여러 장 연달아 써도 돼요).
  Q. 질문
  A. 답변
  Q. 다음 질문
  A. 다음 답변
· 「개념 | 설명」 한 줄, 「Q. 질문 / A. 답변」 한 줄도 돼요
  첫 줄은 앞면
  다음 줄부터는 뒷면
· Word·메모장 파일을 골라도 돼요 (.docx / .txt / .md)`;
function openCardBulk(sec) {
  const unit = thUnit;
  const m = openModal(`개념 카드 여러 개 붙여넣기 — ${secLabel(sec)} · 단원 ${unit}`, `<div class="fmt">${esc(CARD_FORMAT)}</div>
    <div class="bar"><input type="file" id="cbFile" accept=".txt,.md,.docx,text/plain" hidden><button type="button" class="btn" id="cbPick">📄 파일 선택</button><span class="sub" id="cbName"></span></div>
    <textarea class="edit" id="cbText" rows="10" placeholder="여기에 붙여넣으세요"></textarea>
    <div class="preview" id="cbPrev" hidden></div>
    <div class="bar"><button type="button" class="btn" id="cbPv">미리보기</button><button type="button" class="btnp" id="cbAdd">카드 만들기</button></div>`);
  const preview = () => {
    const r = C.parseCards($("cbText").value), box = $("cbPrev"); box.hidden = false;
    const dup = r.cards.filter(c => cardsOf(sec).some(x => x.unit === unit && C.sameText(x.front, c.front))).length;
    box.textContent = r.cards.length
      ? `카드 ${r.cards.length}장${dup ? ` (이미 있는 앞면 ${dup}장은 건너뜀)` : ""}${r.skipped ? ` · 알아보지 못한 줄 ${r.skipped}개` : ""}\n\n` + r.cards.slice(0, 5).map(c => `Q. ${c.front.split("\n")[0]}\nA. ${(c.back || "—").split("\n")[0]}`).join("\n\n") + (r.cards.length > 5 ? `\n\n… 외 ${r.cards.length - 5}장` : "")
      : "카드를 찾지 못했어요. 위 형식을 확인하세요.";
    return r;
  };
  $("cbPick").onclick = () => $("cbFile").click();
  $("cbFile").onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    $("cbName").textContent = f.name + " 읽는 중…";
    try { $("cbText").value = await C.readTextFile(f); $("cbName").textContent = f.name + " ✓"; preview(); }
    catch (err) { $("cbName").textContent = f.name + " ✗"; toast(C.fileError(err)); }
    e.target.value = "";
  };
  $("cbPv").onclick = preview;
  $("cbAdd").onclick = () => {
    const r = preview(); if (!r.cards.length) return;
    const a = addCards(sec, unit, r.cards); m.close(); U().thMode = "cards"; save(); renderTheory();
    toast(`카드 ${a.added}장 만들었어요${a.dup ? ` · 이미 있는 ${a.dup}장 건너뜀` : ""}`);
  };
  $("cbText").focus();
}
const TH_TIPS =
`노트를 이렇게 쓰면 카드로 잘 바뀌어요
  용어: 설명      (또는  용어 - 설명 / 용어 | 설명)
  ## 제목  ·  ■ 제목  ·  [제목]  ·  제목:     → 그 아래 내용이 뒷면
  Q: 질문 / A: 답`;
function openCardsFromTheory(sec, unit) {
  const cands = C.cardsFromTheory(st().theory[thKey(sec, unit)] || "");
  const exists = c => cardsOf(sec).some(x => x.unit === unit && C.sameText(x.front, c.front));
  if (!cands.length) { openModal("이론 노트 → 개념 카드", `<div>노트에서 카드로 만들 줄을 찾지 못했어요.</div><div class="fmt">${esc(TH_TIPS)}</div>`, { width: 520 }); return; }
  const m = openModal(`이론 노트 → 개념 카드 (${secLabel(sec)} · 단원 ${unit})`, `
    <div class="sub">노트에서 카드 후보 ${cands.length}장을 찾았어요. 만들 카드만 체크하세요 (만든 뒤에도 고칠 수 있어요).</div>
    <div class="bar"><button type="button" class="lnk u" id="ctAll">모두 선택</button><button type="button" class="lnk u" id="ctNone">모두 해제</button></div>
    <div class="cands">${cands.map((c, i) => `<label class="cand ${exists(c) ? "dup" : ""}"><input type="checkbox" data-i="${i}" ${exists(c) ? "" : "checked"}>
      <span><span class="qa"><b>Q.</b><span><b>${esc(c.front)}</b>${exists(c) ? ` <span class="chip gray">이미 있음</span>` : ""}</span></span><span class="cb qa"><b>A.</b><span>${esc(c.back)}</span></span></span></label>`).join("")}</div>
    <div class="fmt">${esc(TH_TIPS)}</div>
    <div class="bar"><button type="button" class="btnp" id="ctMake"></button></div>`, { width: 720 });
  const boxes = [...m.body.querySelectorAll("[data-i]")];
  const count = () => { const n = boxes.filter(b => b.checked).length; $("ctMake").textContent = `선택한 카드 ${n}장 만들기`; $("ctMake").disabled = !n; };
  boxes.forEach(b => b.onchange = count);
  $("ctAll").onclick = () => { boxes.forEach(b => b.checked = true); count(); };
  $("ctNone").onclick = () => { boxes.forEach(b => b.checked = false); count(); };
  $("ctMake").onclick = () => {
    const a = addCards(sec, unit, boxes.filter(b => b.checked).map(b => cands[Number(b.dataset.i)]));
    m.close(); U().thMode = "cards"; save(); renderTheory();
    toast(`카드 ${a.added}장 만들었어요${a.dup ? ` · 이미 있는 ${a.dup}장 건너뜀` : ""}`);
  };
  count();
}

/* ═════════ 영어단어장 (섹션별 · 과목 전체) ═════════ */
const WF_LABEL = { all: "전체", left: "외울 단어", done: "외운 단어" };
let wbPeek = new Set();                              // 뜻 가리기 중 잠깐 본 단어 (화면에서만)
const wbScope = () => U().wbScope === "subj" ? "subj" : "sec";
function wordRows() {
  const secs = wbScope() === "subj" ? sectionsOf(U().subj, { withHidden: true }).map(s => s.id) : [curSec()];
  const out = []; for (const sec of secs) for (const w of (st().wordbook[sec] || [])) out.push({ w, sec });
  return out.sort((a, b) => (a.w.at || 0) - (b.w.at || 0));
}
function findWord(key) {
  const i = key.indexOf("|"), sec = key.slice(0, i), id = key.slice(i + 1);
  const w = (st().wordbook[sec] || []).find(x => x.id === id);
  return w ? { sec, w } : null;
}
function renderWordbook() {
  const pane = $("pane"); if (!pane) return;
  const sec = curSec();
  if (!sec) { pane.innerHTML = emptyBox(`${esc(U().subj)}에 아직 섹션이 없어요.`, "섹션이 생기면 섹션마다 영어단어장을 쓸 수 있어요.", true); return; }
  const scope = wbScope(), filt = ["all", "left", "done"].includes(U().wbFilter) ? U().wbFilter : "all", hide = !!U().wbHide, dir = U().wbDir === "ko" ? "ko" : "en";
  const all = wordRows(), nLeft = all.filter(r => !r.w.done).length;
  const rows = all.filter(r => filt === "left" ? !r.w.done : filt === "done" ? !!r.w.done : true);
  pane.innerHTML = `${secPicker()}
    <div class="bar"><span class="sec">${scope === "subj" ? esc(U().subj) + " 전체" : esc(secLabel(sec))} 영어단어장</span><span class="sub">총 ${all.length}개 · 외울 단어 ${nLeft}개</span>
      <span class="seg grow" id="wbScope"><button type="button" data-v="sec" class="${scope === "sec" ? "on" : ""}">이 섹션</button><button type="button" data-v="subj" class="${scope === "subj" ? "on" : ""}">${esc(U().subj)} 전체</button></span></div>
    <div class="card addbox">
      <div class="bar"><input class="inp w-t" id="wTerm" placeholder="영어 단어·표현" autocomplete="off"><input class="inp w-m" id="wMean" placeholder="뜻" autocomplete="off">
        <button type="button" class="btnp" id="wAdd">추가</button><button type="button" class="lnk u" id="wBulkT">여러 개 붙여넣기</button></div>
      <div id="wBulk" class="col-gap" hidden><textarea class="edit" id="wBulkText" rows="5" placeholder="한 줄에 하나:  단어 | 뜻    (또는  going concern 계속기업)"></textarea>
        <div class="bar"><button type="button" class="btnp" id="wBulkAdd">한꺼번에 추가</button><span class="sub">${esc(secLabel(sec))}에 들어가요 · 이미 있는 단어는 건너뛰어요</span></div></div>
    </div>
    <div class="bar">
      <span class="seg" id="wbFilt">${["all", "left", "done"].map(f => `<button type="button" data-f="${f}" class="${filt === f ? "on" : ""}">${WF_LABEL[f]} ${f === "all" ? all.length : f === "left" ? nLeft : all.length - nLeft}</button>`).join("")}</span>
      <label class="opt"><input type="checkbox" id="wbHide" ${hide ? "checked" : ""}> 뜻 가리기</label>
      <span class="grow"></span>
      <select class="inp" id="wbDir" title="카드 앞면"><option value="en" ${dir === "en" ? "selected" : ""}>영어 → 뜻</option><option value="ko" ${dir === "ko" ? "selected" : ""}>뜻 → 영어</option></select>
      <label class="opt"><input type="checkbox" id="fcShuf" ${U().fcShuffle ? "checked" : ""}> 섞기</label>
      <button type="button" class="btnp" id="wbStudy" ${rows.length ? "" : `disabled title="외울 단어가 없어요"`}>🃏 카드로 외우기 ${rows.length}개</button>
    </div>
    ${rows.length ? `<div class="card words">${rows.map(r => wordHtml(r, scope, hide)).join("")}</div>`
      : emptyBox(all.length ? "이 조건에 해당하는 단어가 없어요." : "아직 단어가 없어요.", all.length ? "" : "위 칸에 바로 쓰거나, 문제의 <b>해석 → 암기단어</b>에 쓴 뒤 <b>영어단어장에 추가</b>를 누르세요.")}`;
  const addOne = () => {
    const term = $("wTerm").value.trim(), mean = $("wMean").value.trim();
    if (!term) { toast("단어를 써 주세요"); $("wTerm").focus(); return; }
    const r = addWords(sec, [{ term, mean }]);
    renderWordbook(); $("wTerm").focus();
    toast(r.added ? `「${term}」 추가했어요` : `「${term}」은(는) 이미 있어요`);
  };
  $("wAdd").onclick = addOne;
  $("wTerm").addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); if ($("wMean").value.trim()) addOne(); else $("wMean").focus(); } });
  $("wMean").addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); addOne(); } });
  $("wBulkT").onclick = () => { $("wBulk").hidden = !$("wBulk").hidden; if (!$("wBulk").hidden) $("wBulkText").focus(); };
  $("wBulkAdd").onclick = () => {
    const items = C.parseWords($("wBulkText").value); if (!items.length) { toast("추가할 단어가 없어요"); return; }
    const r = addWords(sec, items); renderWordbook(); toast(`영어단어장 추가: ${r.added}개${r.dup ? `, 이미 있는 단어 ${r.dup}개` : ""}`);
  };
  $("wbScope").querySelectorAll("[data-v]").forEach(b => b.onclick = () => { U().wbScope = b.dataset.v; save(); renderWordbook(); });
  $("wbFilt").querySelectorAll("[data-f]").forEach(b => b.onclick = () => { U().wbFilter = b.dataset.f; save(); renderWordbook(); });
  $("wbHide").onchange = e => { U().wbHide = e.target.checked; wbPeek = new Set(); save(); renderWordbook(); };
  $("wbDir").onchange = e => { U().wbDir = e.target.value; save(); };
  $("fcShuf").onchange = e => { U().fcShuffle = e.target.checked; save(); };
  $("wbStudy").onclick = () => {
    const d = U().wbDir === "ko" ? "ko" : "en", sc = wbScope();
    startFlash(`${sc === "subj" ? U().subj + " 전체" : secLabel(sec)} 영어단어 (${d === "en" ? "영어 → 뜻" : "뜻 → 영어"})`,
      rows.map(r => ({ id: r.sec + "|" + r.w.id, front: d === "en" ? r.w.term : (r.w.meaning || "(뜻 없음) " + r.w.term), back: d === "en" ? (r.w.meaning || "") : r.w.term, tag: sc === "subj" ? secLabel(r.sec) : "" })),
      (key, known) => { const f = findWord(key); if (f) { f.w.done = known; save(); } });
  };
  pane.querySelectorAll(".word [data-act]").forEach(btn => btn.onclick = async () => {
    const row = btn.closest(".word"), f = findWord(row.dataset.k); if (!f) return;
    const act = btn.dataset.act;
    if (act === "done") { f.w.done = !f.w.done; save(); renderWordbook(); }
    else if (act === "peek") { wbPeek.add(row.dataset.k); renderWordbook(); }
    else if (act === "goq") goToQuestion(f.sec, f.w.q, "words");
    else if (act === "del") { if (await askConfirm(`「${f.w.term}」 단어를 삭제할까요?`, "삭제")) { st().wordbook[f.sec] = (st().wordbook[f.sec] || []).filter(x => x.id !== f.w.id); save(); renderWordbook(); } }
    else if (act === "edit") startWordEdit(row, f.w);
  });
}
function wordHtml(r, scope, hide) {
  const w = r.w, key = r.sec + "|" + w.id, peek = wbPeek.has(key);
  return `<div class="word ${w.done ? "done" : ""}" data-k="${esc(key)}">
    <span class="term">${esc(w.term)}</span>
    <span class="mean">${hide && !peek ? `<button type="button" class="lnk u peek" data-act="peek">뜻 보기</button>` : esc(w.meaning || "—")}</span>
    ${scope === "subj" ? `<span class="chip gray">${esc(secLabel(r.sec))}</span>` : ""}
    ${w.q ? `<button type="button" class="chip q" data-act="goq" title="이 단어가 나온 문제로 가기">${esc(w.q)}</button>` : ""}
    <span class="wact"><button type="button" class="btn sm ${w.done ? "on" : ""}" data-act="done">${w.done ? "외움 ✓" : "외움"}</button><button type="button" class="btn sm" data-act="edit">수정</button><button type="button" class="btn sm" data-act="del">삭제</button></span>
  </div>`;
}
function addWords(sec, items) {
  const list = st().wordbook[sec] || (st().wordbook[sec] = []); let added = 0, dup = 0;
  for (const it of items) {
    const ex = list.find(w => String(w.term).toLowerCase() === it.term.toLowerCase());
    if (ex) { dup++; if (!ex.meaning && it.mean) ex.meaning = it.mean; continue; }
    list.push(Object.assign({ id: C.newId("w"), term: it.term, meaning: it.mean || "", done: false, at: Date.now() }, it.q ? { q: it.q } : {})); added++;
  }
  save(); return { added, dup };
}
function startWordEdit(row, w) {
  row.classList.add("editing");
  row.innerHTML = `<input class="inp term-in"><input class="inp mean-in"><span class="wact"><button type="button" class="btnp sm" data-a="save">저장</button><button type="button" class="btn sm" data-a="cancel">취소</button></span>`;
  const ti = row.querySelector(".term-in"), mi = row.querySelector(".mean-in");
  ti.value = w.term; mi.value = w.meaning || ""; mi.focus();
  const saveIt = () => { const nt = ti.value.trim(); if (!nt) { toast("단어를 입력하세요"); return; } w.term = nt; w.meaning = mi.value.trim(); save(); renderWordbook(); toast("고쳤어요"); };
  row.querySelector('[data-a="save"]').onclick = saveIt;
  row.querySelector('[data-a="cancel"]').onclick = renderWordbook;
  [ti, mi].forEach(inp => inp.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); saveIt(); } }));
}
// 영어단어장·개념 카드 → 그 단어·개념이 나온 문제 (해석 / 개념 칸 펼친 채로)
function goToQuestion(sec, qid, panel) {
  U().sec[U().subj] = sec; U().q[sec] = qid; U().filter = "all"; U().tab = "mcq";
  if (!roundBank(sec).some(q => q.qid === qid)) {
    const full = roundsOf(sec).find(r => !r.range);
    if (full) U().round[sec] = full.id;
    else if (roundsOf(sec).length) { toast("전체 회독을 만든 뒤 이 문제를 열어 주세요"); return; }
  }
  resetPanels(); if (panel !== null) uiOpen[panel || "interp"] = true; save();
  const t = $("inTabs"); if (t) t.querySelectorAll("[data-tab]").forEach(x => x.classList.toggle("on", x.dataset.tab === "mcq"));
  renderSide(); renderPane();
}

/* ═════════ 카드 공부 (flash.js) ═════════ */
function startFlash(title, cards, onMark, labels) {
  if (!cards.length) { toast("공부할 카드가 없어요"); return; }
  const pane = $("pane"); if (!pane) return;
  flash = { ctl: flashView(pane, { title, cards, labels, shuffle: !!U().fcShuffle, onMark, onExit: () => { flash = null; renderPane(); } }) };
}

/* ═════════ 키보드: (카드 공부) Space·←·→ / (MCQ) A·B·C·D 고르기 · ←/→ 이동 (글 쓰는 칸에서는 안 먹음 — app.js에서 거름) ═════════ */
export function onKey(e) {
  if (flash && flash.ctl.key(e)) return;             // 카드 공부: Space 뒤집기 · ← 모름 · → 알아요
  if (U().tab !== "mcq" || !$("qView")) return;
  const k = e.key.toUpperCase();
  if (["A", "B", "C", "D"].includes(k)) { if ($("choices")) { e.preventDefault(); answer(k); } }
  else if (e.key === "ArrowLeft") { e.preventDefault(); go(-1); }
  else if (e.key === "ArrowRight") { e.preventDefault(); go(1); }
}
