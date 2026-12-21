/**
 * Headless smoke harness — repo-resident, dependency-free.
 *
 *   npm run smoke              # build in Docker, then boot + play headlessly
 *   SMOKE_NO_BUILD=1 npm run smoke   # reuse the existing dist/
 *
 * Boots the production bundle in headless Chrome over CDP, forces the page
 * "visible" and drives requestAnimationFrame explicitly (headless stalls the
 * compositor otherwise), launches a run, sweeps the field for a few seconds,
 * and hard-asserts only the deterministic parts:
 *
 *   - zero page exceptions / console errors / failed resource loads
 *   - the canvas mounts
 *   - Enter moves title → playing (HUD appears)
 *   - gameplay produces a score or a rogue-lite draft
 *   - if a rogue-lite draft appears, picking with 1 resumes play
 *
 * A screenshot is written to the OS temp dir for eyeballing. Exits 0 on
 * pass, 1 on a failed assertion, 2 on infrastructure failure.
 */
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { createServer as createNetServer } from 'node:net';
import { readFile } from 'node:fs/promises';
import { statSync } from 'node:fs';
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = resolve(fileURLToPath(new URL('.', import.meta.url)));
const REPO = resolve(HERE, '../..');
const DIST = join(REPO, 'dist');
const PORT = Number(process.env.SMOKE_PORT ?? 8899);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Ask the OS for an unused CDP port instead of colliding with another Chrome. */
const freePort = () =>
  new Promise((resolve, reject) => {
    const probe = createNetServer();
    probe.unref();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const address = probe.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      probe.close(() => resolve(port));
    });
  });
const CDP_PORT = process.env.SMOKE_CDP_PORT ? Number(process.env.SMOKE_CDP_PORT) : await freePort();

const fail = (code, msg) => {
  console.error(`SMOKE FAIL (${code}): ${msg}`);
  process.exit(code);
};

// ---------------------------------------------------------------- build

if (!process.env.SMOKE_NO_BUILD) {
  console.log('building production bundle (docker)...');
  const r = spawnSync('docker', ['compose', 'run', '--rm', 'dev', 'npm', 'run', 'build'], {
    cwd: REPO,
    stdio: 'inherit',
  });
  if (r.status !== 0) fail(2, 'production build failed');
}

// -------------------------------------------------------- static server

const MIME = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
  '.map': 'application/json',
};

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  let file = normalize(join(DIST, url.pathname));
  if (!file.startsWith(DIST)) {
    res.writeHead(403).end();
    return;
  }
  try {
    const st = statSync(file);
    if (st.isDirectory()) file = join(DIST, 'index.html');
  } catch {
    file = join(DIST, 'index.html');
  }
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404).end('not found');
  }
});
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
for (let i = 0; i < 20; i++) {
  try {
    const res = await fetch(`http://127.0.0.1:${PORT}/`);
    if (res.ok) break;
  } catch {
    /* not up yet */
  }
  await sleep(200);
}

// ---------------------------------------------------------- headless chrome

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].filter(Boolean);
const chromeBin = CHROME_CANDIDATES.find((c) => {
  try {
    return statSync(c).isFile();
  } catch {
    return false;
  }
});

if (!chromeBin)
  fail(2, `no Chrome binary found (tried: ${CHROME_CANDIDATES.join(', ')}); set CHROME_PATH`);

const profile = join(tmpdir(), `raptor-smoke-profile-${process.pid}`);
const chrome = spawn(
  chromeBin,
  [
    '--headless=new',
    '--no-sandbox',
    '--disable-gpu',
    '--disable-background-timer-throttling',
    '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding',
    '--enable-unsafe-swiftshader',
    '--use-angle=swiftshader',
    `--remote-debugging-port=${CDP_PORT}`,
    `--user-data-dir=${profile}`,
    '--window-size=1280,800',
    '--hide-scrollbars',
    '--autoplay-policy=no-user-gesture-required',
    '--no-first-run',
    '--no-default-browser-check',
    '--remote-debugging-address=127.0.0.1',
    `http://127.0.0.1:${PORT}/`,
  ],
  { stdio: 'ignore' },
);

let ws = null;
const cleanup = () => {
  try {
    ws?.close();
  } catch {
    /* already gone */
  }
  chrome.kill('SIGKILL');
  server.close();
};
process.on('exit', cleanup);

// ------------------------------------------------------------------- CDP

