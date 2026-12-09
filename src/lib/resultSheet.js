// 결과 한눈에 표(운영자용): 집계 단계에는 "누가 응모권 몇 장"(종이 나눠 주기), 송년회 뒤에는 짝·지목·응모권·상까지 사람마다 한 줄.
// 사용자가 정함(12/8): "최종 응모권 수를 집계해서 한눈에 보이는 페이지", "행사 종료 후에도 결과를 한눈에 볼 수 있는 화면과 엑셀".
// 집계 결과(results/public)만으로 계산한다(Firestore를 더 읽지 않는다). 엑셀 파일은 backup.js toCsv로 만든다.
import { PRIZES } from "../config/prizes.js";
import { resolvePrizes, PAPER_TIERS, ONLINE_PRIZE } from "./scoring.js";

const rankWord = (p) => p.label.split(" ")[0]; // "6등 응모권 추첨" → "6등"

// 응모권 내역 칸(집계의 ticketDetail과 같은 이름)
export const TICKET_PARTS = [
  ["mission", "미션"], ["card", "카드 추가분"], ["cost", "비용 카드"], ["entries", "인증 입력"], ["comp", "못 받은 주차 보상"],
  ["hidden", "은신"], ["guess", "정답 지목"], ["partBonus", "우승 파트"], ["angel", "수호천사"],
];

// 엑셀 칸: 응모권만(집계 단계 — 종이 나눠 주기)
export const TICKET_COLUMNS = [
  ["name", "이름"], ["part", "파트"], ["total", "응모권(종이 장수)"],
  ...TICKET_PARTS, ["memo", "비고"],
];
// 엑셀 칸: 최종 결과(송년회 뒤)
export const RESULT_COLUMNS = [
  ["name", "이름"], ["part", "파트"], ["target", "내 대상(내가 챙긴 사람)"], ["manito", "내 마니또(나를 챙긴 사람)"],
  ["guessName", "최종 지목한 사람"], ["guessed", "지목 결과"], ["noticed", "알아챈 때"],
  ["total", "응모권"], ...TICKET_PARTS,
  ["prizeRank", "상"], ["prize", "상품"], ["titles", "칭호"], ["coffee", "황금 카드 커피 쿠폰"], ["angel2", "수호천사 활동"], ["memo", "비고"],
];

/**
 * 사람마다 한 줄.
 *   r      집계 결과(results/public)
 *   people [{ pid, name, part }] 명단 요약
 * 상은 지금 저장된 추첨 결과 그대로(시상 전이면 비어 있다). 2·3등은 "시상 시작"(추첨 숫자) 뒤에만 정해진 것으로 본다.
 */
