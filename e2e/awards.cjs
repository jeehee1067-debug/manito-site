// 현장 시상(사람이 상보다 많은 경우): 24명 명단을 만들고, 집계 결과(응모권·공감 순위)는 에뮬레이터에 직접 넣은 뒤 발표 화면으로 시상을 진행한다.
//  - 숫자를 정하면 2등(응모권 최다 2명)과 3등(2등 수상자를 뺀 공감 많은 순 후기 2명)이 정해진다
//  - 4·5등: 종이로 뽑힌 이름을 입력한다. 이미 상을 받은 사람·응모권 0장인 사람은 들어가지 않는다(다시 뽑기)
//  - 1등: 2등 수상자가 뽑혀도 1등이다 → 2등은 다음 순위가 받고, 그 사람이 4등이었으면 4등 자리를 다시 뽑는다
//  - 6등: 사이트가 뽑는다(1~5등 제외). 참여자 휴대폰에 내 결과가 보이고, 누구나 검증할 수 있다. 뽑은 뒤에는 고칠 수 없다
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const H = require("./helpers.cjs");
const fs = require("node:fs");
const path = require("node:path");
// 칭호·커피 쿠폰 장면 사진: e2e/shots/awards(또는 AWARDS_SHOTS=경로)
const SHOTS = process.env.AWARDS_SHOTS || path.join(__dirname, "shots", "awards");
fs.mkdirSync(SHOTS, { recursive: true });
const FS = `http://127.0.0.1:8080/v1/projects/${H.P}/databases/(default)/documents`;
const owner = { Authorization: "Bearer owner", "Content-Type": "application/json" };
const enc = (v) => (v === null ? { nullValue: null } : typeof v === "number" ? { integerValue: String(v) } : typeof v === "string" ? { stringValue: v } : typeof v === "boolean" ? { booleanValue: v }
  : Array.isArray(v) ? { arrayValue: { values: v.map(enc) } } : { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) } });
const put = async (path, obj, mask = "") => { const r = await fetch(`${FS}/${path}${mask}`, { method: "PATCH", headers: owner, body: JSON.stringify({ fields: Object.fromEntries(Object.entries(obj).map(([k, x]) => [k, enc(x)])) }) }); if (!r.ok) throw new Error(`${path} ${r.status} ${await r.text()}`); };
const list = (name) => fetch(`${FS}/${name}?pageSize=100`, { headers: owner }).then((r) => r.json()).then((j) => j.documents || []);

