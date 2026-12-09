// 재촉(사용자가 정함: "미션을 했는데 대상이 인증을 안 눌러준 경우나 아직 미션을 안 한 경우 재촉하는 알림, 인증 안 한 경우는 메일도").
// 사이트에는 서버가 없어 휴대폰 알림(푸시)은 보낼 수 없다. 대신
//  - 참여자 화면: 사이트를 열면 어느 탭에서나 맨 위에 "할 일" 줄이 뜬다(App.jsx ReminderBar ← myReminders)
//  - 운영 화면: 운영자의 회사 메일로 보내는 "재촉 메일"(InviteMail.jsx ReminderMail ← reminderTargets·reminderMessage)
// 여기에는 Firestore를 부르는 코드가 없다(tests/logic.test.js).
import { MISSION_SLOTS, PHASE, TO_MANITO_MAX, cardFlow } from "./constants.js";

const millis = (t) => (t?.toMillis ? t.toMillis() : typeof t === "number" ? t : t?.seconds ? t.seconds * 1000 : Date.now());
/**
 * 내 마니또가 "먼저 알린 것"에 내가 답해야 하는지(사용자가 정함, 11/27: 메뉴판 형식 미션을 알리는 방법).
 * inbox: 내 앞으로 온 deliveries, talks: 내가 보낸 "마니또에게 한마디"(toManito where receiverPid == 나), mine: 내 인증
 * 이번 주차에 ① 완료 알림 없이 먼저 온 쪽지(메뉴판·예고일 수 있다) 또는 ② 메뉴판 카드의 완료 알림(아직 인증 전)이 왔고,
 * 그 뒤로 내가 이번 주 한마디를 보내지 않았으며 아직 보낼 수 있으면 [주차]. 아니면 [].
 */
export function replyReminder({ inbox = [], talks = null, mine = null, week = 1, phase }) {
  if (!(phase === PHASE.RUNNING || phase === PHASE.GUESSING) || !talks) return [];
  const thisWeek = inbox.filter((d) => d.slot === week && !d.hidden);
  const done = thisWeek.some((d) => d.kind === "mission" || d.kind === "praise");
  const redeemed = (mine || []).some((r) => r.slot === week);
  const asks = thisWeek.filter((d) => (d.kind === "note" && !done) || (d.kind === "mission" && cardFlow(d.card) === "menu" && !redeemed));
  if (!asks.length) return [];
  const mineWeek = talks.filter((t) => t.slot === week);
  if (mineWeek.length >= TO_MANITO_MAX) return [];
  const lastAsk = Math.max(...asks.map((d) => millis(d.createdAt)));
  const lastTalk = mineWeek.length ? Math.max(...mineWeek.map((t) => millis(t.createdAt))) : 0;
  return lastTalk >= lastAsk ? [] : [week];
}

// 주차별 추측을 할 일로 띄우는 때(사용자가 정함, 11/23): 그 주 단서 2개가 공개된 뒤부터 그 주차가 닫힐 때까지(미션 진행 단계).
// 단서는 금요일에 주차마다 2개씩 나가므로(공개 개수 ≤ 2 × 주차) "공개 개수 ≥ 2 × 주차" = 이번 주 단서가 나왔다.
export const guessReminderOpen = ({ phase, week = 1, cluesReleased = 0 }) => phase === PHASE.RUNNING && cluesReleased >= 2 * week;

/**
 * 참여자 본인의 할 일.
 * inbox: 내 앞으로 온 deliveries, mine: 내 인증(redemptions where receiverPid == 나, 아직 못 읽었으면 null),
 * missions: giverMissions/{나}(아직 못 읽었으면 null), week: 열린 주차, phase: 단계,
 * guesses: midGuesses/{나}의 guesses({ "주차": pid }, 아직 못 읽었으면 null), cluesReleased: 공개된 단서 수
 * 반환 { toVerify: [주차] — 내 마니또가 완료를 알렸는데 내가 아직 인증하지 않은 주차(인증은 단계 1~2),
 *        toDo: [주차] — 지금 열린 주차를 내가 마니또로서 아직 완료하지 않았으면 그 주차(미션은 단계 1, 지난 주차는 마감이라 넣지 않는다),
 *        toGuess: [주차] — 이번 주 단서가 나왔는데 이번 주차 추측(내 마니또가 누구인지)을 아직 남기지 않았으면 그 주차 }
 */
