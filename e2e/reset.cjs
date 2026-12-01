// 완료 되돌리기(운영 화면 "완료 되돌리기 (한 사람)", 규칙 20261203)를 실제 화면으로 확인한다 (npm run dev:emu 대상, 3명·3개 파트)
//  - 처음 운영자가 한 사람의 이번 주차 완료를 되돌리면: 그 사람의 주차 칸이 다시 열리고, 대상에게 간 완료 알림이 사라지고, 다시 고르고 완료할 수 있다
//  - 대상이 이미 인증한 주차는 되돌릴 수 없다(화면에 이유, 버튼 없음)
//  - 되돌린 기록이 남는다
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const H = require("./helpers.cjs");
const step = (t) => console.log(`▶ ${t}`);

(async () => {
  await H.reset();
  const b = await chromium.launch(); const errs = []; const mk = H.maker(b, errs);
  const admin = await mk("운영자", { width: 1100, height: 900 });
  const NAMES = ["가나", "다라", "마바"];
  const inv = await H.setupAdmin(admin, ["가나,가파트", "다라,나파트", "마바,다파트"], "radmin@example.com");
  const u = {}, target = {};
  for (const [i, name] of NAMES.entries()) {
    const p = await mk(name); u[name] = p;
    await H.signup(p, inv[name], `r${i}@example.com`);
    await p.locator(".target-name:visible").waitFor();
    target[name] = await H.readTarget(p);
  }
  await admin.getByRole("button", { name: /다음 단계로: 미션 진행/ }).click();
  await admin.locator(".hud-chip", { hasText: "미션 진행" }).waitFor();

  const complete = async (name, msg, level = "easy") => {
    const p = u[name];
    await p.reload(); await H.tab(p, "내 미션");
    const slot = H.panel(p, "1주차 미션");
    await H.pickCard(slot, level);
    await slot.locator("textarea").fill(msg);
    await slot.getByRole("button", { name: "미션 완료 알리기" }).click();
    await H.panel(p, "1주차 미션 ✔").waitFor();
  };

  step("가나가 1주차를 완료 → 대상의 받은 것에 보인다");
  await complete("가나", "첫 번째로 보낸 쪽지예요");
  const r = u[target["가나"]];
  await r.reload(); await H.tab(r, "추리 보드");
  await H.panel(r, "마니또에게서 온 것").getByText("첫 번째로 보낸 쪽지예요").waitFor();

  step("운영 화면: 가나의 1주차 완료 되돌리기(이름을 적어야 버튼이 켜짐)");
  await H.tab(admin, "운영");
  const panel = H.panel(admin, "완료 되돌리기 (한 사람)");
  await panel.waitFor();
  await panel.locator("select").selectOption({ label: "가나" });
  await panel.getByText("\"첫 번째로 보낸 쪽지예요\"").waitFor();
  const btn = panel.getByRole("button", { name: "1주차 완료 되돌리기" });
  assert.ok(await btn.isDisabled(), "이름을 적기 전에는 꺼져 있다");
  await panel.getByPlaceholder('확인: "가나" 입력').fill("가나");
  await btn.click();
  await panel.getByText("가나님의 1주차 완료를 되돌렸어요").waitFor();
  await panel.getByText("되돌리기 전에 보냈던 글").waitFor();
  await panel.locator("summary", { hasText: "되돌린 기록 1건" }).waitFor();
  console.log("  운영 화면에서 가나 1주차 되돌림 → '되돌렸어요', 보냈던 글 표시, 기록 1건");

  step("가나: 1주차 칸이 다시 열리고, 대상의 받은 것에서 사라지고, 다시 고르고 완료할 수 있다");
  const g = u["가나"];
  await g.reload(); await H.tab(g, "내 미션");
  const slot = H.panel(g, "1주차 미션");
  await slot.locator(".level-pick").first().waitFor();
  assert.equal(await H.panel(g, "1주차 미션 ✔").count(), 0);
  await r.reload(); await H.tab(r, "추리 보드"); await r.waitForTimeout(1200);
  assert.equal(await r.getByText("첫 번째로 보낸 쪽지예요").count(), 0, "대상의 받은 것에서 사라진다");
  await complete("가나", "다시 고른 카드로 보낸 쪽지예요", "normal");
  await r.reload(); await H.tab(r, "추리 보드");
  await H.panel(r, "마니또에게서 온 것").getByText("다시 고른 카드로 보낸 쪽지예요").waitFor();
  console.log("  가나: 1주차 칸이 다시 열림(✔ 없음) → 대상 화면에서 예전 쪽지 사라짐 → 보통 카드로 다시 완료 → 대상에게 새 쪽지");

  step("대상이 이미 인증한 주차는 되돌릴 수 없다");
  await complete("다라", "다라가 보낸 쪽지예요");
  const rd = u[target["다라"]];
  await rd.reload(); await H.tab(rd, "추리 보드");
  const code = await H.panel(rd, "마니또에게서 온 것").locator("strong.mono").first().innerText();
  const entry = H.panel(rd, "인증하기");
  await entry.getByPlaceholder("쪽지에 적힌 4자리").fill(code);
  await entry.locator("textarea").fill("다라의 쪽지 덕분에 기분 좋은 하루였어요. 고마워요!");
  await entry.getByRole("button", { name: "인증하기" }).click();
  await rd.getByText(/인증했어요/).waitFor();
  await panel.locator("select").selectOption({ label: "다라" });
  await panel.getByText("대상이 이미 이 주차 코드로 인증해서 되돌릴 수 없어요.").waitFor();
  assert.equal(await panel.getByRole("button", { name: "1주차 완료 되돌리기" }).count(), 0);
  console.log("  다라: 대상이 인증한 뒤에는 '되돌릴 수 없어요', 버튼 없음");

  console.log("콘솔 오류·경고", errs.length, "건"); errs.slice(0, 5).forEach((e) => console.log("  ", e));
  await b.close();
  if (errs.length) process.exit(1);
  console.log("완료");
})().catch((e) => { console.error("실패:", e.message.split("\n").slice(0, 4).join("\n")); process.exit(1); });
