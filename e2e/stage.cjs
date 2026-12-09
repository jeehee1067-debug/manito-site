// 송년회 발표 화면의 모든 장면을 노트북(1280×720) 크기로 차례로 띄워 사진을 남기고, 한 장에 들어가는지(스크롤 없음) 확인한다.
// 식순 장면(오늘의 식순·카드 쓰기·식순 제목), 결산 영상(식순 1번, 화면마다), 휴대폰 맨 위 "송년회 진행 중 : 지금 차례 …" 줄과
// 짝 공개 때의 "내 차례" 알림(첫 주인공, 방금 공개된 마니또)도 확인한다.
// 집계 결과(results/public)는 에뮬레이터에 직접 넣는다(24명, 3개 파트. STAGE_N=50이면 50명). 이름은 모두 지어낸 것이다.
// 사진: e2e/shots/stage(또는 STAGE_SHOTS=경로). 짝 공개는 앞의 두 쌍만 찍고 나머지는 "남은 짝 건너뛰기"로 넘긴다.
// 화면 크기: STAGE_W·STAGE_H(기본 1280×720), 사진 배율 STAGE_DSF(기본 1). 휴대폰 크기: PHONE_W·PHONE_H(기본 390×780).
// STAGE_PACK=경로면 결산 영상 사진으로 지어낸 그림 대신 그 사진 묶음 파일을 올린다.
// STAGE_SOFT=1이면 넘침을 실패로 치지 않고 적기만 한다(여러 크기를 한꺼번에 살필 때).
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const H = require("./helpers.cjs");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const SHOTS = process.env.STAGE_SHOTS || path.join(__dirname, "shots", "stage");
fs.mkdirSync(SHOTS, { recursive: true });
const FS = `http://127.0.0.1:8080/v1/projects/${H.P}/databases/(default)/documents`;
const owner = { Authorization: "Bearer owner", "Content-Type": "application/json" };
const enc = (v) => (v === null ? { nullValue: null } : typeof v === "number" ? { integerValue: String(v) } : typeof v === "string" ? { stringValue: v } : typeof v === "boolean" ? { booleanValue: v }
  : Array.isArray(v) ? { arrayValue: { values: v.map(enc) } } : { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) } });
const put = async (p, obj, mask = "") => { const r = await fetch(`${FS}/${p}${mask}`, { method: "PATCH", headers: owner, body: JSON.stringify({ fields: Object.fromEntries(Object.entries(obj).map(([k, x]) => [k, enc(x)])) }) }); if (!r.ok) throw new Error(`${p} ${r.status} ${await r.text()}`); };
const get = (p) => fetch(`${FS}/${p}`, { headers: owner }).then((r) => r.json());
const list = (name) => fetch(`${FS}/${name}?pageSize=100`, { headers: owner }).then((r) => r.json()).then((j) => j.documents || []);

const NAMES = "강도윤 권서아 남궁민 노하린 류지안 문채원 백시우 서윤호 송다인 신우진 안소율 양태오 엄지후 오세린 유하준 윤아린 임도현 장예린 전시원 정하율 조은우 차민서 최지아 홍서진".split(" ");
// STAGE_N=50처럼 주면 지어낸 이름을 더해 실제 인원에 가까운 수로 돌린다(사람이 많은 장면도 한 장에 들어가는지). 54명까지
const MORE_FAMILY = "고 구 금 길 도 마 모 민 방 변 봉 석 선 설 소 심 어 여 연 염 예 옥 왕 우 원 위 육 은 인 제".split(" ");
const MORE_GIVEN = "가온 나래 다솜 라온 마루 새봄 한결 하늘".split(" ");
const WANT = Math.min(Number(process.env.STAGE_N || NAMES.length), NAMES.length + MORE_FAMILY.length);
for (let k = 0; NAMES.length < WANT; k++) NAMES.push(MORE_FAMILY[k] + MORE_GIVEN[k % MORE_GIVEN.length]);
const BIG = NAMES.length > 24;
const PARTS = ["가파트", "나파트", "다파트"];

