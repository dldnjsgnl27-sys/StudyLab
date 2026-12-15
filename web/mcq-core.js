// StudyLab — 문제·기록 규칙 (화면 없음 · node 시험 가능: node --test tests/*.test.mjs)
//   예전 「TCP · MCQ Lab」(한 파일 앱)의 규칙을 그대로 옮김 + 과목(TCP·REG·AUD·FAR) 구분 추가
//   저장값 모양 (localStorage 'studylab_store_v1' 하나):
//     ui        { top: cpa|ktax, subj: TCP…, tab: mcq|tbs|theory|wordbook, filter, sec{과목:섹션}, round{섹션:회독id}, q{섹션:문제번호} }
//     rounds    [{ id, section, name, createdAt }]
//     attempts  "회독id::문제번호" → { picked, correct, timeMs, at }   ← 성적표 (한 번 기록하면 안 바뀜)
//     retry     "회독id::문제번호" → { picked, correct, at }           ← 오답 다시 풀기 (성적에 안 들어감)
//     known·fav 문제번호 → true · interp 문제번호 → { full, literal, words } · explain(화면 이름 「개념」, 예전 「해설」)·intent(출제의도) 문제번호 → 글
//     wordbook  섹션 → [{ id, term, meaning, done(외움), at, q(나온 문제) }]  ← 영어단어장
//     theory "섹션::u1~u6" → 글 · cards 섹션 → [{ id, unit, front, back, known, seen, last, at }]  ← 개념 카드
//     packs     섹션 → { label, subject, chapters?, questions[] }  (올린 문제 데이터)
//     tbs       과목 → [TBS 문제]   · hiddenSections [섹션]  (목록에서만 숨김 — 문제·기록은 그대로)
//     goals     목표관리 { day·week·month·year: { 기간: [항목] } } — 모양·규칙은 goals-core.js (2026-12-15)
//     ui.top    cpa | ktax | home(목표관리 — 「StudyLab」 로고)

import { freshGoals, normGoals, mergeGoals, countGoals } from "./goals-core.js";
export { countGoals };

export const SUBJECTS = ["TCP", "REG", "AUD", "FAR"];
const LETTER = { T: "TCP", R: "REG", A: "AUD", F: "FAR" };
export const SECTION_META = {
  TCP1: { label: "TCP 1", order: 1 }, TCP2: { label: "TCP 2", order: 2 }, TCP3: { label: "TCP 3", order: 3 },
  TCP4: { label: "TCP 4", order: 4 }, TCP5: { label: "TCP 5", order: 5 }, TCP6: { label: "TCP 6", order: 6 },
};
export const TABS = ["summary", "mcq", "tbs", "theory", "wordbook"];   // summary = 총괄표 (맨 왼쪽)
export const FILTERS = ["all", "wrong", "fav"];
export const THEORY_UNITS = 6;

export const newId = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
export const isReview = q => !!q && q.status === "REVIEW_REQUIRED";   // 정답 확인 전 문제 — 기본 출제에서 뺌
export const normQid = s => String(s || "").toUpperCase().replace(/\s+/g, "").replace(/-0+(\d)/, "-$1");

/* ───────── 과목 · 섹션 ───────── */
export function subjectFromId(id) {
  const m = String(id || "").toUpperCase().match(/^(TCP|REG|AUD|FAR)/);
  return m ? m[1] : null;
}
// 문제번호 앞부분 → 섹션: "T2" → TCP2 · "A1" → AUD1 · "R3" → REG3 · "F1" → FAR1 · "AUD3" → AUD3
export function sectionFromPrefix(pre) {
  const p = String(pre || "").toUpperCase().replace(/\s+/g, "");
  let m = p.match(/^(TCP|REG|AUD|FAR)(\d{1,2})$/); if (m) return m[1] + Number(m[2]);
  m = p.match(/^([TRAF])(\d{1,2})$/); if (m) return LETTER[m[1]] + Number(m[2]);
  return null;
}
const prefixOf = num => { const m = String(num || "").match(/^\s*([A-Za-z]+\s*\d*)\s*-/); return m ? m[1].toUpperCase().replace(/\s+/g, "") : ""; };
export function deriveSectionId(questions, explicit, fallbackSubj) {
  if (explicit && String(explicit).trim()) return String(explicit).trim().toUpperCase().replace(/\s+/g, "");
  const first = (questions && questions[0] && (questions[0].number || questions[0].qid)) || "";
  const pre = prefixOf(first);
  const sec = sectionFromPrefix(pre);
  if (sec) return sec;
  if (pre && subjectFromId(pre) === pre) return pre;                 // "TCP-12" 처럼 과목 이름만
  return (fallbackSubj || "TCP") + "-" + (pre || "IMPORT");
}
export function subjectOfSection(store, id) {
  const p = store && store.packs && store.packs[id];
  return (p && SUBJECTS.includes(p.subject) && p.subject) || subjectFromId(id) || null;
}
const subjectOfQuestions = qs => { const s = sectionFromPrefix(prefixOf(qs && qs[0] && (qs[0].number || qs[0].qid))); return s ? subjectFromId(s) : null; };

/* ───────── 문제 데이터 ───────── */
export function normQ(raw, section) {
  const number = String(raw.number || raw.qid || "");
  let n = raw.n;
  if (n == null) { const m = number.match(/(\d+)\s*$/); n = m ? Number(m[1]) : 0; }
  const opt = raw.options || raw.choices || {};
  return {
    qid: number, n: Number(n) || 0, section,
    chapter: raw.chapter != null ? Number(raw.chapter) : 1,
    code: raw.id || raw.code || "", source: raw.source || "", status: raw.status || "OK",
    stem: raw.question != null ? String(raw.question) : String(raw.stem || ""),
    choices: { A: opt.A || "", B: opt.B || "", C: opt.C || "", D: opt.D || "" },
    answer: String(raw.answer || "").trim().toUpperCase(),
  };
}
export function buildPack(id, pack) {
  const questions = (pack.questions || []).filter(q => q && typeof q === "object").map(q => normQ(q, id));
  let chapters = pack.chapters;
  if (!chapters || !chapters.length) {
    const chs = [...new Set(questions.map(q => q.chapter))].sort((a, b) => a - b);
    if (chs.length > 1) chapters = chs.map(c => ({ id: c, name: "단원 " + c, from: 0, to: 0 }));
    else { questions.forEach(q => q.chapter = 1); chapters = [{ id: 1, name: (SECTION_META[id] ? SECTION_META[id].label : id) + " 전체", from: 1, to: questions.length }]; }
  }
  return { questions, chapters };
}
export function buildBanks(store) {
  const banks = {};
  for (const id in store.packs) { const p = store.packs[id]; if (p && Array.isArray(p.questions)) banks[id] = buildPack(id, p).questions; }
  return banks;
}
export function sectionsOf(store, banks, subj, opt) {
  const withHidden = !!(opt && opt.withHidden);
  const ids = new Set();
  for (const id in SECTION_META) if (subjectFromId(id) === subj) ids.add(id);
  for (const id in store.packs) if (subjectOfSection(store, id) === subj) ids.add(id);
  const hidden = new Set(store.hiddenSections || []);
  return [...ids].filter(id => withHidden || !hidden.has(id)).map(id => {
    const p = store.packs[id], b = banks[id] || [];
    const live = b.filter(q => !isReview(q)).length;
    return {
      id, label: (SECTION_META[id] && SECTION_META[id].label) || (p && p.label) || id,
      order: SECTION_META[id] ? SECTION_META[id].order : 50,
      ready: live > 0, total: live, review: b.length - live, hidden: hidden.has(id),
    };
  }).sort((a, b) => a.order - b.order || a.id.localeCompare(b.id, undefined, { numeric: true }));
}

