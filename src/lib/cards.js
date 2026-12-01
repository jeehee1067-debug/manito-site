import { MISSION_CARDS } from "./constants.js";
import { seededRandom, shuffle } from "./random.js";

// 난이도를 고르면 그 난이도에서 받는 카드 수(사용자가 정함: "난이도 선택하면 랜덤으로 두 장 주고 고르게").
export const DEAL_COUNT = 2;

// 한 사람이 한 주차·한 난이도에서 받는 카드. 사람·주차·난이도가 같으면 항상 같은 카드다(다시 뽑기 없음).
// - 대상이 다른 근무지면 직접 가지 않아도 되는 카드(remote)에서만 뽑는다.
// - 돈이 드는 카드(cost)가 있는 난이도(보통·도전)는 "돈이 드는 카드 한 장 + 돈이 안 드는 카드 한 장"을 준다
//   (사용자가 정함: 모두에게 비용 카드가 한 번 이상 나오게. 그리고 정해진 규칙: 돈이 안 드는 카드도 고를 수 있어야 한다).
//   각각 섞인 순서에서 처음 나오는 것이라, 같은 종류 안에서는 고르게 나온다. 비용 카드는 모두 실물이라 실물도 한 장은 나온다.
// - 돈이 드는 카드가 없는 경우(쉬움, 다른 근무지 대상의 보통): 섞인 순서대로 두 장. 실물 카드가 있는데 한 장도 없으면 마지막 장을 실물로 바꾼다.
// - taken: 다른 주차에 이미 고른 카드 번호. 같은 미션을 또 하지 않게 뺀다(빼고 나서 두 장이 안 되면 빼지 않는다).
// - 새 카드(from: 2)는 그 주차부터 나오고, 2주차부터는 두 장 중 한 장이 새 카드, 한 장은 원래 카드다(남은 새 카드가 있을 때. 사용자가 정함, 11/23).
//   1주차에는 새 카드가 목록에 없어서 1주차에 나오던 두 장은 그대로다.
// - 황금 카드(gold)는 여기에 나오지 않는다(goldDeal).
// - until이 있는 카드는 그 주차까지만 나온다(방탈출 쪽지는 2주차까지 — 사용자가 정함, 12/1).
export function dealCards(pid, slot, level, remoteOnly = false, taken = []) {
  return deal(pid, slot, level, remoteOnly, taken, (c) => !c.gold, true);
}

// 황금 카드 두 장(2주차부터). 돈이 드는 것 한 장 + 안 드는 것 한 장(돈을 안 써도 같은 기회가 있게).
// 다른 근무지 대상이면 직접 가지 않아도 되는 카드만(remote), 같은 근무지면 다른 근무지용(remoteOnly)은 빼고.
export function goldDeal(pid, slot, remoteOnly = false, taken = []) {
  if (slot < 2) return [];
  return deal(pid, slot, "hard", remoteOnly, taken, (c) => c.gold && (remoteOnly || !c.remoteOnly), false, "gold");
}

function deal(pid, slot, level, remoteOnly, taken, pick, preferNew, salt = "") {
  const avail = (MISSION_CARDS[level] || []).filter((c) => pick(c) && (c.from || 1) <= slot && (!remoteOnly || c.remote));
  const live = (c) => (c.until || Infinity) >= slot;
  const all = avail.filter(live);
  const fresh = all.filter((c) => !taken.includes(c.id));
  const useFresh = fresh.length >= DEAL_COUNT && (!all.some((c) => c.cost) || fresh.some((c) => c.cost));
  // 끝난 카드(until)도 같이 섞은 뒤에 뺀다: 그 카드가 안 나왔던 사람의 두 장은 빼기 전과 같고, 나왔던 사람만 다음 카드로 바뀐다
  const pool = useFresh ? avail.filter((c) => !taken.includes(c.id)) : avail;
  const deck = shuffle(pool, seededRandom(`${pid}:${slot}:${level}:${remoteOnly ? "r" : "a"}${salt}`)).filter(live).map((c) => ({ ...c, level }));
  const isNew = (c) => (c.from || 1) >= 2;
  const newOne = preferNew && slot >= 2 ? deck.find(isNew) : null;
  const paid = (newOne?.cost && newOne) || deck.find((c) => c.cost);
  const free = (newOne && !newOne.cost && newOne) || deck.find((c) => !c.cost);
  if (paid && free && DEAL_COUNT === 2) return deck.filter((c) => c === paid || c === free); // 섞인 순서 그대로(비용 카드가 늘 앞에 오지 않게)
  let hand = deck.slice(0, DEAL_COUNT);
  // 2주차부터: 새 카드 정확히 한 장 + 원래 카드(원래 카드도 고를 수 있게)
  if (newOne) {
    const old = deck.filter((c) => !isNew(c));
    hand = old.length ? [newOne, ...old.slice(0, DEAL_COUNT - 1)] : hand;
    hand = deck.filter((c) => hand.includes(c)); // 섞인 순서 그대로
  }
  if (hand.length && !hand.some((c) => c.real)) {
    const real = deck.find((c) => c.real && !hand.includes(c));
    if (real) hand[hand.some(isNew) && isNew(hand[hand.length - 1]) ? 0 : hand.length - 1] = real;
  }
  return hand;
}
