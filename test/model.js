// 설정: 모델 지정·생각 깊이·실제로 쓴 모델 표시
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
async function ask(p, t) { const n = await p.$$eval(".msg.bot", (x) => x.length); await p.fill("#input", t); await p.press("#input", "Enter"); await p.waitForFunction((n) => document.querySelectorAll(".msg.bot").length > n, n); await idle(p); }

(async () => {
  const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  const ctx = await browser.newContext({ viewport: { width: 460, height: 900 }, locale: "ko-KR", timezoneId: "Asia/Seoul" });
  const p = await ctx.newPage();
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.addInitScript(MOCK);
  await p.goto(PAGE);
  await p.click("text=권한 허용하기");
  await p.waitForFunction(() => window.__tray);
  await ask(p, "안녕");
  let o = await p.evaluate(() => window.__lastSample.opts);
  check(!o.model && !o.effort && o.modelTier === "default", "default: tier only");
  await p.click("#tabs >> text=설정");
  check((await p.textContent("#setScroll")).includes("실제로 쓴 모델") && (await p.textContent("#setScroll")).includes("Claude Sonnet 5.5"), "applied model shown after a reply");
  await p.selectOption("#modelSel", "claude-opus-5-5");
  await p.waitForFunction(() => S.settings.model === "claude-opus-5-5");
  await p.click("#setScroll .seg button:text-is('높게')");
  await p.waitForTimeout(400);
  const st = await p.evaluate(() => JSON.parse(window.__files.get("C:/Users/tester/Documents/companion/settings.json")));
  check(st.model === "claude-opus-5-5" && st.effort === "high", "model + effort saved");
  await p.click("#tabs >> text=대화");
  await ask(p, "안녕 다시");
  o = await p.evaluate(() => window.__lastSample.opts);
  check(o.model === "claude-opus-5-5" && o.effort === "high" && o.modelTier === "default", "sample gets model, effort and tier fallback");
  await p.click("#tabs >> text=설정");
  check((await p.textContent("#setScroll")).includes("Claude Opus 5.5") && !(await p.textContent("#setScroll")).includes("대신)"), "applied = asked");
  await p.screenshot({ path: OUT + "/m1-model.png", fullPage: true });
  // 못 쓰는 모델 → 등급으로 대체된 것 표시
  await p.selectOption("#modelSel", "claude-fable-5-2");
  await p.click("#tabs >> text=대화");
  await ask(p, "또 안녕");
  await p.click("#tabs >> text=설정");
  check((await p.textContent("#setScroll")).includes("지정한 Claude Fable 5.2 대신"), "fallback is shown");
  // 자동으로 돌리면 model/effort 안 보냄
  await p.selectOption("#modelSel", "");
  await p.click("#tabs >> text=대화");
  await ask(p, "마지막");
  o = await p.evaluate(() => window.__lastSample.opts);
  check(!o.model && !o.effort, "auto sends no model/effort");
  check(errors.length === 0, "no page errors: " + errors.join(" | "));
  await browser.close();
  console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
