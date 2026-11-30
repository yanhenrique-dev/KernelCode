#!/usr/bin/env node
// P5 benchmark: filesystem watcher latency and CPU against the real app.
//
// The app runs with KERNELCODE_FS_WATCH_PROBE=<dir> (see
// src-tauri/src/fs_watch_probe.rs): the probe starts the watcher on the five
// load projects through the real command path, records raw notify arrival and
// pump emit times, and stops when a `stop` file appears. This script touches
// files, samples /proc CPU ticks of the app and its WebKit children, and
// prints one JSON summary.
//
//   node scripts/p5-fs-watch-bench.mjs [--app target/release/kernelcode]
//
// Load projects are created under /tmp/opencode/p5/projects if missing.
import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const APP = argValue("--app") ?? path.join(ROOT, "target/release/kernelcode");
const BASE = "/tmp/opencode/p5";
const PROBE = path.join(BASE, "probe");
const PROJECTS = [1, 2, 3, 4, 5].map((n) => path.join(BASE, "projects", `p${n}`));
const OUT = argValue("--out") ?? path.join(BASE, "results.json");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const now = () => Date.now();

function argValue(flag) {
  const index = process.argv.indexOf(flag);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function ensureProjects() {
  for (const dir of PROJECTS) {
    fs.mkdirSync(path.join(dir, "src"), { recursive: true });
    fs.writeFileSync(path.join(dir, "README.md"), `# ${path.basename(dir)}\n`);
    fs.writeFileSync(path.join(dir, "src", "index.js"), "export const x = 1;\n");
    if (!fs.existsSync(path.join(dir, ".git"))) {
      execFileSync("git", ["init", "-q"], { cwd: dir, stdio: "ignore" });
      execFileSync("git", ["add", "-A"], { cwd: dir, stdio: "ignore" });
      execFileSync(
        "git",
        ["-c", "user.email=bench@local", "-c", "user.name=bench", "commit", "-qm", "init"],
        { cwd: dir, stdio: "ignore" },
      );
    }
  }
}

// --- probe log --------------------------------------------------------------
function readEvents() {
  try {
    return fs
      .readFileSync(path.join(PROBE, "events.jsonl"), "utf8")
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line));
  } catch {
    return [];
  }
}

async function waitFor(predicate, timeoutMs, what) {
  const started = now();
  while (now() - started < timeoutMs) {
    if (predicate()) return;
    await sleep(50);
  }
  throw new Error(`timeout waiting for ${what}`);
}

// --- CPU sampling -----------------------------------------------------------
const CLK_TCK = Number(execFileSync("getconf", ["CLK_TCK"]).toString().trim()) || 100;

function appPids(mainPid) {
  const pids = [mainPid];
  for (const entry of fs.readdirSync("/proc", { withFileTypes: true })) {
    if (!entry.isDirectory() || !/^\d+$/.test(entry.name)) continue;
    const pid = Number(entry.name);
    try {
      const stat = fs.readFileSync(`/proc/${pid}/stat`, "utf8");
      const ppid = Number(stat.slice(stat.lastIndexOf(")") + 2).split(/\s+/)[1]);
      if (ppid === mainPid) pids.push(pid);
    } catch {}
  }
  return pids;
}

function cpuTicks(pid) {
  const stat = fs.readFileSync(`/proc/${pid}/stat`, "utf8");
  const parts = stat.slice(stat.lastIndexOf(")") + 2).split(/\s+/);
  return Number(parts[11]) + Number(parts[12]);
}

async function samplePhase(seconds, churnMs) {
  const pids = appPids(app.pid);
  const startTicks = new Map(pids.map((pid) => [pid, cpuTicks(pid)]));
  const start = now();
  const startEvents = readEvents().length;
  let n = 0;
  const churn = setInterval(() => {
    n += 1;
    for (const dir of PROJECTS) {
      try {
        fs.writeFileSync(path.join(dir, `churn-${n}.js`), `// ${n}\n`);
      } catch {}
    }
    if (n % 5 === 0) {
      for (const dir of PROJECTS) {
        try {
          fs.unlinkSync(path.join(dir, `churn-${n - 5}.js`));
        } catch {}
      }
    }
  }, churnMs);
  await sleep(seconds * 1000);
  clearInterval(churn);
  const elapsed = (now() - start) / 1000;
  let ticks = 0;
  const perPid = {};
  for (const pid of appPids(app.pid)) {
    const delta = cpuTicks(pid) - (startTicks.get(pid) ?? cpuTicks(pid));
    perPid[pid] = delta;
    ticks += delta;
  }
  const events = readEvents().slice(startEvents);
  const emitCount = events.filter((e) => e.kind === "emit").length;
  const rawCount = events.filter((e) => e.kind === "raw").length;
  const cpuPercent = Math.round(((100 * ticks) / CLK_TCK / elapsed) * 10) / 10;
  for (const dir of PROJECTS) {
    for (const file of fs.readdirSync(dir)) {
      if (file.startsWith("churn-")) fs.rmSync(path.join(dir, file), { force: true });
    }
  }
  return { seconds: elapsed, cpuPercent, ticks, perPid, writes: n * PROJECTS.length, rawCount, emitCount };
}

