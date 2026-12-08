// 캐릭터 위치·채팅 바 방향·위로 끌기·바 열린 채 캐릭터 클릭 (Windows처럼 최소 높이 302, 화면 밖 창은 화면 안으로 밀림)
const { chromium } = require("/opt/node22/lib/node_modules/playwright");
const fs = require("fs");
const path = require("path");
const DIR = __dirname;
const PAGE = "file://" + path.resolve(DIR, process.env.APP || "../index.html");
const MOCK = fs.readFileSync(path.join(DIR, "mock.js"), "utf8");
const OUT = path.join(DIR, "shots"); fs.mkdirSync(OUT, { recursive: true });
let failures = 0;
const check = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) failures++; };

(async () => {
  const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  const ctx = await browser.newContext({ viewport: { width: 540, height: 302 }, locale: "ko-KR", timezoneId: "Asia/Seoul" });
  const p = await ctx.newPage();
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  // 실제 Windows처럼: 최소 크기 + 창이 화면 위로 못 나감
  await p.addInitScript("window.__preset = true; window.__minH = 302; window.__minW = 136; window.__clampTop = true;" + MOCK);
  await p.goto(PAGE);
  await p.waitForFunction(() => document.documentElement.classList.contains("pet"));
  await p.waitForTimeout(1500);
  const place = (x) => p.evaluate((x) => { Pet.hush(); S.settings.petWalk = false; Pet.x = x; Pet.y = Pet.ground; Pet.set("idle", 600000); return Pet.sync(true); }, x);
  const charScreenX = () => p.evaluate(() => { const b = window.__bounds(); return b.x + Math.round(document.querySelector("#petCv").getBoundingClientRect().left); });
  const openBar = async () => { await p.evaluate(() => Pet.click()); await p.waitForFunction(() => S.mode === "bar" && !Pet.opening); await p.waitForTimeout(250); };

  // 1) 오른쪽 끝: 캐릭터는 제자리, 바는 왼쪽에
  await place(1800);
  const x0 = await charScreenX();
  await openBar();
  let b = await p.evaluate(() => window.__bounds());
  const x1 = await charScreenX();
  check(Math.abs(x1 - x0) <= 1 && x0 === 1800, `character stays put when bar opens (${x0} -> ${x1})`);
  check(b.x + b.width === 1800 + 72 && await p.evaluate(() => document.documentElement.classList.contains("barL")), "near right edge the bar opens to the left: " + JSON.stringify(b));
  const inrow = await p.evaluate(() => { const r = document.querySelector(".inrow").getBoundingClientRect(); return [r.left, r.right]; });
  check(inrow[1] <= b.width - 72, "input sits left of the character");
  await p.setViewportSize({ width: b.width, height: b.height });
  await p.screenshot({ path: OUT + "/p1-bar-left.png" });
  await p.keyboard.press("Escape");
  await p.waitForFunction(() => S.mode === "pet");
  check(Math.abs((await p.evaluate(() => Pet.x)) - 1800) <= 1, "still at the same spot after closing");

  // 2) 왼쪽 쪽: 바는 오른쪽에
  await place(300);
  await openBar();
  b = await p.evaluate(() => window.__bounds());
  check(b.x === 300 && !(await p.evaluate(() => document.documentElement.classList.contains("barL"))), "bar opens to the right with room: " + JSON.stringify(b));
  check((await charScreenX()) === 300, "character not moved");

  // 3) 바가 열린 채 답이 있어도 캐릭터를 누르면 바가 닫힘 (실제 마우스)
  await p.fill("#input", "안녕"); await p.press("#input", "Enter");
  await p.waitForFunction(() => !S.busy && document.querySelectorAll(".msg.bot").length === 1);
  await p.waitForTimeout(300);
  b = await p.evaluate(() => window.__bounds());
  await p.setViewportSize({ width: b.width, height: b.height });
  const cv = await p.evaluate(() => { const r = document.querySelector("#petCv").getBoundingClientRect(); return { x: r.x + 36, y: r.y + 50 }; });
  await p.evaluate((pt) => { window.__cursor = { x: window.__bounds().x + pt.x, y: window.__bounds().y + pt.y }; }, cv);
  await p.waitForTimeout(250);
  check((await p.evaluate(() => window.__ignore)) === false, "character area is clickable while bar open");
  await p.mouse.move(cv.x, cv.y); await p.mouse.down();
  await p.waitForFunction(() => S.mode === "pet", null, { timeout: 2000 }).catch(() => {});
  check(await p.evaluate(() => S.mode === "pet"), "pressing the character closes the bar (on press)");
  await p.mouse.up();
  await p.waitForTimeout(300);
  check(await p.evaluate(() => S.mode === "pet"), "release afterwards does not reopen it");

  // 4) 위로 끌면 화면 맨 위까지 (창은 화면 안, 캐릭터는 창 안에서 올라감)
  await p.setViewportSize({ width: 136, height: 302 });
  await place(800);
  await p.evaluate(() => {
    const cv = document.querySelector("#petCv");
    const ev = (t, x, y) => cv.dispatchEvent(new PointerEvent(t, { bubbles: true, button: 0, pointerId: 7, screenX: x, screenY: y }));
    ev("pointerdown", 800, 1000); ev("pointermove", 805, 990); ev("pointermove", 810, -500);
  });
  await p.waitForTimeout(250);
  b = await p.evaluate(() => window.__bounds());
  const top = await p.evaluate(() => window.__bounds().y + parseFloat(document.querySelector("#petCv").style.top));
  check(b.y === 0 && top === 0, `dragged to the very top: window y=${b.y}, character top=${top}`);
  await p.screenshot({ path: OUT + "/p2-drag-top.png" });
  // hit test uses the real window position
  await p.evaluate(() => { window.__cursor = { x: window.__bounds().x + parseFloat(document.querySelector("#petCv").style.left) + 30, y: 40 }; });
  await p.evaluate(() => { const cv = document.querySelector("#petCv"); cv.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, button: 0, pointerId: 7, screenX: 810, screenY: 10 })); });
  await p.waitForFunction(() => Pet.state !== "fall" && Pet.y === Pet.ground, null, { timeout: 5000 });
  b = await p.evaluate(() => window.__bounds());
  check(b.y + b.height === 1040, "falls back to the taskbar: " + JSON.stringify(b));
  check(errors.length === 0, "no page errors: " + errors.join(" | "));
  await browser.close();
  console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
