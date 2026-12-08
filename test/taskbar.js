// v28: 작업 표시줄에서 앱 칸 숨기기 (PowerShell로 창 찾기 → WS_EX_TOOLWINDOW + DeleteTab)
const { chromium } = require("/opt/node22/lib/node_modules/playwright");
const fs = require("fs"), path = require("path");
const PAGE = "file://" + path.resolve(__dirname, process.env.APP || "../index.html");
const MOCK = fs.readFileSync(path.join(__dirname, "mock.js"), "utf8");
let failures = 0;
const check = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) failures++; };
// 가짜 PowerShell: 창 목록과 Set 호출 기록
const HOOK = `
window.__tbSets = []; window.__tbLists = 0;
const b64 = (s) => btoa(String.fromCharCode(...new TextEncoder().encode(s)));
window.__psHook = (code) => {
  if (code.includes("[CcTb]::List()")) {
    window.__tbLists++;
    const b = window.__bounds(), t = window.__tbTitle || document.title;
    const rows = [
      ["111", 500, "claude", 1, 0x100, 0, "0,0,1920,1040", "Claude"],
      ["222", 500, "claude", 1, 0x8 | 0x80000, 0, [b.x, b.y, b.width, b.height].join(","), t],
      ["333", 900, "chrome", 1, 0x100, 0, "10,10,1200,800", document.title],
      ["444", 500, "claude", 0, 0, 0, "0,0,0,0", ""],
    ];
    if (window.__tbTwin) rows.push(["555", 500, "claude", 1, 0x8, 0, [b.x, b.y, b.width, b.height].join(","), t]);
    return "anc 500,4\\r\\n" + rows.map((r) => r.slice(0, 7).join("|") + "|" + b64(r[7])).join("\\r\\n") + "\\r\\n";
  }
  if (code.includes("[CcTb]::Set(")) {
    const m = code.match(/\\(@\\(([\\d,]+)\\) \\| ForEach-Object .*\\$(true|false)\\)/);
    window.__tbSets.push(m ? m[1] + ":" + m[2] : "?");
    return m ? m[1].split(",").map((h) => h + " 256>384 tab").join(" ; ") : "";
  }
  return null;
};`;
(async () => {
  const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const p = await ctx.newPage(); const errors = []; p.on("pageerror", (e) => errors.push(e.message));
  await p.addInitScript("window.__preset = true; window.__bird = true;" + MOCK + HOOK);
  await p.goto(PAGE);
  await p.waitForFunction(() => document.documentElement.classList.contains("pet"));
  await p.evaluate(() => { S.settings.petWalk = false; S.settings.petTalk = false; Pet.hush(); });
  check(await p.evaluate(() => DEFAULT_SETTINGS.hideTaskbar === true && S.settings.hideTaskbar === true), "setting on by default");
  check(await p.evaluate(() => S.trayOk === true && Taskbar.can()), "tray is up, so hiding is allowed");
  // 켠 뒤 1.5초에 첫 숨기기
  await p.waitForFunction(() => window.__tbSets.length >= 1, null, { timeout: 5000 });
  await p.waitForFunction(() => !Taskbar.busy);
  let sets = await p.evaluate(() => window.__tbSets);
  check(sets[0] === "222:true", "hides only our window (title + rect + topmost + same process) " + sets[0]);
  check(await p.evaluate(() => Taskbar.state === "hidden"), "state hidden");
  check(await p.evaluate(() => Dbg.lines.some((l) => l.includes("taskbar start hide claude:500"))), "debug.log line");

  // 고르기 규칙만 따로
  const pk = await p.evaluate(() => {
    const r = (hw, o) => ({ hw, pid: 500, proc: "claude", vis: true, ex: 0, owned: false, x: 0, y: 0, w: 1920, h: 1040, title: "", ...o });
    const want = { title: "클로드 비서", anc: [500], top: true, sf: 1.25, rect: { x: 0, y: 0, w: 1920, h: 1040 } };
    const main = r("1", { title: "Claude", ex: 0x100 });
    const ours = r("2", { title: "Other Title", ex: 8 });
    const out = {};
    out.noTitle = Taskbar.pick([main, ours], want).map((x) => x.hw).join();
    out.chromeOnly = Taskbar.pick([r("3", { pid: 900, title: "클로드 비서", x: 5, y: 5, w: 800, h: 600 })], { ...want, anc: [] }).map((x) => x.hw).join();
    out.tie = Taskbar.pick([r("4", { ex: 8 }), r("5", { ex: 8 })], { ...want, title: "x" }).map((x) => x.hw).join();
    out.weak = Taskbar.pick([r("6", { pid: 1, x: 300, y: 300, w: 10, h: 10 })], want).map((x) => x.hw).join();
    out.hiddenLoses = Taskbar.pick([r("7", { title: "클로드 비서", vis: false, ex: 8 }), r("8", { title: "클로드 비서", ex: 8 })], want).map((x) => x.hw).join();
    out.scaled = Taskbar.pick([r("9", { title: "?", x: 1003, y: 98, w: 600, h: 1300, ex: 8 })], { ...want, rect: { x: 1000, y: 100, w: 600, h: 1300 } }).map((x) => x.hw).join();
    return out;
  });
  check(pk.noTitle === "2", "title unknown: topmost window at our rect in our process wins over maximized Claude " + pk.noTitle);
  check(pk.chromeOnly === "3", "title alone (4) is enough when nothing else matches");
  check(pk.tie === "", "two equal weak matches: touch nothing");
  check(pk.weak === "", "nothing matching: touch nothing");
  check(pk.hiddenLoses === "8", "visible window preferred over hidden one");
  check(pk.scaled === "9", "a few physical pixels off still counts as our rect");

  // 제목이 달라도 찾는지 (실제 PC 창 제목을 모르니)
  await p.evaluate(() => { window.__tbTitle = "Claude App"; window.__tbSets = []; });
  await p.waitForFunction(() => !Taskbar.busy); await p.evaluate(() => Taskbar.sync("test"));
  sets = await p.evaluate(() => window.__tbSets);
  check(sets[0] === "222:true", "different native title: still finds our window by rect/topmost/process " + sets[0]);
  // 똑같은 창 두 개면 손대지 않음
  await p.evaluate(() => { window.__tbTwin = true; window.__tbSets = []; });
  await p.waitForFunction(() => !Taskbar.busy); await p.evaluate(() => Taskbar.sync("test"));
  check((await p.evaluate(() => window.__tbSets.length)) === 0 && (await p.evaluate(() => Taskbar.state)) === "notfound", "ambiguous: no change, state notfound");
  check(await p.evaluate(() => Dbg.lines.some((l) => l.startsWith && l.includes("taskbar notfound"))), "notfound writes the window list to debug.log once");
  await p.evaluate(() => { window.__tbTwin = false; window.__tbTitle = ""; });

  // 설정 화면: 끄면 되돌림, 켜면 다시 숨김
  await p.evaluate(() => renderSettings());
  check(await p.evaluate(() => !!document.querySelector("#tbRow input[type=checkbox]") && document.querySelector("#tbRow input").checked), "settings checkbox shown and checked");
  await p.evaluate(() => { window.__tbSets = []; document.querySelector("#tbRow input").click(); });
  await p.waitForFunction(() => window.__tbSets.length >= 1);
  check((await p.evaluate(() => window.__tbSets[0])) === "222:false", "turning off puts the taskbar button back");
  await p.waitForTimeout(400);
  const saved = await p.evaluate(() => JSON.parse(window.__files.get("C:/Users/tester/Documents/companion/settings.json")));
  check(saved.hideTaskbar === false, "off is saved");
  check(await p.evaluate(() => document.querySelector("#tbNote").textContent.includes("보여요")), "note says it is shown");
  await p.evaluate(() => { window.__tbSets = []; Taskbar.sync("tick"); });
  await p.waitForTimeout(300);
  check((await p.evaluate(() => window.__tbSets.length)) === 0 || (await p.evaluate(() => window.__tbSets[0])) === "222:false", "while off, ticks never hide");
  await p.evaluate(() => { window.__tbSets = []; renderSettings(); document.querySelector("#tbRow input").click(); });
  await p.waitForFunction(() => window.__tbSets.length >= 1);
  check((await p.evaluate(() => window.__tbSets[0])) === "222:true", "turning on hides again");

  // 트레이가 없으면 숨기지 않음 (앱을 다시 열 곳이 없어지므로)
  await p.evaluate(() => { S.trayOk = false; window.__tbLists = 0; window.__tbSets = []; });
  await p.evaluate(() => Taskbar.sync("test"));
  check((await p.evaluate(() => window.__tbLists + window.__tbSets.length)) === 0, "no tray: PowerShell not even called");
  await p.evaluate(() => renderSettings());
  check(await p.evaluate(() => document.querySelector("#tbNote").textContent.includes("트레이")), "no tray: note explains why");
  await p.evaluate(() => { S.trayOk = true; });

  // 창이 다시 보일 때 한 번 더
  await p.evaluate(() => { window.__tbSets = []; Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" }); document.dispatchEvent(new Event("visibilitychange")); });
  await p.waitForFunction(() => window.__tbSets.length >= 1, null, { timeout: 3000 });
  check((await p.evaluate(() => window.__tbSets[0])) === "222:true", "re-applied after the window is shown again");

  // 만든 PowerShell 모양
  const ps = await p.evaluate(() => [TB_LIST_PS, TB_SET_PS(["123", "evil;rm"], true)]);
  check(/\nAdd-Type -TypeDefinition @'\n[\s\S]*\n'@\n}/.test(ps[0]), "here-string delimiters on their own lines");
  check(ps[0].includes('.Append("\\n")') && !/Append\("\n"\)/.test(ps[0]), "C# newline escape survives the JS template");
  check(/@\(123,0\)/.test(ps[1]) && !ps[1].includes("evil"), "handles are numbers only");
  check(errors.length === 0, "no page errors " + errors.slice(0, 3).join(" | "));
  await browser.close();
  console.log(failures ? failures + " FAILED" : "ALL OK");
  process.exit(failures ? 1 : 0);
})();
