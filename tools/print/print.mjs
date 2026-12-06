#!/usr/bin/env node
// 송년회 현수막과 자리마다 두는 엽서. 인쇄용 PDF와 미리 보기 PNG를 만든다. Firestore를 부르지 않는다.
//   npm i --no-save @fontsource/noto-serif-kr @fontsource/cormorant-garamond pretendard     ← 글꼴(한 번만)
//   node tools/print/print.mjs --out <폴더> [--banner 3000x700] [--url <사이트 주소>] [--bleed 2] [--font-dir <node_modules 폴더>]
// 결과:
//   banner-<가로>x<세로>.pdf    현수막(실제 크기, mm). 현수막 업체에 보낸다. 같은 이름 .png는 그림 파일로 달라는 업체용(실제 크기 약 96dpi)
//   postcard-100x148.pdf        엽서 앞·뒤 2쪽(재단 크기 그대로)
//   postcard-bleed.pdf          인쇄소용: 사방 --bleed(기본 2)mm 여백을 더한 작업 크기(104×152mm). 배경이 여백까지 이어진다
//   postcard-a4-4up.pdf         사무실 프린터용: A4 한 장에 4장(97%로 줄여 프린터 여백 안에). 양면 "긴 쪽으로 넘기기" 인쇄 뒤 자른다 — 51명이면 13장
//   banner-preview.png, postcard-front.png, postcard-back.png   미리 보기
// 디자인(사용자가 정함, 12/6: "현수막은 더 작게, 사이트 이미지와 비슷하되 더 세련되고 고급스럽게, 연말 느낌 물씬, 팸플릿은 작은 엽서 크기 양면"):
//   연말 파티 초대장처럼 — 짙은 네이비 바탕, 샴페인 골드 글자(세리프), 가는 금선 테두리, 솔가지와 늘어뜨린 오너먼트, 금빛 가루.
//   사이트와의 연결은 로그인 화면의 주인공(크리스마스 소품을 든 캐릭터 네 명)을 조명 아래 세운 것으로 남겼다. 픽셀 글꼴·픽셀 트리·알록달록 전구는 쓰지 않는다.
//   장식은 모두 SVG(벡터)라 크게 뽑아도 깨지지 않는다.
// 글은 아래 EVENT에서 고친다(시각·장소·순서를 정하면 고치고 다시 만든다).
// 규칙 탭과 같게 2~6등의 금액·인원은 적지 않는다(PRIZES_ANNOUNCED에 있는 상만 — npm test가 확인). 이름·짝도 없다.
// --url을 주면 엽서 뒷면에 사이트 QR 코드를 넣는다(npm 패키지 qrcode가 필요: npm i --no-save qrcode).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";
import { PRIZES, PRIZES_ANNOUNCED } from "../../src/config/prizes.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../..");

// ── 고칠 곳 ─────────────────────────────────────────────────────────────────
const grand = PRIZES.grand;
export const EVENT = {
  overline: "S1FA MANITO · YEAR-END PARTY",
  title: ["2026 S1FA", "송년회"], // 현수막은 한 줄로 이어 쓰고, 엽서는 "2026" / "송년회"로 나눠 쓴다
  subtitle: "마니또, 이제 정체를 공개합니다",
  date: "2026. 12. 9. WED",
  time: "", // 예: "PM 3:00" (정해지면 넣는다. 비어 있으면 적지 않는다)
  place: "", // 예: 식당 이름
  greeting: "Merry Christmas & Happy New Year",
  // 엽서 뒷면: 오늘의 순서(시각은 정해지면 time에 "15:00"처럼 넣는다)
  program: [
    { time: "", title: "3주 결산 영상", desc: "숫자로 돌아보는 우리의 3주" },
    { time: "", title: "마니또 정체 공개", desc: "이름이 불리면 일어나 주세요" },
    { time: "", title: "명탐정 · 수호천사 · 칭호", desc: "가장 먼저 알아챈 사람은?" },
    { time: "", title: "시상 · 추첨", desc: `${grand.label} ${grand.prize}` },
    { time: "", title: "저녁 식사", desc: "즐거운 연말 보내세요" },
  ],
  // 휴대폰 안내(결과 탭 "나의 3주 결산"이 배포돼 있을 때 맞는 글). 빼려면 ""로
  phone: "사이트 결과 탭을 열어 두세요. 무대에서 공개되는 대로 '나의 3주 결산'이 하나씩 열려요.",
  // 엽서 뒷면 아래: 내 마니또에게 써서 건네는 칸
  noteOverline: "A NOTE FOR MY MANITO",
  noteTitle: "정체가 공개되면, 내 마니또에게 한마디 써서 건네 주세요",
};

// 금액을 적어도 되는 상(규칙 탭에서 이미 알린 것)
export const announcedPrizes = () => [PRIZES.grand, PRIZES.bestManito, PRIZES.bestReview, ...PRIZES.tiers].filter((p) => PRIZES_ANNOUNCED.includes(p.key));

function args(argv) {
  const out = { banner: "3000x700", bleed: 2 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--out") out.out = argv[++i];
    else if (a === "--font-dir") out.fontDir = argv[++i];
    else if (a === "--banner") out.banner = argv[++i];
    else if (a === "--url") out.url = argv[++i];
    else if (a === "--bleed") out.bleed = Math.max(0, Math.min(5, Number(argv[++i]) || 0));
  }
  return out;
}

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const dataUri = (file, type) => `data:${type};base64,${fs.readFileSync(file).toString("base64")}`;
const r2 = (n) => Number(n.toFixed(2));

