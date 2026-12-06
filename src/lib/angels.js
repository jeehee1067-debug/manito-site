// 수호천사 연결: 운영자가 고르지 않는다. 정해진 기준으로 자동으로 짝짓는다(Admin.jsx linkAngelsNow가 이 계산대로 쓴다).
//
//  도움이 필요한 사람(needyReceivers): 2주차가 열린 뒤(열린 주차 ≥ 2)에, 내 마니또의 완료 알림이 아직 한 건도 없고,
//    수호천사가 없고, 참여 중(가입했고 중도 이탈이 아님)인 받는 사람. 명단 순서(pid)대로.
//    1주차 중에는 "아직 안 한 것"과 "안 하는 것"을 가를 수 없어서 연결하지 않는다.
//  지원자 순서(angelQueue): 지원 중(active)이고 참여 중이며 수상 제외가 아닌 사람을 지원 시각(at, 서버 시각)이 이른 순서로.
//    지원을 취소했다가 다시 지원하면 그때 시각으로 바뀌어 맨 뒤로 간다.
//  연결할 수 있는 지원자(matchAngels): 순서가 가장 빠른 사람 중에서
//    - 아직 다른 사람과 연결되지 않았고(한 사람에게 한 명씩)
//    - 받는 사람 본인도, 그 사람의 마니또도 아니고
//    - 닫힌 주차(열린 주차 − 1)까지 자기 마니또 미션을 모두 완료 알린 사람
//      (자기 대상은 챙기지 않으면서 수호천사 응모권만 받는 것 방지. 나중에 완료하면 그때부터 연결될 수 있다)
//    - 운영자가 그 받는 사람에게서 "다음 순번으로" 넘긴 사람(skips)이 아닌 사람
//  다른 파트 먼저(사용자가 정함, 12/1: "지원 순서대로 짝지어주되, 다른 파트인 경우부터 해줘 같은파트면 일단 스킵"):
//    1) 받는 사람과 파트가 다른 지원자만으로 먼저 짝짓는다. 같은 파트 지원자는 순서가 빨라도 이때는 건너뛴다.
//    2) 그래도 수호천사가 없는 받는 사람에게만, 남은 지원자 중 같은 파트인 사람을 순서대로 붙인다.
//    파트는 띄어쓰기·대소문자를 빼고 비교하고, 파트가 비어 있으면 다른 파트로 본다.
//    각 단계는 지원 순서대로 한 명씩 자리를 찾고, 바로 맡을 사람이 없으면 이미 정한 짝을 옮겨서라도 자리를 만든다
//    (그래서 먼저 지원한 사람이 붙을 수 있는데 뒤 사람이 붙는 일이 없고, 다른 파트 짝의 수도 가장 많다).
import { MISSION_SLOTS } from "./constants.js";

// Firestore Timestamp({ seconds, nanoseconds }) 비교용. 값이 없으면 맨 뒤로.
const stamp = (t) => (t && typeof t.seconds === "number" ? [t.seconds, t.nanoseconds || 0] : [Infinity, 0]);
const byAtThenPid = (a, b) => {
  const [as, an] = stamp(a.at);
  const [bs, bn] = stamp(b.at);
  return as - bs || an - bn || (a.pid < b.pid ? -1 : a.pid > b.pid ? 1 : 0);
};
const takingPart = (p) => Boolean(p) && p.joined !== false && !p.dropout;

/**
 * 지원자 순서.
 * volunteers: { pid: { active, at } }, people: [{ pid, joined, dropout, disqualified }]
 * 반환: [{ pid, at, order }] (order는 1부터)
 */
export function angelQueue(volunteers = {}, people = []) {
  const byPid = Object.fromEntries(people.map((p) => [p.pid, p]));
  return Object.entries(volunteers)
    .filter(([pid, v]) => v?.active && takingPart(byPid[pid]) && !byPid[pid].disqualified)
    .map(([pid, v]) => ({ pid, at: v.at || null }))
    .sort(byAtThenPid)
    .map((v, i) => ({ ...v, order: i + 1 }));
}

/**
 * 도움이 필요한 사람(받는 사람 pid 목록, 명단 순서).
 * rows: pairs.js pairRows 결과([{ giverPid, receiverPid, slots: { 주차: { done } } }]), angels: { 받는사람: { angelPid } }, week: 열린 주차
 */
export function needyReceivers({ rows = [], angels = {}, week = 1, people = [] }) {
  if (week < 2) return [];
  const byPid = Object.fromEntries(people.map((p) => [p.pid, p]));
  // 받은 적이 있는 사람: 주차마다 그 주차의 대상 기준(중도 이탈로 마니또가 바뀐 사람은 앞 마니또에게 받은 것도 센다)
  const got = new Set(rows.flatMap((r) => MISSION_SLOTS.filter((s) => r.slots?.[s]?.done).map((s) => r.slots[s].receiverPid || r.receiverPid)));
  return rows
    .filter((r) => !r.left && !got.has(r.receiverPid) && !angels[r.receiverPid] && takingPart(byPid[r.receiverPid]))
    .map((r) => r.receiverPid)
    .sort();
}

// 닫힌 주차까지 자기 마니또 미션을 모두 완료 알렸는지
export function ownMissionsDone(rows, pid, week) {
  const mine = rows.find((r) => r.giverPid === pid);
  if (!mine) return false;
  return MISSION_SLOTS.filter((s) => s < week).every((s) => mine.slots?.[s]?.done);
}

