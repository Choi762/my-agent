// Drive the companion page with the fake runtime and check main flows.
const { chromium } = require("/opt/node22/lib/node_modules/playwright");
const path = require("path");
const fs = require("fs");
const OUT = require("path").join(__dirname, "shots");
fs.mkdirSync(OUT, { recursive: true });
const PAGE = "file://" + path.resolve(__dirname, process.env.APP || "../index.html");
const MOCK = fs.readFileSync(path.join(__dirname, "mock.js"), "utf8");

let failures = 0;
const check = (cond, msg) => { console.log((cond ? "PASS " : "FAIL ") + msg); if (!cond) failures++; };

(async () => {
  const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  const ctx = await browser.newContext({ viewport: { width: 460, height: 700 }, locale: "ko-KR", timezoneId: "Asia/Seoul" });
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: "null" }).catch(() => {});
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text()); });
  page.on("dialog", (d) => { errors.push("DIALOG " + d.message()); d.dismiss(); });
  await page.addInitScript(MOCK);
  await page.goto(PAGE);
  await page.waitForSelector(".gate");
  await page.screenshot({ path: OUT + "/01-permission.png" });
  check(await page.isVisible("text=권한 허용하기"), "permission gate shown");

  await page.click("text=권한 허용하기");
  await page.waitForFunction(() => window.__tray);
  await page.waitForTimeout(400);
  const log = await page.evaluate(() => window.__log);
  check(log.some((l) => l.startsWith("setOptions")), "frameless window requested");
  check(log.some((l) => l.includes("hotkey Alt+Shift+S")) && log.some((l) => l.includes("hotkey Alt+Shift+D")), "hotkeys registered");
  check(log.some((l) => l.startsWith("setIcon")), "app icon set");
  check(log.some((l) => l.includes("spawn powershell.exe worker")), "powershell worker spawned");
  const memPath = "C:/Users/tester/Documents/companion/memory.md";
  check(await page.evaluate((p) => window.__files.has(p), memPath), "memory.md created in Documents/companion");
  await page.screenshot({ path: OUT + "/02-empty-chat.png" });

  // plain chat + markdown safety
  await page.fill("#input", "안녕");
  await page.press("#input", "Enter");
  await page.waitForFunction(() => document.querySelector("#send").title === "보내기" && document.querySelectorAll(".msg.bot").length === 1);
  const html = await page.innerHTML(".msg.bot .md");
  check(html.includes("<pre><code>") && html.includes("&lt;b&gt;x&lt;/b&gt;"), "code block rendered and escaped");
  check(!html.includes("<img"), "raw html not injected");
  check(html.includes('href="https://example.com"'), "https link rendered");
  const s1 = await page.evaluate(() => window.__lastSample);
  check(s1.input[0].content.includes("클로드") && s1.input[0].content.includes("해요체"), "persona preamble sent");
  check(s1.input[0].content.includes("# 클로드의 기억"), "memory included in prompt");
  check(s1.opts.tools.includes("run_command") && s1.opts.tools.includes("remember"), "tools offered: " + s1.opts.tools.join(","));
  await page.screenshot({ path: OUT + "/03-chat.png" });

  // remember
  await page.fill("#input", "내 이름은 준혁이야 기억해");
  await page.press("#input", "Enter");
  await page.waitForFunction(() => document.querySelectorAll(".msg.bot").length === 2 && document.querySelector("#send").title === "보내기");
  const mem = await page.evaluate((p) => window.__files.get(p), memPath);
  check(/- 사용자 이름은 준혁 \(\d{4}-\d\d-\d\d\)/.test(mem), "remember appended to memory.md");
  check(await page.isVisible(".chip.ok"), "tool chip shown");

  // safe command runs without confirm
  await page.fill("#input", "홈 폴더 목록 보여줘");
  await page.press("#input", "Enter");
  await page.waitForFunction(() => document.querySelectorAll(".msg.bot").length === 3 && document.querySelector("#send").title === "보내기");
  check((await page.$$(".confirm")).length === 0, "read-only command ran without confirm");
  const lastExec = await page.evaluate(() => window.__lastExec);
  check(lastExec.includes("Get-ChildItem ~ | Select-Object Name") && lastExec.includes("UTF8Encoding"), "powershell command wrapped with utf8 output");

  // dangerous command needs confirm
  await page.fill("#input", "임시 파일 지워줘");
  await page.press("#input", "Enter");
  await page.waitForSelector(".confirm");
  await page.screenshot({ path: OUT + "/04-confirm.png" });
  const execCountBefore = await page.evaluate(() => window.__log.filter((l) => l.startsWith("exec")).length);
  await page.click(".confirm >> text=취소");
  await page.waitForFunction(() => document.querySelectorAll(".msg.bot").length === 4 && document.querySelector("#send").title === "보내기");
  const execCountAfter = await page.evaluate(() => window.__log.filter((l) => l.startsWith("exec")).length);
  check(execCountAfter === execCountBefore, "cancelled command did not run");
  check((await page.textContent(".msg.bot:last-child .md")).includes("cancelled"), "cancel reported to Claude");

  // confirm path
  await page.fill("#input", "그 파일 다시 지워줘");
  await page.press("#input", "Enter");
  await page.waitForSelector(".confirm:not(.done)");
  await page.click(".confirm:not(.done) button:text-is('실행')");
  await page.waitForFunction(() => document.querySelectorAll(".msg.bot").length === 5 && document.querySelector("#send").title === "보내기");
  const ex2 = await page.evaluate(() => window.__lastExec);
  check(ex2.includes("Remove-Item"), "approved command ran");

  // screen question via Alt+Shift+D
  await page.evaluate(() => window.__hotkeys["Alt+Shift+D"]());
  await page.waitForSelector("#attach img");
  await page.screenshot({ path: OUT + "/05-attached.png" });
  await page.fill("#input", "이거 뭐야?");
  await page.press("#input", "Enter");
  await page.waitForFunction(() => document.querySelectorAll(".msg.bot").length === 6 && document.querySelector("#send").title === "보내기");
  const s2 = await page.evaluate(() => window.__lastSample);
  check(s2.opts.images === 1, "screenshot sent as image");
  check(s2.input[s2.input.length - 1].content.startsWith("[화면 캡처 첨부]"), "image marker in message");
  const l2 = await page.evaluate(() => window.__log);
  const capIdx = l2.findIndex((x) => x.startsWith("capture")), showIdx = l2.lastIndexOf("show");
  check(capIdx > -1 && showIdx > capIdx, "captured before showing window");
  check(l2.includes("shot-keys") && !l2.includes("screenclip") && !l2.some((x) => /CopyFromScreen/.test(x)), "full-screen shot via Win+PrtScn, not PowerShell screen grab");
  check(l2.some((x) => x.startsWith("trash") && /Screenshots/.test(x)) && l2.includes("clip-restore"), "shot file trashed and copied text restored");
  await page.evaluate(() => { S.settings.captureMode = "pick"; });
  await page.evaluate(() => window.__hotkeys["Alt+Shift+D"]());
  await page.waitForSelector("#attach img", { timeout: 8000 });
  check((await page.evaluate(() => window.__log)).includes("screenclip"), "pick mode uses Windows snipping");

  // clipboard path (Screenshots auto-save off)
  await page.evaluate(() => { window.__clipMode = "clipboard"; window.__hotkeys["Alt+Shift+D"](); });
  await page.waitForSelector("#attach img", { timeout: 8000 });
  check(true, "capture via clipboard works");
  await page.click("#attach button");
  // cancel path: snip host opens then closes with nothing
  await page.evaluate(() => { window.__clipImg = null; window.__clipMode = "cancel"; window.__hotkeys["Alt+Shift+D"](); });
  await page.waitForFunction(() => document.querySelector("#toast").textContent.includes("취소"), null, { timeout: 12000 });
  check(!(await page.isVisible("#attach img")), "cancelled snip leaves no attachment");
  await page.evaluate(() => { window.__clipMode = null; S.settings.captureMode = "full"; });
  // 바로 찍기가 안 되면 영역 고르기로 넘어감
  await page.evaluate(() => { window.__shotMode = "none"; window.__log.length = 0; window.__hotkeys["Alt+Shift+D"](); });
  await page.waitForSelector("#attach img", { timeout: 15000 });
  check(await page.evaluate(() => window.__log.includes("shot-keys") && window.__log.includes("screenclip")), "full shot failing falls back to snipping");
  await page.evaluate(() => { window.__shotMode = null; });
  await page.click("#attach button");

  // rate limit error
  await page.fill("#input", "에러 내 봐");
  await page.press("#input", "Enter");
  await page.waitForSelector(".err");
  check((await page.textContent(".err")).includes("사용량 한도"), "rate limit message");

  // Korean IME composition: Enter while composing must not send
  const before = await page.$$eval(".msg.user", (n) => n.length);
  await page.fill("#input", "한글");
  await page.evaluate(() => { const t = document.querySelector("#input"); t.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", isComposing: true, bubbles: true })); });
  await page.waitForTimeout(200);
  check((await page.$$eval(".msg.user", (n) => n.length)) === before, "Enter during IME composition does not send");
  await page.fill("#input", "");

  // chat persisted
  await page.waitForTimeout(500);
  const chat = await page.evaluate(() => JSON.parse(window.__files.get("C:/Users/tester/Documents/companion/chat.json")));
  check(chat.messages.length >= 12, "chat saved (" + chat.messages.length + " msgs)");
  const hist = await page.evaluate(() => [...window.__files.keys()].filter((k) => k.includes("/history/")));
  check(hist.length === 1, "history log written");

  // YouTube tab with status files only
  await page.click("#tabs >> text=유튜브");
  await page.waitForSelector(".card");
  await page.waitForTimeout(300);
  await page.screenshot({ path: OUT + "/06-yt-status-only.png", fullPage: true });
  const cardsText = await page.textContent("#ytScroll");
  check(cardsText.includes("쇼츠 채널 A") && cardsText.includes("편집 단계"), "status-file card shows today's stage");
  check(cardsText.includes("밀림") && cardsText.includes("갱신 안 됨"), "late item + stale warning");
  check(cardsText.includes("broken.json"), "broken status file reported");

  // import client + connect
  const clientFile = path.join(__dirname, "client_secret.json");
  fs.writeFileSync(clientFile, JSON.stringify({ installed: { client_id: "123456789012-abc.apps.googleusercontent.com", client_secret: "GOCSPX-x", redirect_uris: ["http://localhost"] } }));
  await page.setInputFiles('#ytScroll input[type=file]', clientFile);
  await page.waitForSelector("text=불러옴");
  await page.click("text=+ 채널 연결 (구글 로그인)");
  await page.waitForFunction(() => window.__log.some((l) => l.includes("'쇼츠 채널 A'") ) || document.querySelector("#toast").textContent.includes("연결했어요"), null, { timeout: 8000 });
  await page.waitForFunction(() => !document.querySelector("#ytScroll").textContent.includes("불러오는 중"), null, { timeout: 8000 });
  await page.waitForTimeout(500);
  const l3 = await page.evaluate(() => window.__log);
  check(l3.some((l) => l.includes("spawn powershell.exe listener")), "loopback listener spawned");
  check(l3.some((l) => l.includes("curl https://oauth2.googleapis.com/token") && l.includes("code=")), "code exchanged via curl");
  const accs = await page.evaluate(() => JSON.parse(window.__files.get("C:/Users/tester/Documents/companion/youtube/accounts.json")));
  check(accs.length === 1 && accs[0].refresh_token === "RT1" && accs[0].channelId === "UC_A", "account saved with refresh token");
  const yt2 = await page.textContent("#ytScroll");
  check(yt2.includes("오늘 몫 준비 완료"), "API scheduled-today makes channel done");
  check(yt2.includes("예약 3개"), "scheduled list count");
  check(yt2.includes("구독자 1,234"), "stats shown");
  check(yt2.includes("처리 중"), "processing tag shown");
  await page.screenshot({ path: OUT + "/07-yt-connected.png", fullPage: true });
  const tray = await page.evaluate(() => window.__tray.toolTip);
  check(tray.includes("오늘 업로드 준비"), "tray tooltip has summary: " + tray);

  // stats toggle off
  await page.click("#ytScroll .yt-top input[type=checkbox]");
  await page.waitForTimeout(200);
  check(!(await page.textContent("#ytScroll")).includes("구독자 1,234"), "stats hidden when toggled off");
  await page.click("#ytScroll .yt-top input[type=checkbox]");

  // youtube tool from chat
  await page.click("#tabs >> text=대화");
  await page.fill("#input", "유튜브 현황 알려줘");
  await page.press("#input", "Enter");
  await page.waitForFunction(() => window.__ytTool);
  const yt = await page.evaluate(() => window.__ytTool);
  check(yt.channels && yt.channels.length === 3, "youtube_status tool returns channels: " + (yt.channels || []).length);

  // trash tool with confirm
  await page.waitForFunction(() => document.querySelector("#send").title === "보내기");
  await page.fill("#input", "그 깨진 파일 휴지통에 버려");
  await page.press("#input", "Enter");
  await page.waitForSelector(".confirm:not(.done)");
  await page.click(".confirm:not(.done) button:text-is('휴지통으로')");
  await page.waitForFunction(() => window.__log.some((l) => l.startsWith("trash")));
  check(true, "trash via shell.trashItem after confirm");

  // settings
  await page.waitForFunction(() => document.querySelector("#send").title === "보내기");
  await page.click("#tabs >> text=설정");
  await page.waitForSelector("text=PC 켤 때 자동 실행");
  await page.waitForFunction(() => document.querySelector("#setScroll").textContent.includes("꺼짐"));
  await page.screenshot({ path: OUT + "/08-settings.png", fullPage: true });
  await page.click("#setScroll >> text=켜기");
  await page.waitForFunction(() => document.querySelector("#setScroll").textContent.includes("켜짐"));
  const l4 = await page.evaluate(() => window.__log.find((l) => l.startsWith("copy-item")));
  check(l4 && l4.includes("Claude Apps"), "startup shortcut copied from Claude Apps");
  check((await page.inputValue("#memEdit")).includes("준혁"), "memory editor shows memory");

  // toggle via hotkey: visible+focused -> hide
  await page.click("#tabs >> text=대화");
  await page.focus("#input");
  await page.evaluate(() => window.__hotkeys["Alt+Shift+S"]());
  await page.waitForTimeout(100);
  const l5 = await page.evaluate(() => window.__log.slice(-3));
  check(l5.includes("hide"), "Alt+Shift+S hides focused window");

  // safety classifier unit checks
  const cases = await page.evaluate(() => [
    ["Get-ChildItem C:\\ | Sort-Object Length", true], ["dir", true], ["git status", true], ["git push", false],
    ["Remove-Item x", false], ["Get-ChildItem | Remove-Item", false], ["Get-Content a.txt > b.txt", false],
    ["ls; rm -r x", false], ["node --version", true], ["Get-ChildItem | ForEach-Object { $_.Delete() }", false],
    ["Start-Process notepad", false], ["Get-Process | Stop-Process", false], ["ipconfig", true], ["del a.txt", false],
    ["Get-ChildItem | Where-Object { $_.Length -gt 1MB }", true], ["python script.py", false], ["echo hi & del x", false],
  ].map(([c, want]) => [c, want, isSafeCommand(c, "powershell")]));
  for (const [c, want, got] of cases) check(want === got, `isSafeCommand(${c}) = ${got}`);

  check(errors.length === 0, "no page errors: " + errors.join(" | "));
  await page.close();

  // ---- web (not installed) mode ----
  const p2 = await ctx.newPage();
  const err2 = [];
  p2.on("pageerror", (e) => err2.push(e.message));
  await p2.addInitScript("window.__web = true;" + MOCK);
  await p2.goto(PAGE);
  await p2.waitForSelector("#banner .row");
  await p2.screenshot({ path: OUT + "/09-web.png" });
  check((await p2.textContent("#banner")).includes("앱 열기") || (await p2.textContent("#banner")).includes("설치"), "web mode shows install/open");
  await p2.fill("#input", "안녕");
  await p2.press("#input", "Enter");
  await p2.waitForFunction(() => document.querySelectorAll(".msg.bot").length === 1 && document.querySelector("#send").title === "보내기");
  const s3 = await p2.evaluate(() => window.__lastSample);
  check(!s3.opts.tools.includes("run_command") && s3.opts.tools.includes("remember"), "web mode: no file tools");
  check(err2.length === 0, "web mode no errors: " + err2.join(" | "));


  // ---- pet (walking character) mode ----
  const pp = await ctx.newPage();
  const errP = [];
  pp.on("pageerror", (e) => errP.push(e.message));
  pp.on("console", (m) => { if (m.type() === "error") errP.push("console: " + m.text()); });
  await pp.addInitScript("window.__preset = true;" + MOCK);
  await pp.setViewportSize({ width: 72, height: 78 });
  await pp.goto(PAGE);
  await pp.waitForFunction(() => document.documentElement.classList.contains("pet"));
  let b = await pp.evaluate(() => window.__bounds());
  check(b.width === 72 && b.height === 78 && b.y === 1040 - 78, "pet window sits on taskbar: " + JSON.stringify(b));
  await pp.waitForFunction(() => document.documentElement.classList.contains("talk"), null, { timeout: 4000 });
  b = await pp.evaluate(() => window.__bounds());
  check(b.width === 250 && b.height === 150, "greeting bubble enlarges window");
  await pp.setViewportSize({ width: 250, height: 150 });
  await pp.screenshot({ path: OUT + "/10-pet-bubble.png" });
  await pp.evaluate(() => Pet.hush());
  await pp.setViewportSize({ width: 72, height: 78 });
  // walking moves the window
  const x0 = (await pp.evaluate(() => window.__bounds())).x;
  await pp.evaluate(() => { S.settings.petWalk = true; Pet.set("walk", 5000); });
  await pp.waitForTimeout(800);
  const x1 = (await pp.evaluate(() => window.__bounds())).x;
  check(Math.abs(x1 - x0) >= 15, `walking moves window (${x0} -> ${x1})`);
  await pp.screenshot({ path: OUT + "/11-pet-walk.png" });
  // sleep frame
  await pp.evaluate(() => Pet.set("sleep", 60000));
  await pp.waitForTimeout(300);
  await pp.screenshot({ path: OUT + "/12-pet-sleep.png" });
  // drag then fall
  await pp.evaluate(() => {
    const cv = document.querySelector("#petCv");
    const ev = (t, x, y) => cv.dispatchEvent(new PointerEvent(t, { bubbles: true, button: 0, pointerId: 7, screenX: x, screenY: y }));
    ev("pointerdown", 500, 1000); ev("pointermove", 520, 900); ev("pointermove", 600, 700); ev("pointerup", 600, 700);
  });
  await pp.waitForTimeout(150);
  const bd = await pp.evaluate(() => window.__bounds());
  check(bd.y < 900, "drag lifts pet: y=" + bd.y);
  await pp.waitForFunction(() => window.__bounds().y === 1040 - 78 && Pet.state !== "fall", null, { timeout: 4000 });
  check(true, "pet falls back to the taskbar");
  // click opens chat bar next to the character
  await pp.evaluate(() => Pet.set("idle", 60000));
  await pp.click("#petCv");
  await pp.waitForFunction(() => document.documentElement.classList.contains("bar"));
  await pp.waitForTimeout(150);
  b = await pp.evaluate(() => window.__bounds());
  check(b.width === 540 + (await pp.evaluate(() => Pet.pad)) && b.y + b.height === 1040, "click opens chat bar on taskbar (+ fan room): " + JSON.stringify(b));
  check(await pp.evaluate(() => document.activeElement.id === "input"), "input focused in bar");
  await pp.setViewportSize({ width: b.width, height: b.height });
  await pp.screenshot({ path: OUT + "/13-bar-empty.png" });
  await pp.fill("#input", "안녕");
  await pp.press("#input", "Enter");
  await pp.waitForFunction(() => document.querySelector("#send").title === "보내기" && document.querySelectorAll(".msg.bot").length === 1);
  await pp.waitForTimeout(200);
  const bb = await pp.evaluate(() => window.__bounds());
  check(bb.height > b.height + 60 && bb.y + bb.height === 1040, "bar grows upward with the answer: " + JSON.stringify(bb));
  await pp.setViewportSize({ width: bb.width, height: bb.height });
  await pp.waitForTimeout(150);
  await pp.screenshot({ path: OUT + "/14-bar-answer.png" });
  await pp.focus("#input"); await pp.keyboard.press("Escape");
  await pp.waitForFunction(() => document.documentElement.classList.contains("pet"));
  b = await pp.evaluate(() => window.__bounds());
  check(b.width === 72, "Esc returns to pet");
  await pp.evaluate(() => window.__hotkeys["Alt+Shift+S"]());
  await pp.waitForFunction(() => document.documentElement.classList.contains("bar"));
  check((await pp.$$(".msg")).length === 0, "Alt+Shift+S opens a clean chat bar");
  await pp.keyboard.press("Escape");
  await pp.waitForFunction(() => document.documentElement.classList.contains("pet"));
  await pp.setViewportSize({ width: 72, height: 78 });
  await pp.click("#petCv", { button: "right" });
  await pp.evaluate(() => window.__menu.find((i) => i.label === "설정").click());
  await pp.waitForFunction(() => S.mode === "panel");
  b = await pp.evaluate(() => window.__bounds());
  check(b.width === 440, "menu 설정 opens settings panel");
  check(await pp.evaluate(() => S.view === "set"), "settings tab active");
  await pp.setViewportSize({ width: 440, height: 640 });
  await pp.screenshot({ path: OUT + "/15-settings-panel.png" });
  await pp.click("#hideBtn");
  await pp.waitForFunction(() => document.documentElement.classList.contains("pet"));
  await pp.setViewportSize({ width: 72, height: 78 });
  await pp.click("#petCv", { button: "right" });
  const menu = await pp.evaluate(() => window.__log.find((l) => l.startsWith("menu")));
  check(menu && menu.includes("설정") && menu.includes("30분 동안 숨기"), "right-click menu: " + menu);
  // chatter uses youtube state
  const line = await pp.evaluate(() => Pet.chatter());
  check(typeof line === "string" && line.length > 3, "chatter line: " + line);
  check(errP.length === 0, "pet mode no errors: " + errP.join(" | "));
  // icon export
  const p3 = await ctx.newPage();
  await p3.addInitScript(MOCK);
  await p3.goto(PAGE);
  await p3.waitForFunction(() => window.__icon);
  const icon = await p3.evaluate(() => window.__icon);
  fs.writeFileSync(OUT + "/icon.png", Buffer.from(icon.split(",")[1], "base64"));
  await browser.close();
  console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
