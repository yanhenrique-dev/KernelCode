import type { LanguageRegistration } from "shiki";
import asm from "shiki/langs/asm.mjs";
import bat from "shiki/langs/bat.mjs";
import clojure from "shiki/langs/clojure.mjs";
import cmake from "shiki/langs/cmake.mjs";
import csharp from "shiki/langs/csharp.mjs";
import dart from "shiki/langs/dart.mjs";
import diff from "shiki/langs/diff.mjs";
import docker from "shiki/langs/docker.mjs";
import elixir from "shiki/langs/elixir.mjs";
import erlang from "shiki/langs/erlang.mjs";
import go from "shiki/langs/go.mjs";
import groovy from "shiki/langs/groovy.mjs";
import haskell from "shiki/langs/haskell.mjs";
import hcl from "shiki/langs/hcl.mjs";
import ini from "shiki/langs/ini.mjs";
import kotlin from "shiki/langs/kotlin.mjs";
import lua from "shiki/langs/lua.mjs";
import make from "shiki/langs/make.mjs";
import nix from "shiki/langs/nix.mjs";
import objectiveC from "shiki/langs/objective-c.mjs";
import ocaml from "shiki/langs/ocaml.mjs";
import perl from "shiki/langs/perl.mjs";
import powershell from "shiki/langs/powershell.mjs";
import proto from "shiki/langs/proto.mjs";
import rust from "shiki/langs/rust.mjs";
import scala from "shiki/langs/scala.mjs";
import solidity from "shiki/langs/solidity.mjs";
import swift from "shiki/langs/swift.mjs";
import toml from "shiki/langs/toml.mjs";
import zig from "shiki/langs/zig.mjs";

/**
 * Languages the web bundle used by the worker does not carry. They are
 * imported statically so Vite emits one small worker chunk instead of one
 * lazy chunk per language. The list favours what coding agents write.
 */
export const EXTRA_LANGUAGES: Readonly<
  Record<string, LanguageRegistration[]>
> = {
  asm,
  bat,
  clojure,
  cmake,
  csharp,
  dart,
  diff,
  docker,
  elixir,
  erlang,
  go,
  groovy,
  haskell,
  hcl,
  ini,
  kotlin,
  lua,
  make,
  nix,
  "objective-c": objectiveC,
  ocaml,
  perl,
  powershell,
  proto,
  rust,
  scala,
  solidity,
  swift,
  toml,
  zig,
};

export const EXTRA_LANGUAGE_ALIASES: Readonly<Record<string, string>> = {
  batch: "bat",
  "c#": "csharp",
  clj: "clojure",
  cs: "csharp",
  dockerfile: "docker",
  erl: "erlang",
  hs: "haskell",
  kt: "kotlin",
  kts: "kotlin",
  makefile: "make",
  objc: "objective-c",
  properties: "ini",
  ps: "powershell",
  ps1: "powershell",
  rs: "rust",
};
