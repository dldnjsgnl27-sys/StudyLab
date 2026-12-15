// node --test tests/*.test.mjs  — 문제·기록 규칙 시험 (web/mcq-core.js)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as C from "../web/mcq-core.js";

const fx = n => new URL("./fixtures/" + n, import.meta.url);
const oldBackup = () => JSON.parse(readFileSync(fx("old-mcqlab-backup.json"), "utf8"));

test("섹션 이름: 문제번호 앞부분으로 과목·섹션", () => {
  assert.equal(C.deriveSectionId([{ number: "T2-1" }]), "TCP2");
  assert.equal(C.deriveSectionId([{ number: "A1-5" }]), "AUD1");
  assert.equal(C.deriveSectionId([{ number: "R3-1" }]), "REG3");
  assert.equal(C.deriveSectionId([{ number: "F1-9" }]), "FAR1");
  assert.equal(C.deriveSectionId([{ number: "AUD3-7" }]), "AUD3");
  assert.equal(C.deriveSectionId([{ number: "T2-1" }], " tcp5 "), "TCP5");             // 직접 쓴 섹션이 우선
  assert.equal(C.deriveSectionId([{ number: "X9-1" }], "", "REG"), "REG-X9");          // 모르는 앞부분 → 지금 과목
  assert.equal(C.subjectFromId("AUD3"), "AUD");
  assert.equal(C.sectionFromPrefix("t02"), "TCP2");
});

test("옛 MCQ Lab 백업 → 새 모양 (자료 빠짐 없음)", () => {
  const s = C.migrate(oldBackup());
  assert.equal(s.app, "studylab"); assert.equal(s.version, 2);
  assert.equal(s.ui.subj, "TCP"); assert.equal(s.ui.sec.TCP, "TCP2");
  assert.equal(s.ui.round.TCP2, "r1700000000000"); assert.equal(s.ui.q.TCP2, "T2-2"); assert.equal(s.ui.filter, "wrong");
  assert.equal(s.rounds.length, 2);
  assert.equal(Object.keys(s.attempts).length, 2);
  assert.equal(s.retry["r1700000000000::T2-2"].correct, false);
  assert.equal(s.packs.TCP2.subject, "TCP");
  assert.deepEqual(s.tbs.TCP.map(t => t.number), ["TBS-1"]);                           // 배열 → 과목별
  assert.equal(s.wordbook.TCP2.length, 2);                                               // 단원 합치고 같은 단어 하나로
  assert.equal(s.wordbook.TCP2.find(w => w.term === "authoritative").meaning, "권위 있는");
  assert.equal(s.theory["TCP2::u1"], "옛 이론 (섹션 키)"); assert.equal(s.theory["TCP2::u3"], "단원3 이론");
  assert.deepEqual(s.hiddenSections, ["TCP6"]);
  assert.deepEqual(C.migrate(s), s);                                                     // 두 번 돌려도 같음
});

test("섹션 목록: 검토 필요 문제는 출제에서 빠짐 · 숨긴 섹션", () => {
  const s = C.migrate(oldBackup()), banks = C.buildBanks(s);
  const list = C.sectionsOf(s, banks, "TCP");
  assert.deepEqual(list.map(x => x.id), ["TCP1", "TCP2", "TCP3", "TCP4", "TCP5"]);
  const t2 = list.find(x => x.id === "TCP2");
  assert.equal(t2.total, 2); assert.equal(t2.review, 1); assert.equal(t2.ready, true);
  assert.equal(C.sectionsOf(s, banks, "TCP", { withHidden: true }).find(x => x.id === "TCP6").hidden, true);
  assert.deepEqual(C.sectionsOf(s, banks, "AUD"), []);
});

