// StudyLab — 공통 화면 도구 (알림·확인창·모달)
export const $ = id => document.getElementById(id);
export const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

let tt = null;
export function toast(msg) {
  const t = $("toast"); if (!t) return;
  t.textContent = msg; t.hidden = false;
  clearTimeout(tt); tt = setTimeout(() => { t.hidden = true; }, 2400);
}

// 모달: { el, body, close } · 바깥 누르기 · ✕ · Esc 로 닫힘
const stack = [];
export function openModal(title, html, opt) {
  const o = opt || {};
  const bg = document.createElement("div");
  bg.className = "modal-bg";
  bg.innerHTML = `<div class="modal card" role="dialog" aria-label="${esc(title)}" style="max-width:${o.width || 640}px">
    <div class="mh"><b>${esc(title)}</b>${o.noClose ? "" : `<button type="button" class="x" data-x aria-label="닫기">✕</button>`}</div>
    <div class="mc">${html}</div></div>`;
  document.body.appendChild(bg);
  const m = { el: bg, body: bg.querySelector(".mc"), close: () => { const i = stack.indexOf(m); if (i >= 0) stack.splice(i, 1); bg.remove(); if (o.onClose) o.onClose(); } };
  if (!o.noClose) {
    bg.querySelector("[data-x]").onclick = () => m.close();
    bg.addEventListener("mousedown", e => { if (e.target === bg) m.close(); });
  }
  m.noClose = !!o.noClose;
  stack.push(m);
  return m;
}
export const modalOpen = () => stack.length > 0;
export function closeTopModal() { const m = stack[stack.length - 1]; if (m && !m.noClose) m.close(); else if (m && m.cancel) m.cancel(); }

// 버튼 여러 개 확인창 → 누른 버튼의 value (닫으면 null)
export function askChoice(title, msg, buttons) {
  return new Promise(resolve => {
    let done = false;
    const m = openModal(title, `<div class="ask-msg"></div><div class="ask-btns">${buttons.map((b, i) =>
      `<button type="button" class="${b.kind === "primary" ? "btnp" : b.kind === "danger" ? "btn danger" : "btn"}" data-i="${i}">${esc(b.label)}</button>`).join("")}</div>`,
      { width: 460, onClose: () => { if (!done) { done = true; resolve(null); } } });
    m.body.querySelector(".ask-msg").textContent = msg;
    m.body.querySelectorAll("[data-i]").forEach(btn => btn.onclick = () => { done = true; m.close(); resolve(buttons[Number(btn.dataset.i)].value); });
    const last = m.body.querySelector(".ask-btns button:last-child"); if (last) last.focus();
  });
}
export function askConfirm(msg, okLabel, danger) {
  return askChoice("확인", msg, [{ label: "취소", value: false }, { label: okLabel || "확인", value: true, kind: danger === false ? "primary" : "danger" }]).then(v => v === true);
}

export function download(name, text, type) {
  const blob = new Blob([text], { type: type || "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a"); a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
