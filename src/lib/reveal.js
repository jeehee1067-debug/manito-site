// 송년회 발표 화면의 장면 순서. 운영자 화면(발표 화면)과 참여자 결과 화면이 같은 순서를 계산해서,
// 운영자가 넘긴 장면(results/public.step)까지만 참여자 화면에도 보인다.
import { PRIZES } from "../config/prizes.js";
import { ONLINE_PRIZE, PAPER_TIERS } from "./scoring.js";
import { goldWinnerWeeks, shownTitles } from "./titles.js";
import { shareGroups } from "./reviewShow.js";

// 송년회 "숨은 수호천사" 장면의 소개 글. 수호천사만 소개하고 대상은 밝히지 않는다(사용자가 정함, 12/7: "그냥 수호천사였다고만 소개").
// n = 소개할 수호천사 수(확인된 미션이 있는 연결), volunteers = 집계 때 지원 중이던 사람 수(results/public.stats.angelVolunteers, 없으면 모름)
export function angelIntro(n, volunteers = null) {
  if (n > 1) return "수호천사 지원자 중 먼저 지원해 주신 분들이 마니또가 바빴던 분들을 몰래 챙겨 주셨어요.";
  if (volunteers > 1) return "수호천사 지원자는 많았지만, 다들 열심히 참여해 주신 덕분에 아주 빠르게 지원해 주신 한 분에게만 기회가 있었어요.";
  return "아주 빠르게 지원해 주신 분이 마니또가 바빴던 분을 몰래 챙겨 주셨어요.";
}

/**
 * 원형 배정을 따라 짝을 잇는다: A의 마니또는 B → 그럼 B의 마니또는? → … (공개한 마니또가 다음 차례의 주인공이 된다)
 * 근무지별로 원이 여러 개면 다음 원으로 넘어간다. 시작은 이름순으로 처음인 받는 사람(모두 같은 순서를 얻게).
 * pairs: [{ giverPid, receiverPid }], nameOf(pid) → 이름
 */
export function pairChain(pairs, nameOf = (x) => x) {
  const giverOf = Object.fromEntries(pairs.map((p) => [p.receiverPid, p.giverPid]));
  const receivers = pairs.map((p) => p.receiverPid).sort((a, b) => String(nameOf(a)).localeCompare(String(nameOf(b)), "ko") || a.localeCompare(b));
  const seen = new Set();
  const out = [];
  for (const start of receivers) {
    let r = start;
    while (r && !seen.has(r) && giverOf[r]) {
      seen.add(r);
      out.push({ receiverPid: r, giverPid: giverOf[r] });
      r = giverOf[r]; // 방금 공개된 마니또가 다음 차례의 받는 사람
    }
  }
  return out;
}

// 송년회 식순(사용자가 정함, 12/7: 자리마다 놓는 엽서에 인쇄된 순서 그대로). 발표 화면의 식순 장면, 장면 왼쪽 위의 식순 표시,
// 참여자 휴대폰 맨 위 "송년회 진행 중 : 지금 차례 …" 줄이 같이 쓴다. 엽서와 글이 달라지지 않게 여기 한 곳에서만 고친다.
export const PROGRAM = [
  { n: 1, title: "3주 결산의 시간", sub: "숫자로 돌아보는 우리의 3주" },
  { n: 2, title: "마니또 정체 공개", sub: "이름이 불리면 일어나 주세요!" },
  { n: 3, title: "명탐정 · 수호천사 · 칭호", sub: "가장 먼저 알아챈 사람은?" },
  { n: 4, title: "저녁 식사", sub: "맛있게 드시며 즐거운 연말 보내세요" },
  { n: 5, title: "시상 · 추첨", sub: `식사 중에 진행해요 · 1등 대추첨 ${PRIZES.grand.prize}!` },
];

/**
 * 발표 장면 목록. 짝 공개는 "누구의 마니또는?"(ask)과 "정답"(show) 두 장면씩.
 * 장면마다 sec = 식순 번호(PROGRAM의 n, 시작 전 장면은 0)를 붙인다.
 * 식순 장면(사용자가 정함, 12/7): 시작 전 "오늘의 식순"(program)·"카드 쓰기"(cardWrite), 1번은 결산 영상(intro), 2번은 짝 공개 첫 장면(chainIntro),
 * 3·4·5번은 제목 장면(section). 모두 집계 결과와 상관없이 늘 있다(장면 수가 진행 중에 바뀌지 않게).
 * r: results/public 문서
 */
