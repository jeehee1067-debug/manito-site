// 피드 요약 문서 public/feed (읽기 줄이기, 11/20).
// 참여자마다 최근 글 30건 + 공감 많은 글 6건을 각자 읽던 것을, 운영자 화면이 한 문서에 모아 두고(최근 PAGE건·공감 많은 TOP_FETCH건)
// 참여자는 그 1건과 그 뒤로 새로 올라온 글만 읽는다. feed 문서와 같은 내용만 담는다(받는 사람·코드 없음). public/* 쓰기는 원래 운영자만(보안 규칙 변경 없음).
// - 쓰는 쪽: FeedDigestWriter(App.jsx가 운영자·공동 운영자 계정에 띄움). 바뀐 뒤 DIGEST_DELAY가 지나면 다시 쓴다.
//   운영자 화면이 열려 있지 않으면 요약이 오래될 수 있다: 새 글은 "그 뒤 새 글" 조회로, 글쓴이가 고친 후기·답장은 "그 뒤 고친 글"(editedAt) 조회로 보이고,
//   공감 수·처음 쓴 감사 답장은 "새 글 확인"을 눌러야 최신이 된다.
// - 운영자의 무효·가리기·답장 지우기는 patchFeedDigest로 요약 문서에도 바로 반영한다(가린 후기가 요약에 남아 보이지 않게).
// - 새 글 확인·더 보기·내가 쓴 뒤(forgetFeed)에는 지금처럼 feed를 직접 읽는다.
// - 주차별 공감 많은 후기(weekTop, 12/6): 운영자 화면이 피드 전체를 구독해 주차마다 고른다(주차·공감 순 질의는 복합 색인이 필요해서 —
//   색인을 따로 만들지 않으려고). 참여자는 요약 문서의 weekTop을 쓰고, "새 글 확인" 때도 요약 문서를 한 번 더 읽어 최신 weekTop을 받는다.
//   요약 문서에 weekTop이 아직 없으면(예전 요약) 읽어 둔 글(최근 글 + 공감 많은 글)로 주차별로 고른다.
import { useEffect, useRef, useState } from "react";
import { collection, doc, getDoc, getDocs, limit, onSnapshot, orderBy, query, runTransaction, serverTimestamp, setDoc, where } from "firebase/firestore";
import { db } from "../firebase.js";
import { digestKey, feedCache, mapWeeks, mergeDigest, overlayPosts, patchPosts } from "./feedCache.js";
import { weekTopOf, weekTops } from "./feedTop.js";

export const PAGE = 30;
export const TOP_FETCH = 6;
const DIGEST_DELAY = 10 * 1000;
const digestRef = () => doc(db, "public", "feed");
const toPost = (d) => ({ id: d.id, ...d.data() });
const recentQuery = (n) => query(collection(db, "feed"), orderBy("createdAt", "desc"), limit(n));
const topQuery = () => query(collection(db, "feed"), orderBy("likes", "desc"), limit(TOP_FETCH));

/**
 * 피드 읽기. refresh: "새 글 확인", count > PAGE: "더 보기".
 * 반환 { list, top, weekTop }. top·weekTop이 null이면 공감 많은 글은 그대로 둔다("더 보기").
 */
export async function loadFeed({ count = PAGE, refresh = false } = {}) {
  const now = Date.now();
  if (!refresh && count === PAGE && !feedCache.forceFull) {
    const d = await getDoc(digestRef()).catch(() => null);
    const dg = d?.exists() ? d.data() : null;
    const newest = dg && Array.isArray(dg.recent) ? dg.recent[0]?.createdAt : null;
    if (newest) {
      // 요약 뒤에 새로 올라온 글, 그리고 요약 뒤에 글쓴이가 고친 글(editedAt, 보통 0건)
      const [s, e] = await Promise.all([
        getDocs(query(collection(db, "feed"), where("createdAt", ">", newest), orderBy("createdAt", "desc"), limit(count))),
        getDocs(query(collection(db, "feed"), where("editedAt", ">", dg.at || new Date(0)), limit(count))).catch(() => null),
      ]);
      const edited = e ? e.docs.map(toPost) : [];
      const list = overlayPosts(mergeDigest(dg.recent, s.docs.map(toPost), count), edited);
      const top = overlayPosts(Array.isArray(dg.top) ? dg.top : [], edited);
      const weekTop = weekTopOf(dg, [...list, ...top]);
      feedCache.list = { at: now, count, docs: list };
      feedCache.top = { at: now, docs: top };
      feedCache.weekTop = weekTop;
      return { list, top, weekTop };
    }
  }
  const withTop = count === PAGE || refresh;
  const [ls, ts, ds] = await Promise.all([
    getDocs(recentQuery(count)),
    withTop ? getDocs(topQuery()) : null,
    withTop ? getDoc(digestRef()).catch(() => null) : null,
  ]);
  const list = ls.docs.map(toPost);
  feedCache.list = { at: now, count, docs: list };
  feedCache.forceFull = false;
  if (!ts) return { list, top: null, weekTop: null };
  const top = ts.docs.map(toPost);
  const weekTop = weekTopOf(ds?.exists() ? ds.data() : null, [...list, ...top]);
  feedCache.top = { at: now, docs: top };
  feedCache.weekTop = weekTop;
  return { list, top, weekTop };
}

