// StudyLab — TBS 메뉴 (TCP 4 아래) — 홈 · 단원별 목록 · 오답노트 · 실전모의고사 · 관리(고치기·이력·파일)
//   풀이 화면은 tbs-ws.js · 규칙은 tbs-core.js · 저장은 tbs-db.js · 회독은 기존 StudyLab 회독(store.rounds, section "TBS")을 그대로 씀
import * as T from "./tbs-core.js";
import * as DB from "./tbs-db.js";
import * as WS from "./tbs-ws.js";
import { S, save } from "./store.js";
import { newId, nextRoundName } from "./mcq-core.js";
import { $, esc, toast, askConfirm, openModal, download } from "./ui.js";

const D = DB.D, st = () => S.store, U = () => S.store.ui;
let el = null, hooks = {};
const V = () => { const u = U(); if (!u.tbs || typeof u.tbs !== "object") u.tbs = { view: "home" }; return u.tbs; };
export const SUB = [["home", "TBS 홈"], ...T.UNITS, ["wrong", "오답노트"], ["mock", "실전모의고사"]];
const mmss = ms => { const s = Math.round((ms || 0) / 1000); return s ? `${Math.floor(s / 60)}분 ${String(s % 60).padStart(2, "0")}초` : "–"; };
const pct = v => v == null ? "–" : Math.round(v) + "%";
const date = x => new Date(x).toLocaleDateString("ko-KR", { month: "numeric", day: "numeric" });

/* ───────── 회독 ───────── */
const rounds = () => st().rounds.filter(r => r.section === "TBS").sort((a, b) => a.createdAt - b.createdAt);
function round(create) { const l = rounds(); let r = l.find(x => x.id === U().round.TBS) || l[l.length - 1]; if (!r && create) { r = { id: newId("r"), section: "TBS", name: "1회독", createdAt: Date.now() }; st().rounds.push(r); U().round.TBS = r.id; save(); } return r || { id: "", name: "1회독" }; }
async function newRound() { const l = rounds(); if (!l.length) { round(true); return paint(); } if (!(await askConfirm("새 회독을 시작할까요?\n지난 회독 기록은 그대로 남아요.", "시작", false))) return; const r = { id: newId("r"), section: "TBS", name: nextRoundName(l), createdAt: Date.now() }; st().rounds.push(r); U().round.TBS = r.id; save(); paint(); toast(r.name + "을 시작해요"); }

/* ───────── 왼쪽 메뉴 ───────── */
export function sideTbs(on) {
  const v = V().view, n = D.problems.length, rid = round().id, done = new Set(D.attempts.filter(a => a.kind === "main" && a.round_id === rid).map(a => a.problem_id)).size;
  return `<div class="client tbs-m ${on ? "on" : ""}"><button type="button" class="pick" data-tbs="home"><span class="nm">TBS</span><span class="sub">${n ? `${n}문제 · ${esc(round().name)} ${done}/${n}` : D.state === "loading" ? "불러오는 중…" : "시뮬레이션"}</span>${n ? `<span class="track"><span class="fill" style="width:${Math.round(done / n * 100)}%"></span></span>` : ""}</button></div>
    ${on ? `<div class="tbs-sub">${SUB.slice(1).map(([k, l]) => `<button type="button" data-tbs="${k}" class="${v === k ? "on" : ""}">${l}</button>`).join("")}</div>` : ""}`;
}
export function openView(v) { WS.closeWs(); V().view = v; V().pid = ""; save(); }

