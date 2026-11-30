// 각자 휴대폰의 "나의 3주 결산"(사용자가 정함, 11/30: "각자 핸드폰으로 정리되고 공개되는 화면 로직").
// 결과 탭(Reveal.jsx → MyRecap.jsx)의 카드와, 무대에서 내 짝이 공개되는 순간 어느 탭에서나 뜨는 팝업(RevealPopup.jsx)이 같이 쓴다.
// 여기에는 Firestore를 부르는 코드가 없다(읽은 값을 받아 계산만 한다) — tests/logic.test.js가 확인한다.
//
// 무엇이 언제 열리나: 운영자가 발표 화면에서 넘긴 장면(results/public.step)까지(lib/reveal.js revealedUpTo)를 기준으로
//   - 마니또로서 나·대상으로서 나: 처음부터(내가 이미 아는 것만 — 내가 고른 카드, 받은 쪽지, 내가 쓴 후기)
//   - 내 추리: 내가 남긴 추측은 처음부터, 맞았는지와 "내 마니또는 ○○"는 무대에서 내 짝이 공개된 뒤
//   - 나는 들켰을까: 무대에서 내가 마니또인 짝(내 대상의 차례)이 공개된 뒤
//   - 한눈에(응모권·칭호·커피 쿠폰·상): 모든 짝 공개가 끝난 뒤(명탐정 장면), 칭호·커피 쿠폰·상은 그 장면이 지난 뒤
import { findCard, isGoldCard } from "./constants.js";
import { goldWinnerWeeks, shownTitles } from "./titles.js";

export const RECAP_WEEKS = [1, 2, 3];

/** 무대 진행 → 내 결산에서 열린 것. slides: buildSlides 결과, upto: 참여자에게 열린 장면 수 */
export function recapStage(r, slides, upto, myPid) {
  const open = (slides || []).slice(0, upto);
  const ids = new Set(open.map((s) => s.id));
  const pairShown = (receiverPid) => open.some((s) => s.type === "pairShow" && s.receiverPid === receiverPid);
  const pairs = r?.pairs || [];
  const myManito = pairs.find((p) => p.receiverPid === myPid)?.giverPid || null;
  const myTarget = pairs.find((p) => p.giverPid === myPid)?.receiverPid || null;
  const now = open[open.length - 1] || null;
  return {
    myManito,
    myTarget,
    manito: Boolean(myManito) && pairShown(myPid),
    caught: Boolean(myTarget) && pairShown(myTarget),
    summary: ids.has("detective"),
    titles: shownTitles(r).filter((t) => ids.has(`title_${t.key}`) && (t.winners || []).includes(myPid)),
    gold: ids.has("gold") ? goldWinnerWeeks(r).filter((w) => w.winners.includes(myPid)).map((w) => w.week) : [],
    // 지금 무대가 "○○님(나)의 마니또는…?"을 묻는 중(팝업 "두근두근"). 이름은 아직 없다
    asking: Boolean(myManito) && now?.type === "pairAsk" && now.receiverPid === myPid,
    presenting: upto < (slides || []).length,
  };
}