test("성적: 회독별 정답률·시간", () => {
  const s = C.migrate(oldBackup()), banks = C.buildBanks(s);
  const live = banks.TCP2.filter(q => !C.isReview(q));
  const r = C.roundStats(s, live, "r1700000000000");
  assert.deepEqual([r.solved, r.correct, r.wrong, r.acc, r.total], [2, 1, 1, 50, 2]);
  assert.equal(C.fmtTime(r.timeMs), "1m 43s");
  assert.equal(C.nextRoundName([{ name: "1회독" }, { name: "3회독" }]), "4회독");
});

test("복원 합치기: 지금 기록은 그대로, 백업에만 있는 것만 더함", () => {
  const inc = C.migrate(oldBackup());
  const cur = C.freshStore();
  cur.rounds.push({ id: "rNEW", section: "TCP2", name: "2회독", createdAt: 5 });
  cur.attempts["rNEW::T2-1"] = { picked: "A", correct: false, timeMs: 1, at: 9 };
  cur.explain["T2-1"] = "새 해설";
  cur.interp["T2-1"] = { full: "", literal: "새 직독", words: "" };
  cur.packs.AUD1 = { subject: "AUD", questions: [{ number: "A1-1", options: { A: 1, B: 2, C: 3, D: 4 }, answer: "A" }] };
  const m = C.mergeStores(cur, inc);
  assert.equal(m.rounds.length, 3);
  assert.equal(Object.keys(m.attempts).length, 3);
  assert.equal(m.explain["T2-1"], "새 해설");                                            // 지금 것 우선
  assert.deepEqual(m.interp["T2-1"], { full: "옛 해석", literal: "새 직독", words: "authoritative | 권위 있는" });
  assert.ok(m.packs.AUD1 && m.packs.TCP2);
  assert.equal(cur.rounds.length, 1);                                                    // 원본은 안 바뀜
});

test("Word(.docx) 읽기 → 문제", async () => {
  const xml = await C.readDocxXml(readFileSync(fx("mcq.docx")));
  const text = C.docxXmlToText(xml);
  assert.ok(text.includes("T2-1. MCQ-04752"));
  assert.ok(!text.startsWith("\t"), "탭 위치 설정은 글자가 아님");
  assert.ok(text.includes("& when?"));
  const { questions } = C.parseMcqText(text);
  assert.equal(questions.length, 2);
  assert.deepEqual([questions[0].number, questions[0].id, questions[0].answer, questions[0].options.A], ["T2-1", "MCQ-04752", "C", "Form 1040"]);
  assert.equal(questions[0].status, "OK");
  assert.equal(questions[1].status, "REVIEW_REQUIRED");                                 // 정답 없음
  assert.equal(questions[1].question, "Line one\nline two");
  await assert.rejects(C.readDocxXml(new Uint8Array([1, 2, 3])), /not-zip/);
});

test("해석·해설 일괄: 번호 전체(T2-1)·숫자만(2번) 모두", async () => {
  const text = C.docxXmlToText(await C.readDocxXml(readFileSync(fx("bulk.docx"))));
  const ents = C.parseBulk(text);
  assert.equal(ents.length, 2);
  const e1 = ents[0];
  assert.equal(e1.qid, "T2-1");
  assert.equal(e1.f.full, "C 법인은 1120을 낸다");
  assert.equal(e1.f.explain, "1120이 법인 신고서");
  assert.deepEqual(C.parseWords(e1.f.words), [{ term: "authoritative", mean: "권위 있는" }]);
  assert.equal(ents[1].n, 2); assert.equal(ents[1].qid, ""); assert.equal(ents[1].f.explain, "숫자만 쓴 번호의 해설");
  // 문제 찾기
  const s = C.migrate(oldBackup()), banks = C.buildBanks(s);
  assert.equal(C.bulkTarget(e1, banks, "TCP1").qid, "T2-1");                             // 다른 섹션을 보고 있어도 번호 전체로 찾음
  assert.equal(C.bulkTarget(ents[1], banks, "TCP2").qid, "T2-2");                        // 숫자만 → 지금 섹션
  assert.equal(C.bulkTarget(ents[1], banks, "TCP1"), null);
  assert.equal(C.bulkTarget(C.isQHeader("T2-9"), banks, "TCP2"), null);                   // 없는 번호는 건너뜀
});

