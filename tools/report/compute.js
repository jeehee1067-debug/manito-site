// 부서 공지용 "N주차 결산" 숫자 계산(사용자가 정함, 11/25: "진행현황과 흥미를 끌 만한 후기·활동을 한눈에 보는 그림자료와 메일 내용").
// 입력은 운영 화면 "백업 만들기"로 받은 전체 백업 JSON(src/lib/backup.js buildBackup 모양). Firestore를 부르지 않는다(tests/logic.test.js).
// 출력에는 이름·누가 누구의 마니또인지·파트별 숫자를 넣지 않는다. 참여 정도는 비율(%)로만(사용자가 정함, 11/24: "몇 명 중 몇 명이 아니라 비율로").
// 후기는 익명 피드에 이미 공개된 글 중 공감 많은 순(가린 글·무효 글 제외). 그래도 글에 이름이 들어 있을 수 있으니 보내기 전에 사람이 읽어 본다.
import { MISSION_CARDS, cardHow, findCard } from "../../src/lib/constants.js";
import { activePercents } from "../../src/lib/progress.js";
import { midGuessStats } from "../../src/lib/pairs.js";
import { handoverItems, slotPairs } from "../../src/lib/handover.js";
import { goldCount, isGoldChoice } from "../../src/lib/gold.js";
import { GOLD_DRAW, TICKET_RULES as R } from "../../src/config/prizes.js";

