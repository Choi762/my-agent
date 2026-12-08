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
  await p.setViewportSize({ width: b.width, height: b.height }); await p.waitForTimeout(50);
  const x1 = await charScreenX();
  check(Math.abs(x1 - x0) <= 1 && x0 === 1800, `character stays put when bar opens (${x0} -> ${x1})`);
  check(b.x + b.width === 1800 + 72 + 48 && await p.evaluate(() => document.documentElement.classList.contains("barL")), "near right edge the bar opens to the left: " + JSON.stringify(b));
  const inrow = await p.evaluate(() => { const r = document.querySelector(".inrow").getBoundingClientRect(); return [r.left, r.right]; });
  check(inrow[1] <= b.width - 72 - 48, "input sits left of the character (48px fan room on the screen-edge side)");
  await p.setViewportSize({ width: b.width, height: b.height });
  await p.screenshot({ path: OUT + "/p1-bar-left.png" });
  const fanInside = () => p.evaluate(() => [...document.querySelectorAll("#wheel .seg")].every((s) => { const r = s.getBoundingClientRect(); return r.left >= -0.5 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5; }));
  await p.evaluate(() => Pet.barMenu());
  b = await p.evaluate(() => window.__bounds()); await p.setViewportSize({ width: b.width, height: b.height }); await p.waitForTimeout(200);
  check(await fanInside(), "bar on the left: fan stays inside the window");
  // 오른쪽 화면 끝이라 바깥 자리(48px)가 모자람 → 위로 돌려서 최대한 덜 가림
  const leftFan = await p.evaluate(() => { const c = document.querySelector("#petCv").getBoundingClientRect(); return [...document.querySelectorAll("#wheel .ico")].filter((g) => g.getBoundingClientRect().right < c.left - 4).length; });
  check(leftFan <= 3, "near the screen edge the fan turns upward (" + leftFan + " of 6 over the bar side)");
  await p.screenshot({ path: OUT + "/p1b-fan-left.png" });
  await p.keyboard.press("Escape");
  await p.keyboard.press("Escape");
  await p.waitForFunction(() => S.mode === "pet");
  check(Math.abs((await p.evaluate(() => Pet.x)) - 1800) <= 1, "still at the same spot after closing");

  // 2) 왼쪽 쪽: 바는 오른쪽에
  await place(300);
  await openBar();
  b = await p.evaluate(() => window.__bounds());
  check(b.x === 300 - 170 && !(await p.evaluate(() => document.documentElement.classList.contains("barL"))), "bar opens to the right with room: " + JSON.stringify(b));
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
  // 꾹 누르기 → 원형 메뉴, 바는 그대로
  await p.evaluate(() => { S.settings.petWalk = true; });
  await p.mouse.move(cv.x, cv.y); await p.mouse.down();
  await p.mouse.move(cv.x + 3, cv.y - 3);
  check(await p.evaluate(() => !Wheel.open), "tiny wobble while pressing does not open the menu");
  await p.mouse.move(cv.x + 6, cv.y - 9);
  check(await p.evaluate(() => S.mode === "bar" && Wheel.open), "moving 8px+ while pressing opens the fan menu at once");
  const labels = await p.evaluate(() => Wheel.items.map((i) => i.label));
  check(JSON.stringify(labels) === JSON.stringify(["설정", "새 채팅", "지금 화면 캡처", "할 일", "숨기 (30분)", "가만히 있기"]), "menu items: " + labels);
  b = await p.evaluate(() => window.__bounds());
  check(b.height >= await p.evaluate(() => Wheel.needH()) && b.y + b.height === 1040, "window fits the fan: " + JSON.stringify(b));
  await p.setViewportSize({ width: b.width, height: b.height });
  await p.waitForTimeout(150);
  await p.screenshot({ path: OUT + "/p3-wheel.png" });
  check(await fanInside(), "bar on the right: fan stays inside the window");
  const overBar = await p.evaluate(() => { const c = document.querySelector("#chatScroll").getBoundingClientRect(), k = document.querySelector(".inrow").getBoundingClientRect(); const L = Math.min(c.width ? c.left : 1e9, k.left); return [...document.querySelectorAll("#wheel .seg")].filter((s) => s.getBoundingClientRect().right > L + 1).length; });
  check(overBar === 0, "with room, the fan opens away from the chat bar (covers none of it)");
  const slot = (i) => p.evaluate((i) => { const g = document.querySelector(`#wheel .ico[data-i="${i}"]`).getBoundingClientRect(); return { x: g.x + g.width / 2, y: g.y + g.height / 2 }; }, i);
  // 끌어서 '가만히 있기'에 놓기
  await p.evaluate(() => { S.settings.petWalk = true; });
  let sp = await slot(5);
  await p.mouse.move(sp.x, sp.y, { steps: 4 });
  check((await p.textContent("#wheel .lab")) === "가만히 있기" && (await p.$$("#wheel .seg.hot")).length === 1, "hover highlights slot + shows its name");
  await p.screenshot({ path: OUT + "/p4-wheel-hover.png" });
  await p.mouse.up();
  await p.waitForTimeout(200);
  check(await p.evaluate(() => !Wheel.open && S.settings.petWalk === false && S.mode === "bar"), "drag-release on 가만히 있기 picks it");
  // 꾹 눌렀다가 그냥 놓으면 메뉴가 남고, 눌러서 고르기: 지금 화면 캡처 (대화 유지)
  const nMsg = await p.$$eval(".msg", (x) => x.length);
  b = await p.evaluate(() => window.__bounds()); await p.setViewportSize({ width: b.width, height: b.height });
  const cv1 = await p.evaluate(() => { const r = document.querySelector("#petCv").getBoundingClientRect(); return { x: r.x + 36, y: r.y + 50 }; });
  await p.mouse.move(cv1.x, cv1.y); await p.mouse.down(); await p.mouse.move(cv1.x, cv1.y - 14); await p.mouse.up();
  await p.waitForTimeout(150);
  check(await p.evaluate(() => !Wheel.open && S.mode === "bar"), "release without choosing closes the menu (bar stays)");
  await p.mouse.move(cv1.x, cv1.y); await p.mouse.down(); await p.waitForTimeout(700);
  check(await p.evaluate(() => Wheel.open), "holding still 0.6s also opens it");
  await p.mouse.up(); await p.waitForTimeout(100);
  check(await p.evaluate(() => !Wheel.open && S.mode === "bar"), "…and releasing there closes it");
  await p.evaluate(() => Pet.barMenu());
  b = await p.evaluate(() => window.__bounds()); await p.setViewportSize({ width: b.width, height: b.height }); await p.waitForTimeout(100);
  sp = await slot(2);
  await p.mouse.click(sp.x, sp.y);
  await p.waitForSelector("#attach img", { state: "attached", timeout: 8000 });
  check(await p.evaluate(() => S.mode === "bar" && !Wheel.open), "click on 화면 캡처 captures, bar stays");
  check((await p.$$eval(".msg", (x) => x.length)) === nMsg, "conversation kept after capture");
  check(await p.evaluate(() => window.__log.includes("shot-keys") && !window.__log.includes("screenclip")), "captured the full screen directly (no snipping overlay)");
  await p.evaluate(() => { S.pendingImage = null; renderAttach(); });
  // Esc는 메뉴만 닫음
  await p.evaluate(() => Pet.barMenu());
  await p.keyboard.press("Escape");
  check(await p.evaluate(() => !Wheel.open && S.mode === "bar"), "Esc closes only the wheel");
  // 새 채팅
  await p.evaluate(() => { Pet.barMenu(); const it = Wheel.items[1]; Wheel.close(); it.run(); });
  await p.waitForTimeout(200);
  check(await p.evaluate(() => S.mode === "bar" && document.querySelectorAll(".msg").length === 0 && S.chat.messages.length === 0), "새 채팅 clears the bar conversation");
  // 짧게 누르기 → 닫힘
  b = await p.evaluate(() => window.__bounds());
  await p.setViewportSize({ width: b.width, height: b.height });
  const cv2 = await p.evaluate(() => { const r = document.querySelector("#petCv").getBoundingClientRect(); return { x: r.x + 36, y: r.y + 50 }; });
  await p.mouse.move(cv2.x, cv2.y); await p.mouse.down(); await p.waitForTimeout(120); await p.mouse.up();
  await p.waitForFunction(() => S.mode === "pet", null, { timeout: 2000 }).catch(() => {});
  check(await p.evaluate(() => S.mode === "pet"), "short press closes the bar");
  // 설정
  await p.evaluate(() => Pet.click()); await p.waitForFunction(() => S.mode === "bar" && !Pet.opening);
  await p.evaluate(() => { Pet.barMenu(); const it = Wheel.items[0]; Wheel.close(); it.run(); });
  await p.waitForFunction(() => S.mode === "panel" && S.view === "set");
  check(true, "설정 opens settings panel");
  await p.click("#hideBtn"); await p.waitForFunction(() => S.mode === "pet");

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
