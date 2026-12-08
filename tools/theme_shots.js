// 테마 시안용 스크린샷: node tools/theme_shots.js [테마들] → OUT 폴더에 장면별 PNG
// 새·말풍선·채팅 바·부채꼴 메뉴(화면 전체 창), 큰 창(대화·설정·세션)
const { chromium } = require("/opt/node22/lib/node_modules/playwright");
const fs = require("fs"), path = require("path");
const ROOT = path.resolve(__dirname, "..");
const PAGE = "file://" + path.resolve(ROOT, process.env.APP || "index.html");
const MOCK = fs.readFileSync(path.join(ROOT, "test/mock.js"), "utf8");
const OUT = process.env.OUT || "/tmp/theme-shots"; fs.mkdirSync(OUT, { recursive: true });
const THEMES = process.argv.slice(2).length ? process.argv.slice(2) : ["(now)"];
const LITE = !!process.env.LITE;
const WALL = "html,body{background:linear-gradient(160deg,#4d6f8f 0%,#86a7b8 45%,#c9b79a 100%)!important}";
const ANSWER = "내일은 일정이 두 개 있어요.\n\n- **10:00** 채널 B 대본 회의\n- **15:30** 치과 예약\n\n오후에 비는 시간에 쇼츠 A 자막을 마무리하면 좋겠어요. `할 일`에 넣어 둘까요?";
const hook = `window.__sampleHook = async (last, { say }) => { await new Promise(r => setTimeout(r, 30)); return say(${JSON.stringify(ANSWER)}); };`;
(async () => {
  const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  for (const th of THEMES) {
    const setTheme = th === "(now)" ? "" : `S.settings.theme = ${JSON.stringify(th)}; S.settings.lite = ${LITE}; Theme.apply();`;
    const tag = th === "(now)" ? "now" : th + (LITE ? "-lite" : "");
    // 1) 화면 전체 창: 새·말풍선·바·메뉴
    const ctx = await browser.newContext({ viewport: { width: 1920, height: 1040 }, locale: "ko-KR", timezoneId: "Asia/Seoul", deviceScaleFactor: 1 });
    const p = await ctx.newPage(); const errs = []; p.on("pageerror", (e) => errs.push(e.message));
    await p.addInitScript("window.__fx = true; window.__preset = true; window.__bird = true; window.__overlay = true; window.__minH = 302; window.__minW = 136; window.__clampTop = true;" + MOCK + hook);
    await p.goto(PAGE);
    await p.waitForFunction(() => document.documentElement.classList.contains("pet") && BIRD_IMG.complete);
    await p.addStyleTag({ content: WALL });
    await p.evaluate(setTheme + "S.settings.petWalk = false; S.settings.petTalk = false;");
    await p.waitForTimeout(1200);
    await p.evaluate(() => { Pet.hush(); Pet.set("idle", 600000); Pet.perch = null; Pet.x = 860; Pet.y = Pet.ground; Pet.dir = 1; return Pet.sync(true); });
    await p.waitForTimeout(200);
    await p.evaluate(() => Pet.say("오늘 할 일이 2개 남았어요. 3시에 치과 예약 잊지 마세요!", 60000)); await p.waitForTimeout(1600);
    await p.screenshot({ path: `${OUT}/${tag}-1-bubble.png`, clip: { x: 640, y: 760, width: 640, height: 280 } });
    await p.evaluate(() => { Pet.hush(); return Pet.click(); }); await p.waitForFunction(() => S.mode === "bar" && !Pet.opening); await p.waitForTimeout(300);
    await p.fill("#input", "내일 일정 알려줘"); await p.evaluate(() => send()); await p.waitForFunction(() => !S.busy, null, { timeout: 8000 }); await p.waitForTimeout(500);
    await p.screenshot({ path: `${OUT}/${tag}-2-bar.png`, clip: { x: 760, y: 560, width: 760, height: 480 } });
    await p.evaluate(() => Wheel.show(true)); await p.waitForTimeout(400);
    await p.screenshot({ path: `${OUT}/${tag}-3-menu.png`, clip: { x: 640, y: 560, width: 880, height: 480 } });
    await ctx.close();
    // 2) 큰 창
    const c2 = await browser.newContext({ viewport: { width: 460, height: 640 }, locale: "ko-KR", timezoneId: "Asia/Seoul", deviceScaleFactor: 1 });
    const q = await c2.newPage(); q.on("pageerror", (e) => errs.push(e.message));
    await q.addInitScript("window.__fx = true; window.__preset = true; window.__bird = true; window.__overlay = true;" + MOCK + hook);
    await q.goto(PAGE);
    await q.waitForFunction(() => document.documentElement.classList.contains("pet") && BIRD_IMG.complete);
    await q.addStyleTag({ content: WALL });
    await q.evaluate(setTheme + "S.settings.petWalk = false; S.settings.petTalk = false;");
    await q.evaluate(() => Pet.toPanel("chat")); await q.waitForTimeout(300);
    await q.fill("#input", "내일 일정 알려줘"); await q.evaluate(() => send()); await q.waitForFunction(() => !S.busy, null, { timeout: 8000 }); await q.waitForTimeout(400);
    await q.screenshot({ path: `${OUT}/${tag}-4-chat.png` });
    await q.evaluate(() => switchView("set")); await q.waitForTimeout(300);
    await q.screenshot({ path: `${OUT}/${tag}-5-settings.png` });
    await q.evaluate(() => switchView("ses")); await q.waitForTimeout(600);
    await q.screenshot({ path: `${OUT}/${tag}-6-sessions.png` });
    await q.evaluate(() => switchView("todo")); await q.waitForTimeout(300);
    await q.screenshot({ path: `${OUT}/${tag}-7-todo.png` });
    await c2.close();
    console.log(tag, errs.length ? "ERR " + errs.slice(0, 3).join(" | ") : "ok");
  }
  await browser.close();
})();
