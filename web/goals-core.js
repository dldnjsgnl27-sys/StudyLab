// StudyLab — 목표관리 규칙 (화면 없음 · node 시험: node --test tests/*.test.mjs)
//   화면은 goals-page.js — 맨 위 「StudyLab」 로고를 누르면 나옴 (ui.top = "home")
//   저장값 goals = { day: { "YYYY-MM-DD": [항목] }, week: { "그 주 월요일 YYYY-MM-DD": [항목] }, month: { "YYYY-MM": [항목] }, year: { "YYYY": [항목] } }
//   항목 = { id, t(글), st(시작 전|진행 중|완료), upd(마지막으로 바꾼 때 ms), del?(지움 표시), moved?(「오늘로」 옮긴 날), quota?{ subj(TCP…|all), n } }
//     · del: 지워도 표시만 남김 — PC·휴대폰 기록을 합칠 때 지운 것이 되살아나지 않게 (같은 id는 upd가 늦은 쪽)
//     · quota = 문제 할당량: 그 기간에 그 과목에서 푼 문제 수를 회독 기록(attempts의 at)으로 자동으로 셈 → n 이상이면 완료
//       (「오답만」 다시 푼 것(retry)은 안 셈 — 성적표와 같은 기준)

export const KINDS = ["day", "week", "month", "year"];
export const ST = ["시작 전", "진행 중", "완료"];
export const CARRY_DAYS = 14;                       // 「못 끝낸 일」은 최근 2주만
const WDN = "일월화수목금토";
const pad = n => String(n).padStart(2, "0");
const isObj = v => !!v && typeof v === "object" && !Array.isArray(v);

/* ───────── 날짜 · 기간 (이 기기 시간 기준) ───────── */
export const dayKey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export function parseDay(k) { const m = String(k).match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date(NaN); }
export function weekKey(d) { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - (x.getDay() + 6) % 7); return dayKey(x); }   // 월요일 시작
export const monthKey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
export const yearKey = d => String(d.getFullYear());
export function periodKey(kind, d) { return kind === "day" ? dayKey(d) : kind === "week" ? weekKey(d) : kind === "month" ? monthKey(d) : yearKey(d); }
function startOf(kind, key) {
  if (kind === "day" || kind === "week") return parseDay(key);
  if (kind === "month") { const [y, m] = key.split("-").map(Number); return new Date(y, m - 1, 1); }
  return new Date(Number(key), 0, 1);
}
// 기간 [시작, 끝) — ms
export function periodRange(kind, key) {
  const s = startOf(kind, key), e = new Date(s);
  if (kind === "day") e.setDate(e.getDate() + 1);
  else if (kind === "week") e.setDate(e.getDate() + 7);
  else if (kind === "month") e.setMonth(e.getMonth() + 1);
  else e.setFullYear(e.getFullYear() + 1);
  return [s.getTime(), e.getTime()];
}
export function shiftKey(kind, key, n) {
  const d = startOf(kind, key);
  if (kind === "day") d.setDate(d.getDate() + n);
  else if (kind === "week") d.setDate(d.getDate() + 7 * n);
  else if (kind === "month") d.setMonth(d.getMonth() + n);
  else d.setFullYear(d.getFullYear() + n);
  return periodKey(kind, d);
}
export const dayLabel = key => { const d = parseDay(key); return `${d.getMonth() + 1}월 ${d.getDate()}일 (${WDN[d.getDay()]})`; };
export function periodLabel(kind, key) {
  if (kind === "day") return dayLabel(key);
  if (kind === "week") { const s = parseDay(key), e = new Date(s); e.setDate(e.getDate() + 6); return `${s.getMonth() + 1}.${s.getDate()} ~ ${e.getMonth() + 1}.${e.getDate()}`; }
  if (kind === "month") { const [y, m] = key.split("-"); return `${y}년 ${Number(m)}월`; }
  return key + "년";
}
// 이번 기간에서 몇 칸 떨어졌는지 → 「이번 주」 「지난 주」 「다음 달」 같은 말
export function relLabel(kind, key, now) {
  const cur = periodKey(kind, now || new Date());
  const W = { day: ["오늘", "어제", "내일"], week: ["이번 주", "지난 주", "다음 주"], month: ["이번 달", "지난 달", "다음 달"], year: ["올해", "작년", "내년"] }[kind];
  if (key === cur) return W[0];
  if (key === shiftKey(kind, cur, -1)) return W[1];
  if (key === shiftKey(kind, cur, 1)) return W[2];
  return "";
}
// 이번 주에 남은 날 (오늘 포함, 일요일까지)
export function daysLeftInWeek(now) { const d = now || new Date(); return 7 - (d.getDay() + 6) % 7; }

