// 2차 ① 웹 검색·링크 읽기: DuckDuckGo(키 없음), Tavily(키), 페이지 본문 뽑기, 한도, 웹 뒤 명령 확인, 출처 표시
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
async function ask(p, text) { const n = await p.$$eval(".msg.bot", (x) => x.length); await p.fill("#input", text); await p.press("#input", "Enter"); await p.waitForFunction((n) => document.querySelectorAll(".msg.bot").length > n, n); await idle(p); }

(async () => {
  const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  const ctx = await browser.newContext({ viewport: { width: 460, height: 700 }, locale: "ko-KR", timezoneId: "Asia/Seoul" });
  const p = await ctx.newPage();
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text()); });
  await p.addInitScript(MOCK);
  await p.goto(PAGE);
  await p.click("text=권한 허용하기");
  await p.waitForFunction(() => window.__tray);
  check(await p.evaluate(() => window.__perm.notifications === "granted"), "notifications permission requested with the others");

  // 1) 키 없음 → DuckDuckGo
  await ask(p, "오늘 서울 날씨 어때?");
  const r1 = await p.evaluate(() => window.__webRes);
  check(r1 && r1.engine === "duckduckgo" && r1.results.length === 2, "DDG search parsed 2 results (ad skipped): " + JSON.stringify(r1 && r1.results && r1.results.map((x) => x.url)));
  check(r1.results[0].url === "https://weather.example.kr/seoul" && r1.results[0].snippet.includes("맑음"), "DDG redirect link decoded + snippet");
  check(String(r1.note).includes("지시"), "web results carry 'data only' note");
  const ddgCfg = await p.evaluate(() => window.__ddgCfg);
  check(/user-agent = "Mozilla/.test(ddgCfg) && /location/.test(ddgCfg) && /compressed/.test(ddgCfg), "DDG request uses browser UA, follows redirects");
  check(await p.isVisible(".chip.ok >> text=검색: 서울 날씨 · 결과 2개"), "search chip shows query and count");
  const src = await p.$$eval(".msg.bot:last-child .srcs a", (a) => a.map((x) => x.getAttribute("href")));
  check(src.length === 0, "answer already cites its source: no duplicate row");
  check(await p.isVisible(".msg.bot:last-child .md a[href='https://weather.example.kr/seoul']"), "cited link clickable in answer");
  const s1 = await p.evaluate(() => window.__lastSample);
  check(s1.opts.tools.includes("web_search") && s1.opts.tools.includes("read_page"), "web tools offered");
  check(s1.input[0].content.includes("web_search") && !s1.input[0].content.includes("인터넷 검색은 못 해요"), "prompt explains web tools");
  await p.screenshot({ path: OUT + "/w1-search.png" });

  // 2) DDG 막힘 → Tavily 키 안내
  await p.evaluate(() => { window.__ddgBlock = true; });
  await ask(p, "내일 날씨는?");
  const r2 = await p.evaluate(() => window.__webRes);
  check(r2.error && r2.error.includes("Tavily") && r2.error.includes("설정"), "blocked DDG tells to add Tavily key: " + r2.error);
  await p.evaluate(() => { window.__ddgBlock = false; });
  // html 판만 막히면 lite 판으로
  await p.evaluate(() => { window.__ddgHtmlBlock = true; });
  await ask(p, "모레 날씨는?");
  const r2b = await p.evaluate(() => window.__webRes);
  check(r2b.engine === "duckduckgo" && r2b.results[0] && r2b.results[0].url === "https://lite.example.kr/w" && r2b.results[0].snippet === "라이트 요약", "falls back to DDG lite: " + JSON.stringify(r2b.results || r2b.error));
  check(/request = "POST"/.test(await p.evaluate(() => window.__liteCfg)), "lite uses POST form");
  await p.evaluate(() => { window.__ddgHtmlBlock = false; });

  // 3) 설정에서 Tavily 키 저장 → Tavily 검색
  await p.click("#tabs >> text=설정");
  await p.waitForSelector("#setScroll h3:text-is('웹 검색')");
  check((await p.textContent("#setScroll")).includes("DuckDuckGo (키 없음"), "settings shows keyless engine");
  await p.fill("#setScroll input[type=password]", "tvly-good");
  await p.click("#setScroll button:text-is('저장') >> nth=0");
  await p.waitForFunction(() => S.settings.tavilyKey === "tvly-good");
  await p.waitForTimeout(400);
  const setJson = await p.evaluate(() => JSON.parse(window.__files.get("C:/Users/tester/Documents/companion/settings.json")));
  check(setJson.tavilyKey === "tvly-good", "Tavily key saved to settings.json");
  check((await p.textContent("#setScroll")).includes("Tavily (키 있음)"), "settings shows Tavily engine");
  await p.click("#setScroll >> text=검색 시험");
  await p.waitForFunction(() => /결과 \d개|실패|막혔/.test(document.querySelector("#setScroll").textContent));
  check((await p.textContent("#setScroll")).includes("tavily 결과 2개"), "search test button works");
  await p.screenshot({ path: OUT + "/w2-settings.png", fullPage: true });
  await p.click("#tabs >> text=대화");
  await ask(p, "서울 날씨 다시");
  const r3 = await p.evaluate(() => window.__webRes);
  check(r3.engine === "tavily" && r3.results[0].title === "T: 서울 날씨", "Tavily used when key set");
  const tcfg = await p.evaluate(() => window.__tavilyCfg);
  check(/request = "POST"/.test(tcfg) && /Content-Type: application\/json/.test(tcfg) && /max_results/.test(tcfg), "Tavily POST JSON with bearer key");
  // 잘못된 키
  await p.evaluate(() => { S.settings.tavilyKey = "tvly-bad"; });
  await ask(p, "날씨 또");
  check(((await p.evaluate(() => window.__webRes)).error || "").includes("키가 맞지 않아요"), "bad Tavily key explained");
  await p.evaluate(() => { S.settings.tavilyKey = ""; });

  // 4) 링크 읽기 (UTF-8 / EUC-KR / 스크립트 페이지 / PDF / 404)
  await ask(p, "링크요약 https://news.example.com/a");
  const rd = await p.evaluate(() => window.__readRes);
  check(rd.title === "첫눈 소식" && String(rd.content).includes("# 서울에 첫눈") && String(rd.content).includes("- 항목 하나"), "page text extracted with headings/lists: " + String(rd.content || rd.error).slice(0, 60));
  check(!String(rd.content).includes("alert") && !String(rd.content).includes("사이트 메뉴") && !String(rd.content).includes("푸터"), "script/nav/footer removed");
  check(!rd.hint, "no JS-page hint for a real article");
  const rcfg = await p.evaluate(() => window.__readCfg);
  check(/output = "C:\\\\Users/.test(rcfg) && /max-filesize = 6000000/.test(rcfg), "page saved via curl output file with size cap");
  check(await p.evaluate(() => ![...window.__files.keys()].some((k) => k.includes("/tmp/page-"))), "temp page file cleaned up");
  const srcs2 = await p.$$eval(".msg.bot:last-child .srcs a", (a) => a.map((x) => x.textContent));
  check(srcs2.includes("news.example.com"), "read page listed as source");
  await ask(p, "링크요약 https://euc.example.kr/n");
  const euc = await p.evaluate(() => window.__readRes);
  check(euc.title === "옛날 뉴스" && String(euc.content).includes("서울에 첫눈이 내렸습니다") && !String(euc.content).includes("메뉴"), "EUC-KR page decoded: " + String(euc.content || euc.error || "").slice(0, 40));
  await ask(p, "링크요약 https://spa.example.com/");
  const spa = await p.evaluate(() => window.__readRes);
  check(spa.hint && spa.hint.includes("Alt+Shift+D"), "script-only page suggests screen capture");
  await ask(p, "링크요약 https://files.example.com/a.pdf");
  check(((await p.evaluate(() => window.__readRes)).error || "").includes("HTML"), "PDF refused politely");
  await ask(p, "링크요약 https://gone.example.com/");
  check(((await p.evaluate(() => window.__readRes)).error || "").includes("404"), "404 reported");
  await ask(p, "링크요약 https://x.example.com/ 대신 file:///C:/Windows/win.ini");
  await p.evaluate(() => {});
  const bad = await p.evaluate(() => Web.read("file:///C:/Windows/win.ini").then(() => "ok", (e) => e.message));
  check(bad.includes("http"), "non-http URL refused");

  // 5) 한도: 검색 3번, 읽기 4개
  await ask(p, "검색한도 시험");
  const lim = await p.evaluate(() => window.__limitRes);
  check(!lim[2].error && lim[3].error && lim[3].error.includes("검색 한도"), "4th search refused");
  check(!lim[7].error && lim[8].error && lim[8].error.includes("읽기 한도"), "5th page read refused");
  await ask(p, "검색한도 다시");
  check(!(await p.evaluate(() => window.__limitRes))[0].error, "limits reset next question");

  // 6) 웹 자료를 읽은 뒤에는 읽기 명령도 확인 카드
  await p.fill("#input", "웹후명령 해 봐"); await p.press("#input", "Enter");
  await p.waitForSelector(".confirm:not(.done)");
  check((await p.textContent(".confirm:not(.done)")).includes("Get-ChildItem"), "read-only command needs confirm after web content");
  await p.click(".confirm:not(.done) button:text-is('취소')");
  await idle(p);
  check(JSON.stringify(await p.evaluate(() => window.__afterWeb)).includes("cancelled"), "cancel reported");
  await ask(p, "홈 폴더 목록 보여줘");
  check((await p.$$(".confirm:not(.done)")).length === 0, "without web, read-only command runs directly again");

  // 7) 저장된 대화를 다시 그려도 출처가 남음
  await p.evaluate(() => renderChat());
  check((await p.$$(".srcs a")).length >= 1, "sources persist in chat history");
  check(errors.length === 0, "no page errors: " + errors.join(" | "));
  await browser.close();
  console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
