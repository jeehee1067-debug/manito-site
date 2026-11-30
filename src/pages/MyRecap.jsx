// 결과 탭 "나의 3주 결산"(사용자가 정함, 11/30: "각자 핸드폰으로 정리되고 공개되는 화면 로직").
// 카드 다섯 장을 옆으로 넘겨 본다. 무대(발표 화면)가 넘어가면서 카드가 하나씩 열리고, 새로 열린 카드로 넘어간다(무엇이 언제 열리는지는 lib/recap.js).
// 읽기: 공개 단계에서는 이 자료가 더 바뀌지 않으므로(쓰기는 모두 단계 4 이전에 닫힘) 이 페이지가 열려 있는 동안 한 번만 읽는다(결과 탭은 열 때마다 새로 만들어진다).
//   giverMissions/{나}·giverCodes/{나}·내 코드의 redemptions(최대 3)·내가 인증한 redemptions·후기의 feed 문서·midGuesses/{나}·내가 보낸 toManito·notices/{나}
//   = 한 사람에 많아야 약 25건. 나에게 온 쪽지·수호천사 미션·내 대상의 한마디는 App(Session)이 이미 구독한 것을 쓴다. 보안 규칙 변경 없음(모두 본인이 원래 읽는 문서).
import { useEffect, useRef, useState } from "react";
import { collection, doc, getDoc, getDocs, query, where } from "firebase/firestore";
import { db } from "../firebase.js";
import { useApp } from "../App.jsx";
import { LEVEL_LABEL } from "../lib/constants.js";
import { TICKET_RULES } from "../config/prizes.js";
import { caughtView, guessRows, recapNumbers, recapStage } from "../lib/recap.js";
import { Avatar, Dialogue, Giver, Panel, Target } from "../ui.jsx";

const cache = new Map(); // myPid → Promise(자료)
export function loadRecap(myPid) {
  if (!cache.has(myPid)) cache.set(myPid, fetchRecap(myPid).catch((err) => { cache.delete(myPid); throw err; }));
  return cache.get(myPid);
}
async function fetchRecap(myPid) {
  let failed = 0;
  const safe = (p) => p.catch(() => { failed++; return null; });
  const [m, c, mine, mid, said, notice] = await Promise.all([
    safe(getDoc(doc(db, "giverMissions", myPid))),
    safe(getDoc(doc(db, "giverCodes", myPid))),
    safe(getDocs(query(collection(db, "redemptions"), where("receiverPid", "==", myPid)))),
    safe(getDoc(doc(db, "midGuesses", myPid))),
    safe(getDocs(query(collection(db, "toManito"), where("receiverPid", "==", myPid)))),
    getDoc(doc(db, "notices", myPid)).catch(() => null), // 콘솔의 규칙이 예전 것이면 없는 것으로(대부분 문서가 없다)
  ]);
  const codes = c?.exists() ? c.data().codes || {} : {};
  const codeReds = Object.fromEntries(await Promise.all(Object.entries(codes).map(async ([slot, code]) => {
    const s = await safe(getDoc(doc(db, "redemptions", code)));
    return [slot, s?.exists() ? s.data() : null];
  })));
  const myReds = mine ? mine.docs.map((d) => d.data()) : [];
  const feedIds = [...new Set([...Object.values(codeReds), ...myReds].filter(Boolean).map((x) => x.feedId).filter(Boolean))];
  const feeds = Object.fromEntries((await Promise.all(feedIds.map(async (id) => {
    const s = await safe(getDoc(doc(db, "feed", id)));
    return [id, s?.exists() ? s.data() : null];
  }))).filter(([, v]) => v));
  return {
    missions: m?.exists() ? m.data() : {},
    codeReds,
    myReds,
    feeds,
    midGuesses: mid?.exists() ? mid.data().guesses || {} : {},
    toManitoSent: said ? said.docs.map((d) => d.data()) : [],
    notice: notice?.exists() ? notice.data() : null,
    failed,
  };
}

