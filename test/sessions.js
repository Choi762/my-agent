// 다른 Claude Code 세션 알림: 가짜 ~/.claude 기록으로 상태 판단·말풍선·Windows 알림·세션 탭·채팅 도구·덧붙은 부분만 읽기
const { chromium } = require("/opt/node22/lib/node_modules/playwright");
const fs = require("fs");
const path = require("path");
const DIR = __dirname;
const PAGE = "file://" + path.resolve(DIR, process.env.APP || "../index.html");
const MOCK = fs.readFileSync(path.join(DIR, "mock.js"), "utf8");
const OUT = path.join(DIR, "shots"); fs.mkdirSync(OUT, { recursive: true });
let failures = 0;
const check = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) failures++; };
const T0 = new Date("2026-12-08T14:00:00+09:00").getTime();

// 페이지 안에서 돌릴 가짜 세계 + PowerShell 흉내 (실제 PS 스크립트와 같은 규칙으로 줄을 거른다)
const WORLD = String.raw`
(() => {
  const P = "C:\\Users\\tester\\.claude\\projects";
  const W = window.__ses = { live: {}, desk: {}, files: {}, reads: [], lists: 0 };
  const iso = (ms) => new Date(ms).toISOString();
  let n = 0;
  const base = (sid, cwd, at) => ({ parentUuid: "p" + (n++), isSidechain: false });
  W.L = {
    prompt: (sid, cwd, at, text) => JSON.stringify({ ...base(), promptId: "pr" + n, type: "user", message: { role: "user", content: text }, uuid: "u" + n, timestamp: iso(at), cwd, sessionId: sid, gitBranch: "main" }),
    tool: (sid, cwd, at, id, name, input) => JSON.stringify({ ...base(), message: { id: "m" + n, type: "message", role: "assistant", model: "claude-opus-5-5", content: [{ type: "tool_use", id, name, input }], stop_reason: "tool_use" }, type: "assistant", uuid: "u" + n, timestamp: iso(at), cwd, sessionId: sid }),
    result: (sid, cwd, at, id, big) => JSON.stringify({ ...base(), type: "user", message: { role: "user", content: [{ tool_use_id: id, type: "tool_result", content: big ? "x".repeat(40000) : "ok" }] }, uuid: "u" + n, timestamp: iso(at), cwd, sessionId: sid }),
    text: (sid, cwd, at, text, end = true) => JSON.stringify({ ...base(), message: { id: "m" + n, type: "message", role: "assistant", model: "claude-opus-5-5", content: [{ type: "text", text }], stop_reason: end ? "end_turn" : null }, type: "assistant", uuid: "u" + n, timestamp: iso(at), cwd, sessionId: sid }),
    todo: (sid, cwd, at, todos) => JSON.stringify({ ...base(), message: { id: "m" + n, type: "message", role: "assistant", content: [{ type: "tool_use", id: "td" + n, name: "TodoWrite", input: { todos } }], stop_reason: "tool_use" }, type: "assistant", uuid: "u" + n, timestamp: iso(at), cwd, sessionId: sid }),
    todoDone: (sid, cwd, at) => JSON.stringify({ ...base(), type: "user", message: { role: "user", content: [{ tool_use_id: "td" + (n - 1), type: "tool_result", content: "ok" }] }, timestamp: iso(at), cwd, sessionId: sid }),
    title: (sid, t) => JSON.stringify({ type: "custom-title", customTitle: t, sessionId: sid }),
    attach: (sid, at) => JSON.stringify({ ...base(), attachment: { type: "environment", content: "{\"type\":\"user\"}" }, type: "attachment", uuid: "a" + n, timestamp: iso(at) }),
    blob: (sid) => JSON.stringify({ type: "api-request-blob", sessionId: sid, hash: "h", message: { role: "assistant", content: [{ type: "text", text: "junk blob" }] } }),
    stopHook: (sid, cwd, at) => JSON.stringify({ ...base(), type: "system", subtype: "stop_hook_summary", hookCount: 0, timestamp: iso(at), cwd, sessionId: sid }),
  };
  W.file = (folder, sid) => P + "\\" + folder + "\\" + sid + ".jsonl";
  W.add = (folder, sid, lines, mtime) => { const f = W.file(folder, sid); const o = W.files[f] || (W.files[f] = { lines: [] }); o.lines.push(...lines); o.mtime = mtime; };
  const u8 = (s) => new TextEncoder().encode(s);
  const b64 = (s) => { const b = u8(s); let bin = ""; for (const x of b) bin += String.fromCharCode(x); return btoa(bin); };
  const size = (o) => o.lines.reduce((a, l) => a + u8(l).length + 1, 0);
  const KEEPT = /^\{"type":"(custom-title|last-prompt|agent-name|summary)"/;
  const stub = (l, ty) => {
    const ts = [...l.matchAll(/"timestamp":"([^"]+)"/g)].pop();
    const tr = [...l.matchAll(/"tool_use_id":"([A-Za-z0-9_-]+)"/g)].map((m) => '"' + m[1] + '"').join(",");
    return '{"_cut":true,"type":"' + ty + '","timestamp":"' + (ts ? ts[1] : "") + '","_sr":"","isSidechain":false,"_tr":[' + tr + '],"_tu":[]}';
  };
  const filt = (lines) => {
    const out = [];
    for (const l of lines) {
      const h = l.slice(0, 400);
      if (KEEPT.test(h)) { out.push(l); continue; }
      if (h.startsWith('{"type"') || /"isSidechain":(true|false),"attachment":/.test(h)) continue;
      if (l.length <= 16384) { out.push(l); continue; }
      const ty = /"type":"user"/.test(h) ? "user" : /"role":"assistant"/.test(l) ? "assistant" : "";
      if (ty) out.push(stub(l, ty));
    }
    return out.slice(-200);
  };
  window.__psHook = (code, { psStrings }) => {
    if (code.includes("'.claude\\sessions'") && code.includes("Claude-Data")) {
      W.lists++;
      const o = ["S\tok"];
      for (const [pid, x] of Object.entries(W.live)) o.push("L\t" + pid + "\t" + (x.alive === false ? 0 : 1) + "\t" + x.json.updatedAt + "\t" + b64(JSON.stringify(x.json)));
      for (const [p, x] of Object.entries(W.desk)) o.push("D\t" + p + "\t" + JSON.stringify(x.json).length + "\t" + x.mtime);
      o.push("R\t~/.claude/projects\tok");
      for (const [p, x] of Object.entries(W.files)) if (x.mtime > Date.now() - 48 * 3600e3) o.push("F\t" + p + "\t" + size(x) + "\t" + x.mtime);
      return o.join("\n");
    }
    if (code.includes("function Tl(")) {
      const re = /\$o\.Add\('(D|F)' \+ \$T \+ \(\[Text\.Encoding\]::UTF8\.GetString\(\[Convert\]::FromBase64String\('([^']+)'\)\)\)(?: \+ \$T \+ \(Tl \(\[Text\.Encoding\]::UTF8\.GetString\(\[Convert\]::FromBase64String\('[^']+'\)\)\) (\d+)\))?/g;
      const o = [];
      for (const m of code.matchAll(re)) {
        const p = new TextDecoder().decode(Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0)));
        if (m[1] === "D") { o.push("D\t" + p + "\t" + b64(JSON.stringify(W.desk[p].json))); continue; }
        const x = W.files[p], from = +m[3] || 0; W.reads.push({ p, from });
        let acc = 0, lines = [];
        for (const l of x.lines) { if (acc >= from) lines.push(l); acc += u8(l).length + 1; }
        o.push("F\t" + p + "\t" + size(x) + "\t" + (from ? 0 : 1) + "\t" + b64(filt(lines).join("\n")));
      }
      return o.join("\n");
    }
    return null;
  };
})();
`;

