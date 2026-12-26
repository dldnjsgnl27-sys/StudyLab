// StudyLab — TBS 풀이 화면 (문제 + 답안 표 | 자료 · 해석 · 개념 · 해설 · 계산표 · 메모)
//   왼쪽 문제와 오른쪽 칸을 나란히(가운데 막대로 비율 조절) · 좁은 화면은 한 칸씩
//   자료(Exhibits)는 오른쪽 칸에서 보거나 「새 창」으로 여러 개 띄움(이동·크기·접기·확대·형광펜·원본 쪽)
//   쓰던 답안·메모·계산표·형광펜은 저절로 저장(tbs-db.js saveDraft) · 정답·해설은 제출한 뒤에만
import * as T from "./tbs-core.js";
import * as DB from "./tbs-db.js";
import { S, save } from "./store.js";
import { newId } from "./mcq-core.js";
import { $, esc, toast, askConfirm } from "./ui.js";
import { guideDlg } from "./tbs-guide.js";

let W = null, host = null, tick = null, saveT = null;
export const active = () => !!W;
const fmtT = s => { s = Math.max(0, Math.floor(s)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return (h ? h + ":" : "") + String(m).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0"); };
const LS = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* 저장 막힘 */ } } };
const TABS = { q: "문제", ex: "자료", full: "전체해석", lit: "직독직해", words: "단어", concept: "개념", exp: "해설", sheet: "계산표", memo: "메모" };
const STUDY = ["full", "lit", "words", "concept"];
const RES = { ok: ["ok", "정답"], bad: ["err", "오답"], blank: ["warn", "미입력"], pend: ["gray", "검증대기"] };

/* ═════════ 열기 · 닫기 ═════════
   o: { p(문제 줄), mode: learn|real|review, kind, round{id,name}, attempt?, lock?(맞은 칸 잠그고 다시 풀기), variant?, mock?, hooks{ exit, nav(d), done(attempt), again(mode,opt) } } */
export async function openWs(el, o) {
  closeWs(); host = el; const p = o.p, pub = o.variant ? o.variant.pub : p.pub, did = o.variant ? "v:" + p.id : p.id;
  const d = o.mock ? o.mock.draft(p.id) : (DB.D.drafts[did] || {}), fresh = o.variant && d.seed !== o.variant.seed;
  W = Object.assign({ did, pub, study: o.variant ? o.variant.study : p.study || {}, ans: {}, sheet: { cells: {}, cw: {}, rh: {} }, memo: "", hl: {}, seen: {}, calc: [], elapsed: 0, flag: false, tab: "ex", ex: (pub.exhibits[0] || {}).id || "", zoom: 1, sel: null, wins: [], hint: false, result: null, key: null, mem: 0 }, fresh ? {} : pick(d), o);
  if (!W.mock && o.mode !== "review" && o.lock) { W.ans = Object.assign({}, o.lock.ans); W.elapsed = 0; }
  if (o.mode === "learn") W.tab = o.lock ? "ex" : "concept"; else if (!pub.exhibits.length) W.tab = "sheet";
  if (o.mode === "review" && o.attempt) { showAttempt(o.attempt, false); W.tab = "exp"; const my = W; render(); try { my.key = await DB.review(p.id); } catch (e) { my.keyErr = e.message; } if (W !== my) return; if (!my.key && !my.keyErr) my.keyErr = "제출한 기록이 서버에 없어요"; }
  render(); clearInterval(tick); tick = setInterval(onTick, 1000);
}
const pick = d => { const o = {}; for (const k of ["ans", "sheet", "memo", "hl", "seen", "calc", "elapsed", "flag"]) if (d[k] != null) o[k] = JSON.parse(JSON.stringify(d[k])); return o; };
export function closeWs() { if (!W) return; keep(true); clearInterval(tick); clearTimeout(saveT); W = null; const w = $("twWins"); if (w) w.remove(); document.body.classList.remove("tw-on"); }
const solving = () => W && !W.result && W.mode !== "review";
function onTick() {
  if (!W || document.hidden) return; if (W.mock) { W.mock.tick(); }
  if (!solving()) return; W.elapsed++; const t = $("twTime"); if (t) t.textContent = W.mock ? W.mock.left() : fmtT(W.elapsed); if (W.elapsed % 10 === 0) keep();
}
function keep(now) {
  clearTimeout(saveT); const my = W; if (!my || my.mode === "review") return;
  const go = () => { const v = Object.assign(pick(my), my.variant ? { seed: my.variant.seed } : {}); if (my.result) { v.ans = {}; v.elapsed = 0; } if (my.mock) my.mock.save(my.p.id, v); else DB.saveDraft(my.did, v); const s = $("twSaved"); if (s && W === my) s.textContent = "저장됨"; };
  if (now) go(); else { const s = $("twSaved"); if (s) s.textContent = "저장 중…"; saveT = setTimeout(go, 400); }
}
function showAttempt(a, draw) { W.attempt = a; W.result = a.result; W.ans = Object.assign({}, a.answers); if (a.meta) { if (a.meta.sheet) W.sheet = JSON.parse(JSON.stringify(a.meta.sheet)); if (a.meta.memo != null) W.memo = a.meta.memo; if (a.meta.calc) W.calc = a.meta.calc; } W.elapsed = Math.round((a.time_ms || 0) / 1000); if (draw) render(); }

