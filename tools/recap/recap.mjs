#!/usr/bin/env node
// 송년회에서 다같이 보는 "3주 결산 영상"(사용자가 정함, 11/30). 숫자 계산은 compute.js.
//   node tools/recap/recap.mjs <백업.json> --out <폴더> [--video] [--fps 30] [--font-dir <Galmuri 글꼴 폴더>] [--exclude <피드글ID,...>] [--top 5]
//   node tools/recap/recap.mjs --sample --out <폴더> [--video]      예시 숫자로 모양만 보기(화면에 "예시" 띠가 붙는다)
// 결과: recap.html(자동 재생 슬라이드 — 이 파일 하나로 열린다), recap.json(숫자), check.txt(틀기 전에 읽어 볼 후기와 피드 글 ID),
//       --video면 recap.mp4(ffmpeg가 있으면 한 장면씩 찍어 만든다) 또는 recap.webm(ffmpeg가 없으면 실시간 녹화).
// 이름·짝·파트별 숫자·추측 정답 수는 들어가지 않는다(짝 공개 전에 틀어도 되게 — compute.js 설명). 후기 글 자체에 이름이 있을 수 있으니 check.txt를 읽어 본다.
// recap.html 조작: 스페이스(또는 화면 클릭) 재생·멈춤, ←/→ 이전·다음 장면, R 처음부터, F 전체 화면.
import fs from "node:fs";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";
import { LEVEL_LABEL, SPEND_GUIDE_WON } from "../../src/lib/constants.js";
import { computeRecap, hourWord } from "./compute.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../..");
const W = 1920, H = 1080;

export const SAMPLE = {
  sample: true,
  period: { from: "11/18(수)", to: "12/8(화)" },
  people: 51, missions: 131, verified: 117, verifiedPct: 89, notes: 402, reviews: 117, likes: 1286, toManito: 96, angelMissions: 6, angelVolunteers: 9,
  weeks: [
    { week: 1, completion: 81, levels: { easy: 38, normal: 40, hard: 22, praise: 0 }, picked: 44, gold: 0, guessPct: 63 },
    { week: 2, completion: 86, levels: { easy: 24, normal: 41, hard: 35, praise: 0 }, picked: 47, gold: 9, guessPct: 74 },
    { week: 3, completion: 90, levels: { easy: 0, normal: 22, hard: 14, praise: 64 }, picked: 49, gold: 4, guessPct: 81 },
  ],
  goldTotal: 13,
  popular: [{ title: "(예시) 응원 쪽지 보내기", level: "easy", n: 14 }, { title: "(예시) 간식 몰래 두기", level: "normal", n: 11 }, { title: "(예시) 상장 만들어 전달하기", level: "hard", n: 8 }],
  how: { real: 46, site: 54 }, costCards: 37,
  rush: { lastHourPct: 23, lastHour: 30, afterDue: 7, first: [{ week: 1, label: "11/18(수) 오전 10:42" }, { week: 2, label: "11/24(화) 오후 12:03" }, { week: 3, label: "12/1(화) 오후 12:01" }] },
  night: { count: 12, latest: "새벽 2:17" },
  hours: [1, 0, 1, 0, 0, 0, 0, 3, 18, 41, 52, 37, 20, 33, 44, 39, 30, 26, 12, 9, 14, 11, 7, 4],
  busiestHour: 10,
  profile: [
    { q: "주로 마시는 음료는?", n: 50, options: [{ label: "아이스 아메리카노", pct: 46 }, { label: "따뜻한 커피", pct: 18 }, { label: "라떼·달달한 커피", pct: 16 }, { label: "차·기타 음료", pct: 12 }, { label: "물만 마심", pct: 8 }] },
    { q: "점심은 주로?", n: 50, options: [{ label: "구내식당에서 먹음", pct: 62 }, { label: "구내식당 테이크아웃", pct: 14 }, { label: "밖에서·도시락", pct: 18 }, { label: "자주 거름", pct: 6 }] },
    { q: "평소 출근 시간은?", n: 50, options: [{ label: "8시 전", pct: 34 }, { label: "8~9시", pct: 52 }, { label: "9시 이후", pct: 14 }] },
  ],
  topReviews: [
    { id: "s1", text: "(예시) 출근했더니 책상 위에 귤 두 개와 쪽지가! 하루가 상큼했어요. 누군지 너무 궁금해요", likes: 31, thanks: "(예시) 마니또님 덕분에 월요일이 즐거웠어요. 고마워요!" },
    { id: "s2", text: "(예시) 신발장에서 핫팩을 발견했어요.\n손도 마음도 따뜻해졌습니다 :)", likes: 27, thanks: "" },
    { id: "s3", text: "(예시) 삼행시 쪽지에 빵 터졌어요. 제 이름으로 이런 게 나올 줄이야", likes: 22, thanks: "" },
  ],
};

