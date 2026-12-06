// 운영진 안내 팝업(사용자가 정함, 12/1): 모든 참여자에게 한 번 — 단서는 사실대로·지금 바로잡을 수 있다·공개될 때 사실과 다르면 불이익,
// 마니또에게 한마디에서 정체를 바로 묻는 질문에는 얼버무려도 불이익 없음. 누가 거짓으로 썼는지 모르므로 모두에게 같은 글(lib/clueFix.js).
// Firestore를 읽지 않는다. 미션 진행·최종 지목 단계에만, 기기·계정마다 한 번 저절로(localStorage manito:announceSeen = ["안내ID:uid", …].
// 안내 ID가 바뀌면 이미 본 사람에게도 한 번 더 뜬다. E2E는 "*"를 넣어 저절로 뜨지 않게 한다 — e2e/helpers.cjs).
// "다시 보기"(규칙 탭 맨 위, App.jsx openAnnounce): forced로 언제든 다시 띄운다. 운영자 계정은 저절로 뜨지 않고 다시 보기로만(미리 보기).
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

export default function ClueFixAnnounce({ uid, phase, go, auto = true, forced = false, onClose = () => {}, canGo = true }) {
  const on = phase === PHASE.RUNNING || phase === PHASE.GUESSING;
  const me = `${CLUE_FIX_ANNOUNCE_ID}:${uid}`;
  const [seen, setSeen] = useState(loadSeen);
  const btn = useRef(null);
  const show = forced || (auto && on && !seen.includes(me) && !seen.includes("*"));
  useEffect(() => { if (show) btn.current?.focus({ preventScroll: true }); }, [show]);
  if (!show) return null;

  const t = clueFixAnnounceText(phase);
  const close = () => {
    if (auto) { const next = [...new Set([...loadSeen(), me])]; saveSeen(next); setSeen(next); }
    onClose();
  };
  const open = () => { close(); go(t.go); };
  return (
    <div className="gold-pop-backdrop" role="dialog" aria-modal="true" aria-labelledby="announce-pop-title">
      <div className="gold-pop is-angel is-notice is-announce">
        <p className="gold-pop-kicker">{t.kicker}</p>
        <p className="gold-pop-emoji" aria-hidden="true">{t.emoji}</p>
        <h2 id="announce-pop-title" className="gold-pop-title">{t.title}</h2>
        <p>{t.lead}</p>
        <ul className="angel-pop-list">{t.items.map((x) => <li key={x.label}><b>{x.label}</b>: {x.text}</li>)}</ul>
        <p className="announce-warn" role="note"><b>⚠ {t.warn}</b></p>
        <p className="small muted">{t.again}</p>
        <div className="angel-pop-actions">
          {canGo && <button ref={btn} type="button" className="pk-btn main gold-pop-btn" onClick={open}>{t.goLabel}</button>}
          <button ref={canGo ? undefined : btn} type="button" className={canGo ? "pk-btn sm ghost" : "pk-btn main gold-pop-btn"} onClick={close}>확인</button>
        </div>
      </div>
    </div>
  );
}
