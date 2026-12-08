// v27: 바닥 부채꼴 = 가지 위와 같은 크기, 넉넉한 고르기 범위, 새 누르면 바로 채팅 바, 바 열 때 새가 그대로
const { chromium } = require("/opt/node22/lib/node_modules/playwright");
const fs = require("fs"), path = require("path");
const PAGE = "file://" + path.resolve(__dirname, process.env.APP || "../index.html");
const MOCK = fs.readFileSync(path.join(__dirname, "mock.js"), "utf8");
let failures = 0;
const check = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) failures++; };
(async () => {
  const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  const ctx = await browser.newContext({ viewport: { width: 1536, height: 832 }, deviceScaleFactor: 1.25 });
  const p = await ctx.newPage(); const errors = []; p.on("pageerror", (e) => errors.push(e.message));
  await p.addInitScript("window.__preset = true; window.__bird = true; window.__overlay = true; window.__minH = 302; window.__minW = 136; window.__clampTop = true;" + MOCK);
  await p.goto(PAGE);
  await p.waitForFunction(() => document.documentElement.classList.contains("pet") && BIRD_IMG.complete);
  await p.evaluate(() => { S.settings.petWalk = false; S.settings.petTalk = false; });
  await p.waitForTimeout(1000);
  // 화면 사진에서 새(초록 몸) 범위, 물리 픽셀
  const birdBox = async () => {
    const b64 = (await p.screenshot({ omitBackground: true })).toString("base64");
    const q = await ctx.newPage();
    const r = await q.evaluate(async (src) => { const im = new Image(); im.src = "data:image/png;base64," + src; await im.decode(); const c = document.createElement("canvas"); c.width = im.width; c.height = im.height; const g = c.getContext("2d"); g.drawImage(im, 0, 0); const d = g.getImageData(0, 0, c.width, c.height).data; let l = 1e9, t = 1e9, rr = -1, bt = -1; for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) { const k = (y * c.width + x) * 4; if (d[k + 3] > 200 && d[k + 1] > d[k] + 30 && d[k + 1] > d[k + 2]) { l = Math.min(l, x); rr = Math.max(rr, x); t = Math.min(t, y); bt = Math.max(bt, y); } } return [l, t, rr, bt]; }, b64);
    await q.close(); return r;
  };
  const geo = () => p.evaluate(() => ({ R: Wheel.g.R, Ro: Wheel.g.Ro, r0: Wheel.g.r0 }));
  // 가지 위 크기
  await p.evaluate(() => { Pet.hush(); S.settings.branchMode = "fixed"; S.settings.branchR = 0.62; const b = Bird.branch("R"); Bird.setFeet(b.x, b.y, "R"); Pet.dir = -1; Pet.set("idle", 6e5); return Pet.sync(true); });
  await p.waitForTimeout(200);
  await p.evaluate(() => Pet.click()); await p.waitForFunction(() => S.mode === "bar" && !Pet.opening); await p.waitForTimeout(200);
  await p.evaluate(() => Wheel.show(true)); const gb = await geo();
  await p.evaluate(() => { Wheel.close(); return closeUI(); }); await p.waitForFunction(() => S.mode === "pet"); await p.waitForTimeout(300);
  // 바닥: 새가 바 반대쪽(왼쪽)을 보고 있어도 바를 열 때 돌아서거나 움직이지 않음
  await p.evaluate(() => { Pet.hush(); Pet.set("idle", 6e5); Pet.perch = null; Pet.x = 700.4; Pet.y = Pet.ground; Pet.dir = -1; return Pet.sync(true); });
  await p.waitForTimeout(300);
  const b0 = await birdBox();
  const t0 = Date.now();
  await p.evaluate(() => Pet.click()); await p.waitForFunction(() => S.mode === "bar");
  const dt = Date.now() - t0;
  await p.waitForFunction(() => !Pet.opening); await p.waitForTimeout(250);
  const b1 = await birdBox();
  check(dt < 140, "clicking the bird switches to the chat bar right away (" + dt + "ms)");
  check(JSON.stringify(b0) === JSON.stringify(b1), "chat bar opens: the bird keeps its exact pixels and direction " + JSON.stringify([b0, b1]));
  await p.evaluate(() => Wheel.show(true)); const gg = await geo();
  check(gg.R === gb.R && gg.Ro === gb.Ro && gg.r0 === gb.r0, "ground fan has the same size as on a branch " + JSON.stringify([gg, gb]));
  // 칸이 화면 안, 입력칸을 덮지 않음
  const lay = await p.evaluate(() => {
    const segs = [...document.querySelectorAll("#wheel .seg")], inrow = document.querySelector("#composer .inrow").getBoundingClientRect();
    let off = 0, over = 0;
    for (const s of segs) { const L = s.getTotalLength(); for (let k = 0; k <= 60; k++) { const sv = s.ownerSVGElement, pt = s.getPointAtLength(L * k / 60), r = sv.getBoundingClientRect(), sc = r.width / sv.viewBox.baseVal.width, x = r.left + pt.x * sc, y = r.top + pt.y * sc; if (x < 0 || x > innerWidth || y < 0 || y > innerHeight + 1) off++; if (x > inrow.left + 1 && x < inrow.right - 1 && y > inrow.top + 1 && y < inrow.bottom - 1) over++; } }
    return { off, over };
  });
  check(lay.off === 0 && lay.over === 0, "ground fan stays on screen and off the input row " + JSON.stringify(lay));
  // 넉넉한 고르기: 칸 바깥 100px, 고리 안쪽 빈 곳에서도 그 칸
  const pick = await p.evaluate(() => {
    const g = Wheel.g, b = document.querySelector("#wheel").getBoundingClientRect(), cx = zx(b.left) + g.x, cy = zx(b.bottom) - g.fromBottom, out = [];
    for (const [i, r] of [[0, g.Ro + 100], [3, g.Ro + 100], [5, g.Ro + 60], [2, g.r0 - 20], [4, (g.r0 + g.Ro) / 2]]) {
      const a = (g.angs[i] + g.steps[i] * 0.4) * Math.PI / 180;   // 칸 가장자리 가까이
      out.push([i, Wheel.slotAt((cx + Math.cos(a) * r) / zx(1), (cy - Math.sin(a) * r) / zx(1))]);
    }
    return out;
  });
  check(pick.every(([i, got]) => i === got), "dragging well outside the ring or into its hollow still picks that slot " + JSON.stringify(pick));
  await p.evaluate(() => { Wheel.close(); return closeUI(); }); await p.waitForFunction(() => S.mode === "pet"); await p.waitForTimeout(250);
  check(JSON.stringify(await birdBox()) === JSON.stringify(b0), "chat bar closes: bird back exactly where it was");
  check(errors.length === 0, "no page errors " + errors.slice(0, 3).join(" | "));
  await browser.close();
  console.log(failures ? failures + " FAILED" : "ALL OK");
  process.exit(failures ? 1 : 0);
})();
