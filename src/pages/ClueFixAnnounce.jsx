// 단서 바로잡기 안내 팝업(사용자가 정함, 12/1): 모든 참여자에게 한 번 — "사실과 다르게 적은 단서는 지금 바로잡을 수 있다,
// 송년회에서 공개될 때 사실과 다르면 불이익을 받을 수 있다". 누가 거짓으로 썼는지 모르므로 모두에게 같은 글(lib/clueFix.js clueFixAnnounceText).
// Firestore를 읽지 않는다. 미션 진행·최종 지목 단계(바로잡을 수 있는 동안)에만, 기기·계정마다 한 번
// (localStorage manito:announceSeen = ["안내ID:uid", …]. E2E는 "*"를 넣어 모든 계정에서 안 띄운다 — e2e/helpers.cjs).
import { useEffect, useRef, useState } from "react";
import { PHASE } from "../lib/constants.js";
import { CLUE_FIX_ANNOUNCE_ID, clueFixAnnounceText } from "../lib/clueFix.js";

const KEY = "manito:announceSeen";
function loadSeen() {
  try { const v = JSON.parse(localStorage.getItem(KEY) || "[]"); return Array.isArray(v) ? v : []; } catch { return []; }
}
function saveSeen(list) {
  try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* 저장소를 못 쓰는 기기: 이번에 연 동안만 기억 */ }
}

export default function ClueFixAnnounce({ uid, phase, go }) {
  const on = phase === PHASE.RUNNING || phase === PHASE.GUESSING;
  const me = `${CLUE_FIX_ANNOUNCE_ID}:${uid}`;
  const [seen, setSeen] = useState(loadSeen);
  const btn = useRef(null);
  const show = on && !seen.includes(me) && !seen.includes("*");
  useEffect(() => { if (show) btn.current?.focus(); }, [show]);
  if (!show) return null;

  const t = clueFixAnnounceText(phase);
  const close = () => { const next = [...new Set([...loadSeen(), me])]; saveSeen(next); setSeen(next); };
  const open = () => { close(); go(t.go); };
  return (
    <div className="gold-pop-backdrop" role="dialog" aria-modal="true" aria-labelledby="announce-pop-title">
      <div className="gold-pop is-angel is-notice is-announce">
        <p className="gold-pop-kicker">{t.kicker}</p>
        <p className="gold-pop-emoji" aria-hidden="true">{t.emoji}</p>
        <h2 id="announce-pop-title" className="gold-pop-title">{t.title}</h2>
        <p>{t.lead}</p>
        <ul className="angel-pop-list">{t.items.map((x) => <li key={x}>{x}</li>)}</ul>
        <p className="announce-warn" role="note"><b>⚠ {t.warn}</b></p>
        <div className="angel-pop-actions">
          <button ref={btn} type="button" className="pk-btn main gold-pop-btn" onClick={open}>{t.goLabel}</button>
          <button type="button" className="pk-btn sm ghost" onClick={close}>확인</button>
        </div>
      </div>
    </div>
  );
}