test("머리줄 알아보기", () => {
  for (const s of ["T2-1", "[A1-37]", " 1 ", "1.", "1번", "#1", "Q1", "문제 1", "T2-1. MCQ-04752", "AUD3 - 7"]) assert.ok(C.isQHeader(s), s);
  for (const s of ["A. 보기", "전체해석: …", "1120이 법인 신고서", "2023년", ""]) assert.equal(C.isQHeader(s), null, s);
});

test("TBS 채점·합치기", () => {
  assert.equal(C.tbsGrade({ answer: 21000, tolerance: 0 }, "numeric", "$21,000"), true);
  assert.equal(C.tbsGrade({ answer: 21000, tolerance: 5 }, "numeric", "20,996"), true);
  assert.equal(C.tbsGrade({ answer: 21000 }, "numeric", "20000"), false);
  assert.equal(C.tbsGrade({ answer: "Form 1120" }, "dropdown", " form 1120 "), true);
  assert.equal(C.tbsGrade({ answer: "x" }, "text", ""), null);
  const r1 = C.tbsMerge([], [{ number: "T-10" }, { number: "T-2" }]);
  assert.deepEqual(r1.list.map(x => x.number), ["T-2", "T-10"]);
  const r2 = C.tbsMerge(r1.list, [{ number: "T-2", title: "새" }, { number: "T-3" }]);
  assert.deepEqual([r2.added, r2.upd, r2.list.find(x => x.number === "T-2").title], [1, 1, "새"]);
});

test("문제 JSON 검사", () => {
  const { pack, problems } = C.parseDataJSON(JSON.stringify([{ number: "T1-1", options: { A: 1, B: 2, C: 3, D: 4 }, answer: "b" }, { options: {} }]));
  assert.equal(pack.questions.length, 2);
  assert.deepEqual(problems, ["#2 number 없음"]);
  assert.throws(() => C.parseDataJSON("{}"), /형식이 아니에요/);
  assert.equal(C.normQ({ number: "T1-1", answer: " b " }, "TCP1").answer, "B");
});

test("출제의도: 일괄 가져오기·합치기·옮기기", () => {
  const ents = C.parseBulk("T2-1\n해설: 근거\n출제의도: 1120과 1120-S 구분\n의도\n둘째 줄");
  assert.equal(ents[0].f.intent, "1120과 1120-S 구분\n둘째 줄");
  const cur = C.freshStore(); cur.intent["T2-1"] = "지금 것";
  const inc = C.migrate({ app: "studylab", version: 2, intent: { "T2-1": "백업", "T2-2": "백업2" } });
  const m = C.mergeStores(cur, inc);
  assert.deepEqual(m.intent, { "T2-1": "지금 것", "T2-2": "백업2" });
  assert.deepEqual(C.migrate(oldBackup()).intent, {});                                   // 옛 백업엔 없음 → 빈 칸
});

test("개념 카드: 붙여넣기 형식", () => {
  const r = C.parseCards("Basis | 기준 금액\nFMV | 공정시장가액\n\nQ: 질문?\n둘째 줄\nA: 답\n둘째 답\n---\n앞면 개념\n뒷면 1\n뒷면 2\n\n- Rate: 21%\n\n외로운 줄");
  assert.deepEqual(r.cards, [
    { front: "Basis", back: "기준 금액" }, { front: "FMV", back: "공정시장가액" },
    { front: "질문?\n둘째 줄", back: "답\n둘째 답" }, { front: "앞면 개념", back: "뒷면 1\n뒷면 2" }, { front: "Rate", back: "21%" }]);
  assert.equal(r.skipped, 1);
});

