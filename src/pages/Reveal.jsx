import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { doc, onSnapshot, runTransaction, serverTimestamp, setDoc, writeBatch } from "firebase/firestore";
import { db } from "../firebase.js";
import { AppCtx, defaultAvatar, useApp, Loading } from "../App.jsx";
import { APP_BUILD, LEVEL_LABEL, PHASE, SCHEDULE, isGoldCard } from "../lib/constants.js";
import { GOLD_DRAW, PRIZES, TICKET_RULES } from "../config/prizes.js";
import { ONLINE_PRIZE, PAPER_TIERS, PRIZE_ORDER, drawOnline, resolvePrizes, verifyOnline } from "../lib/scoring.js";
import { PROGRAM, angelIntro, buildSlides, liveIndex, onlineShown, revealedUpTo, stageInfo } from "../lib/reveal.js";
import { goldWinnerWeeks, shownTitles, titleValue } from "../lib/titles.js";
import { groupSize, reviewSize, shareGroups, shareIntro } from "../lib/reviewShow.js";
import { photoFrames, photoMs, photoSize } from "../lib/recapPhotos.js";
import { recapCue } from "../lib/recap.js";
import { loadRecapPhotos, loadedRecapPhotos, setRecapPhotoSource } from "../lib/recapPhotoStore.js";
import { openIndexId, openMode, openPhotoId, openRfOf } from "../lib/openRecap.js";
import { loadOpenLink, pushOpenRf } from "../lib/openRecapStore.js";
import { Avatar, Dialogue, Panel } from "../ui.jsx";
import { PresenterDeco } from "../xmas.jsx";
import { Burst, Flash, FxLayer, Rain, Rays, fxSeen, markFx } from "./Fx.jsx";
import ResultSheet from "./ResultSheet.jsx";

const resultRef = () => doc(db, "results", "public");
const stageRef = () => doc(db, "public", "stage");
// 발표 화면이 넘긴 장면 번호를 남긴다(한 묶음): 결과 문서의 step(참여자 결과 탭이 그 장면까지 열린다) +
// public/stage(휴대폰 맨 위 "송년회 진행 중 : 지금 차례 …" 줄과 "내 차례" 알림 — StageBar.jsx, lib/reveal.js stageInfo)
// view: 운영자가 지금 보고 있는 장면(휴대폰 "따라 보기"가 이 장면을 그대로 보여 준다 — LiveView). 앞으로 넘길 때는 step과 같다.
// rf: 결산 영상 장면에서 운영자가 지금 띄운 화면의 이름(recapFrames — "people"·"photo3"…). 따라 보는 휴대폰이 같은 화면을 보인다
// (사용자가 정함, 12/9: "내가 넘기면 모두 넘어가는 방식으로"). 다른 장면에서는 빈 글자.
function saveStep(slides, i, rf = "") {
  const b = writeBatch(db);
  b.update(resultRef(), { step: i });
  b.set(stageRef(), { ...stageInfo(slides, i), view: i, rf: rf || "", build: APP_BUILD, at: serverTimestamp() });
  return b.commit();
}
// 이미 지나온 장면을 다시 띄울 때·결산 영상 안에서 화면만 넘길 때: 공개 범위(step)는 그대로 두고 휴대폰이 보는 장면·화면만 바꾼다
const saveView = (i, rf = "") => setDoc(stageRef(), { view: i, rf: rf || "" }, { merge: true });
// 휴대폰 "따라 보기"(보기 전용)에서 장면을 그릴 때: 운영자 입력 칸을 숨기고, 6등은 발표 화면이 공개한 수만큼만 보인다
const ViewerCtx = createContext(null);
// 화면 켜 두기(따라 보는 동안 휴대폰이 저절로 꺼지지 않게). 지원하지 않는 브라우저에서는 아무 일도 없다
function useWakeLock() {
  useEffect(() => {
    let lock = null, gone = false;
    const ask = () => {
      if (gone || document.visibilityState !== "visible" || !navigator.wakeLock?.request) return;
      navigator.wakeLock.request("screen").then((l) => { if (gone) l.release().catch(() => {}); else lock = l; }).catch(() => {});
    };
    ask();
    document.addEventListener("visibilitychange", ask);
    return () => { gone = true; document.removeEventListener("visibilitychange", ask); lock?.release?.().catch(() => {}); };
  }, []);
}
const rankWord = (p) => p.label.split(" ")[0]; // "6등 응모권 추첨" → "6등"
// 한 장면에 여러 사람이 나올 때 캐릭터 크기: 사람이 많아도 큰 화면 한 장에 다 들어가게 줄인다. 0이면 이름만 보인다.
const crowdSize = (n) => (n <= 6 ? 110 : n <= 12 ? 84 : n <= 20 ? 64 : n <= 32 ? 48 : 0);
// 여러 사람을 한 장면에: 사람 수에 맞춰 캐릭터를 줄이고, 아주 많으면 이름만(crowdSize가 0). size를 주면 그 크기로(두 줄을 같은 크기로 맞출 때)
function Crowd({ pids, nameOf, size, className = "" }) {
  const n = pids.length;
  const px = size ?? crowdSize(n);
  return (
    <div className={`${n > 12 ? "pres-row dense" : "pres-row"} ${className}`.trim()}>
      {pids.map((pid) => (
        <span key={pid} className="pres-person">{px > 0 && <Avatar pid={pid} size={px} />}<b>{nameOf(pid)}</b></span>
      ))}
    </div>
  );
}
const WALL_SPEED = 45; // 칭찬 한 줄 장면이 흘러가는 빠르기(1초에 몇 px)

// ── 시상·추첨(공개 단계, 발표 화면에서 진행) ─────────────────────────────────────
// 저장하는 것은 세 가지뿐이다(results/public.draws). 2등·3등과 "겹친 자리 다시 채우기"는 이 값들로 계산한다(scoring.js resolvePrizes).
//   seed          현장에서 정한 숫자. 한 번 넣으면 바꿀 수 없다(2등 동점을 가르고 6등 사이트 추첨에 쓴다)
//   grand·t4·t5   현장에서 종이로 뽑힌 이름(운영자가 입력). 6등을 뽑기 전까지는 고칠 수 있다
//   t6            사이트가 뽑은 6등. 뽑은 뒤에는 아무것도 바꿀 수 없다
// 두 번 누르거나 운영자 둘이 동시에 눌러도 덮어쓰지 않게 서버의 지금 값을 읽어 확인한 뒤 쓴다(트랜잭션). 보안 규칙도 같은 것을 막는다.
const prizeInput = (r) => ({
  tickets: r.tickets || {}, tieBreak: r.tieBreak || {}, draws: r.draws || {},
  reviews: r.reviewRank || (r.bestReview ? [r.bestReview] : []), // reviewRank가 없는 예전 집계는 1위 후기만
});
// 그 사람이 지금 받은 상(1~5등). 없으면 null
function prizeOf(res, pid) {
  if (res.grand.includes(pid)) return PRIZES.grand;
  if (res.best.includes(pid)) return PRIZES.bestManito;
  if (res.reviews.some((x) => x.receiverPid === pid)) return PRIZES.bestReview;
  return PAPER_TIERS.find((t) => res[t.key].includes(pid)) || null;
}
// 종이로 뽑힌 이름을 넣을 수 없는 이유(없으면 null)
function paperBlock(res, prize, pid, tickets) {
  if (!((tickets?.[pid] || 0) > 0)) return "응모권이 없는 사람이에요(추첨 대상이 아니에요). 종이를 다시 뽑아 주세요.";
  if (prize.key === PRIZES.grand.key) return res.grand.length >= prize.count ? "1등은 이미 입력했어요. 잘못 입력했으면 이름 옆 ✕로 지운 뒤 다시 넣어 주세요." : null;
  const has = prizeOf(res, pid);
  if (has) return `이미 ${rankWord(has)} 수상자예요. 한 사람은 하나만 받으니 종이를 다시 뽑아 주세요.`;
  if (res.open[prize.key] <= 0) return `${rankWord(prize)}은 이미 다 뽑았어요.`;
  return null;
}
async function saveSeed(seed) {
  await runTransaction(db, async (tx) => {
    const cur = (await tx.get(resultRef())).data();
    if (cur.draws?.seed) throw new Error("이미 숫자를 정했어요. 한 번 정한 숫자는 바꿀 수 없어요.");
    tx.update(resultRef(), { "draws.seed": seed });
  });
}
async function editPaper(prize, pid, add) {
  await runTransaction(db, async (tx) => {
    const cur = (await tx.get(resultRef())).data();
    if (cur.draws?.t6) throw new Error("6등을 뽑은 뒤에는 수상자를 바꿀 수 없어요.");
    const list = cur.draws?.[prize.key]?.winners || [];
    if (add) {
      const why = list.includes(pid) ? "이미 입력한 이름이에요." : paperBlock(resolvePrizes(prizeInput(cur)), prize, pid, cur.tickets);
      if (why) throw new Error(why);
    }
    tx.update(resultRef(), { [`draws.${prize.key}`]: { winners: add ? [...list, pid] : list.filter((x) => x !== pid) } });
  });
}
async function runOnline() {
  // 한 명씩 공개하므로, 당첨자를 저장하기 전에 "아직 0명 공개"를 먼저 남긴다(휴대폰에 20명이 한꺼번에 먼저 보이지 않게)
  await setDoc(stageRef(), { t6n: 0 }, { merge: true }).catch(() => {});
  await runTransaction(db, async (tx) => {
    const cur = (await tx.get(resultRef())).data();
    if (cur.draws?.t6) throw new Error("이미 뽑았어요. 6등 추첨은 다시 할 수 없어요.");
    const res = resolvePrizes(prizeInput(cur));
    if (res.seed == null) throw new Error("시상 시작을 먼저 눌러 주세요.");
    tx.update(resultRef(), { [`draws.${ONLINE_PRIZE.key}`]: { winners: drawOnline(cur.tickets || {}, res.seed, res.taken) } });
  });
}
const drawError = (err) => (err?.code ? "저장하지 못했어요. 잠시 뒤 다시 눌러 주세요." : err.message);

// 확정 버튼은 한 번 더 눌러 확인한다. 브라우저 확인창(confirm)은 전체 화면을 풀어 버려서 쓰지 않는다.

// 추첨 숫자: 사이트가 스스로 고른다(사용자가 정함, 12/7: "사이트에서 알아서 난수로 골라주면 되는 거 아냐?").
// 브라우저의 암호용 난수로 여섯 자리. 한 번 저장하면 못 바꾸고(보안 규칙), 저장된 숫자로 누구나 6등을 다시 계산해 볼 수 있다.
function randomSeed() {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return String(a[0] % 1000000).padStart(6, "0");
}
// 시상 시작 버튼(추첨 숫자를 사이트가 고름). 숫자를 직접 정하고 싶을 때만 아래 작은 글씨로 입력 칸을 연다(주사위 등)
function StartDraw() {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [manual, setManual] = useState(false);
  async function start() {
    setBusy(true); setMsg("");
    try { await saveSeed(randomSeed()); } catch (err) { setMsg(drawError(err)); } finally { setBusy(false); }
  }
  return (
    <div className="stack tight">
      <button className="pk-btn gold pres-start" disabled={busy} onClick={start}>🎁 시상 시작</button>
      {msg && <p className="error small" role="alert">{msg}</p>}
      {manual ? <SeedForm /> : <button type="button" className="text-btn pres-manual" onClick={() => setManual(true)}>추첨 숫자를 직접 정하기</button>}
    </div>
  );
}
// 추첨 숫자 직접 넣기(예비)
function SeedForm() {
  const [seed, setSeed] = useState("");
  const [armed, setArmed] = useState(""); // 확인을 기다리는 숫자
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const s = seed.trim();
  const confirming = Boolean(armed) && armed === s;
  async function go() {
    if (!s) return setMsg("숫자를 먼저 넣어 주세요(예: 주사위를 굴려 나온 숫자).");
    setMsg("");
    if (!confirming) return setArmed(s);
    setBusy(true);
    try { await saveSeed(s); } catch (err) { setMsg(drawError(err)); } finally { setBusy(false); setArmed(""); }
  }
  return (
    <div className="stack tight">
      <div className="inline">
        <input className="pk-input seed-input" value={seed} maxLength={20} inputMode="numeric"
          onChange={(e) => setSeed(e.target.value)} placeholder="숫자" aria-label="추첨 숫자" />
        <button className="pk-btn gold" disabled={busy} onClick={go}>{confirming ? `숫자 ${armed}로 확정` : "숫자 정하기"}</button>
        {confirming && <button className="pk-btn sm ghost" disabled={busy} onClick={() => setArmed("")}>취소</button>}
      </div>
      {confirming && <p className="small" role="status">한 번 정하면 바꿀 수 없어요. 숫자가 맞으면 한 번 더 눌러 주세요.</p>}
      {msg && <p className="error small" role="alert">{msg}</p>}
    </div>
  );
}

