// StudyLab — 목표관리 화면 (맨 위 「StudyLab」 로고를 누르면 · ui.top = "home") — 모양은 E-chon 홈(업무관리)과 같게
//   왼쪽: 오늘 할 일(‹ › 다른 날 · 지난 날 못 끝낸 일 「오늘로」) · 가운데: 주별 목표 / 월별 목표 · 오른쪽: 연간 목표 + 진행도(이번 주 남은 할 일)
//   항목: 글 누르면 고치기 · 상태 누르면 시작 전 → 진행 중 → 완료 · ✕ 두 번(「지울까요?」) = 지우기
//   「🎯 문제 할당량」: 과목 + 문제 수 → 그 기간에 푼 문제를 회독 기록으로 자동으로 셈 (규칙은 goals-core.js)
import * as G from "./goals-core.js";
import { SUBJECTS, newId } from "./mcq-core.js";
import { S, save } from "./store.js";
import { $, esc, toast } from "./ui.js";

let view = null;
const nav = { day: null, week: null, month: null, year: null };    // 보고 있는 기간 (화면에서만 · 새로 열면 지금으로)
let carryOpen = false, quotaOpen = {}, editing = null, armed = null, armTimer = null, refocus = null;
const WC = { "시작 전": ["#5B6575", "#B4BAC4"], "진행 중": ["#8A5A00", "#E0A23A"], "완료": ["#1D4FB0", "#2F7DE1"] };   // E-chon 홈과 같은 색
const LIST_TITLE = { day: "할 일", week: "주별 목표", month: "월별 목표", year: "연간 목표" };

const st = () => S.store;
const goals = () => st().goals || (st().goals = G.freshGoals());
const keyNow = kind => G.periodKey(kind, new Date());
const cur = kind => nav[kind] || keyNow(kind);
function listRef(kind, key) { const g = goals(); return (g[kind][key] = g[kind][key] || []); }
const findIt = (kind, key, id) => listRef(kind, key).find(x => x.id === id);
function change(fn, msg) { fn(); save(); render(); if (msg) toast(msg); }

export function mountGoals(el) { view = el; render(); }

/* ───────── 그리기 ───────── */
function render() {
  if (!view) return;
  const today = keyNow("day");
  view.innerHTML = `<div class="gl-page">
    <div class="gl-head"><h1>목표관리</h1><span class="sub">${esc(G.dayLabel(today))}</span></div>
    <div class="gl-grid">
      <section class="hc" id="glDay">${dayCard(today)}</section>
      <section class="hc" id="glMid"><div class="hh">목표</div>${listBlock("week")}${listBlock("month")}</section>
      <div class="gl-col">
        <section class="hc" id="glYear">${listBlock("year", true)}</section>
        <section class="hc" id="glProg">${progressCard()}</section>
      </div>
    </div></div>`;
  wire();
  if (refocus) { const el = view.querySelector(refocus); refocus = null; if (el) el.focus(); }
  const ed = view.querySelector("[data-editbox]"); if (ed) { ed.focus(); ed.select(); }
}

function navHtml(kind) {
  const key = cur(kind), rel = G.relLabel(kind, key);
  return `<span class="gl-nav"><button type="button" class="gl-arw" data-nav="${kind}" data-d="-1" aria-label="이전" title="이전">‹</button>
    <span class="gl-per">${esc(G.periodLabel(kind, key))}${rel ? ` <b>${rel}</b>` : ""}</span>
    <button type="button" class="gl-arw" data-nav="${kind}" data-d="1" aria-label="다음" title="다음">›</button>
    ${key !== keyNow(kind) ? `<button type="button" class="lnk gl-back" data-navnow="${kind}">${G.relLabel(kind, keyNow(kind))}로</button>` : ""}</span>`;
}

