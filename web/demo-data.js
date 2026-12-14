// 시안 화면(?demo=1)용 샘플 — 화면 확인용 문제 몇 개 (실제 공부 자료 아님 · 저장 안 함)
export const DEMO_PACKS = {
  TCP1: {
    label: "TCP 1", subject: "TCP",
    questions: [
      { number: "T1-1", id: "SAMPLE-01", question: "[샘플] Which form does a C corporation use to file its annual federal income tax return?",
        options: { A: "Form 1040", B: "Form 1065", C: "Form 1120", D: "Form 1120-S" }, answer: "C" },
      { number: "T1-2", id: "SAMPLE-02", question: "[샘플] Which type of entity files Form 1065?",
        options: { A: "Partnership", B: "C corporation", C: "Trust", D: "Sole proprietorship" }, answer: "A" },
      { number: "T1-3", id: "SAMPLE-03", question: "[샘플] For tax years beginning after 2017, what is the federal income tax rate on a C corporation's taxable income?",
        options: { A: "15%", B: "21%", C: "28%", D: "35%" }, answer: "B" },
      { number: "T1-4", id: "SAMPLE-04", question: "[샘플] Which form does an S corporation use to file its annual federal return?",
        options: { A: "Form 1120", B: "Form 1065", C: "Form 990", D: "Form 1120-S" }, answer: "D" },
    ],
  },
  TCP2: {
    label: "TCP 2", subject: "TCP",
    questions: [
      { number: "T2-1", id: "SAMPLE-11", question: "[샘플] Which entity's return is Form 1041?",
        options: { A: "Estate or trust", B: "Partnership", C: "S corporation", D: "Exempt organization" }, answer: "A" },
    ],
  },
};
export const DEMO_TBS = {
  TCP: [{
    number: "TBS-1", title: "[샘플] 신고서 양식 고르기", scenario: "각 사업체가 제출하는 연방 신고서 양식을 고르세요.",
    optionLists: { forms: ["Form 1040", "Form 1065", "Form 1120", "Form 1120-S", "Form 1041"] },
    parts: [
      { title: "Part 1 · 양식", columns: ["사업체", "양식"], rows: [
        { prompt: "C corporation", list: "forms", answer: "Form 1120" },
        { prompt: "Partnership", list: "forms", answer: "Form 1065" },
        { prompt: "S corporation", list: "forms", answer: "Form 1120-S" },
      ] },
      { title: "Part 2 · 계산", instruction: "C corporation의 과세소득이 $100,000일 때 연방 법인세(21%)는?", columns: ["항목", "금액 ($)"], rows: [
        { prompt: "Federal income tax", type: "numeric", answer: 21000, tolerance: 0 },
      ] },
    ],
    explain: "C corporation → 1120 · Partnership → 1065 · S corporation → 1120-S. 2018년 이후 법인세율은 21% 단일 세율이라 $100,000 × 21% = $21,000.",
  }],
};
export const DEMO_INTERP = { "T1-1": { full: "[샘플] C 법인이 연방 소득세 신고서를 낼 때 쓰는 양식은?", literal: "어느 양식을 / C 법인이 쓰는가 / 연간 연방 소득세 신고서를 내려고", words: "federal income tax return | 연방 소득세 신고서\nfile | (서류를) 제출하다" } };
export const DEMO_EXPLAIN = { "T1-1": "[샘플] 사업체 종류마다 연방 신고서 양식이 달라요.\nC corporation | Form 1120으로 연방 소득세 신고\nS corporation | Form 1120-S (1120과 헷갈리기 쉬움)\nPartnership | Form 1065" };
export const DEMO_INTENT = { "T1-1": "[샘플] 사업체 종류별 연방 신고서 양식을 구분하는지 묻는 문제 — 1120과 1120-S를 헷갈리게 하는 것이 함정." };
export const DEMO_WORDS = { TCP1: [
  { id: "w1", term: "federal income tax return", meaning: "연방 소득세 신고서", done: false, at: 1, q: "T1-1" },
  { id: "w2", term: "file", meaning: "(서류를) 제출하다", done: true, at: 2, q: "T1-1" },
  { id: "w3", term: "taxable income", meaning: "과세소득", done: false, at: 3 },
] };
export const DEMO_THEORY = { "TCP1::u1": "## 사업체별 연방 신고서 (샘플)\nC corporation: Form 1120\nPartnership: Form 1065\nS corporation: Form 1120-S\nEstate or trust: Form 1041\n\nQ: 2018년 이후 C 법인 연방 법인세율은?\nA: 21% 단일 세율" };
export const DEMO_CARDS = { TCP1: [
  { id: "c1", unit: 1, front: "C corporation", back: "Form 1120", known: false, seen: 0, at: 1 },
  { id: "c2", unit: 1, front: "S corporation", back: "Form 1120-S", known: true, seen: 1, at: 2 },
  { id: "c3", unit: 1, front: "2018년 이후 C 법인 연방 법인세율은?", back: "21% 단일 세율", known: false, seen: 1, at: 3 },
] };
