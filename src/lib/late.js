// 미션 늦게 열어 주기(사용자가 정함, 12/8: 3주차 미션을 못 한 한 사람에게 "예외적으로 오늘 내로 할 수 있게").
// 처음 운영자가 최종 지목 단계에 lateOpen/{사람}에 끝나는 시각(until)을 적으면, 그 사람만 그 시각 전까지 3주차 미션을 한다
// (보안 규칙 20261208 lateOpen(), 운영 화면 Admin.jsx LateOpen, 참여자 화면 App.jsx Session → useApp().late).
export const LATE_SLOT = 3;
export const LATE_MAX_HOURS = 48; // 보안 규칙의 duration.value(48, 'h')와 같아야 한다(npm test가 확인)

// 끝나는 시각을 화면에 적을 글자: "12/8 23:59" (이 기기 시계 기준)
export function lateLabel(ms) {
  const d = new Date(ms);
  const two = (n) => String(n).padStart(2, "0");
  return `${d.getMonth() + 1}/${d.getDate()} ${two(d.getHours())}:${two(d.getMinutes())}`;
}

// 운영 화면의 기본값: 오늘 23:59(이 기기 시계). 이미 23시 30분이 지났으면 지금부터 2시간 뒤
export function defaultLateUntil(now = Date.now()) {
  const d = new Date(now);
  d.setHours(23, 59, 0, 0);
  return d.getTime() - now > 30 * 60e3 ? d.getTime() : now + 2 * 3600e3;
}

// 운영 화면이 저장 전에 보는 것: 끝나는 시각이 쓸 수 있는 값인지(지금보다 뒤, 48시간 안)
export function lateUntilProblem(until, now = Date.now()) {
  if (!until) return "끝나는 시각을 정해 주세요.";
  if (until <= now) return "끝나는 시각이 이미 지났어요.";
  if (until >= now + LATE_MAX_HOURS * 3600e3) return `끝나는 시각은 지금부터 ${LATE_MAX_HOURS}시간 안이어야 해요.`;
  return "";
}

// 운영 화면의 고를 수 있는 사람: 가입했고 빠지지 않았으며 3주차를 아직 완료하지 않은 마니또
// rows = pairs.js pairRows, joined = 가입한 사람 번호 Set
export function lateCandidates(rows, joined) {
  return rows.filter((r) => !r.left && joined.has(r.giverPid) && r.slots?.[LATE_SLOT]?.done !== true);
}

// 이미 3주차를 완료한 사람(사용자가 정함, 12/9: 완료한 참여자가 대상에게 쪽지를 더 보내고 싶어 해서 — "열어줄 수 있어?").
// 열어 주면 그 사람은 정한 시각까지 3주차 칸의 "쪽지 더 보내기"만 쓴다(완료 표시·응모권은 그대로, 주차마다 5건 한도도 그대로). 보안 규칙은 그대로(missionTime())
export function lateNoteCandidates(rows, joined) {
  return rows.filter((r) => !r.left && joined.has(r.giverPid) && r.slots?.[LATE_SLOT]?.done === true);
}

// 운영 화면 목록의 상태: "done" 완료함 / "open" 열려 있음 / "over" 시각이 지남
export function lateState(untilMs, done, now = Date.now()) {
  return done ? "done" : untilMs > now ? "open" : "over";
}