// JSON 문제 데이터 — 형식 A) 문제 배열 · 형식 B) { section, label, chapters, questions }
export function parseDataJSON(text) {
  const data = JSON.parse(text);
  let pack;
  if (Array.isArray(data)) pack = { questions: data };
  else if (data && Array.isArray(data.questions)) pack = data;
  else throw new Error("배열 또는 {questions:[...]} 형식이 아니에요");
  if (!pack.questions.length) throw new Error("questions가 비어 있어요");
  const problems = [];
  pack.questions.forEach((q, i) => {
    const num = q && (q.number || q.qid);
    if (!num) { problems.push(`#${i + 1} number 없음`); return; }
    const opt = q.options || q.choices || {};
    if (!(opt.A && opt.B && opt.C && opt.D) && q.status !== "REVIEW_REQUIRED") problems.push(`${num} 보기 4개 아님`);
    if (!/^[A-D]$/i.test(String(q.answer || "").trim()) && q.status !== "REVIEW_REQUIRED") problems.push(`${num} 정답 없음`);
  });
  return { pack, problems };
}

// Word 글 → 문제 (한 문제: 「T2-1. MCQ-04752」 / 지문 / A. ~ D. / 정답: B)
export function parseMcqText(text) {
  const hdr = /^\s*([A-Za-z]{1,4}\d*-\d+)\s*[.)]?\s*(MCQ-\S+)?/;
  const choice = /^\s*([A-Ea-e])\s*[.)]\s*(.+)$/;
  const ans = /^\s*(정답|답|answer|ans|correct)\s*[:.\-]?\s*([A-Ea-e])\b/i;
  const src = /^\s*(출처|source)\s*[:.\-]?\s*(.+)$/i;
  const qs = []; let cur = null, mode = "stem";
  const push = () => { if (cur) { if (!/^[A-E]$/.test(cur.answer || "")) cur.status = "REVIEW_REQUIRED"; qs.push(cur); } };
  for (const raw of String(text || "").split(/\r?\n/)) {
    const line = raw.trim(); if (!line) continue;
    let m;
    if ((m = line.match(hdr)) && !choice.test(line) && (m[2] || line.length <= 20)) {
      push();
      cur = { number: m[1].toUpperCase(), id: (m[2] || "").toUpperCase(), source: "", status: "OK", question: "", options: { A: "", B: "", C: "", D: "" }, answer: "" };
      mode = "stem"; continue;
    }
    if (!cur) continue;
    if ((m = line.match(ans))) { cur.answer = m[2].toUpperCase(); continue; }
    if ((m = line.match(src))) { cur.source = m[2].trim(); continue; }
    if ((m = line.match(choice)) && "ABCDE".includes(m[1].toUpperCase())) { cur.options[m[1].toUpperCase()] = m[2].trim(); mode = "choice"; continue; }
    if (mode === "stem") cur.question = cur.question ? cur.question + "\n" + line : line;
    else { const k = ["E", "D", "C", "B", "A"].find(x => cur.options[x]); if (k) cur.options[k] += " " + line; }
  }
  push();
  return { questions: qs };
}

/* ───────── 암기단어 ───────── */
export function parseWords(text) {
  const out = [];
  const HANGUL = /[\uAC00-\uD7A3\u3130-\u318F]/;
  String(text || "").split(/\n+/).forEach(line => {
    line = line.replace(/\t/g, " | ").replace(BUL, "").trim(); if (!line) return;          // GPT 글머리(- · 1.) 떼기
    let term = "", mean = "";
    const pipe = line.indexOf("|");
    if (pipe >= 0) { term = line.slice(0, pipe).trim(); mean = line.slice(pipe + 1).trim(); }       // 1) 단어 | 뜻
    else {
      const h = line.search(HANGUL);
      if (h > 0) { term = line.slice(0, h).trim(); mean = line.slice(h).trim(); }                    // 2) going concern 계속기업
      else { const sp = line.search(/\s/); if (sp > 0) { term = line.slice(0, sp).trim(); mean = line.slice(sp + 1).trim(); } else term = line.trim(); }
    }
    term = term.replace(/[\s:\-–—|]+$/, ""); mean = mean.replace(/^[\s:\-–—|]+/, "");
    if (term) out.push({ term, mean });
  });
  return out;
}