(async () => {
  await H.reset();
  const browser = await chromium.launch();
  const errors = [], dialogs = [];
  const mk = H.maker(browser, errors, dialogs);
  const step = (s) => console.log("▶", s);
  const N = 24;
  const NAMES = Array.from({ length: N }, (_, i) => `사람${String(i + 1).padStart(2, "0")}`);
  const PARTS = ["가파트", "나파트", "다파트", "라파트"];
  const nm = (k) => NAMES[k - 1]; // nm(1) = "사람01"

  step("명단 24명(이름·파트·아이디) → 배정, 사람05만 가입(휴대폰으로 결과를 볼 사람)");
  const admin = await mk("운영자", { width: 1280, height: 720 }, { deviceScaleFactor: 2 });
  const inv = await H.setupAdmin(admin, NAMES.map((n, i) => `${n}\t${PARTS[i % 4]}\tuser${i + 1}`));
  const phone = await mk("사람05", undefined, { deviceScaleFactor: 2 });
  await H.signup(phone, inv[nm(5)], "p05@example.com");
  await phone.locator(".hud-who", { hasText: "사람05님" }).waitFor();
  const pidOf = Object.fromEntries((await list("roster")).map((d) => [d.fields.name.stringValue, d.name.split("/").pop()]));
  const nameOf = Object.fromEntries(Object.entries(pidOf).map(([n, pid]) => [pid, n]));
  const P = (k) => pidOf[nm(k)];
  const pairs = (await list("assignments")).map((d) => ({ giverPid: d.name.split("/").pop(), receiverPid: d.fields.receiverPid.stringValue }));
  assert.equal(pairs.length, N);

  step("집계 결과를 넣는다: 응모권 사람01 16장 > 사람02 15장 > … (사람24는 0장), 공감 1위 후기는 사람02(2등 수상자), 2위는 사람10");
  const tickets = Object.fromEntries(NAMES.map((n, i) => [pidOf[n], i === N - 1 ? 0 : Math.max(1, 16 - i)]));
  const reviewRank = [
    { code: "AAAA", review: "매주 책상에 놓인 간식이 큰 힘이 됐어요. 고마워요!", receiverPid: P(2), likes: 9 },
    { code: "BBBB", review: "쪽지 덕분에 한 주가 즐거웠어요. 누군지 꼭 알고 싶어요.", receiverPid: P(10), likes: 5 },
    { code: "CCCC", review: "깜짝 선물 정말 감동이었어요!", receiverPid: P(11), likes: 3 },
  ];
  // 송년회 칭호(집계가 기록으로 정한 것을 흉내)와 황금 카드 커피 쿠폰 당첨자(2주차 5명, 3주차 5명). 쪽지 장인 4명·투명 마니또 14명(많을 때 한 장에 들어가는지), 황금손은 없음(장면이 없어야 함)
  const T = await import("../src/lib/titles.js");
  const titleOf = (key, winners, value = 0) => ({ ...T.TITLES.find((t) => t.key === key), winners, value });
  const titles = [
    titleOf("challenge", [P(3), P(5)], 2),
    titleOf("gold", []),
    titleOf("notes", [P(6), P(7), P(8), P(9)], 7),
    titleOf("invisible", [4, 5, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20].map(P)),
  ];
  const goldWinners = { 2: [5, 6, 7, 8, 9].map(P), 3: [11, 12, 13, 14, 15].map(P) };
  await put("results/public", { pairs, tickets, ticketDetail: {}, draws: {}, step: 0, praises: [], partBoard: [], tieBreak: {}, bestReview: reviewRank[0], reviewRank, guesses: {}, noticed: {}, story: {}, stats: { people: N }, titles, goldWinners });
  await put("config/app", { phase: 5, week: 3 }, "?updateMask.fieldPaths=phase&updateMask.fieldPaths=week");

  step("발표 화면: 짝 공개를 건너뛰고 시상 장면으로");
  await admin.reload();
  await H.tab(admin, "결과");
  await H.panel(admin, "발표 화면").getByRole("button", { name: "발표 화면 열기" }).click();
  const pres = admin.locator(".presenter");
  await pres.waitFor();
  const nextBtn = pres.getByRole("button", { name: "다음 ▶" });
  const next = async () => { await nextBtn.click(); await admin.waitForTimeout(150); };
  const title = (t) => pres.locator(".pres-title", { hasText: t });
  for (let k = 0; k < 40 && !(await pres.getByRole("button", { name: /남은 짝 건너뛰/ }).count()); k++) await next(); // 결산 영상은 "다음"이 화면을 한 장씩 넘긴다
  await pres.getByRole("button", { name: /남은 짝 건너뛰/ }).click();
  await title("명탐정 · 수호천사 · 칭호").waitFor(); // 건너뛰면 식순 3 제목으로
  await next(); await pres.locator(".pres-h2", { hasText: "명탐정" }).waitFor();

  step("송년회 칭호: 받은 사람이 있는 칭호만 한 장면씩(황금손은 없어서 건너뜀) → 황금 카드 커피 쿠폰 → 시상");
  const onStage = async () => (await pres.locator(".pres-person b").allInnerTexts()).map((t) => t.trim()).sort();
  const byName = (pids) => pids.map((pid) => nameOf[pid]).sort();
  // 노트북(1280×720)에서도 장면이 스크롤 없이 한 장에 들어가는지
  const fits = async (label) => {
    const [sh, ch] = await pres.evaluate((el) => { const st = el.querySelector(".pres-stage"); return [st.scrollHeight, st.clientHeight]; });
    assert.ok(sh <= ch + 1, `${label}: 한 장에 들어간다(1280×720) — 내용 ${sh}px, 화면 ${ch}px`);
  };
  await next(); await title("도전왕").waitFor();
  assert.deepEqual(await onStage(), byName(titles[0].winners));
  await pres.getByText("인증받은 도전 미션 2건").waitFor();
  await fits("도전왕");
  await admin.waitForTimeout(2300); // 이름·배지가 나타나는 움직임이 끝난 뒤 사진
  await admin.screenshot({ path: `${SHOTS}/awards-title.png` });
  await next(); await title("쪽지 장인").waitFor();
  assert.deepEqual(await onStage(), byName(titles[2].winners));
  await pres.getByText("보낸 쪽지 7통").waitFor();
  await fits("쪽지 장인");
  await next(); await title("투명 마니또").waitFor();
  assert.deepEqual(await onStage(), byName(titles[3].winners));
  assert.equal(await pres.getByText("인증받은", { exact: false }).count(), 0, "값이 없는 칭호는 배지가 없다");
  await admin.waitForTimeout(2300);
  await admin.screenshot({ path: `${SHOTS}/awards-title-crowd.png` });
  await fits("투명 마니또 14명");
  await next(); await pres.locator(".pres-h2", { hasText: "5천원 커피 쿠폰 당첨!" }).waitFor();
  assert.deepEqual(await onStage(), byName([...goldWinners[2], ...goldWinners[3]]));
  await fits("커피 쿠폰 2주 10명");
  const groups = await pres.locator(".pres-group").allInnerTexts();
  assert.equal(groups.length, 2);
  assert.match(groups[0].replace(/\s+/g, " "), new RegExp(`^2주차 ${goldWinners[2].map((pid) => nameOf[pid]).join(" ")}$`));
  assert.match(groups[1].replace(/\s+/g, " "), new RegExp(`^3주차 ${goldWinners[3].map((pid) => nameOf[pid]).join(" ")}$`));
  await admin.waitForTimeout(2300);
  await admin.screenshot({ path: `${SHOTS}/awards-gold.png` });
  // 참여자 휴대폰 결과 탭 "그 밖의 기록": 무대에서 지난 칭호와 커피 쿠폰, 내가 받았으면 "축하해요!"
  await H.tab(phone, "결과");
  const rec = H.panel(phone, "그 밖의 기록");
  await rec.getByText("☕ 황금 카드 5천원 커피 쿠폰").waitFor();
  const recText = (await rec.innerText()).replace(/\s+/g, " ");
  assert.ok(!recText.includes("황금손"), "받은 사람이 없는 칭호는 기록에도 없다");
  for (const t of ["🏆 도전왕", "💌 쪽지 장인", "🫥 투명 마니또"]) assert.ok(recText.includes(t), t);
  assert.equal(await rec.getByText("· 축하해요!").count(), 3, "사람05는 도전왕·투명 마니또·2주차 커피 쿠폰");
  console.log("  사람05의 결과 탭 '그 밖의 기록':", recText);
  await rec.screenshot({ path: `${SHOTS}/awards-phone-records.png` });

  for (let k = 0; k < 5 && !(await title("시상을 시작합니다!").count()); k++) await next(); // 커피 쿠폰 → 식순 4(저녁 식사) → 식순 5(시상·추첨) → 숫자
  await title("시상을 시작합니다!").waitFor();
  await pres.getByRole("button", { name: "추첨 숫자를 직접 정하기" }).click(); // 검증은 정해 둔 숫자로
  await pres.locator(".seed-input").fill("2026");
  await pres.getByRole("button", { name: "숫자 정하기" }).click();
  await pres.getByRole("button", { name: "숫자 2026로 확정" }).click();
  await pres.getByText("추첨 숫자 2026 · 다음 장면부터 시상합니다").waitFor();

  step("2등(응모권 최다 2명, 한 명씩) → 3등(2명, 한 명씩. 공감 1위 사람02는 2등 수상자라 다음 순위 사람10·사람11)");
  for (const k of [2, 1]) { await next(); await pres.getByText("2등 베스트 마니또 · 10만원권").waitFor(); await title(nm(k)).waitFor(); }
  await next(); await pres.getByText("3등 베스트 후기상 · 5만원권").waitFor();
  await pres.getByText("공감을 많이 받은 후기 · 2명 중 2번째 ♥ 3").waitFor();
  await title(nm(11)).waitFor();
  await next(); await pres.getByText("3등 베스트 후기상 · 5만원권").waitFor();
  await pres.getByText("공감을 많이 받은 후기 · 2명 중 1번째 ♥ 5").waitFor();
  await title(nm(10)).waitFor();
  console.log(`  2등: ${nm(1)}·${nm(2)} / 3등: ${nm(10)}(♥ 5)·${nm(11)}(♥ 3). 공감 1위 ${nm(2)}는 2등이라 제외`);

  // 종이로 뽑힌 이름 입력
  const type = async (name) => { await pres.locator(".name-input").first().fill(name); };
  const pick = async (name) => { await type(name); await pres.locator(".name-hits button", { hasText: name }).first().click(); };
  const enter = async (name) => { await pick(name); await pres.locator(".pres-person b", { hasText: name }).first().waitFor(); };
  const shown = async () => (await pres.locator(".pres-person b").allInnerTexts()).map((t) => t.trim()).sort();

  step("4등(종이 3명): 이미 상을 받은 사람·응모권 0장은 들어가지 않고, 다 뽑으면 입력 칸이 사라진다");
  await next(); await title("4등 응모권 추첨").waitFor();
  assert.ok(await nextBtn.isDisabled(), "3명을 다 입력하기 전에는 넘어가지 않는다");
  await pres.getByText("4등 3자리를 더 입력해야 넘어가요").waitFor();
  await pick(nm(1)); await pres.getByText("이미 2등 수상자예요. 한 사람은 하나만 받으니 종이를 다시 뽑아 주세요.").waitFor();
  await pick(nm(10)); await pres.getByText("이미 3등 수상자예요.").waitFor();
  await pick(nm(11)); await pres.getByText("이미 3등 수상자예요.").waitFor(); // 3등 두 번째 수상자도
  await type(nm(24)); assert.equal(await pres.locator(".name-hits button").count(), 0, "응모권 0장인 사람은 후보에 없다");
  for (const k of [3, 12, 13]) await enter(nm(k));
  assert.deepEqual(await shown(), [3, 12, 13].map(nm));
  assert.equal(await pres.locator(".name-input").count(), 0);
  assert.ok(await nextBtn.isEnabled());
  // 입력한 이름은 참여자 휴대폰에도 바로 보인다
  await H.tab(phone, "결과");
  const pp = H.panel(phone, "추첨·시상");
  await pp.locator("li.draw", { hasText: "4등 응모권 추첨" }).locator(".winner", { hasText: nm(13) }).waitFor();
  assert.equal(await pp.locator("li.draw", { hasText: "5등 응모권 추첨" }).locator(".winner").count(), 0);

  step("5등(종이 6명): 4등 수상자가 또 뽑히면 다시 뽑는다");
  await next(); await title("5등 응모권 추첨").waitFor();
  await pick(nm(12)); await pres.getByText("이미 4등 수상자예요.").waitFor();
  for (const k of [15, 16, 17, 18, 19, 20]) await enter(nm(k));
  assert.equal(await pres.locator(".name-input").count(), 0);

  step("1등(종이): 2등 수상자 사람01이 뽑혀도 1등 → 1등만 받는다");
  await next(); await title("1등 대추첨").waitFor();
  assert.ok(await nextBtn.isDisabled());
  await enter(nm(1));
  await pres.getByText(`${nm(1)}님은 2등 수상자였어요 → 1등만 받고, 2등 한 자리는 다음 장면에서 다시 채워요`).waitFor();

  step("겹친 자리 다시 채우기: 2등은 다음 순위 사람03(4등이었음)이 받고, 비게 된 4등 한 자리를 다시 뽑는다");
  await next(); await pres.getByText("겹친 자리 다시 채우기").waitFor();
  await pres.getByText(`2등 베스트 마니또: ${nm(1)}님은 1등으로 → 다음 순위 ${nm(3)}님이 받아요`).waitFor();
  await pres.getByText(new RegExp(`4등 응모권 추첨: ${nm(3)}님은 2등으로 → .*종이를 1장 더 뽑아 주세요`)).waitFor();
  assert.ok(await nextBtn.isDisabled(), "빈 자리를 다시 뽑기 전에는 넘어가지 않는다");
  await pick(nm(13)); await pres.getByText("이미 입력한 이름이에요.").waitFor(); // 이미 4등인 사람의 종이가 또 나오면 다시 뽑는다
  await pick(nm(22));
  await pres.getByText(`${nm(22)}님이 새로 뽑혔어요`).waitFor();
  assert.equal(await pres.locator(".name-input").count(), 0);
  assert.ok(await nextBtn.isEnabled());
  const S = await import("../src/lib/scoring.js");
  const res = S.resolvePrizes(await H.prizeInput());
  const got = { 1: res.grand, 2: res.best, 3: res.reviews.map((x) => x.receiverPid), 4: res.t4, 5: res.t5 };
  assert.deepEqual(Object.fromEntries(Object.entries(got).map(([k, v]) => [k, v.map((pid) => nameOf[pid]).sort()])),
    { 1: [nm(1)], 2: [2, 3].map(nm), 3: [10, 11].map(nm), 4: [12, 13, 22].map(nm), 5: [15, 16, 17, 18, 19, 20].map(nm) });
  console.log(`  1등 ${nm(1)} / 2등 ${[2, 3].map(nm).join("·")} / 3등 ${[10, 11].map(nm).join("·")} / 4등 ${[12, 13, 22].map(nm).join("·")} / 5등 ${nm(15)}~${nm(20)}`);

  step("6등(사이트 추첨): 1~5등 14명을 뺀 응모권 있는 9명 중에서(상이 15자리라 9명 모두)");
  await next(); await title("6등 응모권 추첨").waitFor();
  await pres.getByRole("button", { name: "6등 추첨하기" }).click();
  await pres.getByText("뽑은 뒤에는 1~6등을 모두 바꿀 수 없어요").waitFor();
  await pres.getByRole("button", { name: "6등 추첨 확정" }).click();
  await H.finishOnline(pres, admin);
  await pres.getByText("명이 뽑혔어요!").waitFor({ timeout: 10000 });
  const want6 = [4, 5, 6, 7, 8, 9, 14, 21, 23].map(nm);
  assert.deepEqual(await shown(), want6);
  const draws = (await H.prizeInput()).draws;
  assert.deepEqual(draws.t6.winners.map((pid) => nameOf[pid]).sort(), want6);
  assert.ok(!draws.t6.winners.includes(P(24)), "응모권 0장은 6등에도 없다");
  const over = await admin.evaluate(() => { const st = document.querySelector(".pres-stage"); return st.scrollHeight > st.clientHeight + 2; });
  assert.equal(over, false, "발표 화면이 넘치지 않는다");

  step("참여자 휴대폰(사람05): 내 결과, 수상자 목록, 6등 추첨 검증");
  await pp.getByText(`축하해요! ${nm(5)}님은 6등 응모권 추첨에 뽑혔어요.`).waitFor();
  const row = (label) => pp.locator("li.draw", { hasText: label });
  const rowNames = async (label) => (await row(label).locator(".winner > span:nth-of-type(1)").allInnerTexts()).map((t) => t.trim()).sort();
  assert.deepEqual(await rowNames("2등 베스트 마니또"), [2, 3].map(nm));
  assert.deepEqual(await rowNames("3등 베스트 후기상"), [10, 11].map(nm));
  assert.deepEqual(await rowNames("4등 응모권 추첨"), [12, 13, 22].map(nm));
  assert.deepEqual(await rowNames("1등 대추첨"), [nm(1)]);
  assert.equal(await pp.locator(".winner").count(), 1 + 2 + 2 + 3 + 6 + 9, "한 사람이 한 번씩만 나온다");
  await pp.getByRole("button", { name: "6등 추첨 검증" }).click();
  await pp.getByText("6등 응모권 추첨: 추첨 숫자와 응모권 수로 다시 계산한 결과와 같아요").waitFor();
  assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "휴대폰 폭에서 가로 스크롤 없음");

  step("6등을 뽑은 뒤에는 고칠 수 없다: 입력 칸·지우기 버튼이 없고, 운영자 권한의 직접 요청도 거부된다");
  await pres.getByRole("button", { name: "◀ 이전" }).click(); // 겹친 자리 장면
  await pres.getByText("겹친 자리 다시 채우기").waitFor();
  assert.equal(await pres.locator(".name-input").count(), 0);
  await pres.getByRole("button", { name: "◀ 이전" }).click(); // 1등 장면
  await title("1등 대추첨").waitFor();
  assert.equal(await pres.locator(".name-x").count(), 0);
  const tok = (await (await fetch("http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: "admin@example.com", password: "secret123", returnSecureToken: true }),
  })).json()).idToken;
  const patch = (mask, body) => fetch(`${FS}/results/public?${mask.map((m) => "updateMask.fieldPaths=" + m).join("&")}`, {
    method: "PATCH", headers: { Authorization: `Bearer ${tok}`, "Content-Type": "application/json" }, body: JSON.stringify({ fields: body }),
  }).then((r) => r.status);
  const w = (pids) => enc({ winners: pids });
  const codes = [
    await patch(["draws.grand"], { draws: { mapValue: { fields: { grand: w([P(2)]) } } } }), // 1등 바꾸기
    await patch(["draws.t6"], { draws: { mapValue: { fields: { t6: w([P(5)]) } } } }), // 6등 다시 쓰기
    await patch(["draws.seed"], { draws: { mapValue: { fields: { seed: enc("1") } } } }), // 숫자 바꾸기
    await patch(["step"], { step: enc(3) }), // 발표 진행은 계속 된다
  ];
  assert.deepEqual(codes, [403, 403, 403, 200]);
  assert.deepEqual((await H.prizeInput()).draws, draws, "추첨 결과가 그대로");
  console.log("  직접 요청: 1등 바꾸기 403, 6등 다시 쓰기 403, 숫자 바꾸기 403, 발표 진행(step)은 200");

  step("결과 표(운영자용): 시상이 끝난 뒤 한 사람 한 줄(대상·마니또·응모권·받은 상), 엑셀(CSV)로 받기");
  await pres.getByRole("button", { name: "닫기" }).click(); // 발표 중에 닫으면 한 번 묻는다(검증에서는 확인)
  {
    const sheet = H.panel(admin, "결과 표 (운영자용)").locator(".result-sheet");
    const head = (await sheet.locator("p").first().innerText()).replace(/\s+/g, " ");
    const slips = Object.values(tickets).reduce((a, b) => a + b, 0);
    assert.match(head, new RegExp(`${N}명 중 응모권이 있는 사람 ${N - 1}명, 모두 ${slips}장`), head);
    assert.match(head, /시상까지 모두 끝난 최종 결과예요/);
    assert.equal(await sheet.locator("table").count(), 0, "표는 눌러야 보인다(짝이 드러나므로)");
    await sheet.getByRole("button", { name: "결과 표 보기" }).click();
    assert.equal(await sheet.locator("tbody tr").count(), N, "한 사람 한 줄");
    const rowOf = (k) => sheet.locator("tbody tr").filter({ has: admin.locator("td:first-child", { hasText: nm(k) }) }); // 이름 칸으로 찾는다(다른 줄의 대상·마니또 칸에도 같은 이름이 있다)
    const cell = async (k, col) => (await rowOf(k).locator("td").nth(col).innerText()).replace(/\s+/g, " ").trim();
    // 칸: 이름·파트·내 대상·내 마니또·최종 지목·응모권·상·칭호·비고
    assert.equal(await cell(1, 5), "16장");
    assert.match(await cell(1, 6), /^1등 · /, "사람01은 1등만 받는다");
    assert.match(await cell(3, 6), /^2등 · /, "사람03은 2등으로 올라갔다");
    assert.match(await cell(11, 6), /^3등 · /, "3등은 두 명");
    assert.equal(await cell(24, 6), "", "응모권 0장은 상이 없다");
    await sheet.getByRole("button", { name: "큰 상부터" }).click();
    assert.equal((await sheet.locator("tbody tr").first().locator("td").first().innerText()).trim(), nm(1), "큰 상부터: 1등이 맨 위");
    assert.equal((await sheet.locator("tfoot td").nth(4).innerText()).trim(), `${1 + 2 + 2 + 3 + 6 + 9}명`, "상을 받은 사람 수");
    await admin.screenshot({ path: `${SHOTS}/result-sheet.png`, fullPage: true });
    const [dl] = await Promise.all([admin.waitForEvent("download"), sheet.getByRole("button", { name: "엑셀로 받기 (CSV)" }).click()]);
    assert.match(dl.suggestedFilename(), /^manito-results-\d{8}-\d{4}\.csv$/);
    const csv = fs.readFileSync(await dl.path(), "utf8");
    assert.equal(csv.charCodeAt(0), 0xfeff, "엑셀에서 한글이 깨지지 않게 BOM");
    const lines = csv.slice(1).trim().split(/\r?\n/).map((l) => l.replace(/"/g, "")); // 칸마다 따옴표로 싸여 있다
    assert.equal(lines.length, N + 1, "제목 줄 + 한 사람 한 줄");
    assert.match(lines[0], /^이름,파트,내 대상\(내가 챙긴 사람\),내 마니또\(나를 챙긴 사람\),최종 지목한 사람,지목 결과,알아챈 때,응모권,/);
    assert.match(lines[1], new RegExp(`^${nm(1)},`), "정렬한 순서 그대로(큰 상부터)");
    assert.ok(lines[1].includes(",1등,"), lines[1]);
    console.log(`  결과 표: ${head} / CSV ${dl.suggestedFilename()} ${lines.length}줄`);
  }

  await browser.close();
  console.log("\n콘솔 오류·경고", errors.length, "건"); errors.slice(0, 8).forEach((e) => console.log("  ", e));
  if (errors.length) process.exit(1);
  console.log("완료");
})().catch((e) => { console.error("실패:", e.message.split("\n").slice(0, 8).join("\n")); process.exit(1); });