export function buildSlides(r, nameOf) {
  if (!r) return [];
  const s = [];
  const add = (sec, ...list) => list.forEach((x) => s.push({ ...x, sec }));
  add(0, { id: "program", type: "program" }, { id: "cardWrite", type: "cardWrite" });
  add(1, { id: "intro", type: "intro" });
  if ((r.partBoard || []).length > 0) add(1, { id: "parts", type: "parts" }, { id: "partWinner", type: "partWinner" });
  add(2, { id: "chainIntro", type: "chainIntro" });
  pairChain(r.pairs || [], nameOf).forEach((p, i) => {
    add(2, { id: `ask${i}`, type: "pairAsk", i, ...p }, { id: `show${i}`, type: "pairShow", i, ...p });
  });
  add(3, { id: "sec3", type: "section" }, { id: "detective", type: "detective" });
  if ((r.angels || []).length > 0) add(3, { id: "angels", type: "angels" });
  if ((r.praises || []).length > 0) add(3, { id: "praise", type: "praise" });
  // 송년회 칭호(받은 사람이 있는 것만, 칭호마다 한 장면)와 황금 카드 커피 쿠폰 당첨자(추첨한 주차가 있을 때 한 장면). 집계 때 정해져 장면 수가 바뀌지 않는다
  shownTitles(r).forEach((t) => add(3, { id: `title_${t.key}`, type: "title", key: t.key }));
  if (goldWinnerWeeks(r).length > 0) add(3, { id: "gold", type: "gold" });
  add(4, { id: "sec4", type: "section" });
  // 시상·추첨(현장 순서): 숫자 받기(drawGo) → 2등(한 명씩) → 3등 → 4등·5등(종이) → 1등(종이, 겹쳐도 뽑는다)
  //   → 겹친 자리 다시 채우기(refill) → 6등(사이트 추첨, 각자 휴대폰으로 확인).
  // 2·3등을 먼저 발표하는 이유: 종이로 뽑힌 사람이 2·3등 수상자면 다시 뽑아야 하는데, 발표 전이면 그 사람이 수상자라는 것이 미리 드러난다.
  // 장면 수는 진행 중에 바뀌면 안 된다(results/public.step이 장면 번호라서): 2등은 항상 정해진 인원만큼, 겹친 자리 장면은 항상 둔다.
  add(5, { id: "sec5", type: "section" }, { id: "drawGo", type: "drawGo" });
  for (let k = PRIZES.bestManito.count - 1; k >= 0; k--) add(5, { id: `best${k}`, type: "best", rank: k });
  // 3등도 한 명씩(아래 순위부터). 공감을 받은 후기가 있을 때만, 자리 수만큼 장면을 둔다(받을 사람이 모자라면 그 장면은 "수상자 없음")
  if ((r.reviewRank || []).length > 0 || r.bestReview) {
    for (let k = PRIZES.bestReview.count - 1; k >= 0; k--) add(5, { id: `bestReview${k}`, type: "bestReview", rank: k });
  }
  // 소개하고 싶은 후기(사용자가 정함, 12/9: 공감 상위권 말고도 길고 정성스러운 후기를 나누는 시간). 작성자마다 한 장면(이름과 함께,
  // 같은 작성자의 후기는 묶어서). 집계 때 정해진 결과(results/public.reviewShow — lib/reviewShow.js)로만 세어 진행 중에 장면 수가 바뀌지 않는다
  shareGroups(r.reviewShow).forEach((_, k) => add(5, { id: `share${k}`, type: "share", k }));
  [...PAPER_TIERS, PRIZES.grand].forEach((d) => add(5, { id: `draw_${d.key}`, type: "paper", prize: d }));
  add(5, { id: "refill", type: "refill" });
  add(5, { id: `draw_${ONLINE_PRIZE.key}`, type: "online", prize: ONLINE_PRIZE });
  add(5, { id: "end", type: "end" });
  return s;
}

