const { chromium } = require("/opt/node22/lib/node_modules/playwright");
const fs = require("fs");
(async () => {
  const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  const pp = await browser.newPage({ viewport: { width: 72, height: 78 } });
  await pp.addInitScript("window.__preset = true; window.__sbDelay = 120;" + fs.readFileSync(require("path").join(__dirname, "mock.js"), "utf8"));
  await pp.goto("file://" + require("path").resolve(__dirname, process.env.APP || "../index.html"));
  await pp.waitForFunction(() => document.documentElement.classList.contains("pet"));
  await pp.evaluate(() => { Pet.hush(); S.settings.petWalk = true; Pet.set("walk", 60000); });
  await pp.waitForTimeout(500);
  await pp.click("#petCv");
  await pp.waitForTimeout(1200);
  const b = await pp.evaluate(() => window.__bounds());
  console.log(b.width === 540 + (await pp.evaluate(() => Pet.pad)) ? "PASS bar survives in-flight walk moves" : "FAIL " + JSON.stringify(b));
  console.log((await pp.evaluate(() => Dbg.lines)).join("\n"));
  await browser.close();
})();
