// v27.3: 실제 창 안쪽(뷰포트)이 작업 영역과 1~3px 다르거나 위 여백(offY)이 잡혀도
// 새는 바닥·벽에 딱 붙고, 채팅 바를 열고 닫을 때 그대로 있다
const { chromium } = require("/opt/node22/lib/node_modules/playwright");
const fs = require("fs"), path = require("path");
const PAGE = "file://" + path.resolve(__dirname, process.env.APP || "../index.html");
const MOCK = fs.readFileSync(path.join(__dirname, "mock.js"), "utf8");
let failures = 0;
const check = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) failures++; };
(async () => {
  const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  // [이름, 뷰포트(CSS), 배율, getBounds 높이 덧붙임(제목 표시줄 흉내 → offY), 화면 배율]. 실제 창처럼 물리 픽셀은 정수가 되게
  const envs = [["exact 100%", 1920, 1040, 1, 0], ["viewport +3px 100%", 1923, 1043, 1, 0], ["viewport +5px zoomed 125%", 1540, 836, 1.25, 0], ["exact scale 125%", 1920, 1040, 1.25, 0, 1.25], ["viewport +4px scale 125%", 1924, 1044, 1.25, 0, 1.25], ["offY 2 100%", 1920, 1040, 1, 2]];
  let base = null;
  for (const [ename, vw, vh, dpr, extraH, scale] of envs) {
    const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: dpr });
    const p = await ctx.newPage(); const errors = []; p.on("pageerror", (e) => errors.push(e.message));
    await p.addInitScript("window.__preset = true; window.__bird = true; window.__overlay = true; window.__minH = 302; window.__minW = 136; window.__clampTop = true;" + (scale ? "window.__scale = " + scale + ";" : "") + MOCK);
    await p.goto(PAGE);
    await p.waitForFunction(() => document.documentElement.classList.contains("pet") && BIRD_IMG.complete);
    await p.evaluate((extraH) => {
      S.settings.petWalk = false; S.settings.petTalk = false;
      if (extraH) { const gb = S.desktop.window.getBounds; S.desktop.window.getBounds = async () => { const b = await gb(); return { ...b, height: b.height + extraH }; }; }
    }, extraH);
    await p.waitForTimeout(800);
    // 화면 사진(물리 픽셀): 불투명한 점 전체 범위 + 초록(새 몸) 범위
    const shot = async () => {
      const b64 = (await p.screenshot({ omitBackground: true })).toString("base64");
      const q = await ctx.newPage();
      const r = await q.evaluate(async (src) => { const im = new Image(); im.src = "data:image/png;base64," + src; await im.decode(); const c = document.createElement("canvas"); c.width = im.width; c.height = im.height; const g = c.getContext("2d"); g.drawImage(im, 0, 0); const d = g.getImageData(0, 0, c.width, c.height).data; const A = [1e9, 1e9, -1, -1], G = [1e9, 1e9, -1, -1]; const add = (B, x, y) => { B[0] = Math.min(B[0], x); B[1] = Math.min(B[1], y); B[2] = Math.max(B[2], x); B[3] = Math.max(B[3], y); }; for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) { const k = (y * c.width + x) * 4; if (d[k + 3] > 200) { add(A, x, y); if (d[k + 1] > d[k] + 30 && d[k + 1] > d[k + 2]) add(G, x, y); } } return { w: c.width, h: c.height, A, G }; }, b64);
      await q.close(); return r;
    };
    const res = {};
    for (const [name, fn] of [["ground", "Pet.perch = null; Pet.x = 700; Pet.y = Pet.ground; Pet.dir = -1;"], ["branchR", 'S.settings.branchMode = "fixed"; S.settings.branchR = 0.62; { const b = Bird.branch("R"); Bird.setFeet(b.x, b.y, "R"); } Pet.dir = -1;'], ["branchL", 'S.settings.branchMode = "fixed"; S.settings.branchL = 0.5; { const b = Bird.branch("L"); Bird.setFeet(b.x, b.y, "L"); } Pet.dir = 1;']]) {
      await p.evaluate("Pet.hush(); " + fn + ' Pet.set("idle", 6e5); Pet.sync(true)');
      await p.waitForTimeout(400);
      const s0 = await shot();
      await p.evaluate(() => Pet.click()); await p.waitForFunction(() => S.mode === "bar" && !Pet.opening); await p.waitForTimeout(300);
      const s1 = await shot();
      await p.evaluate(() => closeUI()); await p.waitForFunction(() => S.mode === "pet"); await p.waitForTimeout(400);
      const s2 = await shot();
      // 바닥/벽과의 틈 (물리 픽셀)
      const gap = name === "ground" ? s0.h - 1 - s0.A[3] : name === "branchR" ? s0.w - 1 - s0.A[2] : s0.A[0];
      res[name] = gap;
      check(JSON.stringify(s0.G) === JSON.stringify(s1.G) && JSON.stringify(s0.G) === JSON.stringify(s2.G), ename + " " + name + ": bird stays put when the chat bar opens and closes " + JSON.stringify([s0.G, s1.G, s2.G]));
      // 바 열었을 때 바닥 새의 아래 끝 = 펫 모드 아래 끝
      if (name === "ground") check(s1.A[3] === s0.A[3], ename + " ground: bottom edge same in bar and pet mode " + JSON.stringify([s0.A[3], s1.A[3], s0.h]));
    }
    if (!base) base = res;
    else check(JSON.stringify(res) === JSON.stringify(base) || (dpr !== 1 && res.ground <= base.ground && res.branchR <= base.branchR && res.branchL <= base.branchL), ename + ": gap to floor and walls same as an exact window " + JSON.stringify([res, base]));
    check(errors.length === 0, ename + ": no page errors " + errors.slice(0, 3).join(" | "));
    await ctx.close();
  }
  await browser.close();
  console.log(failures ? failures + " FAILED" : "ALL OK");
  process.exit(failures ? 1 : 0);
})();