/* ───────── 해석·해설 일괄 가져오기 ───────── */
// 문제 머리줄: T2-1 · A1-1 · [A1-37] · 1 · 1. · 1번 · #1 · Q1 · 문제 1 · 「T2-1. MCQ-04752」
const QH = /^\s*\[?\s*(?:([A-Za-z]{1,4}\s*\d{0,2})\s*-\s*|(?:Q|문제|#)\s*)?(\d{1,3})\s*\]?\s*[.:)번]?\s*(MCQ-\S+)?\s*$/i;
export function isQHeader(line) {
  const m = String(line || "").match(QH); if (!m) return null;
  const pre = m[1] ? m[1].replace(/\s+/g, "").toUpperCase() : "";
  return { pre, n: Number(m[2]), qid: pre ? pre + "-" + Number(m[2]) : "", mcq: m[3] ? m[3].toUpperCase() : "" };
}
const BULK_SECS = [
  { re: /^\s*(?:전체\s*해석|해석)\s*(?:[:：]\s*([\s\S]*))?$/, key: "full" },
  { re: /^\s*(?:직독\s*직해)\s*(?:[:：]\s*([\s\S]*))?$/, key: "literal" },
  { re: /^\s*(?:암기\s*단어|단어)\s*(?:[:：]\s*([\s\S]*))?$/, key: "words" },
  { re: /^\s*(?:핵심\s*개념|개념|해설)\s*(?:[:：]\s*([\s\S]*))?$/, key: "explain" },          // 「개념」(예전 이름 「해설」)
  { re: /^\s*(?:출제\s*의도|의도)\s*(?:[:：]\s*([\s\S]*))?$/, key: "intent" },
];
export function parseBulk(text) {
  const lines = String(text || "").replace(/\r/g, "").split("\n");
  const map = new Map(); let cur = null, curKey = null;
  const push = (key, val) => { cur.f[key] = (cur.f[key] != null ? cur.f[key] + "\n" : "") + val; };
  for (const raw0 of lines) {
    if (/^\s*```/.test(raw0)) continue;                                                    // 코드 블록 표시(```)는 건너뜀
    const raw = raw0.replace(/\*\*/g, "").replace(/^\s*#{1,6}\s+/, "");                  // GPT 굵은 글씨(**)·제목(#) 표시 떼기
    const h = isQHeader(raw);
    if (h) { const k = h.qid ? "q:" + normQid(h.qid) : "n:" + h.n; cur = map.get(k) || Object.assign({ key: k, f: {} }, h); map.set(k, cur); curKey = null; continue; }
    if (!cur) continue;
    let hit = false;
    for (const s of BULK_SECS) { const m = raw.match(s.re); if (m) { curKey = s.key; if (cur.f[curKey] == null) cur.f[curKey] = ""; if (m[1] && m[1].trim()) push(curKey, m[1].trim()); hit = true; break; } }
    if (hit) continue;
    if (!raw.trim()) { if (curKey && cur.f[curKey]) push(curKey, ""); continue; }   // 칸 안의 빈 줄은 그대로
    push(curKey || "explain", raw);                                                     // 소제목 없는 글 → 해설
  }
  const out = [...map.values()];
  out.forEach(e => { for (const k in e.f) e.f[k] = e.f[k].replace(/\n{3,}/g, "\n\n").trim(); });
  return out;
}
// 머리줄 → 문제 찾기: 번호 전체(T2-5)가 있으면 그 번호로, 숫자만 있으면 지금 섹션의 n번
export function bulkTarget(e, banks, curSec) {
  if (e.qid) {
    const want = normQid(e.qid);
    for (const id in banks) { const q = banks[id].find(x => normQid(x.qid) === want); if (q) return q; }
    if (sectionFromPrefix(e.pre) === curSec || e.pre === curSec) return (banks[curSec] || []).find(q => q.n === e.n && !isReview(q)) || null;
    return null;
  }
  return (banks[curSec] || []).find(q => q.n === e.n && !isReview(q)) || null;
}

/* ───────── Word(.docx) 읽기 — 브라우저 안에서 (설치 없음) ───────── */
async function inflateRaw(u8) {
  if (typeof DecompressionStream === "undefined") throw new Error("no-ds");
  const stream = new Blob([u8]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
export async function readDocxXml(buf) {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let eocd = -1;
  for (let i = u8.length - 22; i >= 0 && i >= u8.length - 22 - 65535; i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error("not-zip");
  let p = dv.getUint32(eocd + 16, true); const total = dv.getUint16(eocd + 10, true);
  let tgt = null;
  for (let e = 0; e < total; e++) {
    if (p + 46 > u8.length || dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true);
    const fnlen = dv.getUint16(p + 28, true), exlen = dv.getUint16(p + 30, true), cmlen = dv.getUint16(p + 32, true);
    const lho = dv.getUint32(p + 42, true);
    const name = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + fnlen));
    if (name === "word/document.xml") { tgt = { method, csize, lho }; break; }
    p += 46 + fnlen + exlen + cmlen;
  }
  if (!tgt) throw new Error("no-doc");
  if (dv.getUint32(tgt.lho, true) !== 0x04034b50) throw new Error("bad-zip");
  const start = tgt.lho + 30 + dv.getUint16(tgt.lho + 26, true) + dv.getUint16(tgt.lho + 28, true);
  const comp = u8.subarray(start, start + tgt.csize);
  if (tgt.method !== 0 && tgt.method !== 8) throw new Error("bad-zip");
  return new TextDecoder("utf-8").decode(tgt.method === 0 ? comp : await inflateRaw(comp));
}
const decodeEnt = s => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#x([0-9a-fA-F]+);/g, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&amp;/g, "&");
export function docxXmlToText(xml) {
  const body = String(xml || "").replace(/<w:tabs>[\s\S]*?<\/w:tabs>/g, "")       // 탭 위치 설정(글자 아님)
    .replace(/<w:(instrText|delText)(?:\s[^>]*)?>[\s\S]*?<\/w:\1>/g, "");             // 필드 코드·지운 글자
  const tok = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab(?:\s[^>]*)?\/>|<w:(?:br|cr)(?:\s[^>]*)?\/>/g;
  return body.split(/<\/w:p>/).map(chunk => {
    let out = "", m; tok.lastIndex = 0;
    while ((m = tok.exec(chunk))) out += m[1] !== undefined ? decodeEnt(m[1].replace(/<[^>]+>/g, "")) : m[0].startsWith("<w:tab") ? "\t" : "\n";
    return out;
  }).join("\n").replace(/\n{3,}/g, "\n\n").trim();
}
export async function readDocxFile(file) { return docxXmlToText(await readDocxXml(await file.arrayBuffer())); }
export async function readTextFile(file) { return /\.docx$/i.test(file.name) ? readDocxFile(file) : file.text(); }
export function fileError(err) {
  const m = err && err.message;
  if (m === "no-ds") return "이 브라우저는 Word 자동 읽기를 못 해요 — 내용을 복사해서 붙여넣어 주세요";
  if (m === "not-zip" || m === "bad-zip") return "Word(.docx) 파일이 아니에요 — .doc는 Word에서 .docx로 다시 저장해 주세요";
  if (m === "no-doc") return "Word 본문을 찾지 못했어요";
  return "파일을 읽지 못했어요 — 내용을 붙여넣어 주세요";
}

/* ───────── TBS ───────── */
export function tbsNormNum(s) { const c = String(s == null ? "" : s).replace(/[^0-9.\-]/g, ""); if (c === "" || c === "-" || c === ".") return NaN; return Number(c); }
export function tbsOpts(row, t) { if (Array.isArray(row.options)) return row.options; if (row.list && t.optionLists && Array.isArray(t.optionLists[row.list])) return t.optionLists[row.list]; return null; }
export function tbsType(row, t) { if (row.type) return row.type; if (tbsOpts(row, t)) return "dropdown"; return "text"; }
export function tbsGrade(row, type, val) {
  if (val == null || String(val).trim() === "") return null;                     // 미입력
  if (type === "numeric") { const a = tbsNormNum(row.answer), u = tbsNormNum(val); if (isNaN(a) || isNaN(u)) return false; return Math.abs(a - u) <= Number(row.tolerance || 0) + 1e-9; }
  return String(val).trim().toLowerCase() === String(row.answer == null ? "" : row.answer).trim().toLowerCase();
}
export function tbsNormalize(raw, fallbackNo) {
  return {
    number: String(raw.number || raw.qid || fallbackNo), code: raw.code || "", title: raw.title || "", status: raw.status || "OK",
    scenario: raw.scenario || raw.question || "", exhibits: Array.isArray(raw.exhibits) ? raw.exhibits : [],
    optionLists: (raw.optionLists && typeof raw.optionLists === "object") ? raw.optionLists : {},
    parts: Array.isArray(raw.parts) ? raw.parts : [], items: Array.isArray(raw.items) ? raw.items : [], explain: raw.explain || "",
  };
}
const byNum = (a, b) => String(a.number).localeCompare(String(b.number), undefined, { numeric: true });
// 같은 번호는 갱신, 새 번호는 추가
export function tbsMerge(list, arr) {
  const out = (list || []).slice(); let added = 0, upd = 0;
  for (const raw of arr) {
    if (!raw || typeof raw !== "object") continue;
    const item = tbsNormalize(raw, "T-" + (out.length + 1));
    const ix = out.findIndex(x => x.number === item.number);
    if (ix >= 0) { out[ix] = item; upd++; } else { out.push(item); added++; }
  }
  out.sort(byNum);
  return { list: out, added, upd };
}

/* ───────── 통계 ───────── */
export function roundStats(store, bank, roundId) {
  let solved = 0, correct = 0, wrong = 0, timeSum = 0, timeN = 0;
  for (const q of bank) {
    const a = store.attempts[roundId + "::" + q.qid];
    if (a) { solved++; if (a.correct) correct++; else wrong++; if (a.timeMs) { timeSum += a.timeMs; timeN++; } }
  }
  return { solved, correct, wrong, acc: solved ? Math.round(correct / solved * 100) : 0, avg: timeN ? Math.round(timeSum / timeN / 1000) : 0, timeMs: timeSum, total: bank.length };
}
export function fmtTime(ms) {
  const s = Math.round((ms || 0) / 1000);
  if (s < 60) return s + "s";
  if (s < 3600) { const m = Math.floor(s / 60), r = s % 60; return m + "m " + (r < 10 ? "0" : "") + r + "s"; }
  const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return h + "h " + (m < 10 ? "0" : "") + m + "m";
}
export function nextRoundName(rounds) {
  let max = 0; for (const r of rounds) { const m = String(r.name || "").match(/^(\d+)\s*회독$/); if (m) max = Math.max(max, Number(m[1])); }
  return (max || rounds.length) + 1 + "회독";
}

/* ───────── 저장값 만들기 · 옛 MCQ Lab 백업 옮기기 · 합치기 ───────── */
export function freshStore() {
  return {
    app: "studylab", version: 2,
    ui: { top: "cpa", subj: "TCP", tab: "mcq", filter: "all", sec: {}, round: {}, q: {} },
    rounds: [], attempts: {}, retry: {}, known: {}, fav: {}, interp: {}, explain: {}, intent: {},
    wordbook: {}, theory: {}, cards: {}, packs: {}, tbs: {}, hiddenSections: [], goals: freshGoals(),
  };
}
const isObj = v => !!v && typeof v === "object" && !Array.isArray(v);
const secOfKey = k => { const i = String(k).indexOf("::"); return i >= 0 ? k.slice(0, i) : k; };

// 옛 「TCP · MCQ Lab」 백업(version 1)도, 새 저장값(version 2)도 받아서 새 모양으로 — 자료는 빼지 않음
export function migrate(input) {
  const f = freshStore();
  const src = isObj(input) ? input : {};
  const s = Object.assign({}, f, src);
  const oldUi = isObj(src.ui) ? src.ui : {};
  const isNew = Number(src.version) >= 2 && src.app === "studylab";
  for (const k of ["attempts", "retry", "known", "fav", "interp", "explain", "intent", "wordbook", "theory", "cards", "packs"]) if (!isObj(s[k])) s[k] = {};
  s.rounds = Array.isArray(s.rounds) ? s.rounds.filter(r => r && r.id && r.section) : [];
  s.hiddenSections = Array.isArray(s.hiddenSections) ? s.hiddenSections.filter(x => typeof x === "string") : [];
  const oldSec = !isNew && typeof oldUi.section === "string" ? oldUi.section : "";
  const oldSubj = subjectFromId(oldSec) || "TCP";
  // 문제 데이터: 과목 표시가 없으면 섹션 이름·문제번호로 채움
  for (const id in s.packs) {
    const p = s.packs[id];
    if (isObj(p) && Array.isArray(p.questions) && !SUBJECTS.includes(p.subject)) p.subject = subjectFromId(id) || subjectOfQuestions(p.questions) || oldSubj;
  }
  // TBS: 옛 앱은 배열 하나 → 그 앱의 과목으로
  if (Array.isArray(s.tbs)) s.tbs = s.tbs.length ? { [oldSubj]: s.tbs.slice() } : {};
  else if (!isObj(s.tbs)) s.tbs = {};
  for (const k in s.tbs) if (!Array.isArray(s.tbs[k])) s.tbs[k] = [];
  // 화면 위치
  const ui = Object.assign({}, f.ui, isNew ? oldUi : {});
  if (!isNew) {
    if (oldSec) {
      ui.subj = oldSubj; ui.sec = { [oldSubj]: oldSec };
      ui.round = oldUi.roundId ? { [oldSec]: oldUi.roundId } : {};
      ui.q = oldUi.qid ? { [oldSec]: oldUi.qid } : {};
    }
    if (TABS.includes(oldUi.tab)) ui.tab = oldUi.tab;
    if (FILTERS.includes(oldUi.filter)) ui.filter = oldUi.filter;
  }
  for (const k of ["sec", "round", "q"]) ui[k] = isObj(ui[k]) ? Object.assign({}, ui[k]) : {};
  if (!["cpa", "ktax", "home"].includes(ui.top)) ui.top = "cpa";
  if (!SUBJECTS.includes(ui.subj)) ui.subj = "TCP";
  if (!TABS.includes(ui.tab)) ui.tab = "mcq";
  if (!FILTERS.includes(ui.filter)) ui.filter = "all";
  s.ui = ui;
  // 암기장: 옛 "섹션::단원" → 섹션 하나로 (같은 단어는 하나만)
  const wb = {};
  for (const k in s.wordbook) { const sec = secOfKey(k); (wb[sec] = wb[sec] || []).push(...(Array.isArray(s.wordbook[k]) ? s.wordbook[k] : [])); }
  for (const sec in wb) {
    const seen = {}, out = [];
    for (const w of wb[sec]) {
      if (!w || typeof w !== "object") continue;
      const t = String(w.term || "").toLowerCase();
      if (t && seen[t]) { if (!seen[t].meaning && w.meaning) seen[t].meaning = w.meaning; continue; }
      if (!w.id) w.id = newId("w");
      if (t) seen[t] = w; out.push(w);
    }
    wb[sec] = out;
  }
  s.wordbook = wb;
  // 이론정리: "섹션::u1~u6". 옛 키(섹션 / 섹션::숫자)는 단원 1로 한 번만 합침
  const th = {}, legacy = {};
  for (const k in s.theory) {
    const v = typeof s.theory[k] === "string" ? s.theory[k] : "";
    if (/::u\d+$/.test(k)) { th[k] = v; continue; }
    const t = v.trim(); if (!t) continue;
    const sec = secOfKey(k); legacy[sec] = legacy[sec] ? legacy[sec] + "\n\n" + t : t;
  }
  for (const sec in legacy) { const u1 = sec + "::u1"; th[u1] = (th[u1] || "").trim() ? th[u1] + "\n\n" + legacy[sec] : legacy[sec]; }
  s.theory = th;
  // 개념 카드: 앞면 있는 것만 · 단원 1~6
  const cards = {};
  for (const sec in s.cards) {
    const arr = Array.isArray(s.cards[sec]) ? s.cards[sec] : [];
    cards[sec] = arr.filter(c => isObj(c) && String(c.front || "").trim()).map(c => Object.assign({}, c, {
      id: c.id || newId("c"), unit: Number(c.unit) >= 1 && Number(c.unit) <= THEORY_UNITS ? Number(c.unit) : 1,
      front: String(c.front), back: String(c.back || ""), known: !!c.known, seen: Number(c.seen) || 0,
    }));
  }
  s.cards = cards;
  s.goals = normGoals(src.goals);                  // 목표관리 — 예전 백업엔 없음 → 빈 목표
  s.app = "studylab"; s.version = 2;
  return s;
}

// 합치기: 지금 기록은 그대로 두고, 백업에만 있는 것을 더함 (같은 칸에 둘 다 글이 있으면 지금 것)
export function mergeStores(cur, inc) {
  const out = JSON.parse(JSON.stringify(cur));
  const ids = new Set(out.rounds.map(r => r.id));
  for (const r of inc.rounds) if (!ids.has(r.id)) { out.rounds.push(r); ids.add(r.id); }
  for (const k of ["attempts", "retry"]) for (const key in inc[k]) if (!(key in out[k])) out[k][key] = inc[k][key];
  for (const k of ["known", "fav"]) for (const key in inc[k]) if (inc[k][key]) out[k][key] = true;
  for (const qid in inc.interp) {
    const a = Object.assign({ full: "", literal: "", words: "" }, out.interp[qid] || {}), b = inc.interp[qid] || {};
    for (const fk of ["full", "literal", "words"]) if (!a[fk] && b[fk]) a[fk] = b[fk];
    out.interp[qid] = a;
  }
  for (const k of ["explain", "intent"]) for (const qid in inc[k]) if (!out[k][qid] && inc[k][qid]) out[k][qid] = inc[k][qid];
  for (const sec in inc.wordbook) {
    const list = out.wordbook[sec] || (out.wordbook[sec] = []);
    for (const w of inc.wordbook[sec]) {
      const t = String(w.term || "").toLowerCase(); if (!t) continue;
      const ex = list.find(x => String(x.term || "").toLowerCase() === t);
      if (ex) { if (!ex.meaning && w.meaning) ex.meaning = w.meaning; continue; }
      list.push(w);
    }
  }
  for (const key in inc.theory) if (!String(out.theory[key] || "").trim() && String(inc.theory[key] || "").trim()) out.theory[key] = inc.theory[key];
  for (const sec in inc.cards) {
    const list = out.cards[sec] || (out.cards[sec] = []);
    for (const c of inc.cards[sec]) if (!list.some(x => x.id === c.id || (x.unit === c.unit && sameText(x.front, c.front)))) list.push(c);
  }
  for (const id in inc.packs) if (!out.packs[id]) out.packs[id] = inc.packs[id];
  for (const sj in inc.tbs) {
    const list = out.tbs[sj] || (out.tbs[sj] = []);
    for (const t of inc.tbs[sj]) if (!list.some(x => x.number === t.number)) list.push(t);
    list.sort(byNum);
  }
  const hid = new Set(out.hiddenSections);
  for (const id of inc.hiddenSections) if (!cur.packs[id]) hid.add(id);   // 지금 없는 섹션의 숨김만 따라감
  out.hiddenSections = [...hid];
  out.goals = mergeGoals(cur.goals, inc.goals);   // 목표: 같은 항목은 나중에 바꾼 쪽 (지운 표시 포함)
  return out;
}

// 이 기기에 공부 기록이 있는지 (복원·첫 로그인 때 합칠지 정함)
export function hasData(s) {
  const n = o => Object.keys(o || {}).length, arr = o => Object.values(o || {}).some(a => Array.isArray(a) && a.length);
  return !!(s && (n(s.packs) || (s.rounds || []).length || n(s.attempts) || n(s.interp) || n(s.explain) || n(s.intent) || arr(s.wordbook) || arr(s.cards) || n(s.theory) || arr(s.tbs) || countGoals(s.goals)));
}

// 백업 파일인지 (옛 MCQ Lab 백업 포함)
export function looksLikeBackup(d) {
  return isObj(d) && (isObj(d.ui) || Array.isArray(d.rounds) || isObj(d.packs) || isObj(d.attempts));
}

/* ───────── 영어단어장 · 개념 카드 ───────── */
export function sameText(a, b) { return String(a || "").trim().replace(/\s+/g, " ").toLowerCase() === String(b || "").trim().replace(/\s+/g, " ").toLowerCase(); }
export function shuffle(arr) { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

// 줄 앞 글머리(-, •, 1., ①, 가. …) 떼기
const BUL = /^\s*(?:[-*•·▪◦‣○●■□◆◇▶▷★☆※✔✓]+|\d{1,2}[.)]|\(\d{1,2}\)|[①-⑳]|[가나다라마바사아자차카타파하][.)])\s*/;
// 「용어: 설명」 「용어 - 설명」 「용어 | 설명」 「용어 = 설명」 한 줄 → 카드 (용어는 짧게 — 40자·8단어 이하)
export function defSplit(line) {
  const s = String(line || "").replace(BUL, "").trim();
  const m = s.match(/^(.{1,40}?)\s*(?:[:：](?!\d)|\s[-–—=]\s|\s*\|\s*|\t)\s*(.+)$/);
  if (!m) return null;
  const front = m[1].trim(), back = m[2].trim();
  if (!front || !back || /^\/\//.test(back) || /^https?$/i.test(front) || front.split(/\s+/).length > 8 || /^\d+$/.test(front)) return null;
  return { front, back };
}
const QA_Q = /^\s*(?:Q\d*|질문|앞면?)\s*[.:：)]\s*(.*)$/i;
const QA_LINE = /^\s*(?:Q\d*|질문)\s*[.:：)]\s*(.+?)\s+\/\s+(?:A\d*|답|답변)\s*[.:：)]\s*(.+)$/i;     // 「Q. 질문 / A. 답변」 한 줄
// 카드 앞·뒤에 붙은 「Q.」「A.」 머리 떼기 (화면에서 Q. / A. 를 따로 붙여 보여줌)
export const stripQ = t => String(t || "").replace(/^\s*(?:Q\d*|질문)\s*[.:：)]\s*/i, "");
export const stripA = t => String(t || "").replace(/^\s*(?:A\d*|답변?|정답)\s*[.:：)]\s*/i, "");
const QA_A = /^\s*(?:A\d*|답|정답|해답|뒷면?|뒤)\s*[.:：)]\s*(.*)$/i;