function dayCard(today) {
  const key = cur("day"), rel = G.relLabel("day", key);
  const p = G.progress(st(), "day", key);
  let html = `<div class="hh">${rel === "오늘" ? "오늘 할 일" : (rel ? rel + " 할 일" : "할 일")}<span class="sub">${p.total ? `${p.done}/${p.total}` : ""}</span>${navHtml("day")}</div>`;
  html += listBlock("day", true);
  if (key === today) {
    const co = G.carryover(st(), today);
    if (co.length) {
      html += `<div class="wl gl-carry"><button type="button" class="wt gl-fold" data-carry aria-expanded="${carryOpen}" title="눌러서 펼치기·접기"><span class="arw">${carryOpen ? "▼" : "▶"}</span>지난 날 못 끝낸 일<span style="font-weight:400">${co.length}</span><span class="sub" style="margin-left:auto;font-weight:400">최근 2주</span></button>
        ${carryOpen ? co.map(({ key: k, it }) => `<div class="wrow" data-row>
          <span class="gl-d">${esc(k.slice(5).replace("-", "/"))}</span>
          <span class="gl-t">${esc(it.t)}</span>${it.quota ? `<span class="gl-qc">${G.quotaCount(st(), "day", k, it)}/${it.quota.n}</span>` : `<span class="sub">${esc(it.st)}</span>`}
          <button type="button" class="btn sm" data-move="${esc(k)}" data-id="${esc(it.id)}" title="오늘 할 일로 옮겨요 (그날 기록엔 「오늘로 옮김」 표시)">오늘로</button>
        </div>`).join("") + `<div class="bar" style="padding:4px 8px"><button type="button" class="lnk u" data-moveall style="font-size:12px">모두 오늘로</button></div>` : ""}
      </div>`;
    }
  }
  return html;
}

// 목록 하나 (할 일 · 주 · 달 · 연) — bare = 카드 제목이 따로 있음
function listBlock(kind, bare) {
  const key = cur(kind), items = G.listOf(goals(), kind, key), p = G.progress(st(), kind, key);
  const head = kind === "year" ? `<div class="hh">연간 목표<span class="sub">${p.total ? `${p.done}/${p.total}` : ""}</span>${navHtml("year")}</div>`
    : bare ? "" : `<div class="wt">${LIST_TITLE[kind]}<span style="font-weight:400">${p.total ? `${p.done}/${p.total}` : ""}</span>${navHtml(kind)}</div>`;
  const qo = !!quotaOpen[kind];
  return `${head}<div class="wl" data-list="${kind}">
    ${items.map(it => rowHtml(kind, key, it)).join("") || `<div class="gl-empty">${kind === "day" ? "아직 할 일이 없어요" : "아직 목표가 없어요"}</div>`}
    <div class="gl-add"><input type="text" class="wadd" data-add="${kind}" placeholder="＋ 추가하기" aria-label="${LIST_TITLE[kind]} 추가" enterkeyhint="done">
      <button type="button" class="lnk gl-qbtn ${qo ? "on" : ""}" data-qopen="${kind}" title="과목과 문제 수를 정하면, 이 기간에 푼 문제를 회독 기록으로 자동으로 세요">🎯 문제 할당량</button></div>
    ${qo ? `<div class="gl-quota"><select class="inp" data-qsubj="${kind}" aria-label="과목">${SUBJECTS.map(s => `<option value="${s}">${s}</option>`).join("")}<option value="all">전체 과목</option></select>
      <input type="number" class="inp" data-qn="${kind}" min="1" step="1" inputmode="numeric" placeholder="${kind === "day" ? "30" : kind === "week" ? "150" : kind === "month" ? "600" : "3000"}" aria-label="문제 수"> 문제
      <button type="button" class="btnp sm" data-qadd="${kind}">추가</button></div>` : ""}
  </div>`;
}

function rowHtml(kind, key, it) {
  const done = G.isDone(st(), kind, key, it), id = esc(it.id);
  const isEd = editing && editing.id === it.id;
  const text = isEd ? `<input type="text" class="inp gl-edit" data-editbox value="${esc(it.t)}" aria-label="고치기">`
    : `<span class="gl-t ${done || it.moved ? "done" : ""}" data-edit="${id}" title="눌러서 고치기">${esc(it.t)}</span>`;
  let right;
  if (it.moved) right = `<span class="sub" title="${esc(it.moved)}">→ 오늘로 옮김</span>`;
  else if (it.quota) {
    const c = G.quotaCount(st(), kind, key, it), pct = Math.min(100, Math.round(c / it.quota.n * 100));
    right = `<span class="gl-qc ${done ? "ok" : ""}" title="이 기간에 푼 ${it.quota.subj === "all" ? "전체" : it.quota.subj} 문제 (회독 기록으로 자동 · 「오답만」 다시 푼 것은 빼요)">${c}/${it.quota.n}<span class="track"><span class="fill" style="width:${pct}%"></span></span></span>`;
  } else {
    const c = WC[it.st] || WC["시작 전"];
    right = `<button type="button" class="wst" data-cycle="${id}" title="눌러서 상태 바꾸기 (시작 전 → 진행 중 → 완료)" style="color:${c[0]}"><span class="dot" style="background:${c[1]}"></span>${esc(it.st)}</button>`;
  }
  const del = armed === it.id ? `<button type="button" class="btn sm danger" data-del="${id}">지울까요?</button>`
    : `<button type="button" class="wdel" data-del="${id}" aria-label="${esc(it.t)} 지우기" title="지우기">✕</button>`;
  return `<div class="wrow" data-row data-kind="${kind}" data-key="${esc(key)}" data-id="${id}">${text}${right}${del}</div>`;
}