const lv = (card) => (card?.level && LEVEL_LABEL[card.level] ? `[${LEVEL_LABEL[card.level]}] ` : "");
const cardText = (card) => (card ? `${lv(card)}${card.label}${card.gold ? " ✨" : ""}` : "");

export default function MyRecap({ r, slides, upto, prizeLine }) {
  const { myPid, nameOf, inbox, angelInbox, fromReceiver } = useApp();
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let alive = true;
    loadRecap(myPid).then((d) => alive && setData(d)).catch(() => alive && setError(true));
    return () => { alive = false; };
  }, [myPid]);

  const stage = recapStage(r, slides, upto, myPid);
  const nums = data ? recapNumbers({ ...data, inbox, angelInbox, fromReceiver }) : null;
  const ticket = r.ticketDetail?.[myPid] || null;
  const cards = [
    { key: "giver", label: "마니또로서", open: true },
    { key: "receiver", label: "대상으로서", open: true },
    { key: "guess", label: "내 추리", open: true, fresh: stage.manito },
    { key: "caught", label: "들켰을까", open: stage.caught },
    { key: "summary", label: "한눈에", open: stage.summary },
  ];

  // 넘겨 보기: 지금 보고 있는 카드. 무대에서 새로 열린 카드가 생기면 그 카드로 넘어간다(처음 열었을 때는 그대로)
  const track = useRef(null);
  const [at, setAt] = useState(0);
  const go = (i, smooth = true) => {
    const el = track.current;
    const k = Math.max(0, Math.min(cards.length - 1, i));
    setAt(k);
    if (el) el.scrollTo({ left: k * el.clientWidth, behavior: smooth ? "smooth" : "auto" });
  };
  const opened = cards.map((c) => (c.fresh ?? c.open) ? c.key : "").join(",");
  const prev = useRef(opened);
  useEffect(() => {
    const before = new Set(prev.current.split(","));
    prev.current = opened;
    const fresh = opened.split(",").filter((k) => k && !before.has(k));
    if (fresh.length) go(cards.findIndex((c) => c.key === fresh[fresh.length - 1]));
  }, [opened]); // eslint-disable-line react-hooks/exhaustive-deps
  const onScroll = () => {
    const el = track.current;
    if (el && el.clientWidth) setAt(Math.round(el.scrollLeft / el.clientWidth));
  };

  return (
    <Panel title="나의 3주 결산" className="recap" id="my-recap">
      <p className="small">옆으로 넘겨 보세요. 무대에서 공개가 진행되면 🔒 카드가 하나씩 열려요.</p>
      {error && <p className="error small" role="alert">기록을 불러오지 못했어요. 결과 탭을 다시 열어 주세요.</p>}
      {data?.failed > 0 && <p className="small muted">일부 기록을 불러오지 못했어요({data.failed}건). 결과 탭을 다시 열면 다시 불러와요.</p>}
      <div className="recap-nav" role="tablist" aria-label="결산 카드">
        {cards.map((c, i) => (
          <button key={c.key} type="button" role="tab" aria-selected={i === at} className={i === at ? "recap-dot is-on" : "recap-dot"} onClick={() => go(i)}>
            {c.open ? "" : "🔒 "}{c.label}
          </button>
        ))}
      </div>
      <div className="recap-track" ref={track} onScroll={onScroll}>
        <RecapCard title={<><Giver />로서 나</>} emoji="🎁">
          {!nums ? <p className="muted small">불러오는 중…</p> : (
            <>
              <ul className="recap-weeks">
                {nums.giver.weeks.map((w) => (
                  <li key={w.week}>
                    <span className="wk">{w.week}주차</span>
                    <span className="what">{w.week === 3 ? (w.card ? `칭찬 + ${cardText(w.card)}` : "칭찬 한 줄") : w.card ? cardText(w.card) : "카드를 고르지 않았어요"}</span>
                    <span className={w.redeemed ? "st ok" : "st"}>{!w.done ? "완료 안 함" : w.redeemed ? "대상 인증 ✔" : "완료"}</span>
                  </li>
                ))}
              </ul>
              <p className="recap-stats">
                보낸 완료 알림·쪽지 <b>{nums.giver.sent}</b>통 · 내 <Target />의 한마디 <b>{nums.giver.heard}</b>번 · 내 미션 후기 공감 ♥ <b>{nums.giver.likes}</b>
              </p>
              {nums.giver.reviews.length > 0 && (
                <div className="recap-quotes">
                  <p className="small">내 <Target />이 남긴 후기</p>
                  {nums.giver.reviews.map((x) => <Dialogue key={x.week} speaker={`${x.week}주차 · ♥ ${x.likes}`}>{x.text}</Dialogue>)}
                </div>
              )}
            </>
          )}
        </RecapCard>

        <RecapCard title={<><Target />으로서 나</>} emoji="📬">
          {!nums ? <p className="muted small">불러오는 중…</p> : (
            <>
              <ul className="recap-weeks">
                {nums.receiver.weeks.map((w) => (
                  <li key={w.week}>
                    <span className="wk">{w.week}주차</span>
                    <span className="what">{!w.came ? "완료 알림이 오지 않았어요" : w.card ? `${w.praise ? "칭찬 + " : ""}${cardText(w.card)}` : w.praise ? "칭찬 카드" : "완료 알림"}</span>
                    <span className={w.redeemed ? "st ok" : "st"}>{w.redeemed ? "내가 인증 ✔" : w.came ? "인증 안 함" : ""}</span>
                  </li>
                ))}
              </ul>
              <p className="recap-stats">
                받은 완료 알림·쪽지 <b>{nums.receiver.got}</b>통 · 내가 쓴 후기 <b>{nums.receiver.reviews}</b>개(공감 ♥ <b>{nums.receiver.likes}</b>) · 내 <Giver />에게 한마디 <b>{nums.receiver.said}</b>번
                {nums.receiver.angel > 0 && <> · 수호천사 미션 <b>{nums.receiver.angel}</b>건</>}
              </p>
            </>
          )}
        </RecapCard>

        <RecapCard title="내 추리" emoji="🔍">
          <GuessCard r={r} stage={stage} data={data} nameOf={nameOf} myPid={myPid} />
        </RecapCard>

        <RecapCard title="나는 들켰을까?" emoji="🫣" locked={!stage.caught}
          lockText={stage.myTarget ? <>무대에서 내 <Target /> {nameOf(stage.myTarget)}님의 마니또가 공개되면 열려요</> : "이번 결과에는 내가 마니또인 짝이 없어요"}>
          {stage.caught && <CaughtCard r={r} stage={stage} data={data} nameOf={nameOf} myPid={myPid} ticket={ticket} />}
        </RecapCard>

        <RecapCard title="한눈에" emoji="🎄" locked={!stage.summary} lockText="모든 짝 공개가 끝나면 열려요">
          {stage.summary && (
            <>
              {ticket && <p className="recap-total">내 응모권 <b>{ticket.total}</b>장</p>}
              {nums && (
                <ul className="recap-chips">
                  <li>완료한 미션 <b>{nums.giver.weeks.filter((w) => w.done).length}</b></li>
                  <li>보낸 쪽지 <b>{nums.giver.sent}</b></li>
                  <li>받은 쪽지 <b>{nums.receiver.got}</b></li>
                  <li>쓴 후기 <b>{nums.receiver.reviews}</b></li>
                  <li>받은 공감 ♥ <b>{nums.giver.likes + nums.receiver.likes}</b></li>
                </ul>
              )}
              {stage.titles.map((t) => <p key={t.key} className="recap-award">{t.emoji} <b>{t.label}</b> 칭호를 받았어요!</p>)}
              {stage.gold.map((w) => <p key={w} className="recap-award">☕ {w}주차 황금 카드 커피 쿠폰 당첨!</p>)}
              {prizeLine ? <p className="recap-award prize">{prizeLine}</p> : <p className="small muted">시상·추첨 결과는 무대에서 발표되면 여기에도 나와요.</p>}
            </>
          )}
        </RecapCard>
      </div>
      <div className="inline recap-arrows">
        <button type="button" className="pk-btn sm" disabled={at <= 0} onClick={() => go(at - 1)}>◀ 이전</button>
        <span className="small">{at + 1} / {cards.length}</span>
        <button type="button" className="pk-btn sm" disabled={at >= cards.length - 1} onClick={() => go(at + 1)}>다음 ▶</button>
      </div>
    </Panel>
  );
}