/**
 * 참여자 휴대폰에 보낼 "지금 차례"(public/stage 문서). 발표 화면이 장면 번호(results/public.step)를 남길 때 같이 쓴다.
 * 휴대폰은 이 작은 문서 하나만 읽어 맨 위 줄과 "내 차례" 알림을 띄운다(결과 문서를 읽지 않아도 되게).
 *   step·total: 장면 번호와 전체 장면 수, id: 장면 이름, sec: 식순 번호(0 = 시작 전)
 *   pairs: 짝 공개 중이면 [공개한 짝 수, 전체 짝 수]
 *   turn: 지금 카드를 들고 일어날 사람(짝 공개 장면에서만), turnKind, about: 그 사람이 누구의 마니또로 공개됐는지
 *     ask   = "누구의 마니또는?" 장면의 주인공(원의 첫 사람)
 *     shown = 방금 마니또로 공개됐고, 다음 차례의 주인공(다음 "누구의 마니또는?" 장면에서도 같은 알림으로 둔다)
 *     last  = 방금 마니또로 공개됐고, 원이 닫힘(그 원의 첫 주인공이 마지막 카드를 받는다)
 * 짝 공개 장면이 열린 뒤에만 쓰므로, 여기에 든 이름은 이미 발표된 것뿐이다.
 */
export function stageInfo(slides, i) {
  const s = slides[i];
  if (!s) return null;
  const shows = slides.filter((x) => x.type === "pairShow").length;
  const out = { step: i, total: slides.length, id: s.id, sec: s.sec ?? 0, pairs: null, turn: null, turnKind: null, about: null };
  if (s.sec === 2 && shows > 0) out.pairs = [slides.slice(0, i + 1).filter((x) => x.type === "pairShow").length, shows];
  if (s.type === "pairShow") {
    const next = slides[i + 1];
    Object.assign(out, { turn: s.giverPid, about: s.receiverPid, turnKind: next?.type === "pairAsk" && next.receiverPid === s.giverPid ? "shown" : "last" });
  } else if (s.type === "pairAsk") {
    const prev = slides[i - 1];
    if (prev?.type === "pairShow" && prev.giverPid === s.receiverPid) Object.assign(out, { turn: s.receiverPid, about: prev.receiverPid, turnKind: "shown" });
    else Object.assign(out, { turn: s.receiverPid, turnKind: "ask" });
  }
  return out;
}

// 휴대폰 맨 위 줄에 쓸 "지금 차례"의 이름(식순 번호와 제목). 시작 전 장면은 그 장면의 이름
export function stageLabel(stage) {
  if (!stage) return "";
  if (stage.id === "cardWrite") return "카드 쓰기";
  const p = PROGRAM.find((x) => x.n === stage.sec);
  return p ? `${p.n}. ${p.title}` : "곧 시작해요";
}

// 참여자 화면에 무엇을 보일지: 운영자가 넘긴 장면(step)까지. step이 없는 예전 결과는 모두 보인다.
export function revealedUpTo(r, slides) {
  if (r?.step == null) return slides.length;
  return Math.min(r.step + 1, slides.length);
}

// 휴대폰 "따라 보기"가 보여 줄 장면 번호: 운영자가 지금 띄운 장면(public/stage.view). 공개된 범위(results/public.step)를 넘지 않는다.
// 진행 표시가 없거나 장면 수가 다르면(다른 결과의 것) 공개된 마지막 장면.
export function liveIndex(r, slides, stage) {
  const last = slides.length - 1;
  if (last < 0) return 0;
  const step = Math.max(0, Math.min(r?.step ?? last, last));
  if (!stage || stage.total !== slides.length || !Number.isInteger(stage.view)) return step;
  return Math.max(0, Math.min(stage.view, step));
}

// 6등 사이트 추첨은 발표 화면(과 휴대폰 따라 보기)에서 한 명씩 공개한다(사용자가 정함, 12/7: "약 3초 간격으로 한 명씩").
// 당첨자는 버튼을 누를 때 한꺼번에 저장되고, 발표 화면이 지금까지 공개한 수를 public/stage.t6n에 남긴다. 참여자 화면은 그만큼만 보인다.
// 그 장면이 아니거나 숫자가 없으면 모두 보인다(발표 화면을 닫았다 열어도 가려진 채 남지 않게).
export function onlineShown(stage, total) {
  if (!stage || stage.id !== `draw_${ONLINE_PRIZE.key}` || typeof stage.t6n !== "number") return total;
  return Math.max(0, Math.min(stage.t6n, total));
}
