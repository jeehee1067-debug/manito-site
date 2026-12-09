// 중도 이탈 이어 붙이기(tools/handover/handover.py + lib/handover.js)를 실제 화면으로 확인한다 (npm run dev:emu 대상, 4명·2개 파트)
//  원: 가파트 → 나파트 → 가파트 → 나파트(파트가 번갈아 원이 된다). 나파트 Y가 빠지면 Y의 마니또 X(가파트)가 Y의 대상 Z(가파트)를 맡는다 = 같은 파트 짝.
//  1주차 모두 완료·인증 → 단서 2개 공개 → 2주차에 X가 Y에게 미리 '완료'(마니또 카페처럼) → 스크립트로 Y를 빼고 X의 2주차를 되돌림
//  → 되돌리기(--undo)·다시 적용 → X가 Z에게 2주차를 새로 하고 Z가 인증 → Z의 단서가 X의 답으로, 추리 보드에서 Y가 빠짐
//  → 운영 화면 짝 현황·배정 점검·코드 점검 → 최종 지목 단계의 파트 단서(내 파트)로 후보가 좁혀짐 → 집계 응모권
// Python 패키지가 필요하다: pip install google-cloud-firestore (다른 Python이면 PYTHON=경로)
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const path = require("node:path");
const H = require("./helpers.cjs");
const step = (s) => console.log("▶", s);
const PY = process.env.PYTHON || "python3";
const SCRIPT = path.join(__dirname, "../tools/handover/handover.py");
const run = (...args) => execFileSync(PY, [SCRIPT, "--emulator", "127.0.0.1:8080", "--project", H.P, ...args], { encoding: "utf8", cwd: require("node:os").tmpdir() });
const SHOTS = path.join(__dirname, "shots", "handover");
require("node:fs").mkdirSync(SHOTS, { recursive: true });
const runFail = (...args) => { try { run(...args); return null; } catch (e) { return `${e.stdout || ""}${e.stderr || ""}`; } };

