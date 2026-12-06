#!/usr/bin/env node
// 송년회 현수막과 자리마다 두는 엽서(사용자가 정함, 12/6: "현수막은 더 작게, 사이트 이미지와 비슷하되 더 세련되게 연말 느낌 물씬,
// 팸플릿은 작은 엽서 크기 양면"). 인쇄용 PDF와 미리 보기 PNG를 만든다. Firestore를 부르지 않는다.
//   node tools/print/print.mjs --out <폴더> [--font-dir <Galmuri 글꼴 폴더>] [--banner 3000x700] [--url <사이트 주소>] [--bleed 2]
// 결과:
//   banner-<가로>x<세로>.pdf    현수막(실제 크기, mm). 현수막 업체에 보낸다. 같은 이름 .png는 그림 파일로 달라는 업체용(실제 크기 약 96dpi)
//   postcard-100x148.pdf        엽서 앞·뒤 2쪽(재단 크기 그대로)
//   postcard-bleed.pdf          인쇄소용: 사방 --bleed(기본 2)mm 여백을 더한 작업 크기(104×152mm). 배경이 여백까지 이어진다
//   postcard-a4-4up.pdf         사무실 프린터용: A4 한 장에 4장(97%로 줄여 프린터 여백 안에). 양면 "긴 쪽으로 넘기기" 인쇄 뒤 자른다 — 51명이면 13장
//   banner-preview.png, postcard-front.png, postcard-back.png   미리 보기
// 디자인: 사이트 로그인 화면(산타 모자 로고, 크리스마스 소품을 든 캐릭터 네 명, 트리·선물, 금색 말풍선 띠·빨간 리본)을 그대로 따르되
//   밤하늘 그러데이션·금빛 보케·늘어진 전구 줄·바닥으로 연말 분위기를 더했다. 전구·보케·눈·바닥은 SVG(벡터)라 크게 뽑아도 깨지지 않는다.
//   12/6: 이 안 뒤에 초대장(네이비·골드 세리프)·발랄한 시안 여러 개를 거쳐 사용자가 이 안으로 돌아왔다("그냥 이게 제일 나았던 거 같다").
//   그때 바꾼 것: 제목 "2026 Foundry 분석기술팀 S1 FA PJT" + "Year-end Party"(두 줄), 캐릭터는 흰 스티커 테두리·살짝 기울임, 맨 오른쪽 남자 캐릭터를 맨 왼쪽으로.
//   이어서(12/6): 바닥은 눈 언덕 대신 금빛 수평선이 있는 짙은 무대 바닥, 엽서 뒷면은 앞면과 같은 밤하늘·금색으로 다시 디자인하고
//   "내 마니또에게 한마디" 칸을 뺐다. 사이트 QR은 EVENT.url(참여자에게 알린 주소)로 늘 넣는다.
// 글은 아래 EVENT에서 고친다(시각·장소·순서를 정하면 고치고 다시 만든다).
// 규칙 탭과 같게 2~6등의 금액·인원은 적지 않는다(PRIZES_ANNOUNCED에 있는 상만 — npm test가 확인). 이름·짝도 없다.
// 엽서 뒷면에 사이트 QR 코드를 넣는다(주소는 EVENT.url, --url로 바꿀 수 있다. npm 패키지 qrcode가 필요: npm i --no-save qrcode).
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
  kicker: "S1FA MANITO · 2026. 12. 9",
  // 제목 두 줄: 첫 줄은 작게(산타 모자), 둘째 줄은 크게(금색). 엽서는 둘째 줄을 띄어쓰기에서 한 번 더 나눈다
  // (사용자가 정함 12/6: "2026 S1FA 송년회"에서 바꿈)
  title: ["2026 Foundry 분석기술팀 S1 FA PJT", "Year-end Party"],
  subtitle: "마니또, 이제 정체를 공개합니다",
  ribbon: "MERRY CHRISTMAS & HAPPY NEW YEAR",
  date: "2026. 12. 9 (수)",
  time: "", // 예: "오후 3시" (정해지면 넣는다. 비어 있으면 적지 않는다)
  place: "", // 예: 식당 이름
  // 엽서 뒷면: 오늘의 순서(시각은 정해지면 time에 "15:00"처럼 넣는다).
  // 사용자가 정함 12/6: 결산 영상은 틀지 아직 미정이라 "3주 결산의 시간"으로, 시상·추첨은 저녁을 먹다가 중간에
  program: [
    { time: "", title: "3주 결산의 시간", desc: "숫자로 돌아보는 우리의 3주" },
    { time: "", title: "마니또 정체 공개", desc: "이름이 불리면 일어나 주세요!" },
    { time: "", title: "명탐정 · 수호천사 · 칭호", desc: "가장 먼저 알아챈 사람은?" },
    { time: "", title: "저녁 식사", desc: "맛있게 드시며 즐거운 연말 보내세요" },
    { time: "", title: "시상 · 추첨", desc: `식사 중에 진행해요 · ${grand.label} ${grand.prize}!` },
  ],
  // 엽서 뒷면 아래: 사이트 QR과 휴대폰 안내(결과 탭 "나의 3주 결산"이 배포돼 있을 때 맞는 글). 안내를 빼려면 phone을 ""로.
  // url은 참여자에게 알린 주소(사용자가 정함 12/6). 로그인 상태가 주소마다 따로라 다른 주소를 넣으면 당일 다시 로그인해야 한다
  url: "https://s1fa-manito.web.app/",
  phoneTitle: "휴대폰으로 함께 봐요",
  phone: "사이트 결과 탭을 열어 두세요. 무대에서 공개되는 대로 '나의 3주 결산'이 하나씩 열려요.",
  // ("내 마니또에게 한마디" 칸은 사용자가 정함 12/6: "안 해도 될 듯"으로 뺐다)
};

// 캐릭터(src/assets/xmas/leader1~4.png)를 왼쪽부터 놓는 순서, 자리마다 기울기(도)와 올림(캐릭터 키의 %).
// 사용자가 정함 12/6: 맨 오른쪽 남자 캐릭터(4번)를 맨 왼쪽으로, 시안처럼 흰 테두리 스티커가 살짝 기울어 붙은 모양으로
export const LINEUP = { order: [4, 1, 2, 3], tilt: [-4, 3, -3, 2], lift: [0.5, 2.9, 0, 1.9] };
// 흰 스티커 테두리 두께와 그림 둘레 여백(캐릭터 키에 대한 비율). 테두리·그림자는 그림 파일에 미리 그려 넣는다
// (PDF로 뽑을 때 CSS 필터는 낮은 해상도로 바뀔 수 있어서). 여백만큼 바깥 여백을 빼서 자리는 캐릭터 크기 그대로 차지한다
export const STICKER = { line: 1 / 60, pad: 0.09 };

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
const r1 = (n) => Number(n.toFixed(2));

function fontCss(fontDir) {
  if (!fontDir) return `<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/galmuri@2.40.3/dist/galmuri.css">`;
  const f = (file) => dataUri(path.join(fontDir, file), "font/woff2");
  return `<style>
  @font-face { font-family: "Galmuri11"; src: url("${f("Galmuri11.woff2")}") format("woff2"); font-weight: 400; }
  @font-face { font-family: "Galmuri11"; src: url("${f("Galmuri11-Bold.woff2")}") format("woff2"); font-weight: 700; }
  </style>`;
}