/* ───────── 틀 ───────── */
export function mountTbs(e, h) {
  el = e; hooks = h || {}; D.on = () => { if (el && el.isConnected && !WS.active()) { paint(); if (hooks.side) hooks.side(); } };
  if (WS.active()) { frame(true); WS.rehost($("tbsBody")); return; }
  paint();
}
export function leaveTbs(side) { WS.closeWs(); el = null; D.on = side ? () => side() : null; }
function frame(ws) {
  document.body.classList.toggle("tbs-ws", !!ws);
  el.innerHTML = ws ? `<div id="tbsBody"></div>` : `<div class="only-m tbs-mnav">${hooks.picker ? hooks.picker() : ""}<select class="inp" id="tbsNav">${SUB.map(([k, l]) => `<option value="${k}" ${V().view === k ? "selected" : ""}>${l}</option>`).join("")}</select></div><div id="tbsBody" class="tbs-body"></div>`;
  const n = $("tbsNav"); if (n) n.onchange = () => { openView(n.value); paint(); };
}
const STATE = {
  loading: ["불러오는 중…", ""],
  login: ["로그인하면 TBS 문제가 보여요.", "교재 자료는 비공개라 로그인한 본인만 볼 수 있어요. 오른쪽 위 <b>☁ 로그인</b>을 눌러 주세요."],
  notable: ["Supabase에 TBS 표가 아직 없어요.", "SQL Editor에서 <b>supabase/003_tbs.sql</b>을 실행해 주세요. 기존 기록은 그대로예요."],
  noaccess: ["이 계정은 TBS 자료를 볼 수 없어요.", "자료가 없는 게 아니라 권한이 없는 상태예요. 처음 만든 계정으로 로그인했는지 확인해 주세요."],
  error: ["서버에서 읽지 못했어요.", "자료가 사라진 게 아니에요. 30초마다 다시 시도하고, 그동안 서버에 아무것도 덮어쓰지 않아요."],
  empty: ["아직 등록된 TBS 문제가 없어요.", "아래 <b>파일 가져오기</b>로 문제 파일을 넣어 주세요."],
};
function paint() {
  if (!el) return; frame(false); const b = $("tbsBody"), v = V().view;
  if (D.state !== "ready") {
    const [t, s] = STATE[D.state] || STATE.error, imp = D.state === "empty" ? D.role === "admin" : D.state === "login";
    b.innerHTML = `<div class="empty card"><b>${t}</b><div class="sub" style="margin-top:6px;line-height:1.7">${s}${D.info && D.state === "error" ? `<br>(${esc(D.info)})` : ""}</div><div class="bar" style="justify-content:center;margin-top:14px">${["error", "notable", "noaccess"].includes(D.state) ? `<button type="button" class="btnp" id="tRetry">다시 불러오기</button>` : ""}${imp ? `<button type="button" class="${D.state === "empty" ? "btnp" : "btn"}" id="tImp">${D.state === "empty" ? "파일 가져오기" : "로그인 없이 이 기기에서만 쓰기 (파일 가져오기)"}</button>` : ""}</div></div>${legacyBar()}`;
    if ($("tRetry")) $("tRetry").onclick = () => DB.load(); if ($("tImp")) $("tImp").onclick = importDlg; wireLegacy(); return;
  }
  if (v === "home") home(b); else if (v === "wrong") wrong(b); else if (v === "mock") mock(b); else if (v === "legacy") { b.innerHTML = `<div class="bar"><button type="button" class="btn sm" id="lgBack">← TBS 홈</button><span class="sub">예전 TBS 탭에 올렸던 문제예요 (그대로 보존)</span></div><div id="pane" class="col-gap"></div>`; $("lgBack").onclick = () => { openView("home"); paint(); }; hooks.legacy(); } else unit(b, v);
}
const legacyN = () => (st().tbs.TCP || []).length;
const legacyBar = () => legacyN() ? `<div class="notice">예전 TBS 탭에 올린 문제 ${legacyN()}개가 있어요. <button type="button" class="lnk u" id="lgOpen">열기</button></div>` : "";
function wireLegacy() { const b = $("lgOpen"); if (b) b.onclick = () => { V().view = "legacy"; save(); paint(); }; }
const banner = () => (D.offline ? `<div class="notice">서버에 연결이 안 돼서 이 기기에 저장해 둔 문제를 보여 주고 있어요. 제출하면 보관했다가 연결될 때 채점해요.</div>` : "") + (D.pending ? `<div class="notice">채점을 기다리는 제출이 ${D.pending}개 있어요. <button type="button" class="lnk u" data-act="flush">지금 보내기</button></div>` : "") + (D.mode === "local" ? `<div class="notice">이 기기에서만 쓰는 중이에요 — 채점도 이 브라우저에서 하고, 다른 기기와 맞추지 않아요. 로그인하면 서버에 저장돼요.</div>` : "");
const roundBar = () => { const l = rounds(), r = round(); return `<label class="fld">회독 <select class="inp" data-act="round" ${l.length ? "" : "disabled"}>${(l.length ? l : [r]).map(x => `<option value="${x.id}" ${x.id === r.id ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</select></label><button type="button" class="btn" data-act="newround">＋ 새 회독</button>`; };
function wire(b) {
  b.onclick = e => {
    const x = e.target.closest("[data-act]"); if (!x || x.tagName === "SELECT") return; const a = x.dataset.act, id = x.dataset.id;
    if (a === "learn" || a === "real" || a === "review") openProblem(id, a); else if (a === "var") startVariant(id); else if (a === "newround") newRound(); else if (a === "flush") DB.flush().then(n => { toast(n ? `${n}개를 채점했어요` : "아직 서버에 연결이 안 돼요"); paint(); });
    else if (a === "fav") { if (st().fav[id]) delete st().fav[id]; else st().fav[id] = true; save(); x.classList.toggle("on"); x.textContent = st().fav[id] ? "★" : "☆"; } else if (a === "view") { openView(x.dataset.v); paint(); if (hooks.side) hooks.side(); } else if (a === "admin") adminDlg(); else if (a === "edit") editor(id);
  };
  b.addEventListener("change", e => { if (e.target.dataset.act === "round") { U().round.TBS = e.target.value; save(); paint(); if (hooks.side) hooks.side(); } }); wireLegacy();
}

/* ───────── 홈 ───────── */
function home(b) {
  const r = round(), h = T.homeStats(D.problems, D.attempts, r.id), last = D.problems.find(p => p.id === V().last), wr = D.problems.filter(p => { const s = T.problemStats(D.attempts, p.id); return s.n && s.lastScore < 100; }).sort((a, c) => T.problemStats(D.attempts, a.id).lastScore - T.problemStats(D.attempts, c.id).lastScore), next = last || D.problems.find(p => !T.problemStats(D.attempts, p.id).n) || D.problems[0], box = (l, v, s, w) => `<div class="sum-box"><span class="sub">${l}</span><b>${v}</b><span class="sub">${s || "&nbsp;"}</span>${w != null ? `<span class="track"><span class="fill" style="width:${w}%"></span></span>` : ""}</div>`;
  const rp = Math.round(h.round / h.total * 100);
  b.innerHTML = `${banner()}<div class="bar"><span class="sec">TCP 시뮬레이션(TBS)</span>${roundBar()}<span class="grow"></span>${D.role === "admin" ? `<button type="button" class="btn sm" data-act="admin">관리</button>` : ""}</div>
    <div class="sum-top">${box("전체 문제", h.total, `입력칸 ${D.problems.reduce((t, p) => t + (p.pub.nCells || 0), 0)}개`)}${box("풀이 완료", h.done, "한 번이라도 제출")}${box("미풀이", h.left)}${box("최초 정답률", pct(h.first), "처음 제출 평균 · 학습용")}${box("최근 정답률", pct(h.last), "마지막 제출 평균 · 학습용")}${box("평균 풀이 시간", mmss(h.avgMs), "문제당")}${box("회독 진행률 · " + esc(r.name), rp + "%", `${h.round} / ${h.total}문제`, rp)}</div>
    <div class="card tbs-go"><div><span class="sub">마지막 학습 위치</span><div><b>${last ? esc(last.id) : "아직 없음"}</b> ${last ? esc(last.pub.title) : ""}</div></div><span class="grow"></span><button type="button" class="btnp" data-act="${V().lastMode || "learn"}" data-id="${next.id}">${last ? "이어서 풀기" : "첫 문제 시작"}</button><button type="button" class="btn" ${wr.length ? `data-act="real" data-id="${wr[0].id}"` : `disabled title="틀린 문제가 없어요"`}>오답 다시 풀기${wr.length ? ` (${wr.length})` : ""}</button></div>
    <div class="scroll sum-table"><table class="tb"><thead><tr><th>단원</th><th class="r">문제</th><th class="r">풀이 완료</th><th class="r">이 회독</th><th class="r">최초</th><th class="r">최근</th><th class="r">평균 시간</th></tr></thead><tbody>${T.UNITS.map(([k, l]) => { const p = D.problems.filter(x => x.unit === k), s = T.homeStats(p, D.attempts, r.id); return `<tr><td><button type="button" class="lnk u qlink" data-act="view" data-v="${k}">${l}</button></td><td class="r">${s.total}</td><td class="r">${s.done}</td><td class="r">${s.round}</td><td class="r">${pct(s.first)}</td><td class="r">${pct(s.last)}</td><td class="r">${mmss(s.avgMs)}</td></tr>`; }).join("")}</tbody></table></div>${legacyBar()}`;
  wire(b);
}

/* ───────── 단원 목록 ───────── */
function rowHtml(p) {
  const s = T.problemStats(D.attempts, p.id), rid = round().id, now = (s.all || []).find(a => a.kind === "main" && a.round_id === rid), dr = D.drafts[p.id], ing = dr && dr.ans && Object.keys(dr.ans).length;
  return `<tr><td><button type="button" class="icon fav ${st().fav[p.id] ? "on" : ""}" data-act="fav" data-id="${p.id}" title="즐겨찾기">${st().fav[p.id] ? "★" : "☆"}</button></td><td><button type="button" class="lnk u qlink" data-act="${s.n ? "real" : "learn"}" data-id="${p.id}">${esc(p.id)}</button><div class="sub">${esc(p.pub.tbs)}</div></td><td class="wrap">${esc(p.pub.title)}${dr && dr.flag ? ` <span class="chip warn">⚑ 표시</span>` : ""}${ing ? ` <span class="chip gray">쓰던 답 있음</span>` : ""}<div class="sub">${esc((p.pub.tags || []).join(" · "))}</div></td><td class="r">${p.pub.exhibits.length}</td><td class="r">${p.pub.nCells}</td><td class="r">${now ? pct(now.score) : "–"}</td><td class="r">${pct(s.firstScore)}</td><td class="r">${pct(s.lastScore)}</td><td class="r">${mmss(s.avgMs)}</td>
    <td class="acts"><button type="button" class="btn sm" data-act="learn" data-id="${p.id}">개념학습</button><button type="button" class="btnp sm" data-act="real" data-id="${p.id}">실전</button><button type="button" class="btn sm" data-act="review" data-id="${p.id}" ${s.n ? "" : `disabled title="제출한 뒤에 볼 수 있어요"`}>복습</button>${s.n && p.hasGen !== false ? `<button type="button" class="btn sm" data-act="var" data-id="${p.id}" title="숫자를 바꾼 문제로 연습">변형</button>` : ""}</td></tr>`;
}
const listTable = l => `<div class="scroll sum-table tbs-list"><table class="tb"><thead><tr><th></th><th>번호</th><th>문제</th><th class="r">자료</th><th class="r">칸</th><th class="r">이 회독</th><th class="r">최초</th><th class="r">최근</th><th class="r">평균 시간</th><th></th></tr></thead><tbody>${l.map(rowHtml).join("")}</tbody></table></div>`;
function unit(b, u) { const l = D.problems.filter(p => p.unit === u); b.innerHTML = `${banner()}<div class="bar"><span class="sec">${esc((T.UNITS.find(x => x[0] === u) || [])[1] || u)} TBS</span><span class="sub">${l.length}문제</span>${roundBar()}</div>${listTable(l)}`; wire(b); }

/* ───────── 문제 열기 ───────── */
async function openProblem(id, mode, opt) {
  opt = opt || {}; const p = D.problems.find(x => x.id === id); if (!p) return; const r = round(true), all = D.attempts.filter(a => a.problem_id === id && a.kind !== "variant");
  const att = mode === "review" ? all.slice().sort((a, b) => new Date(b.created_at) - new Date(a.created_at))[0] : null; if (mode === "review" && !att) mode = "learn";
  if (opt.clear || opt.lock) { const d = D.drafts[id] || {}; WS.closeWs(); DB.saveDraft(id, Object.assign({}, d, { ans: opt.lock ? opt.lock.ans : {}, elapsed: 0 })); }
  Object.assign(V(), { last: id, lastMode: mode === "review" ? "real" : mode }); if (p.unit !== V().view && !["home", "wrong"].includes(V().view)) V().view = p.unit; save(); frame(true);
  const kind = all.some(a => a.kind === "main" && a.round_id === r.id) ? "retry" : "main";
  await WS.openWs($("tbsBody"), { p, mode, kind, round: r, attempt: att, lock: opt.lock, hooks: {
    exit: back, nav: d => { const l = D.problems, i = l.findIndex(x => x.id === id) + d; if (!l[i]) return toast(d > 0 ? "마지막 문제예요" : "첫 문제예요"); openProblem(l[i].id, mode === "review" ? "real" : mode); },
    done: () => { if (hooks.side) hooks.side(); }, again: (m, o) => openProblem(id, m, o), canVariant: () => true, variant: () => startVariant(id) } });
}
function back() { WS.closeWs(); if (hooks.reset) hooks.reset(); else paint(); }
async function startVariant(id) {
  const p = D.problems.find(x => x.id === id); let g; try { g = await DB.variantGen(id); } catch (e) { return toast("변형 문제 틀을 불러오지 못했어요: " + e.message); }
  if (!g) return toast("이 문제는 숫자를 바꾸면 요건이 달라질 수 있어 변형을 만들지 않았어요");
  const v = T.makeVariant(p.pub, g, p.study || {}, Date.now() % 2147483647); if (!v) return toast("알맞은 숫자를 찾지 못했어요 — 한 번 더 눌러 주세요");
  WS.closeWs(); frame(true); await WS.openWs($("tbsBody"), { p, variant: v, mode: "real", kind: "variant", round: round(true), hooks: { exit: back, nav: () => toast("변형 문제에서는 「목록」으로 나가서 다른 문제를 골라 주세요"), done: () => {}, again: (m, o) => openProblem(id, m, o), variant: () => startVariant(id) } });
}

/* ───────── 오답노트 ───────── */
let F = { unit: "", tag: "", err: "", round: "", score: "", only: "wrong" };
function wrong(b) {
  const tags = [...new Set(D.problems.flatMap(p => p.pub.tags || []))].sort(), sel = (k, l, o) => `<label class="fld">${l} <select class="inp sm" data-f="${k}"><option value="">전체</option>${o.map(([v, t]) => `<option value="${esc(v)}" ${F[k] === v ? "selected" : ""}>${esc(t)}</option>`).join("")}</select></label>`;
  const mine = p => D.attempts.filter(a => a.problem_id === p.id && a.kind !== "variant" && (!F.round || a.round_id === F.round)).sort((a, c) => new Date(a.created_at) - new Date(c.created_at));
  const l = D.problems.map(p => { const at = mine(p), last = at.filter(a => a.kind !== "retry").pop() || at[at.length - 1], errs = Object.values(Object.assign({}, ...at.map(a => (a.meta || {}).err || {}))); return { p, at, last, errs, bad: last ? Object.entries(last.result.cells || {}).filter(([, v]) => v === "bad" || v === "blank").map(([k]) => k) : [] }; }).filter(x => (!F.unit || x.p.unit === F.unit) && (!F.tag || (x.p.pub.tags || []).includes(F.tag)) && (!F.err || x.errs.includes(F.err)) && (F.only === "new" ? !x.last : F.only === "fav" ? st().fav[x.p.id] : F.only === "all" ? true : x.bad.length) && (!F.score || (x.last && (F.score === "50" ? x.last.score < 50 : F.score === "80" ? x.last.score >= 50 && x.last.score < 80 : x.last.score >= 80))));
  const cnt = T.ERR_TYPES.map(t => [t, D.attempts.reduce((n, a) => n + Object.values((a.meta || {}).err || {}).filter(x => x === t).length, 0)]).filter(x => x[1]);
  b.innerHTML = `${banner()}<div class="bar"><span class="sec">오답노트</span><span class="seg">${[["wrong", "틀린 문제"], ["new", "미풀이"], ["fav", "즐겨찾기"], ["all", "전체"]].map(([k, t]) => `<button type="button" data-only="${k}" class="${F.only === k ? "on" : ""}">${t}</button>`).join("")}</span></div>
    <div class="bar">${sel("unit", "단원", T.UNITS)}${sel("tag", "개념", tags.map(t => [t, t]))}${sel("err", "오답 유형", T.ERR_TYPES.map(t => [t, t]))}${sel("round", "회독", rounds().map(r => [r.id, r.name]))}${sel("score", "정답률", [["50", "50% 미만"], ["80", "50~80%"], ["100", "80% 이상"]])}</div>
    ${cnt.length ? `<div class="sub">표시한 오답 유형: ${cnt.map(([t, n]) => `${t} ${n}`).join(" · ")}</div>` : ""}
    ${l.length ? `<div class="scroll sum-table tbs-list"><table class="tb"><thead><tr><th>번호</th><th>문제</th><th>최근 제출</th><th class="r">정답률</th><th class="wrap">틀린 칸</th><th>오답 유형</th><th></th></tr></thead><tbody>${l.map(({ p, at, last, bad, errs }) => `<tr><td><button type="button" class="lnk u qlink" data-act="${last ? "review" : "learn"}" data-id="${p.id}">${esc(p.id)}</button></td><td class="wrap">${esc(p.pub.title)}</td><td>${last ? `${esc(last.round || "")} <span class="sub">${date(last.created_at)} · ${at.length}번 제출</span>` : `<span class="sub">안 풂</span>`}</td><td class="r">${last ? pct(last.score) : "–"}</td><td class="wrap">${bad.slice(0, 14).map(x => `<span class="chip err">${esc(WS.addrName(x))}</span>`).join(" ")}${bad.length > 14 ? ` 외 ${bad.length - 14}` : ""}</td><td class="wrap sub">${esc([...new Set(errs)].join(", ") || "–")}</td><td class="acts"><button type="button" class="btn sm" data-act="review" data-id="${p.id}" ${last ? "" : "disabled"}>복습</button><button type="button" class="btnp sm" data-act="real" data-id="${p.id}">다시 풀기</button></td></tr>`).join("")}</tbody></table></div>` : `<div class="empty card">이 조건에 맞는 문제가 없어요.</div>`}`;
  wire(b); b.querySelectorAll("[data-f]").forEach(s => s.onchange = () => { F[s.dataset.f] = s.value; paint(); }); b.querySelectorAll("[data-only]").forEach(x => x.addEventListener("click", () => { F.only = x.dataset.only; paint(); }));
}

/* ───────── 실전모의고사 ─────────
   진행 중 시험은 쓰던 답안 칸 "mock"에 한 벌로 저장(새로고침·다른 기기에서 이어 하기) · 끝나면 문제마다 한꺼번에 제출·채점 */
let M = null;
const PRESET = { units: [], how: "random", lets: [2, 3, 2], min: 120, name: "실제 TCP 시험의 TBS 구성" };
function mock(b) {
  const run = D.drafts.mock && D.drafts.mock.on ? D.drafts.mock : null, res = {}; D.attempts.filter(a => a.kind === "mock" && a.meta && a.meta.mock).forEach(a => { (res[a.meta.mock] = res[a.meta.mock] || []).push(a); });
  const past = Object.entries(res).sort((a, c) => new Date(c[1][0].created_at) - new Date(a[1][0].created_at));
  b.innerHTML = `${banner()}<div class="sec">실전모의고사</div>
    ${run ? `<div class="banner"><span><b>진행 중인 시험이 있어요.</b> Testlet ${run.t + 1}/${run.lets.length} · 남은 시간 ${left(run)}</span><span class="bar"><button type="button" class="btn sm" id="mDrop">그만두기</button><button type="button" class="btnp sm" id="mGo">이어서 하기</button></span></div>` : ""}
    <div class="card tbs-mock"><div class="bar"><button type="button" class="btn" id="mPre">${PRESET.name} 넣기</button><span class="sub">TBS 7문제 · Testlet 2+3+2</span></div>
      <div class="fmt">AICPA 안내 기준 현재 TCP 시험은 전체 4시간이고, 객관식 68문제(Testlet 1·2에 34문제씩)와 TBS 7문제(Testlet 3·4·5에 2·3·2문제)예요. 점수는 객관식 50%, TBS 50%로 반영돼요. 제한시간 120분은 공식 배정이 아니라 전체 시간의 절반을 잡은 연습용 값이에요. 문제는 2024년 교재 기준이라 지금 시험 세법과 다를 수 있어요.</div>
      <div class="bar"><label class="fld">출제 방식 <select class="inp" id="mHow"><option value="random">무작위</option><option value="wrong">오답 위주</option><option value="new">미풀이 위주</option></select></label><span class="fld">단원 ${T.UNITS.map(([k, l]) => `<label class="opt"><input type="checkbox" name="mU" value="${k}" checked> ${l}</label>`).join("")}</span></div>
      <div class="bar"><label class="fld">Testlet마다 문제 수 <input class="inp" id="mLets" value="2, 3, 2" style="width:120px" title="쉼표로 나눠 쓰면 Testlet이 나뉘어요 (예: 3, 3)"></label><label class="fld">제한시간(분) <input class="inp" id="mMin" type="number" min="1" max="600" value="120" style="width:90px"></label><button type="button" class="btnp" id="mStart">시험 시작</button></div>
      <div class="sub">시험 중에는 정답·해설·해석이 보이지 않아요. Testlet을 제출하면 그 문제로 돌아갈 수 없어요.</div></div>
    ${past.length ? `<div class="sec">지난 시험</div>${past.map(([id, l]) => mockRes(id, l)).join("")}` : ""}`;
  wire(b); $("mPre").onclick = () => { $("mLets").value = PRESET.lets.join(", "); $("mMin").value = PRESET.min; $("mHow").value = "random"; b.querySelectorAll('[name="mU"]').forEach(x => { x.checked = true; }); };
  $("mStart").onclick = async () => {
    const lets = $("mLets").value.split(/[,+\s]+/).map(Number).filter(n => n > 0 && Number.isInteger(n)), units = [...b.querySelectorAll('[name="mU"]:checked')].map(x => x.value), min = Number($("mMin").value), cnt = lets.reduce((a, c) => a + c, 0), pool = D.problems.filter(p => units.includes(p.unit)).length;
    if (!lets.length || !(min > 0) || !units.length) return toast("단원·문제 수·시간을 확인해 주세요"); if (cnt > pool) return toast(`고른 단원에는 문제가 ${pool}개뿐이에요`); if (run && !(await askConfirm("진행 중인 시험을 버리고 새로 시작할까요?", "새로 시작"))) return;
    const ids = T.pickMock(D.problems, D.attempts, { how: $("mHow").value, units, count: cnt }); let k = 0; round(true);
    DB.saveDraft("mock", { on: true, id: newId("m"), lets: lets.map(n => ids.slice(k, (k += n))), t: 0, i: 0, limit: min * 60, used: 0, d: {}, time: {} }); runMock();
  };
  if (run) { $("mGo").onclick = runMock; $("mDrop").onclick = async () => { if (await askConfirm("이 시험을 그만둘까요? 쓰던 답은 채점하지 않고 버려요.", "그만두기")) { DB.saveDraft("mock", { on: false }); paint(); } }; }
}
const left = m => { const s = Math.max(0, m.limit - m.used); return `${Math.floor(s / 3600) ? Math.floor(s / 3600) + ":" : ""}${String(Math.floor(s % 3600 / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`; };
function mockRes(id, l) { const ok = l.reduce((t, a) => t + a.result.ok, 0), tot = l.reduce((t, a) => t + a.result.total, 0); l.sort((a, b) => (a.meta.ord || 0) - (b.meta.ord || 0)); return `<div class="scroll sum-table"><table class="tb"><thead><tr><th>${new Date(l[0].created_at).toLocaleString("ko-KR", { dateStyle: "medium", timeStyle: "short" })}</th><th>문제</th><th class="r">정답/채점 칸</th><th class="r">학습용 정답률</th><th class="r">걸린 시간</th><th></th></tr></thead><tbody>${l.map(a => `<tr><td>Testlet ${(a.meta.let || 0) + 1}</td><td>${esc(a.problem_id)}</td><td class="r">${a.result.ok}/${a.result.total}</td><td class="r">${pct(a.score)}</td><td class="r">${mmss(a.time_ms)}</td><td class="acts"><button type="button" class="btn sm" data-act="review" data-id="${esc(a.problem_id)}">해설 보기</button></td></tr>`).join("")}<tr class="cur"><td><b>합계</b></td><td>${l.length}문제</td><td class="r"><b>${ok}/${tot}</b></td><td class="r"><b>${tot ? Math.round(ok / tot * 100) : 0}%</b></td><td class="r">${mmss(l.reduce((t, a) => t + Number(a.time_ms), 0))}</td><td></td></tr></tbody></table></div>`; }
async function runMock() {
  M = JSON.parse(JSON.stringify(D.drafts.mock)); const ids = M.lets[M.t], id = ids[M.i], p = D.problems.find(x => x.id === id); if (!p) { toast("시험에 있던 문제가 없어졌어요"); DB.saveDraft("mock", { on: false }); return paint(); }
  const put = () => DB.saveDraft("mock", M); let ending = false;
  WS.closeWs(); frame(true); const go = d => { const n = M.i + d; if (n < 0 || n >= ids.length) return toast(d > 0 ? "이 Testlet의 마지막 문제예요 — 다 풀었으면 「Testlet 제출」" : "이 Testlet의 첫 문제예요"); M.i = n; put(); runMock(); };
  const end = async () => { const lastT = M.t === M.lets.length - 1, bl = ids.reduce((t, q) => t + T.inputCells(D.problems.find(x => x.id === q).pub).filter(c => T.isBlank(((M.d[q] || {}).ans || {})[c.id])).length, 0); if (!(await askConfirm(`${lastT ? "시험을 끝내고 채점할까요?" : `Testlet ${M.t + 1}을 제출할까요? 다시 돌아올 수 없어요.`}${bl ? `\n비어 있는 칸이 ${bl}개 있어요.` : ""}`, lastT ? "끝내기" : "제출", false))) return; if (lastT) finish(); else { M.t++; M.i = 0; put(); runMock(); } };
  const finish = async () => {
    if (ending) return; ending = true; const my = M; WS.closeWs(); if ($("tbsBody")) $("tbsBody").innerHTML = `<div class="empty card">채점하는 중…</div>`; const r = round(true); let ord = 0, q = 0, fail = 0;
    for (let t = 0; t < my.lets.length; t++) for (const pid of my.lets[t]) { if ((my.sent || []).includes(pid)) { ord++; continue; } const d = my.d[pid] || {}; try { const x = await DB.submit({ problem_id: pid, kind: "mock", round_id: r.id, round: r.name, answers: d.ans || {}, time_ms: (my.time[pid] || 0) * 1000, meta: { mock: my.id, let: t, ord: ord++, memo: d.memo || "", sheet: d.sheet || null, calc: d.calc || [] } }); if (x.queued) q++; my.sent = [...(my.sent || []), pid]; } catch (e) { fail++; } }
    DB.saveDraft("mock", fail ? my : { on: false }); M = null; if (fail) toast(`${fail}문제를 채점하지 못했어요 — 「이어서 하기」로 다시 끝내면 나머지만 보내요`); else if (q) toast("연결되면 자동으로 채점해요"); V().view = "mock"; back();
  };
  if (M.used >= M.limit) return finish();
  await WS.openWs($("tbsBody"), { p, mode: "real", kind: "mock", round: round(true), hooks: { exit: () => { put(); back(); }, nav: go }, mock: {
    draft: q => M.d[q] || {}, save: (q, v) => { if (!M) return; M.d[q] = v; put(); }, label: () => `Testlet ${M.t + 1}/${M.lets.length} · ${M.i + 1}/${ids.length}`, left: () => left(M || { limit: 0, used: 0 }), endLabel: () => M.t === M.lets.length - 1 ? "시험 끝내기" : "Testlet 제출", end,
    tick: () => { if (!M || ending) return; M.used++; M.time[id] = (M.time[id] || 0) + 1; if (M.used % 10 === 0) put(); if (M.used >= M.limit) { toast("시간이 끝났어요 — 채점해요"); finish(); } } } });
}

/* ───────── 관리 ───────── */
function importDlg() {
  const m = openModal("TBS 파일 가져오기", `<div class="fmt">「StudyLab_TBS_문제.json」을 먼저, 「StudyLab_TBS_원본쪽.json」을 나중에 넣으세요.\n같은 번호는 내용이 바뀐 것만 새 버전으로 저장하고, 고치기 전 내용은 이력에 남아요. 풀이 기록은 건드리지 않아요.</div><input type="file" id="tiF" accept="application/json,.json"><div class="sub" id="tiS"></div><div class="bar"><button type="button" class="btnp" id="tiG" disabled>가져오기</button></div>`, { width: 560 }); let j = null;
  $("tiF").onchange = async e => { const f = e.target.files[0]; j = null; $("tiG").disabled = true; if (!f) return; $("tiS").textContent = "읽는 중…"; try { j = JSON.parse(await f.text()); const c = DB.checkFile(j); $("tiS").textContent = c.kind === "pages" ? `교재 원본 ${c.n}쪽` : `문제 ${c.n}개 — 새로 ${c.fresh}개 · 이미 있는 번호 ${c.n - c.fresh}개`; $("tiG").disabled = false; } catch (x) { $("tiS").textContent = "읽지 못했어요: " + x.message; } };
  $("tiG").onclick = async () => { $("tiG").disabled = true; try { const c = await DB.importFile(j, (i, n) => { $("tiS").textContent = `넣는 중 ${i}/${n}`; }); m.close(); toast(c.kind === "pages" ? `원본 ${c.n}쪽을 넣었어요` : `${c.n}개 중 ${c.changed}개를 저장했어요`); paint(); if (hooks.side) hooks.side(); } catch (x) { $("tiS").textContent = "넣지 못했어요: " + x.message; $("tiG").disabled = false; } };
}
function adminDlg() {
  const m = openModal("TBS 관리", `<div class="bar"><button type="button" class="btnp" id="aImp">파일 가져오기</button><button type="button" class="btn" id="aExp">문제 내보내기(JSON)</button><button type="button" class="btn" id="aRec">풀이 기록 내보내기(JSON)</button></div><div class="scroll" style="max-height:56vh"><table class="tb"><thead><tr><th>번호</th><th>문제</th><th class="r">버전</th><th></th></tr></thead><tbody>${D.problems.map(p => `<tr><td>${esc(p.id)}</td><td>${esc(p.pub.title)}</td><td class="r">${p.version || 1}</td><td class="r"><button type="button" class="btn sm" data-e="${p.id}">고치기</button></td></tr>`).join("")}</tbody></table></div>`, { width: 720 });
  $("aImp").onclick = () => { m.close(); importDlg(); }; $("aExp").onclick = async () => { try { download(`StudyLab_TBS_문제_${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(await DB.exportAll())); toast("내보냈어요 — 교재 내용이 들어 있으니 공개된 곳에 올리지 마세요"); } catch (e) { toast("내보내지 못했어요: " + e.message); } };
  $("aRec").onclick = () => download(`StudyLab_TBS_기록_${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify({ app: "studylab-tbs-records", attempts: D.attempts, drafts: D.drafts }, null, 1)); m.body.querySelectorAll("[data-e]").forEach(b => b.onclick = () => { m.close(); editor(b.dataset.e); });
}
async function editor(id) {
  let p; try { p = await DB.adminGet(id); } catch (e) { return toast("불러오지 못했어요: " + e.message); } if (!p) return; p = JSON.parse(JSON.stringify(p)); const orig = JSON.stringify([p.pub, Object.fromEntries(Object.entries(p.key.cells).map(([k, v]) => [k, v.a]))]);
  const TB = [["q", "지문·표"], ["ex", "첨부자료"], ["ko", "해석·직독직해"], ["wc", "단어·개념·출제의도"], ["key", "정답·해설·채점"], ["rev", "이력"]]; let tab = "q", cell = null;
  const m = openModal(`${id} 고치기`, `<div class="tabs tw-tabs" id="eT">${TB.map(([k, l]) => `<button type="button" data-k="${k}">${l}</button>`).join("")}</div><div id="eB" class="col-gap"></div><div class="bar"><input class="inp" id="eN" placeholder="무엇을 고쳤는지 (선택)" style="flex:1"><button type="button" class="btnp" id="eS">저장</button></div><div class="sub" id="eM"></div>`, { width: 1000 });
  const ta = (l, v, rows, f) => { const d = document.createElement("div"); d.innerHTML = `<div class="elab">${l}</div><textarea class="edit" rows="${rows}"></textarea>`; const t = d.lastChild; t.value = v || ""; t.oninput = () => f(t.value, t); return d; }, box = () => $("eB");
  const js = (t, fn) => { try { fn(JSON.parse(t.value)); t.classList.remove("bad"); $("eM").textContent = ""; } catch (e) { t.classList.add("bad"); $("eM").textContent = "형식 확인: " + e.message; } };
  const grid = (tb, i) => { const d = document.createElement("div"); d.className = "col-gap"; const str = c => typeof c === "string" ? c : JSON.stringify(c), par = s => { if (/^\{.*\}$/.test(s.trim())) { try { return JSON.parse(s); } catch (e) { return s; } } return s; };
    d.innerHTML = `<div class="elab">답안 표 ${i + 1} <span class="sub"># 금액 입력 · #n 숫자 · #% 백분율 · #t 글 · #d 날짜 · #c 체크 · #?목록이름 드롭다운 · =식 자동계산 · ~ 회색 · *굵게</span></div>${tb.instr != null ? `<input class="inp" data-instr value="${esc(tb.instr)}">` : ""}<div class="scroll" style="max-height:46vh"><table class="tb egrid"><tbody>${tb.rows.map((r, ri) => `<tr><th>${ri + 1}</th>${r.map((c, ci) => `<td><textarea rows="${String(str(c)).length > 60 ? 4 : 1}" data-p="${ri},${ci}">${esc(str(c))}</textarea></td>`).join("")}<td><button type="button" class="icon" data-dr="${ri}" title="이 행 지우기">✕</button></td></tr>`).join("")}</tbody></table></div><div class="bar"><button type="button" class="btn sm" data-ar>＋ 행</button><button type="button" class="btn sm" data-ac>＋ 열</button><button type="button" class="btn sm" data-dc>마지막 열 지우기</button></div>`;
    d.oninput = e => { const x = e.target; if (x.dataset.p) { const [r, c] = x.dataset.p.split(","); tb.rows[r][c] = par(x.value); } else if ("instr" in x.dataset) tb.instr = x.value; };
    d.onclick = async e => { const b = e.target.closest("button"); if (!b) return; if (b.dataset.dr) { if (!(await askConfirm(`${Number(b.dataset.dr) + 1}행을 지울까요? 아래 행의 칸 번호가 하나씩 당겨져요.`, "지우기"))) return; tb.rows.splice(b.dataset.dr, 1); } else if ("ar" in b.dataset) tb.rows.push(tb.rows[tb.rows.length - 1].map(() => "")); else if ("ac" in b.dataset) { tb.rows.forEach(r => r.push("")); (tb.w = tb.w || []).push(120); } else if (tb.rows[0].length > 1) { tb.rows.forEach(r => r.pop()); if (tb.w) tb.w.pop(); } draw(); }; return d; };
  function draw() {
    $("eT").querySelectorAll("[data-k]").forEach(b => { b.classList.toggle("on", b.dataset.k === tab); b.onclick = () => { tab = b.dataset.k; draw(); }; }); const B = box(); B.innerHTML = "";
    if (tab === "q") { B.append(ta("영문 지문·지시사항 (문단 사이는 빈 줄)", p.pub.stem.join("\n\n"), 9, v => { p.pub.stem = v.split(/\n{2,}/).map(x => x.trim()).filter(Boolean); }), ...p.pub.tables.map(grid), ta("드롭다운 목록 (JSON)", JSON.stringify(p.pub.lists || {}, null, 1), 4, (v, t) => js(t, x => { p.pub.lists = x; }))); }
    if (tab === "ex") { p.pub.exhibits.forEach((x, i) => { const d = document.createElement("div"); d.className = "col-gap"; d.innerHTML = `<div class="bar"><b>${esc(x.id)}</b><input class="inp" value="${esc(x.title)}" style="flex:1"><button type="button" class="btn sm danger">자료 지우기</button></div>`; d.querySelector("input").oninput = e => { x.title = e.target.value; }; d.querySelector("button").onclick = async () => { if (await askConfirm(`「${x.title}」을 지울까요?`, "지우기")) { p.pub.exhibits.splice(i, 1); draw(); } }; d.append(ta(`내용 (JSON: {"h":"제목"} · {"p":"문단"} · {"table":{"rows":[[…]]}})`, JSON.stringify(x.blocks, null, 1), 12, (v, t) => js(t, y => { x.blocks = y; }))); B.append(d); }); const b = document.createElement("button"); b.className = "btn"; b.type = "button"; b.textContent = "＋ 자료 추가"; b.onclick = () => { let n = 1; while (p.pub.exhibits.some(x => x.id === "E" + n)) n++; p.pub.exhibits.push({ id: "E" + n, title: "New Exhibit", pages: [], blocks: [{ p: "" }] }); draw(); }; B.append(b); }
    if (tab === "ko") B.append(ta("전체해석 (첫 줄이 [제목]이면 소제목)", p.study.full, 14, v => { p.study.full = v; }), ta("직독직해 (한 줄에 「영어 | 한국어」, 문장 사이는 빈 줄)", p.study.lit, 14, v => { p.study.lit = v; }));
    if (tab === "wc") B.append(ta("단어 (한 줄에 「영어 | 뜻」)", p.study.words, 9, v => { p.study.words = v; }), ta("개념 (소제목은 ■)", p.study.concept, 14, v => { p.study.concept = v; }), ta("출제의도", p.study.intent, 3, v => { p.study.intent = v; }));
    if (tab === "key") {
      const ins = T.inputCells(p.pub), ids = ins.map(c => c.id); ins.forEach(c => { if (!p.key.cells[c.id]) p.key.cells[c.id] = { a: "", s: "pending", c: "", x: [], fm: "", calc: "", why: "", err: "" }; p.key.cells[c.id].k = c.kind; }); if (!ids.includes(cell)) cell = ids[0]; const k = p.key.cells[cell], d = document.createElement("div"); d.className = "col-gap";
      d.innerHTML = `<div class="bar"><label class="fld">칸 <select class="inp" id="kC">${ids.map(i => `<option ${i === cell ? "selected" : ""}>${i}</option>`).join("")}</select></label><label class="fld">정답 <input class="inp" id="kA" value="${esc(k.a)}"></label><label class="fld">다른 정답(;로 구분) <input class="inp" id="kL" value="${esc((k.alt || []).join("; "))}"></label><label class="fld">허용 오차 <input class="inp" id="kT" value="${esc(k.tol || 0)}" style="width:70px"></label><label class="fld">출처 <select class="inp" id="kS"><option value="self">자체 산출</option><option value="official">교재 공식 정답</option><option value="pending">검증대기(채점 제외)</option></select></label></div>`;
      d.querySelector("#kS").value = k.s || "self"; B.append(d); $("kC").onchange = e => { cell = e.target.value; draw(); }; $("kA").oninput = e => { const v = e.target.value.trim(), n = T.normNum(v); k.a = ["money", "num", "pct"].includes(k.k) && n != null && !Number.isNaN(n) ? n : v; delete k.f; }; $("kL").oninput = e => { const l = e.target.value.split(";").map(x => x.trim()).filter(Boolean); if (l.length) k.alt = l; else delete k.alt; }; $("kT").oninput = e => { k.tol = Number(e.target.value) || 0; }; $("kS").onchange = e => { k.s = e.target.value; };
      for (const [f, l, r] of [["c", "적용 개념", 1], ["fm", "계산 공식", 2], ["calc", "계산 과정", 4], ["why", "이유", 3], ["err", "오답 원인", 3]]) B.append(ta(l, k[f], r, v => { k[f] = v; })); B.append(ta('사용한 자료 (JSON: [["E1","찾을 글자"]] · Q=지문 · T=답안 표)', JSON.stringify(k.x || []), 2, (v, t) => js(t, x => { k.x = x; })));
    }
    if (tab === "rev") { B.innerHTML = `<div class="sub">불러오는 중…</div>`; DB.revisions(id).then(l => { if (tab !== "rev") return; B.innerHTML = `<div class="sub">지금 버전 ${p.version || 1}</div>` + (l.length ? `<table class="tb"><tbody>${l.map(r => `<tr><td>버전 ${r.version}</td><td>${new Date(r.saved_at).toLocaleString("ko-KR")}</td><td>${esc(r.note || "")}</td><td class="r"><button type="button" class="btn sm" data-r="${r.rid}">이 버전으로 되돌리기</button></td></tr>`).join("")}</tbody></table>` : `<div class="empty">고친 이력이 없어요.</div>`); B.querySelectorAll("[data-r]").forEach(b => b.onclick = async () => { if (!(await askConfirm("이 버전으로 되돌릴까요? 지금 내용도 이력에 남아요.", "되돌리기", false))) return; try { await DB.restore(Number(b.dataset.r), id); m.close(); toast("되돌렸어요"); paint(); } catch (e) { toast("되돌리지 못했어요: " + e.message); } }); }).catch(e => { B.innerHTML = `<div class="notice">이력을 불러오지 못했어요: ${esc(e.message)}</div>`; }); }
  }
  draw();
  $("eS").onclick = async () => {
    if (box().querySelector("textarea.bad")) return toast("형식이 틀린 칸을 먼저 고쳐 주세요"); const ids = T.inputCells(p.pub).map(c => c.id), extra = Object.keys(p.key.cells).filter(k => !ids.includes(k)), miss = ids.filter(i => !p.key.cells[i]); if (extra.length && !(await askConfirm(`표에서 없어진 칸의 정답·해설도 함께 지워요: ${extra.join(", ")}`, "계속"))) return; extra.forEach(k => delete p.key.cells[k]); miss.forEach(i => { p.key.cells[i] = { a: "", s: "pending", c: "", x: [], fm: "", calc: "", why: "", err: "", k: T.inputCells(p.pub).find(c => c.id === i).kind }; });
    p.pub.nCells = ids.length; const now = JSON.stringify([p.pub, Object.fromEntries(Object.entries(p.key.cells).map(([k, v]) => [k, v.a]))]); let g = ""; if (p.gen && now !== orig) { p.gen = null; g = " · 문제나 정답이 바뀌어 변형 문제는 껐어요"; }
    $("eS").disabled = true; try { const v = await DB.adminSave(p, $("eN").value); m.close(); toast(`저장했어요 (버전 ${v})${miss.length ? ` · 정답 없는 칸 ${miss.length}개는 검증대기` : ""}${g}`); paint(); } catch (e) { $("eM").textContent = "저장하지 못했어요: " + e.message; $("eS").disabled = false; }
  };
}
