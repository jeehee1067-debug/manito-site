// 송년회 결산 영상(식순 1번)의 사진 화면(사용자가 정함, 12/9: "사진으로 공유한 후기 사진을 포함해서 3주간의 결산 소개 영상").
// 사진과 그 설명(날짜·제목·한 줄·후기)은 공개 저장소에 넣지 않고 Firestore에 둔다: public/recapPhotos(설명과 모아 보기용 작은 사진),
// public/recapPhoto_{번호}(사진 원본, 문서 하나에 1MiB까지라 사진마다 문서 하나). public/*는 운영자만 쓰고 참여자만 읽는다(보안 규칙 변경 없음).
// 운영 화면 "결산 영상 사진"에서 사진 묶음 파일(JSON)을 올리거나 한 장씩 더한다. 영상은 사진이 없으면 숫자 화면만 나온다.
// 이 파일은 계산만 한다(Firestore를 부르지 않는다 — tests/logic.test.js). 읽기·쓰기는 recapPhotoStore.js.

export const PACK_KIND = "manito-recap-photos";
export const PHOTO_ITEMS_MAX = 30; // 사진 화면 수
export const PHOTO_IMGS_MAX = 2; // 한 화면의 사진 수
export const GRID_MAX = 40; // 모아 보기 사진 수
export const DOC_BYTES_MAX = 900000; // 문서 하나의 크기(한도 1MiB보다 조금 작게)
export const INDEX_ID = "recapPhotos";
export const photoDocId = (i) => `recapPhoto_${i}`;

// 사진은 data:image 주소만 받는다(그대로 <img src>에 넣으므로 다른 주소·스크립트가 들어오지 못하게)
export const isImage = (s) => typeof s === "string" && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(s);
const text = (v, max) => String(v ?? "").trim().slice(0, max);

/**
 * 사진 묶음을 정해진 모양으로 다듬는다. 모양이 틀리면 { error }.
 * raw: { kind, items: [{ date, title, caption, review, week, likes, imgs: [data:image…] }], grid: { title, sub, thumbs: [data:image…] } }
 */
export function cleanPack(raw) {
  if (!raw || typeof raw !== "object" || raw.kind !== PACK_KIND) return { error: "결산 사진 묶음 파일이 아니에요." };
  if (!Array.isArray(raw.items)) return { error: "사진 목록이 없어요." };
  if (raw.items.length > PHOTO_ITEMS_MAX) return { error: `사진 화면은 ${PHOTO_ITEMS_MAX}개까지예요.` };
  const items = [];
  for (const [i, x] of raw.items.entries()) {
    const imgs = Array.isArray(x?.imgs) ? x.imgs : [];
    if (imgs.length < 1 || imgs.length > PHOTO_IMGS_MAX || !imgs.every(isImage)) return { error: `${i + 1}번째 화면의 사진이 올바르지 않아요.` };
    if (JSON.stringify(imgs).length > DOC_BYTES_MAX) return { error: `${i + 1}번째 화면의 사진이 너무 커요.` };
    const week = Number(x.week);
    const likes = Number(x.likes);
    items.push({
      date: text(x.date, 20), title: text(x.title, 40), caption: text(x.caption, 120), review: text(x.review, 600),
      week: [1, 2, 3].includes(week) ? week : null, likes: Number.isInteger(likes) && likes > 0 ? likes : null, imgs,
    });
  }
  let grid = null;
  if (raw.grid && Array.isArray(raw.grid.thumbs) && raw.grid.thumbs.length > 0) {
    if (raw.grid.thumbs.length > GRID_MAX || !raw.grid.thumbs.every(isImage)) return { error: "모아 보기 사진이 올바르지 않아요." };
    grid = { title: text(raw.grid.title, 40), sub: text(raw.grid.sub, 120), thumbs: raw.grid.thumbs };
    if (JSON.stringify(grid).length > DOC_BYTES_MAX * 0.8) return { error: "모아 보기 사진이 너무 커요." };
  }
  if (items.length === 0 && !grid) return { error: "사진이 한 장도 없어요." };
  return { items, grid };
}

// Firestore에 쓸 문서들: 설명 문서 하나 + 사진마다 문서 하나
export function packDocs(pack) {
  return {
    index: { v: 1, n: pack.items.length, items: pack.items.map(({ imgs, ...meta }) => ({ ...meta, imgs: imgs.length })), grid: pack.grid || null },
    photos: pack.items.map((x, i) => ({ id: photoDocId(i), data: { imgs: x.imgs } })),
  };
}

// 읽은 문서들을 다시 묶는다. 사진 문서를 못 읽은 화면은 뺀다. 아무것도 없으면 null
export function joinPack(index, photoDocs = []) {
  if (!index || !Array.isArray(index.items)) return null;
  const items = index.items
    .map((meta, i) => ({ ...meta, imgs: (Array.isArray(photoDocs[i]?.imgs) ? photoDocs[i].imgs : []).filter(isImage).slice(0, PHOTO_IMGS_MAX) }))
    .filter((x) => x.imgs.length > 0);
  const thumbs = (index.grid?.thumbs || []).filter(isImage);
  const grid = thumbs.length > 0 ? { title: index.grid.title || "", sub: index.grid.sub || "", thumbs } : null;
  return items.length > 0 || grid ? { items, grid } : null;
}

// 결산 영상에 이어 붙일 화면 이름: 사진마다 한 화면(photo0…), 모아 보기(grid)
export function photoFrames(photos) {
  if (!photos) return [];
  return [...photos.items.map((_, i) => `photo${i}`), ...(photos.grid ? ["grid"] : [])];
}

// 사진 화면을 보여 줄 시간(ms): 후기가 길수록 길게(6~14초)
export function photoMs(item) {
  const n = String(item?.review || "").length + String(item?.caption || "").length;
  return Math.round(Math.max(6000, Math.min(14000, 5000 + n * 28)));
}

// 후기 길이에 따른 글씨 크기(길수록 작게)
export function photoSize(item) {
  const n = String(item?.review || "").length;
  return n > 220 ? "l" : n > 110 ? "m" : "s";
}
