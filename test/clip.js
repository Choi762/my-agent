// 2차 ③ 클립보드 도우미: Alt+Shift+C → 채팅 바 + 미리보기 + 버튼 4개, 결과 복사, 그림, 빈 클립보드, 읽기 실패
const { chromium } = require("/opt/node22/lib/node_modules/playwright");
const fs = require("fs");
const path = require("path");
const DIR = __dirname;
const PAGE = "file://" + path.resolve(DIR, process.env.APP || "../index.html");
const MOCK = fs.readFileSync(path.join(DIR, "mock.js"), "utf8");
const OUT = path.join(DIR, "shots"); fs.mkdirSync(OUT, { recursive: true });
let failures = 0;
const check = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) failures++; };
const idle = (p) => p.waitForFunction(() => document.querySelector("#send").title === "보내기" && !S.busy);
const isPet = (p) => p.waitForFunction(() => document.documentElement.classList.contains("pet"));

(async () => {
  const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  const ctx = await browser.newContext({ viewport: { width: 540, height: 360 }, locale: "ko-KR", timezoneId: "Asia/Seoul" });
  const p = await ctx.newPage();
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text()); });
  await p.addInitScript("window.__preset = true;" + MOCK);
  await p.goto(PAGE);
  await isPet(p);
  check(await p.evaluate(() => window.__log.some((l) => l === "hotkey Alt+Shift+C")), "Alt+Shift+C registered");
  await p.waitForTimeout(1500);
  await p.evaluate(() => Pet.hush());

  // 1) 영어 문단 → 번역
  const EN = "The quick brown fox jumps over the lazy dog.\nIt was a sunny day in Seoul.";
  await p.evaluate((t) => { window.__clipText = t; window.__hotkeys["Alt+Shift+C"](); }, EN);
  await p.waitForSelector(".clipbox");
  check(await p.evaluate(() => S.mode === "bar"), "opens chat bar");
  const box = await p.textContent(".clipbox");
  check(box.includes("복사한 글") && box.includes(EN.length + "자") && box.includes("The quick brown fox"), "preview with length");
  const btns = await p.$$eval(".clipbox .clipacts button", (b) => b.map((x) => x.textContent));
  check(JSON.stringify(btns) === JSON.stringify(["번역", "요약", "다듬기", "설명"]), "4 buttons: " + btns);
  await p.waitForFunction(() => window.__bounds().height > 78, null, { timeout: 2000 }).catch(() => {});
  const b = await p.evaluate(() => window.__bounds());
  check(b.y + b.height === 1040 && b.height > 78, "bar grew to fit clip card: " + JSON.stringify(b));
  await p.setViewportSize({ width: b.width, height: b.height });
  await p.screenshot({ path: OUT + "/c1-clip.png" });
  // 다른 곳을 눌러도(blur) 클립 카드가 있으면 안 접힘
  await p.evaluate(() => { Pet.barAt = 0; Pet.onBlur(); });
  check(await p.evaluate(() => S.mode === "bar"), "bar stays open on blur while clip pending");
  await p.click(".clipbox button:text-is('번역')");
  await idle(p);
  const s1 = await p.evaluate(() => window.__lastSample);
  const last = s1.input[s1.input.length - 1].content;
  check(last.startsWith("복사한 글을 번역해 줘") && last.includes("[사용자가 복사한 글]\n" + EN), "prompt carries instruction + clip text");
  check(await p.evaluate((t) => window.__clipSeen === t, EN), "Claude saw the exact clip text");
  check(!(await p.$(".clipbox")), "clip card cleared after sending");
  const user = await p.$$eval(".msg.user", (x) => x[x.length - 1].textContent);
  check(user.includes("복사한 글 첨부 (" + EN.length + "자)"), "user bubble notes clip, not full text");
  const copyBtn = await p.$(".msg.bot:last-child .acts.show button");
  check(copyBtn && (await copyBtn.textContent()) === "결과 복사", "결과 복사 button visible");
  await copyBtn.click();
  check((await p.evaluate(() => window.__copied)).startsWith("CLIP-RESULT The quick"), "result copied back to clipboard");
  const bb = await p.evaluate(() => window.__bounds());
  await p.setViewportSize({ width: bb.width, height: bb.height });
  await p.screenshot({ path: OUT + "/c2-result.png" });
  await p.waitForTimeout(400);
  const chat = await p.evaluate(() => JSON.parse(window.__files.get("C:/Users/tester/Documents/companion/chat.json")).messages);
  const um = chat.find((m) => m.clip);
  check(um && um.clip === EN && chat.some((m) => m.clipReply), "clip saved with message history");

  // 2) 채팅 중에 Alt+Shift+C → 대화 유지 + 직접 지시
  const before = await p.$$eval(".msg", (x) => x.length);
  await p.evaluate(() => { window.__clipText = "회의는 내일 3시로 옮겼습니다."; window.__hotkeys["Alt+Shift+C"](); });
  await p.waitForSelector(".clipbox");
  check((await p.$$eval(".msg", (x) => x.length)) === before, "existing conversation kept when clip added mid-chat");
  check((await p.getAttribute("#input", "placeholder")).includes("복사한 글"), "input hints custom instruction");
  await p.fill("#input", "이걸로 답장 메일 써 줘"); await p.press("#input", "Enter");
  await idle(p);
  const s2 = await p.evaluate(() => window.__lastSample);
  const l2 = s2.input[s2.input.length - 1].content;
  check(l2.startsWith("이걸로 답장 메일 써 줘") && l2.includes("회의는 내일 3시로"), "typed instruction + clip");
  check(s2.input[0].content.includes("[사용자가 복사한 글]"), "prompt explains clip block");

  // 3) 그림 복사
  await p.focus("#input"); await p.keyboard.press("Escape"); await isPet(p);
  await p.evaluate(() => { window.__clipKind = "image"; window.__hotkeys["Alt+Shift+C"](); });
  await p.waitForSelector("#attach img");
  const ib = await p.$$eval("#attach .clipacts button", (b) => b.map((x) => x.textContent));
  check(JSON.stringify(ib) === JSON.stringify(["설명", "글자 뽑기", "번역"]), "image clip buttons: " + ib);
  check((await p.textContent("#attach")).includes("복사한 그림"), "image labelled as copied picture");
  await p.click("#attach button:text-is('글자 뽑기')");
  await idle(p);
  const s3 = await p.evaluate(() => window.__lastSample);
  check(s3.opts.images === 1 && s3.input[s3.input.length - 1].content.includes("글자를 그대로"), "image sent with OCR instruction");
  check(await p.$(".msg.bot:last-child .acts.show"), "copy button shown for image clip reply");

  // 4) Esc로 닫으면 첨부 안 남음
  await p.evaluate(() => { window.__clipKind = "text"; window.__clipText = "버릴 글"; window.__hotkeys["Alt+Shift+C"](); });
  await p.waitForSelector(".clipbox");
  await p.focus("#input"); await p.keyboard.press("Escape"); await isPet(p);
  check(await p.evaluate(() => !S.pendingClip && !document.querySelector(".clipbox")), "clip discarded when bar closed");

  // 5) 빈 클립보드 / 읽기 실패 → 캐릭터가 말로 알려 줌
  await p.evaluate(() => { window.__clipKind = "none"; window.__hotkeys["Alt+Shift+C"](); });
  await p.waitForFunction(() => /복사한 글이 없어요/.test(document.querySelector("#bubble").textContent));
  check(await p.evaluate(() => S.mode === "pet"), "empty clipboard: bubble message, bar not opened");
  await p.evaluate(() => { Pet.hush(); window.__clipKind = "text"; window.__clipFail = true; window.__hotkeys["Alt+Shift+C"](); });
  await p.waitForFunction(() => /Ctrl\+V/.test(document.querySelector("#bubble").textContent));
  check(true, "blocked clipboard read suggests Ctrl+V");
  await p.evaluate(() => { Pet.hush(); window.__clipFail = false; });
  // 메뉴에서도
  await p.evaluate(() => { window.__clipText = "메뉴에서 연 글"; });
  await p.setViewportSize({ width: 72, height: 78 });
  await p.click("#petCv", { button: "right" });
  await p.evaluate(() => window.__menu.find((i) => i.label === "복사한 글로 묻기").click());
  await p.waitForSelector(".clipbox", { state: "attached" });
  check((await p.textContent(".clipbox")).includes("메뉴에서 연 글"), "menu item opens clip helper");
  check(errors.length === 0, "no page errors: " + errors.join(" | "));
  await browser.close();
  console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
