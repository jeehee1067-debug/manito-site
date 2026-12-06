const { chromium } = require("playwright");
const assert = require("node:assert/strict");

// 대상 이름은 기본으로 가려져 있다(내 미션 화면). "이름 보기"를 눌러 읽는다.
const readTarget = async (p) => { const b = p.locator(".target-toggle:visible"); await b.waitFor(); if ((await b.getAttribute("aria-pressed")) !== "true") await b.click(); return (await p.locator(".target-name:visible").innerText()).trim(); };
// 운영 화면의 초대 코드·메일은 기본으로 가려져 있다.
const showSecrets = async (p) => { for (const b of await p.getByRole("button", { name: "초대 코드·메일 보기" }).all()) await b.click(); };
const H = require("./helpers.cjs");
(async () => {
  const { PROFILE_QUESTIONS: PQ } = await import(require("node:url").pathToFileURL(require("node:path").join(__dirname, "../src/lib/constants.js")).href);
  await H.reset();
  const b = await chromium.launch(); const errs = []; const mk = H.maker(b, errs);
  const NAMES = ["가나", "다라", "마바"];
  const admin = await mk("운영자");
  const inv = await H.setupAdmin(admin, NAMES.map((n) => `${n},가파트`));
  const u = {}, target = {}, ans = {};
  for (const [i, name] of NAMES.entries()) {
    const p = await mk(name); u[name] = p;
    await H.signup(p, inv[name], `l${i}@example.com`);
    await p.locator(".target-name:visible").waitFor();
    target[name] = await readTarget(p);
    ans[name] = H.answersFor(PQ, i, name);
    if (name !== "마바") await H.fillProfile(p, ans[name], PQ); // 마바는 나중에 쓴다
  }
  const clueTexts = async (p, n) => { await p.goto(H.BASE + "#detective"); await p.reload(); const c = H.panel(p, `단서 ${n} / 6`); await c.waitFor(); await p.waitForTimeout(1500); return c.locator(".clue-a").allInnerTexts(); };
  await admin.getByRole("button", { name: /다음 단계로: 미션 진행/ }).click();
  await admin.getByRole("button", { name: "이번 주 단서 2개 공개" }).click();
  await admin.locator("h2", { hasText: "단서 공개 (2 / 6)" }).waitFor();

  const g = u["가나"];
  await g.reload(); await H.tab(g, "내 프로필");
  const qs = g.locator(".profile-q"); await qs.first().waitFor();
  const lockedOf = async (q) => (PQ[q].options ? qs.nth(q).getByRole("radio").first().isDisabled() : qs.nth(q).locator("input").isDisabled());
  const locked = []; for (let q = 0; q < 6; q++) locked.push(await lockedOf(q));
  console.log("가나 잠김 여부(1~6번):", locked.map((d) => (d ? "잠김" : "가능")).join(", "));
  assert.deepEqual(locked, [true, true, false, false, false, false]);
  const new3 = PQ[2].options.find((o) => o !== ans["가나"][2]);
  await H.fillProfile(g, [null, null, new3, null, null, null], PQ);
  let seen = await clueTexts(u[target["가나"]], 2);
  assert.deepEqual(seen.slice(0, 3), [ans["가나"][0], ans["가나"][1], "잠김"]);
  console.log(`가나의 대상(${target["가나"]}) 단서 1·2번 그대로:`, seen.slice(0, 2).join(" / "));
  // 단서는 주차마다 2개까지만: 1주차에 한 번 더 누를 수 없고, 주차를 올려야 다음 단서를 공개할 수 있다
  const relBtn = admin.getByRole("button", { name: "이번 주 단서 2개 공개" });
  assert.equal(await relBtn.isDisabled(), true, "같은 주차에 두 번 공개할 수 없다");
  await H.panel(admin, "단서 공개").getByText("1주차 단서는 이미 공개했어요. 다음 단서는 주차를 올린 뒤에 공개할 수 있어요").waitFor();
  console.log("1주차에 단서를 한 번 더 공개하려 하면: 버튼이 꺼져 있고 '1주차 단서는 이미 공개했어요' 안내");
  await H.panel(admin, "주차").getByRole("button", { name: "2주차" }).click();
  await admin.locator(".hud-chip", { hasText: "2주차" }).waitFor();
  await relBtn.click();
  await admin.locator("h2", { hasText: "단서 공개 (4 / 6)" }).waitFor();
  assert.equal(await relBtn.isDisabled(), true, "2주차에도 2개까지만");
  seen = await clueTexts(u[target["가나"]], 4);
  assert.equal(seen[2], new3);
  console.log("다음 공개 때 고친 3번이 보임:", seen[2], `(원래 ${ans["가나"][2]})`);
  // 탭은 숨겨 둔 채 남는다: 대상이 추리 보드를 열어 둔 채(새로 고침 없이) 다른 탭에 갔다 오면, 공개 뒤 늦게 채운 단서가 보인다
  const rm = u[target["마바"]];
  await rm.goto(H.BASE + "#detective"); await rm.reload();
  const c4 = H.panel(rm, "단서 4 / 6"); await c4.waitFor(); await rm.waitForTimeout(1500);
  assert.equal(await c4.getByText("아직 마니또가 프로필을 안 채웠어요").count(), 4, "마바가 아직 프로필을 안 채움");
  const m = u["마바"];
  await m.reload(); await H.fillProfile(m, ans["마바"], PQ);
  let shownLate = false;
  for (let k = 0; k < 6 && !shownLate; k++) {
    await H.tab(rm, "규칙"); await H.tab(rm, "추리 보드"); await rm.waitForTimeout(800);
    shownLate = (await c4.locator(".clue-a", { hasText: ans["마바"][3] }).count()) > 0;
  }
  assert.ok(shownLate, "새로 고침 없이 탭을 다시 열면 늦게 채운 단서가 보인다");
  console.log("새로 고침 없이 추리 보드를 다시 열면 늦게 채운 단서가 보임");
  seen = await clueTexts(u[target["마바"]], 4);
  assert.deepEqual(seen.slice(0, 4), ans["마바"].slice(0, 4));
  console.log(`늦게 쓴 마바의 단서 1~4번이 대상(${target["마바"]})에게 보임`);

  // ── 모든 참여자에게 한 번 뜨는 운영진 안내(12/1): 바로잡을 수 있다 + 공개될 때 사실과 다르면 불이익 ──
  // (다른 검증 스크립트는 helpers가 이 안내를 끈다. 여기서는 빈 목록으로 바꿔 실제처럼 띄운다)
  await g.evaluate(() => localStorage.setItem("manito:announceSeen", "[]"));
  await g.reload();
  const ann = g.locator(".gold-pop.is-announce");
  await ann.getByText("단서는 사실대로, 지금 바로잡을 수 있어요").waitFor();
  await ann.getByText(/정체를 바로 묻는 질문을 받으면 답하지 않거나 얼버무려도 돼요\. 이때 답이 사실과 다르더라도 불이익은 없어요/).waitFor();
  await ann.getByText("송년회에서 마니또가 공개될 때 단서가 사실과 다르면 불이익을 받을 수 있어요.").waitFor();
  await ann.getByText(/되도록 12\/8\(화\) 12:00 최종 지목 시작 전에/).waitFor();
  {
    const SH = require("node:path").join(__dirname, "shots", "cluefix");
    require("node:fs").mkdirSync(SH, { recursive: true });
    await g.screenshot({ path: require("node:path").join(SH, "0-announce-popup.png") });
  }
  await ann.getByRole("button", { name: "내 프로필에서 확인하기" }).click();
  await g.locator("nav.tabs button.is-on", { hasText: "내 프로필" }).waitFor();
  await g.reload(); await g.locator(".profile-q").first().waitFor(); await g.waitForTimeout(1200);
  assert.equal(await g.locator(".gold-pop.is-announce").count(), 0, "한 번 본 안내는 다시 안 뜬다");
  // 다시 보기: 규칙 탭 맨 위 버튼으로 언제든
  await H.tab(g, "규칙");
  await g.getByRole("button", { name: "📝 운영진 안내 다시 보기" }).click();
  await ann.getByText("단서는 사실대로, 지금 바로잡을 수 있어요").waitFor();
  // 낮은 화면(12/1 "폴드에서 팝업을 끌 수 없다"): 폴드 커버 화면에 주소창이 보이는 크기. 팝업이 화면보다 길어도
  // 처음에는 제목이 보이고(위가 잘리지 않음), 바탕을 내려 버튼을 누를 수 있어야 한다(예전에는 위아래가 잘리고 스크롤이 안 됐다)
  {
    const vp = g.viewportSize();
    await g.setViewportSize({ width: 360, height: 650 });
    await g.waitForTimeout(300);
    const box = await ann.boundingBox();
    assert.ok(box.height > 650, `안내 팝업이 이 화면보다 길다(${Math.round(box.height)}px) — 스크롤 확인이 의미 있게`);
    assert.ok(box.y >= 0, `처음에는 팝업 위(제목)가 보인다(y=${Math.round(box.y)})`);
    const before = await g.evaluate(() => window.scrollY);
    await g.screenshot({ path: require("node:path").join(__dirname, "shots", "cluefix", "0b-announce-small-top.png") });
    await ann.getByRole("button", { name: "확인", exact: true }).scrollIntoViewIfNeeded();
    await g.screenshot({ path: require("node:path").join(__dirname, "shots", "cluefix", "0c-announce-small-bottom.png") });
    assert.ok(await g.evaluate(() => document.querySelector(".gold-pop-backdrop").scrollTop) > 0, "바탕이 스크롤된다");
    assert.equal(await g.evaluate(() => window.scrollY), before, "뒤 화면은 움직이지 않는다");
    await ann.getByRole("button", { name: "확인", exact: true }).click();
    await ann.waitFor({ state: "detached" });
    await g.setViewportSize(vp);
  }
  await g.reload(); await H.tab(g, "규칙"); await g.waitForTimeout(1200);
  assert.equal(await g.locator(".gold-pop.is-announce").count(), 0, "다시 보기로 연 뒤에도 저절로는 안 뜬다");
  // 운영자 계정: 저절로는 안 뜨고, 규칙 탭 다시 보기로 미리 볼 수 있다(내 프로필 버튼 없음)
  await H.tab(admin, "규칙");
  assert.equal(await admin.locator(".gold-pop.is-announce").count(), 0, "운영자에게는 저절로 안 뜬다");
  await admin.getByRole("button", { name: "📝 운영진 안내 다시 보기" }).click();
  const annA = admin.locator(".gold-pop.is-announce");
  await annA.getByText("단서는 사실대로, 지금 바로잡을 수 있어요").waitFor();
  assert.equal(await annA.getByRole("button", { name: "내 프로필에서 확인하기" }).count(), 0);
  await annA.getByRole("button", { name: "확인", exact: true }).click();
  await H.tab(admin, "운영");
  console.log("가나: 운영진 안내 팝업(단서 바로잡기·불이익·한마디 얼버무려도 불이익 없음) → 내 프로필, 새로 고쳐도 다시 안 뜸 → 규칙 탭 '운영진 안내 다시 보기'로 다시 봄. 운영자도 규칙 탭에서 미리 보기");

  // ── 단서 바로잡기(12/1): 공개된 칸을 칸마다 한 번, 대상에게 팝업 + 추리 보드에 "바로잡음"과 처음 답 ──
  const tg = u[target["가나"]];
  await tg.goto(H.BASE + "#detective"); await tg.reload();
  await H.panel(tg, "단서 4 / 6").waitFor();
  await g.reload(); await H.tab(g, "내 프로필");
  await g.locator(".profile-q").first().waitFor();
  const fixBtn = (q) => g.locator(".profile-q").nth(q).getByRole("button", { name: "사실과 다르면 바로잡기" });
  assert.equal(await fixBtn(0).count(), 1, "공개된 1번 칸에 바로잡기 버튼");
  assert.equal(await fixBtn(4).count(), 0, "안 공개된 5번 칸에는 없음(그냥 고친다)");
  const fix1 = PQ[0].options.find((o) => o !== ans["가나"][0]);
  await fixBtn(0).click();
  const box = g.locator(".fix-box");
  await box.getByText("한 번만").waitFor();
  await box.getByRole("radio", { name: fix1 }).click();
  const SHOTS = require("node:path").join(__dirname, "shots", "cluefix");
  require("node:fs").mkdirSync(SHOTS, { recursive: true });
  await g.locator(".profile-q").nth(0).screenshot({ path: require("node:path").join(SHOTS, "1-profile-fix-box.png") });
  await box.getByRole("button", { name: "바로잡기 저장" }).click();
  await g.getByText("1번 단서를 바로잡았어요").waitFor();
  await g.locator(".profile-q").nth(0).locator(".lock-tag", { hasText: "공개됨 · 바로잡음" }).waitFor();
  assert.equal(await fixBtn(0).count(), 0, "한 번 바로잡은 칸은 버튼이 사라진다");
  console.log(`가나: 공개된 1번 단서를 "${ans["가나"][0]}" → "${fix1}"로 바로잡음(5번 칸에는 버튼 없음, 바로잡은 칸은 '공개됨 · 바로잡음')`);
  // 대상: 열어 둔 화면에 바로 팝업(새로 고침 없이)
  const pop = tg.locator(".gold-pop.is-cluefix");
  await pop.getByText("내 마니또가 단서를 바로잡았어요").waitFor();
  await pop.getByText(`1번 · ${PQ[0].q}`).waitFor();
  await tg.screenshot({ path: require("node:path").join(SHOTS, "2-target-popup.png") });
  assert.equal(await pop.getByText(target["가나"]).count() + await pop.getByText("가나").count(), 0, "팝업에 이름이 없다");
  await pop.getByRole("button", { name: "추리 보드에서 보기" }).click();
  const cp = H.panel(tg, "단서 4 / 6");
  await cp.locator("li.is-fixed .clue-a", { hasText: fix1 }).waitFor();
  await cp.locator("li.is-fixed .fix-tag", { hasText: "바로잡음" }).waitFor();
  await cp.locator(".clue-prev", { hasText: `처음 공개된 답: ${ans["가나"][0]}` }).waitFor();
  await cp.screenshot({ path: require("node:path").join(SHOTS, "3-board-clues.png") });
  await tg.reload(); await H.panel(tg, "단서 4 / 6").waitFor(); await tg.waitForTimeout(1500);
  assert.equal(await tg.locator(".gold-pop.is-cluefix").count(), 0, "한 번 본 알림은 다시 안 뜬다");
  console.log(`대상(${target["가나"]}): 열어 둔 화면에 '내 마니또가 단서를 바로잡았어요' 팝업(이름 없음) → 추리 보드 1번에 새 답 + '바로잡음' + 처음 공개된 답, 새로 고쳐도 다시 안 뜸`);
  // 두 번째 칸(직접 쓰기 4번)도 한 번: 알림이 다시 뜨고 두 칸이 나온다
  await fixBtn(3).click();
  await g.locator(".fix-box .fix-input").fill("바로잡은 진짜 답");
  await g.locator(".fix-box").getByRole("button", { name: "바로잡기 저장" }).click();
  await g.getByText("4번 단서를 바로잡았어요").waitFor();
  await pop.getByText(`4번 · ${PQ[3].q} (이번에 바뀜)`).waitFor();
  await pop.getByText(`1번 · ${PQ[0].q}`).waitFor();
  await pop.getByRole("button", { name: "확인" }).click();
  // 운영 화면 기록
  const log = H.panel(admin, "단서 바로잡기 기록 (2건)");
  await log.waitFor();
  await log.getByRole("button", { name: /사람별 보기/ }).click();
  await log.locator("li", { hasText: `가나 → ${target["가나"]} · 1번` }).getByText(`"${ans["가나"][0]}" → "${fix1}"`).waitFor();
  await log.locator("li", { hasText: `가나 → ${target["가나"]} · 4번` }).getByText(`"${ans["가나"][3]}" → "바로잡은 진짜 답"`).waitFor();
  await log.screenshot({ path: require("node:path").join(SHOTS, "4-admin-log.png") });
  console.log("두 번째 칸(4번)을 바로잡자 알림이 다시 뜨고 두 칸(4번 '이번에 바뀜'), 운영 화면 '단서 바로잡기 기록 (2건)'에 처음 답 → 바뀐 답");
  console.log("콘솔 오류·경고", errs.length, "건"); errs.slice(0, 5).forEach((e) => console.log("  ", e));
  await b.close();
})().catch((e) => { console.error("실패:", e.message.split("\n").slice(0, 4).join("\n")); process.exit(1); });