// --- latency ----------------------------------------------------------------
async function measureLatency(count, inGit) {
  const samples = [];
  for (let i = 0; i < count; i++) {
    const dir = PROJECTS[i % PROJECTS.length];
    const file = inGit
      ? path.join(dir, ".git", `bench-${i}`)
      : path.join(dir, `probe-${i}.js`);
    const t0 = now();
    fs.writeFileSync(file, "bench\n");
    let raw = null;
    let emit = null;
    const started = now();
    while (now() - started < 3000 && (raw === null || emit === null)) {
      for (const event of readEvents()) {
        if (event.cwd !== dir || event.t < t0) continue;
        if (event.kind === "raw") raw = event.t - t0;
        if (event.kind === "emit") emit = event.t - t0;
      }
      if (raw === null || emit === null) await sleep(20);
    }
    if (raw !== null) samples.push({ raw, emit });
    fs.rmSync(file, { force: true });
    await sleep(400);
  }
  const rawValues = samples.map((s) => s.raw).sort((a, b) => a - b);
  const emitValues = samples.map((s) => s.emit).filter((v) => v != null).sort((a, b) => a - b);
  const median = (values) => (values.length ? values[Math.floor(values.length / 2)] : null);
  return {
    count: samples.length,
    rawMedian: median(rawValues),
    rawMin: rawValues[0] ?? null,
    rawMax: rawValues[rawValues.length - 1] ?? null,
    emitMedian: median(emitValues),
    emitMin: emitValues[0] ?? null,
    emitMax: emitValues[emitValues.length - 1] ?? null,
    samples,
  };
}

// --- main -------------------------------------------------------------------
ensureProjects();
fs.rmSync(PROBE, { recursive: true, force: true });
fs.mkdirSync(PROBE, { recursive: true });
fs.writeFileSync(path.join(PROBE, "projects.txt"), PROJECTS.join("\n"));

const logPath = path.join(BASE, "app.log");
const log = fs.openSync(logPath, "w");
const app = spawn(APP, [], {
  env: {
    ...process.env,
    XDG_CONFIG_HOME: path.join(BASE, "config"),
    XDG_DATA_HOME: path.join(BASE, "data"),
    XDG_CACHE_HOME: path.join(BASE, "cache"),
    KERNELCODE_FS_WATCH_PROBE: PROBE,
  },
  stdio: ["ignore", log, log],
});
app.on("exit", (code, signal) => {
  fs.appendFileSync(logPath, `\n[p5-bench] app exited code=${code} signal=${signal}\n`);
});

async function setWatcher(on) {
  const marker = path.join(PROBE, on ? "start" : "stop");
  const ack = path.join(PROBE, on ? "started" : "stopped");
  fs.rmSync(marker, { force: true });
  fs.rmSync(ack, { force: true });
  fs.writeFileSync(marker, "1");
  await waitFor(() => fs.existsSync(ack), 15_000, `watcher ${on ? "start" : "stop"}`);
  await sleep(500);
}

try {
  await waitFor(() => fs.existsSync(path.join(PROBE, "ready")), 60_000, "probe ready");
  await sleep(2500); // steady state after the watcher starts

  const treeLatency = await measureLatency(12, false);
  const gitLatency = await measureLatency(8, true);

  // Interleaved phases: the idle webview's animation/timer CPU drifts over a
  // minute, so alternate on/off and compare medians instead of one pair.
  const onPhases = [];
  const offPhases = [];
  for (let round = 0; round < 4; round++) {
    onPhases.push(await samplePhase(8, 40));
    await setWatcher(false);
    offPhases.push(await samplePhase(8, 40));
    if (round < 3) await setWatcher(true);
  }

  const median = (values) => values.slice().sort((a, b) => a - b)[Math.floor(values.length / 2)];
  const results = {
    when: new Date().toISOString(),
    app: APP,
    projects: PROJECTS,
    latencyTree: treeLatency,
    latencyGit: gitLatency,
    cpuOn: {
      phases: onPhases.map((phase) => phase.cpuPercent),
      medianPercent: median(onPhases.map((phase) => phase.cpuPercent)),
      rawPerSecond: onPhases.reduce((sum, phase) => sum + phase.rawCount, 0) / 32,
      emitPerSecond: onPhases.reduce((sum, phase) => sum + phase.emitCount, 0) / 32,
      writes: onPhases[0].writes,
    },
    cpuOff: {
      phases: offPhases.map((phase) => phase.cpuPercent),
      medianPercent: median(offPhases.map((phase) => phase.cpuPercent)),
      rawPerSecond: offPhases.reduce((sum, phase) => sum + phase.rawCount, 0) / 32,
      emitPerSecond: offPhases.reduce((sum, phase) => sum + phase.emitCount, 0) / 32,
      writes: offPhases[0].writes,
    },
    phases: { onPhases, offPhases },
  };
  fs.writeFileSync(OUT, JSON.stringify(results, null, 2));
  console.log(JSON.stringify(results, null, 2));
} finally {
  app.kill("SIGTERM");
  await sleep(2000);
  if (app.exitCode === null) app.kill("SIGKILL");
}