// 종이로 뽑힌 이름 입력: 이름 일부를 치면 후보가 나오고, 누르면 들어간다. 잘못 넣은 이름은 ✕로 지운다.
function PaperForm({ r, prize, res, left }) {
  const { nameOf, byPid } = useApp();
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const people = useMemo(() => Object.entries(r.tickets || {}).filter(([, n]) => n > 0).map(([pid]) => pid)
    .sort((a, b) => nameOf(a).localeCompare(nameOf(b), "ko")), [r.tickets, nameOf]);
  // 화면 키보드 없이 고르기(아이패드로 넘길 때 키보드가 후보를 가릴 수 있다): 응모권이 있는 사람 모두를 이름순으로 펼친다
  const [all, setAll] = useState(false);
  const word = q.trim();
  const hits = word ? people.filter((pid) => nameOf(pid).includes(word)).slice(0, 8) : all ? people : [];
  async function add(pid) {
    setBusy(true);
    setMsg("");
    try { await editPaper(prize, pid, true); setQ(""); } catch (err) { setMsg(drawError(err)); } finally { setBusy(false); }
  }
  const locked = Boolean(r.draws?.t6);
  if (locked || left <= 0) return msg ? <p className="error small" role="alert">{msg}</p> : null;
  return (
    <form className="paper-form" onSubmit={(e) => { e.preventDefault(); if (hits.length === 1) add(hits[0]); else setMsg(hits.length ? "아래 후보에서 골라 주세요." : "명단에서 찾지 못했어요. 이름을 다시 확인해 주세요."); }}>
      <div className="inline">
        <input className="pk-input name-input" value={q} onChange={(e) => { setQ(e.target.value); setMsg(""); }} placeholder="뽑힌 이름 입력" aria-label={`${rankWord(prize)} 뽑힌 이름`} autoComplete="off" disabled={busy} />
        <span className="small">{rankWord(prize)} 남은 자리 {left}</span>
        <button type="button" className="pk-btn sm" aria-pressed={all} onClick={() => setAll(!all)}>{all ? "목록 닫기" : "목록에서 고르기"}</button>
      </div>
      {hits.length > 0 && (
        <div className={all && !word ? "inline name-hits all" : "inline name-hits"}>
          {hits.map((pid) => (
            <button type="button" key={pid} className="pk-btn sm" disabled={busy} onClick={() => add(pid)}>
              {nameOf(pid)}{byPid?.[pid]?.part ? ` (${byPid[pid].part})` : ""} · {res ? r.tickets[pid] : ""}장
            </button>
          ))}
        </div>
      )}
      {msg && <p className="error small" role="alert">{msg}</p>}
    </form>
  );
}

// 입력한 이름 옆의 ✕(잘못 입력했을 때). 6등을 뽑은 뒤에는 없다.
function RemoveName({ r, prize, pid }) {
  const { nameOf } = useApp();
  if (r.draws?.t6) return null;
  return <button type="button" className="text-btn name-x" aria-label={`${nameOf(pid)} 지우기`} title="잘못 입력했으면 지우기" onClick={() => editPaper(prize, pid, false).catch(() => {})}>✕</button>;
}

// 6등 사이트 추첨 버튼(한 번 더 눌러 확정)
function OnlineForm({ ready, why }) {
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  async function go() {
    setMsg("");
    if (!ready) return setMsg(why);
    if (!armed) return setArmed(true);
    setBusy(true);
    try { await runOnline(); } catch (err) { setMsg(drawError(err)); } finally { setBusy(false); setArmed(false); }
  }
  return (
    <div className="stack tight">
      <div className="inline">
        <button className="pk-btn gold" disabled={busy} onClick={go}>{armed ? `${rankWord(ONLINE_PRIZE)} 추첨 확정` : `${rankWord(ONLINE_PRIZE)} 추첨하기`}</button>
        {armed && <button className="pk-btn sm ghost" disabled={busy} onClick={() => setArmed(false)}>취소</button>}
      </div>
      {armed && <p className="small" role="status">뽑은 뒤에는 1~6등을 모두 바꿀 수 없어요. 1~5등 이름이 맞는지 확인하고 한 번 더 눌러 주세요.</p>}
      {msg && <p className="error small" role="alert">{msg}</p>}
    </div>
  );
}

