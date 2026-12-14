// StudyLab — 저장: 이 브라우저 localStorage에 먼저 · 로그인했으면 hooks.afterSave → sync.js가 서버(Supabase)에도
//   불러오기에 실패하면 원본을 따로 보관하고 새로 시작 (보관도 못 하면 저장을 멈춤 — 기록을 덮어쓰지 않게)
import { freshStore, migrate } from "./mcq-core.js";
import { toast } from "./ui.js";

export const STORE_KEY = "studylab_store_v1";
export const S = { store: freshStore(), blocked: false, noStorage: false, demo: false, notice: "" };
export const hooks = { afterSave: null };          // 저장할 때마다 부름 — 기기 사이 동기화(sync.js)가 씀

export function loadStore() {
  let raw = null;
  try { raw = localStorage.getItem(STORE_KEY); }
  catch (e) { S.noStorage = true; S.store = freshStore(); S.notice = "이 브라우저는 저장이 막혀 있어요 — 창을 닫으면 기록이 사라져요. 「백업 받기」를 써 주세요"; return; }
  if (!raw) { S.store = freshStore(); return; }
  try { S.store = migrate(JSON.parse(raw)); }
  catch (e) {
    console.warn("load failed", e);
    S.store = freshStore();
    try { localStorage.setItem(STORE_KEY + "_broken_" + Date.now(), raw); S.notice = "저장된 기록을 읽지 못해 원본을 따로 보관했어요 — 백업 파일이 있으면 「복원」해 주세요"; }
    catch (e2) { S.blocked = true; S.notice = "저장된 기록을 읽지 못해 저장을 멈췄어요 (덮어쓰지 않으려고) — 백업 파일로 「복원」해 주세요"; }
  }
}

let warned = false;
export function save() {
  if (S.demo) return true;                                   // 시안 화면: 저장 안 함
  if (S.blocked) { if (!warned) { toast(S.notice); warned = true; } return false; }
  S.store.savedAt = Date.now();
  let ok = false;
  if (!S.noStorage) {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(S.store)); ok = true; }
    catch (e) { toast("이 기기 저장 공간이 부족해요 — 「백업 받기」로 파일을 받아 두세요"); }
  } else if (!warned && !hooks.afterSave) { toast(S.notice); warned = true; }
  if (hooks.afterSave) hooks.afterSave();                    // 로그인했으면 서버에도 (이 기기 저장이 막혀도 서버에는 올라감)
  return ok;
}

// 복원 전에 지금 기록을 한 벌 보관 (되돌리기용)
export function keepBeforeRestore() {
  if (S.demo || S.noStorage) return;
  try { localStorage.setItem(STORE_KEY + "_before_restore", JSON.stringify(S.store)); } catch (e) { /* 공간 부족이면 건너뜀 */ }
}