function bar(label, sub, p) {
  return `<div class="gl-bar"><div class="gl-bl"><b>${label}</b><span class="sub">${sub}</span><span class="gl-pct">${p.pct}%</span><span class="sub">${p.done}/${p.total}</span></div>
    <div class="gl-track"><div style="width:${p.pct}%"></div></div></div>`;
}
function progressCard() {
  const now = new Date(), S0 = st(), today = keyNow("day");
  const solvedToday = G.solvedIn(S0, "all", ...G.periodRange("day", today));
  let html = `<div class="hh">진행도</div>`;
  html += bar("오늘 할 일", `오늘 푼 문제 ${solvedToday}`, G.progress(S0, "day", today));
  html += bar("이번 주 목표", esc(G.periodLabel("week", keyNow("week"))), G.progress(S0, "week", keyNow("week")));
  html += bar("이번 달 목표", `${now.getMonth() + 1}월`, G.progress(S0, "month", keyNow("month")));
  html += bar("연간 목표", `${now.getFullYear()}년`, G.progress(S0, "year", keyNow("year")));
  const W = G.weekLeft(S0, now);
  const left = W.rows.filter(r => !r.done), doneQ = W.rows.filter(r => r.done && r.quota);
  html += `<div class="gl-left-box"><div class="gl-lh"><b>이번 주 남은 할 일</b><span class="sub">남은 날 ${W.days}일 (오늘 포함)</span></div>`;
  if (!W.rows.length) html += `<div class="sub gl-lnote">가운데 「주별 목표」에 할 일이나 「🎯 문제 할당량」을 넣으면 여기에 남은 수가 보여요</div>`;
  else if (!left.length) html += `<div class="gl-lnote gl-alldone">이번 주 목표를 다 끝냈어요 🎉</div>`;
  for (const r of left) {
    if (r.quota) html += `<div class="gl-lrow"><div class="gl-ll"><span class="gl-lt">${esc(r.it.t)}</span><b class="gl-lleft">${r.left}문제 남음</b></div>
      <div class="sub">${r.cnt} / ${r.n} 풀었어요 · 하루 ${r.perDay}문제씩</div><div class="gl-track"><div style="width:${Math.min(100, Math.round(r.cnt / r.n * 100))}%"></div></div></div>`;
    else { const c = WC[r.it.st] || WC["시작 전"]; html += `<div class="gl-lrow"><div class="gl-ll"><span class="gl-lt">${esc(r.it.t)}</span><span class="gl-st" style="color:${c[0]}"><span class="dot" style="background:${c[1]}"></span>${esc(r.it.st)}</span></div></div>`; }
  }
  for (const r of doneQ) html += `<div class="gl-lrow done"><div class="gl-ll"><span class="gl-lt">${esc(r.it.t)}</span><span class="gl-lok">✓ 다 풀었어요 (${r.cnt}/${r.n})</span></div></div>`;
  return html + `</div>`;
}