/* ═════════ 화면 ═════════ */
function tabsNow() { const l = ["ex"]; if (!W.mock && (W.mode === "learn" || W.result || W.mode === "review")) l.push(...STUDY, "exp"); l.push("sheet", "memo"); return W.pub.exhibits.length ? l : l.filter(x => x !== "ex"); }
function render() {
  if (!W || !host) return; document.body.classList.add("tw-on");
  const one = host.clientWidth < 820, tabs = tabsNow(); W.one = one; if (!tabs.includes(W.tab) && !(one && W.tab === "q")) W.tab = tabs[0]; if (one && !W.oneInit) { W.oneInit = true; if (W.mode !== "learn" || W.lock) W.tab = "q"; }
  const oq = $("twQ"), keepTop = oq && W.drawn === W.did ? oq.scrollTop : 0; W.drawn = W.did;
  const p = W.pub, nEx = p.exhibits.length, done = !!W.result, hist = DB.D.attempts.filter(a => a.problem_id === W.p.id && (W.variant ? a.kind === "variant" : a.kind !== "variant"));
  host.innerHTML = `<div class="tw ${one ? "one" : ""}">
    <div class="tw-top">
      <button type="button" class="btn sm" data-a="exit">${W.mock ? "나가기(저장됨)" : "← 목록"}</button>
      <b class="qno">${esc(p.id)}</b><span class="qcode">${esc(p.tbs)}</span>${W.variant ? `<span class="chip warn" title="원본 문제의 숫자를 바꾼 연습 문제예요. 기록도 따로 남아요">변형 문제</span>` : ""}
      ${W.mock ? `<span class="chip gray">${esc(W.mock.label())}</span>` : `<span class="chip gray">${esc((W.attempt && W.attempt.round) || W.round.name)}${W.kind === "retry" && !done ? " · 다시 풀기" : ""}</span>`}
      <span class="qtime" id="twTime" title="${W.mock ? "남은 시간" : "풀이 시간"}">${W.mock ? W.mock.left() : fmtT(W.elapsed)}</span>
      ${W.mock || W.variant ? "" : `<span class="seg tw-mode">${[["learn", "개념학습"], ["real", "실전"], ["review", "복습"]].map(([k, l]) => `<button type="button" data-mode="${k}" class="${(done ? "review" : W.mode) === k ? "on" : ""}" ${k === "review" && !hist.length ? `disabled title="제출한 뒤에 볼 수 있어요"` : ""}>${l}</button>`).join("")}</span>`}
      <span class="grow"></span><span class="sub" id="twSaved"></span>
      <button type="button" class="btn sm ${W.flag ? "tw-flag" : ""}" data-a="flag" title="나중에 다시 볼 문제로 표시">${W.flag ? "⚑ 표시됨" : "⚐ 표시"}</button>
      <button type="button" class="btn sm" data-a="guide" title="푸는 방법과 정답 기준">푸는 방법</button><button type="button" class="btn sm" data-a="fs-" title="글자 작게">가−</button><button type="button" class="btn sm" data-a="fs+" title="글자 크게">가＋</button><button type="button" class="btn sm" data-a="calc">계산기</button>
      <button type="button" class="btn sm ${W.hlOn ? "tw-hlon" : ""}" data-a="hl" title="켜고 글자를 끌면 칠해져요 · 칠한 곳을 누르면 지워져요">형광펜</button>
      ${nEx > 1 ? `<button type="button" class="btn sm" data-a="tile" title="자료를 모두 창으로 띄워 나란히">자료 나란히</button>` : ""}
      ${done || W.mode === "review" ? "" : `<button type="button" class="btn sm" data-a="reset">초기화</button>`}
      <button type="button" class="btn sm" data-a="prev" title="이전 문제">◀</button><button type="button" class="btn sm" data-a="next" title="다음 문제">▶</button>
      ${W.mock ? `<button type="button" class="btnp sm" data-a="mock">${esc(W.mock.endLabel())}</button>` : done || W.mode === "review" ? "" : `<button type="button" class="btnp sm" data-a="submit">제출</button>`}
    </div>
    ${done ? resultBar() : ""}
    <div class="tw-body" id="twBody">
      <section class="tw-q" id="twQ"></section>
      <div class="tw-split" id="twSplit" title="끌어서 너비 조절"></div>
      <section class="tw-r"><div class="tabs tw-tabs">${(one ? ["q", ...tabs] : tabs).map(t => `<button type="button" data-t="${t}" class="${W.tab === t ? "on" : ""}">${TABS[t]}${t === "ex" ? ` ${nEx}` : ""}</button>`).join("")}</div><div class="tw-pane" id="twPane"></div></section>
    </div></div>`;
  const r = Number(LS.get("studylab_tbs_ratio")) || 56; if (!one) $("twBody").style.setProperty("--l", r + "%");
  host.querySelector(".tw-top").onclick = topClick; host.querySelector(".tw-tabs").onclick = e => { const b = e.target.closest("[data-t]"); if (b) setTab(b.dataset.t); };
  const rb = host.querySelector(".tw-res"); if (rb) rb.onclick = resClick;
  wireSplit(); drawQ(); drawPane(); oneSwitch(); $("twQ").scrollTop = keepTop;
}
function oneSwitch() { if (!W.one) return; $("twBody").classList.toggle("showq", W.tab === "q"); }
function setTab(t) {
  W.tab = t; if (STUDY.includes(t) && solving() && W.mode === "learn" && t !== "concept") W.hint = true;
  host.querySelectorAll("[data-t]").forEach(b => b.classList.toggle("on", b.dataset.t === t)); oneSwitch(); if (t !== "q") drawPane();
}
function wireSplit() {
  const sp = $("twSplit"); sp.onpointerdown = e => { sp.setPointerCapture(e.pointerId); const b = $("twBody").getBoundingClientRect(); sp.onpointermove = m => { const v = Math.max(25, Math.min(78, (m.clientX - b.left) / b.width * 100)); $("twBody").style.setProperty("--l", v + "%"); W.ratio = v; }; sp.onpointerup = () => { sp.onpointermove = null; if (W.ratio) LS.set("studylab_tbs_ratio", W.ratio.toFixed(1)); }; };
}
async function topClick(e) {
  const m = e.target.closest("[data-mode]"); if (m) { if (!m.disabled && !(m.dataset.mode === W.mode && !W.result)) W.hooks.again(m.dataset.mode); return; }
  const b = e.target.closest("[data-a]"); if (!b) return; const a = b.dataset.a;
  if (a === "exit") return W.hooks.exit(); if (a === "prev" || a === "next") { keep(true); return W.hooks.nav(a === "next" ? 1 : -1); }
  if (a === "mock") { keep(true); return W.mock.end(); }
  if (a === "flag") { W.flag = !W.flag; b.classList.toggle("tw-flag", W.flag); b.textContent = W.flag ? "⚑ 표시됨" : "⚐ 표시"; if (W.mode === "review") DB.saveDraft(W.did, Object.assign({}, DB.D.drafts[W.did] || {}, { flag: W.flag })); return keep(); }
  if (a === "fs-" || a === "fs+") { const u = S.store.ui, F = [0.9, 1, 1.12, 1.25, 1.4], n = Math.max(0, Math.min(4, (Number.isInteger(u.fs) ? u.fs : 2) + (a === "fs+" ? 1 : -1))); u.fs = n; document.documentElement.style.setProperty("--fs", F[n]); return save(); }
  if (a === "guide") return guideDlg();
  if (a === "calc") return openCalc(); if (a === "tile") return tile(); if (a === "submit") return doSubmit();
  if (a === "hl") { W.hlOn = !W.hlOn; b.classList.toggle("tw-hlon", W.hlOn); document.querySelectorAll("[data-hl]").forEach(x => x.classList.toggle("hl-on", W.hlOn)); return; }
  if (a === "reset") { if (await askConfirm("입력한 답을 모두 지울까요?\n메모·계산표·형광펜은 그대로 둬요.", "답 지우기")) { const l = W.lock ? W.lock.ans : {}; W.ans = Object.assign({}, l); keep(); drawQ(); } }
}