const BASE_CSS = `
  :root { --ink:#1d2029; --night:#0d1531; --navy:#16244a; --gold:#e8b83b; --goldl:#ffe6a3; --cream:#fff6e0; --red:#b8322a; --green:#2e8b4f; --paper:#fbf8ef; --blue:#3d6ea8; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: "Galmuri11", "Malgun Gothic", sans-serif; word-break: keep-all; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  img { display: block; }
`;

// 정해진 수열(늘 같은 자리에 눈·보케가 오게)
function rng(seed) {
  let s = seed;
  return () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
}

// ── 배경(밤하늘·보케·눈·전구 줄·바닥): 크기를 u 단위로 받는 SVG 한 장 ─────────────
// wU×hU: 그림 크기(u), lightsH: 전구 줄이 늘어지는 깊이(u), ground: 바닥 높이(u, 0이면 바닥 없음), lights: 전구 줄을 그릴지,
// density: 눈·반짝임 양(1 = 앞면), pools: 바닥의 은은한 조명 [{ cx, cy, rx, ry }](u), confetti: 바닥에 떨어진 색종이 수(가로 1u마다), paper: 색종이 크기 배율
export function sceneSvg({ wU, hU, seed = 7, lightsH = 7, ground = 13, swag = 34, bulb = 1, lights = true, density = 1, pools = [], confetti = 0, paper = 1 }) {
  const rnd = rng(seed);
  const area = (wU * hU) / 10000;
  const id = `s${seed}`;
  const gy = hU - ground; // 바닥이 시작되는 높이(금빛 수평선)
  const bulbs = ["#ffd97a", "#ff6f61", "#ffd97a", "#5fcf8f", "#ffd97a", "#fff1cc"];
  const defs = [
    `<linearGradient id="${id}sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0a1129"/><stop offset=".55" stop-color="#152349"/><stop offset="1" stop-color="#22366b"/></linearGradient>`,
    `<radialGradient id="${id}warm" cx=".5" cy=".42" r=".5"><stop offset="0" stop-color="#ffd27a" stop-opacity=".2"/><stop offset=".6" stop-color="#ffd27a" stop-opacity=".05"/><stop offset="1" stop-color="#ffd27a" stop-opacity="0"/></radialGradient>`,
    `<radialGradient id="${id}vig" cx=".5" cy=".5" r=".72"><stop offset=".62" stop-color="#040816" stop-opacity="0"/><stop offset="1" stop-color="#040816" stop-opacity=".55"/></radialGradient>`,
    `<radialGradient id="${id}bk"><stop offset="0" stop-color="#ffe2a0" stop-opacity=".5"/><stop offset=".7" stop-color="#ffd27a" stop-opacity=".16"/><stop offset="1" stop-color="#ffd27a" stop-opacity="0"/></radialGradient>`,
    `<radialGradient id="${id}bk2"><stop offset="0" stop-color="#ffffff" stop-opacity=".32"/><stop offset=".7" stop-color="#cfe0ff" stop-opacity=".1"/><stop offset="1" stop-color="#cfe0ff" stop-opacity="0"/></radialGradient>`,
    ...bulbs.map((c, i) => `<radialGradient id="${id}g${i}"><stop offset="0" stop-color="${c}" stop-opacity=".75"/><stop offset=".45" stop-color="${c}" stop-opacity=".22"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`),
  ];
  const out = [
    `<rect width="${wU}" height="${hU}" fill="url(#${id}sky)"/>`,
    `<rect width="${wU}" height="${hU}" fill="url(#${id}warm)"/>`,
  ];
  // 보케(멀리 번진 불빛)
  for (let i = 0; i < Math.round(area * 9 * Math.min(1, density * 1.6)); i++) {
    const r = 1.6 + rnd() * 4.2;
    out.push(`<circle cx="${r1(rnd() * wU)}" cy="${r1(rnd() * gy)}" r="${r1(r)}" fill="url(#${id}${rnd() < 0.7 ? "bk" : "bk2"})" opacity="${r1(0.35 + rnd() * 0.5)}"/>`);
  }
  // 눈: 작은 점 + 사이트 배경과 같은 십자 반짝임. 또렷한 것(점·십자·금빛 별)은 class="tw" — 글자에 겹치면 main이 지운다(clearStars).
  // 바닥 위로 떨어진 점은 그리지 않는다(수열은 그대로 써서 다른 별의 자리는 바뀌지 않게)
  for (let i = 0; i < Math.round(area * 70 * density); i++) {
    const r = 0.14 + rnd() * 0.34, x = rnd() * wU, y = rnd() * (hU - ground * 0.6), o = 0.35 + rnd() * 0.6;
    if (y < gy - 0.4) out.push(`<circle class="tw" cx="${r1(x)}" cy="${r1(y)}" r="${r1(r)}" fill="#fff" opacity="${r1(o)}"/>`);
  }
  for (let i = 0; i < Math.round(area * 14 * density); i++) {
    const x = r1(rnd() * wU), y = r1(rnd() * gy), s = r1(0.5 + rnd() * 0.7), t = r1(s * 0.32);
    out.push(`<path class="tw" d="M${x - s},${y - t / 2}h${2 * s}v${t}h${-2 * s}z M${x - t / 2},${y - s}h${t}v${2 * s}h${-t}z" fill="#fff" opacity="${r1(0.3 + rnd() * 0.45)}"/>`);
  }
  // 금빛 네 갈래 별
  for (let i = 0; i < Math.round(area * 5 * Math.min(1, density * 1.6)); i++) {
    const x = r1(rnd() * wU), y = r1(lightsH + rnd() * (gy - lightsH - 6)), s = r1(0.9 + rnd() * 1.4);
    out.push(`<path class="tw" d="M${x},${y - s}Q${x},${y} ${x + s},${y}Q${x},${y} ${x},${y + s}Q${x},${y} ${x - s},${y}Q${x},${y} ${x},${y - s}z" fill="#ffe6a3" opacity="${r1(0.45 + rnd() * 0.45)}"/>`);
  }
  // 바닥(사용자가 정함 12/6: "바닥에 눈밭인가 좀 어색한데 좀 더 고급지게" — 눈 언덕을 뺐다): 윤이 나는 짙은 무대 바닥.
  // 하늘과 만나는 곳에 금빛 선(가운데가 밝고 양끝은 사라짐), 그 위아래로 번지는 금빛, 캐릭터·트리 아래 은은한 조명(pools),
  // 수평선 가까이 몰린 금가루. 그림자 효과(filter)는 PDF에서 낮은 해상도로 바뀔 수 있어 그러데이션만 쓴다
  if (ground > 0) {
    const lw = r1(Math.max(0.12, ground * 0.02));
    defs.push(
      `<linearGradient id="${id}fl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#22366b"/><stop offset=".4" stop-color="#15234d"/><stop offset="1" stop-color="#0b1431"/></linearGradient>`,
      `<linearGradient id="${id}ln" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#e8b83b" stop-opacity="0"/><stop offset=".14" stop-color="#e8b83b" stop-opacity=".85"/><stop offset=".5" stop-color="#ffe6a3"/><stop offset=".86" stop-color="#e8b83b" stop-opacity=".85"/><stop offset="1" stop-color="#e8b83b" stop-opacity="0"/></linearGradient>`,
      `<linearGradient id="${id}up" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#ffcf73" stop-opacity=".22"/><stop offset="1" stop-color="#ffcf73" stop-opacity="0"/></linearGradient>`,
      `<linearGradient id="${id}dn" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffd98a" stop-opacity=".3"/><stop offset=".35" stop-color="#ffd98a" stop-opacity=".08"/><stop offset="1" stop-color="#ffd98a" stop-opacity="0"/></linearGradient>`,
      `<radialGradient id="${id}pl"><stop offset="0" stop-color="#ffe6ad" stop-opacity=".5"/><stop offset=".45" stop-color="#ffd98a" stop-opacity=".18"/><stop offset="1" stop-color="#ffd98a" stop-opacity="0"/></radialGradient>`,
      `<linearGradient id="${id}bm" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff1cc" stop-opacity="0"/><stop offset="1" stop-color="#fff1cc" stop-opacity=".11"/></linearGradient>`,
    );
    // 위에서 비추는 옅은 조명 줄기(beam이 있는 조명만). 가장자리가 딱 끊기지 않게 폭이 다른 줄기 여섯 겹을 옅게 겹친다
    for (const p of pools.filter((q) => q.beam)) {
      for (let j = 0; j < 6; j++) {
        const k = 0.5 + j * 0.1; // 0.5 ~ 1.0
        out.push(`<path d="M${r1(p.cx - p.rx * 0.22 * k)},0H${r1(p.cx + p.rx * 0.22 * k)}L${r1(p.cx + p.rx * 0.95 * k)},${r1(p.cy)}H${r1(p.cx - p.rx * 0.95 * k)}z" fill="url(#${id}bm)" opacity=".24"/>`);
      }
    }
    out.push(`<rect y="${r1(gy - ground * 0.8)}" width="${wU}" height="${r1(ground * 0.8)}" fill="url(#${id}up)"/>`);
    out.push(`<rect y="${r1(gy)}" width="${wU}" height="${r1(ground)}" fill="url(#${id}fl)"/>`);
    out.push(`<rect y="${r1(gy)}" width="${wU}" height="${r1(ground * 0.6)}" fill="url(#${id}dn)"/>`);
    for (const p of pools) out.push(`<ellipse cx="${r1(p.cx)}" cy="${r1(p.cy)}" rx="${r1(p.rx)}" ry="${r1(p.ry)}" fill="url(#${id}pl)"/>`);
    for (let i = 0; i < Math.round(wU * 0.28); i++) {
      const x = rnd() * wU, y = gy + 0.3 + ground * 0.9 * rnd() ** 2, r = 0.05 + rnd() * 0.13;
      out.push(`<circle cx="${r1(x)}" cy="${r1(y)}" r="${r1(r)}" fill="#ffe6a3" opacity="${r1(0.2 + rnd() * 0.45)}"/>`);
    }
    // 바닥에 떨어진 색종이(사용자가 정함 12/6: 무대 바닥이 "또 이번엔 휑해졌는데" — 반사와 함께 넣었다). 금색·샴페인색이 대부분이고
    // 전구와 같은 빨강·초록이 조금. 앞쪽(아래)일수록 크고, 바닥에 누워 있어 세로로 납작하다
    const cols = ["#e8b83b", "#ffe6a3", "#f3c95a", "#fff1cc", "#e8b83b", "#ffd97a", "#ff6f61", "#e8b83b", "#5fcf8f", "#ffe6a3"];
    for (let i = 0; i < Math.round(wU * confetti); i++) {
      const d = rnd(), x = rnd() * wU, y = gy + 0.9 + d * (ground - 1.8), s = paper * (0.32 + d * 0.62 + rnd() * 0.28);
      const c = cols[Math.floor(rnd() * cols.length)], a = Math.round(rnd() * 180 - 90), o = r1(0.55 + rnd() * 0.4);
      const w = r1(s * (rnd() < 0.3 ? 0.62 : 1)), h = r1(s * (0.32 + d * 0.18));
      out.push(`<rect x="${r1(x - w / 2)}" y="${r1(y - h / 2)}" width="${w}" height="${h}" fill="${c}" opacity="${o}" transform="rotate(${Math.round(a / 4)} ${r1(x)} ${r1(y)})"/>`);
    }
    // 색종이 사이에 반짝이는 금빛 별 몇 개
    for (let i = 0; i < Math.round(wU * confetti * 0.04); i++) {
      const x = r1(rnd() * wU), y = r1(gy + 2 + rnd() * (ground - 3.5)), k = r1(paper * (0.7 + rnd() * 0.8));
      out.push(`<path d="M${x},${r1(y - k)}Q${x},${y} ${r1(x + k)},${y}Q${x},${y} ${x},${r1(y + k)}Q${x},${y} ${r1(x - k)},${y}Q${x},${y} ${x},${r1(y - k)}z" fill="#fff1cc" opacity="${r1(0.6 + rnd() * 0.35)}"/>`);
    }
    // 금빛 선 두 줄(번짐 + 또렷한 선, 그 아래 가는 선 하나 더)
    out.push(`<rect y="${r1(gy - lw * 2)}" width="${wU}" height="${r1(lw * 4)}" fill="url(#${id}ln)" opacity=".22"/>`);
    out.push(`<rect y="${r1(gy - lw / 2)}" width="${wU}" height="${lw}" fill="url(#${id}ln)"/>`);
    out.push(`<rect y="${r1(gy + lw * 3)}" width="${wU}" height="${r1(lw * 0.45)}" fill="url(#${id}ln)" opacity=".5"/>`);
  }
  out.push(`<rect width="${wU}" height="${hU}" fill="url(#${id}vig)"/>`);
  if (lights) {
    // 전구 줄: 늘어진 줄마다 전구 다섯 개
    const n = Math.max(2, Math.round(wU / swag)), sw = wU / n, y0 = 0.6;
    const wires = [], lamps = [];
    let k = 0;
    for (let i = 0; i < n; i++) {
      const x0 = i * sw, cx = x0 + sw / 2, x1 = x0 + sw;
      wires.push(`M${r1(x0)},${y0}Q${r1(cx)},${r1(y0 + lightsH * 2)} ${r1(x1)},${y0}`);
      for (let j = 1; j <= 5; j++) {
        const t = j / 6, a = (1 - t) * (1 - t), b = 2 * (1 - t) * t, c = t * t;
        const x = r1(a * x0 + b * cx + c * x1), y = r1(a * y0 + b * (y0 + lightsH * 2) + c * y0);
        const ci = k++ % bulbs.length;
        lamps.push(`<g transform="translate(${x},${y}) scale(${bulb})"><circle cy="1.9" r="4.2" fill="url(#${id}g${ci})"/><rect x="-.42" y="-.1" width=".84" height=".95" rx=".15" fill="#0a1022"/><ellipse cy="2.05" rx=".95" ry="1.4" fill="${bulbs[ci]}"/><ellipse cx="-.3" cy="1.6" rx=".22" ry=".42" fill="#fff" opacity=".75"/></g>`);
      }
    }
    out.push(`<path d="${wires.join("")}" fill="none" stroke="#0a1022" stroke-width="${r1(0.32 * bulb)}"/>`, ...lamps);
  }
  return `<svg class="scene" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${wU} ${hU}" preserveAspectRatio="none"><defs>${defs.join("")}</defs>${out.join("")}</svg>`;
}

