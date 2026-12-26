// StudyLab — TBS 규칙 (화면 없음)
//   숫자 읽기(normNum) · 채점(gradeCells) · 수식 계산(evalF — 답안 표 자동 합계 / 연습용 스프레드시트 / 변형 문제) · 최초·연쇄 오류 진단(diagnose)
//   글 속 {{이름}} 채우기(fill) · 변형 문제 만들기(makeVariant) · 통계(problemStats)
//   서버 채점(supabase/003_tbs.sql 의 tbs_grade_cells)과 결과가 같아야 함 — 고치면 둘 다 + 시험 tests/tbs-test.html
//   ※ 교재 지문·정답은 이 파일에 넣지 않음 (자료는 Supabase 비공개 표)

/* ───────── 숫자 읽기 ───────── */
// "10000" "10,000" "$10,000" → 10000 · "-10000" "(10,000)" "($10,000)" → -10000 · 빈칸 → null · 숫자가 아니면 NaN
export function normNum(v) {
  if (v == null) return null;
  if (typeof v === "number") return v;
  let s = String(v).replace(/[\s\u00a0]/g, "").replace(/[−–—]/g, "-");
  if (s === "") return null;
  let neg = false, m = s.match(/^(-?)\$?\((.*)\)$/);
  if (m) { neg = m[1] !== "-"; s = m[2]; }
  s = s.replace(/\$/g, "").replace(/,/g, "").replace(/%$/, "");
  if (/^-/.test(s)) { neg = !neg; s = s.slice(1); }
  if (!/^(\d+\.?\d*|\.\d+)$/.test(s)) return NaN;
  const n = Number(s);
  return n === 0 ? 0 : neg ? -n : n;
}
export const isBlank = v => v == null || String(v).trim() === "";
export const normText = v => String(v == null ? "" : v).trim().replace(/\s+/g, " ").toLowerCase();
export function normDate(v) {
  const s = String(v || "").trim(); let m;
  if ((m = s.match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})$/))) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  if ((m = s.match(/^(\d{1,2})[-./](\d{1,2})[-./](\d{4})$/))) return `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`;
  return s.toLowerCase();
}
// 화면 표시: 천 단위 쉼표 · 음수는 괄호
export function fmtNum(n, cur) {
  if (n == null || n === "" || Number.isNaN(n)) return "";
  const a = Math.abs(n), s = (cur || "") + a.toLocaleString("en-US", { maximumFractionDigits: 6 });
  return n < 0 ? `(${s})` : s;
}
export function fmtInput(v, kind) {
  if (isBlank(v) || (kind && !["money", "num", "pct"].includes(kind))) return v == null ? "" : String(v);
  const n = normNum(v); if (n == null || Number.isNaN(n)) return String(v);
  return fmtNum(n) + (kind === "pct" ? "%" : "");
}

/* ───────── 표 읽기 ─────────
   표 칸 표기: "#" 금액 입력 · "#n" 숫자 · "#%" 백분율 · "#t" 글 · "#d" 날짜 · "#c" 체크 · "#?목록" 드롭다운
              "=식" 자동 계산 · "~" 회색(해당 없음) · "*글" 굵게 · 그 밖은 주어진 값(수정 불가) · {t, span} 칸 합치기 */
export const colName = i => { let s = ""; i++; while (i > 0) { const r = (i - 1) % 26; s = String.fromCharCode(65 + r) + s; i = (i - 1 - r) / 26; } return s; };
const KIND = { "#": "money", "#n": "num", "#%": "pct", "#t": "text", "#d": "date", "#c": "check" };
export function parseCell(raw) {
  const o = raw && typeof raw === "object" ? raw : { t: raw == null ? "" : String(raw) };
  const t = String(o.t == null ? "" : o.t), base = { span: o.span || 1, al: o.al || "" };
  if (t === "~") return Object.assign(base, { type: "gray" });
  if (KIND[t]) return Object.assign(base, { type: "in", kind: KIND[t] });
  if (t.startsWith("#?")) return Object.assign(base, { type: "in", kind: "select", list: t.slice(2) });
  if (t.startsWith("=")) return Object.assign(base, { type: "calc", f: t.slice(1) });
  if (t.startsWith("*")) return Object.assign(base, { type: "text", bold: true, text: t.slice(1) });
  return Object.assign(base, { type: "text", text: t });
}
// 표 하나 → 칸 목록 [{ id, addr, r, c, ...parseCell }]  (id = 표 머리글자 pre + 주소)
export function tableCells(tb) {
  const out = [];
  (tb.rows || []).forEach((row, ri) => { let c = 0; row.forEach(raw => { const x = parseCell(raw), addr = colName(c) + (ri + 1); out.push(Object.assign({ id: (tb.pre || "") + addr, addr, r: ri, c }, x)); c += x.span; }); });
  return out;
}
export const inputCells = pub => (pub.tables || []).flatMap(tb => tableCells(tb).filter(x => x.type === "in").map(x => Object.assign({ table: tb }, x)));

