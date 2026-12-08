// v27.2: 내려앉는 동작이 다 끝나기 전에도 새를 누르면 채팅 바가 열린다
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
  await p.addInitScript("window.__preset = true; window.__bird = true; window.__overlay = true; window.__minH = 302; window.__minW = 136; window.__clampTop = true;" + MOCK);
  await p.goto(PAGE);
  await p.waitForFunction(() => document.documentElement.classList.contains("pet") && BIRD_IMG.complete);
  await p.evaluate(() => { S.settings.petWalk = false; S.settings.petTalk = false; });
  await p.waitForTimeout(1000);
  // 지금 그려진 새 그림(가지 제외) 상자 한가운데 (페이지 좌표)
  const birdPoint = () => p.evaluate(() => {
    const b = Bird.birdRect, cv = document.querySelector("#petCv"), r = cv.getBoundingClientRect(), sx = r.width / cv.width;
    return b ? { x: r.left + (b[0] + b[2] / 2) * sx, y: r.top + (b[1] + b[3] / 2) * sx } : null;
  });
  for (const [name, to] of [["ground", "Bird.groundSpot(1000)"], ["branch", 'Bird.pickBranch("R")']]) {
    await p.evaluate(() => { Pet.hush(); Pet.set("idle", 6e5); Pet.perch = null; Pet.x = 900; Pet.y = Pet.ground; Pet.dir = 1; return Pet.sync(true); });
    await p.waitForTimeout(200);
    await p.evaluate("Bird.flyTo(" + to + ")");
    // 처음엔(멀리 날 때) 눌러도 그냥 지나감
    await p.waitForFunction(() => Pet.fl && Pet.fl.t0 && Pet.fl.k > 4);
    // 남은 시간이 0.9초보다 많을 때는 아직 누를 수 없음
    const early = await p.evaluate(() => { const fl = Pet.fl; return (fl.out.length - fl.k) * 25 > 900 ? !Bird.landingSoon() : true; });
    // 내려앉기 0.5초 전쯤 누르기
    await p.waitForFunction(() => Pet.fl && (Pet.fl.out.length - Pet.fl.k) * 25 <= 500, null, { timeout: 8000 });
    const pt = await birdPoint();
    const still = await p.evaluate(() => !!Pet.fl);
    await p.mouse.click(pt.x, pt.y);
    await p.waitForTimeout(400);
    const st = await p.evaluate(() => ({ mode: S.mode, fl: !!Pet.fl }));
    check(early && still && st.mode === "bar" && !st.fl, name + ": clicking the bird while it is still landing opens the chat bar " + JSON.stringify({ early, still, ...st }));
    await p.evaluate(() => closeUI()); await p.waitForFunction(() => S.mode === "pet"); await p.waitForTimeout(300);
  }
  // 막 날아오른 새는 눌리지 않음 (눌러도 순간이동하지 않게)
  await p.evaluate(() => { Pet.perch = null; Pet.x = 300; Pet.y = Pet.ground; return Pet.sync(true); });
  await p.evaluate(() => Bird.flyTo(Bird.groundSpot(1200)));
  await p.waitForFunction(() => Pet.fl && Pet.fl.t0 && Pet.fl.k > 6);
  const hitEarly = await p.evaluate(() => { const cv = document.querySelector("#petCv"), d = cv.getContext("2d").getImageData(0, 0, cv.width, cv.height).data; for (let i = 3; i < d.length; i += 4) if (d[i] > 200) { const k = (i - 3) / 4, x = k % cv.width, y = Math.floor(k / cv.width); return Bird.hit(x / Bird.m().sf, y / Bird.m().sf - (Pet.offY || 0)); } return null; });
  check(hitEarly === false, "right after take-off the bird is not clickable (no jump to the landing spot)");
  // 공중에 놓으면 놓은 자리 거의 바로 아래 바닥으로 (옆으로 많이 가지 않음)
  for (const [x0, y0, d] of [[900, 300, 1], [900, 700, -1], [500, 500, 1]]) {
    const r = await p.evaluate(([x0, y0, d]) => { Pet.fl = null; Pet.state = "held"; Pet.perch = null; Pet.x = x0; Pet.y = y0; Pet.dir = d; Pet.sync(true); const f = Bird.feet(); Bird.drop(); return f.x; }, [x0, y0, d]);
    await p.waitForFunction(() => !Pet.fl, null, { timeout: 6000 });
    const f = await p.evaluate(() => ({ x: Bird.feet().x, y: Bird.feet().y }));
    check(Math.abs(f.x - r) <= 30 && f.y === 1040, "dropped at x " + Math.round(r) + " (dir " + d + ", y " + y0 + "): lands at x " + Math.round(f.x) + " on the taskbar");
  }
  check(errors.length === 0, "no page errors " + errors.slice(0, 3).join(" | "));
  await browser.close();
  console.log(failures ? failures + " FAILED" : "ALL OK");
  process.exit(failures ? 1 : 0);
})();