function args(argv) {
  const out = { fps: 30, top: 5, exclude: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--sample") out.sample = true;
    else if (a === "--video") out.video = true;
    else if (a === "--out") out.out = argv[++i];
    else if (a === "--font-dir") out.fontDir = argv[++i];
    else if (a === "--fps") out.fps = Math.max(10, Math.min(60, Number(argv[++i]) || 30));
    else if (a === "--top") out.top = Math.max(0, Math.min(10, Number(argv[++i]) || 0));
    else if (a === "--exclude") out.exclude.push(...String(argv[++i] || "").split(",").map((x) => x.trim()).filter(Boolean));
    else if (a === "--ffmpeg") out.ffmpeg = argv[++i];
    else if (!a.startsWith("--")) out.backup = a;
  }
  return out;
}

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const dataUri = (file, type) => `data:${type};base64,${fs.readFileSync(file).toString("base64")}`;
const icon = (name) => `<img class="ico" src="${dataUri(path.join(ROOT, "src/assets/icons", `${name}.svg`), "image/svg+xml")}" alt="">`;
const CHARS = ["p1", "p2", "p3", "p4"].map((c) => dataUri(path.join(ROOT, "public/char", `${c}.png`), "image/png"));
const num = (n) => Number(n || 0).toLocaleString("ko-KR");
// 숫자가 0에서 올라가는 칸(data-to). 영상으로 찍을 때도 같은 값으로 끝난다
const count = (n, delay = 0) => `<b class="count" data-to="${Number(n) || 0}" data-delay="${delay}">${num(n)}</b>`;
const LV_LABEL = { ...LEVEL_LABEL, praise: "칭찬만" };

// 글꼴: --font-dir가 있으면 파일에 넣어(인터넷 없이도 열림), 없으면 jsDelivr(사이트와 같은 글꼴)
function fontCss(fontDir) {
  if (!fontDir) return `<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/galmuri@2.40.3/dist/galmuri.css">`;
  const f = (file) => dataUri(path.join(fontDir, file), "font/woff2");
  return `<style>
  @font-face { font-family: "Galmuri11"; src: url("${f("Galmuri11.woff2")}") format("woff2"); font-weight: 400; }
  @font-face { font-family: "Galmuri11"; src: url("${f("Galmuri11-Bold.woff2")}") format("woff2"); font-weight: 700; }
  </style>`;
}