test("개념 카드: 이론 노트에서 후보 찾기", () => {
  const note = "## 기본 개념\n- Basis: 손익 계산의 기준 금액\n- FMV = 공정시장가액\n설명 문장\n\n■ 감가상각\n정액법은 매년 같다\n\nQ: 법인세율은?\nA: 21%\n\n1. 신고기한\n3월 15일\nhttps://irs.gov 참고\n10:30 회의\n[빈 제목]";
  const c = C.cardsFromTheory(note);
  assert.deepEqual(c.map(x => x.front), ["Basis", "FMV", "기본 개념", "감가상각", "법인세율은?", "신고기한"]);
  assert.equal(c[2].back, "- Basis: 손익 계산의 기준 금액\n- FMV = 공정시장가액\n설명 문장");
  assert.equal(c[5].back, "3월 15일\nhttps://irs.gov 참고\n10:30 회의");                   // 주소·시각은 정의로 안 자름
  assert.deepEqual(C.cardsFromTheory("Basis: a\nbasis: b"), [{ front: "Basis", back: "a" }]); // 같은 앞면은 하나
  assert.equal(C.defSplit("10:30 회의"), null);
  assert.equal(C.defSplit("이것은 아주 긴 문장이라서 용어로 보기 어렵고 설명도 길게 이어지는 줄입니다: 끝"), null);
});

test("개념 카드: 옮기기·합치기", () => {
  const s = C.migrate({ app: "studylab", version: 2, cards: { TCP1: [{ front: "A", back: "a", unit: 9 }, { front: " " }, "x"] } });
  assert.equal(s.cards.TCP1.length, 1);
  assert.equal(s.cards.TCP1[0].unit, 1); assert.ok(s.cards.TCP1[0].id); assert.equal(s.cards.TCP1[0].known, false);
  assert.deepEqual(C.migrate(s), s);
  const inc = C.migrate({ app: "studylab", version: 2, cards: { TCP1: [{ id: "x1", front: "a ", back: "다른", unit: 1 }, { id: "x2", front: "B", unit: 2 }] } });
  const m = C.mergeStores(s, inc);
  assert.deepEqual(m.cards.TCP1.map(c => c.front), ["A", "B"]);                           // 같은 단원·같은 앞면은 지금 것
});

test("GPT 업로드 형식: 개념(예전 해설)·단어·카드 줄 · 굵은 글씨·코드 블록 무시", () => {
  const text = readFileSync(fx("gpt-upload-sample.txt"), "utf8");
  const ents = C.parseBulk(text);
  assert.deepEqual(ents.map(e => e.qid), ["T2-1", "T2-2"]);
  const [a, b] = ents;
  assert.ok(a.f.literal.startsWith("Which form / 어느 양식을") && a.f.literal.split("\n").length === 3);
  assert.deepEqual(C.parseWords(a.f.words).map(w => w.term), ["file", "federal income tax return", "annual"]);
  assert.deepEqual(C.cardLines(a.f.explain), [
    { front: "C corporation", back: "Form 1120으로 연방 소득세 신고, 법인세율 21%" },
    { front: "S corporation", back: "Form 1120-S로 신고하는 통과 과세 법인" }]);
  assert.equal(a.f.intent, "사업체 종류별 신고 양식 구분 — 1120과 1120-S를 헷갈리게 하는 함정");
  assert.equal(b.f.full, "파트너십이 내는 신고서는?");
  assert.deepEqual(C.parseWords(b.f.words).map(w => [w.term, w.mean]), [["partnership", "파트너십(조합)"], ["file", "제출하다"]]);   // 글머리(-) 뗌
  assert.deepEqual(C.cardLines(b.f.explain).map(c => c.front), ["Partnership"]);           // 글머리(1.) 떼고 · 설명 문장은 카드 아님
  assert.ok(b.f.explain.includes("Schedule K-1"));
  assert.equal(b.f.intent, "통과 과세(pass-through) 이해");
  assert.equal(C.parseBulk("T2-1\n해설: 예전 이름")[0].f.explain, "예전 이름");               // 예전 「해설:」도 개념으로
});