// 여러 개 붙여넣기 → 카드. 카드 사이는 빈 줄(또는 ---)
//   「개념 | 설명」 한 줄 = 카드 하나 · 「Q: … / A: …」 · 첫 줄 = 앞면, 다음 줄부터 = 뒷면
export function parseCards(text) {
  const blocks = []; let cur = [];
  for (const raw of String(text || "").replace(/\r/g, "").split("\n")) {
    if (!raw.trim() || /^\s*-{3,}\s*$/.test(raw)) { if (cur.length) blocks.push(cur); cur = []; continue; }
    cur.push(raw.trimEnd());
  }
  if (cur.length) blocks.push(cur);
  const cards = []; let skipped = 0;
  for (const b0 of blocks) {
    const b = [];
    for (const l of b0) { const m = l.match(QA_LINE); if (m) { if (b.length) { cards.push(...parseCards(b.join("\n")).cards.map(c => ({ f: [c.front], b: [c.back] }))); b.length = 0; } cards.push({ f: [m[1].trim()], b: [m[2].trim()] }); } else b.push(l); }
    if (!b.length) continue;
    if (b.some(l => QA_Q.test(l)) && b.some(l => QA_A.test(l))) {
      let c = null;
      for (const l of b) {
        let m;
        if ((m = l.match(QA_Q))) { if (c && c.f.length) cards.push(c); c = { f: m[1] ? [m[1]] : [], b: [], side: "f" }; continue; }
        if (c && (m = l.match(QA_A))) { c.side = "b"; if (m[1]) c.b.push(m[1]); continue; }
        if (c) (c.side === "f" ? c.f : c.b).push(l.trim());
      }
      if (c && c.f.length) cards.push(c);
      continue;
    }
    if (b.every(l => /\||\t/.test(l))) {
      for (const l of b) { const i = l.search(/\||\t/); const f = stripQ(l.slice(0, i).replace(BUL, "")).trim(), bk = stripA(l.slice(i + 1)).trim(); if (f) cards.push({ f: [f], b: bk ? [bk] : [] }); else skipped++; }
      continue;
    }
    if (b.length >= 2) { cards.push({ f: [b[0].replace(BUL, "").trim()], b: b.slice(1).map(l => l.trim()) }); continue; }
    const d = defSplit(b[0]);
    if (d) cards.push({ f: [d.front], b: [d.back] }); else skipped++;
  }
  return { cards: cards.map(c => ({ front: c.f.join("\n").trim(), back: c.b.join("\n").trim() })).filter(c => c.front), skipped };
}

