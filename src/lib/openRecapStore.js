// 로그인 없이 보는 결산 영상의 Firestore 읽기·쓰기(모양과 계산은 openRecap.js).
import { deleteDoc, doc, getDoc, serverTimestamp, setDoc, updateDoc } from "firebase/firestore";
import { db } from "../firebase.js";
import { INDEX_ID, photoDocId } from "./recapPhotos.js";
import { isOpenKey, newOpenKey, openIndexId, openPhotoId, openStats } from "./openRecap.js";

const metaRef = () => doc(db, "meta", "openRecap");
export async function loadOpenLink() {
  const s = await getDoc(metaRef());
  const d = s.exists() ? s.data() : null;
  return d && isOpenKey(d.key) ? d : null;
}
// 지금 올라가 있는 결산 사진(public/*)을 open/*으로 복사한다. 돌려주는 값: 사진 화면 수
async function copyPhotos(key, before = 0) {
  const idx = await getDoc(doc(db, "public", INDEX_ID));
  let n = 0;
  if (idx.exists()) {
    const index = idx.data();
    n = (index.items || []).length;
    for (let i = 0; i < n; i++) {
      const p = await getDoc(doc(db, "public", photoDocId(i)));
      if (p.exists()) await setDoc(doc(db, "open", openPhotoId(key, i)), p.data());
    }
    await setDoc(doc(db, "open", openIndexId(key)), index);
  } else {
    await deleteDoc(doc(db, "open", openIndexId(key))).catch(() => {});
  }
  for (let i = n; i < before; i++) await deleteDoc(doc(db, "open", openPhotoId(key, i))).catch(() => {});
  return n;
}
// 링크 만들기 / 다시 맞추기(link가 있으면 같은 열쇠로 숫자·사진만 새로 — 화면 이름 rf는 그대로 둔다)
export async function saveOpenLink({ link = null, stats, faces, parts }) {
  const key = link?.key || newOpenKey();
  const n = await copyPhotos(key, link?.n || 0);
  const body = { v: 1, stats: openStats(stats), faces, parts: Boolean(parts), n, at: serverTimestamp() };
  if (link) await setDoc(doc(db, "open", key), body, { merge: true });
  else await setDoc(doc(db, "open", key), { ...body, rf: "" });
  const meta = { key, n, at: Date.now() };
  await setDoc(metaRef(), meta);
  return meta;
}
// 집계한 숫자로 맞춘다(링크가 있을 때만, 사진은 건드리지 않는다)
export async function syncOpenStats(stats, parts) {
  const link = await loadOpenLink();
  if (!link) return false;
  await setDoc(doc(db, "open", link.key), { stats: openStats(stats), parts: Boolean(parts), at: serverTimestamp() }, { merge: true });
  return true;
}
export async function closeOpenLink(link) {
  await deleteDoc(doc(db, "open", link.key));
  await deleteDoc(doc(db, "open", openIndexId(link.key))).catch(() => {});
  for (let i = 0; i < (link.n || 0); i++) await deleteDoc(doc(db, "open", openPhotoId(link.key, i))).catch(() => {});
  await deleteDoc(metaRef());
}
// 발표 화면: 지금 화면 이름을 남긴다
export const pushOpenRf = (key, rf) => updateDoc(doc(db, "open", key), { rf });