let page = null;
for (let i = 0; i < 120 && !page; i++) {
  try {
    const res = await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`);
    page =
      (await res.json()).find(
        (t) => t.type === 'page' && t.url.startsWith(`http://127.0.0.1:${PORT}`),
      ) ?? null;
  } catch {
    /* chrome not up yet */
  }
  if (!page) await sleep(250);
}
if (!page) fail(2, 'chrome never exposed a page target');

ws = new WebSocket(page.webSocketDebuggerUrl);
let msgId = 0;
const pending = new Map();
const errors = [];
const send = (method, params = {}) =>
  new Promise((res, rej) => {
    const id = ++msgId;
    pending.set(id, { res, rej });
    ws.send(JSON.stringify({ id, method, params }));
  });
ws.onmessage = (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    const { res, rej } = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) rej(new Error(msg.error.message));
    else res(msg.result);
    return;
  }
  if (msg.method === 'Runtime.exceptionThrown') {
    const d = msg.params.exceptionDetails;
    errors.push(`EXCEPTION: ${d.exception?.description ?? d.text}`);
  }
  if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') {
    const url = msg.params.entry.url ?? '';
    if (!url.endsWith('favicon.ico')) errors.push(`LOG: ${msg.params.entry.text} ${url}`);
  }
  if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
    errors.push(`CONSOLE: ${msg.params.args.map((a) => a.value ?? a.description).join(' ')}`);
  }
};
await new Promise((r) => {
  ws.onopen = r;
});
await send('Runtime.enable');
await send('Log.enable');
await send('Page.enable');

// Headless marks the page hidden and stalls the compositor once the game
// renders; force visibility and drive rAF explicitly from CDP so the loop
// runs independently of headless timer scheduling.
// Use a constant random value: audio/render initialization can consume a
// variable number of random values before beginRun chooses the replay seed.
// The simulation itself has a separate, explicitly seeded RNG.
await send('Page.addScriptToEvaluateOnNewDocument', {
  source: `Math.random = () => 0.123456789;
           Object.defineProperty(Document.prototype,'hidden',{get:()=>false,configurable:true});
           Object.defineProperty(Document.prototype,'visibilityState',{get:()=>'visible',configurable:true});
           window.__smokeRafQueue = [];
           window.__smokeNow = 0;
           // Use the same deterministic clock for the game and the shim;
           // otherwise a slow boot can make the first frame timestamp negative.
           Object.defineProperty(performance, 'now', {
             value: () => window.__smokeNow,
             configurable: true,
           });
           window.requestAnimationFrame = (cb) => {
             window.__smokeRafQueue.push(cb);
             return window.__smokeRafQueue.length;
           };
           window.__smokePump = (count) => {
             for (let i = 0; i < count; i++) {
               const cb = window.__smokeRafQueue.shift();
               if (!cb) break;
               // 50 ms is three fixed steps, below the game's five-step
               // catch-up cap. Sixteen frames exercise 48 simulation steps.
               window.__smokeNow += 50;
               cb(window.__smokeNow);
             }
             return window.__smokeRafQueue.length;
           };`,
});
await send('Page.reload', { ignoreCache: true });

const key = (type, code, keyName, vk) =>
  send('Input.dispatchKeyEvent', {
    type,
    code,
    key: keyName,
    windowsVirtualKeyCode: vk,
    nativeVirtualKeyCode: vk,
  });
const press = async (code, keyName, vk) => {
  await key('keyDown', code, keyName, vk);
  await key('keyUp', code, keyName, vk);
};
const evaluate = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true });
  if (r.exceptionDetails) {
    throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
  }
  return JSON.parse(r.result.value);
};
const pump = async (count = 1) => {
  await evaluate(
    `JSON.stringify(typeof window.__smokePump === 'function' ? window.__smokePump(${count}) : -1)`,
  );
};
const tryPump = async (count = 1) => {
  try {
    await pump(count);
  } catch (error) {
    // Only the initial document navigation may race this poll. Game
    // exceptions must remain visible instead of being swallowed here.
    const message = String(error);
    if (!/context|navigat|inspected target/i.test(message)) throw error;
  }
};

// --------------------------------------------------------------- assertions

const problems = [];
const check = (ok, what) => {
  if (!ok) problems.push(what);
};

