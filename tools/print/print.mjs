#!/usr/bin/env node
// 송년회 현수막과 자리마다 두는 팸플릿(사용자가 정함, 12/6). 인쇄용 PDF와 미리 보기 PNG를 만든다. Firestore를 부르지 않는다.
//   node tools/print/print.mjs --out <폴더> [--font-dir <Galmuri 글꼴 폴더>] [--banner 5000x900] [--url <사이트 주소>]
// 결과:
//   banner-<가로>x<세로>.pdf   현수막(실제 크기, mm). 현수막 업체에 이 파일을 보낸다. banner-preview.png는 미리 보기
//   pamphlet-a5.pdf            팸플릿 A5 앞·뒤 2쪽(인쇄소용)
//   pamphlet-a4-2up.pdf        A4 가로 한 장에 A5 두 장씩(사무실 프린터용). 양면 인쇄("짧은 쪽으로 넘기기") 뒤 반으로 자른다 — 51명이면 26장
//   pamphlet-front.png, pamphlet-back.png   미리 보기
// 글은 아래 EVENT에서 고친다(행사 순서·장소·시각을 정하면 고치고 다시 만든다). 칭호는 src/lib/titles.js, 상품은 src/config/prizes.js에서 가져온다.
// 규칙 탭과 같게 2~6등의 금액·인원은 적지 않는다(PRIZES_ANNOUNCED에 있는 상만 — npm test가 확인). 이름·짝도 없다.
// --url을 주면 팸플릿에 사이트 QR 코드를 넣는다(npm 패키지 qrcode가 필요: npm i --no-save qrcode).
// 픽셀 그림(캐릭터·트리·선물·전구)은 Chromium으로 크게 다시 그려 넣는다(인쇄해도 픽셀이 뭉개지지 않게).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";
import { PRIZES, PRIZES_ANNOUNCED, GOLD_DRAW } from "../../src/config/prizes.js";
import { TITLES } from "../../src/lib/titles.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../..");

// ── 고칠 곳 ─────────────────────────────────────────────────────────────────
const grand = PRIZES.grand;
export const EVENT = {
  title: "2026 S1FA 송년회",
  kicker: "S1FA 마니또 · 3주의 마지막 이야기",
  subtitle: "마니또, 이제 정체를 공개합니다",
  date: "2026. 12. 9 (수)",
  time: "", // 예: "오후 3시" (정해지면 넣는다. 비어 있으면 팸플릿에 적지 않는다)
  place: "", // 예: 식당 이름
  welcome: "3주 동안 몰래 챙기고, 챙김받느라 모두 수고 많으셨어요.\n오늘은 그동안 꼭꼭 숨겨 온 마니또의 정체를 공개합니다!",
  // 오늘의 순서(시각은 정해지면 time에 "15:00"처럼 넣는다)
  program: [
    { time: "", title: "3주 결산 영상", desc: "숫자로 돌아보는 우리 부서의 3주" },
    { time: "", title: "마니또 정체 공개", desc: "공개된 마니또가 다음 차례의 주인공! 이름이 불리면 일어나 주세요" },
    { time: "", title: "명탐정 · 숨은 수호천사 · 칭찬 벽", desc: "가장 먼저 알아챈 사람은 누구일까요?" },
    { time: "", title: "송년회 칭호 · 황금 카드 커피 쿠폰", desc: "뒷면에서 오늘의 칭호를 미리 보세요" },
    { time: "", title: "시상 · 추첨", desc: `${grand.label} ${grand.prize}! 나머지 상은 현장에서 공개` },
    { time: "", title: "저녁 식사", desc: "맛있게 드시고 즐거운 연말 보내세요" },
  ],
  // 휴대폰 안내(결과 탭 "나의 3주 결산"이 배포돼 있을 때 맞는 글)
  phone: "사이트의 결과 탭을 열어 두세요. 무대에서 공개되는 대로 '나의 3주 결산' 카드가 하나씩 열리고, 내 짝이 공개되면 팝업이 떠요.",
  footer: "MERRY CHRISTMAS & HAPPY NEW YEAR",
};

