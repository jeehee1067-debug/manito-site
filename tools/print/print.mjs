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
//   밤하늘 그러데이션·금빛 보케·늘어진 전구 줄·눈 언덕으로 연말 분위기를 더했다. 전구·보케·눈은 SVG(벡터)라 크게 뽑아도 깨지지 않는다.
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
  kicker: "S1FA MANITO · 2026. 12. 9",
  title: ["2026 S1FA", "송년회"], // 현수막은 한 줄로 이어 쓰고, 엽서는 두 줄로 쓴다
  subtitle: "마니또, 이제 정체를 공개합니다",
  ribbon: "MERRY CHRISTMAS & HAPPY NEW YEAR",
  date: "2026. 12. 9 (수)",
  time: "", // 예: "오후 3시" (정해지면 넣는다. 비어 있으면 적지 않는다)
  place: "", // 예: 식당 이름
  // 엽서 뒷면: 오늘의 순서(시각은 정해지면 time에 "15:00"처럼 넣는다)
  program: [
    { time: "", title: "3주 결산 영상", desc: "숫자로 돌아보는 우리의 3주" },
    { time: "", title: "마니또 정체 공개", desc: "이름이 불리면 일어나 주세요!" },
    { time: "", title: "명탐정 · 수호천사 · 칭호", desc: "가장 먼저 알아챈 사람은?" },
    { time: "", title: "시상 · 추첨", desc: `${grand.label} ${grand.prize}!` },
    { time: "", title: "저녁 식사", desc: "즐거운 연말 보내세요" },
  ],
  // 휴대폰 안내(결과 탭 "나의 3주 결산"이 배포돼 있을 때 맞는 글). 빼려면 ""로
  phone: "사이트 결과 탭을 열어 두세요. 무대에서 공개되는 대로 '나의 3주 결산'이 하나씩 열려요.",
  // 엽서 뒷면 아래: 내 마니또에게 써서 건네는 칸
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

// ── 배경(밤하늘·보케·눈·전구 줄·눈 언덕): 크기를 u 단위로 받는 SVG 한 장 ───────────
// wU×hU: 그림 크기(u), lightsH: 전구 줄이 늘어지는 깊이(u), ground: 눈 언덕 높이(u), calm: 가운데 글자 자리(보케·큰 눈을 줄인다)
export function sceneSvg({ wU, hU, seed = 7, lightsH = 7, ground = 13, swag = 34, bulb = 1 }) {
  const rnd = rng(seed);
  const area = (wU * hU) / 10000;
  const id = `s${seed}`;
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
  for (let i = 0; i < Math.round(area * 9); i++) {
    const r = 1.6 + rnd() * 4.2;
    out.push(`<circle cx="${r1(rnd() * wU)}" cy="${r1(rnd() * (hU - ground))}" r="${r1(r)}" fill="url(#${id}${rnd() < 0.7 ? "bk" : "bk2"})" opacity="${r1(0.35 + rnd() * 0.5)}"/>`);
  }
  // 눈: 작은 점 + 사이트 배경과 같은 십자 반짝임
  for (let i = 0; i < Math.round(area * 70); i++) {
    const r = 0.14 + rnd() * 0.34;
    out.push(`<circle cx="${r1(rnd() * wU)}" cy="${r1(rnd() * (hU - ground * 0.6))}" r="${r1(r)}" fill="#fff" opacity="${r1(0.35 + rnd() * 0.6)}"/>`);
  }
  for (let i = 0; i < Math.round(area * 14); i++) {
    const x = r1(rnd() * wU), y = r1(rnd() * (hU - ground)), s = r1(0.5 + rnd() * 0.7), t = r1(s * 0.32);
    out.push(`<path d="M${x - s},${y - t / 2}h${2 * s}v${t}h${-2 * s}z M${x - t / 2},${y - s}h${t}v${2 * s}h${-t}z" fill="#fff" opacity="${r1(0.3 + rnd() * 0.45)}"/>`);
  }
  // 금빛 네 갈래 별
  for (let i = 0; i < Math.round(area * 5); i++) {
    const x = r1(rnd() * wU), y = r1(lightsH + rnd() * (hU - ground - lightsH - 6)), s = r1(0.9 + rnd() * 1.4);
    out.push(`<path d="M${x},${y - s}Q${x},${y} ${x + s},${y}Q${x},${y} ${x},${y + s}Q${x},${y} ${x - s},${y}Q${x},${y} ${x},${y - s}z" fill="#ffe6a3" opacity="${r1(0.45 + rnd() * 0.45)}"/>`);
  }
  out.push(`<rect width="${wU}" height="${hU}" fill="url(#${id}vig)"/>`);
  // 눈 언덕(뒤·앞 두 겹)
  const gy = hU - ground;
  out.push(`<path d="M0,${hU}V${r1(gy + 2)}Q${r1(wU * 0.2)},${r1(gy - 3.5)} ${r1(wU * 0.42)},${r1(gy + 1.5)}T${r1(wU * 0.8)},${r1(gy + 0.5)}T${wU},${r1(gy + 2.5)}V${hU}z" fill="#c9d8f5"/>`);
  out.push(`<path d="M0,${hU}V${r1(gy + 5)}Q${r1(wU * 0.28)},${r1(gy + 0.5)} ${r1(wU * 0.55)},${r1(gy + 4.2)}T${wU},${r1(gy + 3)}V${hU}z" fill="#f7faff"/>`);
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
  return `<svg class="scene" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${wU} ${hU}" preserveAspectRatio="none"><defs>${defs.join("")}</defs>${out.join("")}</svg>`;
}