export function myReminders({ inbox = [], mine = null, missions = null, week = 1, phase, guesses = null, cluesReleased = 0 }) {
  const canVerify = phase === PHASE.RUNNING || phase === PHASE.GUESSING;
  const sentSlots = [...new Set(inbox.filter((d) => (d.kind === "mission" || d.kind === "praise") && !d.hidden && d.slot <= week).map((d) => d.slot))];
  const toVerify = canVerify && mine ? sentSlots.filter((s) => !mine.some((r) => r.slot === s)).sort((a, b) => a - b) : [];
  const toDo = phase === PHASE.RUNNING && missions ? MISSION_SLOTS.filter((s) => s === week && missions.done?.[s] !== true) : [];
  const toGuess = guesses && guessReminderOpen({ phase, week, cluesReleased }) && !guesses[String(week)] ? [week] : [];
  return { toVerify, toDo, toGuess };
}

/**
 * 운영 화면 재촉 메일의 받는 사람.
 * rows: pairs.js pairRows 결과, roster: 명단 원본(운영자만 읽음: pid, name, email, uid, dropout)
 * kind "verify": 마니또가 완료를 알렸는데 대상이 아직 인증하지 않은 주차가 있는 대상
 *   (상태 sent, 그리고 사이트가 전달한 칭찬 카드 auto — 마니또 쪽은 인정되지만 대상 본인의 인증 응모권은 인증해야 생긴다.
 *    "받은 게 없어요"로 신고했거나 운영자가 확인한 주차는 넣지 않는다)
 * kind "mission": 지금 열린 주차를 아직 완료하지 않은 마니또(지난 주차는 마감이라 넣지 않는다)
 * kind "guess": 최종 지목을 아직 하지 않은 사람(짝 현황의 guessPid가 없는 대상. 짝을 이어 붙여 빠진 사람의 줄은 뺀다). slots는 빈 배열
 * 가입 안 한 사람과 중도 이탈로 표시한 사람은 뺀다.
 * 반환 [{ pid, name, email, slots: [주차] }] (이름순)
 */
export function reminderTargets(rows = [], roster = [], { kind, week = 1 }) {
  const byPid = Object.fromEntries(roster.map((r) => [r.pid, r]));
  const slotsOf = new Map();
  const add = (pid, slot) => slotsOf.set(pid, [...(slotsOf.get(pid) || []), slot]);
  for (const row of rows) {
    if (kind === "guess") {
      if (!row.left && row.receiverPid && !row.guessPid && !slotsOf.has(row.receiverPid)) slotsOf.set(row.receiverPid, []);
      continue;
    }
    for (const [k, s] of Object.entries(row.slots || {})) {
      const slot = Number(k);
      if (slot > week) continue;
      if (kind === "verify" && (s.status === "sent" || s.status === "auto")) add(s.receiverPid || row.receiverPid, slot); // 그 주차의 대상(중도 이탈로 바뀐 경우)
      if (kind === "mission" && !s.done && slot === week && s.status !== "left") add(row.giverPid, slot);
    }
  }
  return [...slotsOf]
    .map(([pid, slots]) => ({ pid, name: byPid[pid]?.name || pid, email: byPid[pid]?.email || "", slots: [...new Set(slots)].sort((a, b) => a - b), r: byPid[pid] }))
    .filter((x) => x.r && x.r.uid && !x.r.dropout)
    .map(({ r, ...x }) => x)
    .sort((a, b) => a.name.localeCompare(b.name, "ko"));
}

