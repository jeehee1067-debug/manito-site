// 로그인 없이 보는 결산 영상(사용자가 정함, 12/9: "로그인 안 해도 결산은 다 같이 볼 수 있게" — 휴대폰에서 로그인이 안 되는 사람이 있어서).
// 운영자가 "링크 만들기"를 누르면 추측할 수 없는 열쇠(OPEN_KEY_LEN자)를 만들고, 결산 영상에 쓰는 것만
// open/{열쇠}(숫자·캐릭터 번호·지금 화면 이름), open/{열쇠}_idx(사진 설명), open/{열쇠}_p{번호}(사진)에 복사한다.
// 보안 규칙 20261209: open/*은 한 건 읽기(get)만 누구에게나 열려 있고 목록은 운영자만 — 열쇠(링크)를 모르면 읽을 수 없다.
// 이름·짝·응모권은 넣지 않는다(결산 영상에 나오는 것만: 숫자, 캐릭터 번호, 운영자가 올린 사진과 그 설명·후기 글).
// 열쇠는 운영자만 읽는 meta/openRecap({ key, n, at })에 둔다. "링크 닫기"는 복사한 문서를 모두 지운다.
// 여기는 계산만(Firestore 읽기·쓰기는 openRecapStore.js).

export const OPEN_PARAM = "recap"; // 주소: …/?recap=열쇠
export const OPEN_KEY_LEN = 24; // 보안 규칙의 id.size() >= 24와 같아야 한다(npm test)
export const OPEN_DONE = "done"; // rf 값: 발표가 결산 영상을 지나감(그 뒤에는 각자 다시 볼 수 있다)
const KEY_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
const KEY_RE = new RegExp(`^[A-Za-z0-9]{${OPEN_KEY_LEN},64}$`);

export const isOpenKey = (k) => typeof k === "string" && KEY_RE.test(k);
// 열쇠 만들기. bytes: 테스트용(없으면 crypto)
export function newOpenKey(bytes = null) {
  const b = bytes || crypto.getRandomValues(new Uint8Array(OPEN_KEY_LEN));
  return Array.from(b.slice(0, OPEN_KEY_LEN), (x) => KEY_CHARS[x % KEY_CHARS.length]).join("");
}
// 주소에서 열쇠 읽기(모양이 맞을 때만)
export function openKeyFrom(search) {
  try {
    const k = new URLSearchParams(search || "").get(OPEN_PARAM);
    return isOpenKey(k) ? k : null;
  } catch {
    return null;
  }
}
export const openUrl = (origin, pathname, key) => `${origin}${pathname}?${OPEN_PARAM}=${key}`;
export const openIndexId = (key) => `${key}_idx`;
export const openPhotoId = (key, i) => `${key}_p${i}`;

// 발표 화면이 남기는 화면 이름: 결산 영상 장면이면 지금 화면, 그 앞이면 ""(곧 시작), 지나갔으면 OPEN_DONE
export function openRfOf(slides, i, rf) {
  const at = slides.findIndex((s) => s.type === "intro");
  if (at < 0) return OPEN_DONE;
  return i === at ? rf || "" : i > at ? OPEN_DONE : "";
}
// 보는 쪽: rf → { mode, frame }. wait(곧 시작 — 첫 화면에 머문다) / follow(운영자가 띄운 화면) / free(끝남 — 각자 다시 보기)
export function openMode(rf) {
  if (rf === OPEN_DONE) return { mode: "free", frame: "" };
  if (typeof rf === "string" && rf !== "") return { mode: "follow", frame: rf };
  return { mode: "wait", frame: "open" };
}
// 영상이 쓰는 숫자만 고른다(결과 문서의 stats에는 다른 값도 있다 — 지목 수·맞힌 수 같은 것은 넣지 않는다)
export function openStats(stats = {}) {
  const pick = {};
  for (const k of ["people", "missions", "reviews", "likes", "angelMissions", "recap"]) if (stats[k] != null) pick[k] = stats[k];
  return pick;
}
// 캐릭터 번호: 영상에 나오는 사람(faces)의 것만
export function openFaces(stats = {}, avatars = {}) {
  const out = {};
  for (const pid of stats.recap?.faces || []) {
    const v = avatars[pid]?.avatar;
    if (Number.isInteger(v)) out[pid] = v;
  }
  return out;
}