/* ───────── 문제 · 답안 표 ───────── */
const para = t => /^• /.test(t) ? `<p class="li">${esc(t.slice(2))}</p>` : `<p>${esc(t)}</p>`;
function drawQ() {
  const el = $("twQ"), p = W.pub;
  el.innerHTML = `<div class="tw-stem" data-hl="Q">${p.stem.map(para).join("")}</div>${solving() && !W.mock ? ruleBar(p) : ""}${p.tables.map((tb, i) => `${tb.instr ? `<p class="tw-instr">${esc(tb.instr)}</p>` : ""}<div class="tw-scroll">${tableHtml(tb, i)}</div>`).join("")}
    ${(p.pages || []).length && !W.variant ? `<div class="bar tw-src"><button type="button" class="lnk u sub" data-orig>교재 원본 쪽 보기 (${p.pages.join(", ")}쪽)</button></div>` : ""}`;
  wireTables(el); wireHl(el); calc(); const o = el.querySelector("[data-orig]"); if (o) o.onclick = () => openOriginal(p.pages, p.id + " 원본");
}
// 이 문제의 입력 규칙: 영문 지시사항에서 찾아 한국어로 (개념학습 모드에서만 — 실전은 영문을 직접 읽는 연습)
function ruleBar(p) {
  const s = p.stem.join(" ") + p.tables.map(t => t.instr || "").join(" "), r = ["노란 칸만 채워요"], neg = /as negative|as negatives/i.test(s), kinds = T.inputCells(p).map(c => c.kind);
  if (W.mode !== "learn") return `<div class="tw-rule">노란 칸을 채우고 <b>제출</b>을 누르면 칸마다 채점돼요. 입력 규칙(부호·0)은 영문 지시사항에 있어요.</div>`;
  if (kinds.includes("select")) r.push("목록이 나오는 칸은 하나를 골라요"); if (neg) r.push("이익·소득은 양수, 손실·공제는 음수(−5000 또는 (5,000))"); else if (/positive/i.test(s)) r.push("모든 금액을 양수로 써요"); if (/enter a zero/i.test(s)) r.push("0이 답이면 비우지 말고 0을 써요"); if (/nearest dollar/i.test(s)) r.push("달러 단위로 반올림해요"); if (p.tables.some(t => T.tableCells(t).some(c => c.type === "calc"))) r.push("회색 글씨 합계는 저절로 계산돼요");
  return `<div class="tw-rule"><b>이 문제 입력 규칙</b> ${r.map(esc).join(" · ")}</div>`;
}
const isNumTxt = t => /^\s*-?\$?\s*\(?\$?\s*[\d,]+(\.\d+)?\)?%?\s*$/.test(t);
function tableHtml(tb, ti) {
  const cells = T.tableCells(tb), n = Math.max(...cells.map(c => c.c + c.span)), head = tb.head == null ? 1 : tb.head, by = {}; cells.forEach(c => (by[c.r] = by[c.r] || []).push(c));
  const w = tb.w || [], sum = w.reduce((a, b) => a + b, 0) + 34;
  return `<table class="tt ${(w[0] || 0) <= 300 && sum > 640 ? "fz" : ""}" data-ti="${ti}" style="min-width:${Math.min(sum, 1100)}px"><colgroup><col style="width:34px">${Array.from({ length: n }, (_, i) => `<col style="width:${w[i] || 120}px">`).join("")}</colgroup>
    <thead><tr><th></th>${Array.from({ length: n }, (_, i) => `<th>${T.colName(i)}</th>`).join("")}</tr></thead>
    <tbody>${Object.keys(by).map(r => `<tr class="${r < head ? "hd" : ""}"><th>${Number(r) + 1}</th>${by[r].map(c => cellHtml(c, tb, r < head)).join("")}</tr>`).join("")}</tbody></table>`;
}
function cellHtml(c, tb, hd) {
  const sp = c.span > 1 ? ` colspan="${c.span}"` : "";
  if (c.type === "gray") return `<td class="gr"${sp}></td>`;
  if (c.type === "calc") return `<td class="r cal"${sp} data-calc="${c.id}" data-cur="${tb.cur || ""}" title="자동 계산"></td>`;
  if (c.type === "text") { const num = !hd && isNumTxt(c.text); return `<td${sp} class="${c.bold ? "b" : ""} ${num || c.al === "r" ? "r" : ""}" data-addr="${c.addr}">${esc(c.text)}</td>`; }
  const res = W.result && (W.result.cells || {})[c.id], lock = !!W.result || W.mode === "review" || (W.lock && W.lock.ok.includes(c.id)), v = W.ans[c.id] == null ? "" : W.ans[c.id], cls = `in ${res ? "g-" + res : ""} ${lock && !W.result ? "lk" : ""} ${W.sel === c.id ? "sel" : ""}`;
  const mk = res ? `<span class="tm">${{ ok: "✓", bad: "✗", blank: "–", pend: "?" }[res]}</span>` : "";
  let f;
  if (c.kind === "select") f = lock ? `<span class="ro">${esc(v || "—")}</span>` : `<select data-id="${c.id}"><option value=""></option>${((W.pub.lists || {})[c.list] || []).map(o => `<option ${o === v ? "selected" : ""}>${esc(o)}</option>`).join("")}</select>`;
  else if (c.kind === "check") f = `<input type="checkbox" data-id="${c.id}" ${v === "1" ? "checked" : ""} ${lock ? "disabled" : ""}>`;
  else if (lock) f = `<span class="ro r">${esc(T.fmtInput(v, c.kind)) || "—"}</span>`;
  else f = `<input type="text" data-id="${c.id}" data-kind="${c.kind}" autocomplete="off" ${["money", "num", "pct"].includes(c.kind) ? `inputmode="decimal" class="r"` : c.kind === "date" ? `placeholder="YYYY-MM-DD"` : ""} value="${esc(T.fmtInput(v, c.kind))}">`;
  return `<td class="${cls}"${sp} data-cell="${c.id}" ${lock && W.result ? `tabindex="0" title="눌러서 해설 보기"` : ""}>${f}${mk}</td>`;
}
function calc() { W.pub.tables.forEach(tb => { const v = T.calcTable(tb, W.ans); for (const id in v) { const el = host.querySelector(`[data-calc="${id}"]`); if (el) el.textContent = v[id] == null ? "—" : T.fmtNum(v[id], el.dataset.cur) || (el.dataset.cur + "0"); } }); }
function wireTables(el) {
  const inputs = () => [...el.querySelectorAll("[data-id]")], byId = id => el.querySelector(`[data-id="${id}"]`);
  const cells = T.inputCells(W.pub), pos = id => { const c = cells.find(x => x.id === id); return c && { t: W.pub.tables.indexOf(c.table), r: c.r, c: c.c, x: c }; };
  const go = (id, dr, dc) => { const p = pos(id); if (!p) return; const l = cells.filter(x => W.pub.tables.indexOf(x.table) === p.t && byId(x.id)); let t;
    if (dr) { const s = l.filter(x => x.c === p.c && (dr > 0 ? x.r > p.r : x.r < p.r)).sort((a, b) => dr > 0 ? a.r - b.r : b.r - a.r); t = s[0]; if (!t && dr === 9) { const i = l.findIndex(x => x.id === id); t = l.filter(x => x.c > p.c).sort((a, b) => a.c - b.c || a.r - b.r)[0] || l[i + 1]; } }
    else t = l.filter(x => x.r === p.r && (dc > 0 ? x.c > p.c : x.c < p.c)).sort((a, b) => dc > 0 ? a.c - b.c : b.c - a.c)[0];
    if (t) { const n = byId(t.id); n.focus(); if (n.select) n.select(); } };
  const setV = (id, v) => { W.ans[id] = v; if (v === "") delete W.ans[id]; calc(); keep(); };
  el.oninput = e => { const i = e.target; if (i.dataset.id) setV(i.dataset.id, i.type === "checkbox" ? (i.checked ? "1" : "") : i.value); };
  el.addEventListener("focusin", e => { const id = e.target.dataset && e.target.dataset.id; el.querySelectorAll("td.sel").forEach(x => x.classList.remove("sel")); if (id) { W.sel = id; e.target.closest("td").classList.add("sel"); const k = e.target.dataset.kind; if (["money", "num", "pct"].includes(k)) { const n = T.normNum(W.ans[id]); if (n != null && !Number.isNaN(n)) { e.target.value = String(n); e.target.select(); } } } });
  el.addEventListener("focusout", e => { const i = e.target; if (i.dataset && i.dataset.kind) { const n = T.normNum(i.value), bad = ["money", "num", "pct"].includes(i.dataset.kind) && n != null && Number.isNaN(n); i.closest("td").classList.toggle("nan", bad); i.title = bad ? "숫자로 읽을 수 없어요" : ""; if (!bad) i.value = T.fmtInput(i.value, i.dataset.kind); } });
  el.onkeydown = e => {
    const i = e.target, id = i.dataset && i.dataset.id; if (!id || e.isComposing) return; const sel = i.tagName === "SELECT";
    if (e.key === "Enter") { e.preventDefault(); go(id, e.shiftKey ? -1 : 9); }
    else if (e.key === "ArrowDown" && !sel) { e.preventDefault(); go(id, 1); } else if (e.key === "ArrowUp" && !sel) { e.preventDefault(); go(id, -1); }
    else if (e.key === "ArrowRight" && (sel || i.selectionStart === i.value.length)) { e.preventDefault(); go(id, 0, 1); } else if (e.key === "ArrowLeft" && (sel || (i.selectionStart === 0 && i.selectionEnd <= i.value.length && (i.selectionEnd === 0 || i.selectionEnd === i.value.length)))) { e.preventDefault(); go(id, 0, -1); }
  };
  el.onpaste = e => {
    const id = e.target.dataset && e.target.dataset.id; if (!id) return; const t = (e.clipboardData || window.clipboardData).getData("text").replace(/\r/g, "").replace(/\n$/, ""); if (!/[\t\n]/.test(t)) return;
    e.preventDefault(); const p = pos(id); t.split("\n").forEach((line, r) => line.split("\t").forEach((v, c) => { const x = cells.find(y => W.pub.tables.indexOf(y.table) === p.t && y.r === p.r + r && y.c === p.c + c), n = x && byId(x.id); if (n) { if (n.tagName === "SELECT") { const o = [...n.options].find(q => T.normText(q.value) === T.normText(v)); if (!o) return; n.value = o.value; setV(x.id, o.value); } else { n.value = T.fmtInput(v.trim(), x.kind); setV(x.id, v.trim()); } } }));
  };
  el.onclick = e => { const td = e.target.closest("td[data-cell]"); if (!td) return; if (W.result) { selCell(td.dataset.cell); } else { const i = td.querySelector("[data-id]"); if (i && e.target === td) i.focus(); } };
}
function selCell(id) { W.sel = id; host.querySelectorAll("td.sel").forEach(x => x.classList.remove("sel")); const td = host.querySelector(`[data-cell="${id}"]`); if (td) td.classList.add("sel"); setTab("exp"); }

