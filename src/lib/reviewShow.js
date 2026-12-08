// 송년회 "소개하고 싶은 후기"(사용자가 정함, 12/9: "후기 공감 상위권 말고도 길고 정성스레 쓴 후기, 소개할만한 후기를 공유하는 타임").
// 3등 베스트 후기상 장면 다음에 보여 준다. 상·응모권과 무관하다.
// **작성자 이름을 같이 보이고, 같은 작성자의 후기는 한 장면으로 묶는다**(사용자가 정함, 12/9: "소개할 후기 고르기에서는 이제 이름 공개 되어야지.
// 같은 작성자인 후기는 묶어서 정성스러운 후기를 써주셨다고 짧게 소개할 수 있게" — 짝 공개(식순 2) 뒤의 시상 시간이라 익명일 까닭이 없다).
// 고르는 사람은 운영자(운영 화면 "소개할 후기 고르기" → meta/reviewShow). 고르지 않으면 긴 후기부터 SHOW_AUTO편이 들어간다.
// 집계 때 results/public.reviewShow에 [{ slot, review, likes, pid }]로 저장한다(pid = 후기를 쓴 사람. 장면 수가 집계 때 정해지게).
// 장면은 작성자마다 하나(shareGroups). pid가 없는 줄(작성자를 못 찾은 글, 예전 집계)은 한 편에 한 장면·이름 없이.
// Firestore를 부르지 않는다(tests/logic.test.js).

export const SHOW_AUTO = 5; // 운영자가 고르지 않았을 때 저절로 들어가는 편 수(긴 후기부터)
export const SHOW_MAX = 10; // 고를 수 있는 편 수(장면은 작성자마다 하나라 이보다 적을 수 있다)

// 띄어쓰기·줄바꿈을 뺀 글자 수
export const reviewLength = (s) => String(s || "").replace(/\s+/g, "").length;

const when = (t) => (t && typeof t.seconds === "number" ? t.seconds : typeof t === "string" ? Date.parse(t) / 1000 || 0 : 0);

/**
 * 소개할 수 있는 후기: 무효·가린 글과 빈 글은 빼고, 긴 글부터(같으면 공감 많은 글, 먼저 쓴 글, 글 번호).
 * feed: { 글ID: { slot, review, likes, voided, hidden, createdAt } }, skip: 뺄 글 번호(3등 후보로 이미 한 장면씩 소개되는 후기),
 * authors: { 글ID: 쓴 사람 pid }(인증 문서의 feedId → receiverPid. 없으면 pid는 null)
 * 반환: [{ id, slot, review, likes, length, pid }]
 */
export function showCandidates(feed = {}, { skip = [], authors = {} } = {}) {
  const out = new Set(skip);
  return Object.entries(feed)
    .filter(([id, f]) => f && !f.voided && !f.hidden && String(f.review || "").trim() && !out.has(id))
    .map(([id, f]) => ({ id, slot: Number(f.slot) || null, review: String(f.review), likes: f.likes || 0, length: reviewLength(f.review), pid: authors[id] || null, at: when(f.createdAt) }))
    .sort((a, b) => b.length - a.length || b.likes - a.likes || a.at - b.at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map(({ at, ...x }) => x);
}

// 운영자가 고르지 않았을 때: 긴 후기부터 limit편
export function autoPicks(feed = {}, { skip = [], limit = SHOW_AUTO } = {}) {
  return showCandidates(feed, { skip }).slice(0, limit).map((x) => x.id);
}

// 같은 작성자의 줄을 한데 모은다: 묶음 순서는 그 작성자가 처음 나온 자리, 묶음 안은 주차 순(같으면 원래 순서). pid가 없는 줄은 따로따로.
function grouped(rows = []) {
  const groups = [];
  const at = new Map();
  rows.forEach((x) => {
    if (!x) return;
    const key = x.pid || null;
    if (key && at.has(key)) groups[at.get(key)].push(x);
    else {
      if (key) at.set(key, groups.length);
      groups.push([x]);
    }
  });
  return groups.map((g) => g.map((x, i) => [x, i]).sort((a, b) => (a[0].slot || 9) - (b[0].slot || 9) || a[1] - b[1]).map(([x]) => x));
}

/**
 * 운영 화면 "소개할 후기 고르기" 목록: 같은 작성자의 후기를 붙여 놓는다(작성자 순서는 가장 긴 후기가 긴 순, 그 안은 주차 순).
 * 반환: showCandidates와 같은 줄에 first(그 작성자의 첫 줄인지)·count(그 작성자의 후기 수)를 더한 것
 */
export function pickList(feed = {}, { authors = {} } = {}) {
  return grouped(showCandidates(feed, { authors })).flatMap((g) => g.map((x, i) => ({ ...x, first: i === 0, count: g.length })));
}

/**
 * 결과 문서에 넣을 모양. ids: 운영자가 고른 글 번호(고른 순서 = 소개 순서). null이면 고르지 않은 것 → 긴 후기부터 저절로.
 * 그 뒤에 무효·가린 글이 된 것은 빠진다. 같은 작성자의 후기는 붙여 놓는다(처음 고른 자리에, 주차 순).
 * 코드·글 번호는 넣지 않고 쓴 사람(pid)만 넣는다(작성자를 못 찾으면 pid 없이).
 */
export function showRows(ids, feed = {}, { skip = [], authors = {} } = {}) {
  const all = Object.fromEntries(showCandidates(feed, { authors }).map((x) => [x.id, x]));
  const list = ids == null ? autoPicks(feed, { skip }) : ids;
  const seen = new Set();
  const rows = list.filter((id) => all[id] && !seen.has(id) && seen.add(id)).slice(0, SHOW_MAX).map((id) => all[id]);
  return grouped(rows).flat().map((x) => ({ slot: x.slot, review: x.review, likes: x.likes, ...(x.pid ? { pid: x.pid } : {}) }));
}

/**
 * 발표 장면 묶음: 작성자마다 하나(results/public.reviewShow → [{ pid, rows }]). pid가 없는 줄은 한 편에 한 묶음.
 * 장면 번호(share{k})가 이 묶음의 순서라, 결과 문서가 같으면 언제 계산해도 같아야 한다.
 */
export function shareGroups(rows = []) {
  return grouped(rows || []).map((g) => ({ pid: g[0].pid || null, rows: g }));
}

// 작성자 소개 한 줄(장면·목록 공통)
export const shareIntro = (n) => (n > 1 ? `정성스러운 후기를 ${n}편이나 써 주셨어요` : "정성스러운 후기를 써 주셨어요");

// 발표 장면에서 글씨 크기를 고르는 기준(글이 길수록 작게): "s" 짧음, "m" 보통, "l" 김, "xl" 아주 김. 글이나 글자 수를 받는다
export function reviewSize(text) {
  const n = typeof text === "number" ? text : String(text || "").length;
  return n > 380 ? "xl" : n > 240 ? "l" : n > 120 ? "m" : "s";
}

// 여러 편을 한 장면에 나란히 놓을 때의 글씨 크기: 칸이 편 수만큼 좁아지므로 (가장 긴 글 × 편 수)로 고른다
export function groupSize(rows = []) {
  const longest = Math.max(0, ...rows.map((x) => String(x?.review || "").length));
  return reviewSize(longest * Math.max(1, rows.length));
}
