// Several connected channels refreshed at once must each show their own data,
// even if concurrent curl calls get their stdin mixed up (seen on the real PC: 5 cards showed the same channel).
const { chromium } = require("/opt/node22/lib/node_modules/playwright");
const fs = require("fs");
let fails = 0;
const check = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
(async () => {
  const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  const pp = await browser.newPage({ viewport: { width: 440, height: 640 } });
  const YTDIR = "C:/Users/tester/Documents/companion/youtube";
  // stale, SWAPPED access tokens as a mixed-up earlier refresh would have saved them
  const accs = [1, 2, 3, 4, 5, 6].map((n) => ({ channelId: "UC_" + n, title: "채널" + n, refresh_token: "RT_" + n, access_token: "AT_1_old", expires_at: Date.now() + 3e6 }));
  await pp.addInitScript("window.__preset = true; window.__multi = true; window.__mixInput = true;" + fs.readFileSync(require("path").join(__dirname, "mock.js"), "utf8") +
    `;window.__dirs.add(${JSON.stringify(YTDIR)}); window.__dirs.add("C:/Users/tester/Documents/companion");
     window.__files.set(${JSON.stringify(YTDIR + "/client.json")}, JSON.stringify({ client_id: "x.apps.googleusercontent.com", client_secret: "s" }));
     window.__files.set(${JSON.stringify(YTDIR + "/accounts.json")}, ${JSON.stringify(JSON.stringify(accs))});`);
  await pp.goto("file://" + require("path").resolve(__dirname, process.env.APP || "../index.html"));
  await pp.waitForFunction(() => typeof YT !== "undefined" && YT.accounts && YT.accounts.length === 6, null, { timeout: 10000 });
  await pp.evaluate(() => YT.refresh(true));
  await pp.waitForFunction(() => !YT.busy, null, { timeout: 30000 });
  const res = await pp.evaluate(() => YT.accounts.map((a) => { const d = YT.data[a.channelId] || {}; return { id: a.channelId, title: a.title, got: d.channelId, dTitle: d.title, vid: d.videos && d.videos[0] && d.videos[0].title, err: d.error }; }));
  console.log(JSON.stringify(res));
  check(res.every((r) => !r.err), "no errors");
  check(res.every((r) => r.got === r.id && r.dTitle === r.title), "each card holds its own channel");
  check(new Set(res.map((r) => r.vid)).size === 6, "six different video lists");
  const saved = await pp.evaluate((p) => JSON.parse(window.__files.get(p)), YTDIR + "/accounts.json");
  check(saved.every((a, i) => a.title === "채널" + (i + 1) && String(a.access_token).startsWith("AT_" + (i + 1))), "saved tokens/titles belong to their own account");
  // tokens swapped in memory -> mismatch detected, token renewed, right channel kept
  await pp.evaluate(() => { const t = YT.accounts[0].access_token; for (const a of YT.accounts) { a.access_token = t; a.expires_at = Date.now() + 3e6; } });
  await pp.evaluate(() => YT.refresh(true)); await pp.waitForFunction(() => !YT.busy, null, { timeout: 30000 });
  const res2 = await pp.evaluate(() => YT.accounts.map((a) => (YT.data[a.channelId] || {}).channelId === a.channelId && !(YT.data[a.channelId] || {}).error));
  check(res2.every(Boolean), "swapped token detected and fixed " + JSON.stringify(res2));
  await browser.close();
  console.log(fails ? `${fails} FAILED` : "ALL PASS");
})();