// ── 장면들 ──────────────────────────────────────────────────────────────────
function scenes(d) {
  const out = [];
  const add = (cls, dur, body) => out.push(`<section class="scene ${cls}" data-dur="${dur}">${body}</section>`);
  const chars = (cls = "") => `<div class="chars ${cls}">${CHARS.map((src, i) => `<img class="bounce" style="--d:${0.15 * i}s" src="${src}" alt="">`).join("")}</div>`;

  add("s-title", 7, `
    <p class="kicker rise" style="--d:.2s">🎄 S1FA 마니또</p>
    <h1 class="rise" style="--d:.5s">3주간의 <em>기록</em></h1>
    <p class="sub rise" style="--d:1s">${esc(d.period.from)} ~ ${esc(d.period.to)} · 함께한 <b>${num(d.people)}</b>명</p>
    ${chars("rise")}`);

  const tiles = [
    ["star", d.missions, "번", "완료한 미션"],
    ["mail", d.notes, "통", "오간 쪽지"],
    ["stamp", d.reviews, "개", "인증 후기"],
    ["heart", d.likes, "번", "피드 공감"],
    ["bubble", d.toManito, "번", "마니또에게 한마디"],
    ...(d.angelMissions > 0 ? [["gift", d.angelMissions, "건", "수호천사 미션"]] : []),
  ];
  add("s-numbers", 9, `
    <h2 class="rise">숫자로 본 3주</h2>
    <div class="tiles n${tiles.length}">${tiles.map(([ic, n, unit, label], i) => `
      <div class="tile pop" style="--d:${0.4 + i * 0.25}s">${icon(ic)}<p class="big">${count(n, 0.4 + i * 0.25)}<small>${unit}</small></p><p class="label">${label}</p></div>`).join("")}
    </div>`);

  add("s-weeks", 8, `
    <h2 class="rise">주차별 미션 완료율</h2>
    <div class="cols">${d.weeks.map((w, i) => `
      <div class="col"><p class="pct">${count(w.completion, 0.6 + i * 0.4)}<small>%</small></p>
        <div class="vbar"><i class="grow-h" style="height:${w.completion}%;--d:${0.6 + i * 0.4}s"></i></div><p class="label">${w.week}주차</p></div>`).join("")}
    </div>
    <p class="foot rise" style="--d:2.4s">완료한 미션 중 대상이 직접 인증한 비율 <b>${d.verifiedPct}%</b></p>`);

  if (d.weeks.some((w) => w.picked > 0)) {
    add("s-levels", 9, `
      <h2 class="rise">어떤 카드를 골랐을까?</h2>
      <div class="rows">${d.weeks.filter((w) => w.picked > 0).map((w, i) => `
        <div class="row rise" style="--d:${0.5 + i * 0.4}s"><span class="wk">${w.week}주차</span>
          <div class="stack">${["easy", "normal", "hard", "praise"].filter((l) => w.levels[l] > 0).map((l) => `<i class="lv-${l} grow-w" style="width:${w.levels[l]}%;--d:${0.7 + i * 0.4}s"><span>${LV_LABEL[l]} ${w.levels[l]}%</span></i>`).join("")}</div>
        </div>`).join("")}
      </div>
      ${d.goldTotal > 0 ? `<p class="gold-line pop" style="--d:2.4s">✨ 황금 카드 도전 <b>${count(d.goldTotal, 2.4)}</b>번</p>` : ""}
      <p class="foot rise" style="--d:2.8s">3주차 "칭찬만"은 칭찬 한 줄만 보낸 것이에요</p>`);
  }

  if (d.popular.length) {
    const order = [1, 0, 2].filter((k) => d.popular[k]); // 2등 · 1등 · 3등 자리
    add("s-popular", 8, `
      <h2 class="rise">가장 많이 고른 카드</h2>
      <div class="podium">${order.map((k) => {
        const p = d.popular[k];
        const delay = [1.6, 0.9, 0.5][k];
        return `<div class="place p${k + 1} pop" style="--d:${delay}s"><span class="medal">${k + 1}</span>
          <span class="lv-tag lv-${p.level}">${esc(LV_LABEL[p.level] || "")}</span><p class="title">${esc(p.title)}</p><p class="who"><b>${num(p.n)}</b>번 골랐어요</p></div>`;
      }).join("")}
      </div>`);
  }

  if (d.how.real + d.how.site > 0) {
    add("s-how", 7, `
      <h2 class="rise">사이트 쪽지 vs 실물 전달</h2>
      <div class="split rise" style="--d:.5s"><i class="site grow-w" style="width:${d.how.site}%;--d:.8s"><span>사이트 쪽지 ${d.how.site}%</span></i><i class="real grow-w" style="width:${d.how.real}%;--d:1.2s"><span>실물 전달 ${d.how.real}%</span></i></div>
      ${d.costCards > 0 ? `<p class="foot big-foot pop" style="--d:2s">🎁 돈이 드는 카드도 <b>${count(d.costCards, 2)}</b>번 · 건당 ${num(SPEND_GUIDE_WON)}원 이하 정성</p>` : ""}
      ${chars("small rise")}`);
  }

  if (d.rush.lastHour + d.rush.afterDue > 0 || d.rush.first.length) {
    add("s-rush", 9, `
      <h2 class="rise">마감은 11시였는데…</h2>
      <p class="headline pop" style="--d:.6s">완료 알림의 <b>${count(d.rush.lastHourPct, 0.6)}%</b>가 마감 1시간 전에 몰렸어요</p>
      ${d.rush.afterDue > 0 ? `<p class="line rise" style="--d:1.6s">⏰ 11시가 지나 아슬아슬하게 <b>${num(d.rush.afterDue)}</b>건</p>` : ""}
      ${d.night ? `<p class="line rise" style="--d:2.2s">🌙 가장 늦은 밤 <b>${esc(d.night.latest)}</b>에도 마니또는 깨어 있었어요</p>` : ""}
      ${d.rush.first.length ? `<div class="firsts rise" style="--d:2.8s"><p>주차마다 가장 먼저 완료한 시각</p>${d.rush.first.map((f) => `<span>${f.week}주차 <b>${esc(f.label)}</b></span>`).join("")}</div>` : ""}`);
  }

  if (d.busiestHour != null) {
    const max = Math.max(...d.hours, 1);
    add("s-hours", 8, `
      <h2 class="rise">마니또가 가장 바빴던 시간</h2>
      <div class="hist">${d.hours.map((n, h) => `<div class="hcol${h === d.busiestHour ? " top" : ""}"><i class="grow-h" style="height:${Math.round((n / max) * 100)}%;--d:${0.4 + h * 0.05}s"></i><span>${h % 3 === 0 ? h : ""}</span></div>`).join("")}</div>
      <p class="headline pop" style="--d:2.2s"><b>${esc(hourWord(d.busiestHour))}</b>에 가장 많이 오갔어요</p>`);
  }

  if (d.weeks.some((w) => w.guessPct > 0)) {
    add("s-guess", 7, `
      <h2 class="rise">명탐정 레이스</h2>
      <p class="sub2 rise" style="--d:.3s">매주 "내 마니또는 이 사람!" 추측을 남긴 비율</p>
      <div class="cols">${d.weeks.map((w, i) => `
        <div class="col"><p class="pct">${count(w.guessPct, 0.6 + i * 0.4)}<small>%</small></p>
          <div class="vbar blue"><i class="grow-h" style="height:${w.guessPct}%;--d:${0.6 + i * 0.4}s"></i></div><p class="label">${w.week}주차</p></div>`).join("")}
      </div>
      <p class="foot rise" style="--d:2.4s">🔍 누가 맞혔는지는 잠시 뒤 무대에서!</p>`);
  }

  if (d.profile.length) {
    add("s-profile", 10, `
      <h2 class="rise">우리 부서는요</h2>
      <div class="qs">${d.profile.map((q, i) => {
        const best = Math.max(...q.options.map((o) => o.pct));
        return `<div class="q rise" style="--d:${0.5 + i * 0.5}s"><p class="qq">${esc(q.q)}</p>${q.options.map((o) => `
          <div class="opt${o.pct === best ? " best" : ""}"><span class="ol">${esc(o.label)}</span><span class="ob"><i class="grow-w" style="width:${o.pct}%;--d:${0.8 + i * 0.5}s"></i></span><span class="op">${o.pct}%</span></div>`).join("")}</div>`;
      }).join("")}
      </div>
      <p class="foot rise" style="--d:3s">프로필 답 ${num(Math.max(...d.profile.map((q) => q.n)))}명 기준 · 마니또가 대상에게 남긴 단서이기도 해요</p>`);
  }

  // 공감 많은 후기: 아래 순위부터 1위까지(글이 길면 더 오래 보인다)
  const revs = d.topReviews.map((r, i) => ({ ...r, rank: i + 1 })).reverse();
  revs.forEach((r) => {
    const len = r.text.length + (r.thanks?.length || 0);
    const dur = Math.round(Math.min(15, 7 + len / 30));
    const size = len > 260 ? "s" : len > 140 ? "m" : "l";
    add(`s-review size-${size}`, dur, `
      <p class="kicker rise" style="--d:.1s">${icon("heart")} 공감을 가장 많이 받은 후기</p>
      <p class="rank pop" style="--d:.4s">${r.rank}위 <span>♥ ${count(r.likes, 0.4)}</span></p>
      <div class="quote rise" style="--d:.9s"><p>“${esc(r.text)}”</p></div>
      ${r.thanks ? `<div class="reply rise" style="--d:2.2s"><span>마니또에게 보낸 답장</span><p>${esc(r.thanks)}</p></div>` : ""}`);
  });

  add("s-end", 8, `
    <p class="kicker rise" style="--d:.2s">${num(d.people)}명의 마니또, 3주 동안 고마웠어요</p>
    <h1 class="rise" style="--d:.8s">이제, <em>정체</em>를 공개합니다</h1>
    ${chars("rise")}`);
  return out;
}