/* ───────── 누르기 · 쓰기 ───────── */
function wire() {
  view.onclick = e => {
    const t = e.target.closest("button, [data-edit]"); if (!t || !view.contains(t)) { if (armed) disarm(); return; }
    const row = t.closest("[data-row]"), d = t.dataset;
    if (d.nav) { const k = d.nav; nav[k] = G.shiftKey(k, cur(k), Number(d.d)); if (nav[k] === keyNow(k)) nav[k] = null; editing = null; render(); return; }
    if (d.navnow) { nav[d.navnow] = null; editing = null; render(); return; }
    if ("carry" in d) { carryOpen = !carryOpen; render(); return; }
    if (d.qopen) { quotaOpen[d.qopen] = !quotaOpen[d.qopen]; if (quotaOpen[d.qopen]) refocus = `[data-qn="${d.qopen}"]`; render(); return; }
    if (d.qadd) { addQuota(d.qadd); return; }
    if (d.move) { moveToToday([{ key: d.move, id: d.id }]); return; }
    if ("moveall" in d) { moveToToday(G.carryover(st(), keyNow("day")).map(x => ({ key: x.key, id: x.it.id }))); return; }
    if (!row) return;
    const kind = row.dataset.kind, key = row.dataset.key, id = row.dataset.id;
    if (d.cycle) { change(() => { const x = findIt(kind, key, id); if (x) { x.st = G.ST[(G.ST.indexOf(x.st) + 1) % G.ST.length]; x.upd = Date.now(); } }); return; }
    if (d.del) {
      if (armed !== id) { armed = id; clearTimeout(armTimer); armTimer = setTimeout(disarm, 3500); render(); return; }
      armed = null; clearTimeout(armTimer);
      change(() => { const x = findIt(kind, key, id); if (x) { x.del = true; x.upd = Date.now(); } }, "지웠어요");
      return;
    }
    if (d.edit) { editing = { kind, key, id }; render(); }
  };
  view.querySelectorAll("[data-add]").forEach(inp => inp.addEventListener("keydown", e => {
    if (e.key !== "Enter" || e.isComposing) return;
    e.preventDefault();
    const v = inp.value.trim(); if (!v) return;
    const kind = inp.dataset.add;
    refocus = `[data-add="${kind}"]`;
    change(() => listRef(kind, cur(kind)).push({ id: newId("g"), t: v, st: G.ST[0], upd: Date.now() }));
  }));
  view.querySelectorAll("[data-qn]").forEach(inp => inp.addEventListener("keydown", e => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); addQuota(inp.dataset.qn); } }));
  const ed = view.querySelector("[data-editbox]");
  if (ed) {
    ed.addEventListener("keydown", e => {
      if (e.isComposing) return;
      if (e.key === "Enter") { e.preventDefault(); finishEdit(ed.value); }
      else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); editing = null; render(); }
    });
    ed.addEventListener("blur", () => { if (editing) finishEdit(ed.value); });
  }
}
function disarm() { if (!armed) return; armed = null; clearTimeout(armTimer); if (view && view.isConnected) render(); }
function finishEdit(v) {
  const e = editing; if (!e) return; editing = null;
  const t = String(v || "").trim(), x = findIt(e.kind, e.key, e.id);
  if (!x || !t || t === x.t) { render(); return; }
  change(() => { x.t = t; x.upd = Date.now(); });
}
function addQuota(kind) {
  const subj = view.querySelector(`[data-qsubj="${kind}"]`).value, n = Math.round(Number(view.querySelector(`[data-qn="${kind}"]`).value));
  if (!(n > 0)) { toast("문제 수를 써 주세요"); view.querySelector(`[data-qn="${kind}"]`).focus(); return; }
  const q = { subj, n };
  quotaOpen[kind] = false;
  change(() => listRef(kind, cur(kind)).push({ id: newId("g"), t: G.quotaText(q), st: G.ST[0], upd: Date.now(), quota: q }), `${G.quotaText(q)} 할당량을 넣었어요 — 푼 문제를 자동으로 세요`);
}
function moveToToday(list) {
  const today = keyNow("day"); let n = 0;
  change(() => {
    for (const { key, id } of list) {
      const x = findIt("day", key, id); if (!x || x.moved || x.del) continue;
      const now = Date.now(); x.moved = today; x.upd = now;
      const copy = { id: newId("g"), t: x.t, st: x.st === "완료" ? G.ST[0] : x.st, upd: now };
      if (x.quota) copy.quota = Object.assign({}, x.quota);
      listRef("day", today).push(copy); n++;
    }
  }, null);
  if (n) toast(`${n}개를 오늘 할 일로 옮겼어요`);
  if (!G.carryover(st(), today).length) { carryOpen = false; render(); }
}