// ── 글꼴: 한글 세리프(Noto Serif KR) · 영문 세리프(Cormorant Garamond) · 본문 고딕(Pretendard) ──
// npm 패키지가 있으면(--font-dir 또는 이 저장소의 node_modules) 그 파일을 쓰고, 없으면 웹 글꼴(Google Fonts·jsDelivr)을 불러온다
export function fontCss(fontDir) {
  const dirs = [fontDir, path.join(ROOT, "node_modules")].filter(Boolean);
  const find = (rel) => dirs.map((d) => path.join(d, rel)).find((f) => fs.existsSync(f));
  const serif = (w, sub) => find(`@fontsource/noto-serif-kr/files/noto-serif-kr-${sub}-${w}-normal.woff2`);
  const corm = (w, st) => find(`@fontsource/cormorant-garamond/files/cormorant-garamond-latin-${w}-${st}.woff2`);
  const sans = (name) => find(`pretendard/dist/web/static/woff2/Pretendard-${name}.woff2`);
  const faces = [];
  const face = (family, file, weight, style = "normal", range = "") => file && faces.push(
    `@font-face { font-family: "${family}"; src: url("${pathToFileURL(file).href}") format("woff2"); font-weight: ${weight}; font-style: ${style};${range ? ` unicode-range: ${range};` : ""} }`);
  const LATIN = "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD";
  for (const w of [400, 500, 600, 700, 900]) { face("Noto Serif KR", serif(w, "korean"), w); face("Noto Serif KR", serif(w, "latin"), w, "normal", LATIN); }
  for (const w of [500, 600, 700]) { face("Cormorant Garamond", corm(w, "normal"), w); face("Cormorant Garamond", corm(w, "italic"), w, "italic"); }
  for (const [name, w] of [["Light", 300], ["Regular", 400], ["Medium", 500], ["SemiBold", 600]]) face("Pretendard", sans(name), w);
  const local = Boolean(serif(700, "korean") && corm(600, "normal") && sans("Regular"));
  if (local) return { local, css: `<style>${faces.join("\n")}</style>` };
  return {
    local,
    css: `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,500;0,600;0,700;1,500;1,600&family=Noto+Serif+KR:wght@400;500;600;700;900&display=swap">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard.min.css">`,
  };
}

const BASE_CSS = `
  :root { --night:#080d1f; --navy:#111c3a; --gold:#d9b56a; --goldl:#f3dca2; --goldd:#a8843c; --ivory:#f7f1e3; --wine:#7d1f2b; --ink:#16203c;
    --display: "Cormorant Garamond", "Noto Serif KR", serif; --serif: "Noto Serif KR", "Cormorant Garamond", serif; --sans: "Pretendard", "Malgun Gothic", sans-serif; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: var(--sans); word-break: keep-all; -webkit-print-color-adjust: exact; print-color-adjust: exact; font-variant-numeric: lining-nums; font-feature-settings: "lnum" 1; }
  img { display: block; }
  .ft { display: block; width: 100%; height: 1.2em; overflow: visible; }
`;
// 금박 글자: CSS 그러데이션 글자(background-clip: text)는 PDF로 뽑으면 글자 상자 가장자리에 가는 줄이 생겨서(12/6 확인), SVG 글자에 그러데이션을 채운다
const FOIL_DEFS = `<svg style="position:absolute;width:0;height:0" aria-hidden="true"><defs><linearGradient id="foil" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff3cd"/><stop offset=".34" stop-color="#ecd08a"/><stop offset=".6" stop-color="#c49a48"/><stop offset=".82" stop-color="#e9cf8f"/><stop offset="1" stop-color="#b98f3e"/></linearGradient></defs></svg>`;
const foil = (inner) => `<svg class="ft" xmlns="http://www.w3.org/2000/svg"><text x="50%" y=".9em" text-anchor="middle" fill="url(#foil)">${inner}</text></svg>`;

// 정해진 수열(늘 같은 자리에 장식이 오게)
function rng(seed) {
  let s = seed;
  return () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
}

// ── 장식(SVG 조각) ───────────────────────────────────────────────────────────
// 솔가지: 굽은 줄기를 따라 양쪽으로 바늘잎. (x, y)에서 ang(도) 방향으로 len만큼
function pineBranch(rnd, x, y, ang, len, s = 1) {
  const rad = (ang * Math.PI) / 180, bend = (rnd() - 0.5) * 0.5;
  const x2 = x + Math.cos(rad) * len, y2 = y + Math.sin(rad) * len;
  const cx = (x + x2) / 2 - Math.sin(rad) * len * bend * 0.4, cy = (y + y2) / 2 + Math.cos(rad) * len * bend * 0.4 + len * 0.06;
  const greens = ["#1d5240", "#27664f", "#174535", "#2f7558", "#1f5a46"];
  const out = [`<path d="M${r2(x)},${r2(y)}Q${r2(cx)},${r2(cy)} ${r2(x2)},${r2(y2)}" fill="none" stroke="#5c4a25" stroke-width="${r2(0.22 * s)}" stroke-linecap="round"/>`];
  const n = Math.round(len / (0.42 * s));
  for (let i = 2; i <= n; i++) {
    const t = i / n, a = (1 - t) * (1 - t), b = 2 * (1 - t) * t, c = t * t;
    const px = a * x + b * cx + c * x2, py = a * y + b * cy + c * y2;
    const tx = 2 * (1 - t) * (cx - x) + 2 * t * (x2 - cx), ty = 2 * (1 - t) * (cy - y) + 2 * t * (y2 - cy);
    const ta = Math.atan2(ty, tx);
    for (const side of [-1, 1]) {
      const na = ta + side * (0.55 + rnd() * 0.3), L = (2.6 + rnd() * 1.4) * (1 - 0.55 * t) * s;
      const gold = rnd() < 0.1;
      out.push(`<line x1="${r2(px)}" y1="${r2(py)}" x2="${r2(px + Math.cos(na) * L)}" y2="${r2(py + Math.sin(na) * L)}" stroke="${gold ? "#d9b56a" : greens[Math.floor(rnd() * greens.length)]}" stroke-width="${r2((gold ? 0.13 : 0.17) * s)}" stroke-linecap="round" opacity="${gold ? 0.9 : r2(0.75 + rnd() * 0.25)}"/>`);
    }
  }
  return out.join("");
}