/* ───────── 제출 · 결과 ───────── */
export const wsState = () => W;
async function doSubmit() {
  const my = W, cells = T.inputCells(W.pub), blank = cells.filter(c => T.isBlank(W.ans[c.id])).length;
  if (blank && !(await askConfirm(`아직 비어 있는 칸이 ${blank}개 있어요.\n빈칸은 「미입력」으로 채점돼요 (0이 답이면 0을 써야 해요).`, "그대로 제출", false))) return;
  if (W !== my) return; const btn = host.querySelector('[data-a="submit"]'); if (btn) { btn.disabled = true; btn.textContent = "채점 중…"; }
  const meta = { hint: !!W.hint, memo: W.memo, sheet: W.sheet, calc: W.calc.slice(-50), mode: W.mode, seen: Object.keys(W.seen) }, o = { problem_id: W.p.id, kind: W.variant ? "variant" : W.kind, round_id: W.round.id, round: W.round.name, answers: W.ans, time_ms: W.elapsed * 1000, meta };
  if (W.variant) { meta.seed = W.variant.seed; o.result = T.gradeCells(W.variant.key, W.ans); }
  try {
    const r = await DB.submit(o); if (W !== my) return;
    if (r.queued) { toast("서버에 연결이 안 돼서 이 기기에 저장해 뒀어요 — 연결되면 자동으로 채점해요"); W.hooks.exit(); return; }
    W.key = W.variant ? W.variant.key : r.key; W.attempt = r.attempt; W.result = r.attempt.result; W.tab = "exp"; W.sel = Object.keys(W.result.cells).find(id => W.result.cells[id] === "bad") || Object.keys(W.result.cells)[0]; keep(true); render(); W.hooks.done(r.attempt);
  } catch (e) { if (W === my && btn) { btn.disabled = false; btn.textContent = "제출"; } toast("제출하지 못했어요 — 답은 그대로 저장돼 있어요 (" + (e.message || e) + ")"); }
}
function resultBar() {
  const r = W.result, total = r.total + r.pend, wrong = r.bad + r.blank; let chain = "";
  if (W.key) { const d = diag(), c = Object.values(d).filter(x => x.type === "chain").length, f = Object.values(d).filter(x => x.type === "root").length; if (r.bad) chain = `<span class="sub">오답 진단: 처음 틀린 칸 ${f}개${c ? ` · 그 때문에 이어서 틀린 칸 ${c}개` : ""}</span>`; }
  return `<div class="tw-res"><span>입력칸 <b>${total}</b>개</span><span class="g">정답 <b>${r.ok}</b></span><span class="rd">오답 <b>${r.bad}</b></span><span>미입력 <b>${r.blank}</b></span>${r.pend ? `<span class="sub">검증대기 ${r.pend}(점수 제외)</span>` : ""}<span title="맞은 칸 ÷ 채점한 칸. 학습용 지표이고 실제 CPA 시험 배점이나 합격 예측이 아니에요">학습용 정답률 <b>${Number(r.score)}%</b></span>${chain}<span class="grow"></span>
    ${W.variant ? `<button type="button" class="btnp sm" data-r="var">다른 숫자로 다시</button>` : W.mock ? "" : `${wrong ? `<button type="button" class="btn sm" data-r="wrong">틀린 칸만 다시 풀기</button>` : ""}<button type="button" class="btn sm" data-r="all">전체 다시 풀기</button>${W.hooks.canVariant && W.hooks.canVariant() ? `<button type="button" class="btn sm" data-r="var">숫자 바꿔 풀기</button>` : ""}`}</div>`;
}
function resClick(e) { const b = e.target.closest("[data-r]"); if (!b) return; if (b.dataset.r === "wrong") W.hooks.again("real", { lock: { ans: Object.fromEntries(Object.entries(W.ans).filter(([id]) => W.result.cells[id] === "ok" || W.result.cells[id] === "pend")), ok: Object.keys(W.result.cells).filter(id => W.result.cells[id] === "ok") } }); else if (b.dataset.r === "all") W.hooks.again("real", { clear: true }); else W.hooks.variant(); }
const diag = () => W.key && W.result ? T.diagnose(W.key, W.ans, W.result, W.key.params) : {};
export const addrName = id => String(id).replace(/^T(\d+)_/, "표$1 ");

/* ───────── 오른쪽 칸 ───────── */
function drawPane() {
  const el = $("twPane"); if (!el || !W || W.tab === "q") return; el.onclick = null; el.className = "tw-pane";
  const s = W.study || {}, none = t => `<div class="none-msg">${t}</div>`;
  if (W.tab === "ex") return drawEx(el);
  if (W.tab === "sheet") return drawSheet(el);
  if (W.tab === "memo") { el.innerHTML = `<textarea class="edit tw-memo" placeholder="이 문제 메모 — 저절로 저장돼요" ${W.mode === "review" && !W.attempt ? "disabled" : ""}></textarea>`; const t = el.firstChild; t.value = W.memo || ""; t.oninput = () => { W.memo = t.value; if (W.result || W.mode === "review") { clearTimeout(W.mt); const a = W.attempt; W.mt = setTimeout(() => a && DB.setMeta(a, { memo: t.value }).catch(() => toast("메모를 서버에 못 올렸어요")), 800); } else keep(); }; return; }
  if (W.tab === "exp") return drawExp(el);
  if (W.tab === "full") { el.innerHTML = s.full ? `<div class="tw-text">${s.full.split(/\n{2,}/).map(b => /^\[.+\]$/.test(b.split("\n")[0]) ? `<h4>${esc(b.split("\n")[0].slice(1, -1))}</h4><p>${esc(b.split("\n").slice(1).join("\n"))}</p>` : `<p>${esc(b)}</p>`).join("")}</div>` : none("저장된 해석 없음"); return; }
  if (W.tab === "lit") { el.innerHTML = s.lit ? `<div class="tw-lit">${s.lit.split(/\n\s*\n/).map(b => `<div class="sent">${b.split("\n").filter(Boolean).map(l => { const i = l.indexOf(" | "); return `<div><span class="en">${esc(i < 0 ? l : l.slice(0, i))}</span><span class="ko">${esc(i < 0 ? "" : l.slice(i + 3))}</span></div>`; }).join("")}</div>`).join("")}</div>` : none("저장된 직독직해 없음"); return; }
  if (W.tab === "words") return drawWords(el, s.words || "");
  if (W.tab === "concept") { el.innerHTML = `<div class="tw-text">${W.mode === "learn" && !W.result ? `<div class="sub tw-flow">개념 → 영문 읽기 → 직독직해 → 풀이 → 채점 → 해설 → 복습</div>` : ""}${(s.concept || "").split(/\n{2,}/).map(b => /^■/.test(b) ? `<h4>${esc(b.split("\n")[0].replace(/^■\s*/, ""))}</h4><p>${esc(b.split("\n").slice(1).join("\n"))}</p>` : `<p>${esc(b)}</p>`).join("") || none("저장된 개념 없음")}${s.intent ? `<p class="intent">${esc(s.intent)}</p>` : ""}</div>`; }
}
function drawWords(el, txt) {
  const sec = W.p.unit, list = txt.split("\n").filter(l => l.includes(" | ")).map(l => { const i = l.indexOf(" | "); return [l.slice(0, i).trim(), l.slice(i + 3).trim()]; }), has = t => (S.store.wordbook[sec] || []).some(w => String(w.term).toLowerCase() === t.toLowerCase());
  el.innerHTML = list.length ? `<table class="tb tw-words"><thead><tr><th>영어 표현</th><th>한국어 의미</th><th></th></tr></thead><tbody>${list.map(([a, b], i) => `<tr><td><b>${esc(a)}</b></td><td>${esc(b)}</td><td class="r">${has(a) ? `<span class="chip ok">단어장</span>` : `<button type="button" class="btn sm" data-w="${i}" title="영어단어장에 넣기">＋</button>`}</td></tr>`).join("")}</tbody></table>` : `<div class="none-msg">저장된 단어 없음</div>`;
  el.onclick = e => { const b = e.target.closest("[data-w]"); if (!b) return; const [term, meaning] = list[b.dataset.w], l = S.store.wordbook[sec] || (S.store.wordbook[sec] = []); if (!has(term)) { l.push({ id: newId("w"), term, meaning, done: false, at: Date.now() }); save(); } drawWords(el, txt); };
}