const visible = (d) => !d.hidden;
// 카드 짧은 이름: 이름이 있으면 그것, 없으면 글의 앞부분(괄호 앞, 30자까지)
export function cardLabel(card) {
  const c = findCard(card) || card || {};
  if (c.name) return c.name;
  const t = String(c.text || "").split(/[(（]/)[0].trim();
  return t.length > 30 ? `${t.slice(0, 29)}…` : t;
}
const cardOf = (c) => (c ? { level: c.level || null, label: cardLabel(c), gold: isGoldCard(c) } : null);

/**
 * 내 기록 숫자. 모두 내가 읽을 수 있는 자료(보안 규칙 그대로):
 *  missions: giverMissions/{나}, codeReds: { slot: redemptions/{내 코드} } (내 미션을 대상이 인증한 것), myReds: 내가 인증한 redemptions,
 *  feeds: { feedId: feed 문서 }, inbox: 나에게 온 deliveries, angelInbox: 나에게 온 angelGifts,
 *  toManitoSent: 내가 내 마니또에게 보낸 한마디, fromReceiver: 내 대상이 나에게 보낸 한마디
 */
export function recapNumbers({ missions = {}, codeReds = {}, myReds = [], feeds = {}, inbox = [], angelInbox = [], toManitoSent = [], fromReceiver = [] }) {
  const likesOf = (red) => {
    const f = red?.feedId ? feeds[red.feedId] : null;
    return f && !f.hidden && !f.voided ? Number(f.likes) || 0 : 0;
  };
  // 마니또로서
  const giverWeeks = RECAP_WEEKS.map((w) => {
    const k = String(w);
    const red = codeReds[k];
    const c = missions.choices?.[k];
    return {
      week: w,
      card: c && c.level !== "praise" ? cardOf(c) : null,
      praise: c?.level === "praise" || w === 3, // 3주차는 칭찬 한 줄을 모두 보낸다
      done: missions.done?.[k] === true,
      redeemed: Boolean(red && !red.voided),
    };
  });
  const sent = giverWeeks.filter((x) => x.done).length + RECAP_WEEKS.reduce((s, w) => s + (Number(missions.notes?.[String(w)]) || 0), 0);
  const reviewsOnMe = Object.entries(codeReds)
    .filter(([, red]) => red && !red.voided && String(red.review || "").trim())
    .map(([slot, red]) => ({ week: Number(slot), text: String(red.review).trim(), likes: likesOf(red) }))
    .sort((a, b) => a.week - b.week);
  // 대상으로서
  const got = inbox.filter(visible);
  const notices = got.filter((d) => d.kind === "mission" || d.kind === "praise");
  const mine = myReds.filter((red) => !red.voided);
  const receiverWeeks = RECAP_WEEKS.map((w) => {
    const n = notices.find((d) => Number(d.slot) === w);
    return {
      week: w,
      came: Boolean(n),
      praise: n?.kind === "praise",
      card: n?.card ? cardOf(n.card) : null,
      redeemed: mine.some((red) => Number(red.slot) === w),
    };
  });
  return {
    giver: {
      weeks: giverWeeks,
      sent,
      heard: fromReceiver.length,
      reviews: reviewsOnMe,
      likes: reviewsOnMe.reduce((s, x) => s + x.likes, 0),
    },
    receiver: {
      weeks: receiverWeeks,
      got: got.length,
      angel: angelInbox.filter((g) => g.confirmed).length,
      reviews: mine.filter((red) => String(red.review || "").trim()).length,
      likes: mine.reduce((s, red) => s + likesOf(red), 0),
      said: toManitoSent.length,
    },
  };
}

/**
 * 내 추리 줄: 주차별 추측 + 최종 지목. open(내 짝이 무대에서 공개됨)이면 맞았는지(true/false),
 * 중도 이탈로 마니또가 바뀐 대상(notice.kind "receiver")은 바뀌기 전 주차의 정답을 알 수 없어 null로 둔다(지금의 마니또가 맡기 전).
 * 반환 [{ key, label, pid|null, verdict: true|false|null, before: 지금의 마니또가 맡기 전 주차(공개 뒤에만 true) }]
 */
export function guessRows({ midGuesses = {}, finalGuess = null, myManito = null, open = false, notice = null }) {
  const from = notice?.kind === "receiver" ? Number(notice.fromSlot) || 1 : 1;
  const judge = (pid, week) => (!open || !pid ? null : week != null && week < from ? null : pid === myManito);
  return [
    ...RECAP_WEEKS.map((w) => {
      const pid = midGuesses?.[String(w)] || null;
      return { key: `w${w}`, label: `${w}주차 추측`, pid, verdict: judge(pid, w), before: open && w < from };
    }),
    { key: "final", label: "최종 지목", pid: finalGuess || null, verdict: judge(finalGuess, null), before: false },
  ];
}

/**
 * 나는 들켰을까(내 대상의 최종 지목). noticed: results/public.noticed[내 대상](몇 주차부터 계속 맞혔나, 4 = 최종 지목에서야),
 * notice.kind "giver"(중도 이탈로 대상이 바뀐 마니또)면 그 주차 전에는 내가 정답이 아니었으므로 이어 받은 주차부터로 센다.
 * ticket: results/public.ticketDetail[나]. 반환 { caught, guessed, since|null, hidden|null }
 */
export function caughtView({ finalGuess = null, myPid, noticed = null, notice = null, ticket = null }) {
  const caught = Boolean(finalGuess) && finalGuess === myPid;
  const from = notice?.kind === "giver" ? Number(notice.fromSlot) || 1 : 1;
  const since = caught && noticed && noticed < 4 ? Math.max(noticed, from) : null;
  return {
    caught,
    guessed: Boolean(finalGuess),
    since,
    hidden: ticket ? Number(ticket.hidden) || 0 : null,
  };
}

/** 지금 띄울 팝업: "asking"(두근두근, 기억하지 않음) → "manito"(내 마니또 공개) → "caught"(내 정체 공개). seen: 이미 본 것 */
export function revealPopup(stage, seen = []) {
  if (!stage?.presenting) return null;
  if (stage.manito && !seen.includes("manito")) return "manito";
  if (stage.caught && !seen.includes("caught")) return "caught";
  if (stage.asking) return "asking";
  return null;
}
