// 미션 늦게 열어 주기(운영 화면 "미션 늦게 열어 주기 (한 사람)", 규칙 20261208)를 실제 화면으로 확인한다 (npm run dev:emu 대상, 3명·3개 파트)
//  - 최종 지목 단계에는 3주차 미션이 모두에게 닫혀 있다
//  - 처음 운영자가 한 사람에게 끝나는 시각을 정해 열어 주면: 그 사람만 할 일 줄·내 미션에 안내가 뜨고 카드를 고르고 완료를 알릴 수 있다
//  - 열어 주지 않은 사람은 그대로 닫혀 있고, 대상은 평소처럼 인증한다
//  - 운영 화면 목록에 상태(열려 있음 → 완료함), "닫기"를 누르면 그 사람 화면이 다시 닫힌다
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const H = require("./helpers.cjs");
const step = (t) => console.log(`▶ ${t}`);
const FS = `http://127.0.0.1:8080/v1/projects/${H.P}/databases/(default)/documents`;
const owner = { Authorization: "Bearer owner", "Content-Type": "application/json" };
const SHOTS = process.env.LATE_SHOTS || path.join(__dirname, "shots", "late");

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  await H.reset();
  const b = await chromium.launch(); const errs = []; const dialogs = []; const mk = H.maker(b, errs, dialogs);
  const admin = await mk("운영자", { width: 1100, height: 900 });
  const NAMES = ["가나", "다라", "마바"];
  const inv = await H.setupAdmin(admin, ["가나,가파트", "다라,나파트", "마바,다파트"], "ladmin@example.com");
  const u = {}, target = {};
  for (const [i, name] of NAMES.entries()) {
    const p = await mk(name); u[name] = p;
    await H.signup(p, inv[name], `l${i}@example.com`);
    await p.locator(".target-name:visible").waitFor();
    target[name] = await H.readTarget(p);
  }
  await admin.getByRole("button", { name: /다음 단계로: 미션 진행/ }).click();
  await admin.locator(".hud-chip", { hasText: "미션 진행" }).waitFor();
  // 3주차까지 연다(주차 열기 화면은 flow.cjs가 확인한다)
  const r = await fetch(`${FS}/config/app?updateMask.fieldPaths=week`, { method: "PATCH", headers: owner, body: JSON.stringify({ fields: { week: { integerValue: "3" } } }) });
  assert.ok(r.ok, `주차 바꾸기 ${r.status}`);
  const W3 = "3주차 공통 미션";

  step("다라는 미션 진행 단계에 3주차(칭찬만)를 완료 → 미션 마감(최종 지목 단계)");
  {
    const p = u["다라"];
    await p.locator(".hud-chip", { hasText: "미션 진행 3주차" }).waitFor();
    await H.tab(p, "내 미션");
    const slot = H.panel(p, W3);
    await slot.locator(".level-pick.level-easy").click();
    await slot.locator("textarea").fill("늘 먼저 인사해 줘서 고마웠어요. 내년에도 잘 부탁해요!");
    await slot.getByRole("button", { name: "칭찬 카드 보내기" }).click();
    await H.panel(p, `${W3}: 올해의 칭찬 한 줄 ✔`).waitFor();
  }
  await H.tab(admin, "운영");
  await admin.getByRole("button", { name: "다음 단계로: 최종 지목" }).click();
  await admin.locator(".hud-chip", { hasText: "최종 지목" }).waitFor();

  step("최종 지목 단계: 가나·마바의 3주차 칸은 닫혀 있다");
  const g = u["가나"], m = u["마바"];
  for (const p of [g, m]) {
    await p.locator(".hud-chip", { hasText: "최종 지목" }).waitFor();
    await H.tab(p, "내 미션");
    await H.panel(p, W3).getByText(/3주차 미션은 마감됐어요/).waitFor();
    assert.equal(await H.panel(p, W3).locator(".level-pick").count(), 0, "닫힌 칸은 난이도를 고를 수 없다");
  }
  console.log("  가나·마바: '3주차 미션은 마감됐어요', 난이도 고르기 없음");

  step("운영 화면: 가나에게만 열어 주기(완료한 다라는 목록에 없고, 이름을 적어야 버튼이 켜진다)");
  const panel = H.panel(admin, "미션 늦게 열어 주기 (한 사람)");
  await panel.waitFor();
  const options = (await panel.locator("select option").allInnerTexts()).slice(1);
  assert.deepEqual(options, ["가나", "마바"], "3주차를 완료하지 않은 사람만 고를 수 있다");
  await panel.locator("select").selectOption({ label: "가나" });
  const btn = panel.getByRole("button", { name: /까지 열어 주기$/ });
  assert.ok(await btn.isDisabled(), "이름을 적기 전에는 꺼져 있다");
  await panel.getByPlaceholder('확인: "가나" 입력').fill("가나");
  await btn.click();
  await panel.getByText(/가나님에게 3주차 미션을 .*까지 열어 줬어요/).waitFor();
  assert.ok(dialogs.some((d) => d.includes("가나님에게만 3주차 미션을") && d.includes("다른 사람과 다른 주차는 그대로 닫혀 있어요")), "확인창");
  await panel.getByText("열어 준 사람 1명").waitFor();
  await panel.locator("li", { hasText: "가나" }).getByText(/열려 있음/).waitFor();
  await panel.screenshot({ path: path.join(SHOTS, "01-admin-open.png") });
  console.log("  운영 화면: 고를 수 있는 사람 = 가나·마바, 가나에게 열어 줌 → 목록 '열려 있음'");

  step("가나: 새로 고치지 않아도 할 일 줄과 내 미션에 안내 → 칭찬 + 도전 카드로 완료");
  let card = "";
  {
    await H.tab(g, "규칙");
    const bar = g.locator(".reminder-bar");
    await bar.getByText(/나에게만 따로 열어 줬어요/).waitFor();
    await bar.screenshot({ path: path.join(SHOTS, "02-reminder.png") });
    await bar.getByRole("button", { name: "내 미션으로 가기" }).click();
    const slot = H.panel(g, W3);
    await slot.locator(".deadline-line", { hasText: "나에게만 따로 열어 줬어요" }).waitFor();
    assert.equal(await g.locator(".stamp.is-open:visible").count(), 1, "스탬프 3주차가 '진행 중'");
    await H.panel(g, "이번 주 할 일").getByText(/3주차 미션 하기 — 운영진이 .*까지 나에게만 따로 열어 줬어요/).waitFor();
    await slot.screenshot({ path: path.join(SHOTS, "03-slot-open.png") });
    await slot.locator(".level-pick.level-hard:not(.is-gold)").click();
    await slot.locator(".dealt .card:not(:has(.cost-tag))").click();
    card = (await slot.locator(".chosen .chosen-text").innerText()).trim();
    await slot.locator("textarea").first().fill("올해 늘 웃으며 도와줘서 정말 고마웠어요!");
    await slot.getByRole("button", { name: "칭찬 보내고 미션 완료 알리기" }).click();
    await H.panel(g, `${W3}: 올해의 칭찬 한 줄 ✔`).waitFor();
    console.log(`  가나: 할 일 줄 안내 → 내 미션 3주차 칸이 열림 → 칭찬 + 도전 카드("${card}") 완료`);
  }

  step("마바(열어 주지 않음): 그대로 닫혀 있다");
  await H.panel(m, W3).getByText(/3주차 미션은 마감됐어요/).waitFor();
  assert.equal(await H.panel(m, W3).locator(".level-pick").count(), 0);
  assert.equal(await m.locator(".reminder-bar", { hasText: "따로 열어 줬어요" }).count(), 0);

  step("가나의 대상: 받은 칭찬·카드를 보고 평소처럼 인증");
  {
    const t = u[target["가나"]];
    await t.reload();
    await H.tab(t, "추리 보드");
    const inbox = H.panel(t, "마니또에게서 온 것");
    await inbox.getByText(`마니또가 고른 카드: 도전 · ${card}`).waitFor();
    const code = await inbox.locator(".dialogue.gold strong.mono").first().innerText();
    const entry = H.panel(t, "인증하기");
    await entry.getByPlaceholder("쪽지에 적힌 4자리").fill(code);
    await entry.locator(".card-check").getByText(card).waitFor();
    await entry.locator("textarea").fill("늦게라도 챙겨 줘서 고마워요. 칭찬 카드 잘 받았어요!");
    await entry.getByRole("button", { name: "인증하기" }).click();
    await t.getByText("인증했어요. 응모권 1장이 쌓였어요.").waitFor();
    console.log("  대상: 최종 지목 단계에 받은 3주차 미션을 카드 확인과 함께 인증");
  }

  step("운영 화면: 가나 '완료함' → 닫기, 마바에게 열었다가 닫으면 마바 화면이 다시 닫힌다");
  {
    await panel.locator("li", { hasText: "가나" }).getByText(/완료함/).waitFor();
    assert.deepEqual((await panel.locator("select option").allInnerTexts()).slice(1), ["마바"], "완료한 가나는 고를 사람에서 빠진다");
    await panel.locator("li", { hasText: "가나" }).getByRole("button", { name: "닫기" }).click();
    await panel.getByText("가나님에게 열어 준 것을 닫았어요.").waitFor();
    assert.equal(await H.panel(g, `${W3}: 올해의 칭찬 한 줄 ✔`).count(), 1, "닫아도 완료한 미션은 그대로");
    await panel.locator("select").selectOption({ label: "마바" });
    await panel.getByPlaceholder('확인: "마바" 입력').fill("마바");
    await panel.getByRole("button", { name: /까지 열어 주기$/ }).click();
    await panel.locator("li", { hasText: "마바" }).getByText(/열려 있음/).waitFor();
    await H.tab(m, "내 미션"); // 마바가 가나의 대상이었으면 위에서 추리 보드로 옮겨 가 있다
    await H.panel(m, W3).locator(".level-pick").first().waitFor();
    await panel.locator("li", { hasText: "마바" }).getByRole("button", { name: "닫기" }).click();
    await H.panel(m, W3).getByText(/3주차 미션은 마감됐어요/).waitFor();
    assert.equal(await H.panel(m, W3).locator(".level-pick").count(), 0, "닫으면 다시 고를 수 없다");
    console.log("  가나 '완료함' → 닫아도 완료는 그대로 / 마바: 열면 칸이 열리고 닫으면 다시 '마감됐어요'");
  }

  step("이미 완료한 다라에게 '쪽지 더 보내기'만 열어 주기 → 다라가 대상에게 쪽지를 더 보냄 → 닫으면 다시 못 보냄");
  {
    const d = u["다라"];
    await H.tab(d, "내 미션"); // 다라가 가나의 대상이었으면 위에서 추리 보드로 옮겨 가 있다
    const done = H.panel(d, `${W3}: 올해의 칭찬 한 줄 ✔`);
    await done.waitFor();
    assert.equal(await done.getByRole("button", { name: "쪽지 더 보내기" }).count(), 0, "열어 주기 전에는 쪽지를 더 보낼 수 없다");
    await panel.getByLabel(/이미 완료한 사람에게/).check();
    assert.deepEqual((await panel.locator("select option").allInnerTexts()).slice(1), ["가나", "다라"], "체크하면 3주차를 완료한 사람만");
    await panel.locator("select").selectOption({ label: "다라" });
    await panel.getByPlaceholder('확인: "다라" 입력').fill("다라");
    await panel.getByRole("button", { name: /까지 열어 주기$/ }).click();
    await panel.getByText(/다라님에게 3주차 "쪽지 더 보내기"를 .*까지 열어 줬어요/).waitFor();
    assert.ok(dialogs.some((x) => x.includes('다라님에게만 3주차 "쪽지 더 보내기"를') && x.includes("완료 표시와 응모권은 달라지지 않아요")), "확인창");
    await panel.locator("li", { hasText: "다라" }).getByText("완료함 · 쪽지 더 보내기 열려 있음").waitFor();
    await done.getByText(/"쪽지 더 보내기"를 .*까지 나에게만 따로 열어 줬어요/).waitFor();
    await done.getByRole("button", { name: "쪽지 더 보내기" }).click();
    await done.locator("textarea").fill("송년회 전에 한마디 더 보내요. 3주 동안 즐거웠어요!");
    await done.getByRole("button", { name: "쪽지 보내기" }).click();
    await done.getByText(/에게 쪽지를 보냈어요\./).waitFor();
    await done.screenshot({ path: path.join(SHOTS, "05-notes-only.png") });
    await H.tab(d, "규칙");
    await d.locator(".reminder-bar p", { hasText: "나에게만 따로 열어 줬어요" }).waitFor();
    assert.match(await d.locator(".reminder-bar p", { hasText: "나에게만 따로 열어 줬어요" }).innerText(), /3주차 "쪽지 더 보내기"를 .*까지 나에게만 따로 열어 줬어요/);
    const t = u[target["다라"]];
    await H.tab(t, "추리 보드");
    await t.getByText("송년회 전에 한마디 더 보내요. 3주 동안 즐거웠어요!").first().waitFor();
    await panel.locator("li", { hasText: "다라" }).getByRole("button", { name: "닫기" }).click();
    await H.tab(d, "내 미션");
    await done.getByRole("button", { name: "쪽지 더 보내기" }).waitFor({ state: "detached" });
    console.log(`  다라(완료함): 쪽지 더 보내기만 열림 → 대상 ${target["다라"]} 화면에 쪽지 도착 → 닫으면 버튼이 사라짐`);
  }

  console.log("콘솔 오류·경고", errs.length, "건"); errs.slice(0, 5).forEach((e) => console.log("  ", e));
  await b.close();
  if (errs.length) process.exit(1);
  console.log("완료");
})().catch((e) => { console.error("실패:", e.message.split("\n").slice(0, 4).join("\n")); process.exit(1); });
