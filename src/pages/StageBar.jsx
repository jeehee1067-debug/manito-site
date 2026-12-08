// 송년회 진행 표시(사용자가 정함, 12/7): 공개 단계에 어느 탭에서나 맨 위에 "송년회 진행 중 : 지금 차례 2. 마니또 정체 공개 · 23/50쌍",
// 그리고 짝 공개 때 "내 차례" 알림(카드를 들고 일어날 사람에게).
// 발표 화면(Reveal.jsx Presenter)이 장면을 넘길 때 public/stage 문서 하나를 쓰고(lib/reveal.js stageInfo), 휴대폰은 그 1건만 구독한다.
// 큰 화면 없이 각자 휴대폰으로 본다(사용자가 정함, 12/8). 발표 화면은 장면을 넘기자마자 쓰고, 휴대폰 "따라 보기"가 뜸 들이는 연출을 직접 보여 준다.
// 그래서 "내가 공개됐어요" 알림은 실루엣이 걷힌 뒤에 뜨게 휴대폰에서 잠깐 기다린다(TURN_DELAY).
// 서버가 없어 사이트를 닫았거나 화면이 꺼진 휴대폰에는 뜨지 않는다(열면 그때의 차례가 보인다).
import { useEffect, useRef, useState } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import { db } from "../firebase.js";
import { stageLabel } from "../lib/reveal.js";
import { APP_BUILD } from "../lib/constants.js";

const TURN_DELAY = 2600; // 짝 공개 연출(실루엣 1초 + 번쩍임·색종이)이 지난 뒤
const seenKey = (uid) => `manito:turnSeen:${uid}`;
function loadSeen(uid) {
  try { return JSON.parse(localStorage.getItem(seenKey(uid)) || "[]"); } catch { return []; }
}
function saveSeen(uid, list) {
  try { localStorage.setItem(seenKey(uid), JSON.stringify(list.slice(-20))); } catch { /* 저장소를 못 쓰는 기기: 이번에 연 동안만 기억 */ }
}

// 맨 위 줄의 글
export function stageLine(stage) {
  if (!stage || stage.id === "end") return "";
  if (stage.sec === 0 && stage.id !== "cardWrite") return "송년회 진행 중 : 곧 시작해요";
  const pairs = stage.pairs ? ` · ${stage.pairs[0]}/${stage.pairs[1]}쌍` : "";
  return `송년회 진행 중 : 지금 차례 ${stageLabel(stage)}${pairs}`;
}

// "내 차례" 알림의 글(이름은 이미 발표된 사람뿐이다)
export function turnText(kind, aboutName) {
  if (kind === "ask") {
    return { title: "지금 내 차례예요!", body: "카드를 들고 자리에서 일어나 주세요. 곧 내 마니또가 공개돼요. 공개되면 마니또 자리로 가서 카드를 건네 주세요." };
  }
  if (kind === "last") {
    return { title: "내가 공개됐어요!", body: `${aboutName}님의 마니또로 공개됐어요. 일어나서 손을 흔들고 ${aboutName}님의 카드를 받아 주세요. 카드가 한 바퀴를 돌아 나에게 왔어요!` };
  }
  return { title: "내가 공개됐어요! 다음은 내 차례", body: `${aboutName}님의 마니또로 공개됐어요. 일어나서 손을 흔들고 ${aboutName}님의 카드를 받아 주세요. 그다음은 내 차례예요. 내 카드를 들고 계세요!` };
}

export default function StageBar({ myPid, uid, current, go, nameOf, hasResults }) {
  const [stage, setStage] = useState(null);
  useEffect(() => onSnapshot(doc(db, "public", "stage"), (s) => setStage(s.exists() ? s.data() : null), () => setStage(null)), []);
  const [seen, setSeen] = useState(() => loadSeen(uid));
  const btn = useRef(null);
  // 같은 사람이 "공개됨 → 다음 차례"로 이어지는 두 장면은 같은 알림(key)이라 한 번만 뜬다
  const key = myPid && stage?.turn === myPid ? `${stage.turnKind}:${stage.about || ""}` : null;
  // "내가 공개됐어요"는 따라 보기에서 내 이름이 나온 뒤에(알림이 공개 장면을 먼저 가리지 않게)
  const [ripe, setRipe] = useState(null);
  useEffect(() => {
    if (!key) return undefined;
    const t = setTimeout(() => setRipe(key), key.startsWith("ask:") ? 0 : TURN_DELAY);
    return () => clearTimeout(t);
  }, [key]);
  const open = key && ripe === key && !seen.includes(key) ? key : null;
  useEffect(() => { if (open) btn.current?.focus({ preventScroll: true }); }, [open]);

  const line = stageLine(stage);
  // 발표가 시작되면(또는 발표 중에 사이트를 열면) 결과 탭으로 한 번 옮긴다: 큰 화면 없이 각자 휴대폰으로 보므로(참여자만)
  const moved = useRef(false);
  useEffect(() => {
    if (moved.current || !line || !myPid || !hasResults) return;
    moved.current = true;
    if (current !== "reveal") go("reveal");
  }, [line]); // eslint-disable-line react-hooks/exhaustive-deps
  const close = () => { const next = [...seen, open]; saveSeen(uid, next); setSeen(next); };
  // 발표 화면이 더 새 코드로 돌고 있으면(행사 직전에 고친 것이 있을 때) 이 휴대폰은 예전 화면이다: 새로 고침을 권한다(저절로 새로 고치지는 않는다)
  const stale = Number(stage?.build) > APP_BUILD;
  const t = open ? turnText(stage.turnKind, stage.about ? nameOf(stage.about) : "") : null;
  return (
    <>
      {line && (
        <div className="stage-bar" role="status">
          <span className="stage-live" aria-hidden="true" />
          <span className="stage-text">{line}</span>
          {hasResults && current !== "reveal" && <button type="button" className="pk-btn sm" onClick={() => go("reveal")}>발표 보기</button>}
        </div>
      )}
      {stale && (
        <div className="stage-bar is-stale" role="alert">
          <span className="stage-text">사이트가 새로 바뀌었어요. 새로 고침 해야 발표가 제대로 보여요.</span>
          <button type="button" className="pk-btn sm" onClick={() => window.location.reload()}>새로 고침</button>
        </div>
      )}
      {t && (
        <div className="gold-pop-backdrop" role="dialog" aria-modal="true" aria-labelledby="turn-pop-title">
          <div className="gold-pop is-turn">
            <p className="gold-pop-kicker">송년회 · 2. 마니또 정체 공개</p>
            <p className="gold-pop-emoji" aria-hidden="true">💌</p>
            <h2 id="turn-pop-title" className="gold-pop-title">{t.title}</h2>
            <p>{t.body}</p>
            <button ref={btn} type="button" className="pk-btn main gold-pop-btn" onClick={close}>확인</button>
          </div>
        </div>
      )}
    </>
  );
}