export function renderHtml(d, { fontDir } = {}) {
  let seed = 11;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const flakes = Array.from({ length: 90 }, () => {
    const size = 3 + Math.floor(rnd() * 6);
    return `<i class="flake" style="left:${(rnd() * 100).toFixed(2)}%;width:${size}px;height:${size}px;opacity:${(0.35 + rnd() * 0.5).toFixed(2)};animation-duration:${(9 + rnd() * 10).toFixed(1)}s;animation-delay:-${(rnd() * 19).toFixed(1)}s"></i>`;
  }).join("");
  const lights = Array.from({ length: 38 }, (_, i) => `<i class="l${i % 4}" style="animation-delay:-${(i % 4) * 0.4}s"></i>`).join("");
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>S1FA 마니또 3주 결산</title>${fontCss(fontDir)}
<style>
  :root { --ink:#1d2029; --paper:#fbfbf7; --paper2:#eceadf; --blue:#3d6ea8; --blued:#274a75; --red:#c0392b; --green:#2e8b4f; --gold:#e8b83b; --night:#16213a; }
  * { box-sizing:border-box; }
  html, body { margin:0; height:100%; background:#05070d; overflow:hidden; }
  body { font-family:"Galmuri11","Malgun Gothic","Apple SD Gothic Neo",sans-serif; color:#fff; word-break:keep-all; overflow-wrap:anywhere; }
  #stage { position:absolute; left:50%; top:50%; width:${W}px; height:${H}px; transform-origin:0 0; overflow:hidden;
    background: radial-gradient(circle at 20% 10%, #22305299 0 2px, transparent 3px) 0 0/46px 46px, radial-gradient(ellipse at 50% 0%, #26365e, var(--night) 70%); }
  .bg { position:absolute; inset:0; pointer-events:none; }
  .flake { position:absolute; top:-12px; background:#fff; border-radius:50%; box-shadow:0 0 6px rgba(255,255,255,.6); animation: fall linear infinite; }
  @keyframes fall { from { transform: translate(0, -20px); } 50% { transform: translate(18px, 560px); } to { transform: translate(0, 1110px); } }
  .lights { position:absolute; left:0; right:0; top:0; display:flex; justify-content:space-between; padding:0 18px; border-top:4px solid #0d1426; z-index:3; }
  .lights i { width:20px; height:28px; border-radius:50% 50% 45% 45%; margin-top:-2px; box-shadow:0 0 16px 3px currentColor; animation: blink 1.6s ease-in-out infinite; }
  .l0 { background:#ff6b6b; color:#ff6b6b; } .l1 { background:#ffd25a; color:#ffd25a; } .l2 { background:#5fd38d; color:#5fd38d; } .l3 { background:#7fb6ff; color:#7fb6ff; }
  @keyframes blink { 50% { opacity:.45; } }
  .snowbank { position:absolute; left:0; right:0; bottom:0; height:60px; background:#f4f8ff; border-radius:60% 40% 0 0 / 46px 36px 0 0; box-shadow:0 -5px 0 #d9e6f7 inset; }
  .sample { position:absolute; top:70px; right:-110px; transform:rotate(35deg); background:var(--red); color:#fff; font-size:30px; padding:12px 140px; border:3px solid #fff; z-index:9; }

  .scene { position:absolute; inset:0; padding:110px 140px 120px; display:none; flex-direction:column; align-items:center; justify-content:center; gap:28px; text-align:center; z-index:2; }
  .scene.on { display:flex; }
  h1 { margin:0; font-size:132px; line-height:1.15; text-shadow:0 8px 0 #0b1122; }
  h1 em, h2 em { font-style:normal; color:var(--gold); }
  h2 { margin:0; font-size:76px; text-shadow:0 6px 0 #0b1122; }
  .kicker { margin:0; color:var(--gold); font-size:44px; letter-spacing:2px; display:flex; align-items:center; gap:14px; }
  .sub { margin:0; font-size:44px; color:#c9d6f0; } .sub b { color:var(--gold); }
  .sub2 { margin:-8px 0 0; font-size:36px; color:#c9d6f0; }
  .foot { margin:0; font-size:36px; color:#c9d6f0; } .foot b { color:var(--gold); }
  .big-foot { font-size:44px; color:#fff; }
  .ico { width:56px; height:56px; image-rendering:pixelated; }
  .chars { display:flex; gap:40px; margin-top:20px; } .chars img { width:150px; height:150px; image-rendering:pixelated; }
  .chars.small img { width:104px; height:104px; }

  .tiles { display:grid; grid-template-columns:repeat(3, 1fr); gap:30px; width:100%; }
  .tiles.n4 { grid-template-columns:repeat(4, 1fr); }
  .tile { background:var(--paper); color:var(--ink); border:6px solid var(--ink); border-radius:22px; box-shadow:0 10px 0 rgba(0,0,0,.45); padding:26px 18px; }
  .tile .big { margin:8px 0 4px; font-size:96px; line-height:1; color:var(--red); } .tile .big small { font-size:38px; color:var(--ink); margin-left:4px; }
  .tile .label { margin:0; font-size:36px; color:#4a4f5c; }

  .cols { display:flex; gap:120px; align-items:flex-end; height:560px; }
  .col { display:flex; flex-direction:column; align-items:center; gap:14px; width:220px; height:100%; justify-content:flex-end; }
  .col .pct { margin:0; font-size:88px; line-height:1; color:var(--gold); } .col .pct small { font-size:40px; }
  .vbar { width:150px; height:360px; border:6px solid #0b1122; border-radius:16px; background:#0e1730; display:flex; align-items:flex-end; overflow:hidden; }
  .vbar i { display:block; width:100%; background:linear-gradient(180deg, #7ee2a0, var(--green)); }
  .vbar.blue i { background:linear-gradient(180deg, #a9d2ff, var(--blue)); }
  .col .label { margin:0; font-size:44px; }

  .rows { display:grid; gap:34px; width:100%; }
  .row { display:flex; align-items:center; gap:26px; } .row .wk { width:170px; font-size:46px; text-align:right; flex:none; }
  .stack { flex:1; display:flex; height:96px; border:6px solid #0b1122; border-radius:16px; overflow:hidden; background:#0e1730; }
  .stack i, .split i { display:flex; align-items:center; justify-content:center; font-style:normal; white-space:nowrap; overflow:hidden; font-size:34px; color:#fff; }
  .lv-easy { background:#5fb37c; } .lv-normal { background:var(--blue); } .lv-hard { background:var(--red); } .lv-praise { background:var(--gold); color:var(--ink) !important; }
  .gold-line { margin:0; font-size:52px; color:#ffe58a; text-shadow:0 0 18px rgba(255,214,90,.7); }

  .podium { display:flex; gap:40px; align-items:flex-end; }
  .place { width:470px; background:var(--paper); color:var(--ink); border:6px solid var(--ink); border-radius:24px; box-shadow:0 10px 0 rgba(0,0,0,.45); padding:34px 26px 30px; display:flex; flex-direction:column; align-items:center; gap:16px; }
  .place.p1 { min-height:520px; background:linear-gradient(180deg, #fffbe6, #ffe38a); } .place.p2 { min-height:440px; } .place.p3 { min-height:380px; }
  .medal { width:96px; height:96px; border-radius:50%; background:var(--gold); border:5px solid var(--ink); display:flex; align-items:center; justify-content:center; font-size:56px; }
  .place.p2 .medal { background:#d7dde6; } .place.p3 .medal { background:#e0a878; }
  .lv-tag { font-size:28px; padding:4px 14px; border-radius:10px; border:3px solid var(--ink); color:#fff; }
  .place .title { margin:0; font-size:42px; line-height:1.3; } .place .who { margin:auto 0 0; font-size:34px; color:#4a4f5c; } .place .who b { color:var(--red); font-size:46px; }

  .split { display:flex; width:100%; height:150px; border:6px solid #0b1122; border-radius:20px; overflow:hidden; background:#0e1730; }
  .split i { font-size:44px; } .split .site { background:var(--blue); } .split .real { background:#d0763b; }

  .headline { margin:0; font-size:64px; line-height:1.3; } .headline b { color:var(--gold); }
  .line { margin:0; font-size:46px; color:#e6edfb; } .line b { color:var(--gold); }
  .firsts { margin-top:16px; background:rgba(255,255,255,.08); border:3px solid rgba(255,255,255,.25); border-radius:18px; padding:22px 34px; display:flex; flex-wrap:wrap; gap:16px 40px; justify-content:center; font-size:34px; }
  .firsts p { width:100%; margin:0; color:#c9d6f0; } .firsts b { color:#fff; }

  .hist { display:flex; gap:12px; align-items:flex-end; height:430px; width:100%; }
  .hcol { flex:1; height:100%; display:flex; flex-direction:column; justify-content:flex-end; align-items:center; gap:10px; }
  .hcol i { display:block; width:100%; min-height:4px; border-radius:8px 8px 0 0; background:#5d7fb8; }
  .hcol.top i { background:var(--gold); box-shadow:0 0 22px rgba(255,214,90,.7); }
  .hcol span { height:34px; font-size:28px; color:#c9d6f0; }

  .qs { display:grid; grid-template-columns:repeat(3, 1fr); gap:34px; width:100%; text-align:left; }
  .q { background:var(--paper); color:var(--ink); border:6px solid var(--ink); border-radius:22px; box-shadow:0 10px 0 rgba(0,0,0,.45); padding:32px 28px; display:grid; gap:20px; align-content:start; }
  .qq { margin:0 0 6px; font-size:44px; color:var(--blued); }
  .opt { display:grid; grid-template-columns: 1fr 130px 92px; align-items:center; gap:12px; font-size:34px; }
  .opt .ob { height:30px; border:3px solid var(--ink); border-radius:8px; background:var(--paper2); overflow:hidden; } .opt .ob i { display:block; height:100%; background:var(--blue); }
  .opt .op { text-align:right; } .opt.best { font-weight:700; } .opt.best .ob i { background:var(--red); } .opt.best .op { color:var(--red); }

  .s-review { gap:30px; }
  .s-review .rank { margin:0; font-size:72px; } .s-review .rank span { color:#ff8b7e; margin-left:18px; } .s-review .rank b { color:#ff8b7e; }
  .quote { max-width:1500px; background:var(--paper); color:var(--ink); border:6px solid var(--ink); border-radius:28px; box-shadow:0 12px 0 rgba(0,0,0,.45); padding:44px 60px; }
  .quote p { margin:0; font-size:56px; line-height:1.55; white-space:pre-line; }
  .size-m .quote p { font-size:46px; } .size-s .quote p { font-size:36px; }
  .reply { max-width:1300px; background:#fff3cf; color:var(--ink); border:5px solid var(--ink); border-radius:22px; padding:22px 40px; text-align:left; }
  .reply span { font-size:28px; color:#6b4b00; } .reply p { margin:6px 0 0; font-size:40px; line-height:1.45; white-space:pre-line; }
  .size-s .reply p { font-size:32px; }

  .rise { animation: rise .9s cubic-bezier(.2,.9,.3,1.15) both; animation-delay: var(--d, 0s); }
  .pop { animation: pop .7s cubic-bezier(.2,1.4,.4,1) both; animation-delay: var(--d, 0s); }
  .grow-w { animation: growW 1.3s cubic-bezier(.2,.8,.3,1) both; animation-delay: var(--d, 0s); }
  .grow-h { animation: growH 1.3s cubic-bezier(.2,.8,.3,1) both; animation-delay: var(--d, 0s); }
  .bounce { animation: bounce 1.4s ease-in-out infinite; animation-delay: var(--d, 0s); }
  @keyframes rise { from { opacity:0; transform:translateY(46px); } to { opacity:1; transform:none; } }
  @keyframes pop { from { opacity:0; transform:scale(.6); } to { opacity:1; transform:none; } }
  @keyframes growW { from { width:0; } }
  @keyframes growH { from { height:0; } }
  @keyframes bounce { 0%, 100% { transform:translateY(0); } 50% { transform:translateY(-22px); } }

  #bar { position:fixed; left:0; bottom:0; height:6px; background:var(--gold); width:0; z-index:20; }
  #hint { position:fixed; inset:0; display:flex; align-items:center; justify-content:center; z-index:30; background:rgba(5,7,13,.55); color:#fff; font-size:22px; text-align:center; line-height:1.7; cursor:pointer; }
  #hint b { color:var(--gold); }
  .capture #bar, .capture #hint { display:none !important; }
</style></head><body>
<div id="stage">
  <div class="bg">${flakes}<div class="snowbank"></div></div>
  <div class="lights">${lights}</div>
  ${d.sample ? `<div class="sample">예시 숫자 · 실제 아님</div>` : ""}
  ${scenes(d).join("\n")}
</div>
<div id="bar"></div>
<div id="hint"><div><b>S1FA 마니또 3주 결산</b><br>스페이스 또는 클릭: 재생 · 멈춤<br>← → 이전·다음 장면 · R 처음부터 · F 전체 화면</div></div>
<script>
(function () {
  var stage = document.getElementById("stage");
  var scenes = Array.prototype.slice.call(document.querySelectorAll(".scene"));
  var durs = scenes.map(function (s) { return Number(s.dataset.dur); });
  var starts = []; var acc = 0;
  durs.forEach(function (x) { starts.push(acc); acc += x; });
  var TOTAL = acc, FADE = 0.6, cur = -1;
  var capture = /[?&]capture/.test(location.search);
  if (capture) document.documentElement.classList.add("capture");
  function fit() {
    var k = Math.min(innerWidth / ${W}, innerHeight / ${H});
    stage.style.transform = "scale(" + k + ") translate(-50%, -50%)";
  }
  addEventListener("resize", fit); fit();
  var bg = document.querySelector(".bg").getAnimations({ subtree: true }).concat(document.querySelector(".lights").getAnimations({ subtree: true }));
  function ease(x) { return 1 - Math.pow(1 - x, 3); }
  function sceneAt(t) { for (var i = scenes.length - 1; i >= 0; i--) if (t >= starts[i]) return i; return 0; }
  // t초의 모습(재생할 때와 영상으로 찍을 때가 같은 함수)
  function frame(t) {
    t = Math.max(0, Math.min(TOTAL - 0.001, t));
    var i = sceneAt(t);
    if (i !== cur) {
      scenes.forEach(function (s, k) { s.classList.toggle("on", k === i); });
      cur = i;
      getComputedStyle(scenes[i]).opacity; // 애니메이션이 만들어지게
    }
    var s = scenes[i], local = t - starts[i];
    var fin = Math.min(1, local / FADE), fout = Math.min(1, (durs[i] - local) / FADE);
    s.style.opacity = i === scenes.length - 1 ? fin : Math.min(fin, fout);
    s.getAnimations({ subtree: true }).forEach(function (a) { a.pause(); a.currentTime = local * 1000; });
    s.querySelectorAll("[data-to]").forEach(function (el) {
      var p = Math.max(0, Math.min(1, (local - Number(el.dataset.delay || 0)) / 1.4));
      el.textContent = Math.round(Number(el.dataset.to) * ease(p)).toLocaleString("ko-KR");
    });
    bg.forEach(function (a) { a.pause(); a.currentTime = t * 1000; });
    document.getElementById("bar").style.width = (t / TOTAL * 100) + "%";
  }
  window.RECAP = { total: TOTAL, frame: frame, scenes: scenes.length };
  var playing = false, at = 0, t0 = 0;
  var hint = document.getElementById("hint");
  function play() { if (at >= TOTAL - 0.01) at = 0; t0 = performance.now() - at * 1000; playing = true; hint.style.display = "none"; }
  function pause() { playing = false; }
  function jump(x) { at = Math.max(0, Math.min(TOTAL - 0.01, x)); t0 = performance.now() - at * 1000; frame(at); }
  function loop(now) {
    if (playing) { at = (now - t0) / 1000; if (at >= TOTAL) { at = TOTAL; playing = false; } frame(at); }
    requestAnimationFrame(loop);
  }
  frame(0);
  if (!capture) {
    requestAnimationFrame(loop);
    if (/[?&]autoplay/.test(location.search)) play();
    document.addEventListener("click", function () { playing ? pause() : play(); });
    document.addEventListener("keydown", function (e) {
      if (e.key === " ") { e.preventDefault(); playing ? pause() : play(); }
      else if (e.key === "ArrowRight") jump(starts[Math.min(cur + 1, scenes.length - 1)]);
      else if (e.key === "ArrowLeft") jump(at - starts[cur] > 1 ? starts[cur] : starts[Math.max(cur - 1, 0)]);
      else if (e.key === "r" || e.key === "R") jump(0);
      else if (e.key === "f" || e.key === "F") { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(function () {}); }
    });
  }
})();
</script>
</body></html>`;
}

// 틀기 전에 읽어 볼 것: 후기 글(이름이 들어 있으면 --exclude로 뺀다)과 숫자 요약
export function checkText(d) {
  const lines = [
    "S1FA 마니또 3주 결산 영상 — 틀기 전에 읽어 볼 것",
    "",
    "1. 공감 많은 후기 (익명 피드에 공개된 글). 이름이나 마니또를 짐작할 내용이 있으면 아래 ID를 --exclude로 빼고 다시 만드세요.",
    "   예: node tools/recap/recap.mjs 백업.json --out 폴더 --exclude ID1,ID2",
    "",
    ...(d.topReviews.length ? d.topReviews.flatMap((r, i) => [
      `[${i + 1}위] ♥${r.likes}  ID: ${r.id}`,
      `  후기: ${r.text.split("\n").join("\n        ")}`,
      ...(r.thanks ? [`  답장: ${r.thanks.split("\n").join("\n        ")}`] : []),
      "",
    ]) : ["  (공감을 받은 후기가 없어 후기 장면이 없어요)", ""]),
    "2. 숫자",
    `  함께한 사람 ${d.people}명 · 완료한 미션 ${d.missions}번 · 오간 쪽지 ${d.notes}통 · 인증 후기 ${d.reviews}개 · 공감 ${d.likes}번 · 한마디 ${d.toManito}번 · 수호천사 미션 ${d.angelMissions}건`,
    `  주차별 완료율 ${d.weeks.map((w) => `${w.week}주차 ${w.completion}%`).join(" · ")} · 대상이 인증한 비율 ${d.verifiedPct}%`,
    `  주차별 추측 참여율 ${d.weeks.map((w) => `${w.week}주차 ${w.guessPct}%`).join(" · ")} (정답 수는 넣지 않음 — 발표 화면 "명탐정"에서)`,
    `  마감 1시간 전 완료 ${d.rush.lastHourPct}% · 마감 뒤 ${d.rush.afterDue}건 · 새벽(0~6시) ${d.night ? `${d.night.count}건, 가장 늦은 ${d.night.latest}` : "없음"} · 가장 바빴던 시간 ${d.busiestHour != null ? hourWord(d.busiestHour) : "-"}`,
    "",
    "3. 영상에 넣지 않은 것: 이름, 누가 누구의 마니또인지, 파트별 숫자, 추측 정답 수, 칭호·상 받은 사람.",
  ];
  return lines.join("\n");
}

const hasFfmpeg = (bin) => spawnSync(bin, ["-version"], { stdio: "ignore" }).status === 0;

async function makeVideo(htmlPath, outDir, { fps, ffmpeg }) {
  const { chromium } = createRequire(import.meta.url)("playwright"); // 전역에 설치된 Playwright도 찾게(require는 NODE_PATH를 본다)
  const browser = await chromium.launch();
  const url = pathToFileURL(htmlPath).href;
  try {
    if (hasFfmpeg(ffmpeg)) {
      // 한 장면씩 시각을 정해 찍는다(컴퓨터가 느려도 끊기지 않는다)
      const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
      await page.goto(`${url}?capture`);
      await page.evaluate(() => document.fonts.ready);
      const total = await page.evaluate(() => window.RECAP.total);
      const frames = Math.ceil(total * fps);
      const mp4 = path.join(outDir, "recap.mp4");
      const proc = spawn(ffmpeg, ["-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(fps), "-c:v", "mjpeg", "-i", "-",
        "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18", "-preset", "medium", "-movflags", "+faststart", mp4], { stdio: ["pipe", "inherit", "inherit"] });
      const done = once(proc, "exit");
      let shown = -1;
      for (let i = 0; i < frames; i++) {
        await page.evaluate((t) => window.RECAP.frame(t), i / fps);
        const buf = await page.screenshot({ type: "jpeg", quality: 92 });
        if (!proc.stdin.write(buf)) await once(proc.stdin, "drain");
        const p = Math.floor((i / frames) * 10);
        if (p !== shown) { shown = p; process.stdout.write(`  영상 만드는 중 ${p * 10}%\r`); }
      }
      proc.stdin.end();
      const [code] = await done;
      if (code !== 0) throw new Error(`ffmpeg가 실패했어요(종료 코드 ${code})`);
      console.log(`  영상: ${mp4} (${Math.round(total)}초, ${fps}fps)       `);
      return mp4;
    }
    // ffmpeg가 없으면 실시간으로 녹화한다(webm). 컴퓨터가 바쁘면 끊길 수 있다
    const ctx = await browser.newContext({ viewport: { width: W, height: H }, recordVideo: { dir: outDir, size: { width: W, height: H } } });
    const page = await ctx.newPage();
    await page.goto(`${url}?autoplay`);
    await page.evaluate(() => document.fonts.ready);
    const total = await page.evaluate(() => window.RECAP.total);
    console.log(`  ffmpeg가 없어 실시간으로 녹화해요(${Math.round(total)}초 걸려요)…`);
    await page.waitForTimeout(total * 1000 + 800);
    const video = page.video();
    await ctx.close();
    const webm = path.join(outDir, "recap.webm");
    await video.saveAs(webm);
    await video.delete();
    console.log(`  영상: ${webm} (실시간 녹화 — 앞부분에 빈 화면이 잠깐 있을 수 있어요)`);
    return webm;
  } finally {
    await browser.close();
  }
}

async function main() {
  const o = args(process.argv.slice(2));
  if (!o.out || (!o.sample && !o.backup)) {
    console.error("쓰는 법: node tools/recap/recap.mjs <백업.json> --out <폴더> [--video] [--font-dir <글꼴 폴더>] [--exclude <피드글ID,...>]  또는  --sample --out <폴더>");
    process.exit(1);
  }
  const data = o.sample ? SAMPLE : computeRecap(JSON.parse(fs.readFileSync(o.backup, "utf8")), { topN: o.top, exclude: o.exclude });
  fs.mkdirSync(o.out, { recursive: true });
  const htmlPath = path.join(o.out, "recap.html");
  fs.writeFileSync(path.join(o.out, "recap.json"), JSON.stringify(data, null, 2));
  fs.writeFileSync(htmlPath, renderHtml(data, { fontDir: o.fontDir }));
  fs.writeFileSync(path.join(o.out, "check.txt"), checkText(data));
  console.log(`  슬라이드: ${htmlPath}\n  숫자: ${path.join(o.out, "recap.json")}\n  틀기 전에 읽어 볼 것: ${path.join(o.out, "check.txt")}`);
  if (o.video) await makeVideo(htmlPath, o.out, { fps: o.fps, ffmpeg: o.ffmpeg || "ffmpeg" });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => { console.error(err?.message || err); process.exit(1); });
}