const probe = () =>
  evaluate(`(() => {
  const q = (s) => document.querySelector(s);
  const title = q(".screen.title"), hud = q(".hud"), draft = q(".screen.draft");
  const over = q(".screen.over"), pause = q(".screen.pause");
  return JSON.stringify({
    ready: document.readyState === "complete",
    canvas: !!q("canvas"),
    titleUp: !!title && !title.classList.contains("hidden"),
    hudUp: !!hud && hud.style.display !== "none",
    draftUp: !!draft && !draft.classList.contains("hidden"),
    overUp: !!over && !over.classList.contains("hidden"),
    pauseUp: !!pause && !pause.classList.contains("hidden"),
    score: q(".hud-score")?.textContent ?? "?",
  });
})()`);
const tryProbe = async () => {
  try {
    return await probe();
  } catch {
    return null;
  } // navigation in flight
};

// Boot: the canvas mounts when the Game constructs. Headless boot can be
// slow (WebGL via swiftshader), so poll instead of sleeping a fixed time.
let boot = null;
for (let i = 0; i < 60; i++) {
  await tryPump(1);
  boot = await tryProbe();
  if (boot?.ready && boot?.canvas) {
    await tryPump(2);
    break;
  }
  await sleep(500);
}
check(boot?.ready && boot?.canvas, 'game never booted (canvas did not mount)');

// Launch: press Enter and poll for the title to dismiss. Headless input can
// land before the game's listeners are attached, so retry a few times.
let launched = false;
for (let attempt = 0; attempt < 5 && !launched; attempt++) {
  await press('Enter', 'Enter', 13);
  await pump(1);
  for (let i = 0; i < 10; i++) {
    await pump(1);
    const st = await tryProbe();
    if (st && !st.titleUp) {
      launched = true;
      break;
    }
    await sleep(50);
  }
}
check(launched, 'title screen never dismissed after Enter');
const stPlay = (await tryProbe()) ?? { hudUp: false };
check(stPlay.hudUp, 'HUD did not appear once play began');

// Free-play segment: sweep the field so combat VFX, pickups and the draft
// all get exercised. The draft is checked only if it actually appears.
let draftSeen = false;
let draftPicked = false;
let progressed = false;
const trace = [];
const dirs = ['KeyW', 'KeyD', 'KeyS', 'KeyA']; // kite: close range, strafe
for (let i = 0; i < 64; i++) {
  const dir = dirs[i % dirs.length];
  const vk = { KeyW: 87, KeyD: 68, KeyS: 83, KeyA: 65 }[dir];
  const letter = { KeyW: 'w', KeyD: 'd', KeyS: 's', KeyA: 'a' }[dir];
  await key('keyDown', dir, letter, vk);
  await pump(16);
  await key('keyUp', dir, letter, vk);
  await pump(1);
  const st = await tryProbe();
  const score = Number(String(st?.score ?? '0').replace(/,/g, ''));
  if (score > 0) progressed = true;
  trace.push(`${st?.score ?? '?'}${st?.overUp ? ' OVER' : ''}${st?.pauseUp ? ' PAUSE' : ''}`);
  if (st?.overUp) {
    await press('Enter', 'Enter', 13); // retry after death
    await pump(2);
    const retry = await tryProbe();
    check(!retry?.overUp, 'retry did not leave the game-over screen');
    continue;
  }
  if (st?.draftUp) {
    draftSeen = true;
    progressed = true;
    let after = st;
    // A single frame can grant multiple levels; pick through chained hands
    // until the field is actually playable again.
    for (let pick = 0; pick < 8 && after?.draftUp; pick++) {
      await press('Digit1', '1', 49);
      await pump(1);
      after = await tryProbe();
    }
    check(!after?.draftUp, 'draft overlay did not close after picking');
    check(after?.hudUp, 'HUD did not return after the draft');
    draftPicked = true;
    break;
  }
}
check(progressed, 'no observable gameplay progress (score stayed at zero and no draft appeared)');
console.log(`score trace: ${trace.join(' | ')}`);

const shot = await send('Page.captureScreenshot', { format: 'png' }).catch(() => null);
const shotPath = join(tmpdir(), 'raptor-smoke.png');
if (shot) {
  writeFileSync(shotPath, Buffer.from(shot.data, 'base64'));
}

if (errors.length) problems.push(...errors);

console.log(
  `boot=${boot?.ready && boot?.canvas} launched=${launched} hud=${stPlay.hudUp} progressed=${progressed} draftSeen=${draftSeen} draftPicked=${draftPicked} errors=${errors.length}`,
);
console.log(`screenshot: ${shot ? shotPath : 'unavailable'}`);
if (problems.length) {
  console.error('SMOKE FAIL:\n' + problems.join('\n'));
  cleanup();
  process.exit(1);
}
console.log('SMOKE OK — boot, launch and play produced no errors');
cleanup();
process.exit(0);