// 늘어뜨린 오너먼트: 금실 + 공(금·샴페인·와인) 또는 별
function ornament(id, x, len, kind, r) {
  const thread = `<line x1="${x}" y1="0" x2="${x}" y2="${r2(len - r)}" stroke="#d9b56a" stroke-width="${r2(Math.max(0.09, r * 0.045))}" opacity=".85"/>`;
  if (kind === "star") {
    const pts = Array.from({ length: 10 }, (_, i) => {
      const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * 0.45 : r * 1.05;
      return `${r2(x + Math.cos(a) * rr)},${r2(len + Math.sin(a) * rr)}`;
    }).join(" ");
    return `${thread}<circle cx="${x}" cy="${len}" r="${r2(r * 2.6)}" fill="url(#${id}halo)"/><polygon points="${pts}" fill="url(#${id}star)"/>`;
  }
  return `${thread}<circle cx="${x}" cy="${len}" r="${r2(r * 2.2)}" fill="url(#${id}halo)" opacity=".7"/>
    <rect x="${r2(x - r * 0.2)}" y="${r2(len - r * 1.22)}" width="${r2(r * 0.4)}" height="${r2(r * 0.3)}" rx="${r2(r * 0.06)}" fill="#c9a352"/>
    <circle cx="${x}" cy="${len}" r="${r}" fill="url(#${id}${kind})"/>
    <ellipse cx="${r2(x - r * 0.36)}" cy="${r2(len - r * 0.42)}" rx="${r2(r * 0.2)}" ry="${r2(r * 0.3)}" fill="#fff" opacity=".5" transform="rotate(-28 ${r2(x - r * 0.36)} ${r2(len - r * 0.42)})"/>`;
}

// 금빛 전구로 감은 트리(점으로 그린 나선) + 꼭대기 별 + 선으로 그린 선물 상자 둘
function lightTree(id, rnd, cx, top, h, rad) {
  const out = [`<ellipse cx="${cx}" cy="${r2(top + h + 0.6)}" rx="${r2(rad * 1.5)}" ry="${r2(rad * 0.16)}" fill="url(#${id}floor)"/>`];
  const k = h / 54;
  // 안쪽에 흩뿌린 금가루(원뿔 모양)
  for (let i = 0; i < 170; i++) {
    const t = Math.sqrt(rnd()), R = rad * t * 0.92, x = cx + (rnd() * 2 - 1) * R, y = top + t * h * 0.98;
    out.push(`<circle cx="${r2(x)}" cy="${r2(y)}" r="${r2((0.1 + rnd() * 0.16) * k)}" fill="#f3dca2" opacity="${r2(0.18 + rnd() * 0.4)}"/>`);
  }
  // 전구 줄(나선): 앞쪽은 밝고 크게, 뒤쪽은 옅게
  const turns = 8.5, steps = 360;
  for (let i = 0; i <= steps; i++) {
    const t = Math.pow(i / steps, 0.8), th = t * turns * 2 * Math.PI, R = rad * (0.03 + 0.97 * t), z = Math.sin(th);
    const x = cx + Math.cos(th) * R, y = top + t * h + z * R * 0.09;
    const front = (z + 1) / 2, rr = (0.2 + 0.3 * front) * (0.8 + rnd() * 0.5) * k;
    if (front > 0.55 && i % 4 === 0) out.push(`<circle cx="${r2(x)}" cy="${r2(y)}" r="${r2(rr * 3.6)}" fill="url(#${id}halo)" opacity="${r2(0.3 + 0.45 * front)}"/>`);
    out.push(`<circle cx="${r2(x)}" cy="${r2(y)}" r="${r2(rr)}" fill="${rnd() < 0.8 ? "#f3dca2" : "#fff7e0"}" opacity="${r2(0.22 + 0.78 * front)}"/>`);
  }
  const sr = h * 0.075, sy = top - sr * 0.5;
  const pts = Array.from({ length: 10 }, (_, i) => {
    const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? sr * 0.44 : sr;
    return `${r2(cx + Math.cos(a) * rr)},${r2(sy + Math.sin(a) * rr)}`;
  }).join(" ");
  out.push(`<circle cx="${cx}" cy="${r2(sy)}" r="${r2(sr * 3)}" fill="url(#${id}halo)"/><polygon points="${pts}" fill="url(#${id}star)"/>`);
  // 선물 상자(금선)
  const base = top + h + 0.4, sw = r2(h * 0.006 + 0.1);
  const box = (bx, w, hh) => `<g fill="none" stroke="#d9b56a" stroke-width="${sw}" stroke-linejoin="round">
    <rect x="${r2(bx)}" y="${r2(base - hh)}" width="${r2(w)}" height="${r2(hh)}" fill="#0d1630"/>
    <path d="M${r2(bx + w / 2)},${r2(base - hh)}V${r2(base)}M${r2(bx)},${r2(base - hh * 0.62)}H${r2(bx + w)}"/>
    <path d="M${r2(bx + w / 2)},${r2(base - hh)}c${r2(-w * 0.34)},${r2(-hh * 0.5)} ${r2(-w * 0.5)},${r2(-hh * 0.1)} 0,0c${r2(w * 0.34)},${r2(-hh * 0.5)} ${r2(w * 0.5)},${r2(-hh * 0.1)} 0,0"/></g>`;
  out.push(box(cx + rad * 0.62, h * 0.2, h * 0.17), box(cx + rad * 0.62 + h * 0.23, h * 0.15, h * 0.12), box(cx - rad * 1.02, h * 0.16, h * 0.13));
  return out.join("");
}

// 테두리: 모서리를 한 칸 들여 접은 금선 두 줄
function frame(x0, y0, x1, y1, n, sw, color = "#d9b56a") {
  const p = (a, b, c, d, k) => `M${r2(a + k)},${r2(b)}H${r2(c - k)}V${r2(b + k)}H${r2(c)}V${r2(d - k)}H${r2(c - k)}V${r2(d)}H${r2(a + k)}V${r2(d - k)}H${r2(a)}V${r2(b + k)}H${r2(a + k)}Z`;
  const g = n * 0.45;
  return `<path d="${p(x0, y0, x1, y1, n)}" fill="none" stroke="${color}" stroke-width="${sw}"/><path d="${p(x0 + g, y0 + g, x1 - g, y1 - g, n)}" fill="none" stroke="${color}" stroke-width="${r2(sw * 0.45)}" opacity=".7"/>`;
}

