// v26 테마·이펙트·저사양 모드
const { chromium } = require("/opt/node22/lib/node_modules/playwright");
const fs = require("fs"), path = require("path");
const PAGE = "file://" + path.resolve(__dirname, process.env.APP || "../index.html");
const MOCK = fs.readFileSync(path.join(__dirname, "mock.js"), "utf8");
let failures = 0;
const check = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) failures++; };
(async () => {
  const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1040 } });
  const p = await ctx.newPage(); const errors = []; p.on("pageerror", (e) => errors.push(e.message));
  await p.addInitScript("window.__fx = true; window.__preset = true; window.__bird = true; window.__overlay = true;" + MOCK);
  await p.goto(PAGE);
  await p.waitForFunction(() => document.documentElement.classList.contains("pet") && BIRD_IMG.complete);
  await p.evaluate(() => { S.settings.petWalk = false; S.settings.petTalk = false; });
  await p.waitForTimeout(800);
  const r0 = await p.evaluate(() => ({ th: document.documentElement.getAttribute("data-theme"), fxa: document.documentElement.classList.contains("fxa"), n: THEMES.length, def: S.settings.theme }));
  check(r0.th === null && r0.def === "night" && r0.fxa, "default: night theme, effects on " + JSON.stringify(r0));
  check(r0.n >= 13 && new Set(await p.evaluate(() => THEMES.map((t) => t.id))).size === r0.n, "13+ themes with unique ids");
  // 테마마다 바꿔 보기: 배경색이 실제로 바뀌고, 효과 클래스가 붙음
  const seen = new Set();
  for (const id of await p.evaluate(() => THEMES.map((t) => t.id))) {
    const r = await p.evaluate((id) => { Theme.set(id); const cs = getComputedStyle(document.documentElement); return { bg: cs.getPropertyValue("--bg").trim(), cls: document.documentElement.className, th: document.documentElement.getAttribute("data-theme") }; }, id);
    seen.add(r.bg);
    const flags = await p.evaluate(() => Theme.cur().flags || []);
    check((id === "night" ? r.th === null : r.th === id) && flags.every((f) => r.cls.includes(f === "surf" ? "surf" : "fx-" + f)), "theme " + id + " applied " + JSON.stringify(r));
  }
  check(seen.size >= 12, "themes have distinct backgrounds (" + seen.size + ")");
  // 설정 화면: 카드가 테마 수만큼, 누르면 바뀌고 저장
  await p.evaluate(() => { Theme.set("night"); return Pet.toPanel("set"); }); await p.waitForTimeout(300);
  const cards = await p.$$("#themes .th");
  check(cards.length === (await p.evaluate(() => THEMES.length)), "settings shows a card per theme");
  await p.click('#themes .th[data-theme="neon"]'); await p.waitForTimeout(500);
  const saved = await p.evaluate(() => JSON.parse(window.__files.get("C:/Users/tester/Documents/companion/settings.json") || "{}").theme);
  check((await p.evaluate(() => document.documentElement.getAttribute("data-theme"))) === "neon" && saved === "neon", "clicking a card applies and saves the theme (" + saved + ")");
  await p.evaluate(() => Pet.toPet()); await p.waitForTimeout(300);
  // 이펙트: 착지 먼지, 말풍선 반짝임
  await p.evaluate(() => { Theme.set("forest"); Pet.hush(); Pet.set("idle", 600000); Pet.perch = null; Pet.x = 900; Pet.y = Pet.ground; return Pet.sync(true); });
  await p.evaluate(() => Bird.flyTo(Bird.groundSpot(300))); await p.waitForFunction(() => !Pet.fl, null, { timeout: 6000 });
  check((await p.evaluate(() => Bird.fx.filter((q) => q.kind === "dust").length)) > 0, "landing on the ground kicks up dust");
  await p.evaluate(() => Pet.say("알림", 3000, [["확인", () => {}]]));
  check((await p.evaluate(() => Bird.fx.filter((q) => q.kind === "spark").length)) > 0, "a notification bubble sparkles");
  await p.waitForTimeout(1800);
  const idle = await p.evaluate(async () => { Pet.hush(); Bird.fx.length = 0; Bird.ambAt = Date.now() + 1e9; await new Promise((r) => setTimeout(r, 300)); let n = 0, t = Bird.drawnT; for (let i = 0; i < 80; i++) { await new Promise((r) => setTimeout(r, 25)); if (Bird.drawnT !== t) { n++; t = Bird.drawnT; } } return n <= 4; });
  check(idle, "after the effects fade, the still bird stops redrawing (v25 kept)");
  // 키네틱 글자 (팝)
  await p.evaluate(() => { Theme.set("pop"); Pet.say("안녕하세요 반가워요", 3000); });
  check((await p.evaluate(() => document.querySelectorAll("#bubble .kc").length)) === 9, "pop theme: bubble letters are split for kinetic type");
  await p.evaluate(() => Pet.hush());
  // 저사양
  await p.evaluate(() => { S.settings.lite = true; Theme.apply(); });
  const lite = await p.evaluate(() => { const r = document.documentElement; return { lite: r.classList.contains("lite"), fxa: r.classList.contains("fxa"), surf: r.classList.contains("surf"), kin: /kin-/.test(r.className), fx: Theme.fxOn() }; });
  check(lite.lite && !lite.fxa && !lite.surf && !lite.kin && !lite.fx, "lite mode: effects, surfaces and kinetic text off " + JSON.stringify(lite));
  await p.evaluate(() => { Theme.set("glass"); });
  check(!(await p.evaluate(() => document.documentElement.classList.contains("surf"))), "lite mode keeps glass colours but no glass surface");
  await p.evaluate(() => { Pet.perch = null; Pet.x = 500; Pet.y = Pet.ground; return Pet.sync(true); });
  await p.evaluate(() => Bird.flyTo(Bird.groundSpot(300))); await p.waitForFunction(() => !Pet.fl, null, { timeout: 6000 });
  check((await p.evaluate(() => Bird.fx.length)) === 0, "lite mode: no particles on landing");
  const ticks = await p.evaluate(async () => { let n = 0; const o = Bird.tick; Bird.tick = function () { n++; return o.call(this); }; await new Promise((r) => setTimeout(r, 1000)); Bird.tick = o; return n; });
  check(ticks > 12 && ticks < 28, "lite mode: bird ticks about 20 times a second, not 40 (" + ticks + ")");
  await p.evaluate(() => { S.settings.lite = false; S.settings.fx = false; Theme.apply(); });
  check(!(await p.evaluate(() => Theme.fxOn())) && (await p.evaluate(() => document.documentElement.classList.contains("surf"))), "effects off (not lite): surfaces stay, particles off");
  check(errors.length === 0, "no page errors " + errors.slice(0, 3).join(" | "));
  await browser.close();
  console.log(failures ? failures + " FAILED" : "ALL OK");
  process.exit(failures ? 1 : 0);
})();