function RecapCard({ title, emoji, locked = false, lockText, children }) {
  return (
    <article className={locked ? "recap-card is-locked" : "recap-card"}>
      <h3 className="recap-title"><span aria-hidden="true">{locked ? "🔒" : emoji}</span> {title}</h3>
      {locked ? <p className="recap-lock">{lockText}</p> : children}
    </article>
  );
}

function GuessCard({ r, stage, data, nameOf, myPid }) {
  const finalGuess = r.guesses?.[myPid] || null;
  const rows = guessRows({ midGuesses: data?.midGuesses || {}, finalGuess, myManito: stage.myManito, open: stage.manito, notice: data?.notice });
  const noticed = r.noticed?.[myPid];
  const headline = !finalGuess ? "최종 지목은 하지 않았어요"
    : finalGuess !== stage.myManito ? "이번엔 감쪽같이 속았어요!"
      : noticed && noticed < 4 ? `정답! ${noticed}주차부터 계속 맞혔어요` : "정답! 최종 지목으로 맞혔어요";
  return (
    <>
      {stage.manito ? (
        <div className="recap-reveal">
          <Avatar pid={stage.myManito} size={96} />
          <div>
            <p className="small">내 <Giver />는</p>
            <p className="recap-name">{nameOf(stage.myManito)}</p>
            <p className={finalGuess === stage.myManito ? "recap-hit ok" : "recap-hit"}>{headline}</p>
          </div>
        </div>
      ) : (
        <p className="recap-lock">🔒 무대에서 내 <Giver />가 공개되면 맞았는지 보여요</p>
      )}
      <ul className="recap-weeks">
        {rows.map((x) => (
          <li key={x.key}>
            <span className="wk">{x.label}</span>
            <span className="what">{x.pid ? nameOf(x.pid) : "남기지 않음"}</span>
            <span className={x.verdict === true ? "st ok" : "st"}>{x.verdict === true ? "✔ 정답" : x.verdict === false ? "✘" : x.before ? "—" : ""}</span>
          </li>
        ))}
      </ul>
      {rows.some((x) => x.before) && <p className="small muted">— 표시는 지금의 <Giver />가 맡기 전 주차예요.</p>}
    </>
  );
}