/* ───────── 해설 ───────── */
function drawExp(el) {
  if (!W.result) { el.innerHTML = `<div class="none-msg">제출하면 칸마다 해설을 볼 수 있어요.</div>`; return; }
  if (!W.key) { el.innerHTML = `<div class="none-msg">${W.keyErr ? "해설을 불러오지 못했어요 — " + esc(W.keyErr) : "해설을 불러오는 중…"}</div>`; return; }
  const ids = Object.keys(W.key.cells), id = W.sel && W.key.cells[W.sel] ? W.sel : (W.sel = ids.find(x => W.result.cells[x] === "bad") || ids[0]), k = W.key.cells[id], res = (W.result.cells || {})[id] || T.gradeCell(k, W.ans[id]), d = diag()[id], num = ["money", "num", "pct"].includes(k.k || "money");
  const show = v => T.isBlank(v) ? "(빈칸)" : num ? T.fmtInput(v, k.k || "money") : String(v), exName = x => x === "Q" ? "문제 지문" : x === "T" ? "답안 표" : ((W.pub.exhibits.find(e => e.id === x) || {}).title || x);
  const hist = W.variant ? [] : DB.D.attempts.filter(a => a.problem_id === W.p.id && a.kind !== "variant" && a.result && a.result.cells && a.result.cells[id]).sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
  const terr = ((W.attempt && W.attempt.meta && W.attempt.meta.err) || {})[id] || "", changed = W.attempt && !W.variant && T.gradeCell(k, W.ans[id]) !== res;
  const sec = (t, v, c) => `<div class="xs ${c || ""}"><h5>${t}</h5><div>${v}</div></div>`;
  el.innerHTML = `<div class="tw-exp"><div class="bar"><button type="button" class="btn sm" data-n="-1">◀</button><select class="inp sm" id="xSel">${ids.map(x => `<option value="${x}" ${x === id ? "selected" : ""}>${esc(addrName(x))} · ${RES[W.result.cells[x] || "pend"][1]}</option>`).join("")}</select><button type="button" class="btn sm" data-n="1">▶</button><span class="chip ${RES[res][0]}">${RES[res][1]}</span>${k.s === "official" ? `<span class="chip gray">교재 공식 정답</span>` : k.s === "pending" ? "" : `<span class="chip gray" title="교재에 공식 정답이 없어 교재 이론과 세법을 근거로 직접 구하고 다시 계산해 확인한 답이에요">자체 산출 정답</span>`}</div>
    <div class="xg">${sec("내 답안", esc(show(W.ans[id])), res === "ok" ? "g" : res === "bad" ? "rd" : "")}${sec(k.s === "pending" ? "참고 답 (검증대기)" : "정답", esc(show(k.a)) + ((k.alt || []).length ? ` <span class="sub">또는 ${esc(k.alt.map(show).join(", "))}</span>` : ""))}</div>
    ${changed ? `<div class="notice">정답이 고쳐진 뒤예요 — 이 기록의 점수는 제출할 때 기준 그대로예요.</div>` : ""}
    ${d ? d.type === "chain" ? `<div class="notice">연쇄 오류 — 이 칸의 계산 방법은 맞았어요. 먼저 틀린 칸: ${d.first.map(f => `<button type="button" class="lnk u" data-go="${f}">${esc(addrName(f))}</button>`).join(", ")}</div>` : `<div class="notice">처음 틀린 칸이에요${d.hint === "sign" ? " — 금액은 맞고 부호만 반대예요" : d.from.length ? ` (앞 칸 ${d.from.map(addrName).join(", ")}도 틀렸지만, 그 값으로 계산해도 이 답이 나오지 않아요)` : ""}.</div>` : ""}
    ${sec("적용 개념", esc(k.c))}${sec("사용한 첨부자료", (k.x || []).map(([x, n], i) => `<button type="button" class="lnk u" data-src="${i}">${esc(exName(x))}</button> <span class="sub">「${esc(n.length > 60 ? n.slice(0, 60) + "…" : n)}」</span>`).join("<br>"))}
    ${sec("계산 공식", esc(k.fm))}${sec("숫자를 대입한 계산 과정", esc(k.calc))}${sec("해당 금액을 사용하는 이유", esc(k.why))}${sec("오답 원인", esc(k.err))}
    ${(res === "bad" || res === "blank") && W.attempt ? `<div class="xs"><h5>내 오답 유형</h5><div class="seg xt">${T.ERR_TYPES.map(t => `<button type="button" data-err="${t}" class="${terr === t ? "on" : ""}">${t}</button>`).join("")}</div></div>` : ""}
    ${hist.length > 1 ? sec("이전 회독과 비교", hist.map(a => `<span class="rb ${a.result.cells[id] === "ok" ? "ok" : a.result.cells[id] === "bad" ? "bad" : "none"} ${W.attempt && a.id === W.attempt.id ? "cur" : ""}">${esc(a.round || "")}${a.kind === "retry" ? " 다시" : a.kind === "mock" ? " 모의" : ""} ${esc(show(a.answers[id]))}</span>`).join(" ")) : ""}
    ${W.mode === "review" && hist.length ? sec("볼 기록", `<select class="inp sm" id="xAtt">${DB.D.attempts.filter(a => a.problem_id === W.p.id && a.kind !== "variant").map(a => `<option value="${a.id}" ${W.attempt && a.id === W.attempt.id ? "selected" : ""}>${esc(a.round || "")}${a.kind === "retry" ? " 다시 풀기" : a.kind === "mock" ? " 모의고사" : ""} · ${new Date(a.created_at).toLocaleDateString("ko-KR")} · ${Number(a.score)}% · ${fmtT((a.time_ms || 0) / 1000)}</option>`).join("")}</select>`) : ""}</div>`;
  $("xSel").onchange = e => selCell(e.target.value); const xa = $("xAtt"); if (xa) xa.onchange = e => { showAttempt(DB.D.attempts.find(a => a.id === e.target.value), true); };
  el.onclick = e => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.n) selCell(ids[(ids.indexOf(id) + Number(b.dataset.n) + ids.length) % ids.length]); else if (b.dataset.go) selCell(b.dataset.go);
    else if (b.dataset.src) openSource(...k.x[b.dataset.src]);
    else if (b.dataset.err) { const a = W.attempt, er = Object.assign({}, (a.meta || {}).err || {}); if (er[id] === b.dataset.err) delete er[id]; else er[id] = b.dataset.err; el.querySelectorAll("[data-err]").forEach(x => x.classList.toggle("on", x.dataset.err === er[id])); DB.setMeta(a, { err: er }).catch(() => toast("오답 유형을 서버에 못 올렸어요 — 잠시 뒤 다시 눌러 주세요")); }
  };
}
function openSource(x, needle) {
  if (x === "Q" || x === "T") { if (W.one) setTab("q"); return flash(x === "Q" ? host.querySelector(".tw-stem") : $("twQ"), needle, x === "T"); }
  const w = openWin(x); if (w) flash(w.querySelector(".tx"), needle);
}
function flash(root, needle, onlyTable) {
  if (!root) return; const l = [...root.querySelectorAll(onlyTable ? "table.tt td" : "td, p, h4, th")].filter(e => e.textContent.includes(needle)).sort((a, b) => a.textContent.length - b.textContent.length), t = l[0]; if (!t) return;
  const f = t.closest("tr") || t; f.classList.remove("flash"); void f.offsetWidth; f.classList.add("flash"); f.scrollIntoView({ block: "center", behavior: "smooth" }); setTimeout(() => f.classList.remove("flash"), 2600);
}