// 이론 노트 → 카드 후보 (사용자가 미리보기에서 골라 만듦)
//   ① Q:/A: 짝 ② 「용어: 설명」 같은 정의 줄 ③ 제목 줄(# · ■ · [제목] · 「제목:」 · 1. 짧은 줄) + 그 아래 내용
function headText(t) {
  let m;
  if ((m = t.match(/^#{1,6}\s+(.+)$/))) return m[1].replace(/[:：]\s*$/, "").trim();
  if ((m = t.match(/^\[(.{1,40})\]$/)) || (m = t.match(/^【(.{1,40})】$/))) return m[1].trim();
  if (defSplit(t)) return null;
  if ((m = t.match(/^[■□◆◇▶▷★☆●○]\s*(.{1,40})$/))) return m[1].replace(/[:：]\s*$/, "").trim();
  if ((m = t.match(/^(?:\d{1,2}[.)]|[①-⑳]|[IVX]{1,4}\.)\s*(.{2,40})$/))) return m[1].replace(/[:：]\s*$/, "").trim();
  if ((m = t.match(/^(.{2,40})[:：]$/))) return m[1].replace(BUL, "").trim();
  return null;
}
export function cardsFromTheory(text) {
  const out = []; let head = null, body = [], qa = null;
  const flush = () => { if (head) { const b = body.join("\n").trim(); if (b) out.push({ front: head, back: b }); } head = null; body = []; };
  const pushQA = () => { if (qa && qa.f.length && qa.b.length) out.push({ front: qa.f.join("\n"), back: qa.b.join("\n") }); qa = null; };
  for (const raw of String(text || "").replace(/\r/g, "").split("\n")) {
    const t = raw.trim(); let m;
    if ((m = t.match(QA_Q))) { pushQA(); flush(); qa = { f: m[1] ? [m[1]] : [], b: [], side: "f" }; continue; }
    if (qa) {
      if ((m = t.match(QA_A))) { qa.side = "b"; if (m[1]) qa.b.push(m[1]); continue; }
      if (!t) { if (qa.side === "b" && qa.b.length) pushQA(); continue; }
      if (qa.side === "b" && headText(t)) pushQA();
      else { (qa.side === "f" ? qa.f : qa.b).push(t); continue; }
    }
    if (!t) continue;
    const h = headText(t);
    if (h) { flush(); head = h; continue; }
    const d = defSplit(t);
    if (d) out.push(d);
    if (head) body.push(t);                       // 제목 카드 뒷면에는 정의 줄도 같이
  }
  pushQA(); flush();
  const seen = []; return out.filter(c => { if (seen.some(x => sameText(x, c.front))) return false; seen.push(c.front); return true; });
}

// 개념 칸의 「용어 | 설명」 줄 → 개념 카드 (| 가 있는 줄만 — 설명 문장은 카드로 안 만듦)
export function cardLines(text) {
  const out = [];
  for (const raw of String(text || "").split(/\r?\n/)) {
    const i = raw.indexOf("|"); if (i < 0) continue;
    const front = stripQ(raw.slice(0, i).replace(BUL, "")).trim(), back = stripA(raw.slice(i + 1)).trim();
    if (front && !out.some(c => sameText(c.front, front))) out.push({ front, back });
  }
  return out;
}


/* ═════════ 붙여넣기 등록 (문제 등록 · 학습자료 통합 등록) ═════════
   한 칸에 붙여넣은 글(또는 JSON)을 문제번호마다 나눠서:
     문제 원문(번호 · MCQ ID · 지문 · 보기 A~E · 정답) + 전체해석 · 직독직해 · 암기단어 · 개념 · 출제의도 · 플래시카드
   planRegistration 으로 미리보기(새 문제 / 같은 번호 유지·수정 / 변경 없음 / 오류 · 중복 단어·카드) → applyRegistration 으로 넣기
   회독·풀이 기록(attempts·retry)은 건드리지 않음 · 문제는 추가만 (같은 번호는 「수정」을 고를 때만 바꿈) */
const STUDY_SECS = [
  { re: /^\s*(?:문제\s*원문|원문|문제|지문|question|stem)\s*(?:[:：]\s*([\s\S]*))?$/i, key: "stem" },
  { re: /^\s*(?:보기|선택지|options?|choices?)\s*(?:[:：]\s*([\s\S]*))?$/i, key: "choices" },
  { re: /^\s*(?:플래시\s*카드|플래쉬\s*카드|개념\s*카드|flash\s*cards?|카드)\s*(?:[:：]\s*([\s\S]*))?$/i, key: "cards" },
  ...BULK_SECS,
];
const NOTE_KEYS = ["full", "literal", "words", "explain", "intent", "cards"];
const ANS_ANY = /^\s*(?:정답|답|answer|correct\s*answer|ans)\s*[:：]?\s*\(?([A-Ea-e])\)?(?=$|[\s.,)\]:：])/i;
const ANS_NOTE = /^\s*정답\s*[:：]\s*\(?([A-Ea-e])\)?(?=$|[\s.,)\]:：])/;
const CHOICE = /^\s*\(?([A-Ea-e])\s*[.)．]\s*(.+)$/;
const SRC = /^\s*(?:출처|source)\s*[:：]\s*(.+)$/i;
const HEAD_INLINE = /^\s*\[?([A-Za-z]{1,4}\s*\d{0,2}\s*-\s*\d{1,3})\]?\s*[.):]\s+(?:(MCQ-\S+)\s+)?(.{12,})$/i;   // 「T2-11. Which …」 한 줄

