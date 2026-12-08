// 참여 재미 기능을 실제 화면으로 확인한다 (npm run dev:emu 대상, 4명·2개 파트)
//  이번 주 할 일, 내 마니또에게 알려 줄 것(알레르기), 안 읽은 표시(탭 숫자·탭 제목), 마니또에게 한마디,
//  주차별 추측 → 송년회 "가장 먼저 알아챈 사람", 피드 공감 → "가장 많은 공감을 받은 후기", 발표 화면의 짝 이야기
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const H = require("./helpers.cjs");
const fs = require("node:fs");
const path = require("node:path");
const step = (s) => console.log("▶", s);

(async () => {
  await H.reset();
  const { PROFILE_QUESTIONS: PQ } = await import(require("node:url").pathToFileURL(require("node:path").join(__dirname, "../src/lib/constants.js")).href);
  const b = await chromium.launch(); const errs = []; const mk = H.maker(b, errs);
  const admin = await mk("운영자", { width: 1100, height: 900 });
  const NAMES = ["가나", "다라", "마바", "사아"];
  const inv = await H.setupAdmin(admin, ["가나,가파트", "다라,나파트", "마바,가파트", "사아,나파트"], "fadmin@example.com");
  const advance = async (to) => { await admin.getByRole("button", { name: `다음 단계로: ${to}` }).click(); await admin.locator(".hud-chip", { hasText: to }).waitFor(); };
  // 이번 주 할 일 목록의 항목만(아래 '다음 일정' 줄은 빼고)
  const todoOf = async (p) => {
    await H.tab(p, "내 프로필"); await H.tab(p, "내 미션");
    const t = H.panel(p, "이번 주 할 일"); await t.waitFor(); await p.waitForTimeout(300);
    return (await t.locator(".todo-list li").allInnerTexts()).join(" | ");
  };

  step("가입·프로필(6번 TMI 문항은 직접 쓰기)");
  const u = {}, target = {};
  for (const [i, name] of NAMES.entries()) {
    const p = await mk(name); u[name] = p;
    await H.signup(p, inv[name], `f${i}@example.com`);
    await p.locator(".target-name:visible").waitFor();
    target[name] = await H.readTarget(p);
    await H.tab(p, "내 프로필");
    if (i === 0) {
      const tmi = p.locator(".profile-q").nth(4);
      assert.match(await tmi.innerText(), /나만 아는 의외의 TMI/);
      assert.match(await tmi.locator("input").getAttribute("placeholder"), /숨은 특기/);
    }
    await H.fillProfile(p, H.answersFor(PQ, i, name), PQ);
  }
  const giverOf = Object.fromEntries(Object.entries(target).map(([g, r]) => [r, g]));
  const R = target["가나"]; // 가나가 챙기는 사람(이 사람의 마니또가 가나)
  console.log(`  짝: ${Object.entries(target).map(([g, r]) => `${g}→${r}`).join(", ")} / 이 스크립트의 주인공: ${R}(마니또 가나)`);

  step("이번 주 할 일(준비 단계) + 내 마니또에게 알려 줄 것");
  assert.match(await todoOf(u[R]), /내 마니또에게 알려 줄 것/);
  {
    const p = u[R];
    await H.tab(p, "내 프로필");
    const f = H.panel(p, "내 마니또에게 알려 줄 것");
    await f.getByPlaceholder(/땅콩 알레르기/).fill("땅콩 알레르기");
    await f.getByPlaceholder(/초코 과자/).fill("귤, 초코 과자");
    await f.getByRole("button", { name: "알려 주기 저장" }).click();
    await f.getByText("저장했어요. 내 마니또가 미션을 고를 때 볼 수 있어요.").waitFor();
    assert.doesNotMatch(await todoOf(p), /내 마니또에게 알려 줄 것/);
    const g = u["가나"]; await g.reload(); await H.tab(g, "내 미션");
    const tp = H.panel(g, "내 대상이 알려 준 것");
    await tp.locator(".warn-line", { hasText: "땅콩 알레르기" }).waitFor();
    await tp.getByText("귤, 초코 과자").waitFor();
    console.log(`  ${R}이 적은 알레르기·좋아하는 간식이 마니또(가나) 화면에 보임(이름은 가린 채 '내 대상')`);
    // 탭은 숨겨 둔 채 남는다: 대상이 나중에 고치면 마니또가 새로 고침 없이 탭을 다시 열 때 보인다
    await H.tab(p, "내 프로필");
    await f.getByPlaceholder(/땅콩 알레르기/).fill("땅콩·새우 알레르기");
    await f.getByRole("button", { name: "알려 주기 저장" }).click();
    // 서버에 저장된 것을 확인한 뒤(저장 전에 탭을 오가면 예전 값을 읽는다) 마니또가 탭을 한 번 오간다
    const rPid = Object.entries((await H.readDoc("public/roster")).people || {}).find(([, v]) => v.name === R)?.[0];
    for (let k = 0; k < 50 && (await H.readDoc(`prefs/${rPid}`)).avoid !== "땅콩·새우 알레르기"; k++) await p.waitForTimeout(200);
    assert.equal((await H.readDoc(`prefs/${rPid}`)).avoid, "땅콩·새우 알레르기", "대상의 수정이 저장됨");
    await H.tab(g, "추리 보드"); await H.tab(g, "내 미션");
    await tp.locator(".warn-line", { hasText: "땅콩·새우 알레르기" }).waitFor({ timeout: 10000 });
    console.log("  대상이 나중에 고친 알레르기도 마니또가 탭을 다시 열면 보임(새로 고침 없이)");
    const other = u[NAMES.find((n) => n !== "가나" && target[n] !== R && n !== R)];
    await other.reload(); await H.tab(other, "내 미션");
    await H.panel(other, "내 대상이 알려 준 것").getByText("아직 적지 않았어요").waitFor();
  }

  step("미션 시작: 이번 주 할 일이 단계에 따라 바뀐다");
  await advance("미션 진행");
  {
    const g = u["가나"];
    assert.match(await todoOf(g), /1주차 미션 카드 고르기/);
    // 모두의 미션 진행: 미션 진행으로 넘어가면 운영자 화면이 바로 센다(아직 0명) → 내 미션 맨 위에 "첫 번째로 완료해 보세요!"
    await g.locator(".crowd-progress:visible").getByText("아직 1주차 미션을 완료한 사람이 없어요. 첫 번째로 완료해 보세요!").waitFor();
    const slot = H.panel(g, "1주차 미션");
    await slot.getByText(/보통은 응모권 1장, 도전은 2장을 더 받아요/).waitFor();
    await H.pickCard(slot, "normal");
    assert.match(await todoOf(g), /1주차 미션 하고 "완료 알리기"/);
    await H.tab(g, "피드"); // 가나는 다른 탭에 있다가 나중에 한마디 표시를 본다
  }

  step("안 읽은 표시: 마니또가 완료를 알리면 받는 사람 메뉴에 숫자, 탭 제목에 (1)");
  {
    const r = u[R];
    await H.tab(r, "피드");
    const g = u["가나"];
    await H.tab(g, "내 미션");
    const slot = H.panel(g, "1주차 미션");
    await slot.locator("textarea").fill("책상 서랍을 열어 보세요!");
    await slot.getByRole("button", { name: "미션 완료 알리기" }).click();
    await H.panel(g, "1주차 미션 ✔").waitFor();
    assert.doesNotMatch(await todoOf(g), /1주차 미션/);
    const badge = r.locator("nav.tabs button", { hasText: "추리 보드" }).locator(".tab-badge");
    await badge.waitFor();
    assert.equal(await badge.innerText(), "1");
    assert.match(await r.title(), /^\(1\) /);
    await H.tab(r, "추리 보드");
    await badge.waitFor({ state: "detached" });
    assert.doesNotMatch(await r.title(), /^\(/);
    console.log(`  ${R}: '추리 보드' 탭에 1, 탭 제목 "${"(1) …"}" → 추리 보드를 열면 사라짐`);
    await H.tab(g, "피드");
  }

  step("모두의 미션 진행: 운영자 화면이 이번 주 완료율을 세어 두면 참여자 내 미션 맨 위와 할 일 줄에 보인다");
  {
    // 미션 진행으로 넘어갈 때 운영자 화면이 한 번 셌다(0명). 가나가 완료한 뒤 운영자 화면을 새로 열면 다시 센다(평소에는 5분마다)
    const progressOf = async () => H.readDoc("public/progress");
    await admin.reload();
    for (let k = 0; k < 60 && (await progressOf()).weeks?.["1"] !== 25; k++) await admin.waitForTimeout(250);
    const pg = await progressOf();
    assert.deepEqual(pg.weeks, { 1: 25 }, "1주차 완료율 25%(가입 4명 중 가나 1명)");
    const viewer = u[NAMES.find((n) => n !== "가나" && n !== R)]; // 주인공(R)은 다음 단계에서 추리 보드에 있어야 해서 다른 사람으로 본다
    await H.tab(viewer, "내 미션");
    const box = viewer.locator(".crowd-progress:visible");
    await box.getByText(/1주차 미션 완료율 25%/).waitFor();
    assert.match(await box.innerText(), /기준/, "몇 시 기준인지 보인다");
    assert.doesNotMatch(await box.innerText(), /명/, "몇 명인지는 보이지 않는다");
    fs.mkdirSync(path.join(__dirname, "shots", "fun"), { recursive: true });
    await box.screenshot({ path: path.join(__dirname, "shots", "fun", "crowd-progress.png") });
    // 아직 1주차를 안 한 사람의 할 일 줄(다른 탭): "벌써 1명이 완료했어요!"
    // 규칙 탭에서 본다(피드 탭에 들어가면 3분 동안 읽어 둔 목록을 써서, 뒤 단계의 "새 글이 보이는지" 확인이 어긋난다)
    await H.tab(viewer, "규칙");
    const bar = viewer.locator(".reminder-bar p", { hasText: "1주차 미션" });
    await bar.getByText(/벌써 참여자의 25%가 완료했어요!/).waitFor();
    await viewer.locator(".reminder-bar").screenshot({ path: path.join(__dirname, "shots", "fun", "crowd-reminder.png") });
    await H.tab(viewer, "내 미션");
    // 문서에는 완료율만(인원 수·파트별 숫자 없음 — 참여자가 직접 읽어도 몇 명인지 안 보이게, 실시간 파트 숫자로 마니또의 파트가 드러나지 않게)
    assert.deepEqual(Object.keys(pg).sort(), ["at", "v", "weeks"]);
    console.log("  운영자 화면이 센 완료율 25%(4명 중 1명) → 참여자 내 미션 맨 위 '1주차 미션 완료율 25%', 할 일 줄 '벌써 참여자의 25%가 완료했어요!'(인원 수는 문서에도 화면에도 없음)");
  }

  step("마니또에게 한마디: 주차마다 3번까지, 마니또 메뉴에 숫자");
  {
    const r = u[R];
    const tm = H.panel(r, "마니또에게 한마디");
    await tm.getByText(/주차마다 3번까지/).waitFor();
    await tm.locator("textarea").fill("혹시 가파트세요? 서랍 간식 잘 먹었어요!");
    await tm.getByRole("button", { name: "보내기" }).click();
    await tm.locator(".dialogue", { hasText: "혹시 가파트세요?" }).waitFor();
    assert.match(await tm.locator("textarea").getAttribute("placeholder"), /남은 횟수 2번/, "첫 번째를 보내면 2번 남음");
    for (const t of ["카페 주문은 아메리카노로 할게요", "선물 잘 받았어요!"]) {
      await tm.locator("textarea").fill(t);
      await tm.getByRole("button", { name: "보내기" }).click();
      await tm.locator(".dialogue", { hasText: t }).waitFor();
    }
    await tm.getByText("1주차 한마디는 3번 다 보냈어요").waitFor();
    assert.equal(await tm.locator("textarea").count(), 0, "같은 주차에 3번 보내면 더는 못 보냄");
    const g = u["가나"];
    const badge = g.locator("nav.tabs button", { hasText: "내 미션" }).locator(".tab-badge");
    await badge.waitFor();
    await H.tab(g, "내 미션");
    await H.panel(g, "내 대상이 보낸 한마디").getByText("혹시 가파트세요? 서랍 간식 잘 먹었어요!").waitFor();
    await badge.waitFor({ state: "detached" });
    console.log("  받는 사람이 보낸 한마디 → 마니또 '내 미션' 탭에 숫자 → 열면 '내 대상이 보낸 한마디'에 보이고 숫자 사라짐");
  }

  step("주차별 추측과 인증·공감");
  const guessWeek = async (p, who) => {
    await H.tab(p, "피드"); await H.tab(p, "추리 보드");
    const sb = p.locator("section.panel:visible", { has: p.locator("h2.panel-title", { hasText: "용의자 보드" }) });
    await sb.locator("select").first().selectOption({ label: who });
    await sb.getByRole("button", { name: "이번 주 추측 남기기" }).click();
    await sb.getByText(/추측을 남겼어요/).waitFor();
  };
  {
    const r = u[R];
    assert.match(await todoOf(r), /1주차 추측 남기기/);
    // 맨 위 할 일 줄: 이번 주 단서 2개가 공개되기 전에는 추측 줄이 없다 → 공개되면 다른 탭에서도 뜨고, 누르면 용의자 보드로 간다
    await H.tab(r, "피드");
    const guessLine = r.locator(".reminder-bar p", { hasText: "1주차 추측" });
    assert.equal(await guessLine.count(), 0, "이번 주 단서 전에는 추측 줄 없음");
    await H.tab(admin, "운영");
    await admin.getByRole("button", { name: "이번 주 단서 2개 공개" }).click();
    await admin.getByText("단서를 공개하고 파트 순위도 새로 발표했어요.").waitFor();
    await guessLine.waitFor();
    assert.match(await guessLine.innerText(), /1주차 추측을 아직 남기지 않았어요/);
    await guessLine.getByRole("button", { name: "용의자 보드에서 추측하기" }).click();
    await r.locator("nav.tabs button.is-on", { hasText: "추리 보드" }).waitFor();
    assert.equal(await r.locator(".reminder-bar p", { hasText: "추측" }).count(), 0, "추리 보드에서는 추측 줄을 숨김");
    console.log(`  ${R}: 단서 공개 전에는 할 일 줄에 추측 없음 → 단서 2개 공개 뒤 피드 탭 맨 위에 '1주차 추측을 아직 남기지 않았어요' → 누르면 추리 보드`);
    await guessWeek(r, "가나");
    await r.getByText("내 추측: 1주차 가나").waitFor();
    assert.doesNotMatch(await todoOf(r), /추측 남기기/);
    await H.tab(r, "피드");
    await r.waitForTimeout(400);
    assert.equal(await r.locator(".reminder-bar p", { hasText: "추측" }).count(), 0, "추측을 남기면 할 일 줄에서 사라짐");
    // 인증
    await H.tab(r, "추리 보드");
    const inbox = H.panel(r, "마니또에게서 온 것");
    const code = await inbox.locator("strong.mono").first().innerText();
    const entry = H.panel(r, "인증하기");
    await entry.getByPlaceholder("쪽지에 적힌 4자리").fill(code);
    await entry.locator("textarea").fill("서랍 속 간식 덕분에 오후가 행복했어요. 고마워요!");
    await entry.getByRole("button", { name: "인증하기" }).click();
    await r.getByText("인증했어요. 응모권 1장이 쌓였어요.").waitFor();
    // 공감: 두 사람이 공감, 같은 사람은 한 번만
    for (const n of NAMES.filter((x) => x !== R && x !== "가나")) { // 글쓴이(R)와 그 미션의 마니또(가나)가 아닌 두 사람: 이 두 사람의 공감만 센다
      const p = u[n];
      await H.tab(p, "피드");
      const post = H.panel(p, "익명 피드").locator(".dialogue", { hasText: "서랍 속 간식 덕분에" });
      await post.waitFor();
      await post.getByRole("button", { name: /공감/ }).click();
      await post.locator(".like-btn.is-on").waitFor();
      assert.ok(await post.locator(".like-btn").isDisabled(), "한 번 누르면 다시 못 누름");
    }
    await H.tab(r, "내 미션"); await H.tab(r, "피드");
    await H.panel(r, "익명 피드").locator(".dialogue", { hasText: "서랍 속 간식 덕분에" }).getByText("♥ 공감 2").waitFor();
    // 피드 맨 위 "공감 많은 후기": 공감을 받은 글이 모여 보인다(이름 없이). "새 글 확인"을 누르면 다시 읽는다
    await H.panel(r, "익명 피드").getByRole("button", { name: "새 글 확인" }).click();
    const topPanel = H.panel(r, "공감 많은 후기");
    const topPost = topPanel.locator(".dialogue", { hasText: "서랍 속 간식 덕분에" });
    await topPost.getByText("공감 1위").waitFor();
    await topPost.getByText("♥ 공감 2").waitFor();
    assert.equal(await topPanel.locator(".dialogue").count(), 1, "공감을 받은 글만 나온다");
    // 주차별로 나눠 보인다(12/6): 처음에는 공감 받은 후기가 있는 가장 최근 주차(지금은 1주차), 공감 받은 후기가 없는 주차는 못 누른다
    await topPost.getByText("1주차 공감 1위").waitFor();
    assert.equal(await topPanel.getByRole("button", { name: "1주차" }).getAttribute("aria-pressed"), "true");
    assert.ok(await topPanel.getByRole("button", { name: "2주차" }).isDisabled(), "공감 받은 2주차 후기가 없으면 못 누른다");
    await topPanel.screenshot({ path: path.join(__dirname, "shots", "fun", "feed-week-top.png") });
    await topPanel.getByRole("button", { name: "전체" }).click();
    await topPost.getByText("전체 공감 1위").waitFor();
    await topPanel.getByRole("button", { name: "1주차" }).click();
    for (const n of NAMES) assert.equal(await topPanel.getByText(n, { exact: true }).count(), 0, "공감 많은 후기에도 이름이 없다");
    // 다른 탭에 갔다 와도 그대로 보인다(읽어 둔 것을 쓴다)
    await H.tab(r, "규칙"); await H.tab(r, "피드");
    await H.panel(r, "공감 많은 후기").locator(".dialogue", { hasText: "서랍 속 간식 덕분에" }).waitFor();
    console.log(`  ${R}: 1주차 추측(가나) → 할 일에서 사라짐, 인증 → 피드 글에 두 사람이 공감(♥ 2, 같은 사람은 한 번만)`);
  }
  step("수호천사: 지원 순서 → 2주차를 열 때 자동 연결(운영자가 고르지 않음, 자기 미션을 안 한 지원자는 건너뜀) → 미션 → 받는 사람 확인");
  // 1주차 미션을 한 마니또는 가나뿐이다. 받은 게 없는 사람은 가나의 대상을 뺀 모두
  const ANGEL = "가나";
  const PART = { 가나: "가파트", 다라: "나파트", 마바: "가파트", 사아: "나파트" };
  const LAZY = NAMES.find((n) => n !== "가나"); // 자기 1주차 미션을 안 한 사람이 먼저 지원한다
  let X; // 자동으로 연결된 받는 사람
  {
    const volunteer = async (name) => {
      const p = u[name];
      await H.tab(p, "피드"); await H.tab(p, "내 미션");
      const ap = H.panel(p, "수호천사 지원 (응모권을 더 받고 싶다면)");
      await ap.getByText("먼저 지원한 순서대로 자동 연결돼요").waitFor();
      await ap.getByRole("button", { name: "수호천사 지원하기" }).click();
      await ap.getByText("지원 중이에요").waitFor();
    };
    await volunteer(LAZY);
    await volunteer(ANGEL);
    const a = u[ANGEL];
    await H.tab(admin, "운영");
    const panelOf = (n) => admin.locator("section.panel:visible", { has: admin.locator("h2.panel-title", { hasText: new RegExp(`^수호천사 \\(지원 2명 · 연결 ${n}명`) }) });
    const before = panelOf(0);
    await before.waitFor();
    assert.equal(await before.locator("select").count(), 0, "운영 화면에 수호천사를 고르는 칸이 없다");
    const q = await before.locator(".angel-queue li").allInnerTexts();
    assert.ok(q.length === 2 && q[0].startsWith(`1. ${LAZY} `) && q[1].startsWith(`2. ${ANGEL} `), q.join(" | "));
    // 1주차 중에는 연결하지 않는다
    await before.getByText("2주차가 열리면 그때 정해져요.").waitFor();
    assert.ok(await before.getByRole("button", { name: "지금 순서대로 연결 (0쌍)" }).isDisabled());
    // 2주차를 열면 자동으로 연결된다
    await H.panel(admin, "주차").getByRole("button", { name: "2주차" }).click();
    await admin.locator(".hud-chip", { hasText: "2주차" }).waitFor();
    await admin.getByText("2주차를 열었어요. 수호천사 1명을 지원 순서대로 연결했어요").waitFor();
    const panel = panelOf(1);
    await panel.waitFor();
    const line = (await panel.locator("li.row-item").first().innerText()).replace(/\s+/g, " ");
    const m = line.match(/^(\S+) ← 수호천사 (\S+) \(지원 (\d+)번째/);
    assert.ok(m, line);
    X = m[1];
    assert.equal(m[2], ANGEL);
    assert.equal(m[3], "2", "가나는 두 번째로 지원했지만 연결됨(첫 번째 지원자는 자기 미션을 안 해서 건너뜀)");
    assert.ok(X !== ANGEL && giverOf[X] !== "가나", `받은 게 없는 사람(${X})에게 연결`);
    // 받는 사람과 다른 파트인 지원자를 먼저(12/1): 가나(가파트)가 도울 수 있는 사람은 나파트 한 명과 마바(가파트) — 나파트에게 먼저
    assert.equal(PART[X], "나파트", `다른 파트에게 먼저 연결(${X})`);
    assert.ok(!line.includes("같은 파트"), line);
    const q2 = await panel.locator(".angel-queue li").allInnerTexts();
    assert.match(q2[0], /1주차까지 자기 미션을 다 하지 않아 건너뜀/);
    assert.ok(q2[1].includes(`연결됨 → ${X}`), q2[1]);
    assert.ok(await panel.getByRole("button", { name: "지금 순서대로 연결 (0쌍)" }).isDisabled(), "남은 지원자는 자기 미션을 안 해서 더 연결할 짝이 없다");
    console.log(`  지원 순서: 1. ${LAZY}(자기 1주차 미션 안 함 → 건너뜀) 2. ${ANGEL} → 2주차를 열자 ${X} ← ${ANGEL} 자동 연결`);
    // 연결 풀고 다음 순번으로: 넘긴 짝은 다시 붙지 않고, 풀린 지원자는 순서대로 다른 "받은 게 없는 사람"에게 간다
    const first = X;
    await panel.locator("li.row-item").first().getByRole("button", { name: "연결 풀고 다음 순번으로" }).click();
    await panel.getByText(`${first}님의 연결을 풀었어요. 지금 연결할 수 있는 다음 지원자는 없어요.`).waitFor();
    await panel.locator("li.row-item", { hasText: `← 수호천사 ${ANGEL}` }).filter({ hasNotText: `${first} ←` }).waitFor();
    const line2 = (await panel.locator("li.row-item").first().innerText()).replace(/\s+/g, " ");
    X = line2.match(/^(\S+) ← 수호천사 (\S+) \(지원 2번째/)[1];
    assert.ok(X !== first && X !== ANGEL && giverOf[X] !== "가나", line2);
    // 다른 파트로 채울 수 없으면(넘긴 짝은 다시 안 붙음) 같은 파트에게 붙고, 운영 화면에 "같은 파트"로 보인다
    assert.equal(X, "마바", line2);
    assert.ok(line2.includes("같은 파트"), line2);
    assert.equal(await panel.locator("li.row-item").count(), 1, "연결은 여전히 한 쌍");
    assert.ok(await panel.getByRole("button", { name: "지금 순서대로 연결 (0쌍)" }).isDisabled(), `넘긴 짝(${first} ← ${ANGEL})은 다시 붙지 않는다`);
    console.log(`  "연결 풀고 다음 순번으로": ${first}(다른 파트)에게는 다시 붙지 않고, ${ANGEL}은(는) 같은 파트인 ${X}에게 연결됨(다른 파트를 먼저, 없으면 같은 파트)`);
    // 수호천사 연결 팝업: 연결된 지원자에게 어느 탭에서나 한 번 뜬다(받는 사람 이름은 쓰지 않는다). 연결을 풀고 다시 붙어도 지금 연결된 사람 기준으로 한 번
    {
      const pop = a.locator(".gold-pop.is-angel");
      await pop.waitFor();
      await pop.getByText("수호천사로 연결됐어요!").waitFor();
      const popText = await pop.innerText();
      for (const n of NAMES) assert.ok(!popText.includes(n), `팝업에 이름(${n})이 없다`);
      await a.waitForTimeout(800); // 나타나는 움직임이 끝난 뒤 사진
      await a.screenshot({ path: path.join(__dirname, "shots", "fun", "angel-popup.png") });
      for (const n of NAMES.filter((x) => x !== ANGEL)) assert.equal(await u[n].locator(".gold-pop.is-angel").count(), 0, `${n}(수호천사 아님)에게는 안 뜬다`);
      await pop.getByRole("button", { name: "수호천사 미션 보러 가기" }).click();
      await pop.waitFor({ state: "detached" });
      await a.locator("nav.tabs button.is-on", { hasText: "내 미션" }).waitFor();
      await a.locator("#angel-mission:visible").waitFor();
      await a.reload();
      await a.locator("nav.tabs").waitFor();
      await a.waitForTimeout(1500);
      assert.equal(await a.locator(".gold-pop.is-angel").count(), 0, "한 번 닫으면 이 기기에서는 다시 안 뜬다");
      console.log(`  ${ANGEL}: 연결되자 '수호천사로 연결됐어요!' 팝업(이름 없음) → '수호천사 미션 보러 가기'로 내 미션의 수호천사 미션 패널, 새로 고쳐도 다시 안 뜸. 다른 사람에게는 안 뜸`);
    }
    // 수호천사 화면: 수호천사 미션 + 이번 주 할 일
    assert.match(await todoOf(a), /수호천사 미션 하기/);
    const mp = H.panel(a, "수호천사 미션");
    await mp.getByPlaceholder("예: 책상에 귤 두 개 두기").fill("책상에 귤 두 개 두기");
    await mp.locator("textarea").fill("마니또 대신 제가 챙길게요!");
    const r = u[X];
    await H.tab(r, "피드"); // 다른 탭에 있다가 숫자를 본다
    await mp.getByRole("button", { name: "수호천사 미션 완료 알리기" }).click();
    await mp.getByText("1번: 책상에 귤 두 개 두기 — 확인 기다리는 중").waitFor();
    const badge = r.locator("nav.tabs button", { hasText: "추리 보드" }).locator(".tab-badge");
    await badge.waitFor();
    assert.match(await todoOf(r), /수호천사가 보낸 것 받았는지 표시하기/);
    // 2번째 미션도 보낸다
    await mp.getByPlaceholder("예: 책상에 귤 두 개 두기").fill("모니터에 응원 포스트잇 붙이기");
    await mp.getByRole("button", { name: "수호천사 미션 완료 알리기" }).click();
    await mp.getByText("2번: 모니터에 응원 포스트잇 붙이기 — 확인 기다리는 중").waitFor();
    await H.tab(r, "추리 보드");
    const ai = H.panel(r, "수호천사가 보낸 것");
    await ai.getByText("책상에 귤 두 개 두기").first().waitFor();
    await ai.getByText("모니터에 응원 포스트잇 붙이기").first().waitFor();
    await ai.getByText(/여기 있는 것만 수호천사가 보낸 것/).waitFor();
    await ai.getByText(/이 답장은 수호천사에게 바로 가요/).waitFor();
    assert.equal(await ai.getByText(ANGEL).count(), 0, "받는 사람 화면에 수호천사 이름이 없다");
    // 미션마다 "수호천사에게 받은 게 맞아요"를 직접 체크해야 확인된다(12/4: 수호천사가 알리기만 하고 안 한 미션이 딸려 확인되지 않게)
    const send = ai.getByRole("button", { name: "체크한 것 받았어요 · 수호천사에게 답장 보내기" });
    await ai.getByLabel("수호천사에게 답장").fill("포스트잇 응원 덕분에 오후가 상큼했어요. 고마워요!");
    await send.click();
    await ai.getByText("수호천사에게 실제로 받은 것에 체크해 주세요.").waitFor(); // 체크 없이는 안 됨
    await ai.getByLabel('2번째 "모니터에 응원 포스트잇 붙이기" — 수호천사에게 받은 게 맞아요').check();
    await send.click();
    await ai.getByText("✔ 수호천사에게 받은 게 맞다고 표시했어요 · 보낸 답장: 포스트잇 응원 덕분에 오후가 상큼했어요. 고마워요!").waitFor();
    // 2번에만 표시 → 1번은 그대로 확인 전(수호천사 화면도)
    await ai.getByText("아직 표시 전이에요.").waitFor();
    await ai.screenshot({ path: path.join(__dirname, "shots", "fun", "angel-confirm.png") });
    await mp.getByText('2번: 모니터에 응원 포스트잇 붙이기 — 확인됨 · 대상의 답장: "포스트잇 응원 덕분에 오후가 상큼했어요. 고마워요!"').waitFor();
    await mp.getByText("1번: 책상에 귤 두 개 두기 — 확인 기다리는 중 (대상이 이 미션을 받았다고 표시하면 확인돼요)").waitFor();
    assert.match(await todoOf(r), /수호천사가 보낸 것 받았는지 표시하기/, "표시 안 한 미션이 남아 있으면 할 일에 남는다");
    await H.tab(r, "추리 보드"); // 할 일은 내 미션 탭에서 읽으므로 다시 돌아온다
    const pidOfX = Object.entries((await H.readDoc("public/roster")).people).find(([, v]) => v.name === X)[0];
    assert.equal((await H.readDoc(`angelGifts/${pidOfX}_1`)).confirmed, undefined, "1번 문서는 그대로");
    // 1번도 받았으면 체크만 하면 된다(답장 칸을 비우면 앞에서 보낸 답장을 그대로 쓴다)
    await ai.getByLabel('1번째 "책상에 귤 두 개 두기" — 수호천사에게 받은 게 맞아요').check();
    await send.click();
    await mp.getByText('1번: 책상에 귤 두 개 두기 — 확인됨 · 대상의 답장: "포스트잇 응원 덕분에 오후가 상큼했어요. 고마워요!"').waitFor();
    for (let k = 0; k < 40 && (await ai.locator("textarea").count()) > 0; k++) await r.waitForTimeout(150); // 수호천사 화면이 먼저 바뀔 수 있다
    assert.equal(await ai.locator("textarea").count(), 0, "모두 표시하면 답장 칸이 없다");
    assert.doesNotMatch(await todoOf(r), /수호천사가 보낸 것 받았는지 표시하기/, "모두 표시한 뒤에는 할 일에서 빠진다");
    await mp.getByText("수호천사 미션 2번을 모두 했어요. 고마워요!").waitFor();
    console.log(`  ${X}(마니또 ${giverOf[X]}가 아무것도 안 함)에게 ${ANGEL}이(가) 수호천사 미션 2번 → ${X}이(가) 2번만 '받은 게 맞아요' 체크 + 답장 → 1번은 확인 전 그대로 → 1번도 체크하자 확인(수호천사 이름은 안 보임)`);
  }
  for (const w of [2, 3]) {
    await H.panel(admin, "주차").getByRole("button", { name: `${w}주차` }).click();
    await admin.locator(".hud-chip", { hasText: `${w}주차` }).waitFor();
    await guessWeek(u[R], "가나");
  }
  await u[R].getByText("내 추측: 1주차 가나 · 2주차 가나 · 3주차 가나").waitFor();
  console.log(`  ${R}: 1·2·3주차 모두 가나로 추측`);
  {
    // 운영 화면 "매주 남긴 마니또 추측": 주차마다 남긴 사람·맞힌 사람, "사람별 보기"를 눌러야 누가 누구를 골랐는지
    await H.tab(admin, "운영");
    const mg = H.panel(admin, "매주 남긴 마니또 추측");
    await mg.waitFor();
    const sum = (await mg.locator(".mid-guess-summary").innerText()).replace(/\s+/g, " ");
    assert.match(sum, /3주차 \(받는 중\) · 남김 1\/4명\(25%\) · 맞힘 1명/, sum);
    assert.match(sum, /1주차 \(마감\)/, sum);
    assert.equal(await mg.locator("table").count(), 0, "누가 누구를 골랐는지는 처음에 안 보인다");
    await mg.getByRole("button", { name: "사람별 보기" }).click();
    const row = mg.locator("tbody tr", { hasText: R });
    assert.deepEqual((await row.locator("td").allInnerTexts()).slice(1).map((t) => t.trim()), ["가나 ✔", "가나 ✔", "가나 ✔"]);
    await admin.screenshot({ path: path.join(__dirname, "shots", "fun", "admin-mid-guesses.png"), fullPage: false });
    await mg.locator("tbody").screenshot({ path: path.join(__dirname, "shots", "fun", "admin-mid-guesses-table.png") });
    await mg.getByRole("button", { name: "사람별 가리기" }).click();
    console.log(`  운영 화면 '매주 남긴 마니또 추측': ${sum} / 사람별 보기에서 ${R}의 1·2·3주차 '가나 ✔'`);
  }

  step("최종 지목 → 마감 → 집계 → 공개(발표 화면)");
  await advance("최종 지목");
  {
    const r = u[R];
    await H.tab(r, "피드"); await H.tab(r, "추리 보드");
    const sb = r.locator("section.panel:visible", { has: r.locator("h2.panel-title", { hasText: "용의자 보드" }) });
    await sb.locator("select").selectOption({ label: "가나" });
    await sb.getByRole("button", { name: "이 사람으로 지목" }).click();
    await r.getByText("지목했어요.").waitFor();
  }
  await advance("마감");
  await advance("집계");
  await admin.getByRole("button", { name: "집계하기" }).click();
  await admin.getByText(/^응모권 상위/).waitFor();
  await advance("공개");
  await H.tab(admin, "결과");
  await H.panel(admin, "발표 화면").getByRole("button", { name: "발표 화면 열기" }).click();
  const pres = admin.locator(".presenter");
  await pres.waitFor();
  const next = async () => { await pres.getByRole("button", { name: "다음 ▶" }).click(); await admin.waitForTimeout(120); };
  // 오늘의 식순 → 카드 쓰기 → 식순 1. 결산 영상(집계 숫자). 화면마다 넘겨 숫자를 확인한다
  await pres.locator(".pres-title", { hasText: "오늘의 식순" }).waitFor();
  await next(); await next();
  await pres.locator(".recap[data-frame='open']").waitFor();
  {
    const navs = pres.locator(".recap-nav button");
    const frames = [];
    for (let j = 0; j < (await navs.count()); j++) {
      await navs.nth(j).click();
      await admin.waitForTimeout(1800); // 숫자가 다 올라갈 때까지
      frames.push((await pres.locator(".recap-frame").innerText()).replace(/\s+/g, " "));
    }
    const stats = frames.join(" / ");
    assert.match(stats, /공감 ♥ 2/); assert.match(stats, /대상이 보낸 "마니또에게 한마디" 3번/);
    console.log("  결산 영상 숫자:", stats);
  }
  let sawPair = false, sawDetective = false, sawAngel = false;
  for (let k = 0; k < 40; k++) {
    await next();
    if (await pres.locator(".pres-title", { hasText: "시상을 시작합니다!" }).count()) break; // 추첨 장면: 추첨해야 다음으로 넘어간다
    const kicker = await pres.locator(".pres-kicker").first().innerText().catch(() => "");
    if (kicker === `${R}님의 마니또는`) {
      await pres.getByText("정답! 1주차부터 알고 있었어요").waitFor();
      await pres.locator(".pres-story", { hasText: "1주차 · 보통" }).waitFor();
      sawPair = true;
    }
    if (await pres.locator(".pres-h2", { hasText: /^명탐정$/ }).count()) { // 식순 3 제목·왼쪽 위 식순 표시에도 "명탐정"이 들어 있어 장면 제목으로 찾는다
      await pres.getByText("가장 먼저 알아챈 사람").waitFor();
      await pres.locator(".pres-person", { hasText: R }).waitFor();
      await pres.getByText("가장 먼저 알아챈 사람 · 1주차 추측부터 끝까지 맞혔어요").waitFor();
      sawDetective = true;
    }
    if (await pres.getByText("숨은 수호천사").count()) {
      // 수호천사만 소개한다(대상 이름·미션 수·지원 순번 없음 — 사용자가 정함, 12/7). 지원자가 둘 이상이라 "지원자는 많았지만" 글
      await pres.getByText("수호천사 지원자는 많았지만, 다들 열심히 참여해 주신 덕분에 아주 빠르게 지원해 주신 한 분에게만 기회가 있었어요.").waitFor();
      await pres.locator(".pres-person", { hasText: ANGEL }).waitFor();
      const scene = await pres.locator(".pres-stage").innerText();
      assert.ok(!scene.includes(X) && !/미션 \d건|번째로 지원/.test(scene), `수호천사 장면에 대상·미션 수·순번이 없어야 함: ${scene}`);
      await admin.waitForTimeout(2100); // 수호천사가 나타나는 연출(1.4초 뒤 0.5초 동안)이 끝난 뒤 찍는다
      await pres.screenshot({ path: path.join(__dirname, "shots", "fun", "angel-scene.png") });
      sawAngel = true;
    }
  }
  assert.ok(sawPair && sawDetective && sawAngel, `짝 이야기 ${sawPair}, 명탐정 ${sawDetective}, 수호천사 ${sawAngel}`);
  // 시상: 숫자를 정하면 2등(응모권 최다 3명)과 3등(2등 수상자를 뺀 공감 1위 후기)이 정해진다(운영자가 고르지 않는다).
  // 4명뿐이라 공감 1위(R)가 2등 수상자일 수 있다. 그때는 3등 수상자가 없다(상이 겹치지 않는다).
  const S = await import("../src/lib/scoring.js");
  await pres.getByRole("button", { name: "추첨 숫자를 직접 정하기" }).click(); // 검증은 정해 둔 숫자로
  await pres.locator(".seed-input").fill("7");
  await pres.getByRole("button", { name: "숫자 정하기" }).click();
  await pres.getByRole("button", { name: "숫자 7로 확정" }).click();
  await pres.getByText("추첨 숫자 7 · 다음 장면부터 시상합니다").waitFor({ timeout: 8000 });
  const inp = await H.prizeInput();
  const before = S.resolvePrizes({ ...inp, withGrand: false });
  const pidOfName = Object.fromEntries((await Promise.all(Object.keys(inp.tickets).map(async (pid) => [(await H.readDoc(`roster/${pid}`)).name, pid]))));
  assert.equal(inp.reviews[0].receiverPid, pidOfName[R], "공감 1위 후기는 R의 후기");
  assert.equal(inp.reviews[0].likes, 2);
  const rIsBest = before.best.includes(pidOfName[R]);
  // 2등 두 장면 → 3등 두 장면(2번째 → 1번째). 공감을 받은 후기는 R의 것 하나라, 3등 1번째 장면에 R(또는 수상자 없음)
  for (let k = 0; k < 4; k++) await next();
  await pres.getByText(/3등 베스트 후기상/).waitFor();
  if (rIsBest) await pres.getByText("수상자 없음 (공감을 받은 후기를 쓴 사람이 모두 더 큰 상을 받았어요)").waitFor();
  else { await pres.getByText("공감을 많이 받은 후기 · 2명 중 1번째 ♥ 2").waitFor(); await pres.locator(".pres-title", { hasText: R }).waitFor(); }
  {
    const a = u[ANGEL];
    await H.tab(a, "결과");
    const lineEl = a.locator(".target:visible .small", { hasText: "내 응모권" });
    await lineEl.waitFor();
    const line = (await lineEl.innerText()).replace(/\s+/g, " ");
    assert.match(line, /\+ 수호천사 2/, line);
    console.log(`  발표 화면 '숨은 수호천사: ${ANGEL}'(대상 ${X}은 안 보임), ${ANGEL}의 응모권: ${line}`);
  }
  console.log(`  발표 화면: ${R}의 짝 장면에 "정답! 1주차부터 알고 있었어요"와 가나의 미션(1주차 · 보통 …), 명탐정 "가장 먼저 알아챈 사람: ${R}", 3등 베스트 후기상 = ${rIsBest ? `수상자 없음(공감 1위 ${R}님이 2등 수상자)` : `공감 1위 후기(♥ 2, ${R}님)`}`);
  // 참여자 결과 탭에도 같은 장면까지 열린다
  {
    const r = u[R];
    await H.tab(r, "결과");
    await H.panel(r, "그 밖의 기록").getByText("가장 먼저 알아챈 사람").waitFor();
    const third = H.panel(r, "추첨·시상").locator("li.draw", { hasText: "3등 베스트 후기상" });
    if (rIsBest) await third.getByText("수상자 없음(공감을 받은 후기를 쓴 사람이 모두 더 큰 상을 받았어요)").waitFor();
    else await third.getByText(`${R} · ♥ 공감 2`).waitFor();
    console.log(`  ${R}의 결과 탭에도 '가장 먼저 알아챈 사람'과 3등 베스트 후기상(${rIsBest ? "수상자 없음" : `${R} · ♥ 공감 2`})이 열림`);
  }
  await pres.getByRole("button", { name: "닫기" }).click();

  await b.close();
  console.log("\n콘솔 오류·경고", errs.length, "건"); errs.slice(0, 8).forEach((e) => console.log("  ", e));
  if (errs.length) process.exit(1);
  console.log("완료");
})().catch((e) => { console.error("실패:", e.message.split("\n").slice(0, 6).join("\n")); process.exit(1); });
