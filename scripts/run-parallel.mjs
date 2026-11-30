#!/usr/bin/env node
import { spawn } from "node:child_process";

const commands = process.argv.slice(2);
if (commands.length === 0) {
  console.error("usage: node scripts/run-parallel.mjs <command> [command...]");
  process.exit(1);
}

let failed = false;
const children = commands.map((command) => {
  const child = spawn(command, { shell: true, stdio: "inherit" });
  child.on("error", (error) => {
    failed = true;
    console.error(`[run-parallel] ${command}: ${error.message}`);
  });
  child.on("exit", (code, signal) => {
    if (code === 0) return;
    failed = true;
    const reason = signal ? `signal ${signal}` : `exit code ${code}`;
    console.error(`[run-parallel] ${command} failed with ${reason}`);
  });
  return child;
});

const codes = await Promise.all(
  children.map(
    (child) =>
      new Promise((resolve) => {
        child.on("close", (code) => resolve(code));
      }),
  ),
);

if (failed || codes.some((code) => code !== 0)) process.exit(1);