// 캐릭터 네 명(LINEUP 순서·기울기·올림). translateY의 %는 여백을 더한 그림 키에 대한 값이라 캐릭터 키 기준으로 바꿔 적는다
const castHtml = (art) => `<span class="cast">${LINEUP.order.map((n, i) =>
  `<img class="leader" src="${art.leaders[n - 1]}" alt="" style="transform: translateY(${r1(-LINEUP.lift[i] / (1 + 2 * STICKER.pad))}%) rotate(${LINEUP.tilt[i]}deg)">`).join("")}</span>`;

// 사이트 로그인 화면의 주인공 줄: 트리 · 캐릭터 네 명 · 선물. 크기는 CSS 변수 --ch(캐릭터 키)로 정한다
const lineupHtml = (art) => `
  <img class="tree" src="${art.tree}" alt="">
  ${castHtml(art)}
  <span class="gifts"><img class="gift-a" src="${art.giftRed}" alt=""><img class="gift-b" src="${art.giftGreen}" alt=""></span>`;
// 현수막 왼쪽: 트리와 선물 두 개
const treeGiftsHtml = (art) => `<img class="tree" src="${art.tree}" alt=""><span class="gifts"><img class="gift-a" src="${art.giftRed}" alt=""><img class="gift-b" src="${art.giftGreen}" alt=""></span>`;