/* ── 붙여넣기 등록 ── */
const uni = () => readFileSync(fx("unified-sample.txt"), "utf8");
function regStore() {
  const s = C.migrate(oldBackup());                                             // TCP2: T2-1, T2-2, T2-3(검토) + 회독·풀이 기록
  s.wordbook.TCP2 = [{ id: "w1", term: "file", meaning: "제출", done: true, at: 1 }];
  s.cards.TCP2 = [{ id: "c1", unit: 1, front: "S corporation 신고 양식", back: "1120-S", known: true, seen: 1, at: 1 }];
  return s;
}
test("통합 붙여넣기 읽기: 번호·MCQ ID·지문·보기·정답 + 해석·직독직해·단어·개념·출제의도·플래시카드", () => {
  const es = C.parseStudyText(uni());
  assert.deepEqual(es.map(e => [e.qid, e.mcqId, Object.keys(e.options).join(""), e.answer]), [["T2-11", "MCQ-04752", "ABCD", "C"], ["T2-12", "", "ABCD", "A"], ["T2-13", "", "ABCD", "D"]]);
  assert.equal(es[0].stem, "Which form does a C corporation use to file its annual federal income tax return?");
  assert.equal(es[0].options.D, "Form 1120-S");
  assert.ok(es[0].f.full.includes("A. 1040"));                                    // 해석 안의 「A.」는 보기가 아님
  assert.equal(es[0].f.literal.split("\n").length, 2);
  assert.deepEqual(C.parseCards(es[0].f.cards).cards.map(c => c.front), ["C corporation 신고 양식", "S corporation 신고 양식"]);
  assert.equal(es[1].stem, "Which entity files Form 1065?");                      // 「문제:」 없이 번호 바로 아래 지문
  assert.ok(es[1].f.explain.includes("Answer A is the only"));                    // 개념 안의 「Answer A」는 정답으로 안 읽음
  assert.equal(es[1].answer, "A");
  assert.ok(es[2].stem.startsWith("Which of the following is NOT"));            // 번호와 지문이 한 줄
  const word = C.parseStudyText(readFileSync(fx("gpt-upload-sample.txt"), "utf8"));   // 예전 해석·개념만 형식도 그대로
  assert.deepEqual(word.map(e => [e.qid, e.hasQ]), [["T2-1", false], ["T2-2", false]]);
  const mcq = C.parseStudyText("T2-1. MCQ-04752\n문제 지문 …\nA. 보기 A\nB. 보기 B\nC. 보기 C\nD. 보기 D\n정답: B\n\nT2-2\n지문2\nA. a\nB. b\nC. c\nD. d\n정답:");
  assert.deepEqual(mcq.map(e => [e.qid, e.stem, e.answer]), [["T2-1", "문제 지문 …", "B"], ["T2-2", "지문2", ""]]);
});

