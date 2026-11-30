// 송년회에서 다같이 보는 "3주 결산 영상"의 숫자 계산(사용자가 정함, 11/30: "다 같이 볼 영상 같은 것으로 정리되는 콘텐츠(전체 요약, 결산)").
// 입력은 운영 화면 "백업 만들기"로 받은 전체 백업 JSON(src/lib/backup.js buildBackup 모양). Firestore를 부르지 않는다(tests/logic.test.js).
// 짝 공개 전에 틀어도 되게 결과에는 이름·누가 누구의 마니또인지·파트별 숫자·추측 정답 수를 넣지 않는다.
//   정답 수를 빼는 이유: "3주차에 맞힌 사람 0명"이 나오면 3주차 추측을 그대로 최종 지목한 사람은 공개 전에 자기가 틀렸다는 것을 안다
//   (맞힌 사람 수는 발표 화면 "명탐정" 장면에서 나온다).
// 후기는 익명 피드에 이미 공개된 글 중 공감 많은 순(가린 글·무효 글 제외). 글에 이름이 들어 있을 수 있으니 틀기 전에 사람이 읽어 본다(--exclude로 뺀다).
import { PROFILE_QUESTIONS, SCHEDULE, isGoldCard, findCard, cardHow, shortDate, weekDeadline } from "../../src/lib/constants.js";
import { progressPercents } from "../../src/lib/progress.js";
import { midGuessStats } from "../../src/lib/pairs.js";
import { cardTitle } from "../report/compute.js";

const WEEKS = [1, 2, 3];
const LEVELS = ["easy", "normal", "hard", "praise"];
const pct = (a, b) => (b > 0 ? Math.round((a / b) * 100) : 0);
const ms = (t) => (t ? new Date(t).getTime() || 0 : 0); // 백업의 시각은 ISO 글자
const KST = 9 * 3600 * 1000;
// 한국 시간으로 읽은 날짜·시각(이 컴퓨터의 시간대와 상관없이)
function kst(t) {
  const d = new Date(ms(t) + KST);
  const ymd = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
  return { ymd, hour: d.getUTCHours(), min: d.getUTCMinutes() };
}
const hm = (h, m) => `${h}:${String(m).padStart(2, "0")}`;
// "새벽 3:41", "오전 10:05", "오후 2:30", "밤 11:12"
export function clockWord(h, m = 0) {
  if (h < 6) return `새벽 ${hm(h, m)}`;
  if (h < 12) return `오전 ${hm(h, m)}`;
  if (h < 18) return `오후 ${hm(h === 12 ? 12 : h - 12, m)}`;
  return `밤 ${hm(h - 12, m)}`;
}
// 시간대 이름: 0~23시 → "오전 10시대"
export const hourWord = (h) => (h < 6 ? `새벽 ${h}시대` : h < 12 ? `오전 ${h}시대` : h === 12 ? "낮 12시대" : h < 18 ? `오후 ${h - 12}시대` : `밤 ${h - 12}시대`);
// 일정표의 한국 시각 → ms
const kstMs = (date, time) => new Date(`${date}T${time || "00:00"}:00+09:00`).getTime();

/**
 * backup: 전체 백업 JSON. topN: 실을 후기 수, exclude: 뺄 피드 글 ID(이름이 들어 있는 글 등)
 * 반환(모두 이름 없음):
 *  { period: { from, to }, people, missions, verified, verifiedPct, notes, reviews, likes, toManito, angelMissions, angelVolunteers,
 *    weeks: [{ week, completion, levels: { easy, normal, hard, praise }(%), picked, gold, guessPct }],
 *    goldTotal, popular: [{ title, level, n }], how: { real, site }(%), costCards,
 *    rush: { lastHourPct, afterDue, first: [{ week, label }] }, night: { count, latest } | null,
 *    hours: [24], busiestHour, profile: [{ q, n, options: [{ label, pct }] }], topReviews: [{ id, text, likes, thanks }] }
 */
