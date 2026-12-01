// 단서 바로잡기(사용자가 정함, 12/1: "단서를 거짓으로 적은 분들이 지금이라도 솔직하게 수정할 수 있도록 기회를,
// 수정되면 대상자에게 수정된 게 있다고 팝업"). 보안 규칙 20261201.
//  - 마니또: 이미 공개된 단서 칸을 미션 진행·최종 지목 단계(1~2)에 칸마다 한 번 다른 답으로 바로잡는다(Profile.jsx).
//    한 묶음으로 프로필(answers·fixed) + 단서(clues/{대상}_{칸}: prev = 처음 공개된 답, fixedAt) + 대상 알림(clueFixes/{대상})을 쓴다.
//  - 대상: 어느 탭에서나 팝업(ClueFixPopup.jsx), 추리 보드 단서 칸에 "바로잡음"과 처음 공개된 답(Detective.jsx).
// 여기에는 Firestore를 부르는 코드가 없다(tests/logic.test.js).
import { CLUE_COUNT, PHASE, PROFILE_QUESTIONS } from "./constants.js";

// 알림 문서의 시각(ms). Firestore Timestamp·{ seconds }·숫자 모두 받는다
export function fixStamp(fix) {
  const at = fix?.at;
  if (!at) return 0;
  if (typeof at.toMillis === "function") return at.toMillis();
  if (typeof at.seconds === "number") return at.seconds * 1000 + Math.floor((at.nanoseconds || 0) / 1e6);
  return typeof at === "number" ? at : 0;
}

// 바로잡은 칸 번호(0부터, 공개된 칸만, 작은 순)
export function fixedSlots(fix, released = CLUE_COUNT) {
  const top = Math.min(Number(released) || 0, CLUE_COUNT);
  return Object.entries(fix?.slots || {})
    .filter(([, v]) => v === true)
    .map(([k]) => Number(k))
    .filter((i) => Number.isInteger(i) && i >= 0 && i < top)
    .sort((a, b) => a - b);
}

// 바로잡기 버튼을 보일 칸: 공개됐고, 답이 있고, 아직 바로잡지 않았고, 미션 진행·최종 지목 단계
export function canFixClue({ phase, released = 0, idx, saved = "", fixed = {} }) {
  return (phase === PHASE.RUNNING || phase === PHASE.GUESSING)
    && idx >= 0 && idx < Math.min(released, CLUE_COUNT)
    && String(saved || "").trim() !== ""
    && !fixed?.[idx] && !fixed?.[String(idx)];
}

// 대상에게 띄우는 팝업 글. 누가 바꿨는지(이름·파트)는 쓰지 않는다 — 대상의 마니또라는 것만.
export function clueFixText(fix, released) {
  const slots = fixedSlots(fix, released);
  const last = Number(fix?.last);
  return {
    kicker: "단서 바로잡기",
    emoji: "🔎",
    title: "내 마니또가 단서를 바로잡았어요",
    lead: "처음에 사실과 다르게 적었던 단서를 내 마니또가 솔직하게 고쳤어요. 바뀐 단서로 다시 추리해 보세요.",
    items: slots.map((i) => `${i + 1}번 · ${PROFILE_QUESTIONS[i].q}${i === last && slots.length > 1 ? " (이번에 바뀜)" : ""}`),
    note: "추리 보드 단서 칸에서 바뀐 답과 처음 공개된 답을 같이 볼 수 있어요.",
    goLabel: "추리 보드에서 보기",
    go: "detective",
  };
}
