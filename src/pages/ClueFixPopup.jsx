// 단서 바로잡기 팝업(사용자가 정함, 12/1: "수정되면 대상자에게 수정된 게 있다고 팝업 띄워주고").
// 내 마니또가 공개된 단서를 바로잡으면 clueFixes/{나} = { last, slots, at }가 생긴다(보안 규칙 20261201, 나와 운영자만 읽는다).
// App.jsx Session이 이 문서 1건을 미션 진행·최종 지목 단계에 구독해 넘겨 준다(대부분 문서가 없다 = 읽기 1건).
// 바로잡을 때마다 at이 바뀌므로, 이 기기에서 본 시각(localStorage manito:clueFixSeen:{uid})보다 새로우면 다시 뜬다.
import { useEffect, useRef, useState } from "react";
import { PHASE } from "../lib/constants.js";
import { clueFixText, fixStamp, fixedSlots } from "../lib/clueFix.js";

const seenKey = (uid) => `manito:clueFixSeen:${uid}`;
function loadSeen(uid) {
  try { return Number(localStorage.getItem(seenKey(uid)) || 0); } catch { return 0; }
}
function saveSeen(uid, ms) {
  try { localStorage.setItem(seenKey(uid), String(ms)); } catch { /* 저장소를 못 쓰는 기기: 이번에 연 동안만 기억 */ }
}

export default function ClueFixPopup({ uid, fix, phase, released, go }) {
  const on = phase === PHASE.RUNNING || phase === PHASE.GUESSING;
  const [seen, setSeen] = useState(() => loadSeen(uid));
  const btn = useRef(null);
  const stamp = fixStamp(fix);
  const show = on && stamp > seen && fixedSlots(fix, released).length > 0;
  useEffect(() => { if (show) btn.current?.focus({ preventScroll: true }); }, [show]);
  if (!show) return null;

  const t = clueFixText(fix, released);
  const close = () => { saveSeen(uid, stamp); setSeen(stamp); };
  const open = () => {
    close();
    go(t.go);
    setTimeout(() => document.getElementById("clues")?.scrollIntoView({ block: "start" }), 80);
  };
  return (
    <div className="gold-pop-backdrop" role="dialog" aria-modal="true" aria-labelledby="cluefix-pop-title">
      <div className="gold-pop is-angel is-notice is-cluefix">
        <p className="gold-pop-kicker">{t.kicker}</p>
        <p className="gold-pop-emoji" aria-hidden="true">{t.emoji}</p>
        <h2 id="cluefix-pop-title" className="gold-pop-title">{t.title}</h2>
        <p>{t.lead}</p>
        <ul className="angel-pop-list">{t.items.map((x) => <li key={x}>{x}</li>)}</ul>
        <p className="small">{t.note}</p>
        <div className="angel-pop-actions">
          <button ref={btn} type="button" className="pk-btn main gold-pop-btn" onClick={open}>{t.goLabel}</button>
          <button type="button" className="pk-btn sm ghost" onClick={close}>확인</button>
        </div>
      </div>
    </div>
  );
}