// 사이트 로그인 화면의 주인공 줄: 트리 · 캐릭터 네 명 · 선물. 크기는 CSS 변수 --ch(캐릭터 키)로 정한다
const lineupHtml = (art) => `
  <img class="tree" src="${art.tree}" alt="">
  ${art.leaders.map((c) => `<img class="leader" src="${c}" alt="">`).join("")}
  <span class="gifts"><img class="gift-a" src="${art.giftRed}" alt=""><img class="gift-b" src="${art.giftGreen}" alt=""></span>`;

// 제목 묶음(작은 머리글 · 제목 · 금색 띠 · 빨간 리본)의 공통 모양. 크기는 --t(제목 글자 크기)에 비례
const TITLE_CSS = `
  .kicker { font-size: calc(var(--t) * .2); color: var(--goldl); letter-spacing: .28em; display: flex; align-items: center; gap: calc(var(--t) * .16); white-space: nowrap; }
  .kicker::before, .kicker::after { content: ""; width: calc(var(--t) * .9); height: calc(var(--t) * .012); min-height: .2mm; background: linear-gradient(90deg, transparent, var(--gold)); }
  .kicker::after { transform: scaleX(-1); }
  .title { position: relative; font-size: var(--t); line-height: 1.12; font-weight: 700; color: var(--cream); white-space: nowrap; text-shadow: 0 calc(var(--t) * .05) 0 #050a1c; }
  .title .hat { position: absolute; left: calc(var(--t) * -.34); top: calc(var(--t) * -.36); width: calc(var(--t) * .78); transform: rotate(-22deg); }
  .title em { position: relative; font-style: normal; color: var(--gold); }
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
  const sideL = ch * 0.92 * (19 / 22) + 1.8 + ch * (0.3 + 0.24) * (14 / 12) + 0.8; // 트리 + 선물 두 개
  const sideR = 4 * ch * (160 / 576) + 3 * 1.2; // 캐릭터 네 명
  const center = wU - sideL - sideR - 2 * 7 - 2 * 5; // 양쪽 여백 7u, 사이 5u
  const text = `${ev.title[0]} ${ev.title[1]}`;
  const em = [...text].reduce((s, c) => s + (/[가-힣]/.test(c) ? 1 : c === " " ? 0.42 : 0.62), 0); // 글자 폭 어림(한글 1, 영문·숫자 0.62)
  const t = Math.max(9, Math.min(21, center / em));
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8">${fontCss(fontDir)}
<style>
  @page { size: ${w}mm ${h}mm; margin: 0; }
  ${BASE_CSS}
  html, body { width: ${w}mm; height: ${h}mm; }
  .wrap { zoom: var(--zoom, 1); }
  .banner { --u: ${u}mm; --t: calc(var(--u) * ${r1(t)}); --ch: calc(var(--u) * ${ch}); position: relative; width: ${w}mm; height: ${h}mm; overflow: hidden; color: #fff; }
  .scene { position: absolute; inset: 0; width: 100%; height: 100%; }
  .row { position: absolute; left: calc(var(--u) * 7); right: calc(var(--u) * 7); top: 0; bottom: calc(var(--u) * 6.5); display: flex; align-items: flex-end; justify-content: space-between; gap: calc(var(--u) * 5); }
  .side { display: flex; align-items: flex-end; flex: none; gap: calc(var(--u) * 1.2); }
  .tree { height: calc(var(--ch) * .92); }
  .leader { height: var(--ch); }
  .gifts { display: flex; align-items: flex-end; gap: calc(var(--u) * .8); margin-left: calc(var(--u) * .6); }
  .gift-a { height: calc(var(--ch) * .3); } .gift-b { height: calc(var(--ch) * .24); }
  .center { flex: 1; min-width: 0; align-self: stretch; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: calc(var(--t) * .2); padding-top: calc(var(--u) * 13); padding-bottom: calc(var(--u) * 9); }
  ${TITLE_CSS}
</style></head><body><div class="wrap"><div class="banner">
  ${sceneSvg({ wU: r1(wU), hU: 100, seed: 11, lightsH: 5.5, ground: 13, swag: 40, bulb: 1.15 })}
  <div class="row">
    <div class="side"><img class="tree" src="${art.tree}" alt=""><span class="gifts"><img class="gift-a" src="${art.giftRed}" alt=""><img class="gift-b" src="${art.giftGreen}" alt=""></span></div>
    <div class="center">
      <p class="kicker">${esc(ev.kicker)}</p>
      <h1 class="title"><img class="hat" src="${art.hat}" alt="">${esc(ev.title[0])} <em>${esc(ev.title[1])}</em></h1>
      <p class="pill">${esc(ev.subtitle)}</p>
      <p class="ribbon">${esc(ev.ribbon)}</p>
    </div>
    <div class="side">${art.leaders.map((c) => `<img class="leader" src="${c}" alt="">`).join("")}</div>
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
  .front { color: #fff; --t: 20mm; --ch: 44mm; }
  .front .scene { position: absolute; inset: 0; width: 100%; height: 100%; }
  .front .head { position: absolute; left: 0; right: 0; top: 20mm; display: flex; flex-direction: column; align-items: center; gap: 2.8mm; text-align: center; }
  .front .kicker { font-size: 6.6pt; } .front .kicker::before, .front .kicker::after { width: 9mm; }
  .front .title { line-height: 1.08; }
  .front .title .l1 { position: relative; display: inline-block; font-size: 11mm; letter-spacing: .04em; margin-bottom: .6mm; }
  .front .title .hat { left: -3.9mm; top: -4.1mm; width: 8.6mm; }
  .front .title em { display: block; }
  .front .pill { font-size: 10.6pt; padding: 1.2mm 4.8mm; border-width: .45mm; margin-top: 1.6mm; }
  .front .ribbon { font-size: 6.4pt; padding: .9mm 6mm; border-width: .35mm; }
  .front .when { font-size: 8.6pt; color: var(--goldl); letter-spacing: .08em; }
  .front .lineup { position: absolute; left: 0; right: 0; bottom: 7.5mm; display: flex; align-items: flex-end; justify-content: center; gap: .9mm; }
  .front .tree { height: 31mm; margin-right: -4mm; }
  .front .leader { height: var(--ch); }
  .front .gifts { display: flex; align-items: flex-end; gap: .5mm; margin-left: -1mm; }
  .front .gift-a { height: 8.2mm; } .front .gift-b { height: 6.4mm; }
  ${TITLE_CSS}
  /* 뒷면 */
  .back { background: var(--paper); color: var(--ink); }
  .back .frame { position: absolute; inset: 3.6mm; border: .25mm solid #c9a13a; border-radius: 1.6mm; }
  .back .in { position: absolute; inset: 7mm 8mm 6.4mm; display: flex; flex-direction: column; }
  .back .top { text-align: center; }
  .back .top .logo { display: inline-flex; align-items: center; gap: 1.2mm; font-size: 6.6pt; letter-spacing: .22em; color: #9a7a22; }
  .back .top .logo img { height: 3.2mm; }
  .back h2 { margin-top: 1mm; font-size: 13pt; letter-spacing: .06em; }
  .back h2 em { font-style: normal; color: var(--red); }
  .rule { display: flex; align-items: center; gap: 1.6mm; margin: 1.5mm 0 2.2mm; }
  .rule::before, .rule::after { content: ""; flex: 1; height: .25mm; background: #c9a13a; }
  .rule img { height: 2.3mm; }
  ol.program { list-style: none; display: grid; gap: 1.6mm; }
  ol.program li { display: grid; grid-template-columns: 5.4mm 1fr; gap: 2.2mm; align-items: center; }
  ol.program .no { width: 5.4mm; height: 5.4mm; border-radius: 50%; background: var(--night); color: var(--goldl); display: flex; align-items: center; justify-content: center; font-size: 7pt; font-weight: 700; }
  ol.program b { font-size: 9pt; } ol.program b .tm { color: var(--red); margin-right: 1.2mm; }
  ol.program .d { display: block; font-size: 6.6pt; color: #5a5f6c; line-height: 1.4; }
  .phone { margin-top: 2.2mm; display: flex; gap: 2.2mm; align-items: center; font-size: 6.6pt; line-height: 1.5; color: #4a4f5c; background: #f1ecdc; border-radius: 1.4mm; padding: 1.6mm 2.2mm; }
  .phone img.qr { width: 13mm; height: 13mm; flex: none; image-rendering: pixelated; background: #fff; padding: .5mm; }
  .phone .url { display: block; color: #274a75; word-break: break-all; }
  .note { margin-top: auto; }
  .note .nt { font-size: 7pt; color: #9a7a22; text-align: center; }
  .note .to { margin-top: 2.2mm; font-size: 9pt; font-weight: 700; display: flex; align-items: flex-end; gap: 1.2mm; }
  .note .to i, .note .from i { display: inline-block; width: 26mm; border-bottom: .3mm solid var(--ink); height: 4mm; }
  .note .lines { display: grid; gap: 6mm; margin: 6mm 0 0; }
  .note .lines i { display: block; border-bottom: .25mm dashed #9a8f73; }
  .note .from { margin-top: 2.4mm; font-size: 8.4pt; display: flex; justify-content: flex-end; align-items: flex-end; gap: 1.2mm; }
  .back .foot { margin-top: 2mm; display: flex; align-items: flex-end; justify-content: center; gap: 2mm; font-size: 5.6pt; letter-spacing: .14em; color: #9a7a22; }
  .back .foot img { height: 4.2mm; }
  `;
}

