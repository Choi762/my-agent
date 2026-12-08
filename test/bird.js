// 도트 새 캐릭터: 바닥에 서기, 그림 있는 곳만 클릭, 끝 가지로 날아가 앉기(창 한 번 키우기), 가지 위에서 채팅 바,
// 걷기·깡충, 끌어 놓기, 캐릭터 바꾸기, 125% 화면에서 픽셀이 뭉개지지 않는지
const { chromium } = require("/opt/node22/lib/node_modules/playwright");
const fs = require("fs");
const path = require("path");
const DIR = __dirname;
const PAGE = "file://" + path.resolve(DIR, process.env.APP || "../index.html");
const MOCK = fs.readFileSync(path.join(DIR, "mock.js"), "utf8");
const OUT = path.join(DIR, "shots"); fs.mkdirSync(OUT, { recursive: true });
let failures = 0;
const check = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) failures++; };

async function open(browser, pre, dsf) {
  const ctx = await browser.newContext({ viewport: { width: 136, height: 302 }, deviceScaleFactor: dsf || 1, locale: "ko-KR", timezoneId: "Asia/Seoul" });
  const p = await ctx.newPage();
  const errors = []; p.on("pageerror", (e) => errors.push(e.message));
  await p.addInitScript("window.__preset = true; window.__bird = true; window.__minH = 302; window.__minW = 136; window.__clampTop = true;" + (pre || "") + MOCK);
  await p.goto(PAGE);
  await p.waitForFunction(() => document.documentElement.classList.contains("pet") && BIRD_IMG.complete);
  // 이 시험들은 예전 "작은 창" 방식 (화면 전체 창 방식은 overlay.js)
  await p.evaluate(() => { S.settings.petWalk = false; S.settings.petTalk = false; if (!window.__overlay) { S.settings.birdWin = "small"; Pet.applied = null; Pet.lastWin = null; Pet.sync(true); } });
  await p.waitForTimeout(1400);
  await p.evaluate(() => { Pet.hush(); Pet.set("idle", 600000); });
  p.errors = errors;
  return p;
}
const st = (p) => p.evaluate(() => ({ b: window.__bounds(), feet: Bird.feet(), perch: Pet.perch, dir: Pet.dir, fl: !!Pet.fl, W: PET.W, H: PET.H, state: Pet.state }));
// 캔버스에서 그림이 있는 픽셀 수와 반투명 픽셀 수
const pixels = (p) => p.evaluate(() => {
  const cv = document.querySelector("#petCv"), d = cv.getContext("2d").getImageData(0, 0, cv.width, cv.height).data;
  let solid = 0, partial = 0; for (let i = 3; i < d.length; i += 4) { if (d[i] === 255) solid++; else if (d[i]) partial++; }
  return { solid, partial, w: cv.width, h: cv.height };
});
async function shot(p, name) {
  const b = await p.evaluate(() => window.__bounds());
  await p.setViewportSize({ width: b.width, height: b.height });
  await p.evaluate(() => Bird.draw());
  await p.screenshot({ path: OUT + "/" + name, omitBackground: true });
}

