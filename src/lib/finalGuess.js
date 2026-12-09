// 최종 지목 보완(사용자가 정함, 12/9: 최종 지목을 마감한 뒤 — "최종지목 못하신 분들은 3주차 마니또 지목 한 결과가 있다면 그 결과 반영",
// 그리고 지목하지 못한 한 사람의 지목을 받아 주기).
// 최종 지목(guesses)은 보안 규칙상 본인이 최종 지목 단계에만 쓸 수 있고 단계는 되돌릴 수 없어서, 문서를 만들지 않고
// 운영자만 읽고 쓰는 meta/finalGuess에 적는다(보안 규칙 변경 없음). 집계·검산·짝 현황이 이 기록을 최종 지목처럼 읽는다.
//   meta/finalGuess: { week3: true(3주차 추측을 최종 지목으로 반영), week3At(ms), week3By(uid),
//                      items: { 지목한 사람 pid: { guessPid, at(ms), by(uid) } } (처음 운영자가 대신 입력한 최종 지목) }
// 먼저인 순서: 본인이 직접 한 최종 지목 → 운영자가 대신 입력한 것 → (week3가 켜져 있으면) 3주차 추측(midGuesses.guesses["3"]).
// 이 파일은 Firestore를 부르지 않는다(tests/logic.test.js).

export const FALLBACK_WEEK = 3;

// meta/finalGuess 문서 → { week3, items: { pid: { guessPid, at, by } } }. 모양이 이상한 줄은 버린다
export function finalGuessRecord(data) {
  const items = {};
  for (const [pid, x] of Object.entries(data?.items || {})) {
    if (!pid || !x || typeof x.guessPid !== "string" || !x.guessPid || x.guessPid === pid) continue;
    items[pid] = { guessPid: x.guessPid, at: Number(x.at) || 0, by: x.by || null };
  }
  return { week3: data?.week3 === true, items };
}

/**
 * 직접 한 최종 지목이 없는 사람에게 더해지는 지목.
 * guesses: { pid: { guessPid } }(본인이 직접 한 것), record: finalGuessRecord의 결과, midGuesses: { pid: { guesses: { "3": pid } } }
 * people: [{ pid, joined, dropout }] — 주면 가입했고 중도 이탈이 아닌 사람만, 명단에 있는 사람을 지목한 것만(없으면 거르지 않는다)
 * 반환: [{ pid, guessPid, src: "proxy"(운영자가 대신 입력) | "week3"(3주차 추측) }]
 */
export function finalGuessAdds(guesses = {}, record = null, midGuesses = {}, people = null) {
  const rec = record || { week3: false, items: {} };
  const known = people ? new Set(people.map((p) => p.pid)) : null;
  const active = people ? new Set(people.filter((p) => p.joined && !p.dropout).map((p) => p.pid)) : null;
  const ok = (pid, g) => typeof g === "string" && g && g !== pid && !guesses[pid]?.guessPid && (!active || active.has(pid)) && (!known || known.has(g));
  const out = [];
  const done = new Set();
  for (const [pid, x] of Object.entries(rec.items || {})) {
    if (!ok(pid, x.guessPid)) continue;
    out.push({ pid, guessPid: x.guessPid, src: "proxy" });
    done.add(pid);
  }
  if (rec.week3) {
    for (const [pid, m] of Object.entries(midGuesses || {})) {
      const g = m?.guesses?.[FALLBACK_WEEK];
      if (done.has(pid) || !ok(pid, g)) continue;
      out.push({ pid, guessPid: g, src: "week3" });
    }
  }
  return out.sort((a, b) => a.pid.localeCompare(b.pid));
}

/**
 * 최종 지목 문서들에 보완한 지목을 더한다(계산에 넣을 때만 — 문서를 만들지는 않는다).
 * 더해지는 줄: { guessPid, src }. 본인이 직접 한 지목은 그대로다.
 */
export function withFinalGuess(guesses = {}, record = null, midGuesses = {}, people = null) {
  const out = { ...guesses };
  for (const a of finalGuessAdds(guesses, record, midGuesses, people)) out[a.pid] = { guessPid: a.guessPid, src: a.src };
  return out;
}

// 결과 문서에 남길 출처 { pid: "proxy" | "week3" }(직접 한 지목은 넣지 않는다)
export function guessSources(merged = {}) {
  return Object.fromEntries(Object.entries(merged).filter(([, g]) => g?.src).map(([pid, g]) => [pid, g.src]));
}

export const GUESS_SRC_LABEL = { week3: "3주차 추측 반영", proxy: "운영자가 대신 입력" };
