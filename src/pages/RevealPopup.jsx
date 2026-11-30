// 송년회 공개 단계에서 무대가 내 짝을 공개하는 순간 휴대폰에 뜨는 팝업(사용자가 정함, 11/30: "각자 핸드폰으로 정리되고 공개되는 화면 로직").
// 어느 탭에서나(App.jsx가 공개 단계의 참여자에게 띄움), 무대 발표가 진행 중일 때만(모두 공개된 뒤 처음 들어온 사람에게는 띄우지 않는다 — 결과 탭에서 본다).
//   "두근두근": 무대가 "○○님(나)의 마니또는…?"을 묻는 동안(이름 없음)
//   "내 마니또는 ○○": 무대에서 내 짝이 공개된 뒤 한 번
//   "내 정체도 공개됐어요": 무대에서 내가 마니또인 짝(내 대상의 차례)이 공개된 뒤 한 번
// 한 번 본 것은 이 기기에 기억한다(localStorage manito:revealSeen:{uid}, 다른 기기에서는 한 번 더 뜬다).
// 읽기: results/public 1건 구독. 결과 탭과 같은 문서라 Firestore가 한 구독으로 묶는다(장면을 넘길 때마다 1건).
import { useEffect, useMemo, useRef, useState } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import { db } from "../firebase.js";
import { useApp } from "../App.jsx";
import { buildSlides, revealedUpTo } from "../lib/reveal.js";
import { caughtView, recapStage, revealPopup } from "../lib/recap.js";
import { Avatar } from "../ui.jsx";

const seenKey = (uid) => `manito:revealSeen:${uid}`;
function loadSeen(uid) {
  try { return JSON.parse(localStorage.getItem(seenKey(uid)) || "[]"); } catch { return []; }
}
function saveSeen(uid, list) {
  try { localStorage.setItem(seenKey(uid), JSON.stringify(list)); } catch { /* 저장소를 못 쓰는 기기: 이번에 연 동안만 기억 */ }
}

export default function RevealPopup({ myPid, uid, go }) {
  const { nameOf } = useApp();
  const [r, setR] = useState(null);
  useEffect(() => onSnapshot(doc(db, "results", "public"), (s) => setR(s.exists() ? s.data() : null), () => setR(null)), []);
  const slides = useMemo(() => buildSlides(r, nameOf), [r, nameOf]);
  const stage = r ? recapStage(r, slides, revealedUpTo(r, slides), myPid) : null;
  const [seen, setSeen] = useState(() => loadSeen(uid));
  const kind = revealPopup(stage, seen);
  // "두근두근"은 무대가 그 장면에 머무는 동안 떠 있다(인터뷰 등으로 오래 머물 수 있어 닫을 수 있게). 다른 장면으로 넘어가면 다시 뜰 수 있다
  const [askClosed, setAskClosed] = useState(false);
  useEffect(() => { if (kind !== "asking") setAskClosed(false); }, [kind]);
  const btn = useRef(null);
  useEffect(() => {
    if (!kind) return;
    btn.current?.focus();
    try { navigator.vibrate?.(kind === "asking" ? 80 : [120, 60, 120]); } catch { /* 진동이 없는 기기 */ }
  }, [kind]);
  if (!kind || kind === "asking") {
    return kind === "asking" && !askClosed ? (
      <div className="gold-pop-backdrop reveal-pop-backdrop" role="dialog" aria-modal="true" aria-labelledby="reveal-pop-title">
        <div className="gold-pop is-reveal">
          <p className="gold-pop-kicker">지금 무대에서</p>
          <p className="gold-pop-emoji reveal-drum" aria-hidden="true">🥁</p>
          <h2 id="reveal-pop-title" className="gold-pop-title">두근두근! 내 마니또를 공개해요</h2>
          <p>무대를 봐 주세요!</p>
          <button ref={btn} type="button" className="pk-btn sm gold-pop-btn" onClick={() => setAskClosed(true)}>닫기</button>
        </div>
      </div>
    ) : null;
  }

  const close = () => {
    const next = [...new Set([...seen, kind])];
    saveSeen(uid, next);
    setSeen(next);
  };
  const toResult = () => { close(); go("reveal"); setTimeout(() => document.getElementById("my-recap")?.scrollIntoView({ block: "start" }), 50); };

  if (kind === "manito") {
    const guess = r.guesses?.[myPid] || null;
    const hit = guess && guess === stage.myManito;
    const noticed = r.noticed?.[myPid];
    return (
      <div className="gold-pop-backdrop reveal-pop-backdrop" role="dialog" aria-modal="true" aria-labelledby="reveal-pop-title">
        <div className={`gold-pop is-reveal${hit ? " is-win" : ""}`}>
          <p className="gold-pop-kicker">🎉 무대에서 공개됐어요</p>
          <div className="reveal-pop-avatar"><Avatar pid={stage.myManito} size={120} /></div>
          <h2 id="reveal-pop-title" className="gold-pop-title">내 마니또는 {nameOf(stage.myManito)}!</h2>
          <p>{!guess ? "최종 지목은 하지 않았어요" : hit ? (noticed && noticed < 4 ? `정답! ${noticed}주차부터 계속 맞혔어요` : "정답! 최종 지목으로 맞혔어요") : `내가 지목한 사람은 ${nameOf(guess)}님 — 감쪽같이 속았어요!`}</p>
          <div className="inline reveal-pop-btns">
            <button ref={btn} type="button" className="pk-btn main gold-pop-btn" onClick={close}>확인</button>
            <button type="button" className="pk-btn sm" onClick={toResult}>나의 3주 결산 보기</button>
          </div>
        </div>
      </div>
    );
  }

  const v = caughtView({ finalGuess: r.guesses?.[stage.myTarget] || null, myPid, noticed: r.noticed?.[stage.myTarget] });
  return (
    <div className="gold-pop-backdrop reveal-pop-backdrop" role="dialog" aria-modal="true" aria-labelledby="reveal-pop-title">
      <div className={`gold-pop is-reveal${v.caught ? "" : " is-win"}`}>
        <p className="gold-pop-kicker">🫣 내 정체도 공개됐어요</p>
        <div className="reveal-pop-avatar"><Avatar pid={stage.myTarget} size={120} /></div>
        <h2 id="reveal-pop-title" className="gold-pop-title">{v.caught ? "들켰어요!" : "끝까지 들키지 않았어요!"}</h2>
        <p>내 대상 {nameOf(stage.myTarget)}님의 최종 지목: {r.guesses?.[stage.myTarget] ? `${nameOf(r.guesses[stage.myTarget])}님` : "하지 않음"}</p>
        <div className="inline reveal-pop-btns">
          <button ref={btn} type="button" className="pk-btn main gold-pop-btn" onClick={close}>확인</button>
          <button type="button" className="pk-btn sm" onClick={toResult}>나의 3주 결산 보기</button>
        </div>
      </div>
    </div>
  );
}