/**
 * 재촉 메일 제목·본문(받는 사람 모두에게 같은 글 — 숨은 참조로 한 번에 보내므로 누구의 마니또인지·몇 주차인지 적지 않는다).
 * url: 사이트 주소, deadline: 지금 열린 주차의 미션 마감("11/24(화) 11:00", constants.js weekDeadline). kind "guess"는 최종 지목 마감(GUESS_DUE.label)
 */
export function reminderMessage({ kind, url, deadline }) {
  if (kind === "guess") {
    return {
      subject: `[S1FA 마니또] 최종 지목을 아직 안 하셨어요${deadline ? ` (${deadline}까지)` : ""}`,
      body: [
        "안녕하세요! 내 마니또가 누구인지 고르는 \"최종 지목\"을 아직 하지 않으셔서 안내드려요.",
        "",
        ...(deadline ? [`▶ 최종 지목은 ${deadline}까지 받아요. 그 전에 꼭 지목해 주세요.`] : []),
        "▶ 사이트 → \"추리 보드\" → 용의자 보드 아래 \"최종 지목\"에서 내 마니또라고 생각하는 사람을 고르고 \"이 사람으로 지목\"을 눌러 주세요. 1분이면 돼요.",
        `▶ 사이트: ${url}`,
        "",
        "- 맞히면 응모권 +1장이에요. 지목하지 않으면 정답 응모권이 없어요(틀려도 깎이는 것은 없어요).",
        "- 마지막 단서로 내 마니또의 파트가 공개돼 있어요. 마감 전까지는 바꿀 수 있어요.",
        "- 받은 미션 인증·카드 확인도 최종 지목과 함께 닫혀요. 아직 안 한 것이 있으면 같이 해 주세요.",
        "(아직 지목하지 않은 분들께 함께 보내는 안내예요. 누가 마니또인지는 운영진만 알아요.)",
      ].join("\n"),
    };
  }
  if (kind === "verify") {
    return {
      subject: "[S1FA 마니또] 받은 미션 인증을 기다리고 있어요",
      body: [
        "안녕하세요! 마니또가 보낸 미션이 아직 인증되지 않아 안내드려요.",
        "",
        "▶ 사이트 → \"추리 보드\" → \"인증하기\"에 쪽지에 적힌 4자리 코드와 후기(20자 이상)를 넣어 주세요.",
        "   받은 쪽지 옆 \"이 코드로 인증하기\"를 누르면 코드가 바로 들어가요.",
        `▶ 사이트: ${url}`,
        "",
        "[왜 필요한가요]",
        "- 인증해야 나의 응모권과 내 마니또의 응모권이 함께 쌓여요.",
        "- 지난 주차 미션도 최종 지목이 마감될 때까지 인증할 수 있어요.",
        "",
        "받은 것이 없거나 코드를 못 찾겠으면 추리 보드의 \"받은 게 없어요\"로 알려 주시거나 운영진에게 말씀해 주세요.",
        "(아직 인증하지 않은 분들께 함께 보내는 안내예요. 누가 마니또인지는 운영진만 알아요.)",
      ].join("\n"),
    };
  }
  return {
    subject: "[S1FA 마니또] 아직 완료를 알리지 않은 미션이 있어요",
    body: [
      "안녕하세요! 이번 주차 마니또 미션을 아직 \"완료 알리기\" 하지 않으셔서 안내드려요.",
      "",
      "▶ 사이트 → \"내 미션\"에서 카드를 고르고, 미션을 한 뒤 \"미션 완료 알리기\"를 눌러 주세요.",
      "   \"사이트 쪽지\" 카드는 쪽지 칸에 써서 보내면 끝이에요.",
      `▶ 사이트: ${url}`,
      "",
      `- 이번 주차 미션은 ${deadline || "다음 주차가 열릴 때"} 마감돼요. 마감된 주차는 나중에 몰아서 할 수 없어요.`,
      "- 미션을 하고 대상이 인증하면 내 응모권이 쌓여요.",
      "- 사정이 있어 참여가 어려우면 운영진에게 말씀해 주세요.",
      "(아직 완료하지 않은 분들께 함께 보내는 안내예요.)",
    ].join("\n"),
  };
}