const pct = (a, b) => (b > 0 ? Math.round((a / b) * 100) : 0);
const ms = (t) => (t ? new Date(t).getTime() || 0 : 0); // 백업의 시각은 ISO 글자
const LEVELS = ["easy", "normal", "hard", "praise"];
// 카드 짧은 이름: 이름이 있으면 그것, 없으면 글의 앞부분(괄호 앞, 40자까지 — 그림에서는 두 줄로 접힌다)
export function cardTitle(card) {
  const c = findCard(card) || card || {};
  if (c.name) return c.name;
  const t = String(c.text || "").split(/[(（]/)[0].trim();
  return t.length > 40 ? `${t.slice(0, 39)}…` : t;
}
// 후기 글: 기본은 줄바꿈까지 그대로(사용자가 정함, 11/26: "중략하지 말고 전부"). n > 0이면 한 줄로 모아 n자에서 자른다.
const clip = (s, n) => {
  if (!(n > 0)) return String(s || "").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  const t = String(s || "").replace(/\s+/g, " ").trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};

/**
 * backup: 전체 백업 JSON, week: 결산할 주차(1~3), topN: 실을 후기 수
 * 반환 { week, completion, nextCompletion(다음 주차 지금까지, 3주차면 null), verifiedPct, notes, likes, levelMix: { easy, normal, hard, praise } (%), howMix: { real, site } (%),
 *        goldPct(완료한 미션 중 황금 카드 %), popular: [{ title, level }] (많이 고른 순 3개), guessPct, guessCorrect, topReviews: [{ text, likes }],
 *        gold: { drawn(이 주차 추첨을 마쳤는지, 황금 카드 주차가 아니면 null), nextCount(다음 주차에 뽑을 인원, 다음 주차가 황금 카드 주차가 아니면 null) } }
 * 짝은 중도 이탈 기록(meta/handover)으로 그 주차의 짝을 쓴다(CLAUDE.md "짝을 쓰는 계산을 새로 만들면 이 기록도 넘긴다").
 */
export function computeReport(backup, { week = 1, topN = 3, reviewChars = 0 } = {}) {
  const C = backup?.collections || {};
  const w = String(week);
  const roster = Object.entries(C.roster || {}).map(([pid, r]) => ({ pid, ...r }));
  const missions = C.giverMissions || {};
  const doneIn = (k) => Object.values(missions).filter((m) => m?.done?.[k] === true).length;

  // 미션 완료율: 사이트의 "모두의 미션 진행"과 같은 식(progress.js activePercents: 완료 표시가 있는 마니또 수 ÷ 그 주차에 참여 중이던 가입자 수,
  // 중도 이탈자는 빠진 주차부터 뺀다 — 12/1) — 참여자가 내 미션 탭에서 본 숫자와 같게. 다음 주차(지금 진행 중)도 같이 센다.
  const joinedAll = roster.filter((r) => r.uid).length;
  const next = week < 3 ? String(week + 1) : null;
  const pcts = activePercents({
    joined: joinedAll,
    done: { [w]: doneIn(w), ...(next ? { [next]: doneIn(next) } : {}) },
    drops: roster.filter((r) => r.uid && r.dropout),
    missions,
    items: handoverItems(C.meta?.handover),
  });

  // 고른 카드: 그 주차를 완료한 마니또의 카드
  const done = Object.entries(missions).filter(([, m]) => m?.done?.[w] === true);
  const choices = done.map(([, m]) => m.choices?.[w]).filter(Boolean);
  const goldDone = choices.filter(isGoldChoice).length;
  const levelCount = Object.fromEntries(LEVELS.map((l) => [l, 0]));
  const howCount = { real: 0, site: 0 };
  const byCard = new Map();
  for (const c of choices) {
    if (c.level in levelCount) levelCount[c.level]++;
    const how = cardHow(c);
    if (how) howCount[how]++;
    if (c.level !== "praise" && c.cardId) {
      const k = c.cardId;
      byCard.set(k, { n: (byCard.get(k)?.n || 0) + 1, card: c });
    }
  }
  const levelTotal = Object.values(levelCount).reduce((a, b) => a + b, 0);
  const howTotal = howCount.real + howCount.site;
  const popular = [...byCard.entries()]
    .sort((a, b) => b[1].n - a[1].n || a[0].localeCompare(b[0]))
    .slice(0, 3)
    .map(([, v]) => ({ title: cardTitle(v.card), level: v.card.level }));

  // 인증: 그 주차를 완료한 마니또 중 대상이 그 주차를 인증한(무효 아님) 비율. 대상은 그 주차의 짝(중도 이탈로 이어 붙였으면 바뀐 짝)
  const handover = C.meta?.handover || null;
  const at = slotPairs(C.assignments || {}, handover);
  const redeemed = new Set(Object.values(C.redemptions || {}).filter((r) => String(r.slot) === w && !r.voided).map((r) => r.receiverPid));
  const verified = done.filter(([g]) => redeemed.has(at.receiverAt(g, week))).length;

  // 쪽지: 그 주차에 오간 쪽지(완료 쪽지·칭찬·추가 쪽지, 빈 쪽지와 운영진이 가린 것 제외)
  const notes = Object.values(C.deliveries || {}).filter((d) => String(d.slot) === w && !d.hidden && String(d.message || "").trim()).length;

  // 피드: 그 주차 미션의 후기가 받은 공감 합(가린 글·무효 글 제외)과 공감 많은 후기.
  // 그 주차 글만(12/1: 2주차 결산에 1주차 결산의 후기가 그대로 다시 나오지 않게. 1주차 결산은 예전과 같다)
  const posts = Object.values(C.feed || {}).filter((f) => Number(f.slot) === week && !f.hidden && !f.voided && String(f.review || "").trim());
  const likes = posts.reduce((s, f) => s + (Number(f.likes) || 0), 0);
  const topReviews = posts
    .filter((f) => (Number(f.likes) || 0) > 0)
    .sort((a, b) => (b.likes || 0) - (a.likes || 0) || ms(a.createdAt) - ms(b.createdAt))
    .slice(0, topN)
    .map((f) => ({ text: clip(f.review, reviewChars), likes: Number(f.likes) || 0 }));

  // 주차별 추측: 운영 화면 "매주 남긴 마니또 추측"과 같은 계산(가입했고 중도 이탈이 아닌 사람 기준). 누가 맞혔는지는 넣지 않는다.
  const g = midGuessStats({ midGuesses: C.midGuesses || {}, assignments: C.assignments || {}, roster, week, handover }).summary.find((x) => x.week === week)
    || { eligible: 0, guessed: 0, correct: 0 };

  // 황금 카드 커피 쿠폰 추첨: 이 주차 추첨을 마쳤는지, 다음 주차에 몇 명을 뽑는지(앞 주에 대상이 모자라 남은 자리는 다음 주로 — gold.js goldCount).
  // 당첨자·추첨 대상 수는 넣지 않는다(당첨자 이름은 송년회까지 비공개).
  const draws = C.meta?.goldDraw?.weeks || {};
  const gold = {
    drawn: GOLD_DRAW.weeks.includes(week) ? Boolean(draws[w]) : null,
    nextCount: next && GOLD_DRAW.weeks.includes(week + 1) ? goldCount(week + 1, draws) : null,
  };

  return {
    week,
    completion: pcts[w] ?? 0,
    nextCompletion: next ? pcts[next] ?? 0 : null,
    verifiedPct: pct(verified, done.length),
    notes,
    likes,
    levelMix: Object.fromEntries(LEVELS.map((l) => [l, pct(levelCount[l], levelTotal)])),
    howMix: { real: pct(howCount.real, howTotal), site: howTotal ? 100 - pct(howCount.real, howTotal) : 0 },
    goldPct: pct(goldDone, choices.length),
    popular,
    guessPct: pct(g.guessed, g.eligible),
    guessCorrect: g.correct,
    topReviews,
    gold,
  };
}

// 2주차부터 새로 나오는 카드 이름(그림·메일의 "NEW 카드")과 황금 카드 이름
export const newCardNames = () => Object.values(MISSION_CARDS).flat().filter((c) => c.from === 2 && !c.gold).map((c) => c.name);
export const goldCardNames = () => Object.values(MISSION_CARDS).flat().filter((c) => c.gold).map((c) => c.name);

// 놓친 주차가 있어도 아직 모을 수 있는 최대 응모권(수호천사 제외, 사용자가 정함 11/26: "1주차를 놓쳤어도 아직 최대 12장" 문구).
// 놓친 주차만큼 미션·카드 추가분이 줄고, 은신은 미션 hiddenMinMissions건(3건 모두)이 필요해 하나라도 놓치면 없다.
// 정답 지목·대상으로서 받는 입력·비용 카드·우승 파트는 그대로(우승 파트·비용 카드는 내 미션이 1건 이상 인증돼야 하므로 3주를 다 놓치면 없다).
export function maxTicketsIfMissed(missed = 0) {
  const left = Math.max(0, R.maxMissions - missed);
  const mission = left * R.perRedeemedMission;
  const card = Math.min(R.maxCardBonus, left * Math.max(...Object.values(R.cardBonus)));
  const cost = left > 0 ? R.costBonus : 0;
  const entries = R.maxReceiverEntries * R.perReceiverEntry;
  const hidden = left >= R.hiddenMinMissions ? R.hidden : 0;
  const part = left >= R.partBonusMinMissions ? R.partBonus : 0;
  return mission + card + cost + entries + hidden + R.correctGuess + part;
}