(async () => {
  const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  const ctx = await browser.newContext({ viewport: { width: 250, height: 200 }, locale: "ko-KR", timezoneId: "Asia/Seoul" });
  const p = await ctx.newPage();
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text()); });
  await p.clock.install({ time: T0 });
  await p.addInitScript("window.__preset = true;\n" + MOCK + "\n" + WORLD + `
    (() => {
      const W = window.__ses, L = W.L, T0 = ${T0};
      const A = "aaaa-1", B = "bbbb-2", C = "cccc-3", D = "dddd-4", E = "eeee-5";
      const ca = "C:\\\\Users\\\\tester\\\\auto-shorts-gen", cb = "C:\\\\Users\\\\tester\\\\long-video-gen", ce = "C:\\\\Users\\\\tester\\\\dot-gen";
      Object.assign(window, { A, B, C, D, E, ca, cb, ce });
      // A: 데스크톱 앱, 작업 중 (Bash 실행 직후)
      W.add("C--Users-tester-auto-shorts-gen", A, [L.title(A, "자막 자동 생성"), L.prompt(A, ca, T0 - 300e3, "자막 만들어 줘"), L.attach(A, T0 - 299e3), L.blob(A),
        L.todo(A, ca, T0 - 200e3, [{ content: "대본 읽기", activeForm: "대본 읽는 중", status: "completed" }, { content: "자막 만들기", activeForm: "자막 만드는 중", status: "in_progress" }, { content: "확인", activeForm: "확인 중", status: "pending" }]),
        L.todoDone(A, ca, T0 - 199e3), L.tool(A, ca, T0 - 10e3, "t1", "Bash", { command: "python make_subs.py" })], T0 - 10e3);
      W.live["1111"] = { json: { pid: 1111, sessionId: A, cwd: ca, status: "busy", entrypoint: "claude-desktop", name: "자막 자동 생성", updatedAt: T0 - 10e3, statusUpdatedAt: T0 - 300e3 } };
      W.desk["C:\\\\x\\\\local_a.json"] = { mtime: T0 - 400e3, json: { sessionId: "local_a", cliSessionId: A, title: "자막 자동 생성", cwd: ca, isArchived: false, lastActivityAt: T0 - 300e3, permissionMode: "bypassPermissions" } };
      // B: 터미널, 끝남 (큰 도구 결과 줄 포함)
      W.add("C--Users-tester-long-video-gen", B, [L.prompt(B, cb, T0 - 1800e3, "렌더 돌려 줘"), L.tool(B, cb, T0 - 1790e3, "t9", "Bash", { command: "render.bat" }), L.result(B, cb, T0 - 1300e3, "t9", true), L.text(B, cb, T0 - 1200e3, "렌더 끝났어요. 결과는 out 폴더에 있어요."), L.stopHook(B, cb, T0 - 1199e3)], T0 - 1199e3);
      W.live["2222"] = { json: { pid: 2222, sessionId: B, cwd: cb, status: "idle", entrypoint: "cli", updatedAt: T0 - 1199e3 } };
      // C: 보관한 세션 (숨김)
      W.add("C--Users-tester-old", C, [L.prompt(C, "C:\\\\old", T0 - 3600e3, "옛날 일"), L.text(C, "C:\\\\old", T0 - 3500e3, "끝")], T0 - 3500e3);
      W.desk["C:\\\\x\\\\local_c.json"] = { mtime: T0 - 3500e3, json: { sessionId: "local_c", cliSessionId: C, title: "옛날", isArchived: true } };
      // D: 꺼진 지 오래된 세션
      W.add("C--Users-tester-misc", D, [L.prompt(D, "C:\\\\misc", T0 - 30 * 3600e3, "정리해 줘"), L.text(D, "C:\\\\misc", T0 - 30 * 3600e3 + 9e3, "정리했어요")], T0 - 30 * 3600e3 + 9e3);
      // E: 터미널, 도구 실행 직후 (곧 허락 기다림으로 보일 것)
      W.add("C--Users-tester-dot-gen", E, [L.prompt(E, ce, T0 - 120e3, "테스트 돌려 줘"), L.tool(E, ce, T0 - 5e3, "t5", "Bash", { command: "npm test" })], T0 - 5e3);
      W.live["5555"] = { json: { pid: 5555, sessionId: E, cwd: ce, status: "busy", entrypoint: "cli", updatedAt: T0 - 5e3, statusUpdatedAt: T0 - 120e3 } };
      // 남은 파일(프로세스 없음)
      W.live["9999"] = { alive: false, json: { pid: 9999, sessionId: "zzzz", cwd: "C:\\\\gone", status: "busy", updatedAt: T0 } };
    })();`);
  await p.goto(PAGE);
  await p.waitForFunction(() => document.documentElement.classList.contains("pet"), null, { timeout: 10000 }).catch((e) => { console.log("ERR", errors); throw e; });
  const bubble = () => p.evaluate(() => (document.documentElement.classList.contains("talk") ? document.querySelector("#bubble").textContent : ""));
  const closeBubble = async () => { await p.evaluate(() => { const b = [...document.querySelectorAll("#bubble button")].find((x) => x.textContent === "닫기"); if (b) b.click(); else Pet.hush(); }); await p.clock.runFor(400); };
  const st = (id) => p.evaluate((id) => (Ses.st.get(id) || {}).state, id);
  const ids = await p.evaluate(() => ({ A, B, C, D, E }));

  await p.clock.runFor(4000);
  await closeBubble(); // 인사 말풍선
  check(await p.evaluate(() => Ses.lastScan > 0), "first scan done");
  check(await st(ids.A) === "working", "A working: " + await st(ids.A));
  check(await st(ids.B) === "done", "B done (end_turn within 3h): " + await st(ids.B));
  check(await st(ids.E) === "working", "E working: " + await st(ids.E));
  check(!(await p.evaluate(() => Ses.sessions().some((s) => s.id === C))), "archived C hidden");
  check(!(await p.evaluate(() => Ses.sessions().some((s) => s.id === "zzzz"))), "stale pid file ignored");
  check(["closed", "idle"].includes(await st(ids.D)), "old D closed/idle: " + await st(ids.D));
  check((await p.evaluate(() => (window.__notes || []).length)) === 0, "first scan is silent");
  const a = await p.evaluate(() => Ses.view(Ses.find("auto-shorts-gen"), true));
  check(a.title === "자막 자동 생성" && a.todo === "할 일 1/3 · 지금: 자막 만드는 중", "A title & todo: " + a.title + " / " + a.todo);
  check(a.lastRequest === "자막 만들어 줘" && a.where === "데스크톱 앱", "A last request & where");
  const b = await p.evaluate(() => Ses.view(Ses.find("long-video-gen"), false));
  check(/렌더 끝났어요/.test(b.lastReply || ""), "B last reply through big tool_result stub");

  // 세션 탭
  await p.evaluate(() => openUI("ses"));
  await p.clock.runFor(800);
  await p.setViewportSize({ width: 440, height: 640 });
  const cards = await p.evaluate(() => [...document.querySelectorAll("#sesScroll .ses")].map((c) => c.querySelector("b").textContent + "|" + c.querySelector(".ses-st").textContent));
  check(cards.length === 4 && cards.includes("auto-shorts-gen|작업 중") && cards.includes("long-video-gen|끝남"), "ses tab cards: " + JSON.stringify(cards));
  await p.screenshot({ path: path.join(OUT, "ses-tab.png") });
  await p.evaluate(() => closeUI()); await p.clock.runFor(800);
  await p.setViewportSize({ width: 250, height: 200 });

  // E: 도구가 오래 멈춰 있으면 '허락 기다림' 알림 (A는 허락 안 묻는 모드라 계속 작업 중)
  await p.clock.runFor(30000);
  check(await st(ids.E) === "working", "E still working at 35s");
  await p.clock.runFor(30000);
  check(await st(ids.E) === "waiting", "E waiting after 65s: " + await st(ids.E));
  check(await st(ids.A) === "working", "A (bypass mode) still working: " + await st(ids.A));
  let bb = await bubble();
  check(/dot-gen 세션이 1분 넘게 멈춰 있어요\. 허락을 기다리는 것 같아요 \(Bash: npm test\)/.test(bb), "waiting bubble: " + bb);
  check((await p.evaluate(() => window.__notes || [])).some((x) => /dot-gen/.test(x)), "waiting Windows notification");
  await closeBubble();

  // A: 끝남 + 데스크톱 앱 한 줄 요약 → 끝났어요 알림
  const now1 = await p.evaluate(() => Date.now());
  await p.evaluate((now) => {
    const W = window.__ses, L = W.L;
    W.add("C--Users-tester-auto-shorts-gen", A, [L.result(A, ca, now - 3000, "t1"), L.text(A, ca, now - 1000, "자막 3개를 만들었어요. 확인해 보세요.")], now - 1000);
    W.live["1111"].json.status = "idle"; W.live["1111"].json.statusUpdatedAt = now - 900;
    W.desk["C:\\x\\local_a.json"] = { mtime: now, json: { sessionId: "local_a", cliSessionId: A, title: "자막 자동 생성", cwd: ca, isArchived: false, permissionMode: "bypassPermissions", postTurnSummary: { status_category: "completed", status_detail: "자막 3개 생성 완료", needs_action: "" }, lastTurnReport: "자막 3개를 만들었어요." } };
  }, now1);
  await p.clock.runFor(9000);
  check(await st(ids.A) === "done", "A done: " + await st(ids.A));
  bb = await bubble();
  check(/auto-shorts-gen 작업이 끝났어요\. 자막 3개 생성 완료/.test(bb), "done bubble uses app summary: " + bb);
  check((await p.evaluate(() => window.__notes || [])).some((x) => /auto-shorts-gen 작업이 끝났어요/.test(x)), "done Windows notification");
  const rA = await p.evaluate(() => window.__ses.reads.filter((r) => r.p.includes("aaaa-1")).map((r) => r.from));
  check(rA.length >= 2 && rA[0] === 0 && rA[rA.length - 1] > 0, "A read incrementally: " + JSON.stringify(rA));
  const a2 = await p.evaluate(() => Ses.view(Ses.find("auto-shorts-gen"), true));
  check(a2.title === "자막 자동 생성" && /자막 3개를 만들었어요/.test(a2.lastReply || "") && a2.todo, "A keeps title/todo after incremental read");
  // 보기 버튼 → 세션 탭
  await p.evaluate(() => { const b = [...document.querySelectorAll("#bubble button")].find((x) => x.textContent === "보기"); b && b.click(); });
  await p.clock.runFor(800);
  check(await p.evaluate(() => S.view === "ses" && S.mode === "panel"), "bubble '보기' opens session tab");
  await p.evaluate(() => closeUI()); await p.clock.runFor(800);

  // B: 짧은 대답(1분 미만)은 '끝났어요' 알림 안 함
  const nb = await p.evaluate(() => (window.__notes || []).length);
  let now2 = await p.evaluate(() => Date.now());
  await p.evaluate((now) => { const W = window.__ses, L = W.L; W.add("C--Users-tester-long-video-gen", B, [L.prompt(B, cb, now, "고마워")], now); W.live["2222"].json.status = "busy"; }, now2);
  await p.clock.runFor(21000);
  check(await st(ids.B) === "working", "B working again");
  now2 = await p.evaluate(() => Date.now());
  await p.evaluate((now) => { const W = window.__ses, L = W.L; W.add("C--Users-tester-long-video-gen", B, [L.text(B, cb, now, "천만에요.")], now); W.live["2222"].json.status = "idle"; }, now2);
  await p.clock.runFor(9000);
  check(await st(ids.B) === "done", "B done again");
  check((await p.evaluate(() => (window.__notes || []).length)) === nb, "short turn: no alert");

  // A: 다시 일하다가 '확인 필요'(blocked)로 끝남
  let now3 = await p.evaluate(() => Date.now());
  await p.evaluate((now) => { const W = window.__ses, L = W.L; W.add("C--Users-tester-auto-shorts-gen", A, [L.prompt(A, ca, now, "업로드도 해 줘")], now); W.live["1111"].json.status = "busy"; }, now3);
  await p.clock.runFor(8000);
  check(await st(ids.A) === "working", "A working (2nd turn)");
  await p.clock.runFor(70000);
  now3 = await p.evaluate(() => Date.now());
  await p.evaluate((now) => {
    const W = window.__ses, L = W.L;
    W.add("C--Users-tester-auto-shorts-gen", A, [L.text(A, ca, now - 500, "유튜브 로그인이 필요해요.")], now - 500);
    W.live["1111"].json.status = "idle";
  }, now3);
  await p.clock.runFor(8000);
  check(!/확인이 필요해요|작업이 끝났어요/.test(await bubble()), "desktop session: waits for app summary before alert");
  await p.evaluate((now) => { window.__ses.desk["C:\\x\\local_a.json"] = { mtime: now + 8500, json: { sessionId: "local_a", cliSessionId: A, title: "자막 자동 생성", cwd: ca, permissionMode: "bypassPermissions", postTurnSummary: { status_category: "blocked", status_detail: "업로드 전 로그인 필요", needs_action: "유튜브에 다시 로그인해 주세요" } } }; }, now3);
  await p.clock.runFor(8000);
  check(await st(ids.A) === "needs", "A needs: " + await st(ids.A));
  bb = await bubble();
  check(/auto-shorts-gen: 확인이 필요해요\. 유튜브에 다시 로그인해 주세요/.test(bb), "needs bubble: " + bb);
  await closeBubble();

  // 채팅 도구
  await p.evaluate(() => openUI()); await p.clock.runFor(800);
  await p.evaluate(() => send("다른 세션 뭐 해?"));
  await p.clock.runFor(3000);
  const tl = await p.evaluate(() => window.__sesTool);
  check(tl && tl.sessions && tl.sessions.length === 4 && tl.sessions[0].folder, "claude_sessions list: " + (tl && tl.sessions && tl.sessions.map((x) => x.folder + ":" + x.state).join(",")));
  const pre = await p.evaluate(() => window.__lastSample.input[0].content);
  check(/# 이 PC의 다른 Claude Code 세션/.test(pre) && /auto-shorts-gen: 확인 필요/.test(pre), "preamble lists active sessions");
  check((await p.evaluate(() => window.__lastSample.opts.tools)).includes("claude_sessions"), "tool offered");
  await p.evaluate(() => send("'dot-gen' 세션 다른 세션 자세히"));
  await p.clock.runFor(3000);
  const t2 = await p.evaluate(() => window.__sesTool);
  check(t2 && t2.session && t2.session.folder === "dot-gen" && t2.session.waitingTool === "Bash: npm test" && t2.session.recent.length >= 1, "claude_sessions detail: " + JSON.stringify(t2 && t2.session).slice(0, 200));

  // 설정에서 끄면 더 안 읽음
  const lists = await p.evaluate(() => window.__ses.lists);
  await p.evaluate(() => { S.settings.sesWatch = false; clearTimeout(Ses.timer); });
  await p.clock.runFor(60000);
  check((await p.evaluate(() => window.__ses.lists)) === lists, "watch off: no more scans");

  check(errors.length === 0, "no page errors: " + errors.join(" | "));
  await browser.close();
  console.log(failures ? `\n${failures} FAILED` : "\nALL PASS");
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
