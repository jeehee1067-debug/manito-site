// 최종 지목 보완(운영 화면 "최종 지목 보완", lib/finalGuess.js)을 실제 화면으로 확인한다 (npm run dev:emu 대상, 4명·4개 파트)
//  - 최종 지목이 마감된 뒤(마감·집계 단계)에만 패널이 보인다
//  - 직접 지목하지 않은 사람 중 3주차 추측을 남긴 사람의 추측을 최종 지목으로 반영(켜기 전에는 아무것도 달라지지 않는다)
//  - 한 사람의 최종 지목을 처음 운영자가 대신 입력(이름을 적어야 버튼이 켜짐) — 3주차 추측보다 먼저
//  - 본인이 직접 한 지목은 그대로(3주차 추측이 달라도)
//  - 집계: 맞힌 지목에 정답 지목 +1장, 결과에 출처(guessSrc), 짝 현황·결과 표에 출처 표시
//  - 끄고 취소한 뒤 다시 집계하면 원래대로
// 준비 자료(주차별 추측·직접 한 최종 지목)는 화면으로 만들려면 3주차까지 넘겨야 해서 에뮬레이터에 직접 넣는다.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const H = require("./helpers.cjs");
const step = (t) => console.log(`▶ ${t}`);
const SHOTS = process.env.FINALGUESS_SHOTS || path.join(__dirname, "shots", "finalguess");

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  await H.reset();
  const b = await chromium.launch(); const errs = []; const dialogs = []; const mk = H.maker(b, errs, dialogs);
  const admin = await mk("운영자", { width: 1100, height: 900 });
  const NAMES = ["가나", "다라", "마바", "사아"];
  const inv = await H.setupAdmin(admin, ["가나,가파트", "다라,나파트", "마바,다파트", "사아,라파트"], "xadmin@example.com");
  const u = {}, target = {};
  for (const [i, name] of NAMES.entries()) {
    const p = await mk(name); u[name] = p;
    await H.signup(p, inv[name], `x${i}@example.com`);
    await p.locator(".target-name:visible").waitFor();
    target[name] = await H.readTarget(p);
  }
  const pidOf = Object.fromEntries(Object.entries((await H.readDoc("public/roster")).people).map(([pid, v]) => [v.name, pid]));
  const manito = Object.fromEntries(NAMES.map((n) => [target[n], n])); // 대상 이름 → 그 사람의 마니또 이름
  const other = (n) => NAMES.find((x) => x !== n && x !== manito[n]); // 내 마니또가 아닌 다른 사람
  const advance = async (to) => { await admin.getByRole("button", { name: `다음 단계로: ${to}` }).click(); await admin.locator(".hud-chip", { hasText: to }).waitFor(); };
  await admin.getByRole("button", { name: /다음 단계로: 미션 진행/ }).click();
  await admin.locator(".hud-chip", { hasText: "미션 진행" }).waitFor();
  await H.tab(admin, "운영");
  await advance("최종 지목");

  // 가나: 직접 최종 지목(틀림) + 3주차 추측(맞음) / 다라: 3주차 추측만(맞음) / 마바: 3주차 추측만(틀림) / 사아: 아무것도 없음
  await H.writeDoc(`guesses/${pidOf["가나"]}`, { guessPid: pidOf[other("가나")], createdAt: new Date(), n: 1 });
  await H.writeDoc(`midGuesses/${pidOf["가나"]}`, { guesses: { 3: pidOf[manito["가나"]] }, n: 1 });
  await H.writeDoc(`midGuesses/${pidOf["다라"]}`, { guesses: { 1: pidOf[other("다라")], 3: pidOf[manito["다라"]] }, n: 2 });
  await H.writeDoc(`midGuesses/${pidOf["마바"]}`, { guesses: { 3: pidOf[other("마바")] }, n: 1 });
  const TITLE = /^최종 지목 보완/;
  assert.equal(await H.panel(admin, TITLE).count(), 0, "최종 지목 단계에는 패널이 없다");

  step("마감 단계: 패널에 직접 지목 안 한 사람 3명, 3주차 추측을 남긴 2명 · 맞힌 1명(이름은 눌러야)");
  await advance("마감");
  const panel = H.panel(admin, TITLE);
  await panel.waitFor();
  await panel.locator("h2.panel-title", { hasText: "최종 지목 보완 (직접 지목 안 한 사람 3명)" }).waitFor();
  await panel.getByText("3주차 추측을 최종 지목으로 반영 — 꺼짐").waitFor();
  assert.match(await panel.innerText(), /3주차 추측을 남긴 사람 2명 · 그중 실제 마니또를 맞힌 사람 1명/);
  assert.ok(!(await panel.innerText()).includes(`다라 → ${manito["다라"]}`), "이름은 눌러야 보인다");
  await panel.getByRole("button", { name: "이름 보기" }).click();
  await panel.getByText(`다라 → ${manito["다라"]} ✔ 정답`).waitFor();
  await panel.getByText(`마바 → ${other("마바")} (오답)`).waitFor();
  await panel.screenshot({ path: path.join(SHOTS, "01-before.png") });
  const pairs = H.panel(admin, "짝 현황");
  {
    const tog = pairs.getByRole("button", { name: /짝 현황 (보기|가리기)/ });
    if ((await tog.innerText()).includes("보기")) await tog.click();
    await pairs.locator("tbody tr").first().waitFor();
    assert.equal(await pairs.getByText("3주차 추측 반영").count(), 0, "켜기 전에는 짝 현황에 반영되지 않는다");
  }

  step("3주차 추측 반영 켜기 → meta/finalGuess.week3, 짝 현황에 '3주차 추측 반영' 2건(직접 지목한 가나는 그대로)");
  await panel.getByRole("button", { name: "3주차 추측을 최종 지목으로 반영하기" }).click();
  await panel.getByText("3주차 추측을 최종 지목으로 반영 — 켜짐").waitFor();
  assert.ok(dialogs.some((x) => x.includes("3주차 추측을 남긴 2명의 추측을 최종 지목으로 반영할까요?") && x.includes("맞힌 사람은 1명") && x.includes("은신 응모권 +2장을 받지 못해요")), "확인창에 무엇이 달라지는지");
  assert.equal((await H.readDoc("meta/finalGuess")).week3, true);
  await pairs.getByText("3주차 추측 반영").first().waitFor();
  assert.equal(await pairs.getByText("3주차 추측 반영").count(), 2);
  await panel.getByText("지금 보완해도 지목이 없는 사람: 1명 (사아)").waitFor();
  assert.equal((await H.readDoc(`guesses/${pidOf["다라"]}`)).guessPid, undefined, "최종 지목 문서는 만들지 않는다");

  step("사아의 최종 지목을 대신 입력(이름을 적어야 버튼이 켜짐) → meta/finalGuess.items, 짝 현황에 '운영자가 대신 입력'");
  await panel.getByLabel("최종 지목을 대신 입력할 사람", { exact: true }).selectOption(pidOf["사아"]);
  await panel.getByLabel("그 사람이 지목한 마니또").selectOption(pidOf[manito["사아"]]);
  const btn = panel.getByRole("button", { name: "최종 지목 대신 입력" });
  assert.ok(await btn.isDisabled(), "이름을 적기 전에는 꺼져 있다");
  await panel.getByPlaceholder('확인: "사아" 입력').fill("사아");
  await btn.click();
  await panel.getByText("사아님의 최종 지목을 대신 입력했어요. 집계할 때 반영돼요.").waitFor();
  await panel.getByText("대신 입력한 최종 지목 1건").waitFor();
  await panel.locator("li", { hasText: `사아 → ${manito["사아"]}` }).getByText(/✔ 정답 · 집계에 반영/).waitFor();
  assert.equal((await H.readDoc("meta/finalGuess")).items[pidOf["사아"]].guessPid, pidOf[manito["사아"]]);
  await pairs.getByText("운영자가 대신 입력").waitFor();
  await panel.getByText("지금 보완해도 지목이 없는 사람: 0명").waitFor();
  await panel.screenshot({ path: path.join(SHOTS, "02-on.png") });

  step("집계: 다라·사아 정답 지목 +1, 마바·가나 0(가나는 직접 한 틀린 지목이 먼저), 결과에 출처");
  await advance("집계");
  await admin.getByRole("button", { name: "집계하기" }).click();
  for (let k = 0; k < 50 && !(await H.readDoc("results/public")).ticketDetail; k++) await admin.waitForTimeout(200);
  {
    const r = await H.readDoc("results/public");
    const t = r.ticketDetail;
    assert.deepEqual(NAMES.map((n) => t[pidOf[n]].guess), [0, 1, 0, 1], "정답 지목 응모권");
    assert.deepEqual(r.guesses, {
      [pidOf["가나"]]: pidOf[other("가나")], [pidOf["다라"]]: pidOf[manito["다라"]],
      [pidOf["마바"]]: pidOf[other("마바")], [pidOf["사아"]]: pidOf[manito["사아"]],
    });
    assert.deepEqual(r.guessSrc, { [pidOf["다라"]]: "week3", [pidOf["마바"]]: "week3", [pidOf["사아"]]: "proxy" });
    assert.deepEqual([r.stats.guessed, r.stats.correct], [4, 2]);
    console.log("  집계: 정답 지목 가나 0 · 다라 1 · 마바 0 · 사아 1, 지목 4명 중 정답 2명, 출처 3건");
  }
  await admin.getByRole("button", { name: "검산(다시 계산해 비교)" }).click();
  await admin.getByText("검산: 저장된 응모권이 지금 자료로 다시 계산한 값과 모두 같아요.").waitFor();
  await panel.getByText('집계한 뒤에 바꿨으면 "다시 집계"를 눌러야 반영돼요.').waitFor();

  step("결과 표(운영자용) 비고에 출처");
  await H.tab(admin, "결과");
  {
    const sheet = H.panel(admin, "결과 표 (운영자용)");
    await sheet.getByRole("button").first().click();
    await sheet.getByText("최종 지목은 3주차 추측을 반영").first().waitFor();
    assert.equal(await sheet.getByText("최종 지목은 3주차 추측을 반영").count(), 2);
    assert.equal(await sheet.getByText("최종 지목은 운영자가 대신 입력").count(), 1);
    await sheet.screenshot({ path: path.join(SHOTS, "03-sheet.png") });
  }
  await H.tab(admin, "운영");

  step("끄고 취소한 뒤 다시 집계하면 직접 한 지목만 남는다");
  await panel.getByRole("button", { name: "3주차 추측 반영 끄기" }).click();
  await panel.getByText("3주차 추측을 최종 지목으로 반영 — 꺼짐").waitFor();
  await panel.locator("li", { hasText: `사아 → ${manito["사아"]}` }).getByRole("button", { name: "취소" }).click();
  await panel.getByText(/사아님의 대신 입력을 취소했어요/).waitFor();
  await admin.getByRole("button", { name: "검산(다시 계산해 비교)" }).click();
  await admin.getByText(/검산: \d+명이 달라요/).waitFor();
  await admin.getByRole("button", { name: "다시 집계" }).click();
  for (let k = 0; k < 50 && Object.keys((await H.readDoc("results/public")).guesses).length !== 1; k++) await admin.waitForTimeout(200);
  {
    const r = await H.readDoc("results/public");
    assert.deepEqual(r.guesses, { [pidOf["가나"]]: pidOf[other("가나")] });
    assert.deepEqual(r.guessSrc, {});
    assert.deepEqual(NAMES.map((n) => r.ticketDetail[pidOf[n]].guess), [0, 0, 0, 0]);
    console.log("  끄고 취소한 뒤 다시 집계: 지목 1명(직접 한 것), 출처 0건, 정답 지목 응모권 모두 0");
  }

  assert.deepEqual(errs, [], "콘솔 오류 없음");
  await b.close();
  console.log("✔ finalguess.cjs 통과");
})().catch((e) => { console.error(e); process.exit(1); });