(async () => {
  try { execFileSync(PY, ["-c", "import google.cloud.firestore"], { stdio: "ignore" }); } catch {
    console.error(`실패: ${PY}에 google-cloud-firestore가 없어요. pip install google-cloud-firestore 후 다시(다른 Python이면 PYTHON=경로).`);
    process.exit(1);
  }
  await H.reset();
  const { PROFILE_QUESTIONS: PQ } = await import(require("node:url").pathToFileURL(path.join(__dirname, "../src/lib/constants.js")).href);
  const b = await chromium.launch(); const errs = []; const dialogs = []; const mk = H.maker(b, errs, dialogs);
  const admin = await mk("운영자", { width: 1200, height: 900 });
  const NAMES = ["가나", "다라", "마바", "사아"];
  const PART = { 가나: "가파트", 다라: "나파트", 마바: "가파트", 사아: "나파트" };
  const inv = await H.setupAdmin(admin, NAMES.map((n) => `${n},${PART[n]}`), "hadmin@example.com");
  const advance = async (to) => { await admin.getByRole("button", { name: `다음 단계로: ${to}` }).click(); await admin.locator(".hud-chip", { hasText: to }).waitFor(); };

  step("가입·프로필(사람마다 다른 답)");
  const u = {}, target = {}, answers = {};
  for (const [i, name] of NAMES.entries()) {
    const p = await mk(name); u[name] = p;
    await H.signup(p, inv[name], `h${i}@example.com`);
    await p.locator(".target-name:visible").waitFor();
    target[name] = await H.readTarget(p);
    answers[name] = H.answersFor(PQ, i, name);
    await H.tab(p, "내 프로필");
    await H.fillProfile(p, answers[name], PQ);
  }
  const giverOf = Object.fromEntries(Object.entries(target).map(([g, r]) => [r, g]));
  const Y = NAMES.find((n) => PART[n] === "나파트"); // 빠질 사람(나파트) — 마니또와 대상이 둘 다 가파트
  const X = giverOf[Y], Z = target[Y];
  assert.equal(PART[X], "가파트"); assert.equal(PART[Z], "가파트");
  const pidOf = Object.fromEntries(Object.entries((await H.readDoc("public/roster")).people).map(([pid, v]) => [v.name, pid]));
  console.log(`  짝: ${Object.entries(target).map(([g, r]) => `${g}→${r}`).join(", ")} / 빠질 사람 ${Y}(마니또 ${X}, 대상 ${Z})`);

  step("1주차: 모두 완료 → 대상이 인증");
  await advance("미션 진행");
  for (const n of NAMES) {
    const g = u[n]; await H.tab(g, "내 미션");
    const slot = H.panel(g, "1주차 미션");
    await H.pickCard(slot, "easy");
    await slot.locator("textarea").fill(`${n}의 1주차 쪽지`);
    await slot.getByRole("button", { name: "미션 완료 알리기" }).click();
    await H.panel(g, "1주차 미션 ✔").waitFor();
  }
  for (const n of NAMES) {
    const r = u[n]; await H.tab(r, "추리 보드");
    const inbox = H.panel(r, "마니또에게서 온 것");
    const code = await inbox.locator("strong.mono").first().innerText();
    const entry = H.panel(r, "인증하기");
    await entry.getByPlaceholder("쪽지에 적힌 4자리").fill(code);
    await entry.locator("textarea").fill(`${n}: 1주차 쪽지 고마워요. 덕분에 즐거웠어요!`);
    await entry.getByRole("button", { name: "인증하기" }).click();
    await r.getByText("인증했어요. 응모권 1장이 쌓였어요.").waitFor();
  }

  step("단서 2개 공개 → 2주차 열기 → X가 Y에게 2주차 '완료'(메뉴판만 보낸 상황)");
  await H.tab(admin, "운영");
  await admin.getByRole("button", { name: "이번 주 단서 2개 공개" }).click();
  await admin.getByText("단서를 공개하고 파트 순위도 새로 발표했어요.").waitFor();
  {
    const z = u[Z]; await z.reload(); await H.tab(z, "추리 보드");
    const clues = H.panel(z, "단서 2 / 6");
    await clues.locator(".clue-a", { hasText: answers[Y][0] }).first().waitFor();
    console.log(`  ${Z}: 공개된 1번 단서 = ${Y}의 답 "${answers[Y][0]}"`);
  }
  await H.panel(admin, "주차").getByRole("button", { name: "2주차" }).click();
  await admin.locator(".hud-chip", { hasText: "2주차" }).waitFor();
  {
    const g = u[X]; await g.reload(); await H.tab(g, "내 미션");
    const slot = H.panel(g, "2주차 미션");
    await H.pickCard(slot, "easy");
    await slot.locator("textarea").fill("메뉴판: 1) 커피 2) 차 3) 초코");
    await slot.getByRole("button", { name: "미션 완료 알리기" }).click();
    await H.panel(g, "2주차 미션 ✔").waitFor();
  }
  const yPid = pidOf[Y], xPid = pidOf[X], zPid = pidOf[Z];
  const before = { codesX: (await H.readDoc(`giverCodes/${xPid}`)).codes, codesY: (await H.readDoc(`giverCodes/${yPid}`)).codes, rcZ: (await H.readDoc(`receiverCodes/${zPid}`)).codes };

  step("스크립트(PC용 예비): 계획 보기와 막히는 경우 — 아무것도 안 바뀜");
  {
    const out = runFail("--leaver", Y);
    assert.match(out, /이미 .*'완료'했어요/, "X가 2주차를 완료했으면 --redo나 --from-slot을 요구");
    const plan = run("--leaver", Y, "--redo");
    assert.match(plan, /같은 파트\(가파트\) 짝이 돼요/);
    assert.match(plan, /계획만 보여 드렸어요/);
    assert.equal((await H.readDoc(`assignments/${xPid}`)).receiverPid, yPid, "계획만 보면 아무것도 안 바뀜");
  }

  step("운영 화면 '빠지는 사람 짝 이어 붙이기' 버튼: 계획 보기 → 되돌릴지 고르기 → 이름 입력 확인 → 적용");
  const hoPanel = () => H.panel(admin, "빠지는 사람 짝 이어 붙이기"); // 제목에 "중도 이탈"을 넣지 않는다(fairness.cjs가 "중도 이탈" 패널을 제목으로 찾는다)
  {
    await admin.reload(); await H.tab(admin, "운영");
    const ho = hoPanel();
    await ho.locator("select").selectOption({ label: `${Y} (나파트)` });
    await ho.getByRole("button", { name: "계획 보기" }).click();
    await ho.getByText(new RegExp(`${X}님이 2주차를 이미 ${Y}님에게 "완료"했어요`)).waitFor();
    await ho.getByRole("button", { name: "그 완료를 되돌리고 새 대상에게 다시 하게(권장)" }).click();
    await ho.getByText(`원래: ${X} [가파트] → ${Y} [나파트] → ${Z} [가파트]`).waitFor();
    await ho.getByText(/같은 파트\(가파트\) 짝이 돼요/).waitFor();
    await ho.getByText(new RegExp(`${X}의 2주차 '완료'를 되돌려요`)).waitFor();
    // 이름을 틀리게 넣으면 멈춘다
    dialogs.answers = ["아무개"];
    await ho.getByRole("button", { name: "이대로 적용하기" }).click();
    await ho.getByText("이름이 달라서 멈췄어요. 아무것도 바꾸지 않았어요.").waitFor();
    assert.equal((await H.readDoc(`assignments/${xPid}`)).receiverPid, yPid);
    dialogs.answers = [Y];
    await ho.getByRole("button", { name: "이대로 적용하기" }).click();
    await ho.getByText(/적용했어요\./).waitFor();
    await ho.getByText(`${Y} 빠짐 → ${X}이(가) 2주차부터 ${Z}을(를) 맡음`).waitFor();
  }
  const checkApplied = async () => {
    assert.equal((await H.readDoc(`assignments/${xPid}`)).receiverPid, zPid, "X → Z");
    assert.deepEqual(await H.readDoc(`assignments/${yPid}`), {}, "Y의 짝은 지움");
    const gx = (await H.readDoc(`giverCodes/${xPid}`)).codes;
    assert.deepEqual(gx, { 1: before.codesX[1], 2: before.codesY[2], 3: before.codesY[3] }, "X: 1주차는 자기 코드, 2·3주차는 Y가 갖고 있던 Z 앞 코드");
    assert.deepEqual((await H.readDoc(`giverCodes/${yPid}`)).codes, { 1: before.codesY[1] });
    assert.deepEqual((await H.readDoc(`receiverCodes/${zPid}`)).codes, before.rcZ, "Z 쪽 코드는 그대로");
    for (let i = 0; i < 6; i++) assert.equal((await H.readDoc(`clues/${zPid}_${i}`)).answer, answers[X][i], `Z의 단서 ${i + 1}번 = X의 답`);
    assert.equal((await H.readDoc(`clues/${zPid}_6`)).answer, "가파트", "파트 단서 = X의 파트");
    const m = await H.readDoc(`giverMissions/${xPid}`);
    assert.equal(m.done["2"], undefined, "X의 2주차 완료를 되돌림");
    assert.equal(m.done["1"], true);
    assert.deepEqual(await H.readDoc(`deliveries/${yPid}_2`), {}, "Y에게 간 2주차 알림은 지움(기록에 저장)");
    const r = await H.readDoc(`roster/${yPid}`);
    assert.equal(r.dropout, true); assert.equal(r.leftGame, true);
    assert.equal((await H.readDoc("public/roster")).people[yPid].out, true);
    const ho = (await H.readDoc("meta/handover")).items;
    assert.equal(ho.length, 1); assert.equal(ho[0].fromSlot, 2);
    assert.equal(ho[0].saved.deliveriesRemoved[`${yPid}_2`].message, "메뉴판: 1) 커피 2) 차 3) 초코");
  };
  await checkApplied();
  console.log(`  적용: ${X} → ${Z}(2주차부터), ${X}의 2주차 완료 되돌림, ${Z}의 단서 6칸 = ${X}의 답, 파트 단서 가파트, ${Y} 중도 이탈`);

  step("되돌리기(버튼) → 원래대로 → 스크립트로 다시 적용(두 길이 같은 결과)");
  {
    const ho = hoPanel();
    await ho.getByRole("button", { name: "가장 최근 것 되돌리기" }).click();
    await ho.getByRole("button", { name: "되돌리기 실행" }).click();
    await ho.getByText("되돌렸어요. 원래 짝·코드·단서로 돌아갔어요.").waitFor();
    assert.equal((await H.readDoc(`assignments/${xPid}`)).receiverPid, yPid);
    assert.equal((await H.readDoc(`assignments/${yPid}`)).receiverPid, zPid);
    assert.deepEqual((await H.readDoc(`giverCodes/${xPid}`)).codes, before.codesX);
    assert.equal((await H.readDoc(`clues/${zPid}_0`)).answer, answers[Y][0], "Z의 단서가 Y의 답으로 돌아옴");
    assert.equal((await H.readDoc(`clues/${zPid}_6`)).answer, "나파트");
    assert.equal((await H.readDoc(`giverMissions/${xPid}`)).done["2"], true, "X의 2주차 완료 표시가 돌아옴");
    assert.equal((await H.readDoc(`deliveries/${yPid}_2`)).message, "메뉴판: 1) 커피 2) 차 3) 초코", "지운 알림도 되살림");
    assert.equal((await H.readDoc(`roster/${yPid}`)).dropout, undefined);
    assert.equal((await H.readDoc("public/roster")).people[yPid].out, undefined);
    assert.deepEqual((await H.readDoc("meta/handover")).items || [], []);
    assert.deepEqual(await H.readDoc(`notices/${xPid}`), {}, "되돌리면 안내도 지운다");
    run("--leaver", Y, "--redo", "--apply", "--yes");
    await checkApplied();
    // 스크립트의 계획 보기·되돌리기도 같은 기록을 다룬다
    assert.match(run("--undo"), /계획만 보여 드렸어요/);
    console.log("  버튼으로 되돌리면 원래 값으로 돌아오고, 스크립트로 다시 적용해도 버튼과 같은 결과");
  }

  step("안내 팝업: X에게 '내 대상이 바뀌었어요', Z에게 '내 마니또가 바뀌었어요'(파트·이름 없음), 다른 사람은 없음");
  {
    const n = await H.readDoc(`notices/${xPid}`);
    assert.equal(n.kind, "giver"); assert.equal(n.fromSlot, 2); assert.equal(n.redo, true);
    assert.ok(!String(n.id).includes(yPid), "안내 번호에 빠진 사람의 번호를 넣지 않는다");
    assert.equal((await H.readDoc(`notices/${zPid}`)).kind, "receiver");
    const g = u[X]; await g.reload();
    const gp = g.locator(".gold-pop.is-notice");
    await gp.getByText("내 대상이 바뀌었어요").waitFor();
    await gp.getByText("2주차 미션은 새 대상에게 다시 해 주세요. 골라 둔 카드는 그대로예요.").waitFor();
    await g.waitForTimeout(800); // 팝업 등장 애니메이션
    await gp.screenshot({ path: path.join(SHOTS, "notice-giver.png") });
    await gp.getByRole("button", { name: "확인" }).click();
    await gp.waitFor({ state: "detached" });
    await g.reload(); await g.locator("nav.tabs").waitFor(); await g.waitForTimeout(800);
    assert.equal(await g.locator(".gold-pop.is-notice").count(), 0, "한 번 보면 이 기기에서는 다시 안 뜬다");
    const z = u[Z]; await z.reload();
    const zp = z.locator(".gold-pop.is-notice");
    await zp.getByText("내 마니또가 바뀌었어요").waitFor();
    await z.waitForTimeout(800);
    await zp.screenshot({ path: path.join(SHOTS, "notice-receiver.png") });
    const text = await zp.innerText();
    assert.doesNotMatch(text, /파트/, "대상에게는 파트 이야기를 하지 않는다");
    assert.ok(![X, Y, Z].some((nm) => text.includes(nm)), "이름도 쓰지 않는다");
    await zp.getByRole("button", { name: "추리 보드 보러 가기" }).click();
    await z.locator("nav.tabs button.is-on", { hasText: "추리 보드" }).waitFor();
    const o = u[NAMES.find((nm) => ![X, Y, Z].includes(nm))]; await o.reload(); await o.locator("nav.tabs").waitFor(); await o.waitForTimeout(800);
    assert.equal(await o.locator(".gold-pop.is-notice").count(), 0, "다른 사람에게는 뜨지 않는다");
    console.log(`  ${X}: "내 대상이 바뀌었어요" → 확인 뒤 다시 안 뜸, ${Z}: "내 마니또가 바뀌었어요"(파트·이름 없음) → 추리 보드, 다른 사람은 없음`);
  }

  step(`${X}: 내 미션의 대상이 ${Z}로, 2주차를 새로 해서 완료 → ${Z}가 그 코드로 인증`);
  {
    const g = u[X]; await g.reload(); await H.tab(g, "내 미션");
    assert.equal(await H.readTarget(g), Z);
    await H.panel(g, "1주차 미션 ✔").getByText(/이전 대상이 인증했어요/).waitFor(); // 1주차는 Y가 인증(지금 대상 이름으로 적지 않는다)
    const slot = H.panel(g, "2주차 미션");
    await slot.locator(".chosen").waitFor();
    // 완료 전 쪽지(규칙 20261128): 메뉴판·예고를 먼저 보내고, 미션을 다 한 뒤에 완료를 알린다. 이 쪽지에는 코드가 없다
    await slot.getByRole("button", { name: "완료 전에 쪽지 먼저 보내기" }).click();
    await slot.locator(".pre-notes textarea").fill("마니또 카페 메뉴판: 1) 커피 2) 차 3) 초코");
    await slot.locator(".pre-notes").getByRole("button", { name: "쪽지 보내기" }).click();
    await slot.getByText(/미션을 다 한 뒤에 위의 "미션 완료 알리기"를 눌러 주세요/).waitFor();
    assert.equal(await H.panel(g, "2주차 미션 ✔").count(), 0, "쪽지만 보내면 완료가 아니다");
    {
      const z = u[Z]; await z.reload(); await H.tab(z, "추리 보드");
      const inbox = H.panel(z, "마니또에게서 온 것");
      await inbox.getByText("마니또 카페 메뉴판: 1) 커피 2) 차 3) 초코").waitFor();
      assert.equal(await z.getByRole("button", { name: /받은 게 없어요/ }).count(), 0, "완료 전 쪽지만 온 주차에는 '받은 게 없어요'가 없다");
      assert.equal(await z.locator(".reminder-bar p", { hasText: "인증" }).count(), 0, "완료 전 쪽지만으로는 인증하라는 할 일이 뜨지 않는다");
      const n = await H.readDoc(`deliveries/${zPid}_2_n1`);
      assert.equal(n.kind, "note"); assert.equal(n.code, null);
      console.log(`  ${X}: 완료 전에 메뉴판 쪽지를 먼저 보냄(코드 없음) → ${Z}의 받은 것에 보이고, 완료·인증 요청은 아직 아님`);
    }
    await slot.locator("textarea").first().fill("2주차는 새 대상에게!");
    await slot.getByRole("button", { name: "미션 완료 알리기" }).click();
    await H.panel(g, "2주차 미션 ✔").waitFor();
    const z = u[Z]; await z.reload(); await H.tab(z, "추리 보드");
    const inbox = H.panel(z, "마니또에게서 온 것");
    await inbox.getByText("2주차는 새 대상에게!").waitFor();
    await inbox.getByText(`${Y}의 1주차 쪽지`).waitFor(); // 1주차에 받은 것(Y가 보냄)은 그대로
    const entry = H.panel(z, "인증하기");
    await entry.getByPlaceholder("쪽지에 적힌 4자리").fill(before.codesY[2]);
    await entry.locator("textarea").fill("2주차 쪽지도 잘 받았어요. 새 마니또님 고마워요!");
    await entry.getByRole("button", { name: "인증하기" }).click();
    await z.getByText("인증했어요. 응모권 1장이 쌓였어요.").waitFor();
    // 단서: X의 답, 용의자 보드: Y는 빠지고(이제 누구의 마니또도 아님), 내 파트(가파트)인 X도 후보(추리 보드는 내 파트를 빼지 않는다)
    const clues = H.panel(z, "단서 2 / 6");
    await clues.locator(".clue-a", { hasText: answers[X][0] }).first().waitFor();
    const opts = await H.panel(z, "용의자 보드").locator("select").first().locator("option").allInnerTexts();
    assert.ok(!opts.includes(Y), `용의자 보드에 ${Y}가 없다: ${opts}`);
    assert.ok(opts.includes(X), "내 파트인 새 마니또도 미션 기간에 추측할 수 있다");
    assert.equal(await H.panel(z, "용의자 보드").getByText(/우리 파트 사람은/).count(), 0);
    console.log(`  ${Z}: 1번 단서 "${answers[X][0]}"(${X}의 답), 용의자 후보 ${opts.filter((o) => o && !o.includes("고르")).join("·")}`);
    // 다른 사람의 용의자 보드에서도 Y는 빠진다
    const o = u[NAMES.find((n) => ![X, Y, Z].includes(n))]; await o.reload(); await H.tab(o, "추리 보드");
    assert.ok(!(await H.panel(o, "용의자 보드").locator("select").first().locator("option").allInnerTexts()).includes(Y));
  }

  step("운영 화면: 짝 현황·배정 점검·코드 점검");
  {
    await admin.reload(); await H.tab(admin, "운영");
    await admin.getByText(/배정 점검: 정상이에요/).waitFor();
    // 모두의 미션 진행(12/1 "2주차 미션 완료율 100퍼센트 아니야"): 운영자 화면이 다시 센 완료율에서 빠진 사람(Y)은
    // 2주차부터 분모·분자에서 빠진다. 1주차는 Y도 참여 중이었으므로 4명 기준
    {
      const done = { 1: 0, 2: 0 }, active = { 1: NAMES.length, 2: NAMES.length - 1 };
      for (const n of NAMES) {
        const m = (await H.readDoc(`giverMissions/${pidOf[n]}`)).done || {};
        if (m["1"] === true) done[1]++;
        if (m["2"] === true && n !== Y) done[2]++;
      }
      const want = { 1: Math.round((done[1] / active[1]) * 100), 2: Math.round((done[2] / active[2]) * 100) };
      let pg = null;
      for (let k = 0; k < 60; k++) {
        pg = (await H.readDoc("public/progress")).weeks || null;
        if (pg && pg[1] === want[1] && pg[2] === want[2]) break;
        await admin.waitForTimeout(250);
      }
      assert.deepEqual(pg, want, `완료율: 1주차 ${done[1]}/${active[1]}, 2주차 ${done[2]}/${active[2]}(${Y} 제외)`);
      assert.notEqual(want[2], Math.round((done[2] / NAMES.length) * 100), "빠진 사람을 세었을 때와 다른 숫자라 확인이 의미 있다");
      console.log(`  모두의 미션 진행: 1주차 ${want[1]}%(${done[1]}/${active[1]}), 2주차 ${want[2]}%(${done[2]}/${active[2]} — 빠진 ${Y}는 2주차부터 뺌)`);
    }
    const pairs = H.panel(admin, "짝 현황");
    assert.match(await pairs.locator("h2").innerText(), /짝 현황 \(3쌍\)/);
    await pairs.getByRole("button", { name: "짝 현황 보기" }).click();
    const yRow = pairs.locator("tr.row-left");
    await yRow.getByText("(중도 이탈)").waitFor();
    assert.match(await yRow.innerText(), /인증됨/);
    assert.match(await yRow.innerText(), /이탈\(이어 받음\)/);
    const xRow = pairs.locator("tr", { has: admin.locator("td.left", { hasText: new RegExp(`^${X}`) }) }).first();
    assert.match(await xRow.innerText(), new RegExp(`→ ${Y}`), "X의 1주차는 Y에게 한 것으로 표시");
    await admin.getByRole("button", { name: "인증 코드 점검하기" }).click();
    await admin.getByText(/인증 코드 점검: 정상이에요/).waitFor();
    console.log("  배정 점검·코드 점검 정상, 짝 현황 3쌍 + 중도 이탈 줄, X의 1주차는 (→ Y)");
  }

  step("최종 지목: 파트 단서(내 파트 가파트)로 후보가 좁혀짐 → Z가 X를 지목");
  await H.panel(admin, "주차").getByRole("button", { name: "3주차" }).click();
  await admin.locator(".hud-chip", { hasText: "3주차" }).waitFor();
  await advance("최종 지목");
  {
    const z = u[Z]; await z.reload(); await H.tab(z, "추리 보드");
    await H.panel(z, "단서 2 / 6").locator(".part-hint .clue-a", { hasText: "가파트" }).waitFor();
    const board = H.panel(z, "용의자 보드");
    const opts = await board.locator("select").first().locator("option").allInnerTexts();
    assert.ok(opts.includes(X), `파트 단서가 내 파트면 내 파트 사람도 후보: ${opts}`);
    assert.ok(!opts.includes(Y));
    await board.locator("select").first().selectOption({ label: X });
    await board.getByRole("button", { name: "이 사람으로 지목" }).click();
    await board.getByText(`내 지목: ${X}`).waitFor();
    console.log(`  ${Z}: 마지막 단서 가파트 → 후보에 ${X} 포함, ${X}를 지목`);
    // 운영 화면 "최종 지목 중": 중도 이탈로 표시한 사람은 안 한 사람 수·목록·표에 없다(지목하지 않아도 된다)
    const gs = H.panel(admin, "최종 지목 중");
    await gs.locator("tbody tr", { hasText: Z }).locator("td", { hasText: "O" }).waitFor();
    const names = await gs.locator("tbody tr td:nth-child(2)").allInnerTexts();
    assert.ok(names.includes(X) && names.includes(Z) && !names.includes(Y), `최종 지목 중 표: ${names}`);
    assert.match(await gs.locator("h2").innerText(), new RegExp(`안 한 사람 ${names.length - 1}명`));
    assert.ok(!(await gs.locator("p.note").innerText().catch(() => "")).includes(Y), "안 한 사람 목록에 빠진 사람이 없다");
    console.log(`  운영 화면 최종 지목 중: 표 ${names.length}명(빠진 ${Y} 없음), 안 한 사람 ${names.length - 1}명`);
  }

  step("집계: 응모권은 주차마다 그 주차의 짝으로");
  await advance("마감");
  await advance("집계");
  await admin.getByRole("button", { name: "집계하기" }).click();
  for (let k = 0; k < 50 && !(await H.readDoc("results/public")).ticketDetail; k++) await admin.waitForTimeout(200);
  {
    const t = (await H.readDoc("results/public")).ticketDetail;
    assert.equal(t[xPid].mission, 2, `${X}: 1주차(${Y} 인증) + 2주차(${Z} 인증)`);
    // 짝을 이어 붙여 빠진 사람은 빠지기 전까지 한 것의 응모권을 받는다(중도 이탈 표시는 그대로) — 사용자가 정함, 12/8
    assert.ok(t[yPid].mission + t[yPid].entries >= 1, `${Y}: 빠지기 전 주차의 미션·인증`);
    assert.equal(t[yPid].total, t[yPid].mission + t[yPid].card + t[yPid].cost + t[yPid].entries + t[yPid].comp + t[yPid].partBonus, `${Y}: 빠지기 전까지의 응모권 인정(은신·정답 지목 없음)`);
    assert.equal((await H.readDoc(`roster/${yPid}`)).dropout, true, "중도 이탈 표시는 그대로");
    {
      // 파트 대항전 완수율에는 넣지 않는다: Y의 파트 인원에 Y가 없다
      const res = await H.readDoc("results/public");
      const roster = await Promise.all([xPid, yPid, zPid].map((pid) => H.readDoc(`roster/${pid}`)));
      const yPart = roster[1].part;
      const row = (res.partBoard || []).find((x) => x.part === yPart);
      const all = Object.keys(res.tickets || {});
      const parts = await Promise.all(all.map(async (pid) => (await H.readDoc(`roster/${pid}`)).part));
      const mates = parts.filter((p) => p === yPart).length;
      assert.equal(row ? row.members : 0, mates - 1, `${yPart} 파트 인원에서 ${Y}는 뺀다`);
    }
    assert.equal(t[zPid].guess, 1, `${Z}: 정답 지목(${X})`);
    assert.ok(t[zPid].entries >= 2, `${Z}: ${Y}의 1주차 + ${X}의 2주차 인증`);
    console.log(`  ${X} 미션 ${t[xPid].mission}, ${Z} 인증 입력 ${t[zPid].entries}·정답 ${t[zPid].guess}, ${Y} ${t[yPid].total}장(빠지기 전까지 인정, 파트 완수율에는 없음)`);
  }

  await b.close();
  console.log("\n콘솔 오류·경고", errs.length, "건"); errs.slice(0, 8).forEach((e) => console.log("  ", e));
  if (errs.length) process.exit(1);
  console.log("완료");
})().catch((e) => { console.error("실패:", e.message.split("\n").slice(0, 8).join("\n")); process.exit(1); });