// 파트 비교용: 띄어쓰기·대소문자만 다른 이름은 같은 파트(assign.js looseName과 같은 방식). 비어 있으면 null
const partKey = (p) => {
  const k = String(p?.part || "").replace(/\s+/g, "").toLowerCase();
  return k || null;
};

// 지원 순서대로 한 명씩 자리를 찾는다. ok(지원자, 받는사람)인 받는 사람 중 비어 있는 첫 사람(명단 순서),
// 없으면 이미 정한 짝을 다른 자리로 옮길 수 있을 때 그 자리를 맡는다(증가 경로). 반환: { 받는사람: 지원자 }
function placeInOrder(vols, receivers, ok) {
  const angelOf = {};
  const place = (v, seen) => {
    const cand = receivers.filter((r) => !seen.has(r) && ok(v, r));
    const free = cand.find((r) => !angelOf[r]);
    if (free) {
      angelOf[free] = v;
      return true;
    }
    for (const r of cand) {
      if (seen.has(r)) continue;
      seen.add(r);
      if (place(angelOf[r], seen)) {
        angelOf[r] = v;
        return true;
      }
    }
    return false;
  };
  for (const v of vols) place(v, new Set());
  return angelOf;
}

/**
 * 지금 연결할 짝. 다른 파트 지원자로 먼저, 남은 받는 사람에게만 같은 파트 지원자를(위 설명).
 * skips: { 받는사람: [넘긴 지원자 pid] }
 * 반환: [{ receiverPid, angelPid, order, samePart }] (받는 사람 명단 순서)
 */
export function matchAngels({ rows = [], volunteers = {}, angels = {}, week = 1, people = [], skips = {} }) {
  const giverOf = Object.fromEntries(rows.filter((r) => !r.left).map((r) => [r.receiverPid, r.giverPid]));
  const partOf = Object.fromEntries(people.map((p) => [p.pid, partKey(p)]));
  const samePart = (v, r) => Boolean(partOf[v]) && partOf[v] === partOf[r];
  const taken = new Set(Object.values(angels).map((a) => a.angelPid));
  const queue = angelQueue(volunteers, people).filter((v) => !taken.has(v.pid) && ownMissionsDone(rows, v.pid, week));
  const orderOf = Object.fromEntries(queue.map((v) => [v.pid, v.order]));
  const needy = needyReceivers({ rows, angels, week, people });
  const canHelp = (v, r) => v !== r && v !== giverOf[r] && !(skips[r] || []).includes(v);
  // 1) 다른 파트끼리만
  const first = placeInOrder(queue.map((v) => v.pid), needy, (v, r) => canHelp(v, r) && !samePart(v, r));
  // 2) 남은 받는 사람 ← 남은 지원자(여기서 붙는 짝은 같은 파트뿐이다: 1)에서 붙일 수 있는 다른 파트 짝이 남아 있지 않으므로)
  const used = new Set(Object.values(first));
  const second = placeInOrder(queue.map((v) => v.pid).filter((v) => !used.has(v)), needy.filter((r) => !first[r]), canHelp);
  const both = { ...first, ...second };
  return needy.filter((r) => both[r]).map((r) => ({ receiverPid: r, angelPid: both[r], order: orderOf[both[r]], samePart: samePart(both[r], r) }));
}

/**
 * 운영 화면에 보일 지원자 상태(순서대로).
 * 반환: [{ pid, at, order, state: "linked" | "waiting" | "own", receiverPid? }]
 *   own = 닫힌 주차의 자기 미션을 아직 다 하지 않아 지금은 건너뛰는 사람
 */
export function angelQueueStatus({ rows = [], volunteers = {}, angels = {}, week = 1, people = [] }) {
  const linkedTo = Object.fromEntries(Object.entries(angels).map(([r, a]) => [a.angelPid, r]));
  return angelQueue(volunteers, people).map((v) => (linkedTo[v.pid]
    ? { ...v, state: "linked", receiverPid: linkedTo[v.pid] }
    : { ...v, state: ownMissionsDone(rows, v.pid, week) ? "waiting" : "own" }));
}

// 수호천사 미션 확인: **대상이 미션마다 "수호천사에게 받은 게 맞아요"라고 직접 표시한 것만** 확인으로 친다.
// (사용자가 정함, 12/4. 같은 날 "답장 한 번이면 그때까지 받은 것 모두 확인"으로 바꿨다가 — "근데 수호천사가 1번을 안 했을 수도 있잖아?
//  수호천사가 보낸 게 맞다고 확실히 표시하게 해야겠는걸" — 되돌렸다. 수호천사가 알리기만 하고 실제로는 안 한 미션이 딸려 확인되지 않게)
// 대신 대상 화면(Detective.jsx AngelInbox)에서 답장은 한 번만 쓰고, 받은 미션을 체크해 한꺼번에 표시할 수 있다.
// 응모권·화면이 확인 여부를 셀 때는 이 함수의 counted를 쓴다(세는 기준을 한 곳에 두려고).
// gifts: angelGifts 문서들 [{ receiverPid, k, confirmed, review }]  반환: 같은 순서로 { ...g, counted }
export function angelGiftStatus(gifts = []) {
  return gifts.filter(Boolean).map((g) => ({ ...g, counted: g.confirmed === true }));
}
