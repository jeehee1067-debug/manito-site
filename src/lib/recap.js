// 송년회 식순 1번 "3주 결산의 시간"(발표 화면 첫 장면, 자동으로 흘러가는 결산 영상)의 숫자.
// 사용자가 정함, 12/7: "3주간의 결산 영상". 집계 때 한 번 계산해 results/public.stats.recap에 넣는다(Admin.jsx calcAll).
// 이 장면은 짝을 공개하기 전에 나오므로 이름·누가 누구의 마니또인지·파트별 숫자는 넣지 않는다. 카드는 카드 이름만.
// Firestore를 부르지 않는다(tests/logic.test.js).
import { findCard } from "./constants.js";
import { isGoldChoice } from "./gold.js";
import { activePercents } from "./progress.js";
import { angelGiftStatus } from "./angels.js";

const SLOTS = ["1", "2", "3"];
const nonSpace = (s) => String(s || "").replace(/\s+/g, "").length;
// 카드 짧은 이름: 이름이 있으면 그것, 없으면 글의 앞부분(괄호 앞, 34자까지)
export function recapCardTitle(card) {
  const c = findCard(card) || card || {};
  if (c.name) return c.name;
  const t = String(c.text || "").split(/[(（]/)[0].trim();
  return t.length > 34 ? `${t.slice(0, 33)}…` : t;
}

/**
 * people: [{ pid, joined, dropout }], missions: { pid: giverMissions }, deliveries: { id: 완료 알림·쪽지 }
 * toManito: { id: 한마디 }, midGuesses: { pid: { guesses: { "주차": pid } } }, handover: 중도 이탈 기록 items(meta/handover)
 * 반환(모두 숫자·카드 이름):
 *   weeks    주차별 미션 완료율(%) — 사이트의 "모두의 미션 진행"과 같은 식(progress.js activePercents, 중도 이탈은 빠진 주차부터 뺌)
 *   levels   완료한 미션의 카드: { easy, normal, hard, gold }(황금 카드는 도전에서 따로), praise = 3주차 "칭찬만"
 *   how      { real: 실물 전달, site: 사이트 쪽지 }, cost: 돈이 드는 카드 미션 수
 *   popular  가장 많이 완료한 카드 3장 [{ title, level, gold, n }]
 *   messages 오간 글(완료 쪽지·칭찬·추가 쪽지, 운영진이 가린 것과 빈 쪽지 제외), chars: 그 글의 글자 수(띄어쓰기·줄바꿈 빼고)
 *   notes    그중 추가 쪽지, praise: 칭찬 카드, toManito: 마니또에게 한마디, guesses: 주차별 마니또 추측을 남긴 횟수
 *   faces    가입했고 중도 이탈이 아닌 사람의 pid(영상에 캐릭터만 나온다. 결과 문서는 짝 목록도 담고 있어 새로 드러나는 것은 없다)
 */
export function recapStats({ people = [], missions = {}, deliveries = {}, toManito = {}, midGuesses = {}, handover = [] }) {
  const done = Object.fromEntries(SLOTS.map((w) => [w, Object.values(missions).filter((m) => m?.done?.[w] === true).length]));
  const weeks = activePercents({
    joined: people.filter((p) => p.joined).length,
    done,
    drops: people.filter((p) => p.joined && p.dropout).map((p) => ({ pid: p.pid, uid: true, dropout: true })),
    missions,
    items: handover || [],
  });
  const levels = { easy: 0, normal: 0, hard: 0, gold: 0, praise: 0 };
  const how = { real: 0, site: 0 };
  let cost = 0;
  const byCard = new Map();
  for (const m of Object.values(missions)) {
    for (const w of SLOTS) {
      const c = m?.done?.[w] === true ? m.choices?.[w] : null;
      if (!c) continue;
      if (c.level === "praise") { levels.praise += 1; continue; }
      const card = findCard(c);
      const gold = isGoldChoice(c);
      if (gold) levels.gold += 1;
      else if (c.level in levels) levels[c.level] += 1;
      if (card) {
        how[card.real ? "real" : "site"] += 1;
        if (card.cost) cost += 1;
      }
      const key = c.cardId || c.text;
      if (key) byCard.set(key, { n: (byCard.get(key)?.n || 0) + 1, c, gold });
    }
  }
  const popular = [...byCard.entries()]
    .sort((a, b) => b[1].n - a[1].n || String(a[0]).localeCompare(String(b[0])))
    .slice(0, 3)
    .map(([, v]) => ({ title: recapCardTitle(v.c), level: v.c.level, gold: v.gold, n: v.n }));
  const sent = Object.values(deliveries).filter((d) => !d.hidden && String(d.message || "").trim());
  return {
    weeks,
    levels,
    how,
    cost,
    popular,
    messages: sent.length,
    chars: sent.reduce((s, d) => s + nonSpace(d.message), 0),
    notes: sent.filter((d) => d.kind === "note").length,
    praise: sent.filter((d) => d.kind === "praise").length,
    toManito: Object.keys(toManito).length,
    guesses: Object.values(midGuesses).reduce((s, g) => s + Object.keys(g?.guesses || {}).length, 0),
    faces: people.filter((p) => p.joined && !p.dropout).map((p) => p.pid), // 영상의 "함께한 사람" 캐릭터(이름은 안 보인다)
  };
}

/**
 * 결산 영상이 쓰는 숫자 모두(결과 문서의 stats 가운데 영상에 나오는 칸: people·reviews·likes·angelMissions·recap).
 * 집계(Admin.jsx calcAll)와 집계 전 미리 보기(운영 화면 "결산 영상 사진" → "영상 미리 보기")가 같이 써서, 미리 본 화면이 발표 때와 같은 식으로 계산된다
 * (사용자가 정함, 12/9: "그때 아예 처음 보는 건 좀 그렇잖아... 미리 보게 해줘"). feed: { id: 피드 글 }, angelGifts: { id: 수호천사 미션 }
 */
export function recapScreenStats({ people = [], missions = {}, deliveries = {}, toManito = {}, midGuesses = {}, handover = [], feed = {}, angelGifts = {} }) {
  const feedList = Object.values(feed).filter((f) => !f.voided && !f.hidden);
  return {
    people: people.filter((p) => p.joined && !p.dropout).length,
    reviews: feedList.length,
    likes: feedList.reduce((s, f) => s + (f.likes || 0), 0),
    angelMissions: angelGiftStatus(Object.values(angelGifts)).filter((g) => g.counted).length,
    recap: recapStats({ people, missions, deliveries, toManito, midGuesses, handover }),
  };
}

// 결산 영상을 넘기며 할 짧은 멘트(사용자가 정함, 12/9: "소개 멘트 아주 간략하게, 식순 고려해서").
// 넘기는 기기(발표 화면·미리 보기)의 아래 줄에만 보이고 따라 보는 휴대폰에는 안 보인다. 식순 1 결산 → 식순 2 마니또 정체 공개(써 둔 카드를 들고 일어난다)로 이어진다.
// 숫자는 화면에 나오므로 멘트에는 넣지 않는다(집계 때 달라져도 멘트가 틀리지 않게). 이름·파트 없음
export const RECAP_CUES = {
  open: "정체 공개 전에, 지난 3주를 숫자와 사진으로 먼저 돌아볼게요.",
  people: "이만큼의 분들이 3주 동안 누군가의 마니또였습니다.",
  weeks: "주차별 미션 완료율입니다. 마지막 주까지 꾸준히 해 주셨어요.",
  missions: "완료한 미션을 모두 합치면 이만큼입니다. 도전·황금 카드까지 해 주신 분들도 계세요.",
  popular: "가장 많이 고른 카드 1, 2, 3위입니다.",
  words: "마니또가 보낸 글이 이만큼, 글자 수로는 이만큼이나 됩니다.",
  feed: "익명 피드에도 후기와 공감이 이렇게 쌓였어요.",
  guess: "\"내 마니또가 누굴까\" 매주 추측도 많이 하셨죠. 정답은 잠시 뒤에 공개됩니다.",
  photoFirst: "이제 사진으로 볼게요. 받은 분들이 보내 주신 사진과 후기입니다.",
  photo: "(제목과 후기를 한두 줄 읽어 주세요)",
  grid: "3주 동안 이런 선물과 쪽지들이 오갔습니다.",
  outro: "여기까지 3주 결산이었습니다. 이제 써 두신 카드를 준비해 주세요. 다음 순서, 마니또 정체 공개입니다!",
};
// frames: 영상의 화면 이름들(Reveal.jsx recapFrames), k: 지금 화면
export function recapCue(frames = [], k = 0) {
  const name = frames[k] || "";
  if (name.startsWith("photo")) return frames.findIndex((f) => f.startsWith("photo")) === k ? RECAP_CUES.photoFirst : RECAP_CUES.photo;
  return RECAP_CUES[name] || "";
}
