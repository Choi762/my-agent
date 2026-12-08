// 새 "화면 전체 창" 방식: 창을 한 번도 옮기지 않고(작업 영역 전체) 그 안에서 새·말풍선·채팅 바를 그린다.
// 투명한 곳은 클릭 통과, 새·바 위는 클릭 받기. 날기·착지·채팅 바 열고 닫기에서 새가 화면에서 튀지 않는지.
const { chromium } = require("/opt/node22/lib/node_modules/playwright");
const fs = require("fs");
const path = require("path");
const DIR = __dirname;
const PAGE = "file://" + path.resolve(DIR, process.env.APP || "../index.html");
const MOCK = fs.readFileSync(path.join(DIR, "mock.js"), "utf8");
const OUT = path.join(DIR, "shots"); fs.mkdirSync(OUT, { recursive: true });
let failures = 0;
const check = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) failures++; };

(async () => {
  const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1040 }, locale: "ko-KR", timezoneId: "Asia/Seoul" });
  const p = await ctx.newPage();
  const errors = []; p.on("pageerror", (e) => errors.push(e.message));
  await p.addInitScript("window.__preset = true; window.__bird = true; window.__overlay = true; window.__minH = 302; window.__minW = 136; window.__clampTop = true;" + MOCK);
  await p.goto(PAGE);
  await p.waitForFunction(() => document.documentElement.classList.contains("pet") && BIRD_IMG.complete);
  await p.evaluate(() => { S.settings.petWalk = false; S.settings.petTalk = false; });
  await p.waitForTimeout(1400);
  await p.evaluate(() => { Pet.hush(); Pet.set("idle", 600000); Pet.perch = null; Pet.x = 900; Pet.y = Pet.ground; Pet.dir = 1; return Pet.sync(true); });
  await p.waitForTimeout(200);
  const B0 = await p.evaluate(() => ({ ...window.__bounds() }));
  check(B0.x === 0 && B0.y === 0 && B0.width === 1920 && B0.height === 1040, "window covers the whole work area: " + JSON.stringify(B0));
  // 창이 바뀌는지 계속 지켜본다
  await p.evaluate(() => { window.__moves = []; setInterval(() => { const b = window.__bounds(); const k = [b.x, b.y, b.width, b.height].join(); if (k !== window.__lastB) { if (window.__lastB) window.__moves.push(k); window.__lastB = k; } }, 5); });
  const scr = () => p.evaluate(() => {   // 화면 좌표로 본 새 그림 범위
    const cv = document.querySelector("#petCv"), d = cv.getContext("2d").getImageData(0, 0, cv.width, cv.height).data, b = window.__bounds(), r = cv.getBoundingClientRect();
    let l = 1e9, t = 1e9, rr = -1, bt = -1;
    for (let y = 0; y < cv.height; y++) for (let x = 0; x < cv.width; x++) if (d[(y * cv.width + x) * 4 + 3]) { l = Math.min(l, x); rr = Math.max(rr, x); t = Math.min(t, y); bt = Math.max(bt, y); }
    return rr < 0 ? null : { l: b.x + r.left + l, r: b.x + r.left + rr, t: b.y + r.top + t, b: b.y + r.top + bt };
  });
  const near = (a, b, tol) => a && b && Math.abs(a.b - b.b) <= tol && Math.abs(a.t - b.t) <= tol && Math.abs(a.l - b.l) <= tol;
  // 클릭 통과
  await p.evaluate(() => { window.__cursor = { x: 200, y: 300 }; }); await p.waitForTimeout(250);
  check((await p.evaluate(() => window.__ignore)) === true, "empty screen: clicks go through");
  await p.evaluate(() => { const f = Bird.feet(); window.__cursor = { x: f.x, y: f.y - 25 }; }); await p.waitForTimeout(250);
  check((await p.evaluate(() => window.__ignore)) === false, "over the bird: the window takes clicks");
  await p.evaluate(() => { window.__cursor = { x: 200, y: 300 }; });
  // 걷기·깡충·날기·착지: 창은 그대로, 그림만 움직임
  await p.evaluate(() => { Bird.walk(1500); }); await p.waitForTimeout(1700);
  await p.evaluate(() => { Bird.hop(2); }); await p.waitForTimeout(900);
  await p.evaluate(() => Bird.flyTo(Bird.pickBranch("R"))); await p.waitForFunction(() => !Pet.fl, null, { timeout: 5000 }); await p.waitForTimeout(300);
  const st1 = await p.evaluate(() => ({ perch: Pet.perch, feet: Bird.feet() }));
  check(st1.perch === "R", "flew to the right branch");
  await p.screenshot({ path: OUT + "/o1-branch.png", omitBackground: true });
  await p.evaluate(() => Bird.flyTo(Bird.groundSpot(300))); await p.waitForFunction(() => !Pet.fl, null, { timeout: 5000 }); await p.waitForTimeout(300);
  await p.evaluate(() => Pet.say("안녕하세요, 반가워요", 1500)); await p.waitForTimeout(1800);
  check((await p.evaluate(() => window.__moves.length)) === 0, "walking, hopping, flying, landing, talking: the window never moves (" + (await p.evaluate(() => window.__moves.join(" | "))) + ")");
  // 채팅 바 열기·닫기: 창 그대로, 새 제자리, 바는 새 옆
  await p.evaluate(() => { Pet.perch = null; Pet.x = 900; Pet.y = Pet.ground; Pet.dir = 1; Pet.set("idle", 600000); return Pet.sync(true); });
  await p.waitForTimeout(200);
  const c0 = await scr();
  await p.evaluate(() => Pet.click()); await p.waitForFunction(() => S.mode === "bar" && !Pet.opening); await p.waitForTimeout(300);
  const c1 = await scr();
  const lay = await p.evaluate(() => { const c = document.querySelector("#composer .inrow, #composer").getBoundingClientRect(), pc = document.querySelector("#petCv").getBoundingClientRect(); return { comp: { l: c.left, r: c.right, b: c.bottom, t: c.top }, pet: { l: pc.left, r: pc.right, b: pc.bottom } }; });
  check(near(c0, c1, 1), "chat bar opens: the bird stays exactly in place " + JSON.stringify([c0, c1]));
  check(Math.abs(lay.comp.l - lay.pet.r) < 20 && lay.comp.r - lay.comp.l > 300 && Math.abs(lay.comp.b - lay.pet.b) < 12, "chat bar sits right beside the bird " + JSON.stringify(lay));
  await p.evaluate(() => { const c = document.querySelector("#composer .inrow").getBoundingClientRect(); window.__cursor = { x: c.left + 40, y: c.top + 10 }; }); await p.waitForTimeout(250);
  check((await p.evaluate(() => window.__ignore)) === false, "over the chat bar: the window takes clicks");
  await p.evaluate(() => { window.__cursor = { x: 200, y: 300 }; S.confirms.add("t"); }); await p.waitForTimeout(250);
  check((await p.evaluate(() => window.__ignore)) === true, "far from the bar (even with a confirm card open): clicks go through");
  await p.evaluate(() => S.confirms.delete("t"));
  await p.screenshot({ path: OUT + "/o2-bar.png", omitBackground: true });
  await p.evaluate(() => closeUI()); await p.waitForFunction(() => S.mode === "pet"); await p.waitForTimeout(300);
  check(near(c0, await scr(), 1), "chat bar closes: bird still in place");
  // 오른쪽 높은 가지에서 채팅 바: 바는 새 왼쪽, 새 높이 그대로
  await p.evaluate(() => { S.settings.branchMode = "fixed"; S.settings.branchR = 0.25; const b = Bird.branch("R"); Bird.setFeet(b.x, b.y, "R"); Pet.dir = -1; return Pet.sync(true); });
  await p.waitForTimeout(200);
  const h0 = await scr();
  await p.evaluate(() => Pet.click()); await p.waitForFunction(() => S.mode === "bar" && !Pet.opening); await p.waitForTimeout(300);
  const h1 = await scr();
  const lay2 = await p.evaluate(() => { const c = document.querySelector("#composer .inrow").getBoundingClientRect(), pc = document.querySelector("#petCv").getBoundingClientRect(); return { comp: { l: c.left, r: c.right, b: c.bottom }, pet: { l: pc.left, b: pc.bottom } }; });
  check(near(h0, h1, 1), "high right branch: bird stays in place when the bar opens " + JSON.stringify([h0, h1]));
  check(lay2.comp.r <= lay2.pet.l + 2 && lay2.comp.r > lay2.pet.l - 30 && Math.abs(lay2.comp.b - lay2.pet.b) < 12, "high right branch: bar on the bird's left at its height " + JSON.stringify(lay2));
  await p.screenshot({ path: OUT + "/o3-bar-high.png", omitBackground: true });
  // 가지 위에서 부채꼴 메뉴: 새 위·아래로 반씩, 바(입력칸)를 가리지 않음, 칸마다 제대로 골라짐
  await p.evaluate(() => Wheel.show(true)); await p.waitForTimeout(300);
  // 칸 테두리(안·바깥 호와 양옆 선)와 아이콘 동그라미의 점을 훑어 화면 안인지, 입력칸에 닿지 않는지 본다
  const fanCheck = () => p.evaluate(() => {
    const g = Wheel.g, c = document.querySelector("#composer .inrow").getBoundingClientRect(), H = innerHeight, W = innerWidth, hub = H - g.fromBottom;
    const P = (a, r) => [g.x + Math.cos(a * Math.PI / 180) * r, hub - Math.sin(a * Math.PI / 180) * r];
    const pts = g.angs.map((a) => P(a, g.R - 6));
    const outline = [];
    g.angs.forEach((a, i) => {
      const b0 = a - g.steps[i] / 2, b1 = a + g.steps[i] / 2;
      for (let t = 0; t <= 20; t++) { const b = b0 + (b1 - b0) * t / 20; outline.push(P(b, g.Ro), P(b, g.r0)); }
      for (let t = 0; t <= 20; t++) { const r = g.r0 + (g.Ro - g.r0) * t / 20; outline.push(P(b0, r), P(b1, r)); }
    });
    pts.forEach(([x, y]) => { for (let t = 0; t < 24; t++) { const d = t * Math.PI / 12; outline.push([x + Math.cos(d) * FAN.btn, y + Math.sin(d) * FAN.btn]); } });
    const inBar = ([x, y]) => x > c.left && x < c.right && y > c.top && y < c.bottom;
    const off = outline.filter(([x, y]) => x < 0 || x > W || y < 0 || y > H);
    return { split: !!g.split, up: pts.filter(([, y]) => y < hub).length, down: pts.filter(([, y]) => y > hub).length,
      slotsOk: pts.every(([x, y], i) => Wheel.slotAt(x, y) === i), overBar: outline.filter(inBar).length,
      offScreen: off.length, worst: off.length ? off.reduce((m, [x, y]) => Math.max(m, -x, x - W, -y, y - H), 0).toFixed(1) : 0, R: g.R };
  });
  const fanOk = (f) => f.split && f.up + f.down === 6 && f.slotsOk && !f.overBar && !f.offScreen;
  const fan = await fanCheck();
  check(fanOk(fan) && fan.up === 3, "right branch: the fan menu splits above and below the bird, fully on screen, off the chat bar " + JSON.stringify(fan));
  await p.screenshot({ path: OUT + "/o4-fan-branch.png", omitBackground: true });
  await p.evaluate(() => Wheel.close());
  // 다른 높이·왼쪽 가지에서도
  for (const [side, hgt] of [["R", 0.5], ["R", 0.15], ["R", 0.85], ["L", 0.5], ["L", 0.15], ["L", 0.85]]) {
    await p.evaluate(() => closeUI()); await p.waitForFunction(() => S.mode === "pet"); await p.waitForTimeout(200);
    await p.evaluate(([sd, hh]) => { S.settings.branchMode = "fixed"; S.settings["branch" + sd] = hh; const b = Bird.branch(sd); Bird.setFeet(b.x, b.y, sd); Pet.dir = sd === "R" ? -1 : 1; return Pet.sync(true); }, [side, hgt]);
    await p.waitForTimeout(200);
    await p.evaluate(() => Pet.click()); await p.waitForFunction(() => S.mode === "bar" && !Pet.opening); await p.waitForTimeout(250);
    const s0 = await scr();
    await p.evaluate(() => Wheel.show(true)); await p.waitForTimeout(250);
    const f = await fanCheck(), s1 = await scr();
    const comp = await p.evaluate(() => { const c = document.querySelector("#composer .inrow").getBoundingClientRect(); return c.top >= 0 && c.bottom <= innerHeight && c.height > 20; });
    check(fanOk(f) && near(s0, s1, 1) && comp, `${side} branch at ${hgt}: fan menu fully on screen, off the chat bar; bird and bar stay put ` + JSON.stringify([f, s0, s1, comp]));
    if (hgt === 0.15 && side === "R") await p.screenshot({ path: OUT + "/o6-fan-branch-high.png", omitBackground: true });
    if (side === "L" && hgt === 0.5) await p.screenshot({ path: OUT + "/o5-fan-branch-left.png", omitBackground: true });
    await p.evaluate(() => Wheel.close());
  }
  await p.evaluate(() => closeUI()); await p.waitForFunction(() => S.mode === "pet"); await p.waitForTimeout(300);
  check((await p.evaluate(() => window.__moves.length)) === 0, "the window never moved in the whole run");
  // 예전 방식으로 바꾸면 작은 창
  await p.evaluate(() => { S.settings.birdWin = "small"; Bird.setChar("bird"); }); await p.waitForTimeout(300);
  check(await p.evaluate(() => window.__bounds().width <= 272), "setting 'small window': back to the small window " + JSON.stringify(await p.evaluate(() => window.__bounds())));
  check(errors.length === 0, "no page errors: " + errors.join(" | "));
  await browser.close();
  console.log(failures ? failures + " FAILED" : "ALL PASS");
  process.exit(failures ? 1 : 0);
})();
