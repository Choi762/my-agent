// v26.1: 투명 창 배경이 정말 투명한지 (테마의 color-scheme 때문에 창 전체가 칠해지던 버그)
const { chromium } = require("/opt/node22/lib/node_modules/playwright");
const fs = require("fs"), path = require("path");
const PAGE = "file://" + path.resolve(__dirname, process.env.APP || "../index.html");
const MOCK = fs.readFileSync(path.join(__dirname, "mock.js"), "utf8");
let failures = 0;
const check = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) failures++; };
(async () => {
  const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const p = await ctx.newPage(); const errors = []; p.on("pageerror", (e) => errors.push(e.message));
  await p.addInitScript("window.__preset = true; window.__bird = true; window.__overlay = true;" + MOCK);
  await p.goto(PAGE);
  await p.waitForFunction(() => document.documentElement.classList.contains("pet") && BIRD_IMG.complete);
  await p.evaluate(() => { S.settings.petWalk = false; S.settings.petTalk = false; Pet.hush(); });
  await p.waitForTimeout(500);
  // PNG 한 점의 알파: 1x1 PNG를 브라우저에서 읽는다
  const alpha = async (x, y) => {
    const b64 = (await p.screenshot({ omitBackground: true, clip: { x, y, width: 4, height: 4 } })).toString("base64");
    const q = await ctx.newPage();
    const a = await q.evaluate(async (src) => { const im = new Image(); im.src = "data:image/png;base64," + src; await im.decode(); const c = document.createElement("canvas"); c.width = 4; c.height = 4; const g = c.getContext("2d"); g.drawImage(im, 0, 0); return g.getImageData(1, 1, 1, 1).data[3]; }, b64);
    await q.close(); return a;
  };
  for (const id of await p.evaluate(() => THEMES.map((t) => t.id))) {
    await p.evaluate((id) => Theme.set(id), id); await p.waitForTimeout(80);
    check((await alpha(300, 200)) === 0, "theme " + id + ": empty screen is see-through in pet mode");
    const cs = await p.evaluate(() => [getComputedStyle(document.documentElement).colorScheme, getComputedStyle(document.body).colorScheme]);
    check(cs[0] === "normal", "theme " + id + ": no color-scheme on the root (it paints the transparent window) " + cs.join(","));
  }
  await p.evaluate(() => Theme.set("night"));
  await p.evaluate(() => Pet.click()); await p.waitForFunction(() => S.mode === "bar" && !Pet.opening); await p.waitForTimeout(300);
  for (const id of ["night", "day", "glass", "neon", "pop", "sakura"]) {
    await p.evaluate((id) => Theme.set(id), id); await p.waitForTimeout(80);
    check((await alpha(300, 200)) === 0, "theme " + id + ": empty screen is see-through with the chat bar open");
  }
  check(errors.length === 0, "no page errors " + errors.slice(0, 3).join(" | "));
  await browser.close();
  console.log(failures ? failures + " FAILED" : "ALL OK");
  process.exit(failures ? 1 : 0);
})();
