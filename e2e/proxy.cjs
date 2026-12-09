// 인증 대신 하기(운영 화면 "인증 대신 하기 (자리에 없는 대상)", lib/proxyRedeem.js)를 실제 화면으로 확인한다 (npm run dev:emu 대상, 3명·3개 파트)
//  - 마니또가 완료를 알렸는데 대상이 인증하지 않은 미션만 목록에 나온다(대상 이름만 보인다)
//  - 처음 운영자가 대신 인증하면(이름을 적어야 버튼이 켜짐) meta/proxyRedeem에 기록되고 짝 현황에 "인증됨 (운영자가 대신)"
//  - 집계: 마니또의 미션 인정, 카드 추가분은 "카드와 같았어요"를 체크한 것만, 대상의 인증 입력 응모권은 체크한 것만
//  - 취소하고 다시 집계하면 원래대로
//  - 수호천사 미션 대신 확인하기(같은 파일의 withProxyAngel): 수호천사가 알렸는데 대상이 표시하지 않은 미션을 대신 확인 → 수호천사 응모권, 취소하면 원래대로
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const H = require("./helpers.cjs");
const step = (t) => console.log(`▶ ${t}`);
const SHOTS = process.env.PROXY_SHOTS || path.join(__dirname, "shots", "proxy");

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  await H.reset();
  const b = await chromium.launch(); const errs = []; const dialogs = []; const mk = H.maker(b, errs, dialogs);
  const admin = await mk("운영자", { width: 1100, height: 900 });
  const NAMES = ["가나", "다라", "마바"];
  const inv = await H.setupAdmin(admin, ["가나,가파트", "다라,나파트", "마바,다파트"], "xadmin@example.com");
  const u = {}, target = {};
  for (const [i, name] of NAMES.entries()) {
    const p = await mk(name); u[name] = p;
    await H.signup(p, inv[name], `x${i}@example.com`);
    await p.locator(".target-name:visible").waitFor();
    target[name] = await H.readTarget(p);
  }
  const pidOf = Object.fromEntries(Object.entries((await H.readDoc("public/roster")).people).map(([pid, v]) => [v.name, pid]));
  const advance = async (to) => { await admin.getByRole("button", { name: `다음 단계로: ${to}` }).click(); await admin.locator(".hud-chip", { hasText: to }).waitFor(); };
  await admin.getByRole("button", { name: /다음 단계로: 미션 진행/ }).click();
  await admin.locator(".hud-chip", { hasText: "미션 진행" }).waitFor();

  step("가나는 도전 카드(돈이 안 드는 것), 다라는 쉬움 카드로 1주차를 완료 — 대상은 아무도 인증하지 않는다");
  let hardCard = "";
  {
    const g = u["가나"];
    await g.reload(); await H.tab(g, "내 미션");
    const slot = H.panel(g, "1주차 미션");
    await slot.locator(".level-pick.level-hard:not(.is-gold)").click();
    await slot.locator(".dealt .card:not(:has(.cost-tag))").first().click();
    hardCard = (await slot.locator(".chosen .chosen-text").innerText()).trim();
    await slot.locator("textarea").first().fill("신발장 위에 두었어요. 맛있게 드세요!");
    await slot.getByRole("button", { name: "미션 완료 알리기" }).click();
    await H.panel(g, "1주차 미션 ✔").waitFor();
    const d = u["다라"];
    await d.reload(); await H.tab(d, "내 미션");
    const s2 = H.panel(d, "1주차 미션");
    await H.pickCard(s2, "easy");
    await s2.locator("textarea").fill("이번 주도 힘내세요. 늘 응원하고 있어요!");
    await s2.getByRole("button", { name: "미션 완료 알리기" }).click();
    await H.panel(d, "1주차 미션 ✔").waitFor();
  }
  await H.tab(admin, "운영");
  assert.equal(await H.panel(admin, "인증 대신 하기 (자리에 없는 대상)").count(), 0, "미션 진행 단계에는 패널이 없다");
  await advance("최종 지목");
  assert.equal(await H.panel(admin, "수호천사 미션 대신 확인하기").count(), 0, "표시 안 한 수호천사 미션이 없으면 패널이 없다");

  // 수호천사 준비 자료(화면으로 만들려면 주차를 넘겨야 해서 에뮬레이터에 직접 넣는다): 마바가 아무것도 안 해서 마바의 대상에게 수호천사가 연결됐고,
  // 수호천사가 미션 1번을 알렸는데 대상은 "받았다"고 표시하지 않았다
  const angelTo = target["마바"];
  const ANGEL = NAMES.find((n) => n !== "마바" && n !== angelTo);
  await H.writeDoc(`angels/${pidOf[angelTo]}`, { angelPid: pidOf[ANGEL], at: new Date() });
  await H.writeDoc(`angelGifts/${pidOf[angelTo]}_1`, { receiverPid: pidOf[angelTo], k: 1, text: "책상에 귤 두 개 두기", message: "마니또 대신 제가 챙길게요!", createdAt: new Date() });

  step("운영 화면: 완료 알림은 왔는데 인증이 없는 미션 2건(대상 이름만) → 가나의 대상 것을 카드와 같다고 대신 인증");
  const panel = H.panel(admin, "인증 대신 하기 (자리에 없는 대상)");
  await panel.waitFor();
  const tg = target["가나"], td = target["다라"];
  const options = (await panel.locator("select option").allInnerTexts()).slice(1).sort();
  assert.deepEqual(options, [`${tg} · 1주차`, `${td} · 1주차`].sort(), "완료를 알렸고 인증이 없는 미션만(대상 이름과 주차)");
  await panel.locator("select").selectOption({ label: `${tg} · 1주차` });
  await panel.getByText(`도전 · ${hardCard}`).waitFor();
  const btn = panel.getByRole("button", { name: "대신 인증하기" });
  assert.ok(await btn.isDisabled(), "이름을 적기 전에는 꺼져 있다");
  await panel.getByLabel(/받은 것이 마니또가 고른 카드와 같았어요/).check();
  await panel.getByPlaceholder(`확인: "${tg}" 입력`).fill(tg);
  await panel.screenshot({ path: path.join(SHOTS, "01-pick.png") });
  await btn.click();
  await panel.getByText(`${tg} · 1주차 미션을 대신 인증했어요.`).waitFor();
  assert.ok(dialogs.some((x) => x.includes(`${tg}님 대신 인증할까요?`) && x.includes("카드 추가분 +2장") && x.includes("인증 입력 응모권은 인정하지 않아요")), "확인창에 무엇이 반영되는지");
  await panel.getByText("대신 인증한 미션 1건").waitFor();
  await panel.locator("li", { hasText: `${tg} · 1주차` }).getByText(/카드와 같음 · 대상 응모권 없음 · 집계에 반영/).waitFor();
  {
    const items = (await H.readDoc("meta/proxyRedeem")).items;
    const [code] = Object.keys(items);
    assert.equal(Object.keys(items).length, 1);
    assert.deepEqual([items[code].receiverPid, items[code].slot, items[code].cardMatch, items[code].entry], [pidOf[tg], 1, true, false]);
    assert.equal((await H.readDoc(`redemptions/${code}`)).receiverPid, undefined, "인증 문서는 만들지 않는다");
  }
  assert.deepEqual((await panel.locator("select option").allInnerTexts()).slice(1), [`${td} · 1주차`], "대신 인증한 미션은 목록에서 빠진다");
  console.log(`  고를 수 있는 미션 2건 → ${tg} 것을 대신 인증(카드와 같음, 대상 응모권 없음) → meta/proxyRedeem 1건, 인증 문서 없음`);

  step("다라의 대상 것(쉬움 카드): 카드 확인 칸이 없고, 대상의 인증 입력 응모권을 인정으로 대신 인증");
  await panel.locator("select").selectOption({ label: `${td} · 1주차` });
  await panel.getByText("이 미션은 카드 추가분이 없어요(칭찬만·쉬움).").waitFor();
  assert.equal(await panel.getByLabel(/받은 것이 마니또가 고른 카드와 같았어요/).count(), 0);
  await panel.getByLabel(`${td}님에게도 인증 입력 응모권 +1장 인정`).check();
  await panel.getByPlaceholder(`확인: "${td}" 입력`).fill(td);
  await btn.click();
  await panel.getByText("대신 인증한 미션 2건").waitFor();
  await panel.locator("li", { hasText: `${td} · 1주차` }).getByText(/카드 확인 없음 · 대상 응모권 인정 · 집계에 반영/).waitFor();
  await panel.screenshot({ path: path.join(SHOTS, "02-list.png") });

  step("수호천사 미션 대신 확인하기: 대상이 표시 안 한 미션 1건 → 이름을 적어 대신 확인(대상 응모권 없음) → 미션 문서는 그대로");
  const ap = H.panel(admin, "수호천사 미션 대신 확인하기");
  await ap.waitFor();
  {
    assert.deepEqual((await ap.locator("select option").allInnerTexts()).slice(1), [`${angelTo} · 수호천사 미션 1번`]);
    await ap.locator("select").selectOption({ label: `${angelTo} · 수호천사 미션 1번` });
    await ap.getByText("책상에 귤 두 개 두기").waitFor();
    const ab = ap.getByRole("button", { name: "대신 확인하기" });
    assert.ok(await ab.isDisabled(), "이름을 적기 전에는 꺼져 있다");
    await ap.getByPlaceholder(`확인: "${angelTo}" 입력`).fill(angelTo);
    await ap.screenshot({ path: path.join(SHOTS, "03-angel-pick.png") });
    await ab.click();
    await ap.getByText(`${angelTo} · 수호천사 미션 1번을(를) 대신 확인했어요. 집계할 때 반영돼요.`).waitFor();
    assert.ok(dialogs.some((x) => x.includes(`${angelTo}님 대신 "받았다"고 확인할까요?`) && x.includes(`수호천사 ${ANGEL}님에게 수호천사 응모권 +1장`) && x.includes("인증 입력 응모권은 인정하지 않아요")), "확인창에 무엇이 반영되는지");
    await ap.getByText("대신 확인한 수호천사 미션 1건").waitFor();
    await ap.locator("li", { hasText: `${angelTo} · 수호천사 미션 1번` }).getByText(/대상 응모권 없음 · 집계에 반영/).waitFor();
    assert.equal((await ap.locator("select option").allInnerTexts()).length, 1, "대신 확인한 미션은 목록에서 빠진다");
    const items = (await H.readDoc("meta/proxyAngel")).items;
    assert.deepEqual(Object.keys(items), [`${pidOf[angelTo]}_1`]);
    assert.deepEqual([items[`${pidOf[angelTo]}_1`].receiverPid, items[`${pidOf[angelTo]}_1`].k, items[`${pidOf[angelTo]}_1`].entry], [pidOf[angelTo], 1, false]);
    assert.equal((await H.readDoc(`angelGifts/${pidOf[angelTo]}_1`)).confirmed, undefined, "수호천사 미션 문서는 고치지 않는다");
    // 운영 화면 수호천사 패널에도 "운영자가 대신 확인"
    const angelsPanel = admin.locator("section.panel:visible", { has: admin.locator("h2.panel-title", { hasText: /^수호천사 \(/ }) });
    await angelsPanel.getByText("1번: 책상에 귤 두 개 두기 — \"마니또 대신 제가 챙길게요!\" (운영자가 대신 확인)").waitFor();
    await angelsPanel.getByText("미션 1건, 확인 1건").waitFor();
    await ap.screenshot({ path: path.join(SHOTS, "04-angel-list.png") });
    // 수호천사 본인 화면에는 표시되지 않는다
    console.log(`  ${angelTo}의 수호천사 미션 1번을 대신 확인(수호천사 ${ANGEL}) → meta/proxyAngel 1건, 미션 문서는 그대로, 수호천사 패널 "운영자가 대신 확인"`);
  }

  step("짝 현황: 두 미션이 '인증됨 (운영자가 대신)'");
  {
    const pairs = H.panel(admin, "짝 현황");
    const tog = pairs.getByRole("button", { name: /짝 현황 (보기|가리기)/ });
    if ((await tog.innerText()).includes("보기")) await tog.click();
    await pairs.locator("tbody tr").first().waitFor();
    assert.equal(await pairs.locator("td.st-redeemed", { hasText: "인증됨 (운영자가 대신)" }).count(), 2);
  }

  step("집계: 마니또의 미션 인정, 카드 추가분은 체크한 것만, 대상의 인증 입력은 체크한 것만");
  await advance("마감");
  await advance("집계");
  await admin.getByRole("button", { name: "집계하기" }).click();
  for (let k = 0; k < 50 && !(await H.readDoc("results/public")).ticketDetail; k++) await admin.waitForTimeout(200);
  {
    const t = (await H.readDoc("results/public")).ticketDetail;
    assert.deepEqual([t[pidOf["가나"]].mission, t[pidOf["가나"]].card, t[pidOf["가나"]].cost], [1, 2, 0], "가나: 미션 1 + 도전 카드 추가분 2");
    assert.deepEqual([t[pidOf["다라"]].mission, t[pidOf["다라"]].card], [1, 0], "다라: 미션 1(쉬움 — 추가분 없음)");
    assert.equal(t[pidOf["마바"]].mission, 0, "마바: 완료하지 않음");
    assert.equal(t[pidOf[tg]].entries, 0, `${tg}: 인증 입력 응모권 없음(체크 안 함)`);
    assert.equal(t[pidOf[td]].entries, 1, `${td}: 인증 입력 응모권 1(체크함)`);
    console.log(`  집계: 가나 미션 1·카드 2 / 다라 미션 1·카드 0 / ${tg} 입력 0 / ${td} 입력 1`);
    // 수호천사: 대신 확인한 미션 1건 → 수호천사 응모권 1, 발표 화면 "숨은 수호천사"·결산 숫자에도
    const res = await H.readDoc("results/public");
    assert.equal(t[pidOf[ANGEL]].angel, 1, `${ANGEL}: 수호천사 응모권 1`);
    for (const n of NAMES.filter((x) => x !== ANGEL)) assert.equal(t[pidOf[n]].angel, 0, `${n}: 수호천사 응모권 없음`);
    assert.deepEqual(res.angels.map((x) => [x.angelPid, x.done]), [[pidOf[ANGEL], 1]]);
    assert.equal(res.stats.angelMissions, 1);
    console.log(`  집계: ${ANGEL} 수호천사 응모권 1, 숨은 수호천사 1명(미션 1건), 결산 숫자 1`);
  }
  await admin.getByRole("button", { name: "검산(다시 계산해 비교)" }).click();
  await admin.getByText("검산: 저장된 응모권이 지금 자료로 다시 계산한 값과 모두 같아요.").waitFor();

  step("취소: 가나의 대상 것을 취소하면 검산이 달라졌다고 알리고, 다시 집계하면 가나의 미션·카드가 빠진다");
  await panel.locator("li", { hasText: `${tg} · 1주차` }).getByRole("button", { name: "취소" }).click();
  await panel.getByText(/대신 인증한 것을 취소했어요\. 이미 집계했으면 "다시 집계"를 눌러야 반영돼요\./).waitFor();
  await panel.getByText("대신 인증한 미션 1건").waitFor();
  await admin.getByRole("button", { name: "검산(다시 계산해 비교)" }).click();
  await admin.getByText(/검산: \d+명이 달라요/).waitFor();
  await admin.getByRole("button", { name: "다시 집계" }).click();
  for (let k = 0; k < 50 && (await H.readDoc("results/public")).ticketDetail[pidOf["가나"]].mission !== 0; k++) await admin.waitForTimeout(200);
  {
    const t = (await H.readDoc("results/public")).ticketDetail;
    assert.deepEqual([t[pidOf["가나"]].mission, t[pidOf["가나"]].card], [0, 0], "취소한 미션은 다시 인증 전으로");
    assert.equal(t[pidOf["다라"]].mission, 1, "다른 대신 인증은 그대로");
    console.log("  취소 → 검산 '달라요' → 다시 집계: 가나 미션 0·카드 0, 다라 그대로");
  }

  step("수호천사 미션 대신 확인 취소 → 다시 집계하면 수호천사 응모권이 빠진다");
  await ap.locator("li", { hasText: `${angelTo} · 수호천사 미션 1번` }).getByRole("button", { name: "취소" }).click();
  await ap.getByText(/대신 확인한 것을 취소했어요\. 이미 집계했으면 "다시 집계"를 눌러야 반영돼요\./).waitFor();
  assert.deepEqual((await ap.locator("select option").allInnerTexts()).slice(1), [`${angelTo} · 수호천사 미션 1번`], "취소하면 다시 고를 수 있다");
  await admin.getByRole("button", { name: "검산(다시 계산해 비교)" }).click();
  await admin.getByText(/검산: \d+명이 달라요/).waitFor();
  await admin.getByRole("button", { name: "다시 집계" }).click();
  for (let k = 0; k < 50 && (await H.readDoc("results/public")).ticketDetail[pidOf[ANGEL]].angel !== 0; k++) await admin.waitForTimeout(200);
  {
    const res = await H.readDoc("results/public");
    assert.equal(res.ticketDetail[pidOf[ANGEL]].angel, 0);
    assert.deepEqual(res.angels || [], []);
    assert.equal(res.stats.angelMissions, 0);
    console.log(`  취소 → 검산 '달라요' → 다시 집계: ${ANGEL} 수호천사 응모권 0, 숨은 수호천사 없음`);
  }

  console.log("콘솔 오류·경고", errs.length, "건"); errs.slice(0, 5).forEach((e) => console.log("  ", e));
  await b.close();
  if (errs.length) process.exit(1);
  console.log("완료");
})().catch((e) => { console.error("실패:", e.message.split("\n").slice(0, 4).join("\n")); process.exit(1); });
