// 피드 맨 위 "공감 많은 후기"에 보일 글 고르기(Feed.jsx).
// 무효 처리했거나 운영진이 가린 글, 공감이 없는 글은 빼고, 공감 많은 순. 같은 공감 수면 먼저 쓴 글이 위
// (3등 베스트 후기상의 동점 기준과 같다. 다만 여기 숫자는 당사자의 공감도 포함한 화면용 숫자라 시상 순위와 다를 수 있다).
export const TOP_COUNT = 3;
export const pickTop = (docs, n = TOP_COUNT) => docs
  .filter((r) => !r.voided && !r.hidden && (r.likes || 0) > 0)
  .sort((a, b) => (b.likes || 0) - (a.likes || 0) || (a.createdAt?.seconds ?? 0) - (b.createdAt?.seconds ?? 0))
  .slice(0, n);

// 주차별 공감 많은 후기(사용자가 정함, 12/6: "1주차 후기가 제일 오래돼 공감 받을 확률이 올라가서 1주차 후기 3개만 떠 있다.
// 2·3주차 후기가 손해 보는 구조 아닐까? 2·3주차 가장 많은 공감 받은 후기도 볼 수 있게"). 미션 주차(slot)마다 pickTop.
// 반환 { "1": [...], "2": [...], "3": [...] } — 공감 받은 글이 없는 주차는 빈 배열.
export const WEEKS = [1, 2, 3];
export const weekTops = (docs, n = TOP_COUNT) => Object.fromEntries(WEEKS.map((w) => [String(w), pickTop(docs.filter((d) => Number(d.slot) === w), n)]));
// 처음 보여 줄 주차: 공감 받은 후기가 있는 가장 최근 주차(새 후기가 먼저 눈에 띄게). 없으면 null
export const defaultWeek = (tops = {}) => [...WEEKS].reverse().find((w) => (tops[String(w)] || []).length > 0) ?? null;

// 참여자 쪽(lib/feedDigest.js loadFeed): 요약 문서의 weekTop과 지금 새로 읽은 글(최근 글·공감 많은 글)을 합쳐 주차별로 다시 고른다.
// 같은 글은 앞의 것(새로 읽은 쪽 — 공감 수·고친 글이 최신)을 쓰고, 최근 글과 공감 많은 글에 함께 있는 글도 한 번만.
// 요약이 공감 전에 쓰였어도 새로 읽은 글에 공감이 있으면 나온다.
export function weekTopOf(dg, fresh = []) {
  const base = dg && dg.weekTop && typeof dg.weekTop === "object" ? dg.weekTop : {};
  const seen = new Set();
  const once = (d) => Boolean(d && d.id && !seen.has(d.id) && seen.add(d.id));
  return weekTops([...fresh, ...Object.values(base).flat()].filter(once));
}
