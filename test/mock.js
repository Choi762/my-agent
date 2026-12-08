// Fake Claude runtime (desktop + sample) for local testing in Chromium.
(() => {
  // v26: 시험에선 이펙트(알갱이·잔상·여는 움직임)를 끄고 웹 글꼴도 받지 않는다 (이펙트 시험은 window.__fx = true)
  if (!window.__fx) window.__noFx = true;
  window.__noFonts = true;
  const log = (window.__log = []);
  const L = (...a) => { log.push(a.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(" ")); };
  const HOME = "C:/Users/tester";
  const files = (window.__files = new Map());
  const norm = (p) => {
    p = String(p).replace(/\\/g, "/");
    if (p.startsWith("~/")) p = HOME + p.slice(1);
    else if (p === "~") p = HOME;
    else if (!/^[A-Za-z]:\//.test(p)) p = HOME + "/" + p;
    return p.replace(/\/+/g, "/").replace(/\/$/, "");
  };
  const dirs = (window.__dirs = new Set([HOME, HOME + "/Documents"]));
  if (window.__presetFiles) for (const [k, v] of Object.entries(window.__presetFiles)) { files.set(k, v); dirs.add(k.replace(/\/[^/]*$/, "")); }
  // 예전 시험들은 주황 캐릭터 기준 (새 캐릭터 시험은 window.__bird = true)
  { const SF = HOME + "/Documents/companion/settings.json";
    if (!window.__bird && !files.has(SF)) { files.set(SF, JSON.stringify({ petChar: "claude" })); dirs.add(HOME + "/Documents/companion"); } }
  try { Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (t) => { window.__copied = t; }, readText: async () => { throw new Error("NotAllowed"); } } }); } catch {}
  const today = new Date();
  const dk = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const tomorrow = new Date(Date.now() + 864e5);
  // status files
  const sf = (name, obj) => { dirs.add(HOME + "/companion-status"); files.set(HOME + "/companion-status/" + name, "\uFEFF" + JSON.stringify(obj)); };
  if (!window.__noStatus) {
    sf("쇼츠채널A.json", { channel: "쇼츠 채널 A", updated: new Date().toISOString(), videos: [
      { id: "a1", title: "오늘 올릴 영상 A", targetDate: dk(today), stage: "edit", note: "자막" },
      { id: "a2", title: "내일 영상 A", targetDate: dk(tomorrow), stage: "script" } ] });
    sf("채널B.json", { channel: "채널 B", updated: new Date(Date.now() - 4 * 864e5).toISOString(), videos: [
      { id: "b1", title: "밀린 영상 B", targetDate: "2026-12-01", stage: "voice" } ] });
    sf("broken.json", "not json{");
    files.set(HOME + "/companion-status/broken.json", "{oops");
  }
  const G = window.__preset ? "granted" : "prompt";
  window.__perm = { "full-access": G, overlay: G, shortcuts: G, "menu-bar": G, notifications: window.__noNotify ? "unavailable" : G };
  window.__hotkeys = {};
  let frame = true, transparent = !!window.__preset;
  let bounds = { x: 100, y: 100, width: 460, height: 700 };
  window.__bounds = () => bounds;
  let lastAuthState = null;
  const enc = (s) => btoa(String.fromCharCode(...new TextEncoder().encode(s)));
  const dec = (b) => new TextDecoder().decode(Uint8Array.from(atob(b), (c) => c.charCodeAt(0)));
  const dec16 = (b) => { const bin = atob(b); let s = ""; for (let i = 0; i < bin.length; i += 2) s += String.fromCharCode(bin.charCodeAt(i) | (bin.charCodeAt(i + 1) << 8)); return s; };
  const psStrings = (code) => [...code.matchAll(/FromBase64String\('([^']+)'\)/g)].map((m) => dec(m[1]));
  function fakeJpeg(kind) {
    const c = document.createElement("canvas"); c.width = 320; c.height = 180;
    const x = c.getContext("2d"); x.fillStyle = "#3355aa"; x.fillRect(0, 0, 320, 180); x.fillStyle = "#fff"; x.font = "24px sans-serif"; x.fillText("FAKE SCREEN", 80, 100);
    return c.toDataURL(kind === "png" ? "image/png" : "image/jpeg").split(",")[1];
  }
  function psRespond(code) {
    if (window.__psHook) { const r = window.__psHook(code, { dec, psStrings }); if (r != null) return r; }
    if (/GetFolderPath\('MyDocuments'\)/.test(code) && code.length < 80) return "C:\\Users\\tester\\Documents";
    if (/GetFolderPath\('MyPictures'\)/.test(code)) { dirs.add(HOME + "/Pictures"); dirs.add(HOME + "/Pictures/Screenshots"); return "C:\\Users\\tester\\Pictures"; }
    if (/ms-screenclip/.test(code)) {
      L("screenclip");
      if (window.__clipMode !== "cancel") setTimeout(() => {
        if (window.__clipMode === "clipboard") { window.__clipImg = fakeJpeg("png"); L("capture clipboard"); }
        else { files.set(norm(HOME + "/Pictures/Screenshots/스크린샷 " + Date.now() + ".png"), { b64: fakeJpeg("png") }); L("capture file"); }
      }, 700);
      return "";
    }
    if (/CcVoice/.test(code)) { L("win-h"); window.__winH = (window.__winH || 0) + 1; if (window.__onWinH) setTimeout(window.__onWinH, 30); return "sent 0 claude"; }
    if (/CcKey/.test(code)) {
      L("shot-keys");
      if (window.__shotMode !== "none") setTimeout(() => {
        if (window.__shotMode === "clipboard") window.__clipImg = fakeJpeg("png");
        else files.set(norm(HOME + "/Pictures/Screenshots/스크린샷 " + Date.now() + ".png"), { b64: fakeJpeg("png") });
        L("capture full taken");
      }, 300);
      return "sent";
    }
    if (/ccKeep/.test(code)) { L("clip-restore"); return "ok"; }
    if (/ContainsText\(\)/.test(code)) {
      L("clip-read", window.__clipKind || "text");
      if (window.__clipFail) throw new Error("clipboard blocked");
      if (window.__clipKind === "image") { const out = psStrings(code)[0]; files.set(norm(out), { b64: fakeJpeg("png") }); return "I"; }
      if (window.__clipKind === "none" || window.__clipText == null) return "N";
      return "T" + window.__clipText;
    }
    if (/Clipboard\]::GetImage/.test(code)) {
      if (window.__clipMode === "cancel") { window.__hostN = (window.__hostN || 0) + 1; return window.__hostN < 3 ? "none 1" : "none 0"; }
      if (!window.__clipImg) return "none 0";
      const out = psStrings(code)[0]; if (out) files.set(norm(out), { b64: window.__clipImg });
      return "H" + window.__clipImg.length + " 0";
    }
    if (/CopyFromScreen/.test(code)) {
      const p = psStrings(code)[0]; files.set(norm(p), { b64: fakeJpeg() }); L("capture", p); return "1600x900";
    }
    if (/CreateShortcut/.test(code)) return JSON.stringify([{ path: "C:\\Users\\tester\\AppData\\Roaming\\Microsoft\\Windows\\Start Menu\\Programs\\Claude Apps\\클로드 비서.lnk", target: "C:\\x\\claude.exe", args: "--app abc" }]);
    if (/Copy-Item/.test(code)) { L("copy-item", psStrings(code)); window.__startupOn = true; return ""; }
    if (/Remove-Item/.test(code)) { window.__startupOn = false; return ""; }
    if (/Test-Path -LiteralPath/.test(code) && /Startup/.test(code)) return window.__startupOn ? "on" : "off";
    if (/Start-Process/.test(code)) {
      const s = psStrings(code); L("start-process", s);
      const u = s.find((x) => x.startsWith("https://accounts.google.com"));
      if (u) lastAuthState = new URL(u).searchParams.get("state");
      return "";
    }
    if (code.trim() === "'ok'") return "ok";
    return "";
  }
  function fakeProc(script, args) {
    const ev = { data: [], err: [], exit: [], error: [], close: [] };
    const p = {
      pid: Promise.resolve(1234),
      stdout: { on: (e, f) => ev.data.push(f) },
      stderr: { on: (e, f) => ev.err.push(f) },
      on: (e, f) => (ev[e] || (ev[e] = [])).push(f),
      kill: async () => { L("kill"); ev.exit.forEach((f) => f(null, "SIGTERM")); },
      stdin: {
        write: async (data) => {
          for (const line of String(data).split("\n")) {
            if (!line) continue;
            const i = line.indexOf(" "); const id = line.slice(0, i); const code = dec(line.slice(i + 1));
            let out, ok = true;
            try { out = psRespond(code); } catch (e) { ok = false; out = e.message; }
            setTimeout(() => ev.data.forEach((f) => f(`${id} ${ok ? "OK" : "ERR"} ${enc(out)}\r\n`)), 30);
          }
        },
        end: async () => {},
      },
    };
    if (/READY/.test(script)) setTimeout(() => ev.data.forEach((f) => f("READY\r\n")), 50);
    if (/System\.Speech/.test(script)) {   // 음성 읽기 프로세스: 글을 기록하고 잠시 뒤 끝남
      window.__psSpoken = (window.__psSpoken || []).concat(psStrings(script));
      setTimeout(() => ev.exit.forEach((f) => f(0, null)), window.__psSpeakMs || 200);
    }
    if (/TcpListener/.test(script)) {
      setTimeout(() => ev.data.forEach((f) => f("LISTENING\r\n")), 50);
      const waitState = setInterval(() => {
        if (!lastAuthState) return; clearInterval(waitState);
        const first = `GET /?state=${lastAuthState}&code=4%2F0Abc&scope=x HTTP/1.1`;
        lastAuthState = null;
        setTimeout(() => ev.data.forEach((f) => f("REQ " + enc(first) + "\r\n")), 100);
      }, 50);
    }
    return p;
  }
  let chanN = 0;
  function multiRespond(cfg, url, data) {
    const ok = (o, st = 200) => JSON.stringify(o) + "\n__STATUS__" + st;
    const auth = (cfg.match(/Authorization: Bearer (\S+?)"/) || [])[1] || "";
    if (url.includes("oauth2.googleapis.com/token")) { const n = (data.match(/refresh_token=RT_(\d)/) || [])[1]; return ok({ access_token: "AT_" + n + "_" + Math.random().toString(36).slice(2, 6), expires_in: 3600 }); }
    const n = (auth.match(/^AT_(\d)/) || [])[1];
    if (!n) return ok({ error: { message: "bad token" } }, 401);
    if (url.includes("/channels")) return ok({ items: [{ id: "UC_" + n, snippet: { title: "채널" + n }, contentDetails: { relatedPlaylists: { uploads: "UU_" + n } }, statistics: { subscriberCount: String(n * 100), viewCount: "1", videoCount: "1" } }] });
    if (url.includes("/playlistItems")) return ok({ items: [{ contentDetails: { videoId: "c" + n + "v1" } }] });
    if (url.includes("/videos")) return ok({ items: [{ id: "c" + n + "v1", snippet: { title: "채널" + n + " 영상", publishedAt: new Date().toISOString() }, status: { privacyStatus: "public", uploadStatus: "processed" }, statistics: {} }] });
    if (url.includes("youtubeanalytics")) return ok({ rows: [[n, n, n, 0]] });
    return ok({ error: "unknown" }, 404);
  }
  const EUC_PAGE = "PGh0bWw+PGhlYWQ+PG1ldGEgY2hhcnNldD0iZXVjLWtyIj48dGl0bGU+v76zryC0ur26PC90aXRsZT48L2hlYWQ+PGJvZHk+PG5hdj643rS6ILjetLo8L25hdj48ZGl2IGlkPSJhcnRpY2xlQm9keSI+PHA+vK2/77+hIMO5tKvAzCCzu7fIvcC0z7TZLiCx4rvzw7vAuiC/wLTDILnjse7B9iC0q8DMIMDMvu7B+LTZsO0gueDH+73AtM+02S48L3A+PHA+tdHCsCC5rrTcwNS0z7TZLjwvcD48L2Rpdj48Zm9vdGVyPsD6wNuxxzwvZm9vdGVyPjwvYm9keT48L2h0bWw+";
  const DDG_HTML = '<html><body><div class="result results_links result--ad"><h2 class="result__title"><a class="result__a" href="https://ad.example.com">광고</a></h2></div>' +
    '<div class="result results_links"><h2 class="result__title"><a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fweather.example.kr%2Fseoul&amp;rut=abc">서울 날씨 - 기상 예보</a></h2><a class="result__snippet">오늘 서울 맑음, 최고 3도</a></div>' +
    '<div class="result results_links"><h2 class="result__title"><a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fnews.example.com%2Fa&amp;rut=x">뉴스 A</a></h2><a class="result__snippet">뉴스 요약</a></div></body></html>';
  window.__pages = {
    "https://news.example.com/a": { type: "text/html; charset=utf-8", body: '<html><head><title>첫눈 소식</title><script>alert(1)</script><style>p{}</style></head><body><header>사이트 메뉴</header><article><h1>서울에 첫눈</h1><p>오늘 아침 서울에 첫눈이 내렸어요. ' + "기온은 영하 2도였어요. ".repeat(30) + '</p><ul><li>항목 하나</li><li>항목 둘</li></ul></article><footer>푸터</footer></body></html>' },
    "https://euc.example.kr/n": { type: "text/html", b64: EUC_PAGE },
    "https://spa.example.com/": { type: "text/html", body: '<html><head><title>앱</title></head><body><div id="root"></div><script src="x.js"></script></body></html>' },
    "https://files.example.com/a.pdf": { type: "application/pdf", body: "%PDF-1.4" },
    "https://gone.example.com/": { status: 404, type: "text/html", body: "not found" },
  };
  function webRespond(cfg, url, data) {
    const out = (cfg.match(/^output = "(.*)"$/m) || [])[1];
    if (url.includes("api.tavily.com")) {
      window.__tavilyCfg = cfg;
      if (!/Authorization: Bearer tvly-good/.test(cfg)) return JSON.stringify({ detail: { error: "Unauthorized" } }) + "\n__STATUS__401\tapplication/json\t" + url;
      const q = JSON.parse(data.replace(/\\"/g, '"').replace(/\\\\/g, "\\")).query;
      return JSON.stringify({ query: q, results: [{ title: "T: " + q, url: "https://tavily.example.com/1", content: "tavily 요약", score: 0.9 }, { title: "두번째", url: "https://tavily.example.com/2", content: "둘", score: 0.5 }] }) + "\n__STATUS__200\tapplication/json\t" + url;
    }
    if (url.includes("html.duckduckgo.com")) {
      window.__ddgCfg = cfg;
      if (window.__ddgBlock || window.__ddgHtmlBlock) return "<html><body>Unfortunately, bots use DuckDuckGo too. anomaly</body></html>\n__STATUS__202\ttext/html\t" + url;
      return DDG_HTML + "\n__STATUS__200\ttext/html\t" + url;
    }
    if (url.includes("lite.duckduckgo.com")) {
      window.__liteCfg = cfg;
      if (window.__ddgBlock) return "<html><body>anomaly</body></html>\n__STATUS__202\ttext/html\t" + url;
      return '<html><body><table><tr><td>1.</td><td><a rel="nofollow" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Flite.example.kr%2Fw&amp;rut=1" class="result-link">라이트 결과</a></td></tr><tr><td></td><td class="result-snippet">라이트 요약</td></tr></table></body></html>\n__STATUS__200\ttext/html\t' + url;
    }
    const pg = window.__pages[url];
    if (out && pg) {
      window.__readCfg = cfg;
      files.set(norm(out), { b64: pg.b64 || enc(pg.body) });
      return "\n__STATUS__" + (pg.status || 200) + "\t" + pg.type + "\t" + url;
    }
    if (out) return "\n__STATUS__000\t\t" + url;
    return null;
  }
  function curlRespond(cfg) {
    if (window.__multi) { const url = (cfg.match(/^url = "(.*)"$/m) || [])[1]; const data = (cfg.match(/^data-binary = "(.*)"$/m) || [])[1] || ""; L("curl", url); return multiRespond(cfg, url, data); }
    const url = (cfg.match(/^url = "(.*)"$/m) || [])[1];
    const data = (cfg.match(/^data-binary = "(.*)"$/m) || [])[1];
    L("curl", url, data ? data.slice(0, 60) : "");
    const w = webRespond(cfg, url, data || ""); if (w != null) return w;
    const ok = (o, st = 200) => JSON.stringify(o) + "\n__STATUS__" + st;
    if (url.includes("oauth2.googleapis.com/token")) return ok({ access_token: "AT" + Math.random(), expires_in: 3600, refresh_token: data.includes("authorization_code") ? "RT1" : undefined, scope: "x" });
    if (url.includes("/channels")) return ok({ items: [{ id: "UC_A", snippet: { title: "쇼츠 채널 A" }, contentDetails: { relatedPlaylists: { uploads: "UU_A" } }, statistics: { subscriberCount: "1234", viewCount: "56789", videoCount: "88" } }] });
    if (url.includes("/playlistItems")) return ok({ items: [1, 2, 3, 4].map((n) => ({ contentDetails: { videoId: "v" + n } })) });
    if (url.includes("/videos")) {
      const at = (h) => { const d = new Date(); d.setHours(h, 0, 0, 0); return d; };
      const t1 = at(23); const t2 = new Date(at(18).getTime() + 864e5); const t3 = new Date(at(18).getTime() + 2 * 864e5);
      return ok({ items: [
        { id: "v1", snippet: { title: "예약 영상 오늘 밤", publishedAt: new Date().toISOString() }, status: { privacyStatus: "private", publishAt: t1.toISOString(), uploadStatus: "processed" }, statistics: {} },
        { id: "v2", snippet: { title: "예약 영상 내일", publishedAt: new Date().toISOString() }, status: { privacyStatus: "private", publishAt: t2.toISOString(), uploadStatus: "uploaded" }, statistics: {} },
        { id: "v3", snippet: { title: "모레 영상", publishedAt: new Date().toISOString() }, status: { privacyStatus: "private", publishAt: t3.toISOString(), uploadStatus: "processed" }, statistics: {} },
        { id: "v4", snippet: { title: "어제 공개된 영상", publishedAt: new Date(Date.now() - 864e5).toISOString() }, status: { privacyStatus: "public", uploadStatus: "processed" }, statistics: { viewCount: "321", likeCount: "12", commentCount: "3" } },
      ] });
    }
    if (url.includes("youtubeanalytics")) {
      if (url.includes("estimatedRevenue")) return ok({ error: { message: "Forbidden" } }, 403);
      return ok({ rows: [[12345, 6789, 20, 2]] });
    }
    return ok({ error: "unknown" }, 404);
  }
  const desktop = {
    install: { state: async () => "installed", request: async () => "installed" },
    permissions: {
      state: async (n) => (n ? window.__perm[n] : { ...window.__perm }),
      request: async (names) => { for (const n of names || Object.keys(window.__perm)) if (window.__perm[n] !== "unavailable") window.__perm[n] = "granted"; L("perm-request", names); return { ...window.__perm }; },
      manage: async () => L("manage"),
    },
    window: {
      getOptions: async () => ({ options: transparent ? { frame: false, transparent: true } : {}, applied: transparent ? { frame: false, transparent: true } : { frame: true } }),
      setOptions: async (o) => { L("setOptions", o); frame = false; return { applied: "now", reloading: false, options: o }; },
      place: async (p) => { L("place", p); bounds = { ...bounds, width: p.width || bounds.width, height: p.height || bounds.height }; return { width: bounds.width, height: bounds.height }; },
      show: async () => L("show"), hide: async () => L("hide"),
      getBounds: async () => ({ ...bounds }), setIgnoreMouseEvents: async (v) => { window.__ignore = v; }, setBounds: async (b) => { const d = window.__sbDelay ? (b.width === 72 || window.__bird ? window.__sbDelay : 5) : 0; if (d) await new Promise((r) => setTimeout(r, d)); bounds = { ...bounds, ...b }; if (window.__minH && bounds.height < window.__minH) bounds.height = window.__minH; if (window.__minW && bounds.width < window.__minW) bounds.width = window.__minW; if (window.__clampTop) { bounds.y = Math.max(0, Math.min(bounds.y, 1080 - bounds.height)); bounds.x = Math.max(0, Math.min(bounds.x, 1920 - bounds.width)); } if (window.__shiftY) bounds.y += window.__shiftY; window.__setBoundsN = (window.__setBoundsN || 0) + 1; },
    },
    Menu: { popup: async (items) => { window.__menu = items; L("menu", items.map((i) => i.label).join(",")); }, setApplicationMenu: async () => {} },
    app: { dock: { setIcon: async (u) => { L("setIcon", u.length); window.__icon = u; return { written: true }; } } },
    fs: {
      readFile: async (p, e) => {
        const k = norm(p); if (!files.has(k)) throw new Error("ENOENT: no such file " + k);
        const v = files.get(k);
        if (e === "base64") return typeof v === "object" ? v.b64 : enc(v);
        return typeof v === "object" ? atob(v.b64) : v;
      },
      writeFile: async (p, d) => { files.set(norm(p), String(d)); L("write", norm(p)); },
      appendFile: async (p, d) => { const k = norm(p); files.set(k, (files.get(k) || "") + d); },
      readdir: async (p) => {
        const k = norm(p); if (!dirs.has(k)) throw new Error("ENOENT: " + k);
        const out = new Map();
        for (const f of files.keys()) if (f.startsWith(k + "/")) { const rest = f.slice(k.length + 1); const n = rest.split("/")[0]; out.set(n, rest.includes("/")); }
        for (const d of dirs) if (d.startsWith(k + "/")) { const n = d.slice(k.length + 1).split("/")[0]; out.set(n, true); }
        return [...out].map(([name, isDir]) => ({ name, isFile: !isDir, isDirectory: isDir, isSymbolicLink: false }));
      },
      stat: async (p) => { const k = norm(p); if (files.has(k)) return { size: String(files.get(k)).length, isFile: true, isDirectory: false }; if (dirs.has(k)) return { size: 0, isFile: false, isDirectory: true }; throw new Error("ENOENT"); },
      lstat: async (p) => desktop.fs.stat(p),
      exists: async (p) => files.has(norm(p)) || dirs.has(norm(p)),
      mkdir: async (p) => { let k = norm(p); while (k.includes("/")) { dirs.add(k); k = k.replace(/\/[^/]*$/, ""); } },
      rm: async (p) => { files.delete(norm(p)); L("rm", norm(p)); },
      rmdir: async () => {}, rename: async () => {}, copyFile: async () => {}, realpath: async (p) => norm(p),
    },
    childProcess: {
      exec: async (cmd, opts = {}) => {
        if (cmd.startsWith("curl.exe -K -")) {
          if (window.__mixInput) { window.__lastIn = opts.input || ""; await new Promise((r) => setTimeout(r, 40)); return { stdout: curlRespond(window.__lastIn), stderr: "", code: 0, signal: null, truncated: false }; }
          return { stdout: curlRespond(opts.input || ""), stderr: "", code: 0, signal: null, truncated: false };
        }
        const m = cmd.match(/-EncodedCommand (\S+)/);
        const script = m ? dec16(m[1]) : cmd;
        L("exec", script.split("\n").slice(-4, -2).join(" | ").slice(0, 200));
        window.__lastExec = script;
        return { stdout: "fake output\r\n", stderr: "", code: 0, signal: null, truncated: false };
      },
      spawn: (cmd, args) => {
        const i = args.indexOf("-EncodedCommand");
        const script = i >= 0 ? dec16(args[i + 1]) : "";
        L("spawn", cmd, /READY/.test(script) ? "worker" : /TcpListener/.test(script) ? "listener" : "other");
        return fakeProc(script, args);
      },
    },
    pty: {},
    os: { platform: async () => "win32", arch: async () => "x64", homedir: async () => HOME, uptime: async () => (window.__uptime || 99999), info: async () => ({}) },
    shell: { openPath: async (p) => L("openPath", p), showItemInFolder: async () => {}, trashItem: async (p) => { L("trash", p); files.delete(norm(p)); } },
    screen: { getAllDisplays: async () => [{ id: 1, bounds: { x: 0, y: 0, width: 1920, height: 1080 }, workArea: { x: 0, y: 0, width: 1920, height: window.__workH || 1040 }, scaleFactor: window.__scale || 1 }], getCursorScreenPoint: async () => (window.__cursor || { x: 5, y: 5 }) },
    globalShortcut: { register: async (a, cb) => { window.__hotkeys[a] = cb; L("hotkey", a); return true; }, unregister: async () => {}, unregisterAll: async () => {} },
    notification: { show: async (o) => { L("notify", o.body); (window.__notes = window.__notes || []).push(o.body); } },
    tray: { set: async (o) => { L("tray", o.title, o.toolTip, o.icon.length); window.__tray = o; return true; }, remove: async () => {} },
  };
  // fake sample: scripted scenarios
  async function stream(opts, text) {
    let acc = "";
    for (const part of text.match(/[\s\S]{1,12}/g)) { await new Promise((r) => setTimeout(r, 15)); if (opts.signal && opts.signal.aborted) { const e = new Error("aborted"); e.code = "aborted"; throw e; } acc += part; opts.onText && opts.onText({ text: acc, delta: part }); }
    return acc;
  }
  const tool = (opts, n) => (opts.tools || []).find((t) => t.name === n);
  const sample = async (input, opts = {}) => {
    window.__lastSample = { input, opts: { ...opts, tools: (opts.tools || []).map((t) => t.name), images: (opts.images || []).length } };
    L("sample", input.length, (opts.tools || []).length, (opts.images || []).length, opts.modelTier);
    if ((opts.tools || []).length > 16) { const e = new Error(`at most 16 tools per call (got ${opts.tools.length})`); e.code = "invalid_argument"; throw e; }   // 실제 런타임 한도
    const last = input[input.length - 1].content;
    opts.onText && opts.onText({ text: "Thinking...", delta: "" });
    const say = async (t) => ({ text: await stream(opts, t), truncated: false });
    const tryTool = async (n, i) => { try { return await tool(opts, n).execute(i); } catch (e) { return { error: e.message }; } };
    if (window.__sampleHook) { const r = await window.__sampleHook(last, { opts, tryTool, say, tool: (n) => tool(opts, n) }); if (r) return r; }
    if (last.includes("[사용자가 복사한 글]")) { const c = last.split("[사용자가 복사한 글]\n")[1].split("\n[복사한 글 끝]")[0]; window.__clipSeen = c; return say("CLIP-RESULT " + c.slice(0, 20)); }
    if (last.includes("날씨")) { const r = await tryTool("web_search", { query: "서울 날씨" }); window.__webRes = r; return say("오늘 서울은 맑아요.\n\n출처:\n- [서울 날씨](https://weather.example.kr/seoul)"); }
    if (last.includes("링크요약")) { const u = (last.match(/https:\/\/\S+/) || [])[0]; const r = await tryTool("read_page", { url: u }); window.__readRes = r; return say("요약: " + (r.title || r.error || "")); }
    if (last.includes("검색한도")) { const rs = []; for (let i = 0; i < 4; i++) rs.push(await tryTool("web_search", { query: "q" + i })); for (let i = 0; i < 5; i++) rs.push(await tryTool("read_page", { url: "https://news.example.com/a" })); window.__limitRes = rs; return say("한도 시험 끝"); }
    if (last.includes("웹후명령")) { await tryTool("web_search", { query: "명령" }); const r = await tryTool("run_command", { command: "Get-ChildItem ~" }); window.__afterWeb = r; return say("결과: " + JSON.stringify(r).slice(0, 80)); }
    if (last.includes("분 뒤에 알려")) { const r = await tryTool("add_reminder", { text: "물 마시기", in_minutes: 2 }); window.__addRes = r; return say("2분 뒤에 알려 드릴게요."); }
    if (last.includes("매일 아침")) { const r = await tryTool("add_reminder", { text: "채널 현황 보기", due: "09:00", repeat: "daily" }); window.__addRes = r; return say("매일 9시에 알려 드릴게요."); }
    if (last.includes("지난시각")) { const r = await tryTool("add_reminder", { text: "과거", due: "2020-01-01 10:00" }); window.__addRes = r; return say(JSON.stringify(r)); }
    if (last.includes("할 일 뭐")) { const r = await tryTool("list_reminders", {}); window.__listRes = r; return say("할 일 " + r.count + "개"); }
    if (last.includes("물 다 했어")) { const r = await tryTool("done_reminder", { match: "물" }); window.__doneRes = r; return say("완료!"); }
    if (last.includes("할일지워")) { const r = await tryTool("remove_reminder", { match: "채널" }); window.__rmRes = r; return say(String(r)); }
    if (last.includes("기억해")) { const r = await tool(opts, "remember").execute({ text: "사용자 이름은 준혁" }); return { text: await stream(opts, "알겠어요, 기억해 둘게요. (" + r + ")"), truncated: false }; }
    if (last.includes("지워")) { const r = await tool(opts, "run_command").execute({ command: "Remove-Item C:\\temp\\old.txt" }); return { text: await stream(opts, "결과: " + JSON.stringify(r)), truncated: false }; }
    if (last.includes("목록")) { const r = await tool(opts, "run_command").execute({ command: "Get-ChildItem ~ | Select-Object Name" }); return { text: await stream(opts, "목록이에요:\n```\n" + r.output + "\n```"), truncated: false }; }
    if (last.includes("휴지통")) { const r = await tool(opts, "trash").execute({ path: "~/companion-status/broken.json" }); return { text: await stream(opts, String(r)), truncated: false }; }
    if (last.includes("다른 세션")) { const m = last.match(/'([^']+)' 세션/); const r = await tool(opts, "claude_sessions").execute(m ? { session: m[1] } : {}); window.__sesTool = r; return { text: await stream(opts, "세션 확인했어요."), truncated: false }; }
    if (last.includes("유튜브")) { const r = await tool(opts, "youtube_status").execute({}); window.__ytTool = r; return { text: await stream(opts, "**현황**\n- 채널 A: " + (r.channels ? r.channels[0].today : r)), truncated: false }; }
    if (last.includes("에러")) { const e = new Error("limit"); e.code = "rate_limited"; throw e; }
    return { text: await stream(opts, "안녕하세요! 무엇을 도와드릴까요?\n\n- 항목 하나 `code`\n- **굵게** 그리고 https://example.com 링크\n\n```js\nconsole.log('<b>x</b>')\n```\n<img src=x onerror=alert(1)>"), truncated: false };
  };
  sample.limits = async () => ({ images: true });
  const sample0 = sample;
  const sampleM = async (i, o = {}) => { const r = await sample0(i, o); return { ...r, modelApplied: o.model && !String(o.model).includes("fable") ? o.model : "claude-sonnet-5-5" }; };
  sampleM.limits = sample.limits;
  window.claude = { use: async (n) => { await new Promise((r) => setTimeout(r, 20)); return n === "desktop" ? (window.__web ? { install: desktop.install } : desktop) : n === "sample" ? sampleM : window.__caps && n in window.__caps ? window.__caps[n] : null; } };
})();