export function resultRows(r, people = []) {
  if (!r) return [];
  const info = Object.fromEntries(people.map((p) => [p.pid, p]));
  const nameOf = (pid) => (pid ? info[pid]?.name || "(명단에 없음)" : "");
  const targetOf = Object.fromEntries((r.pairs || []).map((p) => [p.giverPid, p.receiverPid]));
  const manitoOf = Object.fromEntries((r.pairs || []).map((p) => [p.receiverPid, p.giverPid]));
  const res = resolvePrizes({
    tickets: r.tickets || {}, tieBreak: r.tieBreak || {}, draws: r.draws || {},
    reviews: r.reviewRank || (r.bestReview ? [r.bestReview] : []),
  });
  const prizeOf = {};
  const give = (pids, p) => pids.forEach((pid) => { prizeOf[pid] ||= p; });
  give(res.grand, PRIZES.grand);
  if (res.seed != null) {
    give(res.best, PRIZES.bestManito);
    give(res.reviews.map((x) => x.receiverPid), PRIZES.bestReview);
  }
  PAPER_TIERS.forEach((t) => give(res[t.key] || [], t));
  give(res.t6 || [], ONLINE_PRIZE);
  const titlesOf = {};
  (r.titles || []).forEach((t) => (t.winners || []).forEach((pid) => { (titlesOf[pid] ||= []).push(t.label); }));
  const coffeeOf = {};
  Object.entries(r.goldWinners || {}).forEach(([w, pids]) => (pids || []).forEach((pid) => { (coffeeOf[pid] ||= []).push(`${w}주차`); }));
  const angelOf = Object.fromEntries((r.angels || []).map((a) => [a.angelPid, a]));

  const pids = new Set([...people.map((p) => p.pid), ...Object.keys(r.tickets || {}), ...Object.keys(targetOf), ...Object.keys(manitoOf)]);
  return [...pids].map((pid) => {
    const d = r.ticketDetail?.[pid] || {};
    const total = r.tickets?.[pid] ?? 0;
    const parts = Object.fromEntries(TICKET_PARTS.map(([k]) => [k, k === "card" ? d.card ?? d.hard ?? 0 : d[k] || 0]));
    const sum = TICKET_PARTS.reduce((n, [k]) => n + parts[k], 0);
    const guessPid = r.guesses?.[pid] || null;
    const myManito = manitoOf[pid] || null;
    const memo = [];
    if (total === 0 && sum > 0) memo.push("수상 제외 또는 중도 이탈로 0장");
    if (!targetOf[pid] && !myManito) memo.push("짝 없음(중도 이탈)");
    if (d.assumed > 0) memo.push(`대상의 인증 없이 인정된 미션 ${d.assumed}건`);
    // 최종 지목 보완(lib/finalGuess.js): 직접 지목하지 않아 3주차 추측이 반영됐거나 운영자가 대신 입력한 지목
    if (r.guessSrc?.[pid] === "week3") memo.push("최종 지목은 3주차 추측을 반영");
    if (r.guessSrc?.[pid] === "proxy") memo.push("최종 지목은 운영자가 대신 입력");
    const p = prizeOf[pid];
    return {
      pid, name: nameOf(pid), part: info[pid]?.part || "",
      target: nameOf(targetOf[pid]), manito: nameOf(myManito),
      guessName: nameOf(guessPid),
      guessed: !myManito ? "" : !guessPid ? "지목 안 함" : guessPid === myManito ? "맞힘" : "틀림",
      // 알아챈 때(scoring.js noticedWeeks): 1~3 = 그 주차 추측부터 끝까지 맞힘, 4 = 최종 지목에서야 맞힘
      noticed: !r.noticed?.[pid] ? "" : r.noticed[pid] <= 3 ? `${r.noticed[pid]}주차 추측부터` : "최종 지목에서",
      total, ...parts,
      prizeRank: p ? rankWord(p) : "", prize: p ? p.prize : "", prizeOrder: p ? Number.parseInt(rankWord(p), 10) : 99,
      titles: (titlesOf[pid] || []).join(", "), coffee: (coffeeOf[pid] || []).join(", "),
      angel2: angelOf[pid] ? `수호천사(확인된 미션 ${angelOf[pid].done ?? 0}건)` : "",
      memo: memo.join(" · "),
    };
  });
}

// 정렬: tickets = 응모권 많은 순, name = 이름순, part = 파트·이름순, prize = 큰 상부터(상이 없으면 응모권 순)
export function sortRows(rows, by = "tickets") {
  const name = (a, b) => a.name.localeCompare(b.name, "ko");
  const cmp = {
    tickets: (a, b) => b.total - a.total || name(a, b),
    name,
    part: (a, b) => (a.part || "").localeCompare(b.part || "", "ko") || name(a, b),
    prize: (a, b) => a.prizeOrder - b.prizeOrder || b.total - a.total || name(a, b),
  }[by] || name;
  return [...rows].sort(cmp);
}

// 맨 위 요약: 응모권이 있는 사람 수, 종이 장수, 시상이 어디까지 됐는지
export function sheetSummary(r, rows) {
  const holders = rows.filter((x) => x.total > 0);
  return {
    people: rows.length,
    holders: holders.length,
    slips: holders.reduce((n, x) => n + x.total, 0),
    drawn: Boolean(r?.draws?.seed), // 시상 시작(추첨 숫자)
    finished: Boolean(r?.draws?.t6), // 6등까지 뽑음 = 수상자를 더 바꿀 수 없다
    winners: rows.filter((x) => x.prizeRank).length,
  };
}
