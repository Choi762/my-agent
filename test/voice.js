// 음성: Alt+Shift+V → Win+H 받아쓰기 → 말이 멈추면 보내기 → 소리로 읽기 (Claude tts → Windows 목소리 → PowerShell)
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
const isPet = (p) => p.waitForFunction(() => document.documentElement.classList.contains("pet"));
// Windows 음성 입력이 입력칸에 글을 넣는 것처럼 (keydown 없이 input 이벤트만)
const dictate = (p, text) => p.evaluate((t) => { const i = document.querySelector("#input"); i.value += t; i.dispatchEvent(new InputEvent("input", { inputType: "insertText", data: t, bubbles: true })); }, text);

const FAKE_TTS = `
  window.__ttsSaid = [];
  window.__caps = Object.assign(window.__caps || {}, { tts: (() => {
    const st = []; let cur = null;
    return {
      speak: (text, o) => { window.__ttsSaid.push({ text, o }); if (window.__ttsMode === "not_granted") return Promise.reject({ code: "not_granted", message: "off" });
        if (window.__ttsMode === "no_gesture") return Promise.reject({ code: "no_gesture", message: "click first" });
        st.forEach((f) => f({ state: "speaking" }));
        return new Promise((res, rej) => { cur = { res, rej }; setTimeout(() => { if (cur) { cur = null; st.forEach((f) => f({ state: "idle", reason: "completed" })); res({ playedMs: 100 }); } }, window.__ttsMs || 150); }); },
      stop: async () => { if (cur) { const c = cur; cur = null; st.forEach((f) => f({ state: "idle", reason: "stopped" })); c.rej({ code: "stopped", reason: "stopped" }); } },
      onState: (f) => { st.push(f); return () => {}; }, active: () => !!cur,
    };
  })() });`;
const FAKE_DICT = `
  window.__caps = Object.assign(window.__caps || {}, { dictation: (() => {
    const fin = [], sts = []; let on = false;
    window.__dictSay = (t) => fin.forEach((f) => f({ text: t }));
    return {
      start: () => { window.__dictStarts = (window.__dictStarts || 0) + 1; on = true; sts.forEach((f) => f({ state: "listening" })); return Promise.resolve(); },
      stop: async () => { if (on) { on = false; sts.forEach((f) => f({ state: "idle", reason: "stopped" })); } },
      active: () => on, onFinal: (f) => { fin.push(f); return () => {}; }, onPartial: () => () => {}, onState: (f) => { sts.push(f); return () => {}; },
    };
  })() });`;
const NO_WEB_SPEECH = "try { Object.defineProperty(window, 'speechSynthesis', { value: undefined, configurable: true }); } catch {}";
const FAKE_WEB_SPEECH = `
  window.__webSaid = [];
  (() => { const v = { name: "Microsoft Heami", lang: "ko-KR", localService: true };
    Object.defineProperty(window, "speechSynthesis", { configurable: true, value: { getVoices: () => [v, { name: "David", lang: "en-US", localService: true }], addEventListener() {}, cancel() { window.__webCancel = (window.__webCancel || 0) + 1; },
      speak(u) { window.__webSaid.push({ text: u.text, voice: u.voice && u.voice.name, rate: u.rate }); setTimeout(() => u.onend && u.onend(), 20); } } });
    window.SpeechSynthesisUtterance = function (t) { this.text = t; }; })();`;

async function open(browser, init) {
  const ctx = await browser.newContext({ viewport: { width: 540, height: 360 }, locale: "ko-KR", timezoneId: "Asia/Seoul" });
  const p = await ctx.newPage();
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text()); });
  await p.addInitScript("window.__preset = true;" + (init || "") + MOCK);
  await p.goto(PAGE);
  await isPet(p);
  await p.waitForTimeout(1200);
  await p.evaluate(() => Pet.hush());
  return { p, ctx, errors };
}

