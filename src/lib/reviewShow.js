// 송년회 "소개하고 싶은 후기"(사용자가 정함, 12/9: "후기 공감 상위권 말고도 길고 정성스레 쓴 후기, 소개할만한 후기를 공유하는 타임").
// 3등 베스트 후기상 장면 다음에 후기를 한 편씩 보여 준다. 상·응모권과 무관하고, 익명 피드 그대로 이름 없이 보인다(주차와 공감 수만).
// 고르는 사람은 운영자(운영 화면 "소개할 후기 고르기" → meta/reviewShow). 고르지 않으면 긴 후기부터 SHOW_AUTO편이 들어간다.
// 집계 때 results/public.reviewShow에 [{ slot, review, likes }]로 저장한다(장면 수가 집계 때 정해지게).
// Firestore를 부르지 않는다(tests/logic.test.js).

export const SHOW_AUTO = 5; // 운영자가 고르지 않았을 때 저절로 들어가는 편 수(긴 후기부터)
export const SHOW_MAX = 10; // 고를 수 있는 편 수(한 편에 한 장면)

// 띄어쓰기·줄바꿈을 뺀 글자 수
export const reviewLength = (s) => String(s || "").replace(/\s+/g, "").length;

const when = (t) => (t && typeof t.seconds === "number" ? t.seconds : typeof t === "string" ? Date.parse(t) / 1000 || 0 : 0);

/**
 * 소개할 수 있는 후기: 무효·가린 글과 빈 글은 빼고, 긴 글부터(같으면 공감 많은 글, 먼저 쓴 글, 글 번호).
 * feed: { 글ID: { slot, review, likes, voided, hidden, createdAt } }, skip: 뺄 글 번호(3등 후보로 이미 한 장면씩 소개되는 후기)
 * 반환: [{ id, slot, review, likes, length }]
 */
export function showCandidates(feed = {}, { skip = [] } = {}) {
  const out = new Set(skip);
  return Object.entries(feed)
    .filter(([id, f]) => f && !f.voided && !f.hidden && String(f.review || "").trim() && !out.has(id))
    .map(([id, f]) => ({ id, slot: Number(f.slot) || null, review: String(f.review), likes: f.likes || 0, length: reviewLength(f.review), at: when(f.createdAt) }))
    .sort((a, b) => b.length - a.length || b.likes - a.likes || a.at - b.at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map(({ at, ...x }) => x);
}

// 운영자가 고르지 않았을 때: 긴 후기부터 limit편
export function autoPicks(feed = {}, { skip = [], limit = SHOW_AUTO } = {}) {
  return showCandidates(feed, { skip }).slice(0, limit).map((x) => x.id);
}

/**
 * 결과 문서에 넣을 모양. ids: 운영자가 고른 글 번호(고른 순서 = 소개 순서). null이면 고르지 않은 것 → 긴 후기부터 저절로.
 * 그 뒤에 무효·가린 글이 된 것은 빠진다. 받는 사람·코드는 넣지 않는다(결과 문서는 공개 단계에 참여자 누구나 읽는다).
 */
export function showRows(ids, feed = {}, { skip = [] } = {}) {
  const all = Object.fromEntries(showCandidates(feed).map((x) => [x.id, x]));
  const list = ids == null ? autoPicks(feed, { skip }) : ids;
  const seen = new Set();
  return list
    .filter((id) => all[id] && !seen.has(id) && seen.add(id))
    .slice(0, SHOW_MAX)
    .map((id) => ({ slot: all[id].slot, review: all[id].review, likes: all[id].likes }));
}

// 발표 장면에서 글씨 크기를 고르는 기준(글이 길수록 작게): "s" 짧음, "m" 보통, "l" 김, "xl" 아주 김
export function reviewSize(text) {
  const n = String(text || "").length;
  return n > 380 ? "xl" : n > 240 ? "l" : n > 120 ? "m" : "s";
}