(async () => {
  const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  let p = await open(browser);

  // 1) 기본은 새, 작업 표시줄(1040) 위에 서 있음
  let s = await st(p);
  check(await p.evaluate(() => isBird() && S.settings.petChar === "bird"), "default character is the pixel bird");
  check(s.feet.y === 1040 && !s.perch, "stands on the taskbar line (feet y " + s.feet.y + ")");
  check(s.b.y + s.b.height === 1040, "window bottom on the taskbar: " + JSON.stringify(s.b));
  let px = await pixels(p);
  check(px.solid > 800 && px.partial === 0, "bird drawn with crisp pixels (" + px.solid + " solid, " + px.partial + " half-transparent)");
  // 앱·트레이 아이콘 = 새 얼굴
  const ic = await p.evaluate(() => ({ app: window.__icon, tray: window.__tray && window.__tray.icon, birdApp: birdIcon(256, "#2b2a27").toDataURL("image/png"), birdTray: birdIcon(32, null).toDataURL("image/png") }));
  check(ic.app === ic.birdApp && ic.tray === ic.birdTray, "app and tray icons show the bird's face");
  fs.writeFileSync(OUT + "/b0-icon.png", Buffer.from(ic.app.split(",")[1], "base64"));
  fs.writeFileSync(OUT + "/b0-tray.png", Buffer.from(ic.tray.split(",")[1], "base64"));
  // 2) 클릭: 그림 위만
  const hitBird = await p.evaluate(() => { const f = Bird.feet(), b = window.__bounds(); return Bird.hit(f.x - b.x, f.y - 25 - b.y); });
  const hitEmpty = await p.evaluate(() => Bird.hit(3, 3));
  check(hitBird && !hitEmpty, "only the bird's pixels are clickable (bird " + hitBird + ", empty corner " + hitEmpty + ")");
  await p.evaluate(() => { const f = Bird.feet(), b = window.__bounds(); window.__cursor = { x: 3 + b.x, y: 3 + b.y }; });
  await p.waitForTimeout(250);
  check((await p.evaluate(() => window.__ignore)) === true, "empty part of the window lets clicks through");
  await p.evaluate(() => { const f = Bird.feet(); window.__cursor = { x: f.x, y: f.y - 25 }; });
  await p.waitForTimeout(250);
  check((await p.evaluate(() => window.__ignore)) === false, "over the bird the window takes clicks");
  await shot(p, "b1-stand.png");

  // 3) 오른쪽 끝 가지로 날기: 창을 한 번 키우고 그 안에서 그림만 움직임
  await p.evaluate(() => { Pet.x = 700; Pet.y = Pet.ground; Pet.dir = 1; Pet.applied = null; return Pet.sync(true); });
  const n0 = await p.evaluate(() => window.__setBoundsN);
  const plan = await p.evaluate(async () => { await Bird.flyTo(Bird.branch("R")); const f = Pet.fl; return { secs: f.secs, span: f.span, n: f.out.length, xs: f.out.map((o) => o[2]), names: [...new Set(f.out.map((o) => o[0]))] }; });
  s = await st(p);
  check(s.fl && s.b.width === plan.span.width && s.b.x === plan.span.x, "window grows once to cover the whole flight: " + JSON.stringify(s.b));
  check(plan.secs > 0.5 && plan.secs < 2.5, "flight takes " + plan.secs.toFixed(2) + "s (real-bird speed)");
  check(["takeoff", "flycycle", "glide", "landing"].every((n) => plan.names.includes(n)), "uses takeoff, flapping, glide and landing pictures: " + plan.names);
  let mono = true; for (let i = 1; i < plan.xs.length; i++) if (plan.xs[i] < plan.xs[i - 1] - 40) mono = false;
  check(mono, "moves steadily toward the branch");
  // 날아가는 모습 몇 장 찍기
  await p.setViewportSize({ width: s.b.width, height: s.b.height });
  let maxPx = 0;
  for (let i = 0; i < 6; i++) { await p.waitForTimeout(plan.secs * 1000 / 6); if (await p.evaluate(() => !!Pet.fl)) maxPx = Math.max(maxPx, (await pixels(p)).solid); await p.screenshot({ path: OUT + `/b2-fly-${i}.png`, omitBackground: true }); }
  check(maxPx > 300 && maxPx < 3500, "no trail left behind while flying (" + maxPx + " px drawn)");
  await p.waitForFunction(() => !Pet.fl, null, { timeout: 4000 });
  const n1 = await p.evaluate(() => window.__setBoundsN);
  check(n1 - n0 <= 6, "few window moves for the whole flight (" + (n1 - n0) + ")");
  await p.waitForTimeout(500);
  s = await st(p);
  const br = await p.evaluate(() => Bird.branch("R"));
  check(s.perch === "R" && Math.abs(s.feet.x - br.x) <= 1 && Math.abs(s.feet.y - br.y) <= 1, "perched on the right-edge branch: " + JSON.stringify(s.feet) + " vs " + JSON.stringify(br));
  check(s.dir === -1, "on the right branch the bird faces into the screen (left)");
  const span0 = await p.evaluate(() => Pet.span);
  check(span0 && s.b.x === span0.x && s.b.width === span0.width, "window does not move at the moment of landing (no blink): " + JSON.stringify(s.b));
  await p.evaluate(() => Pet.say("hi", 3000)); await p.waitForTimeout(200);
  s = await st(p);
  check(s.b.width < 400 && s.b.x + s.b.width === 1920, "window shrinks back when something else needs it (talking): " + JSON.stringify(s.b));
  await p.evaluate(() => Pet.hush()); await p.waitForTimeout(150);
  px = await pixels(p);
  check(px.solid > 1200, "branch + bird drawn (" + px.solid + " px)");
  await shot(p, "b3-branch-right.png");

  // 4) 가지 위에서 누르면 채팅 바가 그 높이에서 열림
  await p.evaluate(() => Pet.click());
  await p.waitForFunction(() => S.mode === "bar" && !Pet.opening);
  await p.waitForTimeout(250);
  s = await st(p);
  check(s.perch === "R" && Math.abs(s.b.y + s.b.height - (br.y + 10)) <= 1, "bar opens at the branch height (bottom " + (s.b.y + s.b.height) + ", feet " + br.y + ")");
  check(await p.evaluate(() => document.documentElement.classList.contains("barL")), "at the right edge the bar opens to the left");
  await shot(p, "b4-bar-on-branch.png");
  await p.keyboard.press("Escape");
  await p.waitForFunction(() => S.mode === "pet");
  await p.waitForTimeout(200);
  s = await st(p);
  check(s.perch === "R" && Math.abs(s.feet.y - br.y) <= 1, "back on the branch after closing the bar");

  // 5) 가지 → 바닥
  await p.evaluate(() => Bird.flyTo({ x: 900, y: 1040, kind: "ground" }));
  await p.waitForFunction(() => !Pet.fl, null, { timeout: 4000 });
  s = await st(p);
  check(!s.perch && s.feet.y === 1040 && Math.abs(s.feet.x - 900) <= 1, "flew down to the taskbar: " + JSON.stringify(s.feet));

  // 6) 종종걸음 (느림) · 깡충
  await p.evaluate(() => { Pet.dir = 1; Pet.applied = null; return Pet.sync(true); });
  let x0 = await p.evaluate(() => Pet.x), sb0 = await p.evaluate(() => window.__setBoundsN);
  await p.evaluate(() => Bird.walk(2000));
  await p.waitForTimeout(2300);
  let x1 = await p.evaluate(() => Pet.x), sb1 = await p.evaluate(() => window.__setBoundsN);
  check(x1 - x0 > 30 && x1 - x0 < 70, "shuffle walk ~23px/s: moved " + (x1 - x0).toFixed(1) + "px in 2s");
  check(sb1 - sb0 <= 45, "window is not moved every step (" + (sb1 - sb0) + " moves)");
  x0 = x1;
  await p.evaluate(() => Bird.hop(2));
  await p.waitForTimeout(1000);
  x1 = await p.evaluate(() => Pet.x);
  check(Math.abs(x1 - x0 - 44) <= 1 && !(await p.evaluate(() => Pet.act)), "two hops = 44px: " + (x1 - x0));

  // 7) 끌어서 왼쪽 끝 높은 곳에 놓기 → 그 높이에 가지, 날아가 앉음
  await p.evaluate(() => { Pet.state = "held"; Pet.perch = null; Pet.x = 20; Pet.y = 300; Bird.drop(); });
  await p.waitForFunction(() => !Pet.fl, null, { timeout: 4000 });
  await p.waitForTimeout(500);
  s = await st(p);
  const bl = await p.evaluate(() => [S.settings.branchL, Bird.branch("L")]);
  check(s.perch === "L" && Math.abs(bl[0] - 378 / 1040) < 0.01 && s.dir === 1, "dropped near the left edge: branch moved to that height and bird faces right (" + JSON.stringify(bl) + ")");
  await shot(p, "b5-branch-left.png");
  // 공중에 놓으면 날아서 바닥에
  await p.evaluate(() => { Pet.state = "held"; Pet.perch = null; Pet.x = 900; Pet.y = 600; Bird.drop(); });
  await p.waitForFunction(() => !Pet.fl, null, { timeout: 4000 });
  s = await st(p);
  check(!s.perch && s.feet.y === 1040, "dropped in mid-air: glides down to the taskbar");

  // 8) 말풍선은 날고 있는 동안 기다렸다가
  await p.evaluate(() => { S.settings.petTalk = true; Bird.flyTo(Bird.branch("L")); Pet.say("안녕", 4000); });
  check(!(await p.evaluate(() => Pet.talkUntil)), "no bubble while flying");
  await p.waitForFunction(() => !Pet.fl, null, { timeout: 4000 });
  await p.waitForTimeout(400);
  check(!!(await p.evaluate(() => Pet.talkUntil)), "bubble shows after landing");
  await shot(p, "b6-talk-branch.png");
  await p.evaluate(() => Pet.hush());

  // 8b) 말풍선: 글 양에 맞는 크기, 줄바꿈, 머리 위 (바닥 가운데 / 오른쪽 끝 가지)
  const bubbleAt = () => p.evaluate(() => {
    const r = document.querySelector("#bubble").getBoundingClientRect(), b = window.__bounds(), f = Bird.feet();
    return { l: b.x + r.left, r: b.x + r.right, t: b.y + r.top, btm: b.y + r.bottom, w: r.width, h: r.height, cx: Pet.x + PET.W / 2, head: Pet.headY(), win: b };
  });
  const okBubble = (q) => q.l >= q.win.x && q.r <= q.win.x + q.win.width && q.t >= q.win.y && q.btm <= q.head && q.btm >= q.head - 20 && q.l <= q.cx && q.r >= q.cx;
  await p.evaluate(() => { Pet.state = "held"; Pet.perch = null; Pet.x = 900; Pet.y = Pet.ground; Bird.drop(); Pet.say("안녕", 30000); });
  await p.waitForTimeout(300);
  let q = await bubbleAt();
  check(q.w < 90 && q.h < 40 && okBubble(q), "short words: small bubble right above the head " + JSON.stringify(q));
  await shot(p, "b8-bubble-short.png");
  const LONG = "오늘 올릴 영상 세 개 중에 두 개는 아직 자막 작업이 남아 있어요. 저녁 전에 한 번 확인해 보시는 건 어때요?";
  await p.evaluate((t) => Pet.say(t, 30000), LONG);
  await p.waitForTimeout(300);
  q = await bubbleAt();
  check(q.w <= 262 && q.w > 200 && q.h > 50 && okBubble(q), "long words: wraps into lines, max 260 wide, window grows to fit " + JSON.stringify(q));
  await shot(p, "b9-bubble-long.png");
  await p.evaluate(() => { Pet.hush(); S.settings.branchMode = "fixed"; return Bird.flyTo(Bird.pickBranch("R")); });
  await p.waitForFunction(() => !Pet.fl, null, { timeout: 4000 });
  await p.evaluate((t) => Pet.say(t, 30000), LONG);
  await p.waitForTimeout(300);
  q = await bubbleAt();
  check(okBubble(q) && q.win.x + q.win.width === 1920, "on the right-edge branch the bubble stays on screen and points at the bird " + JSON.stringify(q));
  await shot(p, "b10-bubble-branch.png");
  await p.evaluate(() => Pet.hush());
  // 가지 높이: 매번 다르게 / 정해 둔 높이
  const hs = await p.evaluate(() => { S.settings.branchMode = "random"; Pet.perch = null; const a = []; for (let i = 0; i < 6; i++) a.push(Bird.pickBranch("L").y); S.settings.branchMode = "fixed"; S.settings.branchL = 0.4; a.push(Bird.pickBranch("L").y); return a; });
  check(new Set(hs.slice(0, 6)).size >= 4 && hs.slice(0, 6).every((y) => y >= 0.2 * 1040 && y <= 0.82 * 1040) && hs[6] === 416, "branch height: random each flight (" + hs.slice(0, 6) + "), fixed = setting (" + hs[6] + ")");
  await p.evaluate(() => { S.settings.branchMode = "random"; });

  // 9) 주황 캐릭터로 바꾸기 / 되돌리기
  await p.evaluate(() => Bird.setChar("claude"));
  await p.waitForTimeout(300);
  s = await st(p);
  check(s.W === 72 && s.H === 78 && !s.perch && (await pixels(p)).w === 72, "switch to the orange character: 72x78 canvas on the taskbar");
  check(await p.evaluate(() => window.__icon === spriteCanvas(256, false, "#2b2a27").toDataURL("image/png")), "orange character: app icon back to orange");
  await p.evaluate(() => Bird.setChar("bird"));
  await p.waitForTimeout(300);
  s = await st(p);
  check(s.feet.y === 1040 && (await pixels(p)).solid > 800, "switch back to the bird");
  // 눈 감은 그림(자는 중)
  await p.evaluate(() => Pet.set("sleep", 60000));
  await p.waitForTimeout(200);
  await shot(p, "b7-sleep.png");
  await p.waitForTimeout(600);
  const sp = await p.evaluate(() => Bird.pose(Date.now()).join());
  check(sp.startsWith("sleepg,"), "asleep on the ground: sleeping picture with the tail lifted (" + sp + ")");
  await p.evaluate(() => { const b = Bird.branch("L"); Bird.setFeet(b.x, b.y, "L"); Pet.set("idle", 1000); Pet.set("sleep", 60000); Pet.since -= 2000; });
  const sp2 = await p.evaluate(() => Bird.pose(Date.now()).join());
  check(sp2.startsWith("sleep,"), "asleep on a branch: sleeping picture (" + sp2 + ")");
  await shot(p, "b7-sleep-branch.png");
  await p.evaluate(() => { Pet.perch = null; Pet.y = Pet.ground; Pet.set("idle", 600000); return Pet.sync(true); });
  check(p.errors.length === 0, "no page errors: " + p.errors.join(" | "));
  await p.context().close();

  // 9b) v14 버그: 날기 창 크기를 "창 최소 크기"로 잘못 배워 채팅 바가 커지고 밀리던 문제
  p = await open(browser, `window.__presetFiles = { "C:/Users/tester/Documents/companion/settings.json": JSON.stringify({ petChar: "bird", winMin: { w: 1024, h: 477 } }) };`);
  check(await p.evaluate(() => { const m = Pet.minSize(); return m.w <= 136 && m.h <= 302 && Dbg.lines.some((l) => l.includes("winMin reset")); }), "bad saved min size (1024x477) is thrown away");
  await p.evaluate(() => { Pet.x = 900; Pet.y = Pet.ground; Pet.hush(); Pet.sync(true); return Bird.flyTo(Bird.pickBranch("R")); });   // 창 이동이 겹치게
  await p.waitForFunction(() => !Pet.fl, null, { timeout: 4000 });
  await p.waitForTimeout(300);
  s = await st(p);
  await p.evaluate(() => Pet.say("hi", 3000)); await p.waitForTimeout(300); await p.evaluate(() => Pet.hush()); await p.waitForTimeout(300);
  s = await st(p);
  check(s.b.width <= 272 && s.b.height <= 302 && await p.evaluate(() => (S.settings.winMin || {}).w <= 136), "a flight never teaches a bigger min size; window small again after landing " + JSON.stringify(s.b));
  await p.evaluate(() => { Pet.perch = null; Pet.x = 900; Pet.y = Pet.ground; return Pet.sync(true); });
  await p.evaluate(() => Pet.click()); await p.waitForFunction(() => S.mode === "bar" && !Pet.opening); await p.waitForTimeout(250);
  s = await st(p);
  const cvx = await p.evaluate(() => window.__bounds().x + document.querySelector("#petCv").getBoundingClientRect().left);
  check(s.b.width === 540 + 170 && s.b.x === 900 - 170 && cvx === 900, "chat bar normal size and bird stays where it was " + JSON.stringify(s.b) + " bird x " + cvx);
  await shot(p, "b11-bar-ground.png");
  check(p.errors.length === 0, "no page errors: " + p.errors.join(" | "));
  await p.context().close();

  // 9c) 깜빡임: 창 옮기기(setBounds)가 늦게 끝나도, 그동안 새는 화면의 제자리에 그려져야 한다
  p = await open(browser, "");
  const scr = () => p.evaluate(() => {   // 화면 좌표로 본 새 그림 범위 (실제 창 위치 + 캔버스 안 위치)
    const cv = document.querySelector("#petCv"), d = cv.getContext("2d").getImageData(0, 0, cv.width, cv.height).data, b = window.__bounds(), r = cv.getBoundingClientRect();
    let l = 1e9, t = 1e9, rr = -1, bt = -1;
    for (let y = 0; y < cv.height; y++) for (let x = 0; x < cv.width; x++) if (d[(y * cv.width + x) * 4 + 3]) { l = Math.min(l, x); rr = Math.max(rr, x); t = Math.min(t, y); bt = Math.max(bt, y); }
    // 창 밖으로 잘린 부분은 안 보이니 창 크기로 자른다
    const L = b.x + r.left + l, R = b.x + r.left + rr, T = b.y + r.top + t, B = b.y + r.top + bt;
    return rr < 0 ? null : { l: Math.max(L, b.x), r: Math.min(R, b.x + b.width), t: Math.max(T, b.y), b: Math.min(B, b.y + b.height) };
  });
  await p.evaluate(() => { Pet.perch = null; Pet.x = 900; Pet.y = Pet.ground; Pet.hush(); return Pet.sync(true); });
  await p.waitForTimeout(100);
  const g0 = await scr();
  await p.evaluate(() => { window.__sbDelay = 250; Bird.flyTo(Bird.pickBranch("R")); });
  await p.waitForTimeout(120);   // 창은 아직 안 옮겨짐
  const g1 = await scr();
  const near = (a, b, tol) => a && b && Math.abs(a.b - b.b) <= tol && Math.abs((a.l + a.r) / 2 - (b.l + b.r) / 2) <= tol;
  check(near(g0, g1, 8), "take-off: while the window is still moving, the bird stays in place on screen " + JSON.stringify([g0, g1]));
  await p.evaluate(() => { window.__sbDelay = 0; });
  await p.waitForFunction(() => !Pet.fl, null, { timeout: 5000 });
  const nL = await p.evaluate(() => window.__setBoundsN), bL = await p.evaluate(() => ({ ...window.__bounds() }));
  const l0 = await scr();
  await p.waitForTimeout(400);
  const l1 = await scr(), bL2 = await p.evaluate(() => window.__bounds());
  check(bL.x === bL2.x && bL.y === bL2.y && bL.width === bL2.width && near(l0, l1, 1), "landing on the branch: no window move, bird drawn in the same spot " + JSON.stringify([l0, l1]));
  // 채팅 바 열기: 창이 늦게 옮겨져도 새는 화면 제자리
  await p.evaluate(() => { Pet.perch = null; Pet.span = null; Pet.x = 900; Pet.y = Pet.ground; Pet.dir = 1; Pet.set("idle", 600000); return Pet.sync(true); });
  await p.waitForTimeout(150);
  const c0 = await scr();
  await p.evaluate(() => { window.__sbDelay = 250; Pet.click(); });
  const cs = [];
  for (let i = 0; i < 8; i++) { await p.waitForTimeout(60); cs.push(await scr()); }
  await p.waitForFunction(() => S.mode === "bar" && !Pet.opening, null, { timeout: 5000 });
  await p.evaluate(() => { window.__sbDelay = 0; });
  cs.push(await scr());
  check(cs.every((c) => near(c0, c, 1)), "opening the chat bar: the bird never jumps on screen " + JSON.stringify([c0, ...cs.filter((c) => !near(c0, c, 1))].slice(0, 3)));
  await p.evaluate(() => closeUI()); await p.waitForFunction(() => S.mode === "pet"); await p.waitForTimeout(400);
  check(near(c0, await scr(), 1), "closing the chat bar: bird back in the same spot");
  // 큰 창에서 세션 화면을 연 뒤(알림 "보기") 채팅 바를 열어도 세션 화면이 바 밑에 겹치지 않아야 함
  await p.evaluate(() => openUI("ses")); await p.waitForTimeout(300);
  await p.evaluate(() => closeUI()); await p.waitForFunction(() => S.mode === "pet"); await p.waitForTimeout(300);
  await p.evaluate(() => Pet.click()); await p.waitForFunction(() => S.mode === "bar" && !Pet.opening); await p.waitForTimeout(300);
  const sesVis = await p.evaluate(() => [...document.querySelectorAll('[id^="v-"]')].filter((v) => getComputedStyle(v).display !== "none").map((v) => v.id));
  check(sesVis.join() === "v-chat", "chat bar after the sessions screen: only the chat view shows (" + sesVis + ")");
  await p.evaluate(() => closeUI()); await p.waitForFunction(() => S.mode === "pet"); await p.waitForTimeout(300);
  // 높은 가지에서 채팅 바: 창은 화면 위로 못 나가도 새는 제 높이 그대로
  await p.evaluate(() => { S.settings.branchMode = "fixed"; S.settings.branchR = 0.25; const b = Bird.branch("R"); Bird.setFeet(b.x, b.y, "R"); Pet.dir = -1; return Pet.sync(true); });
  await p.waitForTimeout(200);
  const h0 = await scr();
  await p.evaluate(() => Pet.click()); await p.waitForFunction(() => S.mode === "bar" && !Pet.opening); await p.waitForTimeout(300);
  const h1 = await scr();
  check(h0 && h1 && Math.abs(h0.b - h1.b) <= 1 && Math.abs(h0.t - h1.t) <= 1, "high branch: opening the chat bar keeps the bird at its height " + JSON.stringify([h0, h1]));
  await p.evaluate(() => closeUI()); await p.waitForFunction(() => S.mode === "pet"); await p.waitForTimeout(300);
  await p.evaluate(() => { S.settings.branchMode = "random"; Pet.perch = null; Pet.y = Pet.ground; return Pet.sync(true); });
  // 들고 있을 때: 날갯짓 없이 가만히 (그림이 바뀌지 않음)
  await p.evaluate(() => { Pet.drag = { moved: true }; Pet.state = "held"; Pet.perch = null; Pet.x = 700; Pet.y = 500; Pet.sync(true); });
  const hp = [];
  for (let i = 0; i < 6; i++) { hp.push(await p.evaluate(() => Bird.pose(Date.now() - (Date.now() % 4700) + 1000).join())); await p.waitForTimeout(60); }
  check(hp.every((x) => x === "stand,0"), "held: still picture, no flapping (" + [...new Set(hp)] + ")");
  await p.evaluate(() => { Pet.drag = null; Pet.state = "idle"; });
  check(p.errors.length === 0, "no page errors: " + p.errors.join(" | "));
  await p.context().close();

  // 10) 125% 화면: 그림 1픽셀 = 물리 1픽셀(뭉개짐 없음), 상자 크기는 그만큼 작아짐
  p = await open(browser, "window.__scale = 1.25;", 1.25);
  await p.waitForTimeout(600);
  s = await st(p);
  px = await pixels(p);
  check(s.W === 58 && s.H === 62 && s.feet.y === 1040, "125%: box 58x62 DIP, feet on the taskbar (" + s.W + "x" + s.H + ", " + s.feet.y + ")");
  check(px.w === Math.round(s.b.width * 1.25) && px.partial === 0 && px.solid > 800, "125%: canvas in physical pixels, no blurred pixels (" + JSON.stringify(px) + ")");
  await p.evaluate(() => { S.settings.birdSize = 2; Bird.setChar("bird"); });
  await p.waitForTimeout(300);
  s = await st(p);
  check(s.W === 115 && s.feet.y === 1040, "size 2x at 125%: box " + s.W);
  check(p.errors.length === 0, "no page errors: " + p.errors.join(" | "));
  await p.context().close();

  await browser.close();
  console.log(failures ? `\n${failures} FAILED` : "\nALL PASS");
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
