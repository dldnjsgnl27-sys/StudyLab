// StudyLab — 카드 공부 화면 (영어단어장 · 개념 카드 공용)
//   앞면 → 카드 누르기(Space) → 뒷면 → 「✓ 알아요」(→) 또는 「✗ 모름 · 다시」(←, 이번 공부 끝에 다시 나옴)
//   다 알 때까지 돌고, 끝나면 「다시 본 카드만 한 번 더」 · 「처음부터」 · 「끝내기」
//   표시는 모두 글자(textContent와 같은 esc) — 카드 내용은 사용자가 쓴 글
import { esc } from "./ui.js";

const mix = a => { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };

// o: { title, cards:[{ id, front, back, tag? }], labels?: ["Q.", "A."], shuffle, onMark(id, known), onExit() }
export function flashView(host, o) {
  const L = o.labels || ["", ""];
  let queue, total, flipped, done, firstTry, missed;
  const start = list => { queue = o.shuffle ? mix(list) : list.slice(); total = queue.length; flipped = false; done = 0; firstTry = new Set(); missed = new Set(); render(); };

  function render() {
    if (!queue.length) return renderEnd();
    const c = queue[0];
    host.innerHTML = `<div class="fc">
      <div class="bar"><span class="sec">${esc(o.title)}</span><span class="sub">${done} / ${total} 외움${missed.size ? ` · 다시 볼 카드 ${missed.size}` : ""}</span>
        <button type="button" class="btn sm grow" data-k="exit">끝내기</button></div>
      <span class="track"><span class="fill" style="width:${total ? Math.round(done / total * 100) : 0}%"></span></span>
      <button type="button" class="fc-card ${flipped ? "flip" : ""}" data-k="flip" aria-label="카드 뒤집기">
        ${c.tag ? `<span class="fc-tag">${esc(c.tag)}</span>` : ""}
        ${flipped
          ? `<span class="fc-q">${L[0] ? `<b class="fc-l">${L[0]}</b> ` : ""}${esc(c.front)}</span><span class="fc-a">${L[1] ? `<b class="fc-l">${L[1]}</b>` : ""}<span>${esc(c.back || "(뒷면이 비어 있어요)")}</span></span>`
          : `<span class="fc-f">${L[0] ? `<b class="fc-l">${L[0]}</b> ` : ""}${esc(c.front)}</span><span class="fc-tap">눌러서 뒤집기</span>`}
      </button>
      <div class="fc-acts"><button type="button" class="btn fc-no" data-k="no">✗ 모름 · 다시</button><button type="button" class="btnp fc-yes" data-k="yes">✓ 알아요</button></div>
      <div class="sub fc-hint">키보드: Space 뒤집기 · ← 모름 · → 알아요</div>
    </div>`;
    wire();
  }
  function renderEnd() {
    host.innerHTML = `<div class="fc"><div class="empty card fc-end">🎉 카드 ${total}장을 다 외웠어요
      <div class="sub" style="margin-top:6px">한 번에 안 카드 ${firstTry.size}장 · 다시 본 카드 ${missed.size}장</div>
      <div class="bar" style="justify-content:center;margin-top:14px">
        ${missed.size ? `<button type="button" class="btnp" data-k="again">다시 본 카드만 한 번 더 (${missed.size})</button>` : ""}
        <button type="button" class="btn" data-k="restart">처음부터</button><button type="button" class="btn" data-k="exit">끝내기</button></div></div></div>`;
    wire();
  }
  function wire() { host.querySelectorAll("[data-k]").forEach(b => b.onclick = () => act(b.dataset.k)); }
  function act(k) {
    const a = document.activeElement; if (a && a.blur) a.blur();     // 버튼에 남은 초점 때문에 Space가 두 번 먹지 않게
    if (k === "exit") return o.onExit();
    if (k === "again") return start(o.cards.filter(c => missed.has(c.id)));
    if (k === "restart") return start(o.cards);
    if (!queue.length) return;
    const c = queue[0];
    if (k === "flip") { flipped = !flipped; return render(); }
    if (k === "yes") { queue.shift(); done++; if (!missed.has(c.id)) firstTry.add(c.id); o.onMark(c.id, true); }
    else if (k === "no") { queue.push(queue.shift()); missed.add(c.id); o.onMark(c.id, false); }
    else return;
    flipped = false; render();
  }
  function key(e) {
    if (e.key === " " || e.key === "Spacebar") { e.preventDefault(); act("flip"); return true; }
    if (e.key === "ArrowRight") { e.preventDefault(); act("yes"); return true; }
    if (e.key === "ArrowLeft") { e.preventDefault(); act("no"); return true; }
    return false;
  }
  start(o.cards);
  return { key };
}