/**
 * 배경 한 장(SVG): 밤하늘·금빛 가루·보케·솔가지·오너먼트·테두리·(있으면) 조명과 트리.
 * 단위는 u. frameInset: 테두리까지 거리, hang: [{ x, len, kind, r }], pine: 솔가지 크기(0이면 없음),
 * stage: { cx, y, rx } 캐릭터가 서는 자리(조명·바닥 선), tree: { cx, top, h, rad }
 */
export function sceneSvg({ wU, hU, seed = 7, frameInset = 4.5, notch = 2.2, frameW = 0.16, hang = [], pine = 1, stage = null, tree = null, off = 0, calm = [] }) {
  const rnd = rng(seed), id = `s${seed}`, area = (wU * hU) / 10000;
  const quiet = (x, y, m = 0) => calm.some((c) => x > c.x0 - m && x < c.x1 + m && y > c.y0 - m && y < c.y1 + m);
  const defs = [
    `<linearGradient id="${id}sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#060a19"/><stop offset=".5" stop-color="#0c1530"/><stop offset="1" stop-color="#121e40"/></linearGradient>`,
    `<radialGradient id="${id}mid" cx=".5" cy=".46" r=".55"><stop offset="0" stop-color="#31447c" stop-opacity=".42"/><stop offset="1" stop-color="#31447c" stop-opacity="0"/></radialGradient>`,
    `<radialGradient id="${id}vig" cx=".5" cy=".5" r=".75"><stop offset=".6" stop-color="#02040c" stop-opacity="0"/><stop offset="1" stop-color="#02040c" stop-opacity=".62"/></radialGradient>`,
    `<radialGradient id="${id}halo"><stop offset="0" stop-color="#ffe3a3" stop-opacity=".55"/><stop offset=".5" stop-color="#f0c877" stop-opacity=".14"/><stop offset="1" stop-color="#f0c877" stop-opacity="0"/></radialGradient>`,
    `<radialGradient id="${id}gold" cx=".36" cy=".3" r=".8"><stop offset="0" stop-color="#fff6d6"/><stop offset=".42" stop-color="#e2bd6e"/><stop offset="1" stop-color="#8f6a25"/></radialGradient>`,
    `<radialGradient id="${id}champ" cx=".36" cy=".3" r=".8"><stop offset="0" stop-color="#ffffff"/><stop offset=".45" stop-color="#efe3c8"/><stop offset="1" stop-color="#a8956c"/></radialGradient>`,
    `<radialGradient id="${id}wine" cx=".36" cy=".3" r=".8"><stop offset="0" stop-color="#e58a93"/><stop offset=".4" stop-color="#9c2536"/><stop offset="1" stop-color="#4a0e19"/></radialGradient>`,
    `<linearGradient id="${id}star" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff3cd"/><stop offset=".55" stop-color="#e2bd6e"/><stop offset="1" stop-color="#b08a3a"/></linearGradient>`,
    `<radialGradient id="${id}spot"><stop offset="0" stop-color="#ffdf9e" stop-opacity=".36"/><stop offset=".45" stop-color="#f0c877" stop-opacity=".14"/><stop offset="1" stop-color="#f0c877" stop-opacity="0"/></radialGradient>`,
    `<radialGradient id="${id}floor"><stop offset="0" stop-color="#ffe3a3" stop-opacity=".5"/><stop offset="1" stop-color="#ffe3a3" stop-opacity="0"/></radialGradient>`,
    `<linearGradient id="${id}line" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#d9b56a" stop-opacity="0"/><stop offset=".2" stop-color="#d9b56a"/><stop offset=".8" stop-color="#d9b56a"/><stop offset="1" stop-color="#d9b56a" stop-opacity="0"/></linearGradient>`,
  ];
  const out = [`<rect width="${wU}" height="${hU}" fill="url(#${id}sky)"/>`, `<rect width="${wU}" height="${hU}" fill="url(#${id}mid)"/>`];
  // 보케(가장자리 쪽에 크게, 옅게)
  for (let i = 0; i < Math.round(area * 5); i++) {
    const edge = rnd() < 0.5 ? rnd() * 0.24 : 1 - rnd() * 0.24;
    const bx = edge * wU, by = rnd() * hU, br = 2 + rnd() * 5, bo = 0.25 + rnd() * 0.4;
    if (!quiet(bx, by, br)) out.push(`<circle cx="${r2(bx)}" cy="${r2(by)}" r="${r2(br)}" fill="url(#${id}halo)" opacity="${r2(bo)}"/>`);
  }
  // 금빛 가루: 위쪽일수록 많다
  for (let i = 0; i < Math.round(area * 150); i++) {
    const y = Math.pow(rnd(), 1.7) * hU, r = 0.07 + rnd() * rnd() * 0.3;
    out.push(`<circle cx="${r2(rnd() * wU)}" cy="${r2(y)}" r="${r2(r)}" fill="${rnd() < 0.75 ? "#f3dca2" : "#ffffff"}" opacity="${r2(0.25 + rnd() * 0.65)}"/>`);
  }
  // 네 갈래 반짝임
  for (let i = 0; i < Math.round(area * 4.5); i++) {
    const x = r2(rnd() * wU), y = r2(rnd() * hU * 0.9), s = r2(0.7 + rnd() * 1.5);
    if (!quiet(x, y, s)) out.push(`<path d="M${x},${y - s}Q${x},${y} ${x + s},${y}Q${x},${y} ${x},${y + s}Q${x},${y} ${x - s},${y}Q${x},${y} ${x},${y - s}z" fill="#f6e3b0" opacity="${r2(0.4 + rnd() * 0.5)}"/>`);
  }
  out.push(`<rect width="${wU}" height="${hU}" fill="url(#${id}vig)"/>`);
  if (stage) {
    out.push(`<ellipse cx="${stage.cx}" cy="${r2(stage.y - stage.rx * 0.5)}" rx="${r2(stage.rx * 1.25)}" ry="${r2(stage.rx * 1.05)}" fill="url(#${id}spot)"/>`,
      `<ellipse cx="${stage.cx}" cy="${stage.y}" rx="${stage.rx}" ry="${r2(stage.rx * 0.07)}" fill="url(#${id}floor)"/>`,
      `<rect x="${r2(stage.cx - stage.rx)}" y="${r2(stage.y - 0.06)}" width="${r2(stage.rx * 2)}" height="${r2(frameW * 0.9)}" fill="url(#${id}line)"/>`);
  }
  if (tree) out.push(lightTree(id, rnd, tree.cx, tree.top, tree.h, tree.rad));
  // 솔가지(위쪽 두 모서리) — 테두리 뒤에서 뻗어 나온다
  if (pine > 0) {
    for (const [ox, dir] of [[off, 1], [wU - off, -1]]) {
      for (const [ang, len] of [[8, 30], [24, 34], [42, 27], [62, 21], [80, 15]]) {
        out.push(pineBranch(rnd, ox - dir * 2, off - 2, dir > 0 ? ang : 180 - ang, len * pine * (0.9 + rnd() * 0.2), pine));
      }
    }
  }
  out.push(...hang.map((o) => ornament(id, o.x, o.len, o.kind, o.r)));
  if (frameInset > 0) out.push(frame(off + frameInset, off + frameInset, wU - off - frameInset, hU - off - frameInset, notch, frameW));
  return `<svg class="scene" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${wU} ${hU}" preserveAspectRatio="none"><defs>${defs.join("")}</defs>${out.join("")}</svg>`;
}

