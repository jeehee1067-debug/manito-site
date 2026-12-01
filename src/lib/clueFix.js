// 단서 바로잡기(사용자가 정함, 12/1: "단서를 거짓으로 적은 분들이 지금이라도 솔직하게 수정할 수 있도록 기회를,
// 수정되면 대상자에게 수정된 게 있다고 팝업"). 보안 규칙 20261201.
//  - 마니또: 이미 공개된 단서 칸을 미션 진행·최종 지목 단계(1~2)에 칸마다 한 번 다른 답으로 바로잡는다(Profile.jsx).
//    한 묶음으로 프로필(answers·fixed) + 단서(clues/{대상}_{칸}: prev = 처음 공개된 답, fixedAt) + 대상 알림(clueFixes/{대상})을 쓴다.
//  - 대상: 어느 탭에서나 팝업(ClueFixPopup.jsx), 추리 보드 단서 칸에 "바로잡음"과 처음 공개된 답(Detective.jsx).
// 여기에는 Firestore를 부르는 코드가 없다(tests/logic.test.js).
import { CLUE_COUNT, PHASE, PROFILE_QUESTIONS, SCHEDULE, shortDate } from "./constants.js";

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

// 모든 참여자에게 한 번 띄우는 운영진 안내(사용자가 정함, 12/1: "거짓으로 작성한 분들이 계실 경우 수정할 수 있게 되었다는 알림,
// 공개됐을 때 거짓일 경우 불이익을 받을 수 있다는 알림", 이어서 "사람마다 한 번씩은 꼭 보게, 다시 보려면 볼 수 있게").
// 누가 거짓으로 썼는지 모르므로 모두에게 같은 글(ClueFixAnnounce.jsx). 미션 진행·최종 지목 단계(바로잡을 수 있는 동안)에만.
// 최종 지목이 시작된 뒤에는 "되도록 그 전에"를 빼고 보인다.
// ID를 바꾸면 이미 본 사람에게도 한 번 더 뜬다: cluefix-1(단서 바로잡기·불이익) → cluefix-2(마니또에게 한마디 얼버무리기 추가).
export const CLUE_FIX_ANNOUNCE_ID = "cluefix-2";
export function clueFixAnnounceText(phase) {
  const close = SCHEDULE.find((e) => e.kind === "close");
  const start = close ? `${shortDate(close.date)}${close.time ? ` ${close.time}` : ""}` : "";
  return {
    kicker: "운영진 안내",
    emoji: "📝",
    title: "단서는 사실대로, 지금 바로잡을 수 있어요",
    lead: "프로필 단서는 사실대로 답하는 것이 규칙이에요. 혹시 사실과 다르게 적은 단서가 있다면 지금 바로잡아 주세요.",
    items: [
      { label: "이미 공개된 단서", text: "내 프로필 탭의 \"사실과 다르면 바로잡기\"로 칸마다 한 번 고칠 수 있어요. 내 대상에게는 \"단서를 바로잡았다\"는 알림만 가고 내 이름은 나오지 않아요." },
      { label: "아직 공개되지 않은 단서", text: "공개 전까지 내 프로필 탭에서 그냥 고치고 저장하면 돼요(알림 없음)." },
      {
        label: "언제까지",
        text: phase === PHASE.RUNNING && start
          ? `최종 지목이 끝나기 전까지 고칠 수 있어요. 되도록 ${start} 최종 지목 시작 전에 고쳐 주세요.`
          : "최종 지목이 끝나기 전까지 고칠 수 있어요.",
      },
      { label: "마니또에게 한마디", text: "파트·이름·자리처럼 정체를 바로 묻는 질문을 받으면 답하지 않거나 얼버무려도 돼요. 이때 답이 사실과 다르더라도 불이익은 없어요(단서와 달라요). 그 밖의 한마디에는 평소처럼 답해 주세요." },
    ],
    warn: "송년회에서 마니또가 공개될 때 단서가 사실과 다르면 불이익을 받을 수 있어요.",
    again: "이 안내는 규칙 탭 맨 위 \"운영진 안내 다시 보기\"에서 다시 볼 수 있어요.",
    goLabel: "내 프로필에서 확인하기",
    go: "profile",
  };
}