function CaughtCard({ r, stage, data, nameOf, myPid, ticket }) {
  const finalGuess = r.guesses?.[stage.myTarget] || null;
  const v = caughtView({ finalGuess, myPid, noticed: r.noticed?.[stage.myTarget], notice: data?.notice, ticket });
  return (
    <>
      <div className="recap-reveal">
        <Avatar pid={stage.myTarget} size={96} />
        <div>
          <p className="small">내 <Target /> {nameOf(stage.myTarget)}님의 최종 지목</p>
          <p className="recap-name">{finalGuess ? nameOf(finalGuess) : "지목 안 함"}</p>
          <p className={v.caught ? "recap-hit" : "recap-hit ok"}>
            {v.caught ? `들켰어요!${v.since ? ` ${v.since}주차부터 알아챘대요` : ""}` : v.guessed ? "끝까지 들키지 않았어요!" : "지목을 하지 않아 들키지 않았어요"}
          </p>
        </div>
      </div>
      {v.hidden != null && (v.hidden > 0
        ? <p className="recap-stats">🫥 은신 응모권 <b>+{v.hidden}</b>장을 받았어요</p>
        : !v.caught && <p className="small muted">들키지는 않았지만 은신 응모권은 받지 못했어요(조건: 내 미션 {TICKET_RULES.hiddenMinMissions}건이 모두 인증·인정{TICKET_RULES.hiddenNeedsClues ? ", 단서 6칸 모두" : ""}).</p>)}
    </>
  );
}