// 팸플릿에 적어도 되는 상(규칙 탭에서 이미 알린 것)
export const announcedPrizes = () => [PRIZES.grand, PRIZES.bestManito, PRIZES.bestReview, ...PRIZES.tiers].filter((p) => PRIZES_ANNOUNCED.includes(p.key));

function args(argv) {
  const out = { banner: "5000x900" };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--out") out.out = argv[++i];
    else if (a === "--font-dir") out.fontDir = argv[++i];
    else if (a === "--banner") out.banner = argv[++i];
    else if (a === "--url") out.url = argv[++i];
  }
  return out;
}

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const dataUri = (file, type) => `data:${type};base64,${fs.readFileSync(file).toString("base64")}`;
const icon = (name) => dataUri(path.join(ROOT, "src/assets/icons", `${name}.svg`), "image/svg+xml");

function fontCss(fontDir) {
  if (!fontDir) return `<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/galmuri@2.40.3/dist/galmuri.css">`;
  const f = (file) => dataUri(path.join(fontDir, file), "font/woff2");
  return `<style>
  @font-face { font-family: "Galmuri11"; src: url("${f("Galmuri11.woff2")}") format("woff2"); font-weight: 400; }
  @font-face { font-family: "Galmuri11"; src: url("${f("Galmuri11-Bold.woff2")}") format("woff2"); font-weight: 700; }
  </style>`;
}

const BULB_CSS = `.l0 { background:#ff6b6b; color:#ff6b6b; } .l1 { background:#ffd25a; color:#ffd25a; } .l2 { background:#5fd38d; color:#5fd38d; } .l3 { background:#7fb6ff; color:#7fb6ff; }`;
const bulbs = (n) => Array.from({ length: n }, (_, i) => `<i class="l${i % 4}"></i>`).join("");
const COLORS = `--ink:#1d2029; --paper:#fbfbf7; --paper2:#eceadf; --blue:#3d6ea8; --blued:#274a75; --bluel:#8fc0e8; --red:#c0392b; --green:#2e8b4f; --gold:#e8b83b; --night:#16213a;`;