test("등록 미리보기: 새 문제만 추가 · 같은 번호는 유지/수정 · 단어·카드 중복 빼기 · 없는 번호 오류", () => {
  const s = regStore();
  const text = uni() + "\n\nT2-1\n지문 바뀜\nA. a\nB. b\nC. c\nD. d\n정답: B\n\nT2-2\n전체해석: 2번 해석\n\nT9-1\n개념: 없는 문제";
  const es = C.parseStudyText(text);
  const keep = C.planRegistration(s, es, { subj: "TCP", curSec: "TCP2", cardUnit: 1 });
  const by = q => keep.items.find(i => i.qid === q);
  assert.deepEqual(["T2-11", "T2-12", "T2-13", "T2-1", "T2-2", "T9-1"].map(q => by(q).status), ["new", "new", "new", "keep", "notes", "error"]);
  assert.equal(by("T2-11").sec, "TCP2");
  assert.deepEqual(by("T2-11").words.map(w => w.term), ["annual"]);               // file은 이미 단어장에 있음
  assert.deepEqual(by("T2-12").words.map(w => w.term), ["partnership"]);         // file 중복 · 앞 문제에서 이미
  assert.deepEqual(by("T2-11").cards.map(c => c.front), ["C corporation 신고 양식"]);   // S corp 카드는 이미 있음
  assert.deepEqual(by("T2-12").cards.map(c => c.front), ["Partnership"]);        // 플래시카드 칸이 없으면 개념의 「용어 | 설명」 줄
  assert.ok(by("T2-13").warns.length === 0 && by("T2-13").parts[0].startsWith("지문·보기 4개 · 정답 D"));
  assert.equal(keep.counts.new, 3); assert.equal(keep.counts.error, 1);
  const upd = C.planRegistration(s, es, { subj: "TCP", curSec: "TCP2", sameMode: "update" });
  assert.equal(upd.items.find(i => i.qid === "T2-1").status, "update");
  // 같은 내용 다시 → 변경 없음
  const again = C.planRegistration(s, C.parseStudyText("T2-1\nQ1?\nA. a\nB. b\nC. c\nD. d\n정답: C"), { subj: "TCP", curSec: "TCP2" });
  assert.equal(again.items[0].status, "same");
});

test("등록 넣기: 문제는 추가만 · 수정 고르면 그 번호만 · 회독·풀이 기록 그대로 · 다시 넣어도 중복 없음", () => {
  const s = regStore(), before = JSON.stringify({ a: s.attempts, r: s.retry, rounds: s.rounds });
  const es = C.parseStudyText(uni() + "\n\nT2-1\nQ1 고침?\nA. a\nB. b\nC. c\nD. d\n정답: B");
  const plan = C.planRegistration(s, es, { subj: "TCP", curSec: "TCP2", sameMode: "update", cardUnit: 1 });
  const d = C.applyRegistration(s, plan, { subj: "TCP", cardUnit: 1 });
  assert.deepEqual([d.new, d.update, d.words, d.cards], [3, 1, 2, 2]);
  const qs = s.packs.TCP2.questions.map(q => q.number);
  assert.deepEqual(qs, ["T2-1", "T2-2", "T2-3", "T2-11", "T2-12", "T2-13"]);
  assert.equal(s.packs.TCP2.questions[0].answer, "B"); assert.equal(s.packs.TCP2.questions[0].question, "Q1 고침?");
  assert.equal(s.packs.TCP2.questions[3].id, "MCQ-04752");
  assert.equal(JSON.stringify({ a: s.attempts, r: s.retry, rounds: s.rounds }), before);
  assert.equal(s.interp["T2-11"].words, "file | (서류를) 제출하다\nannual | 연간의");
  assert.equal(s.intent["T2-12"], "통과 과세 이해");
  assert.equal(s.wordbook.TCP2.find(w => w.term === "annual").q, "T2-11");
  assert.equal(s.cards.TCP2.find(c => c.front === "Partnership").q, "T2-12");
  // 같은 걸 또 넣으면 → 전부 변경 없음 · 단어·카드 0
  const p2 = C.planRegistration(s, C.parseStudyText(uni()), { subj: "TCP", curSec: "TCP2", cardUnit: 1 });
  assert.deepEqual(p2.items.map(i => i.status), ["same", "same", "same"]);
  assert.deepEqual([p2.counts.words, p2.counts.cards], [0, 0]);
  // 빈 칸만 채움 → 이미 쓴 개념은 그대로 / 덮어쓰기 → 바뀜
  s.explain["T2-13"] = "내가 쓴 개념";
  const p3 = C.planRegistration(s, C.parseStudyText("T2-13\n개념: GPT 개념"), { subj: "TCP", curSec: "TCP2" });
  C.applyRegistration(s, p3, {}); assert.equal(s.explain["T2-13"], "내가 쓴 개념");
  C.applyRegistration(s, p3, { noteMode: "over" }); assert.equal(s.explain["T2-13"], "GPT 개념");
});