(async () => {
  await H.reset();
  const browser = await chromium.launch();
  const errors = [], dialogs = [];
  const mk = H.maker(browser, errors, dialogs);
  const step = (s) => console.log("▶", s);
  const N = NAMES.length;

  step(`명단 ${N}명 → 배정 → 집계 결과를 직접 넣고 공개 단계로`);
  const admin = await mk("운영자", { width: Number(process.env.STAGE_W || 1280), height: Number(process.env.STAGE_H || 720) }, { deviceScaleFactor: Number(process.env.STAGE_DSF || 1), hasTouch: Boolean(process.env.STAGE_TOUCH) }); // STAGE_TOUCH=1: 터치 기기(아이패드)처럼 — 아래 줄 단추가 커진다
  const inv = await H.setupAdmin(admin, NAMES.map((n, i) => `${n}\t${PARTS[i % 3]}\tuser${i + 1}`));
  const pidOf = Object.fromEntries((await list("roster")).map((d) => [d.fields.name.stringValue, d.name.split("/").pop()]));
  const nameOf = Object.fromEntries(Object.entries(pidOf).map(([n, pid]) => [pid, n]));
  const P = (k) => pidOf[NAMES[k - 1]];
  const pairs = (await list("assignments")).map((d) => ({ giverPid: d.name.split("/").pop(), receiverPid: d.fields.receiverPid.stringValue }));
  assert.equal(pairs.length, N);
  // 휴대폰 두 대: 짝 공개의 첫 주인공(이름순 처음인 받는 사람)과 그 사람의 마니또(방금 공개돼 다음 차례가 되는 사람)
  const giverOfName = Object.fromEntries(pairs.map((p) => [nameOf[p.receiverPid], nameOf[p.giverPid]]));
  const FIRST = [...NAMES].sort((a, b) => a.localeCompare(b, "ko"))[0];
  const SECOND = giverOfName[FIRST];
  // 휴대폰 크기: 기본은 세로 폰. PHONE_W·PHONE_H로 폴드(344×882, 펼치면 690×829)·태블릿(834×1194)도 돌려 본다
  const PHONE = { width: Number(process.env.PHONE_W || 390), height: Number(process.env.PHONE_H || 780) };
  // 휴대폰 화면이 옆으로 넘치지 않는지(가로 스크롤이 생기면 글이 잘려 보인다)
  const noSide = async (page, what) => {
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (over > 1) {
      if (process.env.STAGE_SOFT) console.log(`  [옆으로 넘침] ${what}: ${over}px`);
      else assert.fail(`${what}: 휴대폰 화면이 옆으로 ${over}px 넘쳐요`);
    }
  };
  const phoneA = await mk(FIRST, PHONE);
  await H.signup(phoneA, inv[FIRST], "first@example.com");
  const phoneB = await mk(SECOND, PHONE);
  await H.signup(phoneB, inv[SECOND], "second@example.com");
  console.log(`  휴대폰: 첫 주인공 ${FIRST}, 그 마니또 ${SECOND}`);
  for (let k = 1; k <= N; k++) await put(`avatars/${P(k)}`, { avatar: (k * 3) % 8, n: 1 });

  const T = await import("../src/lib/titles.js");
  const { MISSION_CARDS } = await import("../src/lib/constants.js");
  const card = (level, i) => MISSION_CARDS[level][i % MISSION_CARDS[level].length].text;
  const tickets = Object.fromEntries(NAMES.map((n, i) => [pidOf[n], Math.max(3, 17 - Math.floor(i * 0.6))]));
  const giverOf = Object.fromEntries(pairs.map((p) => [p.receiverPid, p.giverPid]));
  // 지목: 앞의 절반은 맞히고(그중 일부는 일찍부터), 나머지는 다른 사람을 찍음
  const guesses = {}, noticed = {};
  pairs.forEach((p, i) => {
    if (i % 2 === 0) { guesses[p.receiverPid] = p.giverPid; noticed[p.receiverPid] = i % 4 === 0 ? 1 : 4; }
    else guesses[p.receiverPid] = pairs[(i + 3) % N].giverPid;
  });
  const story = Object.fromEntries(pairs.map((p, i) => [p.giverPid, [
    { slot: 1, level: ["easy", "normal", "hard"][i % 3], text: card(["easy", "normal", "hard"][i % 3], i), done: true, redeemed: true },
    { slot: 2, level: ["normal", "hard"][i % 2], text: card(["normal", "hard"][i % 2], i + 1), done: true, redeemed: i % 5 !== 0 },
    { slot: 3, level: i % 3 === 0 ? "praise" : "hard", text: i % 3 === 0 ? "올해의 칭찬 한 줄" : card("hard", i + 2), done: true, redeemed: i % 4 !== 0 },
  ]]));
  const praises = pairs.slice(0, BIG ? N - 5 : 18).map((p, i) => ({ receiverPid: p.receiverPid, message: [
    "회의 때마다 차분하게 정리해 주셔서 늘 든든했어요. 올해도 정말 고생 많으셨어요!",
    "웃는 얼굴로 먼저 인사해 주셔서 아침마다 기분이 좋아졌어요.",
    "바쁜 와중에도 질문하면 끝까지 설명해 주셔서 감사했어요.",
    "늘 꼼꼼하게 챙겨 주시는 모습 보고 많이 배웠습니다.",
    "분위기 메이커! 덕분에 사무실이 따뜻했어요.",
    "어려운 일도 척척 해내시는 모습이 멋져요. 내년에도 함께해요!",
  ][i % 6] }));
  const reviewRank = [
    { code: "AAAA", review: "매주 책상에 놓인 간식과 쪽지 덕분에 3주가 정말 즐거웠어요. 누군지 너무 궁금했는데 드디어!", receiverPid: P(6), likes: 14 },
    { code: "BBBB", review: "실황 중계 쪽지 읽고 사무실에서 혼자 웃었어요. 고마워요!", receiverPid: P(9), likes: 11 },
  ];
  // 소개하고 싶은 후기(3등 다음 장면, 쓴 사람 이름과 함께): 같은 사람이 쓴 두 편은 한 장면에 묶이고, 한도(500자)에 가까운 긴 글과
  // 작성자가 없는 줄(예전 집계 모양 — 이름 없이 한 편에 한 장면)도 한 장에 들어가는지 본다
  const LONG = "첫 주에는 책상 위에 귤 하나와 쪽지가 놓여 있었어요. 누가 두고 갔는지 한참 두리번거렸는데 아무도 눈을 안 마주치더라고요. ";
  const reviewShow = [
    { slot: 1, likes: 3, pid: P(14), review: "쪽지 한 장에 하루가 달라졌어요. 고마워요, 마니또!" },
    { slot: 2, likes: 7, pid: P(14), review: LONG + "둘째 주에는 방탈출 쪽지를 풀다가 점심시간이 다 갔고, 마지막 답이 제 자리 서랍 손잡이에 붙어 있어서 혼자 웃었습니다. 준비하느라 얼마나 애썼을지 생각하니 마음이 따뜻해졌어요." },
    { slot: 3, likes: 5, pid: P(17), review: (LONG.repeat(6) + "3주 동안 매일 출근이 기다려졌어요. 정말 고마웠습니다!").slice(0, 500) },
    { slot: 2, likes: 2, review: "간식 꾸러미에 붙은 손글씨 메모를 아직도 모니터에 붙여 두었어요." },
    // 한 사람이 3주 모두 길게 쓴 경우(합쳐 약 700자): 넓은 화면은 세 칸으로 한 장에, 좁은 화면은 아래로 이어져 넘치면 밀어서 본다
    { slot: 1, likes: 4, pid: P(19), review: (LONG.repeat(5) + "정말 고마웠어요!").slice(0, 360) },
    { slot: 2, likes: 6, pid: P(19), review: (LONG.repeat(3) + "덕분에 한 주가 즐거웠습니다.").slice(0, 200) },
    { slot: 3, likes: 1, pid: P(19), review: (LONG.repeat(2) + "끝까지 챙겨 주셔서 고맙습니다.").slice(0, 140) },
  ];
  const shareScenes = [
    { name: NAMES[13], rows: [reviewShow[0], reviewShow[1]] },
    { name: NAMES[16], rows: [reviewShow[2]] },
    { name: null, rows: [reviewShow[3]] },
    { name: NAMES[18], rows: [reviewShow[4], reviewShow[5], reviewShow[6]], scroll: true },
  ];
  const titleOf = (key, winners, value = 0) => ({ ...T.TITLES.find((t) => t.key === key), winners, value });
  const titles = [
    titleOf("challenge", [P(3), P(5)], 3),
    titleOf("gold", [7, 8, 12].concat(BIG ? NAMES.map((_, i) => i + 1).filter((k) => k > 24 && k % 3 === 0) : []).map(P)),
    titleOf("notes", [P(11)], 9),
    titleOf("invisible", [4, 10, 13, 14, 15, 16, 17, 18, 19].concat(BIG ? NAMES.map((_, i) => i + 1).filter((k) => k > 24 && k % 2 === 1) : []).map(P)),
  ];
  const goldWinners = { 2: [5, 6, 7, 8, 9].map(P), 3: [11, 12, 13, 14, 15].map(P) };
  const partBoard = [
    { part: "가파트", members: 8, done: 24, max: 24, winner: true },
    { part: "나파트", members: 8, done: 23, max: 24, winner: false },
    { part: "다파트", members: 8, done: 21, max: 24, winner: false },
  ];
  await put("results/public", {
    pairs, tickets, ticketDetail: {}, draws: {}, step: 0, praises, partBoard, tieBreak: { [P(2)]: 12, [P(3)]: 8 },
    bestReview: reviewRank[0], reviewRank, guesses, noticed, story,
    stats: { people: N, missions: 70, notes: 46, reviews: 64, likes: 312, toManito: 98, angelMissions: 1, correct: 12, guessed: 23, angelVolunteers: 18,
      recap: {
        weeks: { 1: 96, 2: 92, 3: 100 }, levels: { easy: 14, normal: 26, hard: 20, gold: 6, praise: 5 }, how: { real: 31, site: 35 }, cost: 17,
        popular: [{ title: "방탈출 쪽지", level: "normal", gold: false, n: 9 }, { title: "마니또 카페", level: "hard", gold: true, n: 4 }, { title: "대상 책상 위에 간식 하나 몰래 두기", level: "normal", gold: false, n: 4 }],
        messages: 182, chars: 23418, notes: 46, praise: 24, toManito: 98, guesses: 61, faces: NAMES.map((n) => pidOf[n]),
      } },
    angels: [{ angelPid: P(20), done: 1, order: 1 }], titles, goldWinners, reviewShow,
  });
  await put("config/app", { phase: 5, week: 3 }, "?updateMask.fieldPaths=phase&updateMask.fieldPaths=week");

  await admin.reload();
  step("결산 영상 사진: 지어낸 그림 묶음 파일을 운영 화면에서 올리고 미리 보기");
  // 사진은 저장소에 넣지 않는다 — 여기서는 브라우저에서 그린 색 그림을 쓴다(세로 사진 600×800, 모아 보기 240×320)
  const drawn = (w, h, hue, label) => admin.evaluate(([w2, h2, hue2, label2]) => {
    const c = document.createElement("canvas"); c.width = w2; c.height = h2;
    const g = c.getContext("2d");
    const grad = g.createLinearGradient(0, 0, w2, h2);
    grad.addColorStop(0, `hsl(${hue2} 70% 62%)`); grad.addColorStop(1, `hsl(${(hue2 + 60) % 360} 70% 38%)`);
    g.fillStyle = grad; g.fillRect(0, 0, w2, h2);
    g.fillStyle = "rgba(255,255,255,.85)"; g.beginPath(); g.arc(w2 / 2, h2 / 2, Math.min(w2, h2) / 4, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#222"; g.font = `bold ${Math.round(Math.min(w2, h2) / 6)}px sans-serif`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(label2, w2 / 2, h2 / 2);
    return c.toDataURL("image/jpeg", 0.8);
  }, [w, h, hue, label]);
  const PHOTO_ITEMS = [
    { date: "11/20 (금)", title: "책상 위의 깜짝 간식", caption: "출근해 보니 간식과 쪽지가 놓여 있었어요", review: "아침부터 기분이 좋아졌어요. 누군지 몰라도 고마워요!", week: 1, likes: 6, n: 1 },
    { date: "11/27 (금)", title: "직접 만든 상장과 그림", caption: "하나뿐인 상장을 받았어요", review: (LONG + "상장 문구를 읽다가 웃음이 터졌고, 그림까지 직접 그려 주셔서 자리에 붙여 두었어요. 볼 때마다 힘이 나요. ").repeat(2).slice(0, 300), week: 2, likes: 9, n: 2 },
    { date: "12/4 (금)", title: "후기 없는 사진", caption: "글 없이 사진만 있는 화면", review: "", n: 1 },
  ];
  const packItems = [];
  for (const [i, x] of (process.env.STAGE_PACK ? [] : PHOTO_ITEMS).entries()) {
    const { n, ...meta } = x;
    const imgs = [];
    for (let j = 0; j < n; j++) imgs.push(await drawn(600, 800, i * 90 + j * 40, `${i + 1}${n > 1 ? "-" + (j + 1) : ""}`));
    packItems.push({ ...meta, imgs });
  }
  const thumbs = [];
  for (let j = 0; j < 12; j++) thumbs.push(await drawn(240, 320, j * 30, String(j + 1)));
  const packFile = path.join(os.tmpdir(), `recap-pack-${Date.now()}.json`);
  // STAGE_PACK=경로: 지어낸 그림 대신 그 사진 묶음 파일을 올린다(실제 사진이 한 장에 들어가는지 로컬에서 볼 때 — 사진은 STAGE_SHOTS로 저장소 밖에)
  const pack = process.env.STAGE_PACK ? JSON.parse(fs.readFileSync(process.env.STAGE_PACK, "utf8"))
    : { kind: "manito-recap-photos", items: packItems, grid: { title: "3주 동안의 사진", sub: "메리 크리스마스 & 새해 복 많이 받으세요", thumbs } };
  const PHOTOS = pack.items.length, THUMBS = pack.grid.thumbs.length;
  fs.writeFileSync(packFile, JSON.stringify(pack));
  await H.tab(admin, "운영");
  const photoPanel = H.panel(admin, "결산 영상 사진");
  await photoPanel.getByText("아직 올린 사진이 없어요").waitFor();
  {
    // 다른 파일은 받지 않는다
    const bad = path.join(os.tmpdir(), `recap-bad-${Date.now()}.json`);
    fs.writeFileSync(bad, JSON.stringify({ kind: "other", items: [] }));
    await photoPanel.locator("[data-testid=recap-pack]").setInputFiles(bad);
    await photoPanel.getByText("결산 사진 묶음 파일이 아니에요").waitFor();
    fs.unlinkSync(bad);
  }
  await photoPanel.locator("[data-testid=recap-pack]").setInputFiles(packFile);
  await photoPanel.getByText(`사진 화면 ${PHOTOS}개와 모아 보기 ${THUMBS}장을 올렸어요.`).waitFor({ timeout: 15000 });
  await photoPanel.getByText(`지금 사진 화면 ${PHOTOS}개, 모아 보기 ${THUMBS}장이 올라가 있어요.`).waitFor();
  fs.unlinkSync(packFile);
  {
    // Firestore: 설명 문서 하나(사진은 개수만) + 사진마다 문서 하나
    const index = await get("public/recapPhotos");
    assert.equal(index.fields.n.integerValue, String(PHOTOS));
    assert.equal(index.fields.items.arrayValue.values[1].mapValue.fields.imgs.integerValue, String(pack.items[1].imgs.length), "설명 문서에는 사진 수만");
    for (let i = 0; i < PHOTOS; i++) assert.ok((await get(`public/recapPhoto_${i}`)).fields.imgs.arrayValue.values.length >= 1);
  }
  if (!process.env.STAGE_PACK) {
    // 이미 있는 화면에 사진 한 장 더하기: 사진이 한 장인 화면에만 단추가 있고, 더하면 그 화면이 두 장이 된다(글·모아 보기는 그대로)
    const at = pack.items.findLastIndex((x) => x.imgs.length === 1); // 마지막 화면(글 없이 사진만 있는 화면)에
    const more = path.join(os.tmpdir(), `recap-more-${Date.now()}.jpg`);
    fs.writeFileSync(more, Buffer.from((await drawn(450, 800, 200, "+")).split(",")[1], "base64"));
    assert.equal(await photoPanel.getByRole("button", { name: "이 화면에 사진 더하기" }).count(), pack.items.filter((x) => x.imgs.length === 1).length, "사진이 한 장인 화면에만 더하기 단추");
    await photoPanel.locator(".recap-admin-list li").nth(at).getByRole("button", { name: "이 화면에 사진 더하기" }).click(); // 파일 고르기 창은 열리지 않고(검증 환경) 어느 화면인지만 정해진다
    await photoPanel.locator("[data-testid=recap-more]").setInputFiles(more);
    await photoPanel.getByText(`${at + 1}번째 화면 "${pack.items[at].title}"에 사진을 더했어요.`).waitFor({ timeout: 15000 });
    assert.equal((await get(`public/recapPhoto_${at}`)).fields.imgs.arrayValue.values.length, 2, "그 화면의 사진이 두 장");
    await photoPanel.locator(".recap-admin-list li").nth(at).locator("img").nth(1).waitFor(); // 목록을 다시 읽은 뒤 두 장
    assert.equal(await photoPanel.locator(".recap-admin-list li").nth(at).getByRole("button", { name: "이 화면에 사진 더하기" }).count(), 0, "두 장이 되면 더하기 단추가 없다");
    await photoPanel.getByText(`지금 사진 화면 ${PHOTOS}개, 모아 보기 ${THUMBS}장이 올라가 있어요.`).waitFor();
    fs.unlinkSync(more);
  }
  // 영상 미리 보기: 집계와 같은 식으로 지금 자료의 숫자를 읽어 숫자 화면까지 보여 주고, 발표 때처럼 "다음"으로 넘긴다. 아래 줄에 멘트. 아무것도 쓰지 않는다
  const stageBefore = JSON.stringify(await get("public/stage"));
  await photoPanel.getByRole("button", { name: "영상 미리 보기" }).click();
  const preview = admin.getByRole("dialog", { name: "결산 영상 미리 보기" });
  await preview.locator(".recap[data-frame=open]").waitFor({ timeout: 15000 });
  await preview.getByText("미리 보기 · 저장 안 함 · 숫자는").waitFor();
  const cue = preview.locator("[data-testid=recap-cue]");
  assert.match(await cue.innerText(), /정체 공개 전에/, "첫 화면의 멘트");
  // 이 스크립트는 집계 결과를 직접 넣어서(미션 자료 없음) 미리 보기의 숫자 화면 수는 발표 때와 다르다. 숫자가 집계와 같은지는 flow.cjs가 확인한다
  const previewFrames = await preview.locator(".recap-nav button").count();
  assert.ok(previewFrames >= 3 + PHOTOS + 1, "미리 보기: 열기·숫자·맺음말 + 사진 화면 + 모아 보기");
  await admin.waitForTimeout(4500);
  assert.equal(await preview.locator(".recap").getAttribute("data-frame"), "open", "미리 보기도 저절로 넘어가지 않는다");
  await preview.getByRole("button", { name: "다음 ▶" }).click();
  await preview.locator(".recap[data-frame=people]").waitFor();
  await preview.getByText(`결산 화면 2 / ${previewFrames}`).waitFor();
  await admin.waitForTimeout(1500); // 숫자가 다 올라간 뒤
  await admin.screenshot({ path: path.join(SHOTS, "admin-recap-preview-numbers.png") });
  for (let j = 2; j < previewFrames; j++) {
    await preview.getByRole("button", { name: "다음 ▶" }).click();
    await preview.getByText(`결산 화면 ${j + 1} / ${previewFrames}`).waitFor();
    const f = await preview.locator(".recap").getAttribute("data-frame");
    if (f === "photo0") {
      await preview.locator(".recap[data-frame=photo0] .recap-photo-imgs img").waitFor();
      assert.match(await cue.innerText(), /이제 사진으로/, "첫 사진 화면의 멘트");
      await admin.screenshot({ path: path.join(SHOTS, "admin-recap-preview.png") });
    }
  }
  assert.equal(await preview.locator(".recap").getAttribute("data-frame"), "outro", "마지막은 맺음말");
  assert.match(await cue.innerText(), /마니또 정체 공개/, "맺음말의 멘트는 다음 식순으로 잇는다");
  assert.ok(await preview.getByRole("button", { name: "다음 ▶" }).isDisabled(), "마지막 화면에서는 더 넘기지 않는다");
  const previewWords = await preview.innerText();
  for (const n of NAMES) assert.ok(!previewWords.includes(n), "미리 보기에 이름이 없다");
  await preview.getByRole("button", { name: "닫기" }).click();
  await preview.waitFor({ state: "detached" });
  assert.equal(JSON.stringify(await get("public/stage")), stageBefore, "미리 보기는 진행 표시(public/stage)를 쓰지 않는다");
  // 로그인 없이 보는 결산 링크(lib/openRecap.js): 운영자가 만들면 로그인하지 않은 브라우저가 그 주소로 결산 영상만 본다
  await photoPanel.getByRole("button", { name: "로그인 없이 보는 링크 만들기" }).click();
  const openInput = photoPanel.getByLabel("로그인 없이 결산 영상 보기 링크");
  await openInput.waitFor({ timeout: 20000 });
  const openLink = await openInput.inputValue();
  assert.match(openLink, /\?recap=[A-Za-z0-9]{24}$/, "링크에 24자 열쇠");
  assert.ok(dialogs.some((d) => d.includes("링크를 아는 사람은 누구나")), "만들기 전에 누가 볼 수 있는지 확인창");
  await photoPanel.getByText(new RegExp(`링크를 만들었어요 · 숫자는 집계 결과 기준 · 사진 화면 ${PHOTOS}개`)).waitFor();
  const openKey = openLink.split("recap=")[1];
  {
    const main = await get(`open/${openKey}`);
    assert.equal(main.fields.rf.stringValue, "", "발표 전: 화면 이름이 비어 있다");
    for (const k of Object.keys(main.fields.stats.mapValue.fields)) assert.ok(["angelMissions", "likes", "missions", "people", "recap", "reviews"].includes(k), `영상이 쓰는 숫자만(${k})`);
    assert.ok(!JSON.stringify(main).includes(NAMES[0]), "복사한 문서에 이름이 없다");
    for (let i = 0; i < PHOTOS; i++) assert.ok((await get(`open/${openKey}_p${i}`)).fields.imgs.arrayValue.values.length >= 1, "사진도 복사");
  }
  const guestCtx = await browser.newContext({ viewport: { width: 390, height: 780 } }); // 로그인하지 않은 새 브라우저
  const guest = await guestCtx.newPage();
  guest.on("pageerror", (e) => errors.push(`[손님] pageerror ${e.message}`));
  const guestView = (mode) => guest.locator(`.presenter[data-open-mode=${mode}]`);
  await guest.goto(openLink);
  await guestView("wait").locator(".recap[data-frame=open]").waitFor({ timeout: 15000 });
  await guest.getByText("곧 시작해요").waitFor();
  assert.equal(await guest.locator(".recap-nav button:not([disabled])").count(), 0, "손님은 화면을 고를 수 없다");
  {
    // 열쇠가 틀리면 열리지 않는다
    const bad = await guestCtx.newPage();
    await bad.goto(openLink.replace(openKey, "x".repeat(24)));
    await bad.getByText("결산 영상을 열 수 없어요").waitFor({ timeout: 15000 });
    await bad.close();
  }
  await admin.screenshot({ path: path.join(SHOTS, "admin-recap-panel.png"), fullPage: true });
  await H.tab(admin, "결과");
  await H.panel(admin, "발표 화면").getByRole("button", { name: "발표 화면 열기" }).click();
  const pres = admin.locator(".presenter");
  await pres.waitFor();
  const nextBtn = pres.getByRole("button", { name: "다음 ▶" });
  const title = (t) => pres.locator(".pres-title", { hasText: t });
  let shot = 0;
  const fits = async (label) => {
    const [sh, ch] = await pres.evaluate((el) => { const st = el.querySelector(".pres-stage"); return [st.scrollHeight, st.clientHeight]; });
    if (sh > ch + 1 && process.env.STAGE_SOFT) { console.log(`  넘침 ${label}: 내용 ${sh}px, 화면 ${ch}px`); return; }
    assert.ok(sh <= ch + 1, `${label}: 한 장에 들어간다 — 내용 ${sh}px, 화면 ${ch}px`);
  };
  const snap = async (label) => {
    await admin.waitForTimeout(2300); // 나타나는 움직임이 끝난 뒤
    await fits(label);
    shot++;
    await admin.screenshot({ path: path.join(SHOTS, `${String(shot).padStart(2, "0")}-${label}.png`) });
  };
  const next = async () => { await nextBtn.click(); await admin.waitForTimeout(150); };
  // 이펙트가 터지는 순간의 사진(번호 없이 fx-*.png): 장면이 나온 뒤 ms만큼 기다려 찍는다
  const fx = async (label, ms) => { await admin.waitForTimeout(ms); await admin.screenshot({ path: path.join(SHOTS, `fx-${label}.png`) }); };
  const kind = async () => pres.locator(".pres-stage").evaluate((el) => el.innerText.slice(0, 40).replace(/\s+/g, " "));

  // 휴대폰 맨 위 줄(어느 탭에서나)
  const lineOf = (page) => page.locator(".stage-bar .stage-text");
  const phoneLine = async (want) => {
    for (const page of [phoneA, phoneB]) {
      if (want === null) { await page.locator(".stage-bar").waitFor({ state: "detached", timeout: 8000 }); continue; }
      await lineOf(page).filter({ hasText: want }).waitFor({ timeout: 8000 });
    }
  };
  const turnPop = (page) => page.locator(".gold-pop.is-turn");
  // 휴대폰 "발표 따라 보기"(큰 화면이 없어 참여자는 이것으로 본다): 발표 화면과 같은 장면, 넘기는 단추·입력 칸 없음
  const live = (page) => page.locator(".presenter.is-viewer");
  let liveShots = 0;
  // scroll: 넘치면 밀어서 보는 장면(같은 사람의 후기 여러 편을 좁은 화면에서 아래로 이어 놓은 것)은 넘쳐도 실패로 치지 않고 적기만 한다
  const liveSnap = async (label, wait = 1800, { scroll = false } = {}) => {
    await phoneA.waitForTimeout(wait);
    const [sh, ch] = await live(phoneA).evaluate((el) => { const st = el.querySelector(".pres-stage"); return [st.scrollHeight, st.clientHeight]; });
    if (sh > ch + 1) {
      if (process.env.STAGE_SOFT || scroll) console.log(`  [따라 보기 넘침] ${label}: 내용 ${sh}px, 화면 ${ch}px`);
      else assert.fail(`따라 보기 ${label}: 한 장에 들어간다 — 내용 ${sh}px, 화면 ${ch}px`);
    }
    assert.equal(await live(phoneA).locator("input, .name-input").count(), 0, `따라 보기 ${label}: 입력 칸이 없다`);
    assert.equal(await live(phoneA).locator("button:not(.recap-nav button)").count(), 1, `따라 보기 ${label}: 단추는 "목록으로 보기"뿐(결산 영상의 화면 고르기 점은 빼고)`);
    liveShots++;
    await phoneA.screenshot({ path: path.join(SHOTS, `phone-live-${String(liveShots).padStart(2, "0")}-${label}.png`) });
    await noSide(phoneA, `따라 보기 ${label}`);
  };
  const liveTitle = (t) => live(phoneA).locator(".pres-title, .pres-h2", { hasText: t }).first();
  // 휴대폰(세로) 결과 탭 사진: 두 번째 휴대폰은 결과 탭을 열어 둔 채로 따라간다
  const phoneShot = async (label) => {
    await phoneB.waitForTimeout(1500);
    await phoneB.screenshot({ path: path.join(SHOTS, `phone-results-${label}.png`), fullPage: true });
    await noSide(phoneB, `결과 탭 ${label}`);
  };

  step("시작 전: 오늘의 식순 → 카드 쓰기 (휴대폰: 발표가 시작되면 결과 탭으로 옮겨져 따라 보기가 뜬다)");
  await pres.locator(".pres-program").waitFor();
  await snap("program");
  // 두 휴대폰 모두 다른 탭에 있었는데 결과 탭으로 옮겨지고, 발표 화면과 같은 장면이 뜬다
  for (const ph of [phoneA, phoneB]) await live(ph).locator(".pres-program").waitFor({ timeout: 10000 });
  await liveSnap("program");
  // 두 번째 휴대폰은 "목록으로 보기"로 닫고 결과 탭 목록으로 따라간다
  await live(phoneB).getByRole("button", { name: "목록으로 보기" }).click();
  await live(phoneB).waitFor({ state: "detached" });
  await phoneLine("송년회 진행 중 : 곧 시작해요");
  await phoneShot("0-before");
  await phoneB.getByRole("button", { name: "▶ 발표 따라 보기" }).waitFor(); // 다시 여는 단추
  // 첫 번째 휴대폰: 닫고 다른 탭으로 가도(한 번 옮긴 뒤에는 다시 끌려오지 않는다) 맨 위 줄의 "발표 보기"로 돌아온다
  await live(phoneA).getByRole("button", { name: "목록으로 보기" }).click();
  await H.tab(phoneA, "내 미션");
  await next(); await title("카드를 써 주세요").waitFor(); await snap("card-write");
  await phoneLine("송년회 진행 중 : 지금 차례 카드 쓰기");
  assert.equal(await live(phoneA).count(), 0, "다른 탭으로 간 휴대폰은 다시 끌려오지 않는다");
  await phoneA.locator(".stage-bar").getByRole("button", { name: "발표 보기" }).click();
  await liveTitle("카드를 써 주세요").waitFor({ timeout: 8000 });
  await liveSnap("card-write");

  step("식순 1. 결산 영상: 운영자가 '다음'으로 한 장씩 넘기고, 따라 보는 휴대폰이 같은 화면을 보인다(저절로 넘어가지 않는다)");
  await next(); await pres.locator(".recap[data-frame=open]").waitFor();
  await live(phoneA).locator(".recap[data-frame=open]").waitFor({ timeout: 8000 });
  await liveSnap("recap", 600);
  await phoneLine("송년회 진행 중 : 지금 차례 1. 3주 결산의 시간");
  const frames = await pres.locator(".recap-nav button").count();
  assert.equal(frames, 9 + PHOTOS + 1, "결산 영상: 숫자·맺음말 9화면 + 사진 화면 + 모아 보기");
  await pres.getByText(`결산 화면 1 / ${frames}`).waitFor();
  await admin.waitForTimeout(4500); // 예전에는 3.5초 뒤 저절로 넘어갔다
  assert.equal(await pres.locator(".recap").getAttribute("data-frame"), "open", "발표 화면: 저절로 넘어가지 않는다");
  assert.equal(await live(phoneA).locator(".recap").getAttribute("data-frame"), "open", "휴대폰: 저절로 넘어가지 않는다");
  assert.equal(await live(phoneA).locator(".recap-nav button:not([disabled])").count(), 0, "따라 보는 휴대폰은 화면을 고를 수 없다");
  assert.equal((await get("public/stage")).fields.rf.stringValue, "open", "지금 띄운 결산 화면을 진행 표시에 남긴다");
  await guestView("follow").locator(".recap[data-frame=open]").waitFor({ timeout: 8000 }); // 손님: 발표가 결산 영상에 들어오면 따라 보기
  await snap("recap-0-open");
  for (let j = 1; j < frames; j++) {
    await next(); // "다음 ▶"이 결산 화면을 한 장 넘긴다(장면은 그대로)
    await pres.getByText(`결산 화면 ${j + 1} / ${frames}`).waitFor();
    const f = await pres.locator(".recap").getAttribute("data-frame");
    await live(phoneA).locator(`.recap[data-frame=${f}]`).waitFor({ timeout: 8000 }); // 휴대폰이 같은 화면으로 따라온다
    await guestView("follow").locator(`.recap[data-frame=${f}]`).waitFor({ timeout: 8000 }); // 로그인 안 한 손님도 같은 화면
    if (f.startsWith("photo")) await guest.locator(`.recap[data-frame=${f}] .recap-photo-imgs img`).first().waitFor({ timeout: 8000 });
    await snap(`recap-${j}-${f}`);
    if (f.startsWith("photo") || f === "grid") {
      // 사진 화면은 휴대폰(세로)에서도 한 장에 들어가야 한다
      await live(phoneA).locator(`.recap[data-frame=${f}] img`).first().waitFor();
      await liveSnap(`recap-${f}`, 1200);
    }
  }
  // "이전"은 결산 화면을 한 장 되돌리고, 아래 점으로 건너뛰어도 휴대폰이 따라온다
  await pres.getByRole("button", { name: "◀ 이전" }).click();
  await pres.locator(".recap[data-frame=grid]").waitFor();
  await live(phoneA).locator(".recap[data-frame=grid]").waitFor({ timeout: 8000 });
  await pres.locator(".recap-nav button").nth(1).click();
  await pres.locator(".recap[data-frame=people]").waitFor();
  await live(phoneA).locator(".recap[data-frame=people]").waitFor({ timeout: 8000 });
  assert.match(await pres.locator("[data-testid=recap-cue]").innerText(), /누군가의 마니또/, "발표 화면에도 멘트 줄");
  assert.equal(await live(phoneA).locator("[data-testid=recap-cue]").count(), 0, "따라 보는 휴대폰에는 멘트가 없다");
  await pres.locator(".recap-nav button").nth(frames - 1).click();
  await live(phoneA).locator(".recap[data-frame=outro]").waitFor({ timeout: 8000 });
  assert.equal(await pres.locator(".recap[data-frame=outro]").count(), 1, "마지막은 맺음말");
  await pres.locator(".recap .pres-title", { hasText: "3주 동안 정말 고마웠어요!" }).waitFor();
  const words = await pres.locator(".recap").innerText().catch(() => "");
  for (const n of NAMES) assert.ok(!words.includes(n), "결산 영상에 이름이 없다");
  await guestView("follow").locator(".recap[data-frame=outro]").waitFor({ timeout: 8000 });
  for (const n of NAMES) assert.ok(!(await guest.locator("body").innerText()).includes(n), "손님 화면에 이름이 없다");
  await guest.screenshot({ path: path.join(SHOTS, "guest-recap-outro.png") });
  await next(); await snap("parts");
  // 발표가 결산 영상을 지나가면 손님은 각자 다시 볼 수 있다(마니또 공개·시상은 보이지 않는다)
  await guestView("free").waitFor({ timeout: 8000 });
  await guest.getByText("마니또 공개와 시상은 로그인한 화면에서 볼 수 있어요").waitFor();
  assert.equal((await get(`open/${openKey}`)).fields.rf.stringValue, "done");
  await next(); await snap("part-winner");
  await liveSnap("part-winner", 300);

  step("식순 2. 마니또 정체 공개: 첫 주인공·방금 공개된 마니또에게 '내 차례' 알림, 휴대폰 줄에 공개한 짝 수");
  await next(); await snap("chain-intro");
  await phoneLine(`송년회 진행 중 : 지금 차례 2. 마니또 정체 공개 · 0/${N}쌍`);
  await next(); await snap("pair-ask-0");
  await live(phoneA).getByText(`${FIRST}님의 마니또는`).first().waitFor({ timeout: 8000 }).catch(async () => { throw new Error("따라 보기: 누구의 마니또는? 장면 — " + (await live(phoneA).innerText()).slice(0, 80)); });
  await turnPop(phoneA).getByText("지금 내 차례예요!").waitFor({ timeout: 8000 });
  assert.equal(await turnPop(phoneB).count(), 0, "아직 공개 전인 마니또에게는 뜨지 않는다");
  await phoneA.screenshot({ path: path.join(SHOTS, "phone-turn-ask.png") });
  await noSide(phoneA, "phone-turn-ask.png");
  await turnPop(phoneA).getByRole("button", { name: "확인" }).click();
  await next();
  await live(phoneA).locator(".fx-layer .fx-burst").waitFor({ state: "attached", timeout: 8000 }); // 휴대폰에서도 실루엣 → 번쩍 → 색종이
  assert.equal(await turnPop(phoneB).count(), 0, "'내가 공개됐어요' 알림은 공개 연출이 지난 뒤에 뜬다");
  assert.equal(await pres.locator(".fx-layer .fx-burst i").count(), 36, "짝 공개: 색종이 폭죽");
  await pres.locator(".pres-spot .fx-rays").waitFor({ state: "attached" });
  await fx("pair-1-silhouette", 350); await fx("pair-2-burst", 850);
  await snap("pair-show-0");
  await live(phoneA).locator(".pres-title", { hasText: SECOND }).first().waitFor({ timeout: 8000 });
  await liveSnap("pair-show", 0);
  assert.equal(await pres.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false, "이펙트가 화면 폭을 넓히지 않는다");
  await turnPop(phoneB).getByText("내가 공개됐어요! 다음은 내 차례").waitFor({ timeout: 8000 });
  await turnPop(phoneB).getByText(`${FIRST}님의 마니또로 공개됐어요`).waitFor();
  await phoneLine(`송년회 진행 중 : 지금 차례 2. 마니또 정체 공개 · 1/${N}쌍`);
  await phoneB.screenshot({ path: path.join(SHOTS, "phone-turn-shown.png") });
  await noSide(phoneB, "phone-turn-shown.png");
  assert.equal(await turnPop(phoneA).count(), 0, "첫 주인공에게는 다시 뜨지 않는다");
  await turnPop(phoneB).getByRole("button", { name: "확인" }).click();
  await next(); await snap("pair-ask-1");
  await phoneB.waitForTimeout(2500);
  assert.equal(await turnPop(phoneB).count(), 0, "이어지는 '누구의 마니또는?' 장면에서 같은 알림이 다시 뜨지 않는다");
  await next();
  // 두 번째 휴대폰(결과 탭)의 주인공: 내 마니또가 열리는 순간 색종이(기기마다 한 번)
  await phoneB.locator(".fx-layer .fx-burst").waitFor({ state: "attached", timeout: 8000 });
  await phoneB.waitForTimeout(450);
  await phoneB.screenshot({ path: path.join(SHOTS, "fx-phone-manito.png") });
  await noSide(phoneB, "fx-phone-manito.png");
  await snap("pair-show-1");
  await phoneLine(`송년회 진행 중 : 지금 차례 2. 마니또 정체 공개 · 2/${N}쌍`);
  await phoneB.screenshot({ path: path.join(SHOTS, "phone-line.png") });
  await noSide(phoneB, "phone-line.png");
  await phoneShot("1-pairs");
  // 운영자가 앞 장면으로 돌아가면 휴대폰도 그 장면을 따라간다(공개 범위는 줄지 않는다)
  const stepNow = Number((await get("results/public")).fields.step.integerValue);
  await pres.getByRole("button", { name: "◀ 이전" }).click();
  await live(phoneA).getByText("님의 마니또는").first().waitFor({ timeout: 8000 });
  assert.equal(Number((await get("results/public")).fields.step.integerValue), stepNow, "뒤로 가도 공개 범위는 그대로");
  await next();
  await live(phoneA).locator(".pres-spot").first().waitFor({ timeout: 8000 });
  await pres.getByRole("button", { name: /남은 짝 건너뛰/ }).click();

  step("식순 3. 명탐정 · 수호천사 · 칭호");
  await title("명탐정 · 수호천사 · 칭호").waitFor();
  await snap("sec3");
  await phoneLine("송년회 진행 중 : 지금 차례 3. 명탐정 · 수호천사 · 칭호");
  await next(); await pres.locator(".pres-h2", { hasText: "명탐정" }).waitFor();
  await snap("detective");
  await liveSnap("detective", 300);
  await next(); await snap("angels");
  await next(); await snap("praise");
  for (const t of ["도전왕", "황금손", "쪽지 장인", "투명 마니또"]) { await next(); await title(t).waitFor(); await snap(`title-${t}`); }
  await liveSnap("title-invisible", 300);
  await next(); await snap("gold");
  await liveSnap("gold", 300);
  await phoneShot("2-records");
  await next(); await title("저녁 식사").waitFor(); await snap("sec4");
  await phoneLine("송년회 진행 중 : 지금 차례 4. 저녁 식사");
  {
    // 운영자 기기의 인터넷이 끊기면: 장면은 넘어가지만 휴대폰에는 전달되지 않는다 → 발표 화면이 알려 주고, 다시 이어지면 저절로 전달된다
    const errBefore = errors.length;
    await admin.context().setOffline(true);
    await next(); await title("시상 · 추첨").waitFor();
    await pres.getByText("휴대폰에 아직 전달되지 않았어요").waitFor({ timeout: 10000 });
    assert.match(await lineOf(phoneA).innerText(), /4\. 저녁 식사/, "끊긴 동안 휴대폰은 앞 장면에 머문다");
    await admin.screenshot({ path: `${SHOTS}/offline-warning.png` });
    await admin.context().setOffline(false);
    await pres.getByText("휴대폰에 아직 전달되지 않았어요").waitFor({ state: "detached", timeout: 60000 });
    errors.splice(errBefore); // 인터넷을 끊은 동안의 연결 오류는 일부러 낸 것
    console.log("  운영자 기기 인터넷 끊김: '휴대폰에 아직 전달되지 않았어요' 경고 → 다시 이어지면 사라지고 휴대폰이 따라옴");
  }
  await snap("sec5");
  await phoneLine("송년회 진행 중 : 지금 차례 5. 시상 · 추첨");

  step("시상: 숫자 → 2등 → 3등 → 4·5등(종이) → 1등 → 겹친 자리 → 6등 → 끝");
  await next(); await title("시상을 시작합니다!").waitFor();
  await snap("draw-go");
  await live(phoneA).getByText("곧 시상을 시작해요!").waitFor({ timeout: 8000 }); // 휴대폰에는 "시상 시작" 단추가 없다
  await liveSnap("draw-go", 300);
  await pres.getByRole("button", { name: "🎁 시상 시작" }).click(); // 추첨 숫자는 사이트가 고른다
  await pres.getByText(/추첨 숫자 \d{6} · 다음 장면부터 시상합니다/).waitFor();
  await snap("draw-go-done");
  const S = await import("../src/lib/scoring.js");
  const [, P_BEST, P_REVIEW] = S.PRIZE_ORDER; // 1등, 2등, 3등, …
  const BEST = P_BEST.count, REVIEWS = P_REVIEW.count;
  for (let k = 0; k < BEST; k++) { // 2등: 한 명에 한 장면(아래 순위부터)
    await next();
    await pres.getByText(`2등 베스트 마니또 · ${P_BEST.prize}`).first().waitFor();
    if (k === 0) { await fx("best-1-drum", 800); await fx("best-2-burst", 1250); }
    await snap(`best-${k}`);
    if (k === 0) await liveSnap("best-0", 300);
  }
  for (let k = 0; k < REVIEWS; k++) { // 3등: 후기 한 편에 한 장면(아래 순위부터)
    await next();
    await pres.getByText(`${REVIEWS}명 중 ${REVIEWS - k}번째`).first().waitFor();
    if (k === 0) await fx("review-burst", 1650);
    await snap(`best-review-${k}`);
  }
  for (let k = 0; k < shareScenes.length; k++) { // 소개하고 싶은 후기: 쓴 사람마다 한 장면(이름과 함께, 같은 사람의 후기는 묶어서)
    const sc = shareScenes[k];
    await next();
    await pres.getByText(`소개하고 싶은 후기 ${k + 1} / ${shareScenes.length}`).waitFor();
    assert.equal(await pres.locator(".share-item").count(), sc.rows.length, "한 장면에 그 사람의 후기가 모두 있다");
    for (const rv of sc.rows) {
      await pres.getByText(rv.review.slice(-12)).first().waitFor();
      await pres.getByText(`${sc.name ? "" : "익명 피드 · "}${rv.slot}주차 미션 후기 · ♥ ${rv.likes}`, { exact: true }).waitFor();
    }
    const said = await pres.locator(".pres-stage").innerText();
    if (sc.name) {
      await pres.locator(".share-name", { hasText: `${sc.name} 님` }).waitFor();
      await pres.getByText(sc.rows.length > 1 ? `정성스러운 후기를 ${sc.rows.length}편이나 써 주셨어요` : "정성스러운 후기를 써 주셨어요", { exact: true }).waitFor();
      for (const n of NAMES) assert.ok(n === sc.name || !said.includes(n), "쓴 사람 말고 다른 이름은 없다");
    } else {
      assert.equal(await pres.locator(".share-name").count(), 0);
      for (const n of NAMES) assert.ok(!said.includes(n), "작성자가 없는 줄(예전 집계)은 이름 없이");
    }
    await snap(`share-${k}`);
    await live(phoneA).getByText(`소개하고 싶은 후기 ${k + 1} / ${shareScenes.length}`).waitFor({ timeout: 8000 });
    if (sc.name) await live(phoneA).locator(".share-name", { hasText: `${sc.name} 님` }).waitFor();
    await liveSnap(`share-${k}`, 300, { scroll: Boolean(sc.scroll) });
  }
  // 결과 탭 목록에도 "소개한 후기"와 "결산 영상 다시 보기"(숫자와 사진)
  await H.panel(phoneB, "소개한 후기").getByText("3주 동안 매일 출근이 기다려졌어요").waitFor({ timeout: 8000 });
  await H.panel(phoneB, "소개한 후기").getByText(`${NAMES[13]} 님 · 1주차 후기 · ♥ 3`).waitFor();
  await H.panel(phoneB, "소개한 후기").getByText("익명 피드 · 2주차 후기 · ♥ 2").waitFor();
  await phoneShot("2b-share");
  await H.panel(phoneB, "3주 결산 영상").getByRole("button", { name: "▶ 결산 영상 다시 보기" }).click();
  await live(phoneB).locator(".recap[data-frame=open]").waitFor();
  assert.equal(await live(phoneB).locator(".recap-nav button").count(), frames, "다시 보기도 같은 화면 수");
  await live(phoneB).locator(".recap-nav button").nth(frames - 2).click();
  await live(phoneB).locator(".recap[data-frame=grid] img").first().waitFor();
  await live(phoneB).getByRole("button", { name: "닫기" }).click();
  await live(phoneB).waitFor({ state: "detached" });
  const pick = async (name) => {
    await pres.locator(".name-input").first().fill(name);
    await pres.locator(".name-hits button", { hasText: name }).first().click();
    await pres.locator(".pres-person b", { hasText: name }).first().waitFor();
  };
  const taken = S.resolvePrizes({ ...(await H.prizeInput()), withGrand: false }).taken; // 2·3등을 받은 사람
  assert.equal(taken.size, BEST + REVIEWS, "2등·3등이 모두 서로 다른 사람");
  const free = NAMES.filter((n) => !taken.has(pidOf[n]));
  await next(); await title("4등 응모권 추첨").waitFor();
  await snap("t4-empty");
  await live(phoneA).getByText(/통에서 뽑는 중/).waitFor({ timeout: 8000 });
  await liveSnap("t4-empty", 300);
  {
    // 키보드 없이 고르기(아이패드): "목록에서 고르기"를 누르면 응모권이 있는 사람이 모두 이름순으로 펼쳐지고, 누르면 들어간다
    await pres.getByRole("button", { name: "목록에서 고르기" }).click();
    const withTickets = Object.values((await H.prizeInput()).tickets).filter((n) => n > 0).length;
    assert.equal(await pres.locator(".name-hits.all button").count(), withTickets, "목록: 응모권이 있는 사람 모두");
    await admin.screenshot({ path: `${SHOTS}/t4-list.png` });
    await pres.locator(".name-hits.all button", { hasText: free[0] }).first().click();
    await pres.locator(".pres-person b", { hasText: free[0] }).first().waitFor();
    await pres.getByRole("button", { name: "목록 닫기" }).click();
    assert.equal(await pres.locator(".name-hits").count(), 0);
  }
  await live(phoneA).locator(".pres-person b", { hasText: free[0] }).first().waitFor({ timeout: 8000 }); // 입력한 이름이 휴대폰에도 바로
  await pres.locator(".pres-person.is-new b", { hasText: free[0] }).waitFor(); // 방금 뽑힌 이름: 금빛 고리 + 폭죽
  await fx("t4-pick", 250);
  for (const n of free.slice(1, S.PAPER_TIERS[0].count)) await pick(n);
  await snap("t4-done");
  await liveSnap("t4-done", 300);
  await next(); await title("5등 응모권 추첨").waitFor();
  await admin.waitForTimeout(800); // 장면 번호가 저장된 뒤에 입력(같은 문서의 트랜잭션과 겹치면 다시 시도 경고가 남는다)
  for (const n of free.slice(S.PAPER_TIERS[0].count, S.PAPER_TIERS[0].count + S.PAPER_TIERS[1].count)) await pick(n);
  await snap("t5-done");
  await next(); await title("1등 대추첨").waitFor();
  await admin.waitForTimeout(800);
  await pick(free[12]); // 아직 상이 없는 사람
  await pres.locator(".fx-layer .fx-rain i").first().waitFor({ state: "attached" }); // 1등: 색종이가 계속 내린다
  await fx("grand-burst", 450);
  await snap("grand");
  await live(phoneA).locator(".pres-person b", { hasText: free[12] }).first().waitFor({ timeout: 8000 });
  await liveSnap("grand", 300);
  await next(); await pres.getByText("겹친 자리 다시 채우기").waitFor();
  await snap("refill");
  await liveSnap("refill", 300);
  await next(); await title("6등 응모권 추첨").waitFor();
  await snap("online-before");
  await live(phoneA).getByText("곧 뽑아요!").waitFor({ timeout: 8000 });
  await pres.getByRole("button", { name: "6등 추첨하기" }).click();
  await pres.getByRole("button", { name: "6등 추첨 확정" }).click();
  // 약 3초에 한 명씩: 처음에는 모두 선물 상자, 발표 화면에 한 명 나오면 휴대폰(따라 보기·결과 탭 목록)에도 그 한 명만
  await pres.locator(".pres-person.is-slot").first().waitFor({ timeout: 8000 });
  const total6 = (await H.prizeInput()).draws.t6.winners.length;
  assert.ok(total6 >= 3, `6등 당첨자가 여럿이어야 한 명씩 공개를 확인한다(${total6}명)`);
  const opened = () => pres.locator(".pres-person:not(.is-slot)").count();
  assert.equal(await opened(), 0, "뽑은 직후에는 아직 아무도 공개되지 않았다");
  const prizeB = H.panel(phoneB, "추첨·시상");
  await prizeB.getByText(`한 명씩 뽑는 중 (0 / ${total6})`).waitFor({ timeout: 8000 });
  await prizeB.getByText(`한 명씩 뽑는 중 (1 / ${total6})`).waitFor({ timeout: 8000 });
  assert.ok((await opened()) >= 1 && (await opened()) <= 2, "발표 화면에도 한 명씩");
  const openedLive = () => live(phoneA).locator(".pres-person:not(.is-slot)").count();
  assert.ok((await openedLive()) >= 1 && (await openedLive()) <= 2, `따라 보기에도 한 명씩(${await openedLive()}명)`);
  await prizeB.getByText(`한 명씩 뽑는 중 (2 / ${total6})`).waitFor({ timeout: 8000 });
  shot++; await admin.screenshot({ path: path.join(SHOTS, `${String(shot).padStart(2, "0")}-online-live.png`) });
  await liveSnap("online-live", 0);
  await phoneB.screenshot({ path: path.join(SHOTS, "phone-results-online-live.png"), fullPage: true });
  await noSide(phoneB, "결과 탭 6등 뽑는 중");
  await H.finishOnline(pres, admin);
  await pres.getByText("명이 뽑혔어요!").waitFor({ timeout: 10000 });
  assert.equal(await opened(), total6, "모두 공개");
  await live(phoneA).getByText("명이 뽑혔어요!").waitFor({ timeout: 8000 });
  assert.equal(await openedLive(), total6, "따라 보기에도 모두 공개");
  await liveSnap("online-done", 300);
  assert.equal(await prizeB.getByText(/한 명씩 뽑는 중/).count(), 0, "다 공개되면 휴대폰에도 모두");
  await snap("online-done");
  await phoneShot("3-prizes");
  await next(); await snap("end");
  await phoneLine(null); // 끝나면 휴대폰 줄이 사라진다
  await liveTitle("모두 수고하셨어요!").waitFor({ timeout: 8000 }); // 보던 휴대폰은 마지막 장면까지 따라간다
  await liveSnap("end", 300);
  await live(phoneA).getByRole("button", { name: "목록으로 보기" }).click();
  await H.panel(phoneA, "추첨·시상").waitFor();
  // 끝난 뒤에 결과 탭을 새로 열면 따라 보기가 뜨지 않는다(목록이 바로 보인다)
  await H.tab(phoneB, "피드"); await H.tab(phoneB, "결과");
  await H.panel(phoneB, "추첨·시상").waitFor();
  assert.equal(await live(phoneB).count(), 0, "발표가 끝난 뒤에는 따라 보기가 뜨지 않는다");
  console.log(`  사진 ${shot}장 + 휴대폰 목록 8장 + 따라 보기 ${liveShots}장: ${SHOTS}`);

  await browser.close();
  console.log("\n콘솔 오류·경고", errors.length, "건"); errors.slice(0, 8).forEach((e) => console.log("  ", e));
  if (errors.length) process.exit(1);
  console.log("완료");
})().catch((e) => { console.error("실패:", e.message.split("\n").slice(0, 8).join("\n")); process.exit(1); });
