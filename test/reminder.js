// 2차 ② 할 일·알림: 가짜 시계로 정시 알림, 10분 뒤 다시, 꺼져 있던 동안 지난 알림, 매일 반복, 할 일 창, 채팅 바 중 알림
const { chromium } = require("/opt/node22/lib/node_modules/playwright");
const fs = require("fs");
const path = require("path");
const DIR = __dirname;
const PAGE = "file://" + path.resolve(DIR, process.env.APP || "../index.html");
const MOCK = fs.readFileSync(path.join(DIR, "mock.js"), "utf8");
const OUT = path.join(DIR, "shots"); fs.mkdirSync(OUT, { recursive: true });
let failures = 0;
const check = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) failures++; };
const TODOS = "C:/Users/tester/Documents/companion/todos.json";
const T0 = new Date("2026-12-08T14:00:00+09:00");
const at = (h, m, dayOff = 0) => new Date(T0.getTime() + dayOff * 864e5 + ((h - 14) * 60 + m) * 60000).toISOString();
const idle = (p) => p.waitForFunction(() => document.querySelector("#send").title === "보내기" && !S.busy);
const todos = async (p) => { await p.waitForTimeout(350); return p.evaluate((f) => JSON.parse(window.__files.get(f) || '{"items":[]}').items, TODOS); };
const bubble = (p) => p.evaluate(() => (document.documentElement.classList.contains("talk") ? document.querySelector("#bubble").textContent : ""));