/* ───────── 수식 ───────── + − * / ^ 비교 · 괄호 · 15% · SUM MIN MAX IF ROUND ABS AND OR AVERAGE · A1 · A1:B9 */
const TOK = /\s*(?:(\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+)|"([^"]*)"|([A-Za-z_][A-Za-z0-9_]*)|(<=|>=|<>|!=|==|[-+*/^(),:%<>=]))/y;
function lex(src) {
  const out = []; TOK.lastIndex = 0; const s = String(src).replace(/[−–]/g, "-").replace(/×/g, "*").replace(/÷/g, "/").trim();
  while (TOK.lastIndex < s.length) {
    const at = TOK.lastIndex, m = TOK.exec(s);
    if (!m) throw new Error("수식을 읽지 못했어요: " + s.slice(at, at + 12));
    if (m[1] != null) out.push({ k: "n", v: Number(m[1]) }); else if (m[2] != null) out.push({ k: "s", v: m[2] });
    else if (m[3] != null) out.push({ k: "id", v: m[3] }); else out.push({ k: "op", v: m[4] });
  }
  return out;
}
const num = v => { if (v == null || v === "") return 0; if (typeof v === "number") return v; if (typeof v === "boolean") return v ? 1 : 0; const n = normNum(v); if (n == null) return 0; if (Number.isNaN(n)) throw new Error("숫자가 아니에요"); return n; };
const addrOf = a => { const m = String(a).match(/^([A-Za-z]{1,2})(\d{1,3})$/); if (!m) return null; let c = 0; for (const ch of m[1].toUpperCase()) c = c * 26 + ch.charCodeAt(0) - 64; return { c: c - 1, r: Number(m[2]) - 1 }; };
export { addrOf };
export function round(x, d) { const p = Math.pow(10, d || 0), a = Math.abs(x) * p; return Math.sign(x) * Math.round(a + 1e-9) / p; }
const FN = {
  SUM: a => a.flat().reduce((t, v) => t + (typeof v === "string" && Number.isNaN(normNum(v)) ? 0 : num(v)), 0),
  MIN: a => { const l = a.flat().filter(v => v != null && v !== "").map(num); return l.length ? Math.min(...l) : 0; },
  MAX: a => { const l = a.flat().filter(v => v != null && v !== "").map(num); return l.length ? Math.max(...l) : 0; },
  AVERAGE: a => { const l = a.flat().filter(v => v != null && v !== "").map(num); return l.length ? l.reduce((x, y) => x + y, 0) / l.length : 0; },
  ROUND: a => round(num(a[0]), a.length > 1 ? num(a[1]) : 0), ABS: a => Math.abs(num(a[0])),
  AND: a => a.flat().every(v => !!num(v)), OR: a => a.flat().some(v => !!num(v)),
};
// get(이름) → 값. 수식 앞의 "=" 는 있어도 없어도 됨
export function evalF(src, get) {
  const t = lex(String(src).replace(/^=/, "")); let i = 0;
  const peek = v => t[i] && t[i].k === "op" && t[i].v === v, eat = v => { if (!peek(v)) throw new Error("수식에 「" + v + "」가 필요해요"); i++; };
  const cmp = () => { let a = add(); while (t[i] && t[i].k === "op" && ["=", "==", "<>", "!=", "<", ">", "<=", ">="].includes(t[i].v)) { const o = t[i++].v, b = add(); const x = typeof a === "string" && typeof b === "string" ? [normText(a), normText(b)] : [num(a), num(b)]; const eq = typeof x[0] === "number" ? Math.abs(x[0] - x[1]) < 1e-9 : x[0] === x[1]; a = o === "=" || o === "==" ? eq : o === "<>" || o === "!=" ? !eq : o === "<" ? x[0] < x[1] : o === ">" ? x[0] > x[1] : o === "<=" ? x[0] <= x[1] || eq : x[0] >= x[1] || eq; } return a; };
  const add = () => { let a = mul(); while (peek("+") || peek("-")) { const o = t[i++].v, b = mul(); a = o === "+" ? num(a) + num(b) : num(a) - num(b); } return a; };
  const mul = () => { let a = un(); while (peek("*") || peek("/")) { const o = t[i++].v, b = un(); if (o === "/" && num(b) === 0) throw new Error("0으로 나눌 수 없어요"); a = o === "*" ? num(a) * num(b) : num(a) / num(b); } return a; };
  const un = () => { if (peek("-")) { i++; return -num(un()); } if (peek("+")) { i++; return un(); } return pow(); };
  const pow = () => { let a = post(); if (peek("^")) { i++; a = Math.pow(num(a), num(un())); } return a; };
  const post = () => { let a = atom(); while (peek("%")) { i++; a = num(a) / 100; } return a; };
  const args = () => { const l = []; eat("("); if (!peek(")")) { l.push(cmp()); while (peek(",")) { i++; l.push(cmp()); } } eat(")"); return l; };
  const atom = () => {
    const k = t[i]; if (!k) throw new Error("수식이 끝나지 않았어요");
    if (k.k === "n" || k.k === "s") { i++; return k.v; }
    if (k.k === "id") {
      i++; const up = k.v.toUpperCase();
      if (peek("(")) {
        if (up === "IF") { eat("("); const c = cmp(); eat(","); const a = lazy(); let b = false; if (peek(",")) { i++; b = lazy(); } eat(")"); return num(c) ? a() : b === false ? 0 : b(); }
        if (!FN[up]) throw new Error("모르는 함수: " + k.v); return FN[up](args());
      }
      if (peek(":")) {
        i++; const e = t[i++], a = addrOf(k.v), b = e && addrOf(e.v); if (!a || !b) throw new Error("범위를 확인하세요");
        const out = []; for (let r = Math.min(a.r, b.r); r <= Math.max(a.r, b.r); r++) for (let c = Math.min(a.c, b.c); c <= Math.max(a.c, b.c); c++) out.push(get(colName(c) + (r + 1))); return out;
      }
      const v = get(k.v); if (v === undefined) throw new Error("모르는 이름: " + k.v); return v;
    }
    if (peek("(")) { i++; const a = cmp(); eat(")"); return a; }
    throw new Error("수식을 확인하세요");
  };
  // IF의 안 고른 쪽 오류(0으로 나누기 등)는 무시
  const lazy = () => { const at = i; let v, er = null; try { v = cmp(); } catch (e) { er = e; i = skip(at); } return () => { if (er) throw er; return v; }; };
  const skip = at => { let d = 0, j = at; for (; j < t.length; j++) { const x = t[j]; if (x.k !== "op") continue; if (x.v === "(") d++; else if (x.v === ")") { if (!d) break; d--; } else if (x.v === "," && !d) break; } return j; };
  const v = cmp(); if (i < t.length) throw new Error("수식을 확인하세요"); return v;
}
// 답안 표의 자동 계산 칸 — 빈칸은 0으로 봄 · 값은 숫자(못 구하면 null)
export function calcTable(tb, ans) {
  const cells = tableCells(tb), by = {}, memo = {}, on = new Set(); cells.forEach(x => { by[x.addr] = x; });
  const val = a => {
    const x = by[String(a).toUpperCase()]; if (!x) return 0;
    if (x.type === "in") { const n = normNum(ans[x.id]); return n == null || Number.isNaN(n) ? 0 : n; }
    if (x.type === "text") { const n = normNum(x.text); return n == null || Number.isNaN(n) ? 0 : n; }
    if (x.type !== "calc") return 0;
    if (x.addr in memo) return memo[x.addr]; if (on.has(x.addr)) return 0;
    on.add(x.addr); let v = null; try { v = num(evalF(x.f, val)); } catch (e) { v = null; } on.delete(x.addr); return (memo[x.addr] = v);
  };
  const out = {}; cells.filter(x => x.type === "calc").forEach(x => { out[x.id] = val(x.addr); }); return out;
}

