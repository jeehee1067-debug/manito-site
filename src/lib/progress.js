// "모두의 미션 진행"(사용자가 정함, 11/24: "참여 의지를 북돋기 위해 얼마나 많은 마니또가 이미 미션을 완료했는지, 아주 간략하고 명확하게",
// 같은 날 "정확히 몇 명 중 몇 명이 아니라 비율로").
// 참여자는 남의 미션 문서를 읽을 수 없어서, 운영자·공동 운영자 화면(progressDigest.js ProgressWriter)이 세어 완료율만 public/progress에 적어 둔다:
//   { v: 2, at, weeks: { "1": 완료율(0~100 정수), "2": …, "3": … } }  — 완료한 마니또 수 ÷ 그 주차에 참여 중이던 가입자 수(중도 이탈은 빠진 주차부터 뺌, activeInWeek).
//   인원 수는 적지 않는다(참여자가 직접 읽어도 안 보이게).
// 부서 전체 비율만 담는다. 파트별 숫자는 넣지 않는다(실시간 파트 숫자로 마니또의 파트가 드러나지 않게 — 파트 순위는 운영자가 금요일에 발표).
// 여기에는 Firestore를 부르는 코드가 없다(tests/logic.test.js).

export const PROGRESS_EVERY = 5 * 60 * 1000; // 운영자 화면이 다시 세는 간격(화면이 보이는 동안만)

// 센 숫자 → 문서에 적을 완료율. joined: 가입한 사람 수, done: { "주차": 완료한 마니또 수 }
export function progressPercents(joined, done = {}) {
  if (!(joined > 0)) return {};
  return Object.fromEntries(Object.entries(done).map(([w, n]) => [w, Math.min(100, Math.round((n / joined) * 100))]));
}

// 그 주차에 참여 중이던 사람인지(완료율의 분모). 사용자가 정함, 12/1: "2주차 미션 완료율 100퍼센트 아니야" —
// 중도 이탈한 사람을 가입 인원으로 계속 세어서, 빠진 뒤 주차의 완료율이 모두 완료해도 100%가 되지 않았다(51명 중 50명 = 98%).
// 이제 중도 이탈한 사람은 빠진 주차부터 분모에서 뺀다: 이어 붙이기 기록(meta/handover)이 있으면 fromSlot 전 주차까지는 참여 중,
// 기록 없이 중도 이탈 표시만 있으면 모든 주차에서 뺀다. r: 명단 { pid, uid, dropout }, items: handoverItems(meta/handover)
export function activeInWeek(r, week, items = []) {
  if (!r?.uid) return false;
  if (!r.dropout) return true;
  return items.some((it) => it.left === r.pid && Number(week) < Number(it.fromSlot));
}

// 개수 집계(가입 인원·주차별 완료 수)에서 그 주차에 참여하지 않던 중도 이탈자를 분모·분자에서 빼고 완료율을 낸다.
// joined: uid 있는 명단 수, done: { "주차": 완료 수 }, drops: 중도 이탈 표시가 있는 명단 [{ pid, uid, dropout }], missions: { pid: giverMissions(drops의 것만) }
// 운영자 화면(progressDigest.js)과 결산 그림(tools/report/compute.js)이 같이 쓴다.
export function activePercents({ joined = 0, done = {}, drops = [], missions = {}, items = [] }) {
  const out = {};
  for (const [w, n] of Object.entries(done)) {
    const gone = drops.filter((r) => r.uid && r.dropout && !activeInWeek(r, w, items));
    const doneGone = gone.filter((r) => missions[r.pid]?.done?.[w] === true).length;
    Object.assign(out, progressPercents(joined - gone.length, { [w]: Math.max(0, n - doneGone) }));
  }
  return out;
}

// 다시 쓸 필요가 있는지(시각 at은 빼고 주차별 완료율만 비교)
export function sameProgress(a, b) {
  if (!a || !b || a.v !== b.v) return false;
  const wa = a.weeks || {}, wb = b.weeks || {};
  const keys = new Set([...Object.keys(wa), ...Object.keys(wb)]);
  return [...keys].every((k) => wa[k] === wb[k]);
}

/**
 * 화면에 보일 값. data: public/progress 문서(없으면 null), week: 지금 열린 주차.
 * 반환 null(보일 것 없음) 또는 { week, pct(0~100 정수), past: [{ week, pct }](지난 주차, 주차 순), at(Date|null) }
 */
export function progressView(data, week = 1) {
  if (!data) return null;
  // 예전 모양(v1: 가입 인원·완료 인원)이 남아 있으면 비율로 바꿔 쓴다(운영자 화면이 다시 열리면 v2로 다시 쓴다)
  const weeks = data.v === 1 || data.joined != null ? progressPercents(data.joined, data.weeks || {}) : data.weeks || {};
  if (weeks[String(week)] == null) return null; // 이번 주차를 아직 세지 않았다(주차가 막 바뀐 때) — 지난 숫자를 이번 주처럼 보이지 않게
  const past = Object.keys(weeks).map(Number).filter((w) => w < week).sort((a, b) => a - b).map((w) => ({ week: w, pct: weeks[String(w)] }));
  const at = data.at?.toDate ? data.at.toDate() : null;
  return { week, pct: weeks[String(week)], past, at };
}
