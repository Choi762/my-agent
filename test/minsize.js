// Real Windows forces the window to at least ~302 tall. Check pet, bubble and bar stay on the taskbar.
const { chromium } = require("/opt/node22/lib/node_modules/playwright");
const fs = require("fs");
let fails = 0;
const check = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
(async () => {
  const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  const pp = await browser.newPage({ viewport: { width: 250, height: 302 } });
  await pp.addInitScript("window.__preset = true; window.__minH = 302; window.__minW = 136;" + fs.readFileSync(require("path").join(__dirname, "mock.js"), "utf8"));
  await pp.goto("file://" + require("path").resolve(__dirname, process.env.APP || "../index.html"));
  await pp.waitForFunction(() => document.documentElement.classList.contains("pet"));
  const fit = async () => { const b = await pp.evaluate(() => window.__bounds()); await pp.setViewportSize({ width: b.width, height: b.height }); return b; };
  await pp.waitForTimeout(1400);   // 켠 직후 인사 말풍선이 뜬 뒤에 닫는다
  await pp.evaluate(() => { Pet.hush(); S.settings.petWalk = false; Pet.set("idle", 60000); });
  await pp.waitForTimeout(800);
  let b = await fit();
  await pp.waitForTimeout(200);
  check(b.y + b.height === 1040, "pet window bottom on taskbar: " + JSON.stringify(b));
  const winMin = await pp.evaluate(() => S.settings.winMin);
  check(winMin && winMin.h === 302 && winMin.w === 136, "minimum learned " + JSON.stringify(winMin));
  const cv = await pp.evaluate(() => { const r = document.querySelector("#petCv").getBoundingClientRect(); return { bottom: r.bottom, left: r.left, w: r.width }; });
  check(Math.abs(cv.bottom - b.height) <= 2, "pet drawn at window bottom: " + JSON.stringify(cv));
  await pp.screenshot({ path: "shots/min-01-pet.png" });

  // click-through: cursor over empty top area -> ignore, over pet -> solid
  await pp.evaluate((b) => { window.__cursor = { x: b.x + 5, y: b.y + 5 }; }, b);
  await pp.waitForTimeout(300);
  check((await pp.evaluate(() => window.__ignore)) === true, "transparent area passes clicks through");
  await pp.evaluate(({ b, cv }) => { window.__cursor = { x: b.x + cv.left + cv.w / 2, y: b.y + b.height - 30 }; }, { b, cv });
  await pp.waitForTimeout(300);
  check((await pp.evaluate(() => window.__ignore)) === false, "pet catches clicks");

  // bubble sits above the pet, inside window
  await pp.evaluate(() => Pet.say("안녕하세요! 테스트 말풍선이에요."));
  await pp.waitForTimeout(600);
  b = await fit(); await pp.waitForTimeout(200);
  const bub = await pp.evaluate(() => { const r = document.querySelector("#bubble").getBoundingClientRect(); const c = document.querySelector("#petCv").getBoundingClientRect(); return { top: r.top, bottom: r.bottom, petTop: c.top }; });
  check(bub.top >= 0 && bub.bottom <= bub.petTop + 4, "bubble above pet " + JSON.stringify(bub));
  check(b.y + b.height === 1040, "talk window bottom on taskbar " + JSON.stringify(b));
  await pp.screenshot({ path: "shots/min-02-bubble.png" });
  await pp.evaluate(() => Pet.hush());
  await pp.waitForTimeout(400);

  // click -> bar
  await pp.click("#petCv");
  await pp.waitForTimeout(1200);
  b = await fit(); await pp.waitForTimeout(300);
  check(b.width === 540 + (await pp.evaluate(() => Pet.pad)) && b.y + b.height === 1040, "bar window on taskbar (+ fan room) " + JSON.stringify(b));
  const comp = await pp.evaluate(() => { const r = document.querySelector("#composer").getBoundingClientRect(); return { bottom: r.bottom, vis: r.height > 0 }; });
  check(comp.vis && comp.bottom <= b.height + 1 && comp.bottom >= b.height - 20, "composer visible at bottom " + JSON.stringify(comp));
  check(await pp.evaluate(() => document.activeElement && document.activeElement.id === "input"), "input focused");
  await pp.screenshot({ path: "shots/min-03-bar.png" });

  // type and get answer: bar grows upward, stays on taskbar
  await pp.fill("#input", "안녕");
  await pp.press("#input", "Enter");
  await pp.waitForFunction(() => document.querySelectorAll(".msg.bot").length >= 1 && document.querySelector("#send").title === "보내기");
  await pp.waitForTimeout(600);
  b = await fit(); await pp.waitForTimeout(300);
  check(b.y + b.height === 1040 && b.height >= 302, "bar with answer on taskbar " + JSON.stringify(b));
  const msg = await pp.evaluate(() => { const r = document.querySelector(".msg.bot").getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; });
  check(msg.bottom > 0 && msg.top < b.height, "answer visible " + JSON.stringify(msg));
  await pp.screenshot({ path: "shots/min-04-answer.png" });

  // Esc -> back to pet on taskbar
  await pp.press("#input", "Escape");
  await pp.waitForTimeout(800);
  b = await fit();
  check(b.y + b.height === 1040 && b.width < 540, "back to pet " + JSON.stringify(b));
  // empty bar + click elsewhere -> collapses; blur right after opening is ignored
  await pp.click("#petCv"); await pp.waitForFunction(() => S.mode === "bar" && !Pet.opening && Pet.barAt > Date.now() - 300);
  await pp.evaluate(() => window.dispatchEvent(new Event("blur"))); await pp.waitForTimeout(400);
  check(await pp.evaluate(() => S.mode === "bar"), "blur while just opened ignored");
  await pp.evaluate(() => { Pet.barAt = Date.now() - 2000; window.dispatchEvent(new Event("blur")); }); await pp.waitForTimeout(900);
  check(await pp.evaluate(() => S.mode === "pet"), "empty bar collapses on outside click");
  console.log((await pp.evaluate(() => Dbg.lines)).slice(-15).join("\n"));
  await browser.close();
  console.log(fails ? `${fails} FAILED` : "ALL PASS");
})();
