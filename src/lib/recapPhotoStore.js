// 결산 영상 사진 읽기·쓰기(Firestore). 모양과 계산은 recapPhotos.js.
// 읽기: 설명 문서 1건 + 사진 문서 화면 수만큼(한 번 읽어 이 페이지가 열려 있는 동안 기억한다 — 구독하지 않는다).
import { deleteDoc, doc, getDoc, serverTimestamp, setDoc } from "firebase/firestore";
import { db } from "../firebase.js";
import { INDEX_ID, joinPack, packDocs, photoDocId } from "./recapPhotos.js";

const RETRY_MS = 30000; // 사진이 없다고 읽힌 뒤 다시 읽어 보는 간격(운영자가 나중에 올렸을 때)
let cache = null; // { at, promise }
let last = undefined; // 마지막으로 읽은 값(동기적으로 쓸 수 있게)
// 읽는 곳: 보통은 public/*(로그인한 참여자·운영자). 로그인 없이 보는 결산(lib/openRecap.js)은 open/{열쇠}_idx·open/{열쇠}_p{번호}
let source = { col: "public", indexId: INDEX_ID, photoId: photoDocId };
export function setRecapPhotoSource(next) {
  source = next;
  cache = null;
  last = undefined;
}

async function read() {
  const { col, indexId, photoId } = source;
  const idx = await getDoc(doc(db, col, indexId));
  if (!idx.exists()) return null;
  const index = idx.data();
  const photos = await Promise.all((index.items || []).map((_, i) =>
    getDoc(doc(db, col, photoId(i))).then((s) => (s.exists() ? s.data() : null)).catch(() => null)));
  return joinPack(index, photos);
}

// 결산 사진을 읽는다(없거나 못 읽으면 null — 영상은 숫자 화면만으로 흘러간다)
export function loadRecapPhotos({ force = false } = {}) {
  const stale = cache && last === null && Date.now() - cache.at > RETRY_MS;
  if (!cache || force || stale) {
    const promise = read().catch(() => null).then((v) => { last = v; return v; });
    cache = { at: Date.now(), promise };
  }
  return cache.promise;
}
export const loadedRecapPhotos = () => last;

// 운영자: 사진 묶음을 저장한다(사진 문서 → 설명 문서 → 남은 예전 사진 문서 지우기). onStep(끝난 수, 전체)
export async function saveRecapPhotos(pack, onStep = () => {}) {
  const { index, photos } = packDocs(pack);
  const before = await getDoc(doc(db, "public", INDEX_ID)).then((s) => (s.exists() ? s.data().n || 0 : 0)).catch(() => 0);
  const total = photos.length + 1;
  let done = 0;
  for (const p of photos) {
    await setDoc(doc(db, "public", p.id), p.data);
    onStep(++done, total);
  }
  await setDoc(doc(db, "public", INDEX_ID), { ...index, at: serverTimestamp() });
  onStep(++done, total);
  for (let i = photos.length; i < before; i++) await deleteDoc(doc(db, "public", photoDocId(i))).catch(() => {});
  cache = null;
  last = undefined;
}

// 운영자: 모두 지운다
export async function clearRecapPhotos() {
  const n = await getDoc(doc(db, "public", INDEX_ID)).then((s) => (s.exists() ? s.data().n || 0 : 0));
  await deleteDoc(doc(db, "public", INDEX_ID));
  for (let i = 0; i < n; i++) await deleteDoc(doc(db, "public", photoDocId(i))).catch(() => {});
  cache = null;
  last = undefined;
}