(async () => {
  const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });

  // ---- A: 설치 앱 기본 (Claude tts·받아쓰기 없음, Windows 목소리 없음 → PowerShell로 읽기)
  {
    const { p, ctx, errors } = await open(browser, NO_WEB_SPEECH);
    check(await p.evaluate(() => window.__log.some((l) => l === "hotkey Alt+Shift+V")), "Alt+Shift+V registered");
    check(await p.evaluate(() => getComputedStyle(document.querySelector("#mic")).display !== "none"), "mic button shown (Win+H available)");
    // 1) 단축키 → 채팅 바 + 듣기 + Win+H
    await p.evaluate(() => window.__hotkeys["Alt+Shift+V"]());
    await p.waitForFunction(() => window.__winH === 1, null, { timeout: 4000 });
    check(await p.evaluate(() => S.mode === "bar" && Voice.listening && Voice.mode === "winh" && document.documentElement.classList.contains("listen")), "hotkey opens bar and listens via Win+H");
    check(await p.evaluate(() => document.querySelector("#input").placeholder.includes("듣고 있어요")), "placeholder says listening");
    check(await p.evaluate(() => getComputedStyle(document.querySelector("#vbadge")).display === "block" && document.querySelector("#vbadge").textContent.includes("듣는")), "badge over bird shows listening");
    const b = await p.evaluate(() => window.__bounds());
    await p.setViewportSize({ width: b.width, height: b.height });
    await p.screenshot({ path: OUT + "/v1-listening.png" });
    // 바 blur 로 닫히지 않음
    await p.evaluate(() => { Pet.barAt = 0; Pet.onBlur(); });
    check(await p.evaluate(() => S.mode === "bar"), "bar stays open on blur while listening");
    // 2) 받아 적기 두 번(사이 0.6초) → 1.8초 멈추면 보냄
    await dictate(p, "오늘 기분");
    await p.waitForTimeout(600);
    check(await p.evaluate(() => !S.busy), "not sent mid-sentence");
    await dictate(p, " 좋아");
    await p.waitForFunction(() => S.busy || window.__lastSample, null, { timeout: 4000 });
    await idle(p);
    const last = await p.evaluate(() => { const i = window.__lastSample.input; return i[i.length - 1].content; });
    check(last.startsWith("오늘 기분 좋아") && last.includes("말로 물었고 답은 소리로"), "auto-sent with voice hint: " + JSON.stringify(last.slice(0, 40)));
    check(await p.evaluate(() => !Voice.listening && !document.documentElement.classList.contains("listen")), "listening ended after send");
    await p.waitForFunction(() => (window.__psSpoken || []).length > 0, null, { timeout: 4000 });
    const spoken = await p.evaluate(() => window.__psSpoken[0]);
    check(spoken.includes("안녕하세요") && !spoken.includes("```") && !spoken.includes("https://") && !spoken.includes("**") && spoken.includes("코드는 화면에서"), "answer read by PowerShell, markdown/code/url stripped: " + JSON.stringify(spoken.slice(0, 80)));
    check(await p.evaluate(() => S.chat.messages.some((m) => m.voice)), "user message marked voice");
    // 3) 타자를 치면 자동 보내기 안 함
    await p.waitForFunction(() => !Voice.speaking, null, { timeout: 3000 });
    await p.evaluate(() => { window.__lastSample = null; window.__hotkeys["Alt+Shift+V"](); });
    await p.waitForFunction(() => Voice.listening, null, { timeout: 3000 });
    await dictate(p, "음성으로 시작");
    await p.focus("#input"); await p.keyboard.type(" 고침");
    await p.waitForTimeout(2600);
    check(await p.evaluate(() => !window.__lastSample && !Voice.listening && document.querySelector("#input").value.includes("고침")), "typing stops auto-send, keeps text");
    await p.evaluate(() => { const i = document.querySelector("#input"); i.value = ""; });
    // 4) 아무 말 없으면 시간 초과
    await p.evaluate(() => { VOICE.WAIT = 700; Voice.listen(false); });
    await p.waitForFunction(() => Voice.listening, null, { timeout: 3000 });
    await p.waitForTimeout(1300);
    check(await p.evaluate(() => !Voice.listening), "gives up after silence");
    await p.evaluate(() => { VOICE.WAIT = 30000; });
    // 5) 단축키 다시 = 지금까지 말한 것 보내기
    await p.evaluate(() => { window.__lastSample = null; Voice.listen(false); });
    await p.waitForFunction(() => Voice.listening, null, { timeout: 3000 });
    await dictate(p, "짧은 질문");
    await p.evaluate(() => window.__hotkeys["Alt+Shift+V"]());
    await p.waitForFunction(() => window.__lastSample, null, { timeout: 2000 });
    check(true, "hotkey again sends at once");
    await idle(p);
    // 6) 읽는 중 Esc → 멈춤 (바는 그대로)
    await p.evaluate(() => { window.__psSpeakMs = 5000; Voice.speak("길게 읽는 글이에요."); });
    await p.waitForFunction(() => document.documentElement.classList.contains("speak"), null, { timeout: 2000 });
    check(await p.evaluate(() => getComputedStyle(document.querySelector("#ttsStop")).display !== "none"), "stop button while speaking");
    await p.keyboard.press("Escape");
    await p.waitForTimeout(150);
    check(await p.evaluate(() => !Voice.speaking && S.mode === "bar" && window.__log.includes("kill")), "Esc stops reading, bar stays");
    // 7) 글로 물으면 기본(말로 물었을 때만)이라 안 읽음
    await p.evaluate(() => { window.__psSpoken = []; window.__psSpeakMs = 100; });
    await p.fill("#input", "그냥 질문"); await p.keyboard.press("Enter"); await idle(p);
    await p.waitForTimeout(400);
    check(await p.evaluate(() => window.__psSpoken.length === 0), "typed question not read aloud by default");
    const lastT = await p.evaluate(() => { const i = window.__lastSample.input; return i[i.length - 1].content; });
    check(!lastT.includes("앱 메모"), "no voice hint for typed question");
    // 8) 설정: 항상 읽기
    await p.evaluate(() => { S.settings.voiceReply = "always"; });
    await p.fill("#input", "또 질문"); await p.keyboard.press("Enter"); await idle(p);
    await p.waitForFunction(() => window.__psSpoken.length === 1, null, { timeout: 3000 }).catch(() => {});
    check(await p.evaluate(() => window.__psSpoken.length === 1), "voiceReply=always reads typed answers too");
    await p.evaluate(() => { S.settings.voiceReply = "voice"; });
    // 9) 설정 화면
    await p.evaluate(() => openUI("set"));
    await p.waitForSelector("#setScroll h3");
    const h3 = await p.$$eval("#setScroll h3", (x) => x.map((h) => h.textContent));
    check(h3.includes("음성"), "settings has 음성 section");
    const setTxt = await p.textContent("#setScroll");
    check(setTxt.includes("Alt+Shift+V") && setTxt.includes("Win+H") && setTxt.includes("소리로 답하기"), "voice settings text");
    check(!setTxt.includes("Claude 목소리"), "no Claude voice picker without tts");
    await p.click("button:text-is('목소리 들어 보기')");
    await p.waitForFunction(() => document.querySelector("#voiceTestSt").textContent.includes("읽었어요"), null, { timeout: 3000 });
    check((await p.textContent("#voiceTestSt")).includes("Windows 기본 음성 엔진"), "test button reports PowerShell engine");
    await p.setViewportSize({ width: 440, height: 640 });
    await p.evaluate(() => { const h = [...document.querySelectorAll("#setScroll h3")].find((x) => x.textContent === "음성"); h.scrollIntoView(); });
    await p.screenshot({ path: OUT + "/v2-settings.png" });
    check(errors.length === 0, "no page errors: " + errors.join(" | "));
    await ctx.close();
  }

  // ---- B: Claude 목소리(tts)가 있는 경우 + Windows 목소리 대신 쓰기
  {
    const { p, ctx, errors } = await open(browser, FAKE_TTS + FAKE_WEB_SPEECH);
    await p.waitForFunction(() => !!Voice.tts, null, { timeout: 3000 });
    await p.evaluate(() => { S.settings.voiceName = "airy"; S.settings.voiceRate = 1.2; });
    let how = await p.evaluate(() => Voice.speak("**안녕** 하세요. [링크](https://a.b/c) 참고"));
    check(how === "claude", "Claude tts used first");
    const said = await p.evaluate(() => window.__ttsSaid[0]);
    check(said.text === "안녕 하세요. 링크 참고" && said.o.voice === "airy" && said.o.rate === 1.2, "tts text cleaned + voice/rate: " + JSON.stringify(said));
    // no_gesture → Windows 목소리(speechSynthesis, 한국어)로
    await p.evaluate(() => { window.__ttsMode = "no_gesture"; });
    how = await p.evaluate(() => Voice.speak("첫 문장이에요. 둘째 문장이에요."));
    check(how === "windows", "falls back to Windows voice on no_gesture");
    const ws = await p.evaluate(() => window.__webSaid);
    check(ws.length >= 1 && ws[0].voice === "Microsoft Heami" && ws.map((x) => x.text).join(" ").includes("둘째"), "Korean Windows voice used: " + JSON.stringify(ws));
    // not_granted → 다른 목소리로 대신 읽지 않음
    await p.evaluate(() => { window.__ttsMode = "not_granted"; window.__webSaid = []; window.__psSpoken = []; });
    how = await p.evaluate(() => Voice.speak("읽지 마세요"));
    check(how === null && (await p.evaluate(() => window.__webSaid.length === 0 && window.__psSpoken.length === 0 && Voice.ttsOff)), "not_granted: no other voice, tts off");
    // 길게 읽는 중 새 질문 보내면 멈춤
    await p.evaluate(() => { window.__ttsMode = null; Voice.ttsOff = false; window.__ttsMs = 4000; Voice.speak("오래 읽는 중"); });
    await p.waitForFunction(() => Voice.speaking === "claude", null, { timeout: 2000 });
    await p.evaluate(() => window.__hotkeys["Alt+Shift+S"]());
    await p.waitForFunction(() => S.mode === "bar", null, { timeout: 3000 });
    await p.fill("#input", "새 질문"); await p.keyboard.press("Enter");
    await p.waitForTimeout(100);
    check(await p.evaluate(() => !Voice.speaking), "sending a new question stops reading");
    await idle(p);
    await p.evaluate(() => openUI("set"));
    await p.waitForSelector("#setScroll h3");
    check((await p.textContent("#setScroll")).includes("Claude 목소리"), "Claude voice picker shown with tts");
    check(errors.length === 0, "no page errors: " + errors.join(" | "));
    await ctx.close();
  }

  // ---- C: Claude 받아쓰기(dictation)가 되는 창: 마이크 버튼 → 받아쓰기, 단축키 → Win+H
  {
    const { p, ctx, errors } = await open(browser, FAKE_DICT + NO_WEB_SPEECH);
    await p.waitForFunction(() => !!Voice.dict, null, { timeout: 3000 });
    await p.evaluate(() => window.__hotkeys["Alt+Shift+S"]());
    await p.waitForFunction(() => S.mode === "bar", null, { timeout: 3000 });
    await p.click("#mic");
    check(await p.evaluate(() => window.__dictStarts === 1 && Voice.mode === "dict" && !window.__winH), "mic click starts Claude dictation (not Win+H)");
    await p.evaluate(() => { window.__dictSay("  내일 날씨"); });
    await p.waitForTimeout(300);
    await p.evaluate(() => { window.__dictSay(" 어때"); });
    check(await p.evaluate(() => document.querySelector("#input").value === "내일 날씨 어때"), "dictated text appended");
    await p.waitForFunction(() => window.__lastSample, null, { timeout: 4000 });
    await idle(p);
    const last = await p.evaluate(() => { const i = window.__lastSample.input; return i[i.length - 1].content; });
    check(last.startsWith("내일 날씨 어때"), "dictation auto-sent");
    check(await p.evaluate(() => !Voice.dict.active()), "dictation stopped after send");
    // 마이크 다시 눌러 바로 멈추면 보내지 않고 끝
    await p.evaluate(() => { window.__lastSample = null; });
    await p.click("#mic"); await p.click("#mic");
    await p.waitForTimeout(300);
    check(await p.evaluate(() => !Voice.listening && !window.__lastSample), "mic twice with nothing said: stops, sends nothing");
    check(errors.length === 0, "no page errors: " + errors.join(" | "));
    await ctx.close();
  }

  // ---- D: speechText 단위
  {
    const ctx = await browser.newContext(); const p = await ctx.newPage();
    await p.addInitScript("window.__preset = true;" + NO_WEB_SPEECH + MOCK);
    await p.goto(PAGE);
    const r = await p.evaluate(() => [
      speechText("# 제목\n- 하나\n- 둘\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n출처:\n- [x](https://x.y)"),
      speechText("가".repeat(3000)).length,
      speechText("1. 첫째\n2. 둘째 `코드`"),
    ]);
    check(r[0] === "제목\n하나\n둘", "headings/lists/tables/sources stripped: " + JSON.stringify(r[0]));
    check(r[1] < 1900, "long text cut: " + r[1]);
    check(r[2] === "첫째\n둘째 코드", "numbered list + inline code: " + JSON.stringify(r[2]));
    await ctx.close();
  }

  await browser.close();
  console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