/* ───────── 채점 ─────────
   key.cells[id] = { a 정답, k 종류, s 출처(official 교재 공식 · self 자체 산출 · pending 검증대기), tol 허용오차, alt 다른 정답들, … 해설 }
   결과: ok 정답 · bad 오답 · blank 미입력 · pend 검증대기(점수에서 뺌) */
export function gradeCell(k, v) {
  if (!k || k.s === "pending") return "pend";
  if (isBlank(v)) return "blank";
  const list = [k.a, ...(k.alt || [])], kind = k.k || "money";
  if (["money", "num", "pct"].includes(kind)) { const n = normNum(v); if (n == null || Number.isNaN(n)) return "bad"; return list.some(a => Math.abs(normNum(a) - n) <= Number(k.tol || 0) + 1e-9) ? "ok" : "bad"; }
  if (kind === "date") return list.some(a => normDate(a) === normDate(v)) ? "ok" : "bad";
  return list.some(a => normText(a) === normText(v)) ? "ok" : "bad";
}
export function gradeCells(key, ans) {
  const cells = {}, n = { ok: 0, bad: 0, blank: 0, pend: 0 };
  for (const id in key.cells) { const r = gradeCell(key.cells[id], (ans || {})[id]); cells[id] = r; n[r]++; }
  const total = n.ok + n.bad + n.blank;
  return Object.assign({ cells, total, score: total ? round(n.ok / total * 100, 1) : 0 }, n);
}
// 최초 오류 / 연쇄 오류: 앞 단계 칸(수식 f 가 쓰는 칸)을 「내가 쓴 값」으로 바꿔 다시 계산한 값과 내 답이 같으면 → 계산은 맞고 앞에서 틀린 것
export function diagnose(key, ans, res, params) {
  const out = {}; const P = resolveParams(params || {});
  for (const id in res.cells) {
    if (res.cells[id] !== "bad") continue;
    const k = key.cells[id], u = normNum(ans[id]), a = normNum(k.a);
    const deps = k.f ? depsOf(k.f, key).filter(d => d !== id) : [], wrong = deps.filter(d => res.cells[d] === "bad" || res.cells[d] === "blank");
    let d = { type: "root", from: wrong };
    if (k.f && wrong.length && u != null && !Number.isNaN(u)) {
      try { const v = num(evalF(k.f, n => n in key.cells ? (num(normNum(ans[n])) || 0) : n in P ? P[n] : undefined)); if (Math.abs(v - u) < 0.51) d = { type: "chain", from: wrong }; } catch (e) { /* 진단만 못 함 */ }
    }
    if (d.type === "root" && u != null && !Number.isNaN(u) && a && Math.abs(u + a) < 1e-9) d.hint = "sign";
    out[id] = d;
  }
  // 연쇄 오류의 맨 앞 칸
  const first = (id, seen) => { const d = out[id]; if (!d || d.type !== "chain" || seen.has(id)) return [id]; seen.add(id); return [...new Set(d.from.flatMap(x => first(x, seen)))]; };
  for (const id in out) if (out[id].type === "chain") out[id].first = first(id, new Set());
  return out;
}
export function depsOf(f, key) { return [...new Set((String(f).match(/[A-Za-z_][A-Za-z0-9_]*/g) || []).filter(x => x in key.cells))]; }