// 운영자의 무효·가리기·답장 지우기를 요약 문서에도 바로 반영한다(요약이 없으면 아무것도 안 함).
export async function patchFeedDigest(feedId, patch) {
  await runTransaction(db, async (tx) => {
    const s = await tx.get(digestRef());
    if (!s.exists()) return;
    const dg = s.data();
    tx.update(digestRef(), {
      recent: patchPosts(dg.recent || [], feedId, patch),
      top: patchPosts(dg.top || [], feedId, patch),
      ...(dg.weekTop ? { weekTop: mapWeeks(dg.weekTop, (list) => patchPosts(list, feedId, patch)) } : {}),
    });
  });
}

// 운영자·공동 운영자 화면에서만(App.jsx). 피드 전체를 구독해 최근 글·공감 많은 글·주차별 공감 많은 글로 요약 문서를 최신으로 둔다.
// 읽기: 열 때 피드 글 수 + 1건(12/6 기준 약 150건. 운영 화면 "인증 검토"의 피드 구독과 같은 질의라 둘 다 열려 있으면 한 번만 읽는다),
// 그 뒤 바뀐 글마다 1건. 쓰기: 내용이 바뀌었을 때만(여러 운영자 화면이 열려 있어도 같은 내용이면 안 씀).
// 예전에는 최근 PAGE건 + 공감 많은 TOP_FETCH건만 구독했는데, 주차별로 고르려면 글이 다 있어야 한다(주차·공감 순 질의는 복합 색인이 필요).
export function FeedDigestWriter() {
  const all = useRef(null); // 피드 전체
  const recent = useRef(null);
  const top = useRef(null);
  const weekTop = useRef(null);
  const written = useRef(null); // 지금 요약 문서의 내용(digestKey)
  const [tick, setTick] = useState(0);
  const bump = () => setTick((n) => n + 1);
  useEffect(() => onSnapshot(collection(db, "feed"), (s) => {
    const docs = s.docs.map(toPost);
    all.current = docs;
    const t = (d) => (d.createdAt?.seconds ?? Number.MAX_SAFE_INTEGER); // 아직 서버 시각이 없는 글은 가장 새것으로
    recent.current = [...docs].sort((a, b) => t(b) - t(a)).slice(0, PAGE);
    top.current = [...docs].sort((a, b) => (b.likes || 0) - (a.likes || 0)).slice(0, TOP_FETCH);
    weekTop.current = weekTops(docs);
    bump();
  }, () => {}), []);
  useEffect(() => onSnapshot(digestRef(), (s) => {
    written.current = s.exists() ? digestKey(s.data().recent || [], s.data().top || [], s.data().weekTop || {}) : "";
    bump();
  }, () => {}), []);
  // 바뀌면 DIGEST_DELAY 뒤에 그때의 최신 내용으로 한 번 쓴다. 그사이 또 바뀌어도 타이머를 다시 걸지 않는다
  // (다시 걸면 공감이 계속 눌리는 동안 쓰기가 끝없이 미뤄진다 — 11/20 측정에서 실제로 빈 요약이 남았다).
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    if (!all.current || written.current === null || timer.current) return;
    if (digestKey(recent.current, top.current, weekTop.current) === written.current) return;
    timer.current = setTimeout(() => {
      timer.current = null;
      if (digestKey(recent.current, top.current, weekTop.current) === written.current) return;
      setDoc(digestRef(), { v: 2, at: serverTimestamp(), recent: recent.current, top: top.current, weekTop: weekTop.current }).catch(() => {});
    }, DIGEST_DELAY);
  }, [tick]);
  return null;
}