// 바닥에 비친 모습(사용자가 정함 12/6: 무대 바닥이 "또 이번엔 휑해졌는데" — 반사와 색종이를 넣었다). 같은 줄을 하나 더 그려
// 발끝 선(줄 상자의 아래 변)을 축으로 뒤집고, 발끝에서 --fade만큼 내려가며 사라지게 한다. mask-image는 크롬 PDF에서도
// 원본 그림 + 부드러운 마스크로 남는다(12/6 확인, 통째로 낮은 해상도 그림이 되지 않음). 줄 상자 밖(발끝 아래의 그림자·흰 테두리)은
// 마스크 칠 영역 밖이라 비치지 않는다
const MIRROR_CSS = `
  .mirror { transform: scaleY(-1); transform-origin: 50% 100%; opacity: .3;
    -webkit-mask-image: linear-gradient(to top, #000, rgba(0, 0, 0, .45) calc(var(--fade) * .4), transparent var(--fade));
    mask-image: linear-gradient(to top, #000, rgba(0, 0, 0, .45) calc(var(--fade) * .4), transparent var(--fade)); }
`;

// 글자 폭 어림(Galmuri11 굵게: 한글 1em, 영문·숫자 약 0.62em, 띄어쓰기 0.42em). 어림이 실제보다 2%쯤 좁을 때가 있어
// (12/6 실측: "2026 Foundry 분석기술팀 S1 FA PJT" 어림 18.26em, 실제 18.58em) 4%를 더해 넘치지 않게 한다
const emOf = (s) => 1.04 * [...s].reduce((n, c) => n + (/[가-힣]/.test(c) ? 1 : c === " " ? 0.42 : 0.62), 0);
const l1Em = (s) => emOf(s) + 0.02 * [...s].length; // 제목 첫 줄은 자간 .02em(TITLE_CSS)까지
// 둘째 줄을 가운데에 가장 가까운 띄어쓰기에서 나눈다(엽서용). 띄어쓰기가 없으면 그대로
function splitMiddle(s) {
  const sp = [...s.matchAll(/ /g)].map((m) => m.index);
  if (!sp.length) return [s];
  const at = sp.reduce((a, b) => (Math.abs(b - s.length / 2) < Math.abs(a - s.length / 2) ? b : a));
  return [s.slice(0, at), s.slice(at + 1)];
}

// 캐릭터 그림(흰 테두리·여백 포함)의 크기. 바깥 여백을 빼서 자리는 캐릭터 크기만큼, 기울기는 발끝 가운데를 축으로
const LEADER_CSS = `
  .cast { display: flex; align-items: flex-end; flex: none; gap: var(--castgap, 1mm); }
  .leader { height: calc(var(--ch) * ${r1(1 + 2 * STICKER.pad)}); margin: calc(var(--ch) * ${-STICKER.pad}); transform-origin: 50% ${r1((100 * (1 + STICKER.pad)) / (1 + 2 * STICKER.pad))}%; }
`;

// 제목 묶음(작은 머리글 · 제목 두 줄 · 금색 띠 · 빨간 리본)의 공통 모양. 크기는 --t(둘째 줄 글자 크기)에 비례
const TITLE_CSS = `
  .kicker { font-size: calc(var(--t) * .2); color: var(--goldl); letter-spacing: .28em; display: flex; align-items: center; gap: calc(var(--t) * .16); white-space: nowrap; }
  .kicker::before, .kicker::after { content: ""; width: calc(var(--t) * .9); height: calc(var(--t) * .012); min-height: .2mm; background: linear-gradient(90deg, transparent, var(--gold)); }
  .kicker::after { transform: scaleX(-1); }
  /* 두 줄을 세로로 쌓는다(인라인으로 두면 작은 첫 줄도 큰 글자의 줄 높이를 차지한다) */
  .title { position: relative; display: flex; flex-direction: column; align-items: center; font-size: var(--t); line-height: 1.08; font-weight: 700; color: var(--cream); white-space: nowrap; text-align: center; }
  .title .l1, .title em { text-shadow: 0 .05em 0 #050a1c; }
  .title .l1 { position: relative; font-size: var(--l1, .5em); letter-spacing: .02em; margin-bottom: .14em; }
  .title .hat { position: absolute; left: -.5em; top: -.62em; width: 1.04em; transform: rotate(-22deg); }
  .title em { display: block; font-style: normal; color: var(--gold); }
  .pill { display: inline-block; font-size: calc(var(--t) * .29); font-weight: 700; color: var(--ink); background: linear-gradient(180deg, #ffe08a, #e8b83b); border: calc(var(--t) * .028) solid var(--ink);
    border-radius: 999px; padding: calc(var(--t) * .07) calc(var(--t) * .34); white-space: nowrap; box-shadow: 0 calc(var(--t) * .04) 0 rgba(5, 10, 28, .55); }
  .ribbon { display: inline-block; font-size: calc(var(--t) * .2); letter-spacing: .12em; color: #fff; background: var(--red); padding: calc(var(--t) * .055) calc(var(--t) * .5); white-space: nowrap;
    border-top: calc(var(--t) * .024) solid var(--ink); border-bottom: calc(var(--t) * .024) solid var(--ink);
    clip-path: polygon(0 0, 100% 0, calc(100% - var(--t) * .16) 50%, 100% 100%, 0 100%, calc(var(--t) * .16) 50%); }
`;