/* ───────── 숫자 채우기 · 변형 문제 ─────────
   gen = { params:{이름:값}, vars:{이름:"식"}, vary:{이름:[최소,최대,간격]}, rules:["식"], tpl:{ stem, tables, exhibits, full, lit, cells } }
   {{이름}} 또는 {{식}} → $1,000 · |n → 1,000 · |p → 15% · |m → 음수면 괄호 (기본도 같음) · {{@}} = 그 칸 정답 */
export function resolveParams(p, vars) {
  const v = Object.assign({}, p); for (const k in vars || {}) { v[k] = evalF(vars[k], n => v[n]); if (typeof v[k] === "boolean") v[k] = v[k] ? 1 : 0; } return v;
}
export function fill(x, P, own) {
  if (Array.isArray(x)) return x.map(y => fill(y, P, own));
  if (x && typeof x === "object") { const o = {}; for (const k in x) o[k] = k === "f" ? x[k] : fill(x[k], P, own); return o; }
  if (typeof x !== "string") return x;
  return x.replace(/\{\{([^{}|]+)(?:\|(\w))?\}\}/g, (_, e, f) => {
    const v = e.trim() === "@" ? own : evalF(e, n => P[n]);
    if (typeof v === "string") return v;
    if (f === "p") return round(v * 100, 4) + "%"; return fmtNum(round(v, 2), f === "n" ? "" : "$");
  });
}
// 정답 계산: 모든 칸의 f 를 숫자·앞 칸 값으로 계산
export function solveKey(cells, P) {
  const memo = {}, on = new Set();
  const val = id => { if (id in memo) return memo[id]; const k = cells[id]; if (!k || k.f == null) return k ? k.a : undefined; if (on.has(id)) throw new Error("순환: " + id); on.add(id); let v = evalF(k.f, n => n in cells ? val(n) : P[n]); if (typeof v === "number") v = v === 0 ? 0 : round(v, 4); on.delete(id); return (memo[id] = v); };
  const out = {}; for (const id in cells) out[id] = val(id); return out;
}
export function rng(seed) { let s = seed >>> 0 || 1; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
// 변형: 정한 범위 안에서 숫자를 고르고 → 규칙(rules: 적용 요건이 원본과 같은 경우)이 모두 맞을 때만 씀 → 지문·자료·표·정답·해설을 같은 숫자로 채움
export function makeVariant(pub, gen, study, seed) {
  const r = rng(seed), names = Object.keys(gen.vary || {});
  for (let tries = 0; tries < 4000; tries++) {
    const p = Object.assign({}, gen.params);
    for (const n of names) { const [lo, hi, st] = gen.vary[n]; p[n] = round(lo + Math.floor(r() * (Math.floor((hi - lo) / st + 1e-9) + 1)) * st, 6); }
    let P; try { P = resolveParams(p, gen.vars); if (!(gen.rules || []).every(q => !!num(evalF(q, n => P[n])))) continue; } catch (e) { continue; }
    if (!names.some(n => p[n] !== gen.params[n])) continue;
    const ans = solveKey(gen.tpl.cells, P);
    if (Object.values(ans).some(v => typeof v === "number" && (!Number.isFinite(v) || Math.abs(v - Math.round(v)) > 1e-6))) continue;       // 원 단위로 떨어지는 것만
    const cells = {}; for (const id in gen.tpl.cells) cells[id] = Object.assign(fill(gen.tpl.cells[id], P, ans[id]), { a: ans[id], s: gen.tpl.cells[id].s === "pending" ? "pending" : "self" });
    return { seed, params: p, P,
      pub: Object.assign({}, pub, { variant: seed, stem: fill(gen.tpl.stem, P), tables: fill(gen.tpl.tables, P), exhibits: fill(gen.tpl.exhibits, P) }),
      key: { cells, params: P }, study: Object.assign({}, study, { full: fill(gen.tpl.full, P), lit: fill(gen.tpl.lit, P) }) };
  }
  return null;
}

/* ───────── 통계 ───────── attempts: [{ problem_id, kind, round_id, round, score, time_ms, created_at, result }] */
export const ERR_TYPES = ["개념 부족", "공식 적용 오류", "계산 실수", "영문 해석 오류", "첨부자료 누락", "지시사항 오독", "부호 오류", "시간 부족"];
export const UNITS = [["TCP1", "TCP 1"], ["TCP2", "TCP 2"], ["TCP3", "TCP 3"], ["TCP4", "TCP 4"]];
const at = x => new Date(x.created_at).getTime();
export function problemStats(list, pid) {
  const all = list.filter(x => x.problem_id === pid && x.kind !== "variant").sort((a, b) => at(a) - at(b)), main = all.filter(x => x.kind !== "retry");
  if (!main.length) return { n: 0, all };
  const f = main[0], l = main[main.length - 1], t = main.filter(x => x.time_ms > 0);
  return { n: main.length, all, main, first: f, last: l, firstScore: Number(f.score), lastScore: Number(l.score), avgMs: t.length ? t.reduce((s, x) => s + Number(x.time_ms), 0) / t.length : 0 };
}
export function homeStats(problems, attempts, roundId) {
  const st = problems.map(p => problemStats(attempts, p.id)), done = st.filter(x => x.n), avg = (l, k) => l.length ? Math.round(l.reduce((t, x) => t + x[k], 0) / l.length) : null;
  const inRound = roundId ? new Set(attempts.filter(a => a.round_id === roundId && a.kind === "main").map(a => a.problem_id)) : new Set();
  const timed = done.filter(x => x.avgMs);
  return { total: problems.length, done: done.length, left: problems.length - done.length, first: avg(done, "firstScore"), last: avg(done, "lastScore"), avgMs: timed.length ? timed.reduce((t, x) => t + x.avgMs, 0) / timed.length : 0, round: problems.filter(p => inRound.has(p.id)).length };
}
// 모의고사 문제 고르기
export function pickMock(problems, attempts, o, rand) {
  const r = rand || Math.random; let list = problems.filter(p => !o.units || !o.units.length || o.units.includes(p.unit));
  const mix = a => { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
  const s = new Map(list.map(p => [p.id, problemStats(attempts, p.id)]));
  if (o.how === "wrong") list = mix(list).sort((a, b) => { const x = s.get(a.id), y = s.get(b.id); return (x.n ? x.lastScore : 101) - (y.n ? y.lastScore : 101); });
  else if (o.how === "new") list = mix(list).sort((a, b) => (s.get(a.id).n ? 1 : 0) - (s.get(b.id).n ? 1 : 0));
  else list = mix(list);
  return list.slice(0, Math.max(1, Math.min(o.count, list.length))).map(p => p.id);
}
