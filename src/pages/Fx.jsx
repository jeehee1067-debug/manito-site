// 공개 순간의 이펙트(사용자가 정함, 12/7: "마니또 공개 / 수상자 공개 할 때 이펙트 멋있게").
// 번쩍임(Flash) → 색종이 폭죽(Burst) → 내리는 색종이(Rain), 캐릭터 뒤 금빛 햇살(Rays).
// 모두 CSS 애니메이션이고(styles.css "공개 이펙트"), 화면 전체를 덮는 고정 레이어(.fx-layer)에 그려서
// 장면의 높이·스크롤에 영향을 주지 않는다. "움직임 줄이기"를 켠 기기에서는 레이어를 통째로 숨긴다.
// 소리는 넣지 않았다(브라우저가 자동 재생을 막고, 현장 음향과 겹친다).

const TONES = {
  gold: ["#f2c94c", "#ffe08a", "#ffffff", "#e2574c", "#5fbf7f", "#ff9ecb"],
  // 끝까지 들키지 않은 마니또: 차가운 색
  hide: ["#6fb6ff", "#b8a5ff", "#ffffff", "#9fe3ff", "#d9e6ff"],
};
// 번호로 정해지는 가짜 난수: 다시 그려도 같은 모양이라 조각이 튀지 않는다
const rnd = (i, k) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };

// 화면 전체를 덮는 이펙트 레이어. key를 바꾸면 처음부터 다시 터진다
export function FxLayer({ children }) {
  return <div className="fx-layer" aria-hidden="true">{children}</div>;
}

// 번쩍임
// soft: 약하게(짝 공개처럼 여러 번 이어지는 장면)
export function Flash({ at = 0, y = 40, soft = false }) {
  return <span className="fx-flash" style={{ "--d": `${at}s`, "--fx-y": `${y}%`, "--fx-o": soft ? 0.45 : 1 }} />;
}

// 한 점에서 사방으로 터졌다가 떨어지는 색종이. x·y는 화면에서의 위치(%), size는 퍼지는 정도(1 = 보통)
export function Burst({ at = 0, n = 40, x = 50, y = 40, size = 1, tone = "gold" }) {
  const colors = TONES[tone] || TONES.gold;
  return (
    <span className="fx-burst" style={{ left: `${x}%`, top: `${y}%` }}>
      {Array.from({ length: n }, (_, i) => {
        const a = (i / n) * Math.PI * 2 + rnd(i, 1) * 0.5;
        const dist = (14 + rnd(i, 2) * 34) * size;
        const round = rnd(i, 7) > 0.7;
        return (
          <i key={i} style={{
            "--x": `${(Math.cos(a) * dist).toFixed(1)}vmin`,
            "--y": `${(Math.sin(a) * dist * 0.8 - 6 * size).toFixed(1)}vmin`,
            "--g": `${(16 + rnd(i, 3) * 22).toFixed(1)}vmin`,
            "--r": `${Math.round((rnd(i, 4) - 0.5) * 900)}deg`,
            "--c": colors[i % colors.length],
            "--d": `${(at + rnd(i, 5) * 0.12).toFixed(2)}s`,
            "--t": `${(1.3 + rnd(i, 6) * 0.9).toFixed(2)}s`,
            width: round ? 9 : 7 + Math.round(rnd(i, 8) * 5),
            height: round ? 9 : 11 + Math.round(rnd(i, 9) * 6),
            borderRadius: round ? "50%" : 2,
          }} />
        );
      })}
    </span>
  );
}

// 위에서 내리는 색종이. loop면 장면에 머무는 동안 계속(1등), 아니면 times번 내리고 끝
export function Rain({ at = 0, n = 48, loop = false, times = 1, tone = "gold" }) {
  const colors = TONES[tone] || TONES.gold;
  return (
    <span className="fx-rain">
      {Array.from({ length: n }, (_, i) => (
        <i key={i} style={{
          left: `${(rnd(i, 11) * 100).toFixed(1)}%`,
          "--sway": `${Math.round((rnd(i, 12) - 0.5) * 16)}vw`,
          "--r": `${Math.round((rnd(i, 13) - 0.5) * 1400)}deg`,
          "--c": colors[i % colors.length],
          "--d": `${(at + rnd(i, 14) * 2.4).toFixed(2)}s`,
          "--t": `${(2.6 + rnd(i, 15) * 2).toFixed(2)}s`,
          "--n": loop ? "infinite" : times,
          width: 7 + Math.round(rnd(i, 16) * 5),
          height: 11 + Math.round(rnd(i, 17) * 7),
        }} />
      ))}
    </span>
  );
}

// 캐릭터 뒤에서 도는 금빛 햇살(.pres-spot 안에 넣는다)
export function Rays({ at = 0 }) {
  return <span className="fx-rays" aria-hidden="true" style={{ "--d": `${at}s` }} />;
}

// 휴대폰 결과 탭의 축하(내 마니또가 열린 순간, 내가 상에 뽑힌 순간): 기기마다 한 번만 터진다
const seenKey = (uid) => `manito:fxSeen:${uid}`;
function loadSeen(uid) {
  try { return JSON.parse(localStorage.getItem(seenKey(uid)) || "[]"); } catch { return []; }
}
export function fxSeen(uid, id) { return loadSeen(uid).includes(id); }
export function markFx(uid, id) {
  try { localStorage.setItem(seenKey(uid), JSON.stringify([...new Set([...loadSeen(uid), id])].slice(-20))); } catch { /* 저장소를 못 쓰는 기기: 열 때마다 터진다 */ }
}