// ── 현수막 ──────────────────────────────────────────────────────────────────
// 세로를 100u로 놓고 그린다. 가로가 짧으면 제목 글자를 가운데 자리에 맞게 줄인다
export function bannerHtml({ w = 3000, h = 700, art, fontDir, ev = EVENT }) {
  const u = h / 100, wU = w / u;
  const ch = 60; // 캐릭터 키(u)
  const castGap = 5; // 캐릭터 사이(기울여도 흰 테두리끼리 붙지 않게, 시안과 같은 키의 약 8%)
  const L1 = 0.5; // 제목 첫 줄 크기(둘째 줄 대비, TITLE_CSS의 --l1 기본값과 같다)
  const sideL = ch * 0.92 * (19 / 22) + 1.8 + ch * (0.3 + 0.24) * (14 / 12) + 0.8; // 트리 + 선물 두 개
  const sideR = 4 * ch * (160 / 576) + 3 * castGap + 2; // 캐릭터 네 명 + 오른쪽 2u(흰 테두리·기울기도 가장자리 6.5u 밖에)
  const center = wU - sideL - sideR - 2 * 7 - 2 * 5; // 양쪽 여백 7u, 사이 5u
  // 제목 두 줄이 가운데 자리 폭에, 머리글·금색 띠·리본까지 세로(100 − 위 13 − 아래 7.5 − 8u)에 들어가는 가장 큰 크기.
  // 세로 3.6t = 머리글 .27 + 제목 두 줄 1.69 + 금색 띠 .58 + 리본 .42 + 사이 .2×3(12/6 실측 3.56t)
  const t = Math.max(9, Math.min(21, center / emOf(ev.title[1]), center / (l1Em(ev.title[0]) * L1), (100 - 13 - 7.5 - 8) / 3.6));
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8">${fontCss(fontDir)}
<style>
  @page { size: ${w}mm ${h}mm; margin: 0; }
  ${BASE_CSS}
  html, body { width: ${w}mm; height: ${h}mm; }
  .wrap { zoom: var(--zoom, 1); }
  .banner { --u: ${u}mm; --t: calc(var(--u) * ${r1(t)}); --ch: calc(var(--u) * ${ch}); --castgap: calc(var(--u) * ${castGap}); position: relative; width: ${w}mm; height: ${h}mm; overflow: hidden; color: #fff; }
  .scene { position: absolute; inset: 0; width: 100%; height: 100%; }
  .row { position: absolute; left: calc(var(--u) * 7); right: calc(var(--u) * 7); top: 0; bottom: calc(var(--u) * 8); display: flex; align-items: flex-end; justify-content: space-between; gap: calc(var(--u) * 5); }
  .side { display: flex; align-items: flex-end; flex: none; gap: calc(var(--u) * 1.2); }
  .side.cast-side { margin-right: calc(var(--u) * 2); }
  .tree { height: calc(var(--ch) * .92); }
  .gifts { display: flex; align-items: flex-end; gap: calc(var(--u) * .8); margin-left: calc(var(--u) * .6); }
  .gift-a { height: calc(var(--ch) * .3); } .gift-b { height: calc(var(--ch) * .24); }
  .center { flex: 1; min-width: 0; align-self: stretch; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: calc(var(--t) * .2); padding-top: calc(var(--u) * 13); padding-bottom: calc(var(--u) * 7.5); }
  .mirror { --fade: calc(var(--u) * 7.5); }
  ${LEADER_CSS}
  ${TITLE_CSS}
  ${MIRROR_CSS}
</style></head><body><div class="wrap"><div class="banner">
  ${sceneSvg({ wU: r1(wU), hU: 100, seed: 11, lightsH: 5.5, ground: 13, swag: 40, bulb: 1.15, confetti: 0.8, paper: 1.8, pools: [
    { cx: 7 + sideL / 2, cy: 92.5, rx: sideL / 2 + 10, ry: 5.5, beam: true }, // 트리·선물 아래
    { cx: wU / 2, cy: 91, rx: center / 2, ry: 5 }, // 가운데(글 아래)
    { cx: wU - 9 - (sideR - 2) / 2, cy: 92.5, rx: (sideR - 2) / 2 + 10, ry: 5.5, beam: true }, // 캐릭터 아래
  ] })}
  <div class="row mirror" aria-hidden="true">
    <div class="side">${treeGiftsHtml(art)}</div>
    <div class="center"></div>
    <div class="side cast-side">${castHtml(art)}</div>
  </div>
  <div class="row">
    <div class="side">${treeGiftsHtml(art)}</div>
    <div class="center">
      <p class="kicker">${esc(ev.kicker)}</p>
      <h1 class="title"><span class="l1"><img class="hat" src="${art.hat}" alt="">${esc(ev.title[0])}</span><em>${esc(ev.title[1])}</em></h1>
      <p class="pill">${esc(ev.subtitle)}</p>
      <p class="ribbon">${esc(ev.ribbon)}</p>
    </div>
    <div class="side cast-side">${castHtml(art)}</div>
  </div>
</div></div></body></html>`;
}

// ── 엽서(100×148mm 세로, 앞·뒤) ──────────────────────────────────────────────
export const CARD = { w: 100, h: 148 };
function cardCss(b) {
  const W = CARD.w + 2 * b, H = CARD.h + 2 * b;
  return `
  ${BASE_CSS}
  .card { position: relative; width: ${W}mm; height: ${H}mm; overflow: hidden; }
  .safe { position: absolute; left: ${b}mm; top: ${b}mm; width: ${CARD.w}mm; height: ${CARD.h}mm; }
  /* 앞면 */
  .front { color: #fff; --t: 15mm; --l1: 4.4mm; --ch: 39mm; --castgap: 3.1mm; }
  .front .scene { position: absolute; inset: 0; width: 100%; height: 100%; }
  .front .head { position: absolute; left: 0; right: 0; top: 22mm; display: flex; flex-direction: column; align-items: center; gap: 2.8mm; text-align: center; }
  .front .kicker { font-size: 6.6pt; } .front .kicker::before, .front .kicker::after { width: 9mm; }
  .front .title { line-height: 1.04; }
  .front .title .l1 { margin-bottom: 1.6mm; }
  .front .title .hat { left: -.74em; top: -.86em; width: 1.34em; }
  .front .pill { font-size: 10.6pt; padding: 1.2mm 4.8mm; border-width: .45mm; margin-top: 1.6mm; }
  .front .ribbon { font-size: 6.4pt; padding: .9mm 6mm; border-width: .35mm; }
  .front .when { font-size: 8.6pt; color: var(--goldl); letter-spacing: .08em; }
  .front .lineup { position: absolute; left: 0; right: 0; bottom: 7.5mm; display: flex; align-items: flex-end; justify-content: center; gap: .9mm; }
  .front .tree { height: 29mm; margin-right: -2mm; }
  .front .gifts { display: flex; align-items: flex-end; gap: .5mm; margin-left: -1mm; }
  .front .gift-a { height: 8.2mm; } .front .gift-b { height: 6.4mm; }
  .front .mirror { --fade: 6.6mm; }
  ${LEADER_CSS}
  ${TITLE_CSS}
  ${MIRROR_CSS}
  /* 뒷면(사용자가 정함 12/6: "엽서 뒷면 너무 허접한디" — 앞면과 같은 밤하늘·금색으로 다시. "내 마니또에게 한마디" 칸은 뺐다).
     금색 두 줄 테두리, 머리글·제목·날짜, 금색 선으로 이은 순서, 아래에 사이트 QR과 휴대폰 안내 */
  .back { color: var(--cream); --t: 15mm; }
  .back .scene { position: absolute; inset: 0; width: 100%; height: 100%; }
  .back .frame { position: absolute; inset: 4.2mm; border: .3mm solid rgba(232, 184, 59, .9); border-radius: 1.4mm; }
  .back .frame::after { content: ""; position: absolute; inset: .9mm; border: .12mm solid rgba(232, 184, 59, .5); border-radius: .8mm; }
  .back .in { position: absolute; inset: 11mm 10.5mm 9.5mm; display: flex; flex-direction: column; }
  .back .top { display: flex; flex-direction: column; align-items: center; text-align: center; }
  .back .kicker { font-size: 6.4pt; gap: 2.2mm; } .back .kicker::before, .back .kicker::after { width: 8mm; }
  .back .kicker img { height: 3mm; margin-right: -1mm; }
  .back h2 { margin-top: 2.6mm; font-size: 18pt; letter-spacing: .04em; text-shadow: 0 .05em 0 #050a1c; }
  .back h2 em { font-style: normal; color: var(--gold); }
  .back .date { margin-top: 1.6mm; font-size: 7pt; letter-spacing: .16em; color: var(--goldl); }
  .back .orn { display: flex; align-items: center; gap: 1.8mm; width: 46mm; margin-top: 3.4mm; }
  .back .orn::before, .back .orn::after { content: ""; flex: 1; height: .2mm; background: linear-gradient(90deg, transparent, var(--gold)); }
  .back .orn::after { transform: scaleX(-1); }
  .back .orn img { height: 2.4mm; }
  ol.program { list-style: none; position: relative; margin: auto; display: grid; gap: 3.6mm; padding-right: 3mm; }
  ol.program::before { content: ""; position: absolute; left: calc(2.95mm - .1mm); top: 3mm; bottom: 3mm; width: .2mm; background: linear-gradient(rgba(232, 184, 59, .9), rgba(232, 184, 59, .3)); }
  ol.program li { position: relative; display: grid; grid-template-columns: 5.9mm 1fr; gap: 3.2mm; align-items: center; }
  ol.program .no { width: 5.9mm; height: 5.9mm; border-radius: 50%; background: #0c1430; border: .3mm solid var(--gold); color: var(--goldl); display: flex; align-items: center; justify-content: center; font-size: 7pt; font-weight: 700; }
  ol.program b { display: block; font-size: 9.6pt; } ol.program b .tm { color: var(--gold); margin-right: 1.4mm; }
  ol.program .d { display: block; margin-top: .6mm; font-size: 6.6pt; color: #aeb9da; line-height: 1.4; }
  .phone { display: flex; gap: 3.4mm; align-items: center; padding: 2.8mm 3.2mm; border: .2mm solid rgba(232, 184, 59, .6); border-radius: 1.8mm; background: rgba(6, 11, 30, .6); }
  .phone .qr { flex: none; width: 21mm; height: 21mm; padding: 1.9mm; background: #fff; border-radius: 1mm; }
  .phone .qr svg { display: block; width: 100%; height: 100%; }
  .phone h3 { font-size: 8.6pt; color: var(--gold); }
  .phone p { margin-top: 1mm; font-size: 6.5pt; line-height: 1.5; color: #d6dcef; }
  .phone .url { display: block; margin-top: 1.3mm; font-size: 6.5pt; color: var(--goldl); letter-spacing: .03em; }
  .back .foot { margin-top: 3.4mm; display: flex; align-items: flex-end; justify-content: center; gap: 2mm; font-size: 5.6pt; letter-spacing: .16em; color: rgba(255, 230, 163, .85); }
  .back .foot img { height: 4mm; }
  `;
}

function cardFront({ art, ev, b }) {
  const when = [ev.date, ev.time, ev.place].filter(Boolean).join(" · ");
  // 제목 크기: 첫 줄은 한 줄로 80mm 안에(산타 모자가 왼쪽으로 3mm쯤 나온다), 둘째 줄은 띄어쓰기에서 나눠 긴 쪽이 80mm 안에(카드 폭 100mm)
  const big = splitMiddle(ev.title[1]);
  const t = Math.min(15, 80 / Math.max(...big.map(emOf))), l1 = Math.min(6, 80 / l1Em(ev.title[0]));
  return `<section class="card front" style="--t: ${r1(t)}mm; --l1: ${r1(l1)}mm">
  ${sceneSvg({ wU: CARD.w + 2 * b, hU: CARD.h + 2 * b, seed: 5, lightsH: 3.2, ground: 13 + b, swag: 26, bulb: 0.72, confetti: 1.3,
    pools: [{ cx: CARD.w / 2 + b, cy: CARD.h - 7.5 + b, rx: 46, ry: 6.5 }] })}
  <div class="safe">
    <div class="lineup mirror" aria-hidden="true">${lineupHtml(art)}</div>
    <div class="head">
      <p class="kicker">${esc(ev.kicker)}</p>
      <h1 class="title"><span class="l1"><img class="hat" src="${art.hat}" alt="">${esc(ev.title[0])}</span><em>${big.map(esc).join("<br>")}</em></h1>
      <p class="pill">${esc(ev.subtitle)}</p>
      <p class="ribbon">${esc(ev.ribbon)}</p>
      ${ev.time || ev.place ? `<p class="when">${esc(when)}</p>` : ""}
    </div>
    <div class="lineup">${lineupHtml(art)}</div>
  </div>
</section>`;
}

function cardBack({ art, ev, b, qr, url }) {
  const when = [ev.date, ev.time, ev.place].filter(Boolean).join(" · ");
  const shown = url.replace(/^https?:\/\//, "").replace(/\/$/, ""); // 엽서에 적는 주소는 짧게
  return `<section class="card back">
  ${sceneSvg({ wU: CARD.w + 2 * b, hU: CARD.h + 2 * b, seed: 9, lightsH: 0, ground: 0, lights: false, density: 0.35 })}
  <div class="safe">
    <div class="frame"></div>
    <div class="in">
      <div class="top">
        <p class="kicker"><img src="${art.hat}" alt="">S1FA MANITO</p>
        <h2>오늘의 <em>순서</em></h2>
        <p class="date">${esc(when)}</p>
        <div class="orn"><img src="${art.holly}" alt=""></div>
      </div>
      <ol class="program">${ev.program.map((p, i) => `
        <li><span class="no">${i + 1}</span><span><b>${p.time ? `<span class="tm">${esc(p.time)}</span>` : ""}${esc(p.title)}</b><span class="d">${esc(p.desc)}</span></span></li>`).join("")}
      </ol>
      ${ev.phone || url ? `<div class="phone">${qr ? `<span class="qr">${qr}</span>` : ""}<div>${ev.phoneTitle ? `<h3>${esc(ev.phoneTitle)}</h3>` : ""}${ev.phone ? `<p>${esc(ev.phone)}</p>` : ""}${url ? `<span class="url">${esc(shown)}</span>` : ""}</div></div>` : ""}
      <p class="foot"><img src="${art.giftRed}" alt="">${esc(ev.ribbon)}<img src="${art.giftGreen}" alt=""></p>
    </div>
  </div></section>`;
}

// layout: "card"(재단 크기 2쪽) | "bleed"(사방 여백을 더한 작업 크기 2쪽) | "a4"(A4에 4장씩 2쪽)
export function postcardHtml({ art, fontDir, ev = EVENT, qr = null, url = ev.url || "", layout = "card", bleed = 2 }) {
  const b = layout === "bleed" ? bleed : 0;
  const pages = [cardFront({ art, ev, b }), cardBack({ art, ev, b, qr, url })];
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
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8">${fontCss(fontDir)}<style>${cardCss(b)}${pageCss}</style></head><body>${body}</body></html>`;
}

// ── 픽셀 그림을 크게 다시 그리기(인쇄해도 픽셀이 뭉개지지 않게) ─────────────────
async function pixelArt(browser) {
  const page = await browser.newPage();
  const draw = async (file, scale) => {
    const uri = dataUri(file, file.endsWith(".svg") ? "image/svg+xml" : "image/png");
    await page.setContent(`<html><body style="margin:0;background:transparent"><img id="i" src="${uri}" style="image-rendering:pixelated;display:block"></body></html>`);
    await page.waitForFunction(() => document.getElementById("i").complete);
    await page.evaluate((k) => { const i = document.getElementById("i"); i.style.width = `${i.naturalWidth * k}px`; i.style.height = `${i.naturalHeight * k}px`; }, scale);
    const buf = await page.locator("#i").screenshot({ omitBackground: true });
    return `data:image/png;base64,${buf.toString("base64")}`;
  };
  // 캐릭터: 흰 스티커 테두리(부풀린 뒤 모서리를 둥글게)와 옅은 그림자를 그려 넣고, 둘레에 STICKER.pad만큼 투명한 여백을 둔다.
  // 그림자는 시안과 같은 값(캐릭터 키의 1/35만큼 아래, 흐림 1/70, 짙은 남색 50%)
  const sticker = async (file, scale) => {
    await page.setContent(`<html><body style="margin:0;background:transparent"><div id="w" style="display:inline-block"><img id="i" src="${dataUri(file, "image/png")}" style="image-rendering:pixelated;display:block"></div></body></html>`);
    await page.waitForFunction(() => document.getElementById("i").complete);
    await page.evaluate(({ k, line, pad }) => {
      const i = document.getElementById("i");
      const W = i.naturalWidth * k, H = i.naturalHeight * k, R = H * line, P = Math.round(H * pad);
      document.body.insertAdjacentHTML("afterbegin", `<svg width="0" height="0" style="position:absolute"><filter id="st" x="-40%" y="-15%" width="180%" height="135%" color-interpolation-filters="sRGB">
        <feMorphology in="SourceAlpha" operator="dilate" radius="${R}" result="d"/>
        <feGaussianBlur in="d" stdDeviation="${R / 4}" result="db"/>
        <feComponentTransfer in="db" result="m"><feFuncA type="linear" slope="12" intercept="-5.5"/></feComponentTransfer>
        <feFlood flood-color="#ffffff" result="wf"/><feComposite in="wf" in2="m" operator="in" result="white"/>
        <feGaussianBlur in="m" stdDeviation="${R * 0.86}" result="sb"/><feOffset in="sb" dy="${R * 1.71}" result="so"/>
        <feFlood flood-color="#000828" flood-opacity=".5" result="sf"/><feComposite in="sf" in2="so" operator="in" result="shadow"/>
        <feMerge><feMergeNode in="shadow"/><feMergeNode in="white"/><feMergeNode in="SourceGraphic"/></feMerge></filter></svg>`);
      Object.assign(i.style, { width: `${W}px`, height: `${H}px`, filter: "url(#st)" });
      document.getElementById("w").style.padding = `${P}px`;
    }, { k: scale, line: STICKER.line, pad: STICKER.pad });
    const buf = await page.locator("#w").screenshot({ omitBackground: true });
    return `data:image/png;base64,${buf.toString("base64")}`;
  };
  const x = (n) => path.join(ROOT, "src/assets/xmas", n);
  const art = {
    tree: await draw(x("tree.svg"), 40),
    giftRed: await draw(x("gift-red.svg"), 40),
    giftGreen: await draw(x("gift-green.svg"), 40),
    holly: await draw(x("holly.svg"), 30),
    hat: await draw(x("hat.svg"), 30),
    bow: await draw(x("bow.svg"), 30),
    leaders: [],
  };
  for (const n of [1, 2, 3, 4]) art.leaders.push(await sticker(x(`leader${n}.png`), 5)); // 번호 순서(놓는 순서는 LINEUP)
  await page.close();
  return art;
}

// 사이트 QR(벡터 SVG — 인쇄해도 흐려지지 않게). 짙은 남색 칸, 둘레 여백은 흰 바탕(.phone .qr 안쪽 여백)이 맡는다
async function qrFor(url) {
  if (!url) return null;
  try {
    const QR = createRequire(import.meta.url)("qrcode");
    return await QR.toString(url, { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: "#0d1531", light: "#ffffff" } });
  } catch {
    console.warn("  주의: QR 코드를 넣으려면 qrcode 패키지가 필요해요: npm i --no-save qrcode (지금은 주소 글자만 넣어요)");
    return null;
  }
}

// 배경의 또렷한 별(점·십자·금빛 별, sceneSvg의 class="tw")이 글자에 겹치면 글자가 지저분해 보인다
// (12/6: 제목을 두 줄로 바꾼 뒤 엽서의 "2026."이 "2026:"처럼 보였다). 글자 줄마다의 상자를 글자 크기의 30%
// (큰 제목은 4%)만큼 넓혀 거기 걸리는 별을 지운다. 띠·리본은 바탕이 불투명해서 뺀다. 엽서 뒷면의 QR 칸(반투명 바탕)은
// 칸 전체에서 지운다. 페이지 안에서 돌린다(지운 개수를 돌려줌)
function clearStars() {
  const boxes = [];
  const add = (r, m) => { if (r.width && r.height) boxes.push([r.left - m, r.top - m, r.right + m, r.bottom + m]); };
  for (const el of document.querySelectorAll(".kicker, .title .l1, .title em, .when, .back h2, .back .date, ol.program li, .back .foot")) {
    const m = parseFloat(getComputedStyle(el).fontSize) * (el.matches(".title em") ? 0.04 : 0.3);
    const range = document.createRange();
    range.selectNodeContents(el);
    for (const r of range.getClientRects()) add(r, m);
  }
  for (const el of document.querySelectorAll(".phone")) add(el.getBoundingClientRect(), 0);
  let n = 0;
  for (const s of [...document.querySelectorAll(".scene .tw")]) {
    const r = s.getBoundingClientRect();
    if (boxes.some(([l, t, rr, b]) => r.right > l && r.left < rr && r.bottom > t && r.top < b)) { s.remove(); n++; }
  }
  return n;
}

// 페이지를 열고 글꼴을 기다린 뒤 글자에 겹친 별을 지운다(PDF·그림 파일은 이 뒤에 찍는다. 결과 폴더의 .html은 중간 파일이라 별이 남아 있다)
async function openPage(page, file) {
  await page.goto(pathToFileURL(file).href);
  await page.evaluate(() => document.fonts.ready);
  return page.evaluate(clearStars);
}

async function main() {
  const o = args(process.argv.slice(2));
  if (!o.out) {
    console.error("쓰는 법: node tools/print/print.mjs --out <폴더> [--font-dir <글꼴 폴더>] [--banner 3000x700] [--url <사이트 주소>] [--bleed 2]");
    process.exit(1);
  }
  const [w, h] = String(o.banner).split("x").map(Number);
  if (!(w > 0 && h > 0)) throw new Error("--banner는 가로x세로(mm)로 적어 주세요. 예: 3000x700");
  fs.mkdirSync(o.out, { recursive: true });
  const { chromium } = createRequire(import.meta.url)("playwright");
  const browser = await chromium.launch();
  try {
    const art = await pixelArt(browser);
    const page = await browser.newPage();
    // 현수막: 실제 크기 PDF + 그림 파일(실제 크기 약 96dpi, 가로 12000px까지) + 줄인 미리 보기
    const bHtml = path.join(o.out, "banner.html");
    fs.writeFileSync(bHtml, bannerHtml({ w, h, art, fontDir: o.fontDir }));
    const cleared = { banner: await openPage(page, bHtml) };
    // 제목이 가운데 자리를 넘치면 알려 준다(글자 폭은 어림으로 정해서)
    const bOver = await page.evaluate(() => {
      const c = document.querySelector(".row:not(.mirror) .center"), r = c.getBoundingClientRect(), cs = getComputedStyle(c);
      const wide = [...c.querySelectorAll(".kicker, .title .l1, .title em, .pill, .ribbon")].some((e) => { const b = e.getBoundingClientRect(); return b.left < r.left - 1 || b.right > r.right + 1; });
      // 위 여백(전구 줄 자리)이나 아래 여백(바닥)으로 들어갔는지
      const top = c.firstElementChild.getBoundingClientRect().top, bottom = c.lastElementChild.getBoundingClientRect().bottom;
      return { wide, tall: Math.max(r.top + parseFloat(cs.paddingTop) - top, bottom - (r.bottom - parseFloat(cs.paddingBottom))) };
    });
    if (bOver.wide) console.warn("  주의: 현수막 제목이 가운데 자리보다 넓어요(캐릭터·트리와 겹칠 수 있어요). 글을 줄여 주세요.");
    if (bOver.tall > 1) console.warn(`  주의: 현수막 가운데 글이 세로로 넘쳐 전구 줄이나 바닥에 닿아요(${Math.round(bOver.tall)}px).`);
    const bPdf = path.join(o.out, `banner-${w}x${h}.pdf`);
    await page.pdf({ path: bPdf, width: `${w}mm`, height: `${h}mm`, printBackground: true, pageRanges: "1" });
    const fullPx = w * 96 / 25.4;
    for (const [file, px] of [[`banner-${w}x${h}.png`, Math.min(12000, Math.round(fullPx))], ["banner-preview.png", 2400]]) {
      await page.setViewportSize({ width: px, height: Math.ceil(px * h / w) });
      await page.evaluate((z) => document.documentElement.style.setProperty("--zoom", String(z)), px / fullPx);
      await page.screenshot({ path: path.join(o.out, file) });
    }
    // 엽서
    const url = o.url || EVENT.url || "";
    const qr = await qrFor(url);
    const files = { card: `postcard-${CARD.w}x${CARD.h}.pdf`, bleed: "postcard-bleed.pdf", a4: "postcard-a4-4up.pdf" };
    for (const layout of Object.keys(files)) {
      if (layout === "bleed" && !(o.bleed > 0)) continue;
      const file = path.join(o.out, `postcard-${layout}.html`);
      fs.writeFileSync(file, postcardHtml({ art, fontDir: o.fontDir, qr, url, layout, bleed: o.bleed }));
      cleared[layout] = await openPage(page, file);
      await page.pdf({ path: path.join(o.out, files[layout]), preferCSSPageSize: true, printBackground: true });
    }
    // 엽서 미리 보기(한 쪽씩, 3배)
    const p2 = await browser.newPage({ viewport: { width: 400, height: 600 }, deviceScaleFactor: 3 });
    await openPage(p2, path.join(o.out, "postcard-card.html"));
    const cards = p2.locator("section.card");
    await cards.nth(0).screenshot({ path: path.join(o.out, "postcard-front.png") });
    await cards.nth(1).screenshot({ path: path.join(o.out, "postcard-back.png") });
    // 글이 칸을 넘치면 알려 준다
    const over = await p2.evaluate(() => {
      const box = document.querySelector(".back .in");
      const head = document.querySelector(".front .head").getBoundingClientRect(), line = document.querySelector(".front .lineup:not(.mirror)").getBoundingClientRect();
      const safe = document.querySelector(".front .safe").getBoundingClientRect(), mm = 96 / 25.4;
      const out = (sel, m) => [...document.querySelectorAll(sel)].some((e) => { const b = e.getBoundingClientRect(); return b.left < safe.left + m * mm || b.right > safe.right - m * mm; });
      // 뒷면: 가운데의 순서가 위(제목)·아래(QR 칸)에 2mm보다 가까이 붙었는지
      const r = (sel) => document.querySelector(sel)?.getBoundingClientRect();
      const top = r(".back .top"), prog = r(".back ol.program"), low = r(".back .phone") || r(".back .foot");
      const tight = Math.min(prog.top - top.bottom, low.top - prog.bottom) < 2 * mm;
      return { back: box.scrollHeight - box.clientHeight, tight, front: head.bottom - line.top, wide: out(".front .title .l1, .front .title em, .front .pill, .front .ribbon", 3), lineup: out(".front .lineup:not(.mirror) > *", 1.5) };
    });
    if (over.back > 1) console.warn(`  주의: 엽서 뒷면 글이 칸을 넘쳐요(${over.back}px). 순서나 글을 줄여 주세요.`);
    else if (over.tight) console.warn("  주의: 엽서 뒷면 순서가 제목이나 QR 칸에 너무 붙어요. 순서나 글을 줄여 주세요.");
    if (over.front > 0) console.warn(`  주의: 엽서 앞면 글이 캐릭터와 겹쳐요(${Math.round(over.front)}px). 글을 줄여 주세요.`);
    if (over.wide) console.warn("  주의: 엽서 앞면 제목이 가장자리(3mm)에 너무 가까워요. 글을 줄여 주세요.");
    if (over.lineup) console.warn("  주의: 엽서 앞면 캐릭터 줄이 가장자리(1.5mm)에 너무 가까워요.");
    if (process.env.PRINT_DEBUG) console.log("  글자에 겹쳐 지운 별:", JSON.stringify(cleared));
    console.log(`  현수막: ${bPdf} (${w}×${h}mm) + 같은 이름 .png\n  엽서: ${Object.values(files).map((f) => path.join(o.out, f)).join(", ")}\n  미리 보기: banner-preview.png, postcard-front.png, postcard-back.png`);
  } finally {
    await browser.close();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => { console.error(err?.message || err); process.exit(1); });
}