/* ───────── 저장값 ───────── */
export const freshGoals = () => ({ day: {}, week: {}, month: {}, year: {} });
function normItem(x) {
  if (!isObj(x) || !x.id) return null;
  const o = Object.assign({}, x, { id: String(x.id), t: String(x.t || ""), st: ST.includes(x.st) ? x.st : ST[0], upd: Number(x.upd) || 0 });
  if (o.quota) {
    const n = Math.round(Number(o.quota.n));
    o.quota = isObj(o.quota) && n > 0 ? { subj: String(o.quota.subj || "all"), n } : undefined;
    if (!o.quota) delete o.quota;
  }
  return o;
}
export function normGoals(g) {
  const out = freshGoals(), src = isObj(g) ? g : {};
  for (const k of KINDS) {
    const m = isObj(src[k]) ? src[k] : {};
    for (const key in m) { const arr = (Array.isArray(m[key]) ? m[key] : []).map(normItem).filter(Boolean); if (arr.length) out[k][key] = arr; }
  }
  return out;
}
// 합치기 — 같은 id는 upd가 늦은 쪽 (지운 표시 포함) · 한쪽에만 있으면 더함 · 순서는 a 먼저
export function mergeGoals(a, b) {
  const A = normGoals(a), B = normGoals(b), out = freshGoals();
  for (const k of KINDS) {
    for (const key of new Set([...Object.keys(A[k]), ...Object.keys(B[k])])) {
      const list = (A[k][key] || []).map(x => Object.assign({}, x));
      for (const y of B[k][key] || []) {
        const i = list.findIndex(x => x.id === y.id);
        if (i < 0) list.push(Object.assign({}, y));
        else if ((y.upd || 0) > (list[i].upd || 0)) list[i] = Object.assign({}, y);
      }
      out[k][key] = list;
    }
  }
  return out;
}
export const countGoals = g => KINDS.reduce((t, k) => t + Object.values((g || {})[k] || {}).reduce((s, a) => s + a.filter(x => !x.del).length, 0), 0);
export const listOf = (goals, kind, key) => (((goals || {})[kind] || {})[key] || []).filter(x => !x.del);

/* ───────── 문제 할당량 · 진행도 ───────── */
// 회독 기록 → 과목 (회독의 섹션, 없으면 문제번호 앞부분)
function subjOfAttempt(store, key, roundSec) {
  const i = key.indexOf("::"), rid = key.slice(0, i), qid = key.slice(i + 2);
  const sec = roundSec[rid] || "";
  const m = (sec || qid).toUpperCase().match(/^(TCP|REG|AUD|FAR)/);
  if (m) return m[1];
  const p = qid.toUpperCase().match(/^([TRAF])\d/); return p ? { T: "TCP", R: "REG", A: "AUD", F: "FAR" }[p[1]] : "";
}
// [start, end) 사이에 푼 문제 수 — subj: TCP…, all(전체)
export function solvedIn(store, subj, start, end) {
  const roundSec = {}; for (const r of (store && store.rounds) || []) roundSec[r.id] = r.section;
  let n = 0;
  for (const key in (store && store.attempts) || {}) {
    const a = store.attempts[key], at = a && Number(a.at);
    if (!at || at < start || at >= end) continue;
    if (subj !== "all" && subjOfAttempt(store, key, roundSec) !== subj) continue;
    n++;
  }
  return n;
}
export function quotaCount(store, kind, key, it) { const [s, e] = periodRange(kind, key); return solvedIn(store, it.quota.subj, s, e); }
export function isDone(store, kind, key, it) { return it.quota ? quotaCount(store, kind, key, it) >= it.quota.n : it.st === "완료"; }
export const quotaText = q => `${q.subj === "all" ? "전체" : q.subj} ${q.n}문제`;
export function progress(store, kind, key) {
  const items = listOf(store.goals, kind, key).filter(x => !x.moved);
  const done = items.filter(x => isDone(store, kind, key, x)).length;
  return { done, total: items.length, pct: items.length ? Math.round(done / items.length * 100) : 0 };
}
// 지난 날(최근 2주) 못 끝낸 일 — 「오늘로」 옮기지 않은 것만, 날짜 늦은 것부터
export function carryover(store, today) {
  const out = [], min = shiftKey("day", today, -CARRY_DAYS);
  for (const key of Object.keys((store.goals || {}).day || {}).sort().reverse()) {
    if (key >= today || key < min) continue;
    for (const it of listOf(store.goals, "day", key)) if (!it.moved && !isDone(store, "day", key, it)) out.push({ key, it });
  }
  return out;
}
// 이번 주 남은 할 일 — 할당량은 남은 문제 수 · 하루 몇 문제, 나머지는 완료 안 된 목표
export function weekLeft(store, now) {
  const d = now || new Date(), key = weekKey(d), days = daysLeftInWeek(d), rows = [];
  for (const it of listOf(store.goals, "week", key)) {
    if (it.quota) {
      const cnt = quotaCount(store, "week", key, it), left = Math.max(0, it.quota.n - cnt);
      rows.push({ it, quota: true, cnt, n: it.quota.n, left, perDay: left ? Math.ceil(left / days) : 0, done: left === 0 });
    } else rows.push({ it, quota: false, done: it.st === "완료" });
  }
  return { key, days, rows, left: rows.filter(r => !r.done) };
}
