// 송년회 식순 1번 "3주 결산의 시간"(발표 화면 첫 장면, 자동으로 흘러가는 결산 영상)의 숫자.
// 사용자가 정함, 12/7: "3주간의 결산 영상". 집계 때 한 번 계산해 results/public.stats.recap에 넣는다(Admin.jsx calcAll).
// 이 장면은 짝을 공개하기 전에 나오므로 이름·누가 누구의 마니또인지·파트별 숫자는 넣지 않는다. 카드는 카드 이름만.
// Firestore를 부르지 않는다(tests/logic.test.js).
import { findCard } from "./constants.js";
import { isGoldChoice } from "./gold.js";
import { activePercents } from "./progress.js";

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