function cardFront({ art, ev, b }) {
  const when = [ev.date, ev.time, ev.place].filter(Boolean).join(" · ");
  return `<section class="card front">
  ${sceneSvg({ wU: CARD.w + 2 * b, hU: CARD.h + 2 * b, seed: 5, lightsH: 3.2, ground: 13 + b, swag: 26, bulb: 0.72 })}
  <div class="safe">
    <div class="head">
      <p class="kicker">${esc(ev.kicker)}</p>
      <h1 class="title"><span class="l1"><img class="hat" src="${art.hat}" alt="">${esc(ev.title[0])}</span><em>${esc(ev.title[1])}</em></h1>
      <p class="pill">${esc(ev.subtitle)}</p>
      <p class="ribbon">${esc(ev.ribbon)}</p>
      ${ev.time || ev.place ? `<p class="when">${esc(when)}</p>` : ""}
    </div>
    <div class="lineup">${lineupHtml(art)}</div>
  </div>
</section>`;
}

function cardBack({ art, ev, qr, url }) {
  return `<section class="card back"><div class="safe">
    <div class="frame"></div>
    <div class="in">
      <div class="top">
        <p class="logo"><img src="${art.hat}" alt="">S1FA MANITO</p>
        <h2>오늘의 <em>순서</em></h2>
      </div>
      <div class="rule"><img src="${art.holly}" alt=""></div>
      <ol class="program">${ev.program.map((p, i) => `
        <li><span class="no">${i + 1}</span><span><b>${p.time ? `<span class="tm">${esc(p.time)}</span>` : ""}${esc(p.title)}</b><span class="d">${esc(p.desc)}</span></span></li>`).join("")}
      </ol>
      ${ev.phone || url ? `<div class="phone">${qr ? `<img class="qr" src="${qr}" alt="">` : ""}<p>${esc(ev.phone)}${url ? `<span class="url">${esc(url)}</span>` : ""}</p></div>` : ""}
      <div class="note">
        <div class="rule"><img src="${art.bow}" alt=""></div>
        <p class="nt">${esc(ev.noteTitle)}</p>
        <p class="to">To. 나의 마니또 <i></i> 님</p>
        <div class="lines"><i></i><i></i><i></i></div>
        <p class="from">From. <i></i></p>
      </div>
      <p class="foot"><img src="${art.giftRed}" alt="">${esc(ev.ribbon)}<img src="${art.giftGreen}" alt=""></p>
    </div>
  </div></section>`;
}

// layout: "card"(재단 크기 2쪽) | "bleed"(사방 여백을 더한 작업 크기 2쪽) | "a4"(A4에 4장씩 2쪽)
export function postcardHtml({ art, fontDir, ev = EVENT, qr = null, url = "", layout = "card", bleed = 2 }) {
  const b = layout === "bleed" ? bleed : 0;
  const pages = [cardFront({ art, ev, b }), cardBack({ art, ev, qr, url })];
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
  for (const n of [1, 2, 3, 4]) art.leaders.push(await draw(x(`leader${n}.png`), 5));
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
    await page.goto(pathToFileURL(bHtml).href);
    await page.evaluate(() => document.fonts.ready);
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
      fs.writeFileSync(file, postcardHtml({ art, fontDir: o.fontDir, qr, url: o.url || "", layout, bleed: o.bleed }));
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
      const head = document.querySelector(".front .head").getBoundingClientRect(), line = document.querySelector(".front .lineup").getBoundingClientRect();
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