export function computeRecap(backup, { topN = 5, exclude = [] } = {}) {
  const C = backup?.collections || {};
  const roster = Object.entries(C.roster || {}).map(([pid, r]) => ({ pid, ...r }));
  const active = roster.filter((r) => r.uid && !r.dropout);
  const joinedAll = roster.filter((r) => r.uid).length; // 사이트 "모두의 미션 진행"과 같은 분모(progressDigest.js)
  const missions = C.giverMissions || {};
  const doneIn = (w) => Object.values(missions).filter((m) => m?.done?.[String(w)] === true).length;
  const completion = progressPercents(joinedAll, Object.fromEntries(WEEKS.map((w) => [String(w), doneIn(w)])));

  // 완료한 주차의 카드(주차별 난이도 비율·인기 카드·방법)
  const picks = Object.values(missions).flatMap((m) => WEEKS.filter((w) => m?.done?.[String(w)] === true)
    .map((w) => ({ week: w, c: m.choices?.[String(w)] })).filter((x) => x.c));
  const byCard = new Map();
  let real = 0, site = 0, costCards = 0;
  for (const { c } of picks) {
    if (c.level !== "praise" && c.cardId) byCard.set(c.cardId, { n: (byCard.get(c.cardId)?.n || 0) + 1, card: c });
    const how = cardHow(c);
    if (how === "real") real++;
    else if (how === "site") site++;
    if (findCard(c)?.cost) costCards++;
  }
  const popular = [...byCard.entries()]
    .sort((a, b) => b[1].n - a[1].n || a[0].localeCompare(b[0]))
    .slice(0, 3)
    .map(([, v]) => ({ title: cardTitle(v.card), level: v.card.level, n: v.n }));

  // 주차별 추측 참여율(운영 화면 "매주 남긴 마니또 추측"과 같은 계산, 중도 이탈 기록 포함). 정답 수는 넣지 않는다(위 설명)
  const handover = C.meta?.handover || null;
  const guessSummary = midGuessStats({ midGuesses: C.midGuesses || {}, assignments: C.assignments || {}, roster, week: 3, handover }).summary;

  const weeks = WEEKS.map((w) => {
    const ps = picks.filter((x) => x.week === w);
    const count = Object.fromEntries(LEVELS.map((l) => [l, ps.filter((x) => x.c.level === l).length]));
    const g = guessSummary.find((x) => x.week === w) || { eligible: 0, guessed: 0 };
    return {
      week: w,
      completion: completion[String(w)] ?? 0,
      levels: Object.fromEntries(LEVELS.map((l) => [l, pct(count[l], ps.length)])),
      picked: ps.length,
      gold: ps.filter((x) => isGoldCard(x.c)).length,
      guessPct: pct(g.guessed, g.eligible),
    };
  });

  // 오간 것
  const deliveries = Object.values(C.deliveries || {}).filter((d) => !d.hidden);
  const notes = deliveries.filter((d) => String(d.message || "").trim()).length;
  const redemptions = Object.values(C.redemptions || {});
  const verified = redemptions.filter((r) => !r.voided).length;
  const missionCount = WEEKS.reduce((s, w) => s + doneIn(w), 0);
  const posts = Object.entries(C.feed || {}).map(([id, f]) => ({ id, ...f }))
    .filter((f) => !f.hidden && !f.voided && String(f.review || "").trim());
  const likes = posts.reduce((s, f) => s + (Number(f.likes) || 0), 0);
  const skip = new Set(exclude);
  const topReviews = posts
    .filter((f) => (Number(f.likes) || 0) > 0 && !skip.has(f.id))
    .sort((a, b) => (b.likes || 0) - (a.likes || 0) || ms(a.createdAt) - ms(b.createdAt))
    .slice(0, topN)
    .map((f) => ({ id: f.id, text: String(f.review).replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim(), likes: Number(f.likes) || 0, thanks: String(f.thanks || "").trim() }));

  // 마감 직전 몰림: 완료 알림(미션·칭찬)이 안내 마감(11:00) 전 1시간 안에 온 비율, 마감 시각이 지나 실제로 닫히기 전에 온 수
  const doneNotices = deliveries.filter((d) => (d.kind === "mission" || d.kind === "praise") && d.createdAt);
  let lastHour = 0, afterDue = 0;
  for (const d of doneNotices) {
    const due = weekDeadline(Number(d.slot));
    if (!due) continue;
    const dueMs = kstMs(due.date, due.time);
    const t = ms(d.createdAt);
    if (t >= dueMs - 3600 * 1000 && t < dueMs) lastHour++;
    else if (t >= dueMs) afterDue++;
  }
  const first = WEEKS.map((w) => {
    const ts = doneNotices.filter((d) => Number(d.slot) === w).map((d) => ms(d.createdAt)).filter(Boolean);
    if (!ts.length) return null;
    const k = kst(new Date(Math.min(...ts)).toISOString());
    return { week: w, label: `${shortDate(k.ymd)} ${clockWord(k.hour, k.min)}` };
  }).filter(Boolean);

  // 시간대(한국 시간): 사이트로 오간 완료 알림·쪽지 전부
  const hours = Array(24).fill(0);
  const stamped = deliveries.filter((d) => d.createdAt);
  for (const d of stamped) hours[kst(d.createdAt).hour]++;
  const busiestHour = stamped.length ? hours.indexOf(Math.max(...hours)) : null;
  // 새벽(0~6시)에 보낸 것과 그중 가장 늦은 시각
  const nightOnes = stamped.map((d) => kst(d.createdAt)).filter((k) => k.hour < 6);
  const latest = nightOnes.sort((a, b) => (b.hour * 60 + b.min) - (a.hour * 60 + a.min))[0];

  // 우리 부서 프로필(고르기 문항 3개): 가입했고 중도 이탈이 아닌 사람의 프로필 답
  const profiles = C.profiles || {};
  const profile = PROFILE_QUESTIONS.map((q, i) => ({ q, i })).filter(({ q }) => q.options).map(({ q, i }) => {
    const answers = active.map((r) => profiles[r.pid]?.answers?.[i]).filter((a) => q.options.includes(a));
    return { q: q.q, n: answers.length, options: q.options.map((label) => ({ label, pct: pct(answers.filter((a) => a === label).length, answers.length) })) };
  }).filter((x) => x.n > 0);

  const weekDates = SCHEDULE.filter((e) => e.kind === "week").map((e) => e.date);
  const close = SCHEDULE.find((e) => e.kind === "close");
  return {
    period: { from: weekDates[0] ? shortDate(weekDates[0]) : "", to: close ? shortDate(close.date) : "" },
    people: active.length,
    missions: missionCount,
    verified,
    verifiedPct: Math.min(100, pct(verified, missionCount)),
    notes,
    reviews: posts.length,
    likes,
    toManito: Object.keys(C.toManito || {}).length,
    angelMissions: Object.values(C.angelGifts || {}).filter((g) => g.confirmed).length,
    angelVolunteers: Object.values(C.angelVolunteers || {}).filter((v) => v.active).length,
    weeks,
    goldTotal: weeks.reduce((s, w) => s + w.gold, 0),
    popular,
    how: { real: pct(real, real + site), site: real + site ? 100 - pct(real, real + site) : 0 },
    costCards,
    rush: { lastHourPct: pct(lastHour, doneNotices.length), lastHour, afterDue, first },
    night: nightOnes.length ? { count: nightOnes.length, latest: clockWord(latest.hour, latest.min) } : null,
    hours,
    busiestHour,
    profile,
    topReviews,
  };
}