/* ───────── 자료(Exhibits) ───────── */
export function exHtml(ex) {
  return ex.blocks.map(b => b.h ? `<h4>${esc(b.h)}</h4>` : b.p ? `<p class="${b.ind ? "ind" : ""}">${esc(b.p)}</p>` : b.table ? `<div class="tw-scroll"><table class="xt-t ${b.table.plain ? "plain" : ""}"><colgroup>${(b.table.w || []).map(w => `<col style="width:${w}px">`).join("")}</colgroup>${b.table.rows.map(r => `<tr>${r.map(c => { const x = T.parseCell(c); return `<td${x.span > 1 ? ` colspan="${x.span}"` : ""} class="${x.bold ? "b" : ""} ${x.al === "r" || isNumTxt(x.text || "") ? "r" : ""}">${esc(x.text || "")}</td>`; }).join("")}</tr>`).join("")}</table></div>` : "").join("");
}
function drawEx(el) {
  const l = W.pub.exhibits, ex = l.find(e => e.id === W.ex) || l[0]; W.ex = ex.id; W.seen[ex.id] = 1; if (solving()) keep();
  el.innerHTML = `<div class="tw-exl">${l.map(e => `<span class="${e.id === ex.id ? "on" : ""}"><button type="button" class="lnk" data-ex="${e.id}">${W.seen[e.id] ? `<i title="확인한 자료">✓</i> ` : ""}${esc(e.title)}</button><button type="button" class="lnk u sub" data-pop="${e.id}" title="따로 창으로 띄우기">새 창</button></span>`).join("")}</div>
    <div class="bar tw-exb"><button type="button" class="btn sm" data-z="-1">가−</button><button type="button" class="btn sm" data-z="1">가＋</button>${W.variant ? "" : `<button type="button" class="btn sm" data-orig>원본 쪽 보기</button>`}<span class="sub">금액을 두 번 누르면 복사돼요</span></div>
    <div class="tx" data-hl="${ex.id}" style="--z:${W.zoom}">${exHtml(ex)}</div>`;
  el.onclick = e => { const b = e.target.closest("button"); if (!b) return; if (b.dataset.ex) { W.ex = b.dataset.ex; drawEx(el); } else if (b.dataset.pop) openWin(b.dataset.pop); else if (b.dataset.z) { W.zoom = Math.max(.7, Math.min(2, W.zoom + b.dataset.z * .1)); el.querySelector(".tx").style.setProperty("--z", W.zoom); } else if ("orig" in b.dataset) openOriginal(ex.pages, ex.title + " 원본"); };
  wireHl(el);
}
const copyAmount = e => { const s = String(getSelection()).trim() || (e.target.textContent || ""), m = s.match(/\(?\$?\s?\(?[\d,]+(?:\.\d+)?\)?%?/); if (m && navigator.clipboard) navigator.clipboard.writeText(m[0].replace(/[$\s]/g, "")).then(() => toast("복사: " + m[0].trim())).catch(() => {}); };

/* 떠 있는 창 */
function winBox() { let b = $("twWins"); if (!b) { b = document.createElement("div"); b.id = "twWins"; document.body.appendChild(b); } return b; }
let zTop = 30;
function makeWin(id, title, html, o) {
  o = o || {}; const box = winBox(); let w = box.querySelector(`[data-win="${id}"]`); if (w) { w.classList.remove("min"); w.style.zIndex = ++zTop; return w; }
  w = document.createElement("div"); w.className = "tw-win"; w.dataset.win = id; const n = box.children.length, vw = innerWidth, vh = innerHeight, ww = Math.min(o.w || 560, vw - 16), wh = Math.min(o.h || 440, vh - 80);
  w.style.cssText = `width:${ww}px;height:${wh}px;left:${Math.max(8, vw - ww - 24 - n * 28)}px;top:${Math.min(110 + n * 28, vh - wh - 8)}px;z-index:${++zTop}`;
  w.innerHTML = `<div class="wh"><b>${esc(title)}</b>${o.zoom ? `<button type="button" data-w="z-" title="작게">가−</button><button type="button" data-w="z+" title="크게">가＋</button>` : ""}<button type="button" data-w="min" title="접기/펴기">▁</button><button type="button" data-w="x" title="닫기">✕</button></div><div class="wb">${html}</div>`;
  box.appendChild(w); const h = w.querySelector(".wh");
  w.onpointerdown = () => { w.style.zIndex = ++zTop; };
  h.onpointerdown = e => { if (e.target.closest("button")) return; e.preventDefault(); h.setPointerCapture(e.pointerId); const sx = e.clientX - w.offsetLeft, sy = e.clientY - w.offsetTop; h.onpointermove = m => { w.style.left = Math.max(-w.offsetWidth + 120, Math.min(innerWidth - 60, m.clientX - sx)) + "px"; w.style.top = Math.max(0, Math.min(innerHeight - 36, m.clientY - sy)) + "px"; }; h.onpointerup = () => { h.onpointermove = null; }; };
  let z = 1; h.onclick = e => { const b = e.target.closest("[data-w]"); if (!b) return; const a = b.dataset.w; if (a === "x") w.remove(); else if (a === "min") w.classList.toggle("min"); else { z = Math.max(.5, Math.min(3, z + (a === "z+" ? .15 : -.15))); w.querySelector(".wb").style.setProperty("--z", z); } };
  return w;
}
function openWin(id) {
  const ex = W.pub.exhibits.find(e => e.id === id); if (!ex) return null; W.seen[id] = 1; if (solving()) keep();
  const w = makeWin(id, ex.title, `<div class="tx" data-hl="${id}">${exHtml(ex)}</div>`, { zoom: true, w: 600 }); wireHl(w); if (W.tab === "ex") drawEx($("twPane")); return w;
}
function tile() { const l = W.pub.exhibits.map(e => openWin(e.id)), n = l.length, cols = Math.min(n, innerWidth > 1200 ? 3 : 2), rows = Math.ceil(n / cols), w = Math.floor((innerWidth - 16) / cols), h = Math.floor((innerHeight - 100) / rows); l.forEach((x, i) => { Object.assign(x.style, { left: 8 + (i % cols) * w + "px", top: 92 + Math.floor(i / cols) * h + "px", width: w - 8 + "px", height: h - 8 + "px" }); }); }
async function openOriginal(pages, title) {
  const w = makeWin("orig" + pages.join("-"), title, `<div class="orig">불러오는 중…</div>`, { zoom: true, w: 640, h: 620 }), b = w.querySelector(".orig"); if (b.dataset.ok) return; b.dataset.ok = 1; let h = "";
  for (const n of pages) { try { const d = await DB.page(n); h += d ? `<div class="sub">PDF ${n}쪽</div><img src="${d}" alt="교재 ${n}쪽">` : `<p class="sub">${n}쪽 원본이 아직 없어요 (관리에서 「원본 쪽」 파일을 넣으면 보여요)</p>`; } catch (e) { h += `<p class="sub">${n}쪽을 불러오지 못했어요: ${esc(e.message)}</p>`; delete b.dataset.ok; } } b.innerHTML = h;
}

/* 형광펜: 글자 위치(시작~끝)를 저장 */
function wireHl(root) { root.querySelectorAll("[data-hl]").forEach(el => { const k = el.dataset.hl; el.classList.toggle("hl-on", !!W.hlOn); paint(el, W.hl[k] || []); el.onpointerup = () => setTimeout(() => mark(el, k), 0); el.ondblclick = copyAmount; el.addEventListener("click", e => { const m = e.target.closest("mark"); if (m && W.hlOn && String(getSelection()) === "") { const s = Number(m.dataset.s); W.hl[k] = (W.hl[k] || []).filter(r => r[0] !== s); repaint(k); keep(); } }); }); }
function mark(el, k) {
  if (!W || !W.hlOn) return; const s = getSelection(); if (!s.rangeCount || s.isCollapsed) return; const r = s.getRangeAt(0); if (!el.contains(r.startContainer) || !el.contains(r.endContainer)) return;
  const pre = document.createRange(); pre.selectNodeContents(el); pre.setEnd(r.startContainer, r.startOffset); let a = pre.toString().length, b = a + r.toString().length; if (b <= a) return;
  const keepR = []; for (const x of W.hl[k] || []) { if (x[1] < a || x[0] > b) keepR.push(x); else { a = Math.min(a, x[0]); b = Math.max(b, x[1]); } } W.hl[k] = [...keepR, [a, b]].sort((x, y) => x[0] - y[0]); s.removeAllRanges(); repaint(k); if (W.mode === "review" || W.result) DB.saveDraft(W.did, Object.assign({}, DB.D.drafts[W.did] || {}, { hl: W.hl })); else keep();
}
const repaint = k => document.querySelectorAll(`[data-hl="${k}"]`).forEach(el => paint(el, W.hl[k] || []));
function paint(el, ranges) {
  el.querySelectorAll("mark").forEach(m => { m.replaceWith(...m.childNodes); }); el.normalize(); if (!ranges.length) return;
  const nodes = [], tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let n, at = 0; while ((n = tw.nextNode())) { nodes.push([n, at, at + n.data.length]); at += n.data.length; }
  for (const [node, s, e] of nodes) { const hit = ranges.filter(r => r[0] < e && r[1] > s); let cur = node, base = s; for (const r of hit) { const a = Math.max(r[0], s) - base, b = Math.min(r[1], e) - base; const mid = a > 0 ? cur.splitText(a) : cur, rest = b - a < mid.data.length ? mid.splitText(b - a) : null; if (!/^\s*$/.test(mid.data)) { const m = document.createElement("mark"); m.dataset.s = r[0]; mid.replaceWith(m); m.appendChild(mid); } if (!rest) break; base = Math.min(r[1], e); cur = rest; } }
}

/* ───────── 계산기 ───────── */
function openCalc() {
  const keys = ["MC", "MR", "M+", "M−", "C", "⌫", "(", ")", "7", "8", "9", "÷", "4", "5", "6", "×", "1", "2", "3", "−", "0", ".", "%", "+"];
  const w = makeWin("calc", "계산기", `<div class="calc"><input class="inp" id="cIn" autocomplete="off" inputmode="decimal" placeholder="예) 120000*15%  →  Enter"><div class="cout" id="cOut">&nbsp;</div><div class="ck">${keys.map(k => `<button type="button" data-k="${k}">${k}</button>`).join("")}<button type="button" class="eq" data-k="=">=</button></div><div class="bar"><span class="sub" id="cMem"></span><button type="button" class="btn sm grow" data-k="put" title="마지막 결과를 고른 답안 칸에 넣기">칸에 넣기</button></div><div class="chist" id="cHist"></div></div>`, { w: 300, h: 500 });
  const i = $("cIn"), out = $("cOut"); let last = null; if (w.dataset.on) { i.focus(); return; } w.dataset.on = 1;
  const hist = () => { $("cMem").textContent = W.mem ? "M = " + T.fmtNum(W.mem) : ""; $("cHist").innerHTML = W.calc.slice(-30).reverse().map(([x, v]) => `<button type="button" data-h="${esc(v)}"><span>${esc(x)}</span><b>${esc(T.fmtNum(Number(v)) || "0")}</b></button>`).join(""); };
  const val = () => { const v = T.evalF(i.value.replace(/,/g, "").replace(/\$/g, ""), () => undefined); if (typeof v !== "number" || !Number.isFinite(v)) throw new Error("숫자가 아니에요"); return T.round(v, 8); };
  const run = () => { if (!i.value.trim()) return null; try { const v = val(); out.textContent = T.fmtNum(v) || "0"; W.calc.push([i.value, String(v)]); if (W.calc.length > 100) W.calc.shift(); last = v; i.value = String(v); hist(); if (solving()) keep(); return v; } catch (e) { out.textContent = e.message; return null; } };
  const cur = () => { try { return i.value.trim() ? val() : last || 0; } catch (e) { return 0; } };
  const press = k => { if (k === "=") run(); else if (k === "C") { i.value = ""; out.innerHTML = "&nbsp;"; } else if (k === "⌫") i.value = i.value.slice(0, -1); else if (k === "MC") { W.mem = 0; hist(); } else if (k === "MR") i.value += String(W.mem || 0); else if (k === "M+" || k === "M−") { W.mem = T.round((W.mem || 0) + (k === "M+" ? 1 : -1) * cur(), 8); hist(); } else if (k === "put") { const el = W.sel && host.querySelector(`[data-id="${W.sel}"]`), v = i.value.trim() ? cur() : last; if (!el || el.tagName === "SELECT" || v == null) { toast("먼저 답안 칸을 하나 누르세요"); return; } el.value = T.fmtInput(String(v), el.dataset.kind); W.ans[W.sel] = String(v); calc(); keep(); } else i.value += ({ "÷": "/", "×": "*", "−": "-" })[k] || k; };
  w.addEventListener("click", e => { const b = e.target.closest("[data-k]"), h = e.target.closest("[data-h]"); if (b) press(b.dataset.k); else if (h) i.value += h.dataset.h; }); i.onkeydown = e => { if (e.key === "Enter" || e.key === "=") { e.preventDefault(); run(); } }; hist(); i.focus();
}

/* ───────── 계산표(스프레드시트) ───────── 답안 표와 따로 · =SUM MIN MAX IF ROUND · 셀 참조 · 끌어서 고르고 복사 */
const SC = 10, SR = 30;
function drawSheet(el) {
  const sh = W.sheet, ro = W.mode === "review" || !!W.result; sh.cells = sh.cells || {}; sh.cw = sh.cw || {}; sh.rh = sh.rh || {}; const col = i => T.colName(i);
  el.className = "tw-pane sheet"; el.innerHTML = `<div class="bar tw-exb"><b id="sAddr">A1</b><input class="inp sm" id="sFx" placeholder="값이나 =SUM(A1:A5)" autocomplete="off" ${ro ? "disabled" : ""}><span class="sub">답안 표와 따로인 연습용이에요</span></div><div class="sgrid"><table><thead><tr><th></th>${Array.from({ length: SC }, (_, c) => `<th data-c="${c}" style="width:${sh.cw[c] || 92}px">${col(c)}<i data-rc="${c}"></i></th>`).join("")}</tr></thead><tbody>${Array.from({ length: SR }, (_, r) => `<tr style="height:${sh.rh[r] || 26}px"><th>${r + 1}<i data-rr="${r}"></i></th>${Array.from({ length: SC }, (_, c) => `<td data-s="${col(c)}${r + 1}"><input ${ro ? "readonly" : ""} tabindex="${c || r ? -1 : 0}"></td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
  const inp = a => el.querySelector(`[data-s="${a}"] input`), fx = $("sFx"); let cur = "A1", a0 = null, drag = false, range = null;
  const value = (a, on) => { const raw = sh.cells[a]; if (raw == null || raw === "") return ""; if (!String(raw).startsWith("=")) { const n = T.normNum(raw); return n == null || Number.isNaN(n) ? raw : n; } on = on || new Set(); if (on.has(a)) throw new Error("순환"); on.add(a); const v = T.evalF(raw, n => T.addrOf(n) ? value(n.toUpperCase(), on) : undefined); on.delete(a); return v; };
  const show = () => el.querySelectorAll("[data-s]").forEach(td => { const a = td.dataset.s, i = td.firstChild; if (document.activeElement === i && !i.readOnly && W.sEdit) return; let v = ""; try { v = value(a); td.classList.remove("er"); } catch (e) { v = "오류"; td.classList.add("er"); td.title = e.message; } if (typeof v === "number") { i.value = v === 0 ? "0" : T.fmtNum(T.round(v, 4)); i.className = "r"; } else { i.value = v === true ? "TRUE" : v === false ? "FALSE" : v; i.className = ""; } });
  const set = (a, v) => { if (v === "" || v == null) delete sh.cells[a]; else sh.cells[a] = String(v); if (solving()) keep(); };
  const paintSel = () => { el.querySelectorAll("td.ss").forEach(x => x.classList.remove("ss")); if (range) for (let r = range.r1; r <= range.r2; r++) for (let c = range.c1; c <= range.c2; c++) el.querySelector(`[data-s="${col(c)}${r + 1}"]`).classList.add("ss"); };
  const setRange = (a, b) => { const x = T.addrOf(a), y = T.addrOf(b); range = { r1: Math.min(x.r, y.r), r2: Math.max(x.r, y.r), c1: Math.min(x.c, y.c), c2: Math.max(x.c, y.c) }; paintSel(); };
  const go = (a, dr, dc) => { const p = T.addrOf(a), n = col(Math.max(0, Math.min(SC - 1, p.c + dc))) + (Math.max(0, Math.min(SR - 1, p.r + dr)) + 1); inp(n).focus(); inp(n).select(); };
  const g = el.querySelector(".sgrid");
  g.addEventListener("focusin", e => { const td = e.target.closest("[data-s]"); if (!td) return; cur = td.dataset.s; $("sAddr").textContent = cur; fx.value = sh.cells[cur] || ""; if (!ro) { W.sEdit = true; e.target.value = sh.cells[cur] || ""; } });
  g.addEventListener("focusout", () => { W.sEdit = false; show(); });
  g.addEventListener("input", e => { const td = e.target.closest("[data-s]"); if (td) { set(td.dataset.s, e.target.value); fx.value = e.target.value; } });
  fx.oninput = () => { set(cur, fx.value); show(); }; fx.onkeydown = e => { if (e.key === "Enter") go(cur, 1, 0); };
  g.addEventListener("keydown", e => { const td = e.target.closest("[data-s]"); if (!td || e.isComposing) return; const a = td.dataset.s, i = e.target; if (e.key === "Enter") { e.preventDefault(); go(a, e.shiftKey ? -1 : 1, 0); } else if (e.key === "Tab") { e.preventDefault(); go(a, 0, e.shiftKey ? -1 : 1); } else if (e.key === "ArrowDown") { e.preventDefault(); go(a, 1, 0); } else if (e.key === "ArrowUp") { e.preventDefault(); go(a, -1, 0); } else if (e.key === "ArrowRight" && i.selectionEnd === i.value.length) { e.preventDefault(); go(a, 0, 1); } else if (e.key === "ArrowLeft" && i.selectionStart === 0) { e.preventDefault(); go(a, 0, -1); } else if (e.key === "Delete" && range && (range.r1 !== range.r2 || range.c1 !== range.c2) && !ro) { e.preventDefault(); each((x) => set(x, "")); i.value = ""; show(); } });
  const each = fn => { for (let r = range.r1; r <= range.r2; r++) for (let c = range.c1; c <= range.c2; c++) fn(col(c) + (r + 1), r, c); };
  g.addEventListener("pointerdown", e => { const td = e.target.closest("[data-s]"); if (td) { drag = true; a0 = e.shiftKey && a0 ? a0 : td.dataset.s; setRange(a0, td.dataset.s); } }); g.addEventListener("pointerover", e => { const td = e.target.closest("[data-s]"); if (drag && td && e.buttons) setRange(a0, td.dataset.s); }); g.addEventListener("pointerup", () => { drag = false; });
  g.addEventListener("copy", e => { if (!range || (range.r1 === range.r2 && range.c1 === range.c2)) return; e.preventDefault(); const rows = []; for (let r = range.r1; r <= range.r2; r++) { const l = []; for (let c = range.c1; c <= range.c2; c++) { let v = ""; try { v = value(col(c) + (r + 1)); } catch (x) { v = ""; } l.push(v); } rows.push(l.join("\t")); } e.clipboardData.setData("text/plain", rows.join("\n")); toast("고른 칸을 복사했어요"); });
  g.addEventListener("paste", e => { const td = e.target.closest("[data-s]"); if (!td || ro) return; const t = e.clipboardData.getData("text").replace(/\r/g, "").replace(/\n$/, ""); if (!/[\t\n]/.test(t)) return; e.preventDefault(); const p = T.addrOf(td.dataset.s); t.split("\n").forEach((l, r) => l.split("\t").forEach((v, c) => { if (p.r + r < SR && p.c + c < SC) set(col(p.c + c) + (p.r + r + 1), v.trim()); })); e.target.value = sh.cells[td.dataset.s] || ""; show(); });
  g.querySelectorAll("[data-rc]").forEach(h => h.onpointerdown = e => { e.preventDefault(); e.stopPropagation(); h.setPointerCapture(e.pointerId); const th = h.parentNode, w = th.offsetWidth, x = e.clientX; h.onpointermove = m => { const v = Math.max(40, w + m.clientX - x); th.style.width = v + "px"; sh.cw[h.dataset.rc] = v; }; h.onpointerup = () => { h.onpointermove = null; if (solving()) keep(); }; });
  g.querySelectorAll("[data-rr]").forEach(h => h.onpointerdown = e => { e.preventDefault(); h.setPointerCapture(e.pointerId); const tr = h.closest("tr"), w = tr.offsetHeight, y = e.clientY; h.onpointermove = m => { const v = Math.max(20, w + m.clientY - y); tr.style.height = v + "px"; sh.rh[h.dataset.rr] = v; }; h.onpointerup = () => { h.onpointermove = null; if (solving()) keep(); }; });
  show();
}
export function rerender() { if (W && host && host.isConnected) render(); }
export function rehost(el) { host = el; if (W) render(); }
let rz = null; const fit = () => { clearTimeout(rz); rz = setTimeout(() => { if (W && host && host.clientWidth && (host.clientWidth < 820) !== !!W.one) render(); }, 150); };
if (typeof window !== "undefined") { window.addEventListener("resize", fit); if (typeof ResizeObserver !== "undefined") new ResizeObserver(fit).observe(document.documentElement); window.addEventListener("pagehide", () => { if (W) keep(true); DB.flushDrafts(); }); document.addEventListener("visibilitychange", () => { if (document.hidden) { if (W) keep(true); DB.flushDrafts(); } }); }