// ── 현수막 ──────────────────────────────────────────────────────────────────
// 크기는 세로(H)를 100u로 놓고 그린다(가로가 달라도 같은 모양). 1u = H/100 mm
export function bannerHtml({ w = 5000, h = 900, art, fontDir, ev = EVENT }) {
  const u = h / 100;
  let seed = 3;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const flakes = Array.from({ length: Math.round(w / h * 22) }, () => {
    const s = 0.5 + rnd() * 1.1;
    return `<i style="left:${(rnd() * 100).toFixed(2)}%;top:${(rnd() * 82).toFixed(2)}%;width:${s.toFixed(2)}u;height:${s.toFixed(2)}u;opacity:${(0.4 + rnd() * 0.5).toFixed(2)}"></i>`;
  }).join("").replaceAll(/(\d+(?:\.\d+)?)u/g, (_, n) => `${(n * u).toFixed(1)}mm`);
  const lights = bulbs(Math.round(w / (u * 9)));
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8">${fontCss(fontDir)}
<style>
  @page { size: ${w}mm ${h}mm; margin: 0; }
  :root { ${COLORS} --u: ${u}mm; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { width: ${w}mm; height: ${h}mm; }
  body { font-family: "Galmuri11", "Malgun Gothic", sans-serif; word-break: keep-all; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .banner { position: relative; width: ${w}mm; height: ${h}mm; overflow: hidden; color: #fff;
    background: radial-gradient(circle at 20% 10%, #2a3a63aa 0 calc(var(--u) * 0.25), transparent calc(var(--u) * 0.3)) 0 0 / calc(var(--u) * 5) calc(var(--u) * 5),
      radial-gradient(ellipse at 50% 0%, #2c3e6b, var(--night) 72%); }
  .flakes i { position: absolute; background: #fff; border-radius: 50%; }
  .lights { position: absolute; left: 0; right: 0; top: 0; display: flex; justify-content: space-around; border-top: calc(var(--u) * 0.9) solid #0d1426; z-index: 2; }
  .lights i { width: calc(var(--u) * 2.6); height: calc(var(--u) * 3.8); margin-top: calc(var(--u) * -0.2); border-radius: 50% 50% 45% 45%; box-shadow: 0 0 calc(var(--u) * 2.4) calc(var(--u) * 0.5) currentColor; }
  ${BULB_CSS}
  .snowbank { position: absolute; left: 0; right: 0; bottom: 0; height: calc(var(--u) * 11); background: #f4f8ff;
    border-radius: 60% 40% 0 0 / calc(var(--u) * 9) calc(var(--u) * 7) 0 0; box-shadow: inset 0 calc(var(--u) * -0.8) 0 #d9e6f7; z-index: 1; }
  .row { position: absolute; left: calc(var(--u) * 8); right: calc(var(--u) * 8); top: calc(var(--u) * 12); bottom: calc(var(--u) * 4);
    display: flex; align-items: flex-end; justify-content: space-between; gap: calc(var(--u) * 6); z-index: 3; }
  .side { display: flex; align-items: flex-end; gap: calc(var(--u) * 2); flex: none; }
  .tree { height: calc(var(--u) * 70); }
  .gift-a { height: calc(var(--u) * 26); }
  .gift-b { height: calc(var(--u) * 20); }
  .char { height: calc(var(--u) * 66); }
  .center { flex: 1; min-width: 0; align-self: center; text-align: center; display: flex; flex-direction: column; align-items: center; gap: calc(var(--u) * 2.2); padding-bottom: calc(var(--u) * 6); }
  .kicker { font-size: calc(var(--u) * 7); color: var(--gold); letter-spacing: 0.06em; display: flex; align-items: center; gap: calc(var(--u) * 2); }
  .kicker img { height: calc(var(--u) * 5); }
  h1 { font-size: calc(var(--u) * 25); line-height: 1.1; font-weight: 700; white-space: nowrap; text-shadow: 0 calc(var(--u) * 1.4) 0 #0b1122; }
  h1 em { font-style: normal; color: var(--gold); }
  .sub { font-size: calc(var(--u) * 9.5); font-weight: 700; color: #fff; }
  .date { margin-top: calc(var(--u) * 1); font-size: calc(var(--u) * 6.5); color: #fff; background: var(--red); padding: calc(var(--u) * 0.6) calc(var(--u) * 8);
    border-top: calc(var(--u) * 0.6) solid var(--ink); border-bottom: calc(var(--u) * 0.6) solid var(--ink);
    clip-path: polygon(0 0, 100% 0, calc(100% - calc(var(--u) * 3)) 50%, 100% 100%, 0 100%, calc(var(--u) * 3) 50%); }
  .preview { zoom: var(--zoom, 1); }
</style></head><body><div class="preview"><div class="banner">
  <div class="flakes">${flakes}</div>
  <div class="lights">${lights}</div>
  <div class="snowbank"></div>
  <div class="row">
    <div class="side"><img class="tree" src="${art.tree}" alt=""><img class="gift-a" src="${art.giftRed}" alt=""><img class="gift-b" src="${art.giftGreen}" alt=""></div>
    <div class="center">
      <p class="kicker"><img src="${art.holly}" alt="">${esc(ev.kicker)}<img src="${art.holly}" alt=""></p>
      <h1>${esc(ev.title).replace(/송년회$/, "<em>송년회</em>")}</h1>
      <p class="sub">${esc(ev.subtitle)}</p>
      <p class="date">${esc(ev.date)}</p>
    </div>
    <div class="side">${art.chars.map((c) => `<img class="char" src="${c}" alt="">`).join("")}</div>
  </div>
</div></div></body></html>`;
}

// ── 팸플릿(A5 세로, 앞·뒤) ───────────────────────────────────────────────────
const PROGRAM_ICONS = ["star", "face", "search", "trophy", "ticket", "gift"];
function pamphletCss() {
  return `
  :root { ${COLORS} }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: "Galmuri11", "Malgun Gothic", sans-serif; color: var(--ink); word-break: keep-all; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .page { position: relative; width: 148mm; height: 210mm; overflow: hidden; background: var(--paper); padding: 7mm; display: flex; flex-direction: column; gap: 3.2mm; }
  .page::before { content: ""; position: absolute; inset: 3.5mm; border: 0.7mm solid var(--ink); border-radius: 3mm; pointer-events: none; }
  .head { margin: -7mm -7mm 0; padding: 9mm 8mm 5mm; background: radial-gradient(ellipse at 50% 0%, #2c3e6b, var(--night) 75%); color: #fff; text-align: center; position: relative; }
  .head .lights { position: absolute; left: 0; right: 0; top: 0; display: flex; justify-content: space-around; border-top: 0.6mm solid #0d1426; }
  .head .lights i { width: 2mm; height: 2.9mm; border-radius: 50% 50% 45% 45%; box-shadow: 0 0 1.6mm 0.3mm currentColor; }
  ${BULB_CSS}
  .head .logo { font-size: 9pt; color: var(--gold); letter-spacing: 0.05em; display: inline-flex; align-items: center; gap: 1.5mm; }
  .head .logo img { height: 3.6mm; }
  .head h1 { margin: 1.6mm 0 1mm; font-size: 23pt; line-height: 1.15; text-shadow: 0 0.7mm 0 #0b1122; }
  .head h1 em { font-style: normal; color: var(--gold); }
  .head .sub { font-size: 11pt; font-weight: 700; }
  .head .when { display: inline-block; margin-top: 2.4mm; font-size: 9pt; background: var(--red); padding: 0.4mm 6mm; border-top: 0.4mm solid var(--ink); border-bottom: 0.4mm solid var(--ink);
    clip-path: polygon(0 0, 100% 0, calc(100% - 2mm) 50%, 100% 100%, 0 100%, 2mm 50%); }
  .dialogue { position: relative; margin-top: 1.5mm; background: #fff; border: 0.8mm solid var(--ink); border-radius: 2.2mm; padding: 4mm 4mm 3mm; box-shadow: inset 0 0 0 0.6mm #fff, inset 0 0 0 1mm var(--bluel); font-size: 9.6pt; line-height: 1.65; white-space: pre-line; }
  .dialogue .who { position: absolute; top: -2.6mm; left: 3mm; background: var(--blue); color: #fff; border: 0.6mm solid var(--ink); border-radius: 1.5mm; padding: 0 2mm; font-size: 7.5pt; line-height: 1.7; }
  .panel { background: #fff; border: 0.7mm solid var(--ink); border-radius: 2.2mm; padding: 2.6mm 3mm 3mm; }
  .panel h2 { display: flex; align-items: center; gap: 1.6mm; font-size: 10pt; color: #fff; background: var(--blue); border: 0.6mm solid var(--ink); border-radius: 1.6mm; padding: 0.8mm 2.4mm; margin-bottom: 2.2mm; }
  .panel h2 img { height: 4mm; }
  .panel h2 .holly { margin-left: auto; height: 2.4mm; }
  ol.program { list-style: none; display: grid; gap: 2.3mm; }
  ol.program li { display: grid; grid-template-columns: 7mm 1fr; gap: 2.2mm; align-items: center; }
  ol.program .no { width: 7mm; height: 7mm; border-radius: 50%; background: var(--gold); border: 0.5mm solid var(--ink); display: flex; align-items: center; justify-content: center; font-size: 8.5pt; font-weight: 700; }
  ol.program b { display: block; font-size: 10.4pt; }
  ol.program b .t { color: var(--red); margin-right: 1.4mm; }
  ol.program span.d { display: block; font-size: 8.2pt; color: #4a4f5c; line-height: 1.45; }
  .phone { display: flex; gap: 3mm; align-items: center; font-size: 8.8pt; line-height: 1.6; }
  .phone img.qr { width: 19mm; height: 19mm; flex: none; image-rendering: pixelated; border: 0.5mm solid var(--ink); background: #fff; padding: 0.8mm; }
  .phone .url { display: block; margin-top: 1mm; font-size: 7.5pt; color: var(--blued); word-break: break-all; }
  .foot { margin-top: auto; display: flex; align-items: flex-end; justify-content: center; gap: 3mm; font-size: 7.5pt; letter-spacing: 0.06em; color: var(--blued); text-align: center; }
  .foot .tree { height: 13mm; } .foot .gift { height: 7mm; }
  .lines { display: grid; gap: 3mm; font-size: 9.2pt; }
  .lines .l { display: flex; align-items: flex-end; gap: 1.6mm; white-space: nowrap; }
  .lines .blank { flex: 1; border-bottom: 0.35mm dashed #8a8f9c; height: 5mm; }
  .lines .blank.s { flex: 0 0 18mm; }
  .lines .ox { font-size: 8pt; color: #4a4f5c; }
  .titles { display: grid; grid-template-columns: 1fr 1fr; gap: 1.8mm; }
  .titles .t { border: 0.5mm solid var(--ink); border-radius: 1.8mm; padding: 1.8mm 2.2mm; background: #fff8e1; }
  .titles .t b { display: block; font-size: 9pt; }
  .titles .t span { display: block; font-size: 7.6pt; line-height: 1.45; color: #4a4f5c; margin-top: 0.6mm; }
  .prizes { font-size: 8.8pt; line-height: 1.65; }
  .prizes b { color: var(--red); }
  .cut { position: relative; margin: auto -7mm 0; border-top: 0.4mm dashed var(--ink); padding-top: 3.6mm; }
  .cut::before { content: "✂ 잘라서 내 마니또에게 건네 주세요"; position: absolute; top: -2.2mm; left: 8mm; background: var(--paper); padding: 0 1.6mm; font-size: 7pt; color: #4a4f5c; }
  .card { margin: 0 7mm; background: #fff; border: 0.8mm solid var(--ink); border-radius: 2.4mm; padding: 3mm 4mm; box-shadow: inset 0 0 0 0.6mm #fff, inset 0 0 0 1mm var(--gold); display: grid; gap: 2.4mm; font-size: 9pt; }
  .card .top { display: flex; align-items: center; justify-content: space-between; }
  .card .top img { height: 6mm; }
  .card .lines { gap: 3.2mm; }
  `;
}

function front({ art, ev, qr, url }) {
  const when = [ev.date, ev.time, ev.place].filter(Boolean).join(" · ");
  return `<section class="page">
  <header class="head">
    <div class="lights">${bulbs(16)}</div>
    <p class="logo"><img src="${art.hat}" alt="">S1FA 마니또</p>
    <h1>${esc(ev.title).replace(/송년회$/, "<em>송년회</em>")}</h1>
    <p class="sub">${esc(ev.subtitle)}</p>
    <p class="when">${esc(when)}</p>
  </header>
  <div class="dialogue"><span class="who">운영진</span>${esc(ev.welcome)}</div>
  <section class="panel">
    <h2><img src="${icon("calendar")}" alt="">오늘의 순서<img class="holly" src="${art.holly}" alt=""></h2>
    <ol class="program">${ev.program.map((p, i) => `
      <li><span class="no">${i + 1}</span><span><b>${p.time ? `<span class="t">${esc(p.time)}</span>` : ""}${esc(p.title)}</b><span class="d">${esc(p.desc)}</span></span></li>`).join("")}
    </ol>
  </section>
  <section class="panel">
    <h2><img src="${icon("bubble")}" alt="">휴대폰으로 같이 봐요<img class="holly" src="${art.holly}" alt=""></h2>
    <div class="phone">${qr ? `<img class="qr" src="${qr}" alt="">` : ""}<p>${esc(ev.phone)}${url ? `<span class="url">${esc(url)}</span>` : ""}</p></div>
  </section>
  <footer class="foot"><img class="tree" src="${art.tree}" alt=""><p>${esc(ev.footer).replace(" & ", "<br>&amp; ")}</p><img class="gift" src="${art.giftRed}" alt=""><img class="gift" src="${art.giftGreen}" alt=""></footer>
</section>`;
}

function back({ art }) {
  const prizes = announcedPrizes();
  return `<section class="page">
  <section class="panel">
    <h2><img src="${icon("search")}" alt="">나의 추리 노트<img class="holly" src="${art.holly}" alt=""></h2>
    <div class="lines">
      <p class="l">내가 지목한 마니또 <span class="blank"></span> → 정답 <span class="blank"></span> <span class="ox">○ / ✕</span></p>
      <p class="l">3주 동안 가장 기억에 남는 미션 <span class="blank"></span></p>
      <p class="l">내가 한 미션 중 최고는 <span class="blank"></span></p>
      <p class="l">오늘 나의 응모권 <span class="blank s"></span> 장</p>
    </div>
  </section>
  <section class="panel">
    <h2><img src="${icon("trophy")}" alt="">오늘의 칭호, 누가 받을까요?<img class="holly" src="${art.holly}" alt=""></h2>
    <div class="titles">${TITLES.map((t) => `<div class="t"><b>${t.emoji} ${esc(t.label)}</b><span>${esc(t.desc)}</span></div>`).join("")}</div>
  </section>
  <section class="panel">
    <h2><img src="${icon("gift")}" alt="">상품<img class="holly" src="${art.holly}" alt=""></h2>
    <p class="prizes">${prizes.map((p) => `<b>${esc(p.label)}</b> ${esc(p.prize)} ${p.count}명`).join(" · ")}<br>나머지 상은 현장에서 공개! ✨ 황금 카드 ${esc(GOLD_DRAW.prize)} 당첨자도 오늘 발표해요.</p>
  </section>
  <div class="cut">
    <div class="card">
      <div class="top"><b>To. 나의 마니또 ____________님</b><img src="${art.bow}" alt=""></div>
      <div class="lines">${'<p class="l"><span class="blank"></span></p>'.repeat(4)}</div>
      <p style="text-align:right">From. ____________</p>
    </div>
  </div>
</section>`;
}

export function pamphletHtml({ art, fontDir, ev = EVENT, qr = null, url = "", layout = "a5" }) {
  const pages = [front({ art, ev, qr, url }), back({ art })];
  const sheet = layout === "a4"
    ? pages.map((p) => `<div class="sheet">${p}${p}</div>`).join("")
    : pages.join("");
  const pageCss = layout === "a4"
    ? `@page { size: 297mm 210mm; margin: 0; } .sheet { width: 297mm; height: 210mm; display: flex; break-after: page; } .sheet:last-child { break-after: auto; } .sheet .page { flex: none; } .sheet .page + .page { border-left: 0.2mm dashed #c3bfae; }`
    : `@page { size: 148mm 210mm; margin: 0; } .page { break-after: page; } .page:last-child { break-after: auto; }`;
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8">${fontCss(fontDir)}<style>${pamphletCss()}${pageCss}</style></head><body>${sheet}</body></html>`;
}

// ── 픽셀 그림을 크게 다시 그리기 ─────────────────────────────────────────────
async function pixelArt(browser) {
  const page = await browser.newPage();
  const draw = async (file, scale) => {
    const type = file.endsWith(".svg") ? "image/svg+xml" : "image/png";
    const uri = dataUri(file, type);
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
    holly: await draw(x("holly.svg"), 40),
    hat: await draw(x("hat.svg"), 30),
    bow: await draw(x("bow.svg"), 30),
    lightsA: await draw(x("lights-a.svg"), 20),
    lightsB: await draw(x("lights-b.svg"), 20),
    chars: [],
  };
  for (const c of ["p1", "p2", "p3", "p4"]) art.chars.push(await draw(path.join(ROOT, "public/char", `${c}.png`), 6));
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
    console.error("쓰는 법: node tools/print/print.mjs --out <폴더> [--font-dir <글꼴 폴더>] [--banner 5000x900] [--url <사이트 주소>]");
    process.exit(1);
  }
  const [w, h] = String(o.banner).split("x").map(Number);
  if (!(w > 0 && h > 0)) throw new Error("--banner는 가로x세로(mm)로 적어 주세요. 예: 5000x900");
  fs.mkdirSync(o.out, { recursive: true });
  const { chromium } = createRequire(import.meta.url)("playwright");
  const browser = await chromium.launch();
  try {
    const art = await pixelArt(browser);
    const page = await browser.newPage();
    // 현수막: 실제 크기 PDF + 줄인 미리 보기
    const bHtml = path.join(o.out, "banner.html");
    fs.writeFileSync(bHtml, bannerHtml({ w, h, art, fontDir: o.fontDir }));
    await page.goto(pathToFileURL(bHtml).href);
    await page.evaluate(() => document.fonts.ready);
    const bPdf = path.join(o.out, `banner-${w}x${h}.pdf`);
    await page.pdf({ path: bPdf, width: `${w}mm`, height: `${h}mm`, printBackground: true, pageRanges: "1" });
    const zoom = 2400 / (w * 96 / 25.4);
    await page.setViewportSize({ width: 2400, height: Math.ceil(2400 * h / w) });
    await page.evaluate((z) => document.documentElement.style.setProperty("--zoom", String(z)), zoom);
    await page.screenshot({ path: path.join(o.out, "banner-preview.png") });
    // 팸플릿
    const qr = await qrFor(o.url);
    for (const layout of ["a5", "a4"]) {
      const file = path.join(o.out, `pamphlet-${layout}.html`);
      fs.writeFileSync(file, pamphletHtml({ art, fontDir: o.fontDir, qr, url: o.url || "", layout }));
      await page.goto(pathToFileURL(file).href);
      await page.evaluate(() => document.fonts.ready);
      await page.pdf({ path: path.join(o.out, layout === "a5" ? "pamphlet-a5.pdf" : "pamphlet-a4-2up.pdf"), preferCSSPageSize: true, printBackground: true });
    }
    // 팸플릿 미리 보기(A5 한 쪽씩, 2배)
    const p2 = await browser.newPage({ viewport: { width: 560, height: 794 }, deviceScaleFactor: 2 });
    await p2.goto(pathToFileURL(path.join(o.out, "pamphlet-a5.html")).href);
    await p2.evaluate(() => document.fonts.ready);
    const pages = p2.locator("section.page");
    await pages.nth(0).screenshot({ path: path.join(o.out, "pamphlet-front.png") });
    await pages.nth(1).screenshot({ path: path.join(o.out, "pamphlet-back.png") });
    // 글이 칸을 넘치면 알려 준다(A5 한 쪽 안에 들어가야 한다)
    const over = await p2.evaluate(() => [...document.querySelectorAll("section.page")].map((p) => p.scrollHeight - p.clientHeight));
    over.forEach((px, i) => { if (px > 1) console.warn(`  주의: 팸플릿 ${i ? "뒷면" : "앞면"} 글이 A5를 넘쳐요(${px}px). 글을 줄여 주세요.`); });
    console.log(`  현수막: ${bPdf} (${w}×${h}mm)\n  팸플릿: ${path.join(o.out, "pamphlet-a5.pdf")}, ${path.join(o.out, "pamphlet-a4-2up.pdf")}\n  미리 보기: banner-preview.png, pamphlet-front.png, pamphlet-back.png`);
  } finally {
    await browser.close();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => { console.error(err?.message || err); process.exit(1); });
}