// 휴대폰 결과 탭의 축하 이펙트: 내 마니또가 열린 순간(id "manito"), 내가 상에 뽑힌 순간(id "win:상"). 기기마다 한 번
function Celebrate({ id, big = false }) {
  const { user } = useApp();
  const [play] = useState(() => !fxSeen(user?.uid, id));
  useEffect(() => { if (play) markFx(user?.uid, id); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!play) return null;
  return <FxLayer><Flash y={28} soft={!big} /><Burst y={28} n={big ? 56 : 36} size={big ? 1.2 : 1} /><Rain at={0.3} n={big ? 54 : 30} times={big ? 3 : 1} /></FxLayer>;
}

// 목록으로 보는 휴대폰: 장면이 하나 넘어가면 잠깐(LIST_DELAY) 뒤에 연다 — "따라 보기"로 보는 옆 사람의 뜸 들이는 연출(실루엣·두구두구)보다
// 이름이 먼저 뜨지 않게. 처음 열 때·여러 장면을 한꺼번에 건너뛸 때는 기다리지 않는다.
const LIST_DELAY = 2000;
function useLagged(value, ms) {
  const [v, setV] = useState(value);
  const lag = v > 0 && value === v + 1;
  useEffect(() => {
    if (!lag) { if (value !== v) setV(value); return undefined; }
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, v, lag, ms]);
  return lag ? v : value;
}

export default function Reveal() {
  const { config, isAdmin, nameOf, myPid, myPart } = useApp();
  const [r, setR] = useState(undefined);
  const [check, setCheck] = useState(null); // 추첨 검증 결과
  const [presenting, setPresenting] = useState(false);
  // 휴대폰 "따라 보기": 발표가 진행 중이면 결과 탭을 열 때 저절로 뜬다. "목록으로 보기"로 닫고 "발표 따라 보기"로 다시 연다.
  // 발표가 이미 끝나 있으면 뜨지 않는다(송년회 뒤에 들어온 사람). 보던 중에 끝나면 마지막 장면까지는 따라간다.
  const [liveClosed, setLiveClosed] = useState(false);
  const sawLive = useRef(false);
  const [dry, setDry] = useState(false); // 집계 단계의 미리 보기(아무것도 저장하지 않는다)
  const [watching, setWatching] = useState(false); // 운영자·공동 운영자가 보기 전용으로 따라 볼 때
  const [replay, setReplay] = useState(false); // 결산 영상 다시 보기(발표에서 지나간 뒤)

  useEffect(() => onSnapshot(resultRef(), (s) => setR(s.exists() ? s.data() : null), () => setR(null)), []);
  // 발표 화면이 남기는 진행 표시(public/stage — StageBar와 같은 문서라 읽기가 늘지 않는다): 6등을 한 명씩 공개할 때 지금까지 공개한 수
  const [stage, setStage] = useState(null);
  const revealPhase = config.phase === PHASE.REVEAL;
  useEffect(() => {
    if (!revealPhase) return undefined;
    return onSnapshot(stageRef(), (s) => setStage(s.exists() ? s.data() : null), () => setStage(null));
  }, [revealPhase]);
  const slides = useMemo(() => buildSlides(r, nameOf), [r, nameOf]);
  // 참여자 화면은 운영자가 발표 화면에서 넘긴 장면까지만 보인다(발표보다 먼저 결과가 보이지 않게). 운영자는 모두 본다.
  const upto = useLagged(r ? (isAdmin ? slides.length : revealedUpTo(r, slides)) : 0, LIST_DELAY);

  if (r === undefined) return <Loading />;
  if (!r) {
    return (
      <Panel title="결과">
        <p className="muted">{isAdmin ? "운영 탭의 집계 단계에서 집계하기를 누르면 결과가 만들어져요." : "아직 결과가 없어요."}</p>
      </Panel>
    );
  }

  const shown = new Set(slides.slice(0, upto).map((s) => s.id));
  const pairOpen = (receiverPid) => slides.slice(0, upto).some((s) => s.type === "pairShow" && s.receiverPid === receiverPid);
  const allPairsOpen = shown.has("detective");
  const presentingNow = !isAdmin && upto < slides.length;
  if (stage && stage.id !== "end") sawLive.current = true;
  const liveReady = revealPhase && Boolean(stage) && stage.total === slides.length && r.step != null;
  const showLive = liveReady && (isAdmin ? watching && !presenting : !liveClosed && (stage.id !== "end" || sawLive.current));
  // 다른 기기에서 이미 발표를 넘기고 있을 수 있다: 두 기기에서 넘기면 진행이 꼬이므로 한 번 더 묻는다(이 기기에서 열었던 적이 있으면 묻지 않는다)
  const openPresenter = () => {
    let mine = false;
    try { mine = sessionStorage.getItem("manito:presenter") === "1"; } catch { /* 저장소를 못 쓰는 기기 */ }
    if (!mine && stage && (r.step ?? 0) > 0
      && !window.confirm(`이미 발표가 진행 중이에요(${Math.min((r.step ?? 0) + 1, slides.length)} / ${slides.length}번째 장면).\n\n다른 기기에서 넘기고 있다면 이 기기에서는 열지 마세요. 두 기기에서 넘기면 진행이 꼬여요.\n보기만 하려면 "보기 전용으로 따라 보기"를 누르세요.\n\n이 기기에서 이어서 진행할까요?`)) return;
    try { sessionStorage.setItem("manito:presenter", "1"); } catch { /* 이번에만 */ }
    setWatching(false);
    setPresenting(true);
  };

  const myManito = r.pairs.find((p) => p.receiverPid === myPid)?.giverPid;
  const mine = myPid ? r.ticketDetail?.[myPid] : null;
  const revealedPairs = r.pairs.filter((p) => pairOpen(p.receiverPid));
  // 짝을 공개하는 동안(휴대폰): 방금 공개된 짝이 맨 위에 크게, 목록도 내 마니또 바로 아래로 올라온다. 다 공개되면 이름순으로 아래에
  const livePairs = presentingNow && revealedPairs.length > 0 && !allPairsOpen;
  const openOrder = slides.slice(0, upto).filter((s) => s.type === "pairShow").map((s) => s.receiverPid);
  const pairList = livePairs
    ? openOrder.map((pid) => r.pairs.find((p) => p.receiverPid === pid)).filter(Boolean).reverse()
    : [...revealedPairs].sort((a, b) => nameOf(a.receiverPid).localeCompare(nameOf(b.receiverPid), "ko"));
  const quickest = noticedTop(r.noticed);
  // 수상자: 무대에서 "겹친 자리 다시 채우기"(refill) 장면이 지나기 전에는 1등을 뽑기 전 모습으로 보인다(무대와 같은 순서로 바뀌게)
  const input = prizeInput(r);
  const final = resolvePrizes(input);
  const view = shown.has("refill") ? final : resolvePrizes({ ...input, withGrand: false });
  const started = final.seed != null;
  const hasReview = input.reviews.length > 0;
  // 6등: 발표 화면에서 한 명씩 공개하는 동안에는 공개된 사람까지만(운영자는 모두)
  const t6Open = final.t6 ? final.t6.slice(0, isAdmin ? final.t6.length : onlineShown(stage, final.t6.length)) : [];
  const t6Done = Boolean(final.t6) && t6Open.length === final.t6.length;
  // 1등부터 6등까지 한 줄씩. 참여자에게는 발표된 것만 보인다(운영자는 모두)
  const prizeRows = PRIZE_ORDER.map((prize) => {
    const isBest = prize === PRIZES.bestManito;
    const isReview = prize === PRIZES.bestReview;
    let people = []; // 발표된 사람
    let state = ""; // 아직 보일 것이 없을 때의 안내
    let quotes = []; // 3등 후기(발표된 것)
    if (isReview && !hasReview) state = "공감을 받은 후기가 없어 수상자가 없어요";
    else if (!started) state = "시상 전";
    else if (isReview) {
      // 한 명씩 발표한다(아래 순위부터). "겹친 자리 다시 채우기" 장면이 지나면 모두
      const all = view.reviews;
      quotes = shown.has("refill") ? all : all.filter((_, k) => shown.has(`bestReview${k}`));
      people = quotes.map((x) => x.receiverPid);
      const opened = shown.has("refill") || shown.has("bestReview0");
      if (all.length === 0) state = opened ? "수상자 없음(공감을 받은 후기를 쓴 사람이 모두 더 큰 상을 받았어요)" : "발표 전";
      else if (people.length < all.length) state = people.length ? "나머지는 발표 전" : "발표 전";
      else if (opened && all.length < prize.count) state = `${prize.count - all.length}자리는 수상자 없음(공감을 받은 후기를 쓴 다른 사람이 없어요)`;
    } else if (isBest) {
      const all = view.best;
      people = shown.has("refill") ? all : all.filter((_, k) => shown.has(`best${k}`));
      if (people.length < all.length) state = people.length ? "나머지는 발표 전" : "발표 전";
      else if (all.length === 0) state = "수상자 없음";
    } else if (prize.how === "online") {
      if (!final.t6) state = shown.has(`draw_${prize.key}`) ? "곧 뽑아요" : "발표 전";
      else if (!shown.has(`draw_${prize.key}`)) state = "발표 전";
      else {
        people = t6Open;
        if (!final.t6.length) state = "당첨자 없음(응모권이 있는 사람이 앞에서 모두 받았어요)";
        else if (t6Open.length < final.t6.length) state = `한 명씩 뽑는 중 (${t6Open.length} / ${final.t6.length})`;
      }
    } else { // 종이 추첨(1·4·5등)
      const all = prize === PRIZES.grand ? final.grand : view[prize.key];
      if (!shown.has(`draw_${prize.key}`)) state = "발표 전";
      else { people = all; if (people.length < prize.count) state = people.length ? "뽑는 중" : "현장에서 뽑는 중"; }
    }
    return { prize, isBest, isReview, people, state, quotes };
  });
  // 내가 뽑힌 상(발표된 것만): 처음 보일 때 색종이
  const myWin = myPid ? prizeRows.find((row) => row.people.includes(myPid)) : null;
  const records = [
    shown.has("detective") && quickest && (
      <li key="quick"><strong>가장 먼저 알아챈 사람</strong> {quickest.pids.map(nameOf).join(", ")} <span className="small">({quickest.week}주차부터 계속 맞힘)</span></li>
    ),
    shown.has("angels") && (r.angels || []).length > 0 && (
      <li key="angels"><strong>숨은 수호천사</strong> {r.angels.map((a) => nameOf(a.angelPid)).join(", ")}</li>
    ),
    ...shownTitles(r).filter((t) => shown.has(`title_${t.key}`)).map((t) => (
      <li key={`title_${t.key}`}>
        <strong>{t.emoji} {t.label}</strong> {t.winners.map(nameOf).join(", ")}
        <span className="small"> ({t.desc}{titleValue(t) ? ` · ${titleValue(t)}` : ""})</span>
        {t.winners.includes(myPid) && <span className="small"> · 축하해요!</span>}
      </li>
    )),
    shown.has("gold") && (
      <li key="gold">
        <strong>☕ 황금 카드 {GOLD_DRAW.prize}</strong> {goldWinnerWeeks(r).map((w) => `${w.week}주차 ${w.winners.map(nameOf).join(", ")}`).join(" · ")}
        {goldWinnerWeeks(r).some((w) => w.winners.includes(myPid)) && <span className="small"> · 축하해요!</span>}
      </li>
    ),
  ].filter(Boolean);

  const pairsPanel = revealedPairs.length > 0 && (
    <Panel title={`누가 누구의 마니또였을까 (${revealedPairs.length} / ${r.pairs.length})`}>
      <ul className="pairs">
        {pairList.map((p, k) => {
          const latest = livePairs && k === 0;
          const me = p.receiverPid === myPid || p.giverPid === myPid;
          return (
            <li key={p.giverPid} className={[latest ? "is-latest" : "", me ? "is-me" : ""].join(" ").trim() || undefined}>
              {latest && <span className="pair-new">방금 공개</span>}
              <span className="pair-person"><Avatar pid={p.receiverPid} size={latest ? 64 : 40} />{nameOf(p.receiverPid)}</span>
              <span className="pair-arrow">의 마니또는</span>
              <span className="pair-person"><Avatar pid={p.giverPid} size={latest ? 64 : 40} /><strong>{nameOf(p.giverPid)}</strong></span>
            </li>
          );
        })}
      </ul>
    </Panel>
  );

  return (
    <>
      {presenting && <Presenter r={r} slides={slides} onClose={() => setPresenting(false)} />}
      {dry && <Presenter r={r} slides={slides} onClose={() => setDry(false)} dry />}
      {showLive && <LiveView r={r} slides={slides} stage={stage} onClose={() => (isAdmin ? setWatching(false) : setLiveClosed(true))} />}
      {replay && (
        <div className="presenter is-viewer" role="dialog" aria-label="3주 결산 영상">
          <PresenterDeco />
          <div className="pres-stage"><Recap r={r} /></div>
          <div className="pres-controls viewer">
            <span className="small">3주 결산 영상 · 저절로 넘어가요</span>
            <button className="pk-btn sm" onClick={() => setReplay(false)}>닫기</button>
          </div>
        </div>
      )}
    <div className="reveal-page">

      {isAdmin && config.phase === PHASE.REVEAL && (
        <Panel title="발표 화면">
          <p className="small">
            송년회를 진행하는 화면이에요(<b>넘기는 기기 한 대에서만</b> 여세요). 장면을 넘기면 참여자 휴대폰의 결과 탭이 같은 장면을 그대로 따라 보여 줘요("발표 따라 보기").
            짝 공개 때는 카드를 들고 일어날 사람에게 "내 차례" 알림이 떠요. 참여자는 사이트에 로그인해 열어 두어야 보여요.
            지금 참여자에게 열린 장면: {Math.min((r.step ?? slides.length - 1) + 1, slides.length)} / {slides.length}
          </p>
          <div className="inline">
            <button className="pk-btn gold" onClick={openPresenter}>발표 화면 열기</button>
            {liveReady && <button className="pk-btn sm" onClick={() => setWatching(true)}>보기 전용으로 따라 보기</button>}
            <button className="pk-btn sm" onClick={() => window.confirm("발표 화면 없이 참여자에게 모든 결과를 한 번에 보일까요?") && saveStep(slides, slides.length - 1)}>발표 없이 모두 공개</button>
          </div>
        </Panel>
      )}

      {isAdmin && (
        <Panel title="결과 표 (운영자용)">
          <ResultSheet r={r} mode="final" />
        </Panel>
      )}

      {isAdmin && config.phase === PHASE.SCORING && (
        <Panel title="발표 화면 미리 보기">
          <p className="small">
            내일 넘길 발표 화면을 지금 자료로 미리 넘겨 볼 수 있어요. <b>아무것도 저장하지 않고 참여자에게도 보이지 않아요</b>(참여자는 공개 단계 전에는 결과를 읽을 수 없어요).
            짝·응모권이 그대로 나오니 옆 사람이 볼 수 없는 곳에서 여세요. 시상 장면은 추첨 전 모습으로 나와요. 다시 집계하면 내용이 바뀌어요.
          </p>
          <button className="pk-btn gold" onClick={() => setDry(true)}>미리 보기 열기 (저장 안 함)</button>
        </Panel>
      )}

      {presentingNow && (
        <Dialogue speaker="운영진" tone="gold">
          지금 송년회에서 결과를 발표하고 있어요! 발표한 것부터 여기에 보여요. ({upto} / {slides.length})
          {liveReady && liveClosed && <> <button type="button" className="pk-btn sm gold" onClick={() => setLiveClosed(false)}>▶ 발표 따라 보기</button></>}
        </Dialogue>
      )}

      {myPid && (
        <section className="panel target">
          {pairOpen(myPid) ? <span className="fx-pop-in"><Avatar pid={myManito} size={140} /></span> : <div className="avatar-mask" aria-hidden="true">?</div>}
          {!isAdmin && pairOpen(myPid) && myManito && <Celebrate id="manito" />}
          <div>
            <span className="dialogue-speaker static">내 마니또는</span>
            <p className="target-name">{pairOpen(myPid) ? (myManito ? nameOf(myManito) : "-") : "송년회에서 공개돼요"}</p>
            {mine && allPairsOpen && (
              <p className="small">
                내 응모권 {mine.total}장: 미션 {mine.mission} + 카드 {mine.card ?? mine.hard ?? 0}{mine.cost > 0 ? ` + 비용 카드 ${mine.cost}` : ""} + 인증 입력 {mine.entries}
                {mine.comp > 0 && ` + 못 받은 주차 보상 ${mine.comp}`} + 은신 {mine.hidden} + 정답 지목 {mine.guess}
                {mine.partBonus > 0 && ` + 우승 파트 ${mine.partBonus}`}
                {mine.angel > 0 && ` + 수호천사 ${mine.angel}`}
                {mine.assumed > 0 && ` (대상의 인증 없이 인정된 미션 ${mine.assumed}건 포함: 대상 불참, 운영진 확인, 전달된 칭찬 카드. 이런 미션에는 카드 추가분 없음)`}
                {mine.total === 0 && mine.mission + (mine.card ?? mine.hard ?? 0) + (mine.cost || 0) + mine.entries + mine.hidden + mine.guess + (mine.comp || 0) + (mine.partBonus || 0) + (mine.angel || 0) > 0 && " · 수상 제외 또는 중도 이탈로 0장 처리됐어요"}
              </p>
            )}
          </div>
        </section>
      )}

      {livePairs && pairsPanel}

      <Panel title="추첨·시상">
        {!isAdmin && myWin && <Celebrate key={myWin.prize.key} id={`win:${myWin.prize.key}`} big />}
        {/* 긴 설명은 접어 둔다(세로 휴대폰에서 수상자가 먼저 보이게) */}
        <details className="how">
          <summary>어떻게 뽑나요?</summary>
          <p className="small">
          한 사람은 하나만 받아요. 겹치면 큰 상을 받고, 빈 자리는 다시 채워요.
          {" "}{PRIZES.bestManito.label}는 응모권이 가장 많은 {PRIZES.bestManito.count}명이에요(동점이면 내 미션에 달린 후기가 받은 공감(♥), 그래도 같으면 사이트가 무작위로 가려요).
          {" "}{PRIZES.bestReview.label}은 익명 피드에서 공감(♥)을 많이 받은 순서로 후기 {PRIZES.bestReview.count}편이에요(당사자 두 사람의 공감은 빼고, 동점이면 먼저 쓴 후기. 한 사람이 두 자리를 받지는 않아요).
          {" "}{[...PAPER_TIERS, PRIZES.grand].map(rankWord).join("·")}은 현장에서 응모권 수만큼 넣은 이름 종이로 뽑고, {rankWord(ONLINE_PRIZE)}은 사이트가 무작위로 뽑아요(응모권이 많을수록 잘 뽑혀요).
          </p>
        </details>
        {isAdmin && config.phase === PHASE.REVEAL && !final.t6 && <p className="small note">시상은 위 "발표 화면"에서 진행해요(숫자 정하기, 종이로 뽑힌 이름 입력, {rankWord(ONLINE_PRIZE)} 추첨).</p>}
        {started && <p className="small muted">사이트 추첨 숫자: {final.seed} (이 숫자와 응모권 수로 누구나 다시 계산해 볼 수 있어요)</p>}
        <ol className="draws">
          {prizeRows.map(({ prize, isBest, people, state, quotes }) => (
            <li key={prize.label} className={prize === PRIZES.grand ? "draw grand" : "draw"}>
              <div className="draw-head">
                <strong>{prize.label}</strong>
                <span className="small">{prize.count}명, {prize.prize}</span>
              </div>
              {people.length > 0 && (
                <div className="winner-row">
                  {people.map((pid) => (
                    <span key={pid} className={pid === myPid ? "winner me" : "winner"}>
                      <Avatar pid={pid} size={56} /><span className="winner-name">{nameOf(pid)}</span>
                      {isBest && <span className="small muted">{r.tickets?.[pid] ?? 0}장{r.tieBreak?.[pid] ? ` · ♥ ${r.tieBreak[pid]}` : ""}</span>}
                    </span>
                  ))}
                </div>
              )}
              {quotes.map((q) => <Dialogue key={q.code || q.receiverPid} speaker={`${nameOf(q.receiverPid)}${q.likes ? ` · ♥ 공감 ${q.likes}` : ""}`}>{q.review}</Dialogue>)}
              {state && <p className="muted small">{state}</p>}
            </li>
          ))}
        </ol>
        {final.t6 && myPid && shown.has(`draw_${ONLINE_PRIZE.key}`) && (
          <p className="note" role="status">
            {(() => {
              const mineP = prizeOf(final, myPid) || (t6Open.includes(myPid) ? ONLINE_PRIZE : null);
              if (mineP) return `축하해요! ${nameOf(myPid)}님은 ${mineP.label}에 뽑혔어요.`;
              return t6Done ? "이번에는 뽑히지 않았어요. 3주 동안 수고하셨어요!" : `지금 ${rankWord(ONLINE_PRIZE)}을 한 명씩 뽑고 있어요!`;
            })()}
          </p>
        )}
        {final.t6 && (isAdmin || shown.has(`draw_${ONLINE_PRIZE.key}`)) && (
          <div className="stack tight">
            <button type="button" className="pk-btn sm" onClick={() => setCheck(verifyOnline(input))}>{rankWord(ONLINE_PRIZE)} 추첨 검증</button>
            {check && (
              <p className={check.ok ? "small" : "error"} role="status">
                {ONLINE_PRIZE.label}: {check.ok ? "추첨 숫자와 응모권 수로 다시 계산한 결과와 같아요" : "다시 계산한 결과와 달라요! 운영진에게 알려 주세요"}
              </p>
            )}
          </div>
        )}
      </Panel>

      {records.length > 0 && (
        <Panel title="그 밖의 기록">
          <ul className="plain awards">{records}</ul>
        </Panel>
      )}

      {shareGroups(r.reviewShow).some((_, k) => shown.has(`share${k}`)) && (
        <Panel title="소개한 후기">
          <p className="small">공감 순위와 상관없이 송년회에서 함께 읽은 후기예요.</p>
          <div className="wall">
            {shareGroups(r.reviewShow).map((g, k) => (shown.has(`share${k}`) ? g.rows.map((x, i) => (
              <Dialogue key={`${k}-${i}`} speaker={`${g.pid ? `${nameOf(g.pid)} 님` : "익명 피드"}${x.slot ? ` · ${x.slot}주차 후기` : ""}${x.likes ? ` · ♥ ${x.likes}` : ""}`}>{x.review}</Dialogue>
            )) : null))}
          </div>
        </Panel>
      )}

      {shown.has("intro") && (
        <Panel title="3주 결산 영상">
          <p className="small">송년회에서 함께 본 결산 영상(숫자와 사진)을 다시 볼 수 있어요.</p>
          <button type="button" className="pk-btn sm" onClick={() => setReplay(true)}>▶ 결산 영상 다시 보기</button>
        </Panel>
      )}

      {shown.has("parts") && (r.partBoard || []).length > 0 && (
        <Panel title="파트 대항전 최종 순위">
          <p className="small">받는 사람이 인증한 미션 기준 완수율이에요. 1위 파트는 내 미션이 {TICKET_RULES.partBonusMinMissions}건 이상 인증된 파트원 모두 응모권 +{TICKET_RULES.partBonus}장을 받았어요.</p>
          <PartBoardList r={r} myPart={myPart} showWinner={shown.has("partWinner")} />
        </Panel>
      )}

      {!livePairs && pairsPanel}

      {shown.has("praise") && (
        <Panel title="올해의 칭찬 한 줄">
          <div className="wall">
            {(r.praises || []).map((p, i) => (
              <Dialogue key={i} speaker={`to. ${nameOf(p.receiverPid)}`} tone="gold">{p.message}</Dialogue>
            ))}
          </div>
        </Panel>
      )}
    </div>
    </>
  );
}

// 가장 먼저 알아챈 사람: 알아챈 주차가 가장 이른 사람들(최종 지목에서야 맞힌 4는 제외)
// 발표 화면의 "올해의 칭찬 한 줄": 카드가 한 화면을 넘으면 위로 천천히 흘러간다.
// 마지막 카드까지 보이도록 실제 높이를 재서 흘러갈 거리와 시간을 정한다(카드 수와 상관없이 정해진 비율만 움직이면 뒤쪽 카드가 끝내 안 보인다).
function PraiseWall({ praises, nameOf }) {
  const wall = useRef(null);
  const inner = useRef(null);
  const [move, setMove] = useState(null); // { shift: 흘러갈 거리(px), secs }. null = 한 화면에 다 들어감
  useEffect(() => {
    const measure = () => {
      if (!wall.current || !inner.current) return;
      const shift = inner.current.scrollHeight - wall.current.clientHeight;
      setMove(shift > 4 ? { shift, secs: Math.max(12, Math.round(shift / WALL_SPEED)) } : null);
    };
    measure();
    window.addEventListener("resize", measure); // 전체 화면을 켜고 끌 때 다시 잰다
    return () => window.removeEventListener("resize", measure);
  }, [praises.length]);
  return (
    <div className="pres-wall" ref={wall}>
      <div ref={inner} className={move ? "pres-wall-inner moving" : "pres-wall-inner"}
        style={move ? { "--wall-shift": `-${move.shift}px`, animationDuration: `${move.secs}s` } : undefined}>
        {praises.map((p, k) => (
          <Dialogue key={k} speaker={`to. ${nameOf(p.receiverPid)}`} tone="gold">{p.message}</Dialogue>
        ))}
      </div>
    </div>
  );
}

function noticedTop(noticed) {
  const entries = Object.entries(noticed || {}).filter(([, w]) => w < 4);
  if (entries.length === 0) return null;
  const week = Math.min(...entries.map(([, w]) => w));
  return { week, pids: entries.filter(([, w]) => w === week).map(([pid]) => pid) };
}

function PartBoardList({ r, myPart, showWinner = true, big = false }) {
  return (
    <ol className={big ? "board big" : "board"}>
      {r.partBoard.map((x) => {
        const pct = x.max ? Math.round((x.done / x.max) * 100) : 0;
        return (
          <li key={x.part} className={x.part === myPart ? "me" : showWinner && x.winner ? "win" : ""}>
            <span className="board-rank">{1 + r.partBoard.filter((y) => y.done * x.max > x.done * y.max).length}위</span>
            <span className="board-main">
              <span className="board-name">{x.part}{showWinner && x.winner && <span className="loc-tag sm">우승</span>}{x.part === myPart && <span className="loc-tag sm">우리 파트</span>}</span>
              <span className="board-bar" role="img" aria-label={`완수율 ${pct}%`}><i style={{ width: `${pct}%` }} /></span>
            </span>
            <span className="board-num"><strong>{pct}%</strong><span className="small">{x.done} / {x.max} · {x.members}명</span></span>
          </li>
        );
      })}
    </ol>
  );
}

// ── 발표 화면(운영자가 넘기는 화면) ────────────────────────────────────────────────
// → / Space / PageDown: 다음, ← / PageUp: 이전, F: 전체 화면. 닫기는 버튼으로만(닫으면 운영자 화면에 모든 결과가 보여서, 실수로 닫히지 않게 Esc로는 닫지 않는다).
// 넘긴 장면 번호를 results/public.step에 남긴다(가장 멀리 간 장면). 참여자 결과 탭은 그 장면까지만 열린다.
// 큰 화면 없이 각자 휴대폰으로 본다(사용자가 정함, 12/8: "아이패드는 나만 보고 … 폰에서 보는 게 사실상 다야").
// 그래서 장면을 넘기면 곧바로(SAVE_DELAY) 남기고, 휴대폰 "따라 보기"(LiveView)가 같은 장면을 뜸 들이는 연출까지 그대로 보여 준다.
const T6_GAP_MS = 3000; // 6등: 한 명씩 공개하는 간격(사용자가 정함, 12/7: "약 3초 간격으로 한 명씩")
const PAIR_SUS = 1; // 짝 공개: 실루엣으로 뜸 들이는 시간(초)
const BEST_SUS = 1.8; // 2등: 두구두구 시간(초)
const SAVE_DELAY = 250; // 장면을 넘긴 뒤 휴대폰에 알리기까지(빠르게 여러 번 넘기면 마지막 장면만 쓴다)
const SLOW_MS = 3000; // 휴대폰에 알리는 저장이 이만큼 답이 없으면 발표 화면에 알린다(운영자 기기의 인터넷이 끊겼을 때 — 휴대폰이 유일한 화면이라 모르고 넘기면 안 된다)
const DRY_CTX = { stage: null, dry: true };
function Presenter({ r, slides, onClose, dry = false }) {
  const { nameOf } = useApp();
  useWakeLock(); // 넘기는 기기(아이패드)도 진행 중에 화면이 꺼지지 않게
  useEffect(() => { loadRecapPhotos(); }, []); // 결산 영상의 사진을 미리 읽어 둔다
  const [i, setI] = useState(() => (dry ? 0 : Math.min(r.step ?? 0, slides.length - 1)));
  const [auto, setAuto] = useState(false);
  const rootRef = useRef(null);
  const slide = slides[i];
  const last = slides.length - 1;
  const res = resolvePrizes(prizeInput(r));
  const started = res.seed != null;
  // 이 장면에서 할 일이 남았으면 다음으로 넘어가지 않는다(숫자 정하기, 종이로 뽑힌 이름 입력, 겹친 자리 다시 뽑기).
  // 자리를 비워 둔 채 넘어가야 하면 "비워 두고 넘어가기"를 누른다.
  const [skipped, setSkipped] = useState(() => new Set());
  const todo = dry ? "" : slide.type === "drawGo" ? (started ? "" : "\"시상 시작\"을 눌러야 다음 장면으로 넘어가요")
    : slide.type === "paper" && !res.t6 && res.open[slide.prize.key] > 0 && (slide.prize === PRIZES.grand || res.grand.length === 0) ? `${rankWord(slide.prize)} ${res.open[slide.prize.key]}자리를 더 입력해야 넘어가요`
      : slide.type === "refill" && !res.t6 && PAPER_TIERS.some((t) => res.open[t.key] > 0) ? "비게 된 자리를 다시 뽑아 입력해야 넘어가요"
        : "";
  const mustDraw = Boolean(todo) && !skipped.has(slide.id);
  const canSkip = mustDraw && slide.type !== "drawGo";
  // 결산 영상 장면: "다음"·"이전"이 영상 안의 화면(숫자·사진)을 한 장씩 넘기고, 마지막 화면에서야 다음 장면으로 간다.
  // 지금 화면의 이름을 public/stage.rf에 남겨 따라 보는 휴대폰도 같은 화면을 본다(저절로 넘어가지 않는다)
  const photos = useRecapPhotos();
  const [rk, setRk] = useState(0);
  const recap = slide.type === "intro" ? recapFrames(r, photos) : null;
  const rkNow = recap ? Math.min(rk, recap.length - 1) : 0;
  const rf = recap ? recap[rkNow] : "";
  const go = (d) => {
    if (recap && d > 0 && rkNow < recap.length - 1) { setRk(rkNow + 1); return; }
    if (recap && d < 0 && rkNow > 0) { setRk(rkNow - 1); return; }
    if (d > 0 && mustDraw) return;
    const to = Math.max(0, Math.min(last, i + d));
    if (slides[to].type === "intro" && to !== i) setRk(d > 0 ? 0 : 999); // 앞에서 들어오면 첫 화면, 뒤에서 돌아오면 맺음말
    setI(to);
  };

  // 발표 화면을 열면 지금 장면을 휴대폰 "지금 차례" 줄에 한 번 남긴다(첫 장면 "오늘의 식순"은 장면 번호가 0이라 아래에서는 남기지 않는다)
  const key = `${i}:${rf}`; // 장면 번호 + 결산 영상 화면
  const sent = useRef(""); // 휴대폰에 마지막으로 알린 장면(같은 장면을 두 번 쓰지 않게 — 쓸 때마다 휴대폰 수만큼 읽기가 든다)
  // 휴대폰에 전달됐는지: ok / wait(보내는 중) / slow(SLOW_MS 넘게 답이 없음 — 인터넷이 끊기면 저장은 기다렸다가 다시 이어지면 간다) / fail(거부됨)
  const [sync, setSync] = useState("ok");
  const seq = useRef(0);
  const push = (p) => {
    const id = ++seq.current;
    setSync("wait");
    const slow = setTimeout(() => { if (seq.current === id) setSync("slow"); }, SLOW_MS);
    p.then(() => { clearTimeout(slow); if (seq.current === id) setSync("ok"); }, () => { clearTimeout(slow); if (seq.current === id) setSync("fail"); });
  };
  const resend = () => { sent.current = key; push(i >= (r.step ?? 0) ? saveStep(slides, i, rf) : saveView(i, rf)); };
  useEffect(() => { if (!dry && i >= (r.step ?? 0)) { sent.current = key; push(saveStep(slides, i, rf)); } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (dry || sent.current === key) return undefined;
    const fresh = i > (r.step ?? -1);
    const t = setTimeout(() => { sent.current = key; push(fresh ? saveStep(slides, i, rf) : saveView(i, rf)); }, SAVE_DELAY);
    return () => clearTimeout(t);
  }, [key, r.step]); // eslint-disable-line react-hooks/exhaustive-deps
  // 로그인 없이 보는 결산(lib/openRecap.js): 운영자가 링크를 만들어 두었으면 결산 영상의 지금 화면 이름을 open/{열쇠}.rf에도 남긴다.
  // 발표와 따로 움직인다 — 링크가 없으면 아무것도 하지 않고, 실패해도 발표에는 영향이 없다
  const [openKey, setOpenKey] = useState(null);
  useEffect(() => { if (!dry) loadOpenLink().then((l) => setOpenKey(l?.key || null)).catch(() => {}); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const openRf = openRfOf(slides, i, rf);
  const openSent = useRef(null);
  useEffect(() => {
    if (dry || !openKey || openSent.current === openRf) return undefined;
    const t = setTimeout(() => { openSent.current = openRf; pushOpenRf(openKey, openRf).catch(() => { openSent.current = null; }); }, SAVE_DELAY);
    return () => clearTimeout(t);
  }, [openKey, openRf]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const on = (e) => {
      if (e.target.tagName === "INPUT") return;
      if (["ArrowRight", "PageDown", " "].includes(e.key)) { e.preventDefault(); go(1); }
      else if (["ArrowLeft", "PageUp"].includes(e.key)) { e.preventDefault(); go(-1); }
      else if (e.key === "f" || e.key === "F") toggleFull();
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  });
  // 자동 넘기기: 짝 공개 구간에서만(질문 3초, 정답 5초)
  useEffect(() => {
    if (!auto || !slide || !slide.type.startsWith("pair")) return undefined;
    const t = setTimeout(() => go(1), slide.type === "pairAsk" ? 3000 : 5000);
    return () => clearTimeout(t);
  }, [auto, i]); // eslint-disable-line react-hooks/exhaustive-deps
  function toggleFull() {
    if (document.fullscreenElement) document.exitFullscreen?.();
    else rootRef.current?.requestFullscreen?.().catch(() => {});
  }
  const skipPairs = () => setI(Math.max(i, slides.findIndex((s) => s.id === "sec3")));
  const pairCount = slides.filter((s) => s.type === "pairShow").length;
  // 장면 왼쪽 위의 지금 식순(엽서의 번호와 제목). 식순 제목이 크게 나오는 장면에는 없다
  const chip = slide.sec > 0 && !["intro", "chainIntro", "section"].includes(slide.type) ? PROGRAM.find((p) => p.n === slide.sec) : null;
  // 추첨한 뒤 발표가 끝나기 전에 닫으면 운영자 화면(결과 탭)에 아직 발표하지 않은 당첨자까지 보인다
  const close = () => {
    if (dry) { onClose(); return; }
    if (started && i < last && !window.confirm("발표 화면을 닫을까요?\n\n닫으면 이 화면(운영자 결과 탭)에 아직 발표하지 않은 당첨자까지 모두 보여요. 옆 사람이 볼 수 있다면 발표를 마친 뒤에 닫아 주세요.")) return;
    if (i > (r.step ?? -1) && sent.current !== key) saveStep(slides, i, rf).catch(() => {}); // 늦게 남기려던 장면 번호를 닫기 전에 남긴다
    onClose();
  };

  return (
    <div className="presenter" ref={rootRef} role="dialog" aria-label="발표 화면">
      <PresenterDeco />
      {chip && <div className="pres-sec-chip"><span className="pres-num">{chip.n}</span>{chip.title}</div>}
      <div className="pres-stage" key={slide.id}>
        {dry ? <ViewerCtx.Provider value={DRY_CTX}><Slide r={r} slide={slide} nameOf={nameOf} pairCount={pairCount} recap={{ k: rkNow, setK: setRk }} /></ViewerCtx.Provider>
          : <Slide r={r} slide={slide} nameOf={nameOf} pairCount={pairCount} recap={{ k: rkNow, setK: setRk }} />}
      </div>
      {recap && recapCue(recap, rkNow) && <p className="pres-cue" data-testid="recap-cue">🎤 {recapCue(recap, rkNow)}</p>}
      <div className={mustDraw || sync === "slow" || sync === "fail" ? "pres-controls need" : "pres-controls"}>
        {dry && <span className="small">미리 보기 · 저장 안 함</span>}
        {sync === "slow" && <span className="small pres-sync" role="alert">⚠ 휴대폰에 아직 전달되지 않았어요. 이 기기의 인터넷 연결을 확인해 주세요(이어지면 저절로 전달돼요)</span>}
        {sync === "fail" && <><span className="small pres-sync" role="alert">⚠ 휴대폰에 전달하지 못했어요</span><button className="pk-btn sm gold" onClick={resend}>다시 보내기</button></>}
        <button className="pk-btn sm" onClick={() => go(-1)} disabled={i === 0}>◀ 이전</button>
        <span className="small">{i + 1} / {slides.length}{recap && <b className="pres-recap-n"> · 결산 화면 {rkNow + 1} / {recap.length}</b>}</span>
        <button className="pk-btn main" onClick={() => go(1)} disabled={i === last || mustDraw}>다음 ▶</button>
        {mustDraw && <span className="small">{todo}</span>}
        {canSkip && <button className="text-btn" onClick={() => setSkipped((x) => new Set(x).add(slide.id))}>비워 두고 넘어가기</button>}
        {slide.type.startsWith("pair") && (
          <>
            <button className={auto ? "pk-btn sm gold" : "pk-btn sm"} aria-pressed={auto} onClick={() => setAuto(!auto)}>{auto ? "자동 넘기기 끄기" : "자동 넘기기"}</button>
            <button className="pk-btn sm" onClick={() => window.confirm("남은 짝 공개를 건너뛸까요? (참여자 화면에는 모든 짝이 열려요)") && skipPairs()}>남은 짝 건너뛰기</button>
          </>
        )}
        <button className="pk-btn sm" onClick={toggleFull}>전체 화면</button>
        <button className="pk-btn sm ghost" onClick={close}>닫기</button>
      </div>
    </div>
  );
}

// 휴대폰 "따라 보기"(보기 전용): 운영자가 지금 띄운 장면을 발표 화면과 같은 모양으로 보여 준다(이펙트 포함).
// 장면은 public/stage.view(공개된 범위 안에서), 내용은 results/public. 넘기는 단추는 없다.
function LiveView({ r, slides, stage, onClose }) {
  const { nameOf } = useApp();
  useWakeLock();
  useEffect(() => { loadRecapPhotos(); }, []); // 결산 영상의 사진을 미리 읽어 둔다(영상 장면이 오기 전에)
  const i = liveIndex(r, slides, stage);
  const slide = slides[i];
  const pairCount = slides.filter((x) => x.type === "pairShow").length;
  const chip = slide.sec > 0 && !["intro", "chainIntro", "section"].includes(slide.type) ? PROGRAM.find((x) => x.n === slide.sec) : null;
  const ctx = useMemo(() => ({ stage }), [stage]);
  return (
    <ViewerCtx.Provider value={ctx}>
      <div className="presenter is-viewer" role="dialog" aria-label="발표 따라 보기">
        <PresenterDeco />
        {chip && <div className="pres-sec-chip"><span className="pres-num">{chip.n}</span>{chip.title}</div>}
        <div className="pres-stage" key={slide.id}>
          <Slide r={r} slide={slide} nameOf={nameOf} pairCount={pairCount} />
        </div>
        <div className="pres-controls viewer">
          <span className="small"><span className="stage-live" aria-hidden="true" /> 발표 따라 보는 중 · {i + 1} / {slides.length}</span>
          <button className="pk-btn sm" onClick={onClose}>목록으로 보기</button>
        </div>
      </div>
    </ViewerCtx.Provider>
  );
}

// 식순 제목(엽서처럼 금색 동그라미 번호 + 제목 + 한 줄)
function SectionTitle({ p }) {
  return (
    <div className="pres-section">
      <span className="pres-num big pop">{p.n}</span>
      <h1 className="pres-title">{p.title}</h1>
      <p className="pres-sub gold">{p.sub}</p>
    </div>
  );
}
// 식순 5개 중 지금 어디인지(지난 것은 흐리게)
function ProgramDots({ now }) {
  return (
    <ol className="pres-dots" aria-label={`식순 ${now} / ${PROGRAM.length}`}>
      {PROGRAM.map((p) => <li key={p.n} className={p.n === now ? "is-now" : p.n < now ? "is-done" : ""}>{p.n}</li>)}
    </ol>
  );
}

const reducedMotion = () => typeof window !== "undefined" && Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
// 0부터 세어 올라가는 숫자(결산 영상)
function CountUp({ to = 0, ms = 1100 }) {
  const [v, setV] = useState(() => (reducedMotion() ? to : 0));
  useEffect(() => {
    if (reducedMotion()) { setV(to); return undefined; }
    let raf;
    const t0 = performance.now();
    const tick = (t) => {
      const k = Math.min(1, (t - t0) / ms);
      setV(Math.round(to * (1 - (1 - k) ** 3)));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [to, ms]);
  return <>{v.toLocaleString("ko-KR")}</>;
}

// ── 식순 1번 "3주 결산의 시간": 자동으로 흘러가는 결산 영상(사용자가 정함, 12/7: "3주간의 결산 영상") ─────────────
// 숫자는 집계 때 정해진다(results/public.stats, stats.recap — lib/recap.js). 이름·짝·파트별 숫자는 없다(짝 공개 전 장면).
// 한 화면씩 RECAP_MS마다 넘어가고 마지막 화면에서 멈춘다. 아래 점을 누르면 그 화면으로 간다. 다음 장면은 평소처럼 "다음 ▶".
const RECAP_MS = 4500;
const RECAP_GRID_MS = 9000; // 사진 모아 보기 화면
const LEVEL_TILES = [["easy", "쉬움"], ["normal", "보통"], ["hard", "도전"], ["gold", "✨ 황금"], ["praise", "칭찬만"]];
const ymd = (d) => { const [, m, dd] = d.split("-").map(Number); return `${m}.${dd}`; };
// 결산 사진(운영 화면 "결산 영상 사진"에서 올린 것 — lib/recapPhotos.js). 없으면 null이고 영상은 숫자 화면만 흘러간다
// 한 장에 안 들어가면 글씨·사진을 조금씩 줄인다(--fit: 1 → 0.5, styles.css가 이 값을 곱한다).
// 후기는 줄바꿈이 많으면 글자 수가 적어도 길어서(실제 후기에서 봄), 글자 수로 정한 크기만으로는 좁은 휴대폰에서 넘친다.
// 사진이 그려진 뒤·글꼴을 받은 뒤·화면 크기가 바뀐 뒤에 다시 잰다.
function useFit(deps) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const stage = el?.closest(".pres-stage");
    if (!el || !stage) return undefined;
    let on = true;
    const fit = () => {
      if (!on) return;
      let k = 1;
      el.style.setProperty("--fit", "1");
      const before = stage.scrollHeight;
      while (k > 0.5 && stage.scrollHeight > stage.clientHeight + 1) {
        k -= 0.05;
        el.style.setProperty("--fit", k.toFixed(2));
      }
      // 줄여도 달라지지 않으면(넘치는 까닭이 이 글·사진이 아니면) 원래 크기로 둔다
      if (stage.scrollHeight > stage.clientHeight + 1 && before - stage.scrollHeight < 2) el.style.setProperty("--fit", "1");
    };
    fit();
    const imgs = [...el.querySelectorAll("img")];
    imgs.forEach((img) => img.addEventListener("load", fit));
    window.addEventListener("resize", fit);
    document.fonts?.ready?.then(fit).catch(() => {});
    return () => {
      on = false;
      imgs.forEach((img) => img.removeEventListener("load", fit));
      window.removeEventListener("resize", fit);
    };
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  return ref;
}
function useRecapPhotos() {
  const [photos, setPhotos] = useState(() => loadedRecapPhotos() || null);
  useEffect(() => {
    let on = true;
    loadRecapPhotos().then((v) => { if (on) setPhotos(v); });
    return () => { on = false; };
  }, []);
  return photos;
}
function recapFrames(r, photos) {
  const s = r.stats || {};
  const x = s.recap || null;
  const f = ["open"];
  if (s.people != null) f.push("people");
  if (x && Object.keys(x.weeks || {}).length > 0) f.push("weeks");
  if (x || s.missions != null) f.push("missions");
  if (x?.popular?.length > 0) f.push("popular");
  if (x?.messages > 0) f.push("words");
  if (s.reviews != null) f.push("feed");
  if (x?.guesses > 0 || s.angelMissions > 0) f.push("guess");
  f.push(...photoFrames(photos)); // 사진 화면(사진마다 하나)과 모아 보기 — 숫자 화면 뒤, 맺음말 앞
  f.push("outro");
  return f;
}
// 로그인 없이 보는 결산 영상(사용자가 정함, 12/9: "로그인 안 해도 결산은 다 같이 볼 수 있게"). 주소 …/?recap=열쇠 로 열면 App이 이 화면만 보인다.
// open/{열쇠} 1건을 구독해(보안 규칙 20261209: 열쇠를 아는 사람은 로그인 없이 get) 숫자·캐릭터 번호와 운영자가 지금 띄운 화면 이름(rf)을 받는다.
//  - rf가 ""(발표 전): 첫 화면에 머문다 / 화면 이름: 운영자가 넘기는 대로 따라간다 / "done"(영상이 끝남): 각자 다시 볼 수 있다(저절로 넘어감)
// 결산 영상만 보인다 — 마니또 공개·시상은 로그인한 화면에서만.
export function OpenRecap({ k }) {
  useState(() => { setRecapPhotoSource({ col: "open", indexId: openIndexId(k), photoId: (i) => openPhotoId(k, i) }); return true; });
  const [data, setData] = useState(undefined); // undefined: 읽는 중, null: 없음(닫힌 링크·틀린 주소·규칙이 예전 것)
  useWakeLock();
  useEffect(() => onSnapshot(doc(db, "open", k), (s) => setData(s.exists() ? s.data() : null), () => setData(null)), [k]);
  const faces = data?.faces;
  const app = useMemo(() => ({ avatarOf: (pid) => faces?.[pid] ?? defaultAvatar(pid), avatarReady: () => true, loadAvatar: () => {} }), [faces]);
  const { mode, frame } = openMode(data?.rf);
  const ctx = useMemo(() => (mode === "free" ? null : { stage: { rf: frame } }), [mode, frame]);
  const r = useMemo(() => ({ stats: data?.stats || {}, partBoard: data?.parts ? [0] : [] }), [data?.stats, data?.parts]);
  const home = () => { window.location.href = window.location.pathname; };
  if (data === undefined) return <Loading text="결산 영상을 불러오는 중" />;
  if (!data) {
    return (
      <main className="app narrow">
        <section className="panel">
          <h2 className="panel-title">결산 영상을 열 수 없어요</h2>
          <p>링크가 닫혔거나 주소가 달라요. 운영진에게 링크를 다시 받아 주세요.</p>
          <button className="pk-btn main" onClick={home}>사이트로 가기 (로그인)</button>
        </section>
      </main>
    );
  }
  return (
    <AppCtx.Provider value={app}>
      <ViewerCtx.Provider value={ctx}>
        <div className="presenter is-viewer" role="dialog" aria-label="결산 영상" data-open-mode={mode}>
          <PresenterDeco />
          <div className="pres-stage"><Recap key={mode === "free" ? "free" : "live"} r={r} /></div>
          <div className="pres-controls viewer">
            <span className="small">
              {mode === "wait" ? "곧 시작해요 · 운영진이 넘기면 같이 넘어가요"
                : mode === "follow" ? <><span className="stage-live" aria-hidden="true" /> 결산 영상 같이 보는 중</>
                  : "결산 영상이 끝났어요(다시 보기) · 마니또 공개와 시상은 로그인한 화면에서 볼 수 있어요"}
            </span>
            <button className="pk-btn sm" onClick={home}>로그인하러 가기</button>
          </div>
        </div>
      </ViewerCtx.Provider>
    </AppCtx.Provider>
  );
}
// 집계 전 미리 보기(운영 화면 "결산 영상 사진" → "영상 미리 보기", 사용자가 정함 12/9: "그때 아예 처음 보는 건 좀 그렇잖아... 미리 보게 해줘"):
// 발표 때와 같은 방식으로 운영자가 "다음"·"이전"(화살표 키)으로 넘기고, 아래에 그 화면의 멘트(recap.js RECAP_CUES)가 보인다. 아무것도 저장하지 않는다.
// r = { stats } — 숫자는 운영 화면이 지금 자료로 계산해 넘긴다(recap.js recapScreenStats, 집계와 같은 식)
export function RecapRehearsal({ r, note = "", onClose }) {
  const photos = useRecapPhotos();
  const frames = recapFrames(r, photos);
  const [k, setK] = useState(0);
  const last = frames.length - 1;
  const now = Math.min(k, last);
  const go = (d) => setK(Math.max(0, Math.min(last, now + d)));
  useEffect(() => {
    const on = (e) => {
      if (["ArrowRight", "PageDown", " "].includes(e.key)) { e.preventDefault(); go(1); }
      else if (["ArrowLeft", "PageUp"].includes(e.key)) { e.preventDefault(); go(-1); }
      else if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  });
  const cue = recapCue(frames, now);
  return (
    <div className="presenter" role="dialog" aria-label="결산 영상 미리 보기">
      <PresenterDeco />
      <div className="pres-stage"><Recap r={r} ctl={{ k: now, setK }} /></div>
      {cue && <p className="pres-cue" data-testid="recap-cue">🎤 {cue}</p>}
      <div className="pres-controls need">
        <span className="small">미리 보기 · 저장 안 함{note ? ` · ${note}` : ""}</span>
        <button className="pk-btn sm" onClick={() => go(-1)} disabled={now === 0}>◀ 이전</button>
        <span className="small"><b className="pres-recap-n">결산 화면 {now + 1} / {frames.length}</b></span>
        <button className="pk-btn main" onClick={() => go(1)} disabled={now === last}>다음 ▶</button>
        <button className="pk-btn sm ghost" onClick={onClose}>닫기</button>
      </div>
    </div>
  );
}
// 화면을 넘기는 방식 세 가지:
//  - ctl({ k, setK }): 발표 화면(운영자) — "다음"·"이전"·아래 점으로 운영자가 넘긴다(저절로 넘어가지 않는다)
//  - 따라 보기(휴대폰 LiveView): 발표 화면이 띄운 화면(public/stage.rf)을 그대로 따라간다. 점은 누를 수 없다
//  - 그 밖(결과 탭 "다시 보기", 예전 코드로 넘기는 발표): 저절로 넘어가고 점으로 고를 수 있다. 운영 화면 미리 보기(RecapRehearsal)는 발표 화면처럼 ctl로 넘긴다
export function Recap({ r, ctl = null }) {
  const viewer = useContext(ViewerCtx);
  const photos = useRecapPhotos();
  const frames = recapFrames(r, photos);
  const [own, setOwn] = useState(0);
  const rf = viewer?.stage?.rf;
  const follow = !ctl && typeof rf === "string" && rf !== "";
  const held = useRef(0); // 따라 보기: 아직 모르는 화면(사진을 읽는 중)이면 보던 화면에 머문다
  if (follow && frames.indexOf(rf) >= 0) held.current = frames.indexOf(rf);
  const k = Math.min(ctl ? ctl.k : follow ? held.current : own, frames.length - 1);
  const setK = ctl ? ctl.setK : follow ? null : setOwn;
  const manual = Boolean(ctl) || follow;
  const photoOf = (name) => (name?.startsWith("photo") ? photos?.items[Number(name.slice(5))] : null);
  useEffect(() => {
    if (manual || k >= frames.length - 1) return undefined;
    const name = frames[k];
    const t = setTimeout(() => setOwn(k + 1), k === 0 ? 3500 : photoOf(name) ? photoMs(photoOf(name)) : name === "grid" ? RECAP_GRID_MS : RECAP_MS);
    return () => clearTimeout(t);
  }, [k, frames.length, manual]); // eslint-disable-line react-hooks/exhaustive-deps
  const s = r.stats || {};
  const x = s.recap || {};
  const start = SCHEDULE.find((e) => e.kind === "week")?.date;
  const party = SCHEDULE.find((e) => e.kind === "party")?.date;
  const days = start && party ? Math.round((new Date(party) - new Date(start)) / 86400000) : null;
  const doneTotal = Object.values(x.levels || {}).reduce((a, b) => a + b, 0);
  const people = x.faces || [...new Set((r.pairs || []).map((p) => p.giverPid))];
  const f = frames[k];
  const fitRef = useFit([f, photos]);
  let body;
  if (f === "open") {
    body = (
      <>
        <ProgramDots now={1} />
        <SectionTitle p={PROGRAM[0]} />
        {start && party && <p className="pres-dates">{ymd(start)} → {ymd(party)}{days ? ` · ${days}일` : ""}</p>}
      </>
    );
  } else if (f === "people") {
    body = (
      <>
        <p className="pres-kicker">함께한 사람</p>
        <p className="pres-big"><CountUp to={s.people} />명</p>
        <p className="pres-sub">3주 동안 서로를 몰래 챙겼어요</p>
        {people.length > 0 && (
          <div className="pres-row dense recap-crowd">
            {people.map((pid, j) => <span key={pid} className="recap-face" style={{ animationDelay: `${Math.min(j * 25, 1200)}ms` }}><Avatar pid={pid} size={people.length > 40 ? 46 : 56} /></span>)}
          </div>
        )}
      </>
    );
  } else if (f === "weeks") {
    body = (
      <>
        <p className="pres-kicker">주차별 미션 완료율</p>
        <div className="recap-bars">
          {Object.entries(x.weeks).sort(([a], [b]) => a - b).map(([w, pct]) => (
            <div key={w} className="recap-bar">
              <span className="recap-bar-label">{w}주차</span>
              <span className="recap-bar-track"><i style={{ width: `${pct}%` }} /></span>
              <b className="recap-bar-num"><CountUp to={pct} />%</b>
            </div>
          ))}
        </div>
      </>
    );
  } else if (f === "missions") {
    body = (
      <>
        <p className="pres-kicker">완료한 미션</p>
        <p className="pres-big"><CountUp to={doneTotal || s.missions || 0} />개</p>
        {doneTotal > 0 && (
          <div className="recap-tiles">
            {LEVEL_TILES.filter(([key]) => (x.levels?.[key] || 0) > 0).map(([key, label]) => (
              <span key={key} className={`recap-tile lv-${key}`}><small>{label}</small><b><CountUp to={x.levels[key]} /></b></span>
            ))}
          </div>
        )}
        {x.how && (x.how.real + x.how.site > 0) && (
          <p className="pres-sub">실물 전달 <b>{x.how.real}</b>번 · 사이트 쪽지 <b>{x.how.site}</b>번{x.cost > 0 ? <> · 돈이 드는 미션 <b>{x.cost}</b>번</> : null}</p>
        )}
      </>
    );
  } else if (f === "popular") {
    body = (
      <>
        <p className="pres-kicker">가장 많이 고른 카드</p>
        <ol className="recap-cards">
          {x.popular.map((c, j) => (
            <li key={c.title} className="pop" style={{ animationDelay: `${j * 350}ms` }}>
              <span className="recap-rank">{j + 1}</span>
              <span className={c.gold ? "pres-tag gold" : "pres-tag"}>{c.gold ? "황금" : LEVEL_LABEL[c.level] || ""}</span>
              <span className="recap-card-title">{c.title}</span>
              <b className="recap-card-n">{c.n}번</b>
            </li>
          ))}
        </ol>
      </>
    );
  } else if (f === "words") {
    body = (
      <>
        <p className="pres-kicker">3주 동안 마니또가 보낸 글</p>
        <p className="pres-big"><CountUp to={x.messages} />통</p>
        <p className="pres-sub">모두 <b><CountUp to={x.chars} ms={1600} /></b>자</p>
        <p className="pres-sub">
          {[x.notes > 0 && `추가 쪽지 ${x.notes}통`, x.praise > 0 && `칭찬 카드 ${x.praise}장`, x.toManito > 0 && `대상이 보낸 "마니또에게 한마디" ${x.toManito}번`].filter(Boolean).join(" · ")}
        </p>
      </>
    );
  } else if (f === "feed") {
    body = (
      <>
        <p className="pres-kicker">익명 피드</p>
        <div className="recap-pair">
          <p className="pres-big"><small>후기</small><CountUp to={s.reviews} />개</p>
          <p className="pres-big"><small>공감</small>♥ <CountUp to={s.likes || 0} /></p>
        </div>
      </>
    );
  } else if (f === "guess") {
    body = (
      <>
        <p className="pres-kicker">누가 내 마니또일까?</p>
        {x.guesses > 0 && <p className="pres-big"><small>매주 남긴 추측</small><CountUp to={x.guesses} />번</p>}
        {s.angelMissions > 0 && <p className="pres-sub">마니또가 바빴던 분을 위한 수호천사 미션도 <b>{s.angelMissions}</b>번</p>}
      </>
    );
  } else if (photoOf(f)) {
    // 사진 화면: 사진(한두 장) + 날짜·제목·한 줄 + 받은 사람의 후기. 세로 화면에서는 사진이 위로 간다
    const it = photoOf(f);
    body = (
      <div ref={fitRef} className={`recap-photo sz-${photoSize(it)}${it.imgs.length > 1 ? " two" : ""}`}>
        <div className="recap-photo-imgs">{it.imgs.map((src, j) => <img key={j} src={src} alt="" />)}</div>
        <div className="recap-photo-text">
          {it.date && <span className="recap-date">{it.date}</span>}
          {it.title && <h2 className="pres-h2">{it.title}</h2>}
          {it.caption && <p className="pres-sub">{it.caption}</p>}
          {it.review && (
            <blockquote className="recap-review">
              {it.review}
              <footer>받은 사람의 후기{it.week ? ` · ${it.week}주차 미션` : ""}{it.likes ? ` · ♥ ${it.likes}` : ""}</footer>
            </blockquote>
          )}
        </div>
      </div>
    );
  } else if (f === "grid") {
    const g = photos.grid;
    body = (
      <>
        {g.title && <h2 className="pres-h2">{g.title}</h2>}
        <div className={`recap-grid${g.thumbs.length > 12 ? " many" : ""}`} style={{ "--cols": Math.min(8, Math.max(3, Math.ceil(g.thumbs.length / 2))) }}>
          {g.thumbs.map((src, j) => <img key={j} src={src} alt="" style={{ animationDelay: `${Math.min(j * 90, 1500)}ms` }} />)}
        </div>
        {g.sub && <p className="pres-sub gold">{g.sub}</p>}
      </>
    );
  } else {
    body = (
      <>
        <h1 className="pres-title pop">3주 동안 정말 고마웠어요!</h1>
        <p className="pres-sub gold">{(r.partBoard || []).length > 0 ? "이제 파트 대항전 결과를 볼까요?" : "이제 마니또를 공개합니다"}</p>
      </>
    );
  }
  return (
    <div className="pres-center wide recap" data-frame={f}>
      <div className="recap-frame" key={f}>{body}</div>
      <div className={frames.length > 12 ? "recap-nav many" : "recap-nav"} role="group" aria-label="결산 영상">
        {frames.map((name, j) => (
          <button key={name} type="button" className={j === k ? "is-on" : j < k ? "is-done" : ""} aria-label={`결산 ${j + 1}번째 화면`} aria-current={j === k ? "step" : undefined} disabled={!setK} onClick={setK ? () => setK(j) : undefined} />
        ))}
      </div>
    </div>
  );
}

// 소개하고 싶은 후기: 상과 무관하게, 작성자마다 한 장면(이름과 함께 — 짝 공개 뒤라 익명이 아니다. 같은 작성자의 후기는 나란히 묶는다).
// 작성자를 모르는 줄(예전 집계)은 한 편에 한 장면·이름 없이. 글이 길수록 글씨를 줄이고(reviewSize·groupSize), 그래도 넘치면 더 줄인다(useFit)
function ShareSlide({ r, k, nameOf }) {
  const groups = shareGroups(r.reviewShow);
  const g = groups[k] || { pid: null, rows: [] };
  const fitRef = useFit([k, g.rows.map((x) => x.review).join("\n")]);
  const size = g.rows.length > 1 ? groupSize(g.rows) : reviewSize(g.rows[0]?.review);
  return (
    <div className="pres-center wide">
      <p className="pres-kicker">소개하고 싶은 후기 <span className="pres-count">{k + 1} / {groups.length}</span></p>
      {k === 0 && <p className="pres-sub">공감 순위와 상관없이, 정성이 가득했던 후기를 함께 읽어요</p>}
      {g.pid && (
        <div className="share-who">
          <Avatar pid={g.pid} size={64} />
          <div>
            <h2 className="share-name">{nameOf(g.pid)} 님</h2>
            <p className="share-intro">{shareIntro(g.rows.length)}</p>
          </div>
        </div>
      )}
      <div ref={fitRef} className={`share-list n${Math.min(g.rows.length, 3)}`}>
        {g.rows.map((rv, i) => (
          <figure key={i} className="share-item">
            <blockquote className={`pres-quote share sz-${size}`}>{rv.review}</blockquote>
            <figcaption>{g.pid ? "" : "익명 피드 · "}{rv.slot ? `${rv.slot}주차 미션 후기` : "미션 후기"}{rv.likes ? ` · ♥ ${rv.likes}` : ""}</figcaption>
          </figure>
        ))}
      </div>
    </div>
  );
}

function Slide({ r, slide, nameOf, pairCount, recap = null }) {
  const s = r.stats || {};
  switch (slide.type) {
    case "program":
      // 시작 전(입장·착석): 엽서와 같은 오늘의 식순
      return (
        <div className="pres-center">
          <p className="pres-kicker">S1FA 마니또 송년회</p>
          <h1 className="pres-title pres-program-title">오늘의 식순</h1>
          <ol className="pres-program">
            {PROGRAM.map((p) => (
              <li key={p.n}><span className="pres-num">{p.n}</span><span className="pres-program-text"><b>{p.title}</b><small>{p.sub}</small></span></li>
            ))}
          </ol>
        </div>
      );
    case "cardWrite":
      // 시작 전: 자리의 크리스마스 카드에 내 마니또에게 한두 줄(마니또가 공개되면 대상이 걸어가 직접 건넨다)
      return (
        <div className="pres-center">
          <p className="pres-kicker">시작하기 전에</p>
          <h1 className="pres-title">카드를 써 주세요</h1>
          <div className="pres-letter">
            <p>자리에 놓인 크리스마스 카드에</p>
            <p className="pres-letter-big">"3주 동안 나를 챙겨 준 <b>내 마니또</b>에게"</p>
            <p>한두 줄 써 주세요</p>
          </div>
          <ul className="pres-steps">
            <li>받는 사람 이름은 비워 두세요. 아직 누군지 모르니까요!</li>
            <li>마니또가 공개되면 카드를 들고 가서 직접 건네요</li>
          </ul>
        </div>
      );
    case "section": {
      const p = PROGRAM.find((x) => x.n === slide.sec);
      return (
        <div className="pres-center">
          <ProgramDots now={p.n} />
          <SectionTitle p={p} />
        </div>
      );
    }
    case "intro":
      return <Recap r={r} ctl={recap} />;
    case "parts":
      return (
        <div className="pres-center wide">
          <h2 className="pres-h2">파트 대항전 최종 순위</h2>
          <p className="pres-sub">받는 사람이 인증한 미션 기준 완수율</p>
          <PartBoardList r={r} showWinner={false} big />
        </div>
      );
    case "partWinner": {
      const win = (r.partBoard || []).filter((x) => x.winner).map((x) => x.part);
      return (
        <div className="pres-center">
          <p className="pres-kicker">우승 파트는…</p>
          <h1 className="pres-title pop delay">{win.join(", ") || "없음"}</h1>
          <p className="pres-sub delay2">미션을 {TICKET_RULES.partBonusMinMissions}건 이상 한 파트원 응모권 +{TICKET_RULES.partBonus}장!</p>
        </div>
      );
    }
    case "chainIntro":
      return (
        <div className="pres-center">
          <ProgramDots now={2} />
          <SectionTitle p={PROGRAM[1]} />
          <ol className="pres-steps">
            <li>내 이름이 불리면 <b>카드를 들고</b> 일어나요</li>
            <li>마니또가 공개되면 마니또 자리로 가서 카드를 건네요</li>
            <li>공개된 마니또가 다음 차례의 주인공이 돼요</li>
          </ol>
          <p className="pres-sub">모두 {pairCount}쌍</p>
        </div>
      );
    case "pairAsk": {
      const guess = r.guesses?.[slide.receiverPid];
      return (
        <div className="pres-center">
          <p className="pres-kicker">{slide.i + 1} / {pairCount}</p>
          <div className="pres-spot"><Avatar pid={slide.receiverPid} size={170} /></div>
          <h1 className="pres-title">{nameOf(slide.receiverPid)}님의 마니또는…?</h1>
          <p className="pres-sub">{guess ? `${nameOf(slide.receiverPid)}님이 지목한 사람: ${nameOf(guess)}` : "최종 지목을 하지 않았어요"}</p>
        </div>
      );
    }
    case "pairShow": {
      const guess = r.guesses?.[slide.receiverPid];
      const correct = guess === slide.giverPid;
      const week = r.noticed?.[slide.receiverPid];
      const story = r.story?.[slide.giverPid] || [];
      return (
        <div className="pres-center">
          {/* 실루엣이 떨리다가 번쩍 하고 드러난다(맞혔으면 금빛, 끝까지 숨었으면 푸른 색종이). 쌍이 많아 번쩍임은 약하게 */}
          <FxLayer><Flash at={PAIR_SUS * 0.9} y={34} soft /><Burst at={PAIR_SUS * 0.93} y={34} n={36} tone={correct ? "gold" : "hide"} /></FxLayer>
          <p className="pres-kicker">{nameOf(slide.receiverPid)}님의 마니또는</p>
          <div className="pres-spot">
            <Rays at={PAIR_SUS} />
            <span className="fx-sil" style={{ "--sus": `${PAIR_SUS}s` }}><Avatar pid={slide.giverPid} size={170} /></span>
          </div>
          <h1 className="pres-title fx-name" style={{ "--at": `${PAIR_SUS * 0.95}s` }}>{nameOf(slide.giverPid)}</h1>
          <p className={correct ? "pres-badge ok fx-stamp" : "pres-badge fx-stamp"} style={{ "--at": `${PAIR_SUS + 0.45}s` }}>
            {correct ? (week && week < 4 ? `정답! ${week}주차부터 알고 있었어요` : "정답! 맞혔어요") : "끝까지 들키지 않았어요 · 은신 성공"}
          </p>
          {story.some((x) => x.done) && (
            <ul className="pres-story fx-fade" style={{ "--at": `${PAIR_SUS + 0.8}s` }}>
              {story.filter((x) => x.done).map((x) => (
                <li key={x.slot}>
                  <span className={isGoldCard({ text: x.text }) ? "pres-tag gold" : "pres-tag"}>
                    {x.slot}주차 · {x.level === "praise" ? "칭찬" : isGoldCard({ text: x.text }) ? "황금" : LEVEL_LABEL[x.level] || ""}
                  </span>
                  <span className="pres-story-text">{x.level === "praise" ? "칭찬 카드" : x.text}</span>
                  {x.redeemed && <span className="pres-check" aria-label="인증됨">✔</span>}
                </li>
              ))}
            </ul>
          )}
        </div>
      );
    }
    case "detective": {
      const q = noticedTop(r.noticed);
      // 일찍 알아챈 사람이 많으면(모두가 열심히 추측한 경우 수십 명) 넓게·작게 놓아 한 장에 다 들어가게 한다
      return (
        <div className={q && q.pids.length > 6 ? "pres-center wide" : "pres-center"}>
          <h2 className="pres-h2">명탐정</h2>
          {s.guessed != null && <p className="pres-sub">최종 지목 {s.guessed}명 중 <b>{s.correct}</b>명이 마니또를 맞혔어요</p>}
          {q ? (
            <>
              <p className="pres-kicker">가장 먼저 알아챈 사람 · {q.week}주차 추측부터 끝까지 맞혔어요</p>
              <div className={q.pids.length > 12 ? "pres-row dense pop" : "pres-row pop"}>
                {q.pids.map((pid) => (
                  <span key={pid} className="pres-person">{crowdSize(q.pids.length) > 0 && <Avatar pid={pid} size={crowdSize(q.pids.length)} />}<b>{nameOf(pid)}</b></span>
                ))}
              </div>
            </>
          ) : <p className="pres-sub">일찍부터 맞힌 사람은 없었어요. 모두 감쪽같았네요!</p>}
        </div>
      );
    }
    case "angels":
      // 수호천사만 소개한다(대상 이름·미션 수·지원 순번은 보이지 않는다 — 사용자가 정함, 12/7)
      return (
        <div className={r.angels.length > 6 ? "pres-center wide" : "pres-center"}>
          <p className="pres-kicker">마니또가 바빴던 분을 몰래 챙겨 준</p>
          <h2 className="pres-h2">숨은 수호천사</h2>
          <p className="pres-sub">{angelIntro(r.angels.length, s.angelVolunteers)}</p>
          <Crowd pids={r.angels.map((a) => a.angelPid)} nameOf={nameOf} className="pop delay" />
        </div>
      );
    case "bestReview": {
      // 발표할 때의 모습(1등을 뽑기 전): 2등 수상자를 뺀 공감 많은 순 후기. 한 명씩, 아래 순위부터(slide.rank 0 = 공감이 가장 많은 후기)
      const before = resolvePrizes({ ...prizeInput(r), withGrand: false });
      const rv = before.reviews[slide.rank];
      const many = PRIZES.bestReview.count > 1;
      return (
        <div className="pres-center">
          <p className="pres-kicker">{PRIZES.bestReview.label} · {PRIZES.bestReview.prize}</p>
          {before.seed == null ? <p className="pres-sub">아직 시상 전이에요. "시상·추첨" 장면에서 숫자를 먼저 정해 주세요.</p>
            : !rv ? <p className="pres-sub">{before.reviews.length > 0 ? "이 자리는 수상자 없음 (공감을 받은 후기를 쓴 다른 사람이 없어요)" : "수상자 없음 (공감을 받은 후기를 쓴 사람이 모두 더 큰 상을 받았어요)"}</p>
              : (
                <>
                  <p className="pres-sub">{many ? `공감을 많이 받은 후기 · ${PRIZES.bestReview.count}명 중 ${slide.rank + 1}번째` : "가장 많은 공감을 받은 후기"}{rv.likes ? ` ♥ ${rv.likes}` : ""}</p>
                  <FxLayer><Flash at={1.3} y={62} /><Burst at={1.35} y={58} n={48} /><Rain at={1.6} n={30} /></FxLayer>
                  <blockquote className="pres-quote">{rv.review}</blockquote>
                  <h1 className="pres-title fx-name" style={{ "--at": "1.4s" }}>{nameOf(rv.receiverPid)}</h1>
                </>
              )}
        </div>
      );
    }
    case "share":
      return <ShareSlide r={r} k={slide.k} nameOf={nameOf} />;
    case "best": {
      // 발표할 때의 모습(1등을 뽑기 전). 1등과 겹쳐 바뀐 자리는 "겹친 자리 다시 채우기" 장면에서 보여 준다
      const before = resolvePrizes({ ...prizeInput(r), withGrand: false });
      const done = before.seed != null;
      const pid = before.best[slide.rank];
      return (
        <div className="pres-center">
          <p className="pres-kicker">{PRIZES.bestManito.label} · {PRIZES.bestManito.prize}</p>
          {!done ? <p className="pres-sub">아직 시상 전이에요. "시상·추첨" 장면에서 숫자를 먼저 정해 주세요.</p>
            : !pid ? <p className="pres-sub">수상자 없음 (응모권이 있는 사람이 모자라요)</p>
              : (
                <>
                  {/* 두구두구: 실루엣이 떨리다가 번쩍, 색종이 폭죽과 금빛 햇살 */}
                  <FxLayer><Flash at={BEST_SUS * 0.93} y={42} /><Burst at={BEST_SUS * 0.95} y={42} n={56} size={1.15} /><Rain at={BEST_SUS + 0.2} n={36} /></FxLayer>
                  <p className="pres-sub drum"><span className="fx-drum">응모권이 가장 많은 {PRIZES.bestManito.count}명 · 두구두구…</span></p>
                  <div className="pres-spot">
                    <Rays at={BEST_SUS} />
                    <span className="fx-sil" style={{ "--sus": `${BEST_SUS}s` }}><Avatar pid={pid} size={200} /></span>
                  </div>
                  <h1 className="pres-title fx-name" style={{ "--at": `${BEST_SUS * 0.97}s` }}>{nameOf(pid)}</h1>
                  <p className="pres-sub fx-fade" style={{ "--at": `${BEST_SUS + 0.4}s` }}>응모권 {r.tickets?.[pid] ?? 0}장{r.tieBreak?.[pid] ? ` · 미션 후기 공감 ♥ ${r.tieBreak[pid]}` : ""}</p>
                </>
              )}
        </div>
      );
    }
    case "praise":
      return (
        <div className="pres-center wide">
          <p className="pres-kicker">3주차, 마니또가 몰래 건넨</p>
          <h2 className="pres-h2">올해의 칭찬 한 줄</h2>
          <PraiseWall praises={r.praises || []} nameOf={nameOf} />
        </div>
      );
    case "title": {
      // 송년회 칭호(응모권과 무관, 집계 때 기록으로 정함 — titles.js). 칭호마다 한 장면
      const t = shownTitles(r).find((x) => x.key === slide.key);
      if (!t) return null;
      return (
        <div className={t.winners.length > 6 ? "pres-center wide" : "pres-center"}>
          <p className="pres-kicker">송년회 칭호</p>
          <h1 className="pres-title"><span className="pres-emoji pop" aria-hidden="true">{t.emoji}</span> {t.label}</h1>
          <p className="pres-sub">{t.desc}</p>
          <Crowd pids={t.winners} nameOf={nameOf} className="pop delay" />
          {titleValue(t) && <p className="pres-badge ok delay2">{titleValue(t)}</p>}
        </div>
      );
    }
    case "gold": {
      // 황금 카드 커피 쿠폰(주차마다 추첨, 운영 화면 "황금 카드 추첨"의 기록을 집계 때 옮겨 둔 것). 송년회에서 발표하며 전달
      const weeks = goldWinnerWeeks(r);
      // 주차를 나란히 놓고 캐릭터를 작게(노트북 1280×720에서도 한 장에 들어가게)
      const size = Math.min(64, crowdSize(weeks.reduce((sum, w) => sum + w.winners.length, 0)));
      return (
        <div className="pres-center wide">
          <p className="pres-kicker">✨ 황금 카드 추첨</p>
          <h2 className="pres-h2">☕ {GOLD_DRAW.prize} 당첨!</h2>
          <p className="pres-sub">황금 카드 미션을 해내고 대상이 "카드와 같아요"로 인증한 마니또 중에서 주마다 뽑았어요</p>
          <div className="pres-groups">
            {weeks.map((w, i) => (
              <div key={w.week} className={i ? "pres-group pop delay" : "pres-group pop"}>
                <p className="pres-kicker">{w.week}주차</p>
                <Crowd pids={w.winners} nameOf={nameOf} size={size} />
              </div>
            ))}
          </div>
        </div>
      );
    }
    case "drawGo":
      return <DrawGoSlide r={r} />;
    case "paper":
      return <PaperSlide r={r} prize={slide.prize} nameOf={nameOf} />;
    case "refill":
      return <RefillSlide r={r} nameOf={nameOf} />;
    case "online":
      return <OnlineSlide r={r} prize={slide.prize} nameOf={nameOf} />;
    default:
      return (
        <div className="pres-center">
          <h1 className="pres-title">모두 수고하셨어요!</h1>
          <p className="pres-sub">한 해 동안 고마웠어요. 메리 크리스마스, 그리고 새해 복 많이 받으세요!</p>
        </div>
      );
  }
}

// 시상 시작 장면: "시상 시작"을 누르면 사이트가 추첨 숫자를 고른다. 이 숫자로 2등 동점을 가르고 6등을 사이트가 뽑는다(한 번 정하면 바꿀 수 없다).
function DrawGoSlide({ r }) {
  const viewer = useContext(ViewerCtx);
  const seed = r.draws?.seed;
  return (
    <div className="pres-center wide">
      <p className="pres-kicker">시상·추첨</p>
      <h1 className="pres-title">시상을 시작합니다!</h1>
      <p className="pres-sub">
        {[PRIZES.bestManito, PRIZES.bestReview].map(rankWord).join("·")}은 3주 동안의 기록으로,
        {" "}{[...PAPER_TIERS, PRIZES.grand].map(rankWord).join("·")}은 통에서 이름 종이를 직접 뽑아서,
        {" "}{rankWord(ONLINE_PRIZE)}은 사이트가 무작위로 뽑아요. <b>한 사람은 상 하나만</b> 받아요.
      </p>
      {seed
        ? (
          <>
            <p className="pres-sub pop">추첨 숫자 {seed} · 다음 장면부터 시상합니다</p>
            <p className="pres-note">추첨 숫자는 사이트가 {rankWord(ONLINE_PRIZE)}을 뽑을 때(그리고 {rankWord(PRIZES.bestManito)}이 응모권·공감까지 같을 때) 쓰는 무작위 숫자예요. 결과 탭에서 누구나 다시 계산해 볼 수 있어요.</p>
          </>
        )
        : viewer ? <p className="pres-sub gold pop">곧 시상을 시작해요!</p> : <StartDraw />}
    </div>
  );
}

// 수상자 줄(큰 화면)
// slots: 아직 공개 전인 자리 수(6등을 한 명씩 공개할 때 선물 상자로 보인다). 캐릭터 크기는 전체 인원 기준이라 한 명씩 늘어도 그대로다
// 이 장면을 보고 있는 동안 새로 늘어난 사람(방금 뽑힌 이름). 장면에 다시 들어왔을 때 이미 있던 사람은 넣지 않는다
function useAdded(list) {
  const seen = useRef(null);
  const [fx, setFx] = useState({ n: 0, pids: [] });
  const key = list.join(",");
  useEffect(() => {
    const prev = seen.current;
    seen.current = list;
    if (!prev) return;
    const added = list.filter((pid) => !prev.includes(pid));
    if (added.length) setFx((x) => ({ n: x.n + 1, pids: added }));
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return fx;
}

// fresh: 방금 뽑힌 사람(금빛 고리), spot: 캐릭터 뒤 금빛 햇살과 반짝이는 이름(1등)
function WinnerRow({ r, prize, pids, nameOf, removable, slots = 0, fresh = [], spot = false }) {
  const all = pids.length + slots;
  const px = all > 6 ? 64 : all > 1 ? 110 : 200;
  return (
    <div className={spot ? "pres-row winners is-spot" : "pres-row winners"}>
      {pids.map((pid) => (
        <span key={pid} className={fresh.includes(pid) ? "pres-person pop is-new" : "pres-person pop"}>
          {spot ? <span className="pres-spot"><Rays /><Avatar pid={pid} size={px} /></span> : <Avatar pid={pid} size={px} />}
          <b className={spot ? "fx-name" : undefined}>{nameOf(pid)}</b>
          {removable && <RemoveName r={r} prize={prize} pid={pid} />}
        </span>
      ))}
      {Array.from({ length: slots }, (_, k) => (
        <span key={`slot${k}`} className="pres-person is-slot" aria-hidden="true">
          <span className="pres-slot" style={{ height: px, width: Math.round(px * 0.56) }}>🎁</span><b>?</b>
        </span>
      ))}
    </div>
  );
}

// 종이 추첨 장면(1·4·5등): 통에서 뽑은 이름을 읽고 운영자가 입력한다. 입력하면 참여자 휴대폰에도 바로 보인다.
// 4·5등 장면은 1등을 뽑기 전 모습 그대로 둔다(1등과 겹쳐 비게 된 자리는 "겹친 자리 다시 채우기" 장면에서 뽑는다).
function PaperSlide({ r, prize, nameOf }) {
  const viewer = useContext(ViewerCtx);
  const input = prizeInput(r);
  const res = resolvePrizes(input);
  const isGrand = prize === PRIZES.grand;
  const before = resolvePrizes({ ...input, withGrand: false });
  const list = isGrand ? res.grand : before[prize.key];
  const canEdit = isGrand || res.grand.length === 0; // 1등을 뽑은 뒤에는 4·5등 장면에서 고치지 않는다
  const overlap = isGrand && res.grand[0] ? prizeOf(before, res.grand[0]) : null;
  const fx = useAdded(list);
  return (
    <div className="pres-center wide">
      {/* 이름을 넣는 순간: 4·5등은 색종이 폭죽, 1등은 번쩍임 + 폭죽 세 번 + 계속 내리는 색종이 */}
      {fx.n > 0 && (
        <FxLayer key={fx.n}>
          {isGrand
            ? <><Flash y={48} /><Burst n={70} size={1.3} y={46} /><Burst at={0.25} x={20} y={52} n={34} /><Burst at={0.4} x={80} y={52} n={34} /></>
            : <Burst n={34} y={52} size={0.95} />}
        </FxLayer>
      )}
      {isGrand && list.length > 0 && <FxLayer><Rain n={54} loop /></FxLayer>}
      <p className="pres-kicker">{prize.prize} · {prize.count}명</p>
      <h1 className="pres-title">{prize.label}</h1>
      {res.seed == null ? <p className="pres-sub">{viewer ? "아직 시상 전이에요." : "아직 시상 전이에요. \"시상·추첨\" 장면에서 숫자를 먼저 정해 주세요."}</p> : (
        <>
          <p className="pres-sub">
            {isGrand ? "통에서 이름 종이 한 장! 이미 다른 상을 받은 사람이 뽑혀도 1등이에요(그 자리는 다시 채워요)." : "통에서 이름 종이를 뽑아요. 이미 상을 받은 사람이 나오면 다시 뽑아요."}
          </p>
          {list.length > 0 && <WinnerRow r={r} prize={prize} pids={list} nameOf={nameOf} removable={canEdit && !viewer} fresh={fx.pids} spot={isGrand} />}
          {overlap && <p className="pres-sub pop">{nameOf(res.grand[0])}님은 {rankWord(overlap)} 수상자였어요 → 1등만 받고, {rankWord(overlap)} 한 자리는 다음 장면에서 다시 채워요</p>}
          {canEdit && !viewer && <PaperForm r={r} prize={prize} res={res} left={res.open[prize.key]} />}
          {viewer && canEdit && res.open[prize.key] > 0 && <p className="pres-sub gold">통에서 뽑는 중… ({list.length} / {prize.count})</p>}
        </>
      )}
    </div>
  );
}

// 겹친 자리 다시 채우기: 1등이 2~5등과 겹쳤으면 그 자리를 채운다. 2등은 다음 순위, 3등은 다음 후기가 자동으로 올라오고,
// 4·5등은 종이를 더 뽑아 입력한다. 2·3등으로 올라간 사람이 4·5등이었다면 그 자리도 다시 뽑는다.
function RefillSlide({ r, nameOf }) {
  const viewer = useContext(ViewerCtx);
  const input = prizeInput(r);
  const res = resolvePrizes(input);
  const before = resolvePrizes({ ...input, withGrand: false });
  const moved = (list, now) => list.filter((pid) => !now.includes(pid));
  const lines = [];
  const up = (pid) => { const p = prizeOf(res, pid); return p ? `${nameOf(pid)}님은 ${rankWord(p)}으로` : `${nameOf(pid)}님`; };
  const bestOut = moved(before.best, res.best), bestIn = moved(res.best, before.best);
  if (bestOut.length) lines.push({ key: "best", text: `${PRIZES.bestManito.label}: ${bestOut.map(up).join(", ")} → 다음 순위 ${bestIn.length ? `${bestIn.map(nameOf).join(", ")}님이 받아요` : "없음"}` });
  const rvPids = (x) => x.reviews.map((v) => v.receiverPid);
  const rvOut = moved(rvPids(before), rvPids(res)), rvIn = moved(rvPids(res), rvPids(before));
  if (rvOut.length) lines.push({ key: "review", text: `${PRIZES.bestReview.label}: ${rvOut.map(up).join(", ")} → ${rvIn.length ? `다음으로 공감이 많은 후기의 ${rvIn.map(nameOf).join(", ")}님이 받아요` : "다음 후기가 없어 수상자 없음"}` });
  const slots = PAPER_TIERS.map((t) => ({ prize: t, out: moved(before[t.key], res[t.key]), added: moved(res[t.key], before[t.key]), open: res.open[t.key] }));
  const anyPaper = slots.some((x) => x.out.length || x.open > 0);
  const nothing = lines.length === 0 && !anyPaper;
  return (
    <div className="pres-center wide">
      <p className="pres-kicker">한 사람은 하나만</p>
      <h2 className="pres-h2">겹친 자리 다시 채우기</h2>
      {res.grand.length === 0 ? <p className="pres-sub">1등을 먼저 뽑아 주세요(앞 장면).</p>
        : nothing ? <p className="pres-sub pop">1등 {nameOf(res.grand[0])}님은 다른 상과 겹치지 않았어요. 그대로 확정!</p>
          : (
            <>
              <p className="pres-sub">1등 {nameOf(res.grand[0])}님이 받았던 자리를 다시 채워요.</p>
              <ul className="pres-story refill-list">
                {lines.map((x) => <li key={x.key}>{x.text}</li>)}
                {slots.filter((x) => x.out.length || x.open > 0).map((x) => (
                  <li key={x.prize.key}>
                    {x.prize.label}: {x.out.length ? `${x.out.map(up).join(", ")} → ` : ""}
                    {x.added.length > 0 && <b>{x.added.map(nameOf).join(", ")}님이 새로 뽑혔어요 </b>}
                    {x.open > 0 && (viewer ? `종이를 ${x.open}장 더 뽑아요` : `종이를 ${x.open}장 더 뽑아 주세요`)}
                  </li>
                ))}
              </ul>
              {!viewer && slots.filter((x) => x.open > 0).map((x) => <PaperForm key={x.prize.key} r={r} prize={x.prize} res={res} left={x.open} />)}
            </>
          )}
    </div>
  );
}

// 6등 사이트 추첨: 추첨 숫자(사이트가 고른 무작위 숫자)와 응모권 표로, 1~5등을 받은 사람을 빼고 뽑는다. 뽑으면 각자 휴대폰 결과 탭에서 확인한다.
// 이름이 잠깐 돌아가는 것은 연출이고, 당첨자는 버튼을 누르는 순간 정해져 저장된다.
function OnlineSlide({ r, prize, nameOf }) {
  const viewer = useContext(ViewerCtx);
  const res = resolvePrizes(prizeInput(r));
  const drawn = res.t6;
  const openLeft = res.open[PRIZES.grand.key] + PAPER_TIERS.reduce((n, t) => n + res.open[t.key], 0);
  const [force, setForce] = useState(false);
  const why = res.seed == null ? "\"시상을 시작합니다!\" 장면에서 시상 시작을 먼저 눌러 주세요." : "아직 입력하지 않은 1~5등 자리가 있어요. 앞 장면에서 입력하거나, 아래 \"빈 자리를 비워 둔 채 뽑기\"를 눌러 주세요.";
  // 한 명씩 공개: 이 장면에서 방금 뽑았을 때만(live). 이미 뽑혀 있던 화면(다시 들어온 경우)은 바로 모두 보인다
  const total = drawn ? drawn.length : 0;
  // 따라 보기(휴대폰): 발표 화면이 공개한 수(public/stage.t6n)만큼만. 이 장면을 처음 봤을 때 다 나와 있었으면 연출 없이 모두 보인다
  const seen = viewer ? onlineShown(viewer.stage, total) : null;
  const [live] = useState(viewer ? !drawn || seen < total : !drawn);
  const [own, setN] = useState(total); // 지금까지 공개한 수(발표 화면)
  const n = viewer ? seen : own;
  const [flash, setFlash] = useState("");
  const pool = useMemo(() => Object.entries(r.tickets || {}).filter(([pid, k]) => k > 0 && !res.taken.has(pid)).map(([pid]) => pid), [r.tickets, r.draws]); // eslint-disable-line react-hooks/exhaustive-deps
  const isDrawn = Boolean(drawn);
  const revealing = isDrawn && live && n < total;
  useEffect(() => {
    if (!revealing) return undefined;
    const names = [...new Set([...pool, ...drawn.slice(n)])]; // 돌아가는 이름: 아직 공개 안 된 사람들
    const t = setInterval(() => setFlash(names[Math.floor(Math.random() * names.length)]), 90);
    const stop = viewer ? null : setTimeout(() => setN((x) => x + 1), T6_GAP_MS);
    return () => { clearInterval(t); clearTimeout(stop); };
  }, [revealing, n]); // eslint-disable-line react-hooks/exhaustive-deps
  // 휴대폰 결과 탭도 같은 만큼만 보이게(public/stage.t6n — lib/reveal.js onlineShown)
  // 다시 들어온 화면(모두 보임)도 남긴다: 한 명씩 공개하다 장면을 떠났다 돌아와도 휴대폰이 중간에 멈춰 있지 않게
  useEffect(() => {
    if (!isDrawn || viewer) return;
    setDoc(stageRef(), { t6n: Math.min(n, total) }, { merge: true }).catch(() => {});
  }, [isDrawn, n, total]); // eslint-disable-line react-hooks/exhaustive-deps
  const shownN = isDrawn ? Math.min(n, total) : 0;
  const fx = useAdded(drawn ? drawn.slice(0, shownN) : []);
  return (
    <div className="pres-center wide">
      {/* 한 명 나올 때마다 작은 폭죽, 다 나오면 색종이가 내린다(다시 들어온 장면에서는 없음) */}
      {live && fx.n > 0 && <FxLayer key={fx.n}><Burst n={22} y={30} size={0.8} /></FxLayer>}
      {live && isDrawn && total > 0 && shownN === total && <FxLayer><Rain n={60} times={2} /></FxLayer>}
      <p className="pres-kicker">{prize.prize} · {prize.count}명</p>
      <h1 className={isDrawn ? "pres-h2" : "pres-title"}>{prize.label}</h1>
      {!drawn && (
        <>
          <p className="pres-sub">1~5등을 받은 사람을 빼고 사이트가 무작위로 뽑아요(응모권이 많을수록 잘 뽑혀요). 한 명씩 공개합니다!</p>
          {viewer ? <p className="pres-sub gold pop">곧 뽑아요!</p> : <OnlineForm ready={res.seed != null && (openLeft === 0 || force)} why={why} />}
          {!viewer && res.seed != null && openLeft > 0 && !force && <button className="text-btn" onClick={() => setForce(true)}>1~5등 빈 자리 {openLeft}곳을 비워 둔 채 뽑기</button>}
        </>
      )}
      {drawn && (
        <>
          {revealing
            ? <p className="pres-spin sm"><span className="pres-count">{shownN + 1} / {total}</span> {flash ? nameOf(flash) : "…"}</p>
            : total > 0 && <p className="pres-sub gold">{total}명이 뽑혔어요! 결과 탭 목록에서도 다시 볼 수 있어요</p>}
          {total > 0 && <WinnerRow r={r} prize={prize} pids={drawn.slice(0, shownN)} nameOf={nameOf} slots={total - shownN} fresh={live ? fx.pids : []} />}
          {total === 0 && <p className="pres-sub">당첨자 없음 (응모권이 있는 사람이 앞에서 모두 받았어요)</p>}
          {revealing && !viewer && <button type="button" className="text-btn pres-manual" onClick={() => setN(total)}>남은 {total - shownN}명 한꺼번에 보기</button>}
        </>
      )}
    </div>
  );
}
