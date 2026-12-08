// v25 메모리·부담 줄이기: 가만히 있는 새는 다시 그리지 않음, 세션 기록은 필요한 칸만 남겨도 분석 결과가 같음
const { chromium } = require("/opt/node22/lib/node_modules/playwright");
const fs = require("fs");
const path = require("path");
const DIR = __dirname;
const PAGE = "file://" + path.resolve(DIR, process.env.APP || "../index.html");
const MOCK = fs.readFileSync(path.join(DIR, "mock.js"), "utf8");
let failures = 0;
const check = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) failures++; };

(async () => {
  const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  const ctx = await browser.newContext({ viewport: { width: 136, height: 302 }, deviceScaleFactor: 1.25, locale: "ko-KR", timezoneId: "Asia/Seoul" });
  const p = await ctx.newPage();
  const errors = []; p.on("pageerror", (e) => errors.push(e.message));
  await p.addInitScript("window.__preset = true; window.__bird = true; window.__overlay = true; window.__minH = 302; window.__minW = 136; window.__clampTop = true;" + MOCK);
  await p.goto(PAGE);
  await p.waitForFunction(() => document.documentElement.classList.contains("pet") && BIRD_IMG.complete);
  await p.evaluate(() => { S.settings.petWalk = false; S.settings.petTalk = false; });
  await p.waitForTimeout(1400);
  await p.evaluate(() => { Pet.hush(); Pet.set("idle", 600000); });
  await p.waitForTimeout(300);

  // 1) 가만히 서 있는 새: 2초 동안 다시 그리는 횟수 (예전엔 25ms마다 = 약 80번)
  const count = (ms) => p.evaluate((ms) => new Promise((res) => {
    let n = 0; const orig = Bird.blit;
    Bird.blit = function (...a) { if (a[0].canvas.id === "petCv") n++; return orig.apply(this, a); };
    setTimeout(() => { Bird.blit = orig; res(n); }, ms);
  }), ms);
  const idleDraws = await count(2000);
  check(idleDraws <= 6, "idle bird is not redrawn every tick (" + idleDraws + " draws in 2s)");
  const px = await p.evaluate(() => { const cv = document.querySelector("#petCv"), d = cv.getContext("2d").getImageData(0, 0, cv.width, cv.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n; });
  check(px > 800, "bird still on the canvas after idling (" + px + " pixels)");

  // 2) 모습이 바뀌면 바로 다시 그림: 잠들기
  await p.evaluate(() => { Pet.set("sleep", 600000); Pet.since = Date.now() - 2000; });
  const sleepDraws = await count(1300);
  check(sleepDraws >= 2, "sleeping bird (z animation) still redraws (" + sleepDraws + " draws in 1.3s)");
  await p.evaluate(() => Pet.set("idle", 600000));

  // 3) 주황 캐릭터로 바꿨다가 새로 돌아오면 새가 다시 그려짐
  const sw = await p.evaluate(() => {
    S.settings.petChar = "orange"; Pet.draw(); const reset = Bird.drawn === null;
    S.settings.petChar = "bird"; let n = 0; const orig = Bird.blit; Bird.blit = function (...a) { n++; return orig.apply(this, a); };
    Bird.draw(); Bird.blit = orig; return { reset, n };
  });
  check(sw.reset && sw.n >= 1, "after the orange character drew, the bird draws again (" + JSON.stringify(sw) + ")");

  // 4) 세션 기록: 필요한 칸만 남겨도 analyze 결과가 같음
  const same = await p.evaluate(() => {
    const big = "x".repeat(5000);
    const t = (s) => new Date(Date.UTC(2026, 11, 8, 5, 0, s)).toISOString();
    const raw = [
      { type: "custom-title", customTitle: "제목", sessionId: "s" },
      { type: "summary", summary: "요약" },
      { type: "agent-name", agentName: "에이전트" },
      { type: "last-prompt", lastPrompt: "마지막 요청" },
      { parentUuid: "a", isSidechain: false, type: "user", message: { role: "user", content: "첫 요청 " + big }, timestamp: t(1), cwd: "C:\\x", gitBranch: "main", uuid: "u1", version: "2" },
      { parentUuid: "b", isSidechain: false, type: "user", isMeta: true, message: { role: "user", content: "meta" }, timestamp: t(2) },
      { parentUuid: "c", isSidechain: false, type: "user", message: { role: "user", content: [{ type: "text", text: "<command-name>/review</command-name><command-args>  42 </command-args>" }] }, timestamp: t(3) },
      { parentUuid: "d", isSidechain: false, type: "assistant", message: { id: "m", role: "assistant", model: "x", usage: { input_tokens: 5 }, stop_reason: "tool_use", content: [{ type: "thinking", thinking: big }, { type: "text", text: "읽어 볼게요" }, { type: "tool_use", id: "t1", name: "Bash", input: { command: "npm   test\n --watch " + big, description: "테스트", timeout: 5 } }] }, timestamp: t(4) },
      { parentUuid: "e", isSidechain: false, type: "user", message: { role: "user", content: [{ type: "tool_result", tool_use_id: "t1", content: big, is_error: false }] }, toolUseResult: { stdout: big }, timestamp: t(5) },
      { parentUuid: "f", isSidechain: false, type: "assistant", message: { role: "assistant", content: [{ type: "tool_use", id: "t2", name: "TodoWrite", input: { todos: [{ content: "하나", activeForm: "하는 중", status: "in_progress" }] } }, { type: "tool_use", id: "t3", name: "Read", input: { file_path: "C:\\a.txt", limit: 3 } }] }, timestamp: t(6) },
      { parentUuid: "g", isSidechain: true, type: "assistant", message: { role: "assistant", content: [{ type: "text", text: "곁가지" }] }, timestamp: t(7) },
      { parentUuid: "h", isSidechain: false, type: "system", subtype: "api_error", level: "error", content: "오류 " + big, timestamp: t(8) },
      { parentUuid: "i", isSidechain: false, type: "assistant", isApiErrorMessage: true, message: { role: "assistant", content: [{ type: "text", text: "API Error" }] }, timestamp: t(9) },
      { _cut: true, type: "user", timestamp: t(10), _sr: "", isSidechain: false, _tr: ["t2"], _tu: [] },
      { _cut: true, type: "assistant", timestamp: t(11), _sr: "end_turn", isSidechain: false, _tr: [], _tu: [{ id: "t4", name: "Grep" }] },
      { parentUuid: "j", isSidechain: false, type: "user", message: { role: "user", content: [{ type: "text", text: "[Request interrupted by user]" }] }, timestamp: t(12) },
      { parentUuid: "k", isSidechain: false, type: "user", message: { role: "user", content: [{ type: "text", text: "다음 요청" }, { type: "image", source: { data: big } }] }, timestamp: t(13) },
      { parentUuid: "l", isSidechain: false, type: "assistant", message: { role: "assistant", stop_reason: "end_turn", content: [{ type: "text", text: "끝났어요 " + big }] }, timestamp: t(14) },
      { parentUuid: "m", isSidechain: false, type: "system", subtype: "stop_hook_summary", timestamp: t(15) },
    ];
    const dump = (v) => JSON.stringify({ ...v, pending: [...v.pending] });
    const slim = raw.map((e) => Ses.slim(e));
    const a = dump(Ses.analyze(raw)), b = dump(Ses.analyze(slim));
    // 중간까지 잘라서도 같아야 함(도구 대기 중 상태)
    const a2 = dump(Ses.analyze(raw.slice(0, 10))), b2 = dump(Ses.analyze(slim.slice(0, 10)));
    return { ok: a === b && a2 === b2, rawLen: JSON.stringify(raw).length, slimLen: JSON.stringify(slim).length, a: a.slice(0, 300), b: b.slice(0, 300) };
  });
  check(same.ok, "slimmed session entries give the same analysis");
  check(same.slimLen < same.rawLen / 2, "slimmed entries are much smaller (" + same.rawLen + " → " + same.slimLen + " chars)");
  if (!same.ok) console.log(same.a + "\n" + same.b);

  check(!errors.length, "no page errors: " + errors.join(" | "));
  await browser.close();
  console.log(failures ? "\n" + failures + " FAILED" : "\nALL PASS");
  process.exit(failures ? 1 : 0);
})();