// 가운데 별이 있는 가는 금선
const divider = (cls = "") => `<span class="divider ${cls}"><i></i><svg viewBox="-5 -5 10 10"><path d="M0,-5Q0,0 5,0Q0,0 0,5Q0,0 -5,0Q0,0 0,-5z" fill="currentColor"/></svg><i></i></span>`;
const DIVIDER_CSS = `
  .divider { display: flex; align-items: center; justify-content: center; gap: .5em; color: var(--gold); }
  .divider i { display: block; width: 5em; height: .045em; min-height: .15mm; background: linear-gradient(90deg, transparent, currentColor); }
  .divider i:last-child { transform: scaleX(-1); }
  .divider svg { width: .8em; height: .8em; }
`;

// ── 현수막 ──────────────────────────────────────────────────────────────────
// 세로를 100u로 놓고 그린다. 가로가 짧으면 제목 글자를 가운데 자리에 맞게 줄인다
export function bannerHtml({ w = 3000, h = 700, art, fonts = { css: "" }, ev = EVENT }) {
  const u = h / 100, wU = w / u;
  const ch = 55, pad = 11; // 캐릭터 키, 양쪽 여백(u)
  const charsW = 4 * ch * (160 / 576) + 3 * 1.4, treeR = 15, treeW = treeR * 2 + 14;
  const center = wU - 2 * pad - charsW - treeW - 2 * 7;
  const text = `${ev.title[0]} ${ev.title[1]}`;
  const em = [...text].reduce((s, c) => s + (/[가-힣]/.test(c) ? 1.02 : c === " " ? 0.3 : 0.56), 0); // 글자 폭 어림(한글 1, 영문·숫자 0.56)
  const t = Math.max(9, Math.min(24, center / em));
  const stageCx = r2(wU - pad - charsW / 2), floorY = 85.5;
  const hang = [
    [0.105, 21, "gold", 2.5], [0.15, 33, "star", 2.3], [0.19, 15, "wine", 1.9], [0.232, 25, "champ", 2.2], [0.27, 12, "star", 1.6],
    [0.73, 13, "champ", 1.7], [0.768, 26, "gold", 2.3], [0.81, 16, "star", 1.9], [0.85, 31, "wine", 2.4], [0.895, 20, "gold", 2.1],
  ].map(([x, len, kind, r]) => ({ x: r2(x * wU), len, kind, r }));
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8">${fonts.css}
<style>
  @page { size: ${w}mm ${h}mm; margin: 0; }
  ${BASE_CSS}${DIVIDER_CSS}
  html, body { width: ${w}mm; height: ${h}mm; }
  .wrap { zoom: var(--zoom, 1); }
  .banner { --u: ${u}mm; --t: calc(var(--u) * ${r2(t)}); --ch: calc(var(--u) * ${ch}); position: relative; width: ${w}mm; height: ${h}mm; overflow: hidden; color: var(--ivory); }
  .scene { position: absolute; inset: 0; width: 100%; height: 100%; }
  .chars { position: absolute; right: calc(var(--u) * ${pad}); bottom: calc(var(--u) * ${100 - floorY}); display: flex; align-items: flex-end; gap: calc(var(--u) * 1.4); }
  .chars img { height: var(--ch); }
  .center { position: absolute; left: calc(var(--u) * ${r2(pad + treeW + 7)}); right: calc(var(--u) * ${r2(pad + charsW + 7)}); top: calc(var(--u) * 7); bottom: calc(var(--u) * 7);
    display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; }
  .overline { font-family: var(--display); font-weight: 600; font-size: calc(var(--t) * .215); letter-spacing: .42em; margin-right: -.42em; color: var(--goldl); white-space: nowrap; }
  .title { margin-top: calc(var(--t) * .1); width: 100%; font-family: var(--display); font-weight: 600; font-size: var(--t); line-height: 1.18; white-space: nowrap; letter-spacing: .02em; }
  .title .ko { font-family: var(--serif); font-weight: 700; font-size: .9em; letter-spacing: .06em; }
  .divider { font-size: calc(var(--t) * .2); margin: calc(var(--t) * .13) 0 calc(var(--t) * .2); }
  .sub { font-family: var(--serif); font-weight: 500; font-size: calc(var(--t) * .3); letter-spacing: .2em; margin-right: -.2em; white-space: nowrap; }
  .date { margin-top: calc(var(--t) * .2); font-family: var(--display); font-weight: 600; font-size: calc(var(--t) * .2); letter-spacing: .36em; margin-right: -.36em; color: var(--goldl); white-space: nowrap; }
</style></head><body>${FOIL_DEFS}<div class="wrap"><div class="banner">
  ${sceneSvg({ wU: r2(wU), hU: 100, seed: 23, frameInset: 4.2, notch: 2.4, frameW: 0.18, hang, pine: 1.25,
    calm: [{ x0: r2(wU / 2 - em * t * 0.56), y0: 16, x1: r2(wU / 2 + em * t * 0.56), y1: 86 }, { x0: r2(stageCx - charsW / 2 - 2), y0: 24, x1: r2(stageCx + charsW / 2 + 2), y1: 90 }],
    stage: { cx: stageCx, y: floorY, rx: r2(charsW * 0.62) }, tree: { cx: r2(pad + treeR + 3), top: 34, h: floorY - 34 - 0.4, rad: treeR } })}
  <div class="center">
    <p class="overline">${esc(ev.overline)}</p>
    <h1 class="title">${foil(`${esc(ev.title[0])} <tspan class="ko">${esc(ev.title[1])}</tspan>`)}</h1>
    ${divider()}
    <p class="sub">${esc(ev.subtitle)}</p>
    <p class="date">${esc([ev.date, ev.time, ev.place].filter(Boolean).join("  ·  "))}</p>
  </div>
  <div class="chars">${art.leaders.map((c) => `<img src="${c}" alt="">`).join("")}</div>
</div></div></body></html>`;
}

// ── 엽서(100×148mm 세로, 앞·뒤) ──────────────────────────────────────────────
export const CARD = { w: 100, h: 148 };
function cardCss(b) {
  const W = CARD.w + 2 * b, H = CARD.h + 2 * b;
  return `
  ${BASE_CSS}${DIVIDER_CSS}
  .card { position: relative; width: ${W}mm; height: ${H}mm; overflow: hidden; }
  .scene { position: absolute; inset: 0; width: 100%; height: 100%; }
  .safe { position: absolute; left: ${b}mm; top: ${b}mm; width: ${CARD.w}mm; height: ${CARD.h}mm; }
  /* 앞면 */
  .front { color: var(--ivory); --t: 19.5mm; }
  .front .head { position: absolute; left: 0; right: 0; top: 30.5mm; display: flex; flex-direction: column; align-items: center; text-align: center; }
  .front .overline { font-family: var(--display); font-weight: 600; font-size: 7.4pt; letter-spacing: .44em; margin-right: -.44em; color: var(--goldl); }
  .front .year { margin-top: 1.4mm; width: 100%; font-family: var(--display); font-weight: 500; font-size: 27pt; line-height: 1; letter-spacing: .14em; }
  .front .year .ft { height: 1.02em; transform: translateX(.07em); }
  .front .title { margin-top: .2mm; width: 100%; font-family: var(--serif); font-weight: 700; font-size: var(--t); line-height: 1.16; letter-spacing: .1em; white-space: nowrap; }
  .front .title .ft { height: 1.2em; transform: translateX(.05em); }
  .front .divider { font-size: 9pt; margin: 2mm 0 2.6mm; }
  .front .sub { font-family: var(--serif); font-weight: 500; font-size: 10pt; letter-spacing: .16em; margin-right: -.16em; white-space: nowrap; }
  .front .date { margin-top: 2.2mm; font-family: var(--display); font-weight: 600; font-size: 8pt; letter-spacing: .34em; margin-right: -.34em; color: var(--goldl); white-space: nowrap; }
  .front .chars { position: absolute; left: 0; right: 0; bottom: 19mm; display: flex; align-items: flex-end; justify-content: center; gap: 1mm; }
  .front .chars img { height: 37mm; }
  .front .greet { position: absolute; left: 0; right: 0; bottom: 10.6mm; text-align: center; font-family: var(--display); font-style: italic; font-weight: 500; font-size: 10pt; letter-spacing: .06em; color: var(--goldl); }
  /* 뒷면 */
  .back { background: #f8f3e6; color: var(--ink); }
  .back .scene { position: absolute; inset: 0; }
  .back .in { position: absolute; inset: 9.6mm 11mm 8.8mm; display: flex; flex-direction: column; }
  .back .overline { text-align: center; font-family: var(--display); font-weight: 600; font-size: 7.2pt; letter-spacing: .44em; margin-right: -.44em; color: var(--goldd); }
  .back h2 { margin-top: .8mm; text-align: center; font-family: var(--serif); font-weight: 700; font-size: 14pt; letter-spacing: .14em; margin-right: -.14em; }
  .back .divider { font-size: 8pt; margin: 1.8mm 0 2.6mm; color: var(--goldd); }
  ol.program { list-style: none; display: grid; gap: 1.5mm; }
  ol.program li { display: grid; grid-template-columns: 8mm 1fr; align-items: baseline; }
  ol.program .no { font-family: var(--display); font-style: italic; font-weight: 600; font-size: 12pt; color: var(--goldd); }
  ol.program b { font-family: var(--serif); font-weight: 600; font-size: 9.6pt; letter-spacing: .02em; }
  ol.program b .tm { font-family: var(--display); font-weight: 700; color: var(--wine); margin-right: 1.4mm; }
  ol.program .d { display: block; margin-top: .3mm; font-size: 6.8pt; font-weight: 400; color: #6a6f7d; letter-spacing: .01em; }
  .phone { margin-top: 2.6mm; display: flex; gap: 2.4mm; align-items: center; font-size: 6.6pt; line-height: 1.55; color: #5a5f6e; border-top: .2mm solid #d8c9a0; border-bottom: .2mm solid #d8c9a0; padding: 1.8mm .5mm; }
  .phone img.qr { width: 13mm; height: 13mm; flex: none; image-rendering: pixelated; background: #fff; padding: .5mm; }
  .phone .url { display: block; color: #274a75; word-break: break-all; }
  .note { margin-top: auto; padding-top: 3.2mm; }
  .note .nt { margin-top: .8mm; text-align: center; font-size: 6.6pt; color: #6a6f7d; }
  .note .to { margin-top: 3.4mm; font-family: var(--serif); font-weight: 600; font-size: 9.4pt; display: flex; align-items: flex-end; gap: 1.4mm; }
  .note .to i, .note .from i { display: inline-block; width: 26mm; border-bottom: .25mm solid var(--ink); height: 4mm; }
  .note .lines { display: grid; gap: 5.8mm; margin: 6mm 0 0; }
  .note .lines i { display: block; border-bottom: .2mm solid #cdbf9c; }
  .note .from { margin-top: 2.6mm; font-family: var(--serif); font-weight: 600; font-size: 8.6pt; display: flex; justify-content: flex-end; align-items: flex-end; gap: 1.4mm; }
  .back .greet { margin-top: 2.6mm; text-align: center; font-family: var(--display); font-style: italic; font-weight: 500; font-size: 8.6pt; letter-spacing: .05em; color: var(--goldd); }
  `;
}

function cardFront({ art, ev, b }) {
  const W = CARD.w + 2 * b, H = CARD.h + 2 * b;
  const hang = [[17, 16, "gold", 1.7], [28, 23.5, "star", 1.7], [39.5, 11.5, "wine", 1.35], [50, 17.5, "champ", 1.6], [60.5, 10.5, "star", 1.2], [72, 22.5, "gold", 1.55], [83, 15, "wine", 1.6]]
    .map(([x, len, kind, r]) => ({ x: x + b, len: len + b, kind, r }));
  return `<section class="card front">
  ${sceneSvg({ wU: W, hU: H, seed: 31, off: b, frameInset: 4, notch: 1.8, frameW: 0.14, hang, pine: 0.66, stage: { cx: W / 2, y: H - b - 19, rx: 32 },
    calm: [{ x0: b + 12, y0: b + 28, x1: W - b - 12, y1: b + 90 }, { x0: b + 24, y0: b + 90, x1: W - b - 24, y1: H - b - 6 }] })}
  <div class="safe">
    <div class="head">
      <p class="overline">${esc(ev.overline.split("·")[0].trim())}</p>
      <p class="year">${foil(esc(ev.title[0].split(" ")[0]))}</p>
      <h1 class="title">${foil(esc(ev.title[1]))}</h1>
      ${divider()}
      <p class="sub">${esc(ev.subtitle)}</p>
      <p class="date">${esc([ev.date, ev.time, ev.place].filter(Boolean).join("  ·  "))}</p>
    </div>
    <div class="chars">${art.leaders.map((c) => `<img src="${c}" alt="">`).join("")}</div>
    <p class="greet">${esc(ev.greeting)}</p>
  </div>
</section>`;
}

function cardBack({ ev, qr, url, b }) {
  const W = CARD.w + 2 * b, H = CARD.h + 2 * b;
  return `<section class="card back">
  <svg class="scene" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}">${frame(b + 4, b + 4, W - b - 4, H - b - 4, 1.8, 0.14, "#b8924a")}</svg>
  <div class="safe"><div class="in">
      <p class="overline">PROGRAM</p>
      <h2>오늘의 순서</h2>
      ${divider()}
      <ol class="program">${ev.program.map((p, i) => `
        <li><span class="no">${String(i + 1).padStart(2, "0")}</span><span><b>${p.time ? `<span class="tm">${esc(p.time)}</span>` : ""}${esc(p.title)}</b><span class="d">${esc(p.desc)}</span></span></li>`).join("")}
      </ol>
      ${ev.phone || url ? `<div class="phone">${qr ? `<img class="qr" src="${qr}" alt="">` : ""}<p>${esc(ev.phone)}${url ? `<span class="url">${esc(url)}</span>` : ""}</p></div>` : ""}
      <div class="note">
        <p class="overline">${esc(ev.noteOverline)}</p>
        <p class="nt">${esc(ev.noteTitle)}</p>
        <p class="to">To. 나의 마니또 <i></i> 님</p>
        <div class="lines"><i></i><i></i><i></i></div>
        <p class="from">From. <i></i></p>
      </div>
      <p class="greet">${esc(ev.greeting)}</p>
  </div></div></section>`;
}

// layout: "card"(재단 크기 2쪽) | "bleed"(사방 여백을 더한 작업 크기 2쪽) | "a4"(A4에 4장씩 2쪽)
export function postcardHtml({ art, fonts = { css: "" }, ev = EVENT, qr = null, url = "", layout = "card", bleed = 2 }) {
  const b = layout === "bleed" ? bleed : 0;
  const pages = [cardFront({ art, ev, b }), cardBack({ ev, qr, url, b })];
  let body, pageCss;
  if (layout === "a4") {
    const k = 0.97; // 프린터가 못 찍는 가장자리(약 4mm) 안으로
    body = pages.map((p) => `<div class="sheet"><div class="grid">${p.repeat(4)}</div></div>`).join("");
    pageCss = `@page { size: 210mm 297mm; margin: 0; }
      .sheet { width: 210mm; height: 297mm; display: flex; align-items: center; justify-content: center; break-after: page; overflow: hidden; }
      .sheet:last-child { break-after: auto; }
      .grid { display: grid; grid-template-columns: repeat(2, ${CARD.w}mm); zoom: ${k}; outline: .2mm dashed #b9b4a4; }
      .grid .card { outline: .1mm dashed #b9b4a4; }`;
  } else {
    body = pages.join("");
    pageCss = `@page { size: ${CARD.w + 2 * b}mm ${CARD.h + 2 * b}mm; margin: 0; } .card { break-after: page; } .card:last-child { break-after: auto; }`;
  }
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8">${fonts.css}<style>${cardCss(b)}${pageCss}</style></head><body>${FOIL_DEFS}${body}</body></html>`;
}

// ── 캐릭터 그림을 크게 다시 그리기(인쇄해도 뭉개지지 않게) ─────────────────────
async function pixelArt(browser) {
  const page = await browser.newPage();
  const draw = async (file, scale) => {
    const uri = dataUri(file, "image/png");
    await page.setContent(`<html><body style="margin:0;background:transparent"><img id="i" src="${uri}" style="image-rendering:pixelated;display:block"></body></html>`);
    await page.waitForFunction(() => document.getElementById("i").complete);
    await page.evaluate((k) => { const i = document.getElementById("i"); i.style.width = `${i.naturalWidth * k}px`; i.style.height = `${i.naturalHeight * k}px`; }, scale);
    const buf = await page.locator("#i").screenshot({ omitBackground: true });
    return `data:image/png;base64,${buf.toString("base64")}`;
  };
  const art = { leaders: [] };
  for (const n of [1, 2, 3, 4]) art.leaders.push(await draw(path.join(ROOT, "src/assets/xmas", `leader${n}.png`), 5));
  await page.close();
  return art;
}

async function qrFor(url) {
  if (!url) return null;
  try {
    const QR = createRequire(import.meta.url)("qrcode");
    return await QR.toDataURL(url, { margin: 1, width: 600, errorCorrectionLevel: "M" });
  } catch {
    console.error("  QR 코드를 넣으려면 qrcode 패키지가 필요해요: npm i --no-save qrcode (지금은 주소 글자만 넣어요)");
    return null;
  }
}

async function main() {
  const o = args(process.argv.slice(2));
  if (!o.out) {
    console.error("쓰는 법: node tools/print/print.mjs --out <폴더> [--banner 3000x700] [--url <사이트 주소>] [--bleed 2] [--font-dir <node_modules 폴더>]");
    process.exit(1);
  }
  const [w, h] = String(o.banner).split("x").map(Number);
  if (!(w > 0 && h > 0)) throw new Error("--banner는 가로x세로(mm)로 적어 주세요. 예: 3000x700");
  fs.mkdirSync(o.out, { recursive: true });
  const fonts = fontCss(o.fontDir);
  if (!fonts.local) console.warn("  글꼴 패키지가 없어 웹 글꼴(Google Fonts·jsDelivr)을 불러와요. 인터넷이 막힌 곳이면 먼저: npm i --no-save @fontsource/noto-serif-kr @fontsource/cormorant-garamond pretendard");
  const { chromium } = createRequire(import.meta.url)("playwright");
  const browser = await chromium.launch();
  try {
    const art = await pixelArt(browser);
    const page = await browser.newPage();
    const ready = async () => {
      await page.evaluate(() => document.fonts.ready);
      // 세리프 글꼴이 안 불려 왔으면(인터넷 막힘) 기본 글꼴로 찍히니 알린다
      const ok = await page.evaluate(() => document.fonts.check('700 20px "Noto Serif KR"', "송년회") && document.fonts.check('600 20px "Cormorant Garamond"', "S1FA"));
      if (!ok) console.warn("  주의: 세리프 글꼴을 불러오지 못했어요(기본 글꼴로 찍혀요). 글꼴 패키지를 설치해 주세요.");
    };
    // 현수막: 실제 크기 PDF + 그림 파일(실제 크기 약 96dpi, 가로 12000px까지) + 줄인 미리 보기
    const bHtml = path.join(o.out, "banner.html");
    fs.writeFileSync(bHtml, bannerHtml({ w, h, art, fonts }));
    await page.goto(pathToFileURL(bHtml).href);
    await ready();
    const bPdf = path.join(o.out, `banner-${w}x${h}.pdf`);
    await page.pdf({ path: bPdf, width: `${w}mm`, height: `${h}mm`, printBackground: true, pageRanges: "1" });
    const fullPx = w * 96 / 25.4;
    for (const [file, px] of [[`banner-${w}x${h}.png`, Math.min(12000, Math.round(fullPx))], ["banner-preview.png", 2400]]) {
      await page.setViewportSize({ width: px, height: Math.ceil(px * h / w) });
      await page.evaluate((z) => document.documentElement.style.setProperty("--zoom", String(z)), px / fullPx);
      await page.screenshot({ path: path.join(o.out, file) });
    }
    // 엽서
    const qr = await qrFor(o.url);
    const files = { card: `postcard-${CARD.w}x${CARD.h}.pdf`, bleed: "postcard-bleed.pdf", a4: "postcard-a4-4up.pdf" };
    for (const layout of Object.keys(files)) {
      if (layout === "bleed" && !(o.bleed > 0)) continue;
      const file = path.join(o.out, `postcard-${layout}.html`);
      fs.writeFileSync(file, postcardHtml({ art, fonts, qr, url: o.url || "", layout, bleed: o.bleed }));
      await page.goto(pathToFileURL(file).href);
      await page.evaluate(() => document.fonts.ready);
      await page.pdf({ path: path.join(o.out, files[layout]), preferCSSPageSize: true, printBackground: true });
    }
    // 엽서 미리 보기(한 쪽씩, 3배)
    const p2 = await browser.newPage({ viewport: { width: 400, height: 600 }, deviceScaleFactor: 3 });
    await p2.goto(pathToFileURL(path.join(o.out, "postcard-card.html")).href);
    await p2.evaluate(() => document.fonts.ready);
    const cards = p2.locator("section.card");
    await cards.nth(0).screenshot({ path: path.join(o.out, "postcard-front.png") });
    await cards.nth(1).screenshot({ path: path.join(o.out, "postcard-back.png") });
    // 글이 칸을 넘치면 알려 준다
    const over = await p2.evaluate(() => {
      const box = document.querySelector(".back .in");
      const head = document.querySelector(".front .head").getBoundingClientRect(), line = document.querySelector(".front .chars").getBoundingClientRect();
      return { back: box.scrollHeight - box.clientHeight, front: head.bottom - line.top };
    });
    if (over.back > 1) console.warn(`  주의: 엽서 뒷면 글이 칸을 넘쳐요(${over.back}px). 순서나 글을 줄여 주세요.`);
    if (over.front > 0) console.warn(`  주의: 엽서 앞면 글이 캐릭터와 겹쳐요(${Math.round(over.front)}px). 글을 줄여 주세요.`);
    console.log(`  현수막: ${bPdf} (${w}×${h}mm) + 같은 이름 .png\n  엽서: ${Object.values(files).map((f) => path.join(o.out, f)).join(", ")}\n  미리 보기: banner-preview.png, postcard-front.png, postcard-back.png`);
  } finally {
    await browser.close();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => { console.error(err?.message || err); process.exit(1); });
}
