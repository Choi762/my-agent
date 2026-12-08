// 켠 직후 캐릭터가 작업 표시줄에 묻히지 않는지: Windows가 창을 요청보다 아래에 놓을 때, 켠 직후 화면 정보가 늦게 잡힐 때
const { chromium } = require("/opt/node22/lib/node_modules/playwright");
const fs = require("fs");
const path = require("path");
const DIR = __dirname;
const PAGE = "file://" + path.resolve(DIR, process.env.APP || "../index.html");
const MOCK = fs.readFileSync(path.join(DIR, "mock.js"), "utf8");
let failures = 0;
const check = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) failures++; };

async function open(browser, pre) {
  const ctx = await browser.newContext({ viewport: { width: 136, height: 302 }, locale: "ko-KR", timezoneId: "Asia/Seoul" });
  const p = await ctx.newPage();
  const errors = []; p.on("pageerror", (e) => errors.push(e.message));
  await p.addInitScript("window.__preset = true; window.__minH = 302; window.__minW = 136;" + pre + MOCK);
  await p.goto(PAGE);
  await p.waitForFunction(() => document.documentElement.classList.contains("pet"));
  await p.evaluate(() => { S.settings.petWalk = false; S.settings.petTalk = false; });
  p.errors = errors;
  return p;
}
const feet = (p) => p.evaluate(() => { const b = window.__bounds(); return b.y + parseFloat(document.querySelector("#petCv").style.top) + 78; });

(async () => {
  const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });

  // 1) Windows가 창을 30px 아래에 놓음 → 캐릭터 그림을 위로 당겨 발이 작업 표시줄(1040) 위에
  let p = await open(browser, "window.__shiftY = 30;");
  await p.waitForTimeout(1500);
  check(Math.abs((await feet(p)) - 1040) <= 1, "window placed 30px low: feet still on the taskbar (" + (await feet(p)) + ")");
  check((await p.evaluate(() => Dbg.lines.join("\n"))).includes("pet offset 30"), "offset logged to debug.log");
  check(p.errors.length === 0, "no page errors: " + p.errors.join(" | "));
  await p.context().close();

  // 2) 켠 직후 작업 영역이 화면 전체(1080)로 잡혔다가 나중에 1040으로 → 몇 초 안에 다시 맞춤
  p = await open(browser, "window.__workH = 1080;");
  await p.waitForTimeout(800);
  check(Math.abs((await feet(p)) - 1080) <= 1, "startup with wrong work area (feet at 1080, behind the taskbar)");
  await p.evaluate(() => { window.__workH = 1040; });
  await p.waitForTimeout(2600);
  check(Math.abs((await feet(p)) - 1040) <= 1, "re-checks the screen after start and stands on the taskbar (" + (await feet(p)) + ")");
  check((await p.evaluate(() => Dbg.lines.join("\n"))).match(/area .*"height":1040/), "area change logged");
  await p.context().close();

  // 3) 정상: 오프셋 없음
  p = await open(browser, "");
  await p.waitForTimeout(1500);
  check(Math.abs((await feet(p)) - 1040) <= 1 && !(await p.evaluate(() => Pet.offY)), "normal start: feet on the taskbar, no offset");
  await p.context().close();

  // 4) 앱 창이 125%로 확대된 상태 (dpr 1.25, 화면 배율 1): 캐릭터가 창 아래로 밀려 머리만 보이고 클릭이 안 되던 문제
  {
    const Z = 1.25;
    const ctx = await browser.newContext({ viewport: { width: Math.round(136 / Z), height: Math.round(302 / Z) }, deviceScaleFactor: Z, locale: "ko-KR", timezoneId: "Asia/Seoul" });
    const q = await ctx.newPage();
    const errs = []; q.on("pageerror", (e) => errs.push(e.message));
    await q.addInitScript("window.__preset = true; window.__minH = 302; window.__minW = 136;" + MOCK);
    await q.goto(PAGE);
    await q.waitForFunction(() => document.documentElement.classList.contains("pet"));
    await q.evaluate(() => { S.settings.petWalk = false; S.settings.petTalk = false; Pet.hush(); Pet.set("idle", 600000); });
    await q.waitForTimeout(1200);
    const fitView = async () => { const b = await q.evaluate(() => window.__bounds()); await q.setViewportSize({ width: Math.round(b.width / Z), height: Math.round(b.height / Z) }); await q.waitForTimeout(120); return b; };
    let b = await fitView();
    check(await q.evaluate(() => ZF === 1.25 && document.documentElement.style.zoom === "0.8"), "zoom 125% detected and countered");
    // 화면(DIP)에서 본 캐릭터 아래 끝 = 창 위치 + 페이지 좌표 x 확대 비율
    const vis = await q.evaluate((Z) => { const b = window.__bounds(), r = document.querySelector("#petCv").getBoundingClientRect(); return { top: b.y + r.top * Z, bottom: b.y + r.bottom * Z, h: r.height * Z, inView: r.bottom <= innerHeight + 0.5 }; }, Z);
    check(Math.abs(vis.bottom - 1040) <= 1.5 && Math.abs(vis.h - 78) <= 1 && vis.inView, "whole character visible, feet on the taskbar: " + JSON.stringify(vis));
    // 캐릭터 가운데를 가리키면 클릭을 받는다
    await q.evaluate((Z) => { const b = window.__bounds(), r = document.querySelector("#petCv").getBoundingClientRect(); window.__cursor = { x: b.x + (r.left + r.width / 2) * Z, y: b.y + (r.top + r.height * 0.6) * Z }; }, Z);
    await q.waitForTimeout(300);
    check((await q.evaluate(() => window.__ignore)) === false, "character is clickable at 125%");
    // 채팅 바도 창 안에
    await q.evaluate(() => Pet.click()); await q.waitForFunction(() => S.mode === "bar" && !Pet.opening); await q.waitForTimeout(300);
    b = await fitView();
    const bar = await q.evaluate(() => { const r = document.querySelector(".inrow").getBoundingClientRect(), c = document.querySelector("#petCv").getBoundingClientRect(); return { inrowBottom: r.bottom, petBottom: c.bottom, ih: innerHeight }; });
    check(bar.inrowBottom <= bar.ih + 0.5 && Math.abs(bar.petBottom - bar.ih) <= 1, "chat bar and character fit in the window at 125%: " + JSON.stringify(bar));
    check(errs.length === 0, "no page errors at 125%: " + errs.join(" | "));
    await ctx.close();
  }

  await browser.close();
  console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
  process.exit(failures ? 1 : 0);
})();
