import {
  binName,
  isSedInPlace,
  lastFile,
  lastSourceFile,
  positionalArgs,
  sedStartLine,
  tidyPath,
} from "./shellIntentParse";
import type { Classified } from "./shellIntentTypes";

export function classifyArgv(argv: string[]): Classified {
  const bin = binName(argv[0]);
  if (NOISE_BINS.has(bin)) return "noise";
  if (READ_BINS.has(bin)) return readIntent(argv);
  if (bin === "head" || bin === "tail") return headTailIntent(argv);
  if (bin === "sed") return sedIntent(argv);
  if (bin === "tee") return teeIntent(argv);
  if (bin === "rg" && argv.includes("--files")) {
    return { verb: "Find", query: "files" };
  }
  if (SEARCH_BINS.has(bin)) return grepIntent(argv);
  if (bin === "find") return findIntent(argv);
  if (bin === "ls" || bin === "tree") return listIntent(argv);
  return "opaque";
}

const NOISE_BINS = new Set([
  "cd",
  "echo",
  "printf",
  "pwd",
  "true",
  "false",
  "clear",
  ":",
  "wc",
  "sleep",
  "export",
  "unset",
  "alias",
  "wait",
]);

const READ_BINS = new Set([
  "cat",
  "bat",
  "batcat",
  "nl",
  "less",
  "more",
  "tac",
]);

const SEARCH_BINS = new Set([
  "grep",
  "egrep",
  "fgrep",
  "rgrep",
  "rg",
  "ag",
  "ack",
]);

const GREP_VALUE_FLAGS = new Set([
  "-e",
  "--regexp",
  "-f",
  "--file",
  "-A",
  "--after-context",
  "-B",
  "--before-context",
  "-C",
  "--context",
  "-m",
  "--max-count",
  "-d",
  "--directories",
  "-D",
  "--devices",
  "--include",
  "--exclude",
  "--exclude-dir",
  "-g",
  "--glob",
  "-t",
  "--type",
  "-j",
  "--threads",
  "--max-filesize",
  "--max-depth",
  "--max-columns",
]);

const FIND_VALUE_FLAGS = new Set([
  "-name",
  "-iname",
  "-path",
  "-ipath",
  "-wholename",
  "-iwholename",
  "-regex",
  "-iregex",
  "-type",
  "-mtime",
  "-mmin",
  "-ctime",
  "-cmin",
  "-atime",
  "-amin",
  "-size",
  "-maxdepth",
  "-mindepth",
  "-user",
  "-group",
  "-perm",
  "-exec",
  "-execdir",
  "-ok",
  "-printf",
]);

/** Readable intent for `cat`-like commands: the last real file wins. */
function readIntent(argv: string[]): Classified {
  const files = positionalArgs(argv, new Set());
  const path = lastFile(files);
  return path ? { verb: "Read", path } : "noise";
}

function headTailIntent(argv: string[]): Classified {
  const files: string[] = [];
  for (let i = 1; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--") {
      files.push(...argv.slice(i + 1));
      break;
    }
    if (
      /^-\d+$/.test(arg) ||
      arg === "-n" ||
      arg === "-c" ||
      arg === "-q" ||
      arg === "-v"
    ) {
      if (arg === "-n" || arg === "-c") i += 1;
      continue;
    }
    if (arg.startsWith("-n") || arg === "--lines" || arg === "--bytes") {
      if (arg === "--lines" || arg === "--bytes") i += 1;
      continue;
    }
    if (arg.startsWith("-") && arg !== "-") continue;
    files.push(arg);
  }
  const path = lastFile(files);
  return path ? { verb: "Read", path } : "noise";
}

function sedIntent(argv: string[]): Classified {
  if (argv.some(isSedInPlace)) {
    const path = lastSourceFile(argv.slice(1));
    return path ? { verb: "Edit", path } : "opaque";
  }
  let script: string | undefined;
  const files: string[] = [];
  for (let i = 1; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--") {
      files.push(...argv.slice(i + 1));
      break;
    }
    if (arg === "-e" || arg === "--expression") {
      script = argv[i + 1];
      i += 1;
      continue;
    }
    if (arg === "-f" || arg === "--file") return "opaque";
    if (
      arg === "-n" ||
      arg === "--quiet" ||
      arg === "--silent" ||
      arg === "-E" ||
      arg === "-r" ||
      arg === "--regexp-extended" ||
      arg === "-l" ||
      arg === "--line-length"
    ) {
      continue;
    }
    if (arg.startsWith("-") && arg !== "-") continue;
    if (!script) script = arg;
    else files.push(arg);
  }
  const path = lastFile(files);
  if (!path) return "noise";
  return { verb: "Read", path, startLine: sedStartLine(script) };
}

function teeIntent(argv: string[]): Classified {
  const append = argv.includes("-a") || argv.includes("--append");
  const files = positionalArgs(argv, new Set());
  const path = lastFile(files);
  if (!path) return "opaque";
  return { verb: append ? "Edit" : "Write", path };
}

function listIntent(argv: string[]): Classified {
  const files = positionalArgs(argv, new Set(["--ignore", "-I", "--hide"]));
  const path = lastFile(files);
  return path ? { verb: "List", path } : "noise";
}

function grepIntent(argv: string[]): Classified {
  let query: string | undefined;
  const files: string[] = [];
  for (let i = 1; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--") {
      const rest = argv.slice(i + 1);
      if (!query && rest[0]) {
        query = rest[0];
        files.push(...rest.slice(1));
      } else {
        files.push(...rest);
      }
      break;
    }
    if (arg === "-e" || arg === "--regexp") {
      query = argv[i + 1];
      i += 1;
      continue;
    }
    if (GREP_VALUE_FLAGS.has(arg)) {
      i += 1;
      continue;
    }
    if (arg.startsWith("-") && arg !== "-") {
      if (arg.startsWith("-e") && arg.length > 2) query = arg.slice(2);
      continue;
    }
    if (!query) query = arg;
    else files.push(arg);
  }
  if (!query) return "opaque";
  return { verb: "Find", query, path: lastFile(files) };
}

function findIntent(argv: string[]): Classified {
  let query: string | undefined;
  let path: string | undefined;
  for (let i = 1; i < argv.length; i += 1) {
    const arg = argv[i];
    if (
      arg === "-name" ||
      arg === "-iname" ||
      arg === "-path" ||
      arg === "-ipath"
    ) {
      query = argv[i + 1];
      i += 1;
      continue;
    }
    if (arg.startsWith("-")) {
      if (FIND_VALUE_FLAGS.has(arg)) i += 1;
      continue;
    }
    if (!path) path = tidyPath(arg);
  }
  if (!query) return "opaque";
  return { verb: "Find", query, path };
}