export function parseStudyText(text) {
  const map = new Map(); let cur = null, mode = null;
  const open = h => {
    const key = h.qid ? "q:" + normQid(h.qid) : "n:" + h.n;
    if (map.has(key)) { cur = map.get(key); cur.dup = true; }
    else { cur = { key, qid: h.qid ? normQid(h.qid) : "", pre: h.pre || "", n: h.n, mcqId: "", pre0: [], stemLines: [], options: {}, answer: "", source: "", f: {}, last: null, dup: false }; map.set(key, cur); }
    if (h.mcq) cur.mcqId = h.mcq; mode = null;
  };
  const push = (k, v) => { cur.f[k] = (cur.f[k] != null ? cur.f[k] + "\n" : "") + v; };
  for (const raw0 of String(text || "").replace(/\r/g, "").split("\n")) {
    if (/^\s*```/.test(raw0)) continue;                                              // 코드 블록 표시
    const raw = raw0.replace(/\*\*/g, "").replace(/^\s*#{1,6}\s+/, ""), t = raw.trim();   // GPT 굵은 글씨·제목 표시
    const h = isQHeader(raw);
    if (h) { open(h); continue; }
    let m;
    if ((m = raw.match(HEAD_INLINE)) && !CHOICE.test(raw)) { const hh = isQHeader(m[1]); if (hh) { open(Object.assign(hh, { mcq: m[2] ? m[2].toUpperCase() : "" })); cur.stemLines.push(m[3].trim()); mode = "stem"; continue; } }
    if (!cur) continue;
    if ((m = raw.match(SRC))) { cur.source = m[1].trim(); continue; }
    let hit = false;
    for (const sct of STUDY_SECS) if ((m = raw.match(sct.re))) {
      mode = sct.key; hit = true;
      if (m[1] && m[1].trim()) { if (mode === "stem") cur.stemLines.push(m[1].trim()); else if (mode !== "choices") push(mode, m[1].trim()); }
      break;
    }
    if (hit) continue;
    const qmode = mode === null || mode === "stem" || mode === "choices";
    if ((m = t.match(qmode ? ANS_ANY : ANS_NOTE))) { cur.answer = m[1].toUpperCase(); if (qmode) mode = "after"; continue; }
    if (qmode && (m = raw.match(CHOICE))) { const L = m[1].toUpperCase(); cur.options[L] = m[2].trim(); cur.last = L; mode = "choices"; continue; }
    if (!t) { if (mode && NOTE_KEYS.includes(mode) && cur.f[mode]) push(mode, ""); else if (mode === "stem" && cur.stemLines.length) cur.stemLines.push(""); continue; }
    if (mode === null) { cur.pre0.push(t); continue; }                            // 나중에: 보기가 있으면 지문, 없으면 개념
    if (mode === "stem") { cur.stemLines.push(t); continue; }
    if (mode === "choices") { if (cur.last) cur.options[cur.last] += " " + t; continue; }
    if (mode === "after") { push("explain", raw); continue; }                       // 정답 뒤 소제목 없는 글 → 개념
    push(mode, raw);
  }
  return [...map.values()].map(e => {
    const hasOpt = Object.keys(e.options).length > 0;
    const stem = (hasOpt || e.stemLines.length ? [...e.pre0, ...e.stemLines] : e.stemLines).join("\n").replace(/\n{3,}/g, "\n\n").trim();
    const f = {}; for (const k in e.f) { const v = e.f[k].replace(/\n{3,}/g, "\n\n").trim(); if (v) f[k] = v; }
    if (!hasOpt && !e.stemLines.length && e.pre0.length) f.explain = [e.pre0.join("\n"), f.explain].filter(Boolean).join("\n");   // 예전 형식: 번호 아래 소제목 없는 글 = 개념
    return { key: e.key, qid: e.qid, pre: e.pre, n: e.n, mcqId: e.mcqId, stem, options: e.options, answer: e.answer, source: e.source, f, dup: e.dup,
      hasQ: !!(stem || hasOpt || e.answer) };
  });
}
// JSON 문제 데이터 → 같은 모양 (형식 A 배열 · 형식 B { section, label, chapters, questions })
export function jsonEntries(text) {
  const { pack, problems } = parseDataJSON(text);
  const entries = pack.questions.filter(q => q && typeof q === "object").map(q => {
    const num = String(q.number || q.qid || ""), h = isQHeader(num);
    const opt = q.options || q.choices || {}, options = {};
    for (const L of ["A", "B", "C", "D", "E"]) if (opt[L] != null && String(opt[L]).trim()) options[L] = String(opt[L]).trim();
    return { key: "q:" + normQid(num), qid: normQid(num), pre: h ? h.pre : "", n: h ? h.n : 0, mcqId: String(q.id || q.code || ""), source: q.source || "",
      stem: String(q.question != null ? q.question : (q.stem || "")).trim(), options, answer: String(q.answer || "").trim().toUpperCase(),
      status: q.status === "REVIEW_REQUIRED" ? "REVIEW_REQUIRED" : "", chapter: q.chapter, f: {}, dup: false, hasQ: true };
  });
  return { entries, meta: { section: pack.section || "", label: pack.label || "", chapters: pack.chapters || null }, problems };
}
export function looksLikeJSON(text) { return /^\s*[[{]/.test(String(text || "")); }

const SEC_PRE = { TCP: "T", REG: "R", AUD: "A", FAR: "F" };
const sameQ = (raw, e) => String(raw.question != null ? raw.question : raw.stem || "").trim() === e.stem
  && ["A", "B", "C", "D", "E"].every(L => String(((raw.options || raw.choices || {})[L]) || "").trim() === String(e.options[L] || "").trim())
  && String(raw.answer || "").trim().toUpperCase() === e.answer;

// o: { subj, curSec, secOverride, sameMode: keep|update, noteMode: fill|over, useNotes, words, cards, conceptCards, cardUnit, meta }
export function planRegistration(store, entries, o) {
  const opt = Object.assign({ sameMode: "keep", noteMode: "fill", useNotes: true, words: true, cards: true, conceptCards: true, cardUnit: 1 }, o || {});
  const index = new Map();                                                           // 문제번호 → { sec, raw }
  for (const sec in store.packs) for (const raw of (store.packs[sec].questions || [])) if (raw && (raw.number || raw.qid)) index.set(normQid(raw.number || raw.qid), { sec, raw });
  const seenW = {}, seenC = {}, items = [], batch = new Set();
  const wordSet = sec => seenW[sec] || (seenW[sec] = new Set((store.wordbook[sec] || []).map(w => String(w.term || "").toLowerCase())));
  const cardSet = sec => seenC[sec] || (seenC[sec] = new Set((store.cards[sec] || []).filter(c => c.unit === opt.cardUnit).map(c => String(c.front || "").trim().replace(/\s+/g, " ").toLowerCase())));
  const curPre = () => {
    const raws = (store.packs[opt.curSec] && store.packs[opt.curSec].questions) || [];
    const m = raws.map(r => String(r.number || r.qid || "").match(/^([A-Za-z]+\d*)-/)).find(Boolean);
    if (m) return m[1].toUpperCase();
    const s = String(opt.curSec || "").match(/^(TCP|REG|AUD|FAR)(\d{1,2})$/); return s ? SEC_PRE[s[1]] + s[2] : "";
  };
  for (const e of entries) {
    const it = { key: e.key, qid: e.qid, sec: "", status: "", errors: [], warns: [], parts: [], words: [], cards: [], raw: null, notes: null };
    if (e.dup) it.warns.push("같은 번호가 두 번 나와서 하나로 합쳤어요");
    // 1) 어느 문제인지
    let found = e.qid ? index.get(e.qid) : null;
    if (!e.qid) {
      const byN = Object.values((store.packs[opt.curSec] || {}).questions || []).find(r => { const h = isQHeader(String(r.number || r.qid || "")); return h && h.n === e.n; });
      if (byN) { found = { sec: opt.curSec, raw: byN }; it.qid = normQid(byN.number || byN.qid); }
      else { const p = curPre(); if (p) it.qid = p + "-" + e.n; else it.errors.push("번호만 있어요 — 「T2-11」처럼 번호 전체로 써 주세요"); }
    }
    if (!it.qid) it.qid = String(e.n);
    if (batch.has(it.qid)) { it.errors.push("같은 번호가 이 붙여넣기 안에 또 있어요 — 앞의 것만 넣어요"); it.status = "error"; items.push(it); continue; }
    batch.add(it.qid);
    if (found) it.sec = found.sec;
    else {
      it.sec = opt.secOverride ? String(opt.secOverride).trim().toUpperCase().replace(/\s+/g, "") : (!e.qid && opt.curSec) ? opt.curSec : deriveSectionId([{ number: it.qid }], (opt.meta && opt.meta.section) || "", opt.subj);
      if (!subjectFromId(it.sec) && !(store.packs[it.sec] && store.packs[it.sec].subject)) it.warns.push(`섹션 이름을 알아보지 못해 「${it.sec}」(${opt.subj})로 넣어요`);
    }
    // 2) 문제 원문
    const hasOpt = Object.keys(e.options).length;
    if (e.hasQ) {
      const raw = { number: it.qid, id: e.mcqId || (found && found.raw.id) || "", source: e.source || (found && found.raw.source) || "", question: e.stem, options: Object.assign({}, e.options), answer: e.answer };
      if (e.answer && !e.options[e.answer] && hasOpt) it.warns.push(`정답 ${e.answer}가 보기에 없어요`);
      if (found) {
        if (sameQ(found.raw, e)) it.status = "same";
        else if (!e.stem || hasOpt < 2) { it.status = "keep"; it.warns.push("문제 원문이 덜 들어와서 기존 문제를 그대로 둬요"); }
        else if (opt.sameMode === "update") { it.status = "update"; raw.status = e.answer ? "OK" : "REVIEW_REQUIRED"; it.raw = raw; }
        else { it.status = "keep"; it.warns.push("이미 있는 번호예요 — 기존 문제를 그대로 둬요 (바꾸려면 「새 내용으로 수정」)"); }
      } else {
        if (!hasOpt) it.errors.push("보기(A~D)가 없어요");
        else if (hasOpt < 4) it.warns.push(`보기가 ${hasOpt}개예요`);
        if (!e.stem) it.warns.push("지문이 비어 있어요");
        if (!e.answer) it.warns.push("정답이 없어서 「검토 필요」로 넣어요 (출제에서 빠짐)");
        raw.status = e.status || (e.answer ? "OK" : "REVIEW_REQUIRED");
        if (e.chapter != null) raw.chapter = e.chapter;
        if (!it.errors.length) { it.status = "new"; it.raw = raw; }
      }
      if (it.raw || it.status === "same") it.parts.push(`지문·보기 ${hasOpt}개${e.answer ? " · 정답 " + e.answer : ""}`);
    } else if (found) it.status = "notes";
    else it.errors.push("이 번호 문제가 없어요 — 문제 원문(지문·보기·정답)을 같이 넣거나 먼저 「문제 등록」을 하세요");
    // 3) 해석·개념·출제의도 · 단어 · 카드
    if (opt.useNotes && !it.errors.length) {
      const f = e.f, n = { full: f.full, literal: f.literal, words: f.words, explain: f.explain, intent: f.intent };
      it.notes = n;
      if (f.full) it.parts.push("전체해석"); if (f.literal) it.parts.push("직독직해"); if (f.explain) it.parts.push("개념"); if (f.intent) it.parts.push("출제의도");
      if (opt.words && f.words) {
        const ws = wordSet(it.sec); let dup = 0;
        for (const w of parseWords(f.words)) { const k = w.term.toLowerCase(); if (ws.has(k)) { dup++; continue; } ws.add(k); it.words.push(Object.assign({ q: it.qid }, w)); }
        it.parts.push(`단어 ${it.words.length}${dup ? ` (중복 ${dup} 뺌)` : ""}`);
      } else if (f.words) it.parts.push(`단어 ${parseWords(f.words).length} (단어 탭)`);
      const src = f.cards ? parseCards(f.cards).cards : (opt.conceptCards && f.explain ? cardLines(f.explain) : []);
      if (opt.cards && src.length) {
        const cs = cardSet(it.sec); let dup = 0;
        for (const c of src) { const k = c.front.trim().replace(/\s+/g, " ").toLowerCase(); if (cs.has(k)) { dup++; continue; } cs.add(k); it.cards.push(Object.assign({ q: it.qid }, c)); }
        it.parts.push(`카드 ${it.cards.length}${dup ? ` (중복 ${dup} 뺌)` : ""}`);
      }
      if (!e.hasQ && !it.parts.length) it.warns.push("넣을 내용이 없어요");
    }
    if (it.errors.length) it.status = "error";
    items.push(it);
  }
  const cnt = k => items.filter(i => i.status === k).length;
  const counts = { new: cnt("new"), update: cnt("update"), keep: cnt("keep"), same: cnt("same"), notes: cnt("notes"), error: cnt("error"),
    words: items.reduce((t, i) => t + i.words.length, 0), cards: items.reduce((t, i) => t + i.cards.length, 0) };
  counts.usable = items.filter(i => i.status !== "error" && (i.raw || i.words.length || i.cards.length || (i.notes && Object.values(i.notes).some(Boolean)))).length;
  return { items, counts };
}

// 미리보기 그대로 넣기 — 문제는 추가/고르면 수정, 해석·개념·출제의도는 빈 칸만(또는 덮어쓰기), 단어·카드는 겹치면 건너뜀
export function applyRegistration(store, plan, o) {
  const opt = Object.assign({ noteMode: "fill", cardUnit: 1, subj: "TCP", meta: null }, o || {});
  const done = { new: 0, update: 0, notes: 0, words: 0, cards: 0, secs: [] };
  const at = Date.now();
  for (const it of plan.items) {
    if (it.status === "error") continue;
    if (it.raw && it.status === "new") {
      let pack = store.packs[it.sec];
      if (!pack) {
        pack = store.packs[it.sec] = { label: (SECTION_META[it.sec] && SECTION_META[it.sec].label) || (opt.meta && opt.meta.label) || it.sec, subject: subjectFromId(it.sec) || opt.subj, questions: [] };
        if (opt.meta && opt.meta.chapters && opt.meta.chapters.length) pack.chapters = opt.meta.chapters;
      }
      pack.questions.push(it.raw); done.new++;
      store.hiddenSections = (store.hiddenSections || []).filter(x => x !== it.sec);
      if (!done.secs.includes(it.sec)) done.secs.push(it.sec);
    } else if (it.raw && it.status === "update") {
      const arr = store.packs[it.sec].questions, i = arr.findIndex(r => normQid(r.number || r.qid) === it.qid);
      if (i >= 0) { arr[i] = Object.assign({}, arr[i], it.raw, { options: it.raw.options }); delete arr[i].choices; delete arr[i].stem; done.update++; }
    }
    if (it.notes) {
      const id = it.qid, n = it.notes, over = opt.noteMode === "over"; let touched = false;
      const ip = Object.assign({ full: "", literal: "", words: "" }, store.interp[id] || {});
      for (const k of ["full", "literal", "words"]) if (n[k] && (over || !ip[k])) { ip[k] = n[k]; touched = true; }
      if (touched) store.interp[id] = ip;
      for (const k of ["explain", "intent"]) if (n[k] && (over || !store[k][id])) { store[k][id] = n[k]; touched = true; }
      if (touched) done.notes++;
    }
    if (it.words.length) { const list = store.wordbook[it.sec] || (store.wordbook[it.sec] = []); for (const w of it.words) { if (list.some(x => String(x.term).toLowerCase() === w.term.toLowerCase())) continue; list.push({ id: newId("w"), term: w.term, meaning: w.mean || "", done: false, at, q: w.q }); done.words++; } }
    if (it.cards.length) { const list = store.cards[it.sec] || (store.cards[it.sec] = []); for (const c of it.cards) { if (list.some(x => x.unit === opt.cardUnit && sameText(x.front, c.front))) continue; list.push({ id: newId("c"), unit: opt.cardUnit, front: c.front, back: c.back || "", known: false, seen: 0, at, q: c.q }); done.cards++; } }
  }
  return done;
}
