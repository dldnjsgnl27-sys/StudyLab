// node --test tests/*.test.mjs  — 목표관리 규칙 시험 (web/goals-core.js)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as G from "../web/goals-core.js";
import * as C from "../web/mcq-core.js";

const D = (y, m, d, h = 12) => new Date(y, m - 1, d, h);
const it = (id, t, st, upd, extra) => Object.assign({ id, t, st: st || "시작 전", upd: upd || 1 }, extra || {});

test("기간: 주는 월요일부터 · 다음/이전 · 이름", () => {
  assert.equal(G.weekKey(D(2026, 12, 15)), "2026-12-14");          // 화 → 그 주 월요일
  assert.equal(G.weekKey(D(2026, 12, 20)), "2026-12-14");          // 일요일도 같은 주
  assert.equal(G.weekKey(D(2026, 12, 21)), "2026-12-21");
  assert.equal(G.shiftKey("week", "2026-12-28", 1), "2027-01-04");
  assert.equal(G.shiftKey("month", "2026-12", 1), "2027-01");
  assert.equal(G.shiftKey("day", "2026-12-31", 1), "2027-01-01");
  assert.equal(G.periodLabel("week", "2026-12-14"), "12.14 ~ 12.20");
  assert.equal(G.periodLabel("month", "2026-12"), "2026년 12월");
  assert.equal(G.dayLabel("2026-12-15"), "12월 15일 (화)");
  assert.equal(G.relLabel("week", "2026-12-07", D(2026, 12, 15)), "지난 주");
  assert.equal(G.daysLeftInWeek(D(2026, 12, 15)), 6);              // 화~일
  assert.equal(G.daysLeftInWeek(D(2026, 12, 20)), 1);
});

test("문제 할당량: 이번 주에 그 과목에서 푼 문제를 셈 (오답만 다시 푼 것·다른 주·다른 과목 빼고) → 남은 수", () => {
  const s = C.freshStore();
  s.rounds = [{ id: "r1", section: "TCP2", name: "1회독" }, { id: "r2", section: "REG1", name: "1회독" }];
  const mon = D(2026, 12, 14, 9).getTime(), lastSun = D(2026, 12, 13, 22).getTime();
  for (let i = 1; i <= 140; i++) s.attempts["r1::T2-" + i] = { picked: "A", correct: true, at: mon + i * 1000 };
  s.attempts["r1::T2-900"] = { picked: "A", correct: true, at: lastSun };          // 지난 주
  s.attempts["r2::R1-1"] = { picked: "A", correct: true, at: mon };                // 다른 과목
  s.attempts["old::T2-950"] = { picked: "A", correct: true };                      // 예전 기록(시간 없음)
  s.retry["r1::T2-1"] = { picked: "B", correct: false, at: mon };                  // 오답만 다시 풀기 — 안 셈
  s.goals.week["2026-12-14"] = [it("g1", "TCP 150문제", "시작 전", 1, { quota: { subj: "TCP", n: 150 } }), it("g2", "가결산 정리", "진행 중")];
  const W = G.weekLeft(s, D(2026, 12, 15));
  const q = W.rows.find(r => r.quota);
  assert.equal(q.cnt, 140); assert.equal(q.left, 10); assert.equal(q.perDay, 2);   // 10문제 ÷ 6일 → 하루 2문제
  assert.equal(W.left.length, 2);
  assert.equal(G.solvedIn(s, "all", ...G.periodRange("week", "2026-12-14")), 141);
  // 10문제 더 풀면 완료
  for (let i = 141; i <= 150; i++) s.attempts["r1::T2-" + i] = { picked: "A", correct: true, at: mon + i * 1000 };
  const W2 = G.weekLeft(s, D(2026, 12, 15));
  assert.equal(W2.rows.find(r => r.quota).done, true);
  assert.deepEqual(G.progress(s, "week", "2026-12-14"), { done: 1, total: 2, pct: 50 });
});

test("못 끝낸 일: 최근 2주 지난 날의 완료 안 된 것만 · 옮긴 것·지운 것 빼고", () => {
  const s = C.freshStore();
  s.goals.day["2026-12-14"] = [it("a", "단어 외우기"), it("b", "끝낸 일", "완료"), it("c", "옮긴 일", "시작 전", 1, { moved: "2026-12-15" }), it("d", "지운 일", "시작 전", 1, { del: true })];
  s.goals.day["2026-11-20"] = [it("e", "오래된 일")];
  s.goals.day["2026-12-15"] = [it("f", "오늘 일")];
  assert.deepEqual(G.carryover(s, "2026-12-15").map(x => x.it.id), ["a"]);
  assert.deepEqual(G.progress(s, "day", "2026-12-14"), { done: 1, total: 2, pct: 50 });   // 옮긴 것은 진행도에서 빠짐
});

test("합치기(PC·휴대폰): 같은 항목은 나중에 바꾼 쪽 · 지운 표시도 따라감 · 한쪽에만 있으면 더함", () => {
  const a = { week: { "2026-12-14": [it("g1", "TCP 150문제", "진행 중", 10), it("g2", "지울 것", "시작 전", 5)] } };
  const b = { week: { "2026-12-14": [it("g1", "TCP 150문제", "완료", 20), it("g2", "지울 것", "시작 전", 30, { del: true }), it("g3", "새 목표", "시작 전", 7)] }, year: { "2026": [it("y1", "TCP 합격")] } };
  const m = G.mergeGoals(a, b);
  assert.deepEqual(m.week["2026-12-14"].map(x => [x.id, x.st, !!x.del]), [["g1", "완료", false], ["g2", "시작 전", true], ["g3", "시작 전", false]]);
  assert.equal(m.year["2026"][0].t, "TCP 합격");
  const m2 = G.mergeGoals(b, a);                                          // 순서를 바꿔도 같은 결과
  assert.deepEqual(m2.week["2026-12-14"].map(x => [x.id, x.st, !!x.del]), [["g1", "완료", false], ["g2", "시작 전", true], ["g3", "시작 전", false]]);
  assert.equal(G.countGoals(m), 3);
});

test("저장값: 예전 백업엔 goals 없음 → 빈 목표 · 이상한 값은 정리 · 합치기·hasData에 들어감 · 로고 화면(home) 기억", () => {
  const old = C.migrate(JSON.parse(readFileSync(new URL("./fixtures/old-mcqlab-backup.json", import.meta.url), "utf8")));
  assert.deepEqual(old.goals, G.freshGoals());
  const s = C.migrate({ app: "studylab", version: 2, ui: { top: "home" }, goals: { day: { "2026-12-15": [it("x", "할 일", "이상한 상태"), { t: "id 없음" }, "글자"] }, week: "잘못" } });
  assert.equal(s.ui.top, "home");
  assert.deepEqual(s.goals.day["2026-12-15"].map(x => [x.id, x.st]), [["x", "시작 전"]]);
  assert.deepEqual(s.goals.week, {});
  assert.equal(C.hasData(s), true);
  const cur = C.freshStore(); cur.goals.year["2026"] = [it("y1", "합격", "시작 전", 1)];
  const merged = C.mergeStores(cur, s);
  assert.equal(merged.goals.year["2026"].length, 1); assert.equal(merged.goals.day["2026-12-15"].length, 1);
  assert.equal(C.migrate({ app: "studylab", version: 2, ui: { top: "x" } }).ui.top, "cpa");
});