test("문제 등록: JSON 붙여넣기 · 새 섹션 만들기 · 숫자만 번호 · 정답 없으면 검토 필요", () => {
  const s = regStore();
  const j = C.jsonEntries(JSON.stringify([{ number: "A1-1", id: "MCQ-9", question: "AUD q", options: { A: "a", B: "b", C: "c", D: "d" }, answer: "a" }, { number: "A1-1", question: "dup", options: { A: 1, B: 2 } }]));
  const plan = C.planRegistration(s, j.entries, { subj: "TCP", curSec: "TCP2", useNotes: false });
  assert.deepEqual(plan.items.map(i => i.status), ["new", "error"]); assert.equal(plan.items[0].sec, "AUD1");   // 같은 번호 두 번 → 뒤의 것 뺌
  C.applyRegistration(s, plan, { subj: "TCP" });
  assert.equal(s.packs.AUD1.subject, "AUD"); assert.equal(s.packs.AUD1.questions[0].answer, "A");
  const num = C.planRegistration(s, C.parseStudyText("5\n지문\nA. a\nB. b\nC. c\nD. d"), { subj: "TCP", curSec: "TCP2" });
  assert.equal(num.items[0].qid, "T2-5"); assert.equal(num.items[0].raw.status, "REVIEW_REQUIRED");
  assert.ok(num.items[0].warns.some(w => w.includes("검토 필요")));
  assert.ok(C.looksLikeJSON(" [ {") && !C.looksLikeJSON("T2-1"));
});

test("플래시카드 Q./A. 두 줄 · 한 줄 「Q. … / A. …」 · 「Q. … | A. …」 모두 · 앞의 Q./A. 머리는 뗌", () => {
  const es = C.parseStudyText("T2-1\n개념: 법인세\n플래시카드:\nQ. 법인세율은?\nA. 21%\nQ. C 법인 신고서는?\nA. Form 1120\n출제의도: 함정");
  assert.deepEqual(C.parseCards(es[0].f.cards).cards, [{ front: "법인세율은?", back: "21%" }, { front: "C 법인 신고서는?", back: "Form 1120" }]);
  assert.equal(es[0].f.intent, "함정"); assert.equal(es[0].answer, "");                  // 카드의 「A.」는 정답·보기가 아님
  assert.deepEqual(C.parseCards("Q. 한 줄 질문 / A. 한 줄 답\nQ. S corp | A. 1120-S").cards, [{ front: "한 줄 질문", back: "한 줄 답" }, { front: "S corp", back: "1120-S" }]);
  assert.equal(C.stripQ("Q. 질문"), "질문"); assert.equal(C.stripA("A: 답"), "답"); assert.equal(C.stripQ("Quality"), "Quality");
  const s = C.migrate(oldBackup());
  const plan = C.planRegistration(s, es, { subj: "TCP", curSec: "TCP2", cardUnit: 1, words: false });
  assert.deepEqual(plan.items[0].cards.map(c => c.front), ["법인세율은?", "C 법인 신고서는?"]);
});

test("총괄표 탭 · 단어 탭: 화면 탭 목록 · 옛 저장값", () => {
  assert.equal(C.TABS[0], "summary");
  assert.equal(C.migrate({ app: "studylab", version: 2, ui: { tab: "summary" } }).ui.tab, "summary");
  const plan = C.planRegistration(C.migrate(oldBackup()), C.parseStudyText("T2-1\n암기단어:\nfile | 제출하다\nannual | 연간의"), { subj: "TCP", curSec: "TCP2", words: false });
  assert.deepEqual(plan.items[0].words, []); assert.ok(plan.items[0].parts.includes("단어 2 (단어 탭)"));
});