(async () => {
  const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  const ctx = await browser.newContext({ viewport: { width: 250, height: 200 }, locale: "ko-KR", timezoneId: "Asia/Seoul" });
  const p = await ctx.newPage();
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text()); });
  await p.clock.install({ time: T0 });
  const preset = { items: [
    { id: "tmiss1", text: "점심 약 먹기", due: at(13, 0), repeat: null, done: false, created: at(9, 0), firedAt: null, snooze: null },
    { id: "tdaily", text: "채널 현황 보기", due: at(9, 0), repeat: "daily", done: false, created: at(8, 0), firedAt: null, snooze: null },
    { id: "tfut", text: "저녁 업로드 확인", due: at(19, 0), repeat: null, done: false, created: at(9, 0), firedAt: null, snooze: null },
  ] };
  await p.addInitScript(`window.__preset = true; window.__presetFiles = ${JSON.stringify({ [TODOS]: JSON.stringify(preset) })};` + MOCK);
  await p.goto(PAGE);
  await p.waitForFunction(() => document.documentElement.classList.contains("pet"));

  // 1) 켤 때 놓친 알림 2개를 모아서 한 번에
  await p.waitForFunction(() => /놓친 알림 2개/.test(document.querySelector("#bubble").textContent), null, { timeout: 8000 });
  check((await bubble(p)).includes("점심 약 먹기") && (await bubble(p)).includes("채널 현황 보기"), "missed reminders grouped in one bubble");
  const notes0 = await p.evaluate(() => window.__notes || []);
  check(notes0.length === 1 && notes0[0].includes("놓친 알림 2개"), "one Windows notification for missed: " + JSON.stringify(notes0));
  let t = await todos(p);
  check(t.find((x) => x.id === "tdaily").due === at(9, 0, 1), "missed daily rolled to tomorrow 09:00");
  check(!!t.find((x) => x.id === "tmiss1").firedAt && !t.find((x) => x.id === "tmiss1").done, "missed one-off marked fired but not done");
  const b1 = await p.evaluate(() => window.__bounds());
  const bb1 = await p.evaluate(() => document.querySelector("#bubble").getBoundingClientRect().toJSON());
  check(b1.height > 120 && bb1.top >= 0 && bb1.bottom < b1.height - 60 && b1.y + b1.height === 1040, "reminder bubble window grows to fit the buttons: " + JSON.stringify(b1) + " bubble " + JSON.stringify(bb1));
  await p.screenshot({ path: OUT + "/r1-missed.png" });
  // 잡담이 알림 말풍선을 덮지 않음
  await p.evaluate(() => Pet.say("잡담"));
  check((await bubble(p)).includes("놓친 알림"), "chatter does not replace reminder bubble");
  await p.click("#bubble button:text-is('닫기')");
  await p.waitForFunction(() => !document.documentElement.classList.contains("talk"));
  check(true, "close button dismisses bubble");

  // 2) 채팅으로 "2분 뒤에 알려줘"
  await p.evaluate(() => window.__hotkeys["Alt+Shift+S"]());
  await p.waitForFunction(() => document.documentElement.classList.contains("bar"));
  await p.setViewportSize({ width: 540, height: 300 });
  await p.fill("#input", "2분 뒤에 알려줘 물 마시라고"); await p.press("#input", "Enter");
  await idle(p);
  const add = await p.evaluate(() => window.__addRes);
  check(add && add.saved && add.saved.text === "물 마시기" && add.saved.when === "오늘 14:02", "add_reminder saved: " + JSON.stringify(add));
  const s1 = await p.evaluate(() => window.__lastSample);
  check(s1.opts.tools.includes("add_reminder") && s1.opts.tools.includes("list_reminders") && s1.opts.tools.includes("done_reminder"), "reminder tools offered");
  check(s1.input[0].content.includes("남은 할 일") && s1.input[0].content.includes("[tfut] 저녁 업로드 확인"), "pending todos in prompt");
  t = await todos(p);
  check(t.some((x) => x.text === "물 마시기" && x.due), "todos.json written");
  // 채팅 바가 열려 있는 동안 시각이 지나면: 말풍선은 기다렸다가 캐릭터로 돌아갈 때
  await p.clock.fastForward("02:30");
  await p.waitForFunction(() => (window.__notes || []).some((n) => n.includes("물 마시기")), null, { timeout: 5000 });
  check(true, "Windows notification sent at due time even while chatting");
  check(await p.evaluate(() => S.mode === "bar" && !document.documentElement.classList.contains("talk")), "no bubble while chat bar is open");
  await p.focus("#input"); await p.keyboard.press("Escape");
  await p.waitForFunction(() => /물 마시기/.test(document.querySelector("#bubble").textContent) && document.documentElement.classList.contains("talk"), null, { timeout: 5000 });
  check(true, "queued reminder shows when back to character");
  await p.setViewportSize({ width: 250, height: 200 });
  await p.waitForTimeout(100);
  await p.screenshot({ path: OUT + "/r2-reminder.png" });

  // 3) 10분 뒤 → 다시 알림 → 했어요
  await p.click("#bubble button:text-is('10분 뒤')");
  t = await todos(p);
  const water = () => t.find((x) => x.text === "물 마시기");
  check(water().snooze && !water().done, "snoozed 10 minutes");
  await p.clock.fastForward("05:00");
  await p.waitForTimeout(200);
  check(!(await bubble(p)).includes("물 마시기"), "not yet after 5 minutes");
  await p.clock.fastForward("05:30");
  await p.waitForFunction(() => /물 마시기/.test(document.querySelector("#bubble").textContent) && document.documentElement.classList.contains("talk"), null, { timeout: 5000 });
  check(true, "snoozed reminder fires again after 10 minutes");
  await p.click("#bubble button:text-is('했어요')");
  await p.waitForTimeout(300);
  t = await todos(p);
  check(water().done && water().doneAt, "했어요 marks done");

  // 4) 캐릭터를 누르면(버튼 없이) 알림은 사라지지 않고 다시 나온다
  await p.evaluate(() => Todo.add({ text: "클릭 시험", in_minutes: 1 }));
  await p.clock.fastForward("01:20");
  await p.waitForFunction(() => /클릭 시험/.test(document.querySelector("#bubble").textContent), null, { timeout: 5000 });
  await p.evaluate(() => Pet.click());
  await p.waitForFunction(() => document.documentElement.classList.contains("bar"));
  check(await p.evaluate(() => Remind.q.some((r) => r.it && r.it.text === "클릭 시험")), "reminder requeued when bubble closed by opening chat");
  await p.keyboard.press("Escape");
  await p.waitForFunction(() => /클릭 시험/.test(document.querySelector("#bubble").textContent) && document.documentElement.classList.contains("talk"), null, { timeout: 5000 });
  check(true, "reminder comes back after chat closes");
  await p.click("#bubble button:text-is('했어요')");

  // 5) 매일 반복: 다음 날 9시
  await p.evaluate(() => { const it = Todo.items.find((x) => x.id === "tdaily"); it.due = new Date(Date.now() + 90000).toISOString(); Todo.save(); });
  await p.clock.fastForward("02:00");
  await p.waitForFunction(() => /채널 현황 보기/.test(document.querySelector("#bubble").textContent), null, { timeout: 5000 });
  t = await todos(p);
  const d = t.find((x) => x.id === "tdaily");
  check(!d.done && Date.parse(d.due) - Date.now() > 23 * 3600e3, "daily fires and moves to next day");
  await p.click("#bubble button:text-is('했어요')");
  t = await todos(p);
  check(!t.find((x) => x.id === "tdaily").done, "daily stays active after 했어요");

  // 6) 지난 시각 거절, 매일 아침 9시 추가, 목록, 완료, 지우기(확인)
  await p.evaluate(() => window.__hotkeys["Alt+Shift+S"]());
  await p.waitForFunction(() => document.documentElement.classList.contains("bar"));
  await p.setViewportSize({ width: 540, height: 400 });
  await p.fill("#input", "지난시각 시험"); await p.press("#input", "Enter"); await idle(p);
  check(((await p.evaluate(() => window.__addRes)).error || "").includes("지난 시각"), "past time refused");
  await p.fill("#input", "매일 아침 9시에 채널 현황 알려줘"); await p.press("#input", "Enter"); await idle(p);
  const a2 = await p.evaluate(() => window.__addRes);
  check(a2.saved && a2.saved.repeat === "매일" && /^내일 09:00$/.test(a2.saved.when), "daily 09:00 → tomorrow 09:00: " + JSON.stringify(a2.saved));
  await p.fill("#input", "할 일 뭐 있어?"); await p.press("#input", "Enter"); await idle(p);
  const ls = await p.evaluate(() => window.__listRes);
  check(ls.count >= 3 && ls.items.some((x) => x.text === "저녁 업로드 확인" && x.state === "예정") && ls.items.some((x) => x.text === "점심 약 먹기" && x.state === "지남"), "list_reminders shows states");
  await p.fill("#input", "할일지워 채널"); await p.press("#input", "Enter");
  await p.waitForFunction(() => document.querySelector(".confirm:not(.done)") || window.__rmRes);
  const rm1 = await p.evaluate(() => window.__rmRes);
  check(rm1 && rm1.error && rm1.error.includes("여러 개"), "ambiguous match asks for id");
  await idle(p);
  await p.keyboard.press("Escape");

  // 7) 할 일 창 (오른쪽 클릭 메뉴)
  await p.waitForFunction(() => document.documentElement.classList.contains("pet"));
  await p.evaluate(() => { Pet.hush("timeout"); Remind.q = []; Remind.cur = null; });
  await p.click("#petCv", { button: "right" });
  const menu = await p.evaluate(() => window.__menu.map((i) => i.label));
  check(menu.includes("할 일") && menu.includes("복사한 글로 묻기"), "menu has 할 일 / 복사한 글로 묻기");
  await p.evaluate(() => window.__menu.find((i) => i.label === "할 일").click());
  await p.waitForFunction(() => S.mode === "panel" && S.view === "todo");
  await p.setViewportSize({ width: 440, height: 640 });
  await p.fill("#tdText", "창에서 추가한 일");
  await p.fill("#tdWhen", "2026-12-09T10:30");
  await p.click("#todoScroll button:text-is('추가')");
  await p.waitForTimeout(300);
  t = await todos(p);
  const added = t.find((x) => x.text === "창에서 추가한 일");
  check(added && added.due === new Date("2026-12-09T10:30:00+09:00").toISOString(), "todo added from panel form");
  const txt = await p.textContent("#todoScroll");
  check(txt.includes("창에서 추가한 일") && txt.includes("10:30") && txt.includes("지남"), "panel list shows due + overdue");
  await p.screenshot({ path: OUT + "/r3-todo-panel.png" });
  const rowCb = await p.$(".todo:has-text('창에서 추가한 일') input[type=checkbox]");
  await rowCb.click();
  await p.waitForTimeout(250);
  t = await todos(p);
  check(t.find((x) => x.text === "창에서 추가한 일").done, "checkbox marks done");
  await p.click("#todoScroll summary");
  await p.click(".todo:has-text('창에서 추가한 일') button.x");
  await p.waitForTimeout(250);
  t = await todos(p);
  check(!t.some((x) => x.text === "창에서 추가한 일"), "✕ deletes");
  // 큰 창이 열려 있을 때 알림 → 위쪽 알림 줄
  await p.evaluate(() => Todo.add({ text: "패널 알림", in_minutes: 1 }));
  await p.clock.fastForward("01:20");
  await p.waitForFunction(() => /패널 알림/.test(document.querySelector("#banner").textContent), null, { timeout: 5000 });
  await p.click("#banner button:text-is('했어요')");
  t = await todos(p);
  check(t.find((x) => x.text === "패널 알림").done, "banner reminder in panel works");

  // 8) 설정: 알림 섹션
  await p.click("#tabs >> text=설정");
  const st = await p.textContent("#setScroll");
  check(st.includes("할 일 알림") && st.includes("Windows 알림도 보내기") && st.includes("Alt+Shift+C"), "settings show notification + clip hotkey");
  await p.click("#setScroll button:text-is('알림 시험')");
  await p.waitForFunction(() => (window.__notes || []).some((n) => n.includes("시험")));
  check(true, "notification test button");
  // Windows 알림 끄기
  await p.evaluate(() => { S.settings.notifyWindows = false; window.__notes = []; Todo.add({ text: "조용한 알림", in_minutes: 1 }); });
  await p.clock.fastForward("01:20");
  await p.waitForFunction(() => /조용한 알림/.test(document.querySelector("#banner").textContent), null, { timeout: 5000 });
  check((await p.evaluate(() => window.__notes.length)) === 0, "no Windows notification when turned off");
  check(errors.length === 0, "no page errors: " + errors.join(" | "));
  await browser.close();
  console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
