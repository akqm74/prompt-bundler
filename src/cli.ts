import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { BundleError, resolveEntry } from "./bundle.ts";
import { sha256, writeJsonl } from "./jsonl.ts";

export type CliOptions = {
  entry: string;
  partialsDir: string;
  out: string | null;
  jsonl: string | null;
  maxDepth: number;
};

const USAGE = [
  "usage: pbundle <entry.md> [options]",
  "",
  "options:",
  "  --partials <dir>   directory of partial templates (default: partials)",
  "  --out <file>       write the resolved bundle to a file",
  "  --jsonl <file>     write bundle records as JSON Lines",
  "  --max-depth <n>    include depth limit, 1..32 (default: 8)",
  "  -h, --help         print this message",
].join("\n");

export function parseArgs(argv: string[]): CliOptions {
  const options: CliOptions = {
    entry: "",
    partialsDir: "partials",
    out: null,
    jsonl: null,
    maxDepth: 8,
  };
  const positional: string[] = [];

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "-h" || arg === "--help") {
      throw new BundleError("help", USAGE);
    }
    if (arg === "--partials" || arg === "--out" || arg === "--jsonl" || arg === "--max-depth") {
      const value = argv[index + 1];
      if (value === undefined) {
        throw new BundleError("usage", `missing value for ${arg}`);
      }
      index += 1;
      if (arg === "--partials") {
        options.partialsDir = value;
      } else if (arg === "--out") {
        options.out = value;
      } else if (arg === "--jsonl") {
        options.jsonl = value;
      } else {
        options.maxDepth = parseDepth(value);
      }
      continue;
    }
    if (arg.startsWith("-")) {
      throw new BundleError("usage", `unknown flag: ${arg}`);
    }
    positional.push(arg);
  }

  if (positional.length !== 1) {
    throw new BundleError("usage", "expected exactly one entry file");
  }
  options.entry = positional[0];
  return options;
}

function parseDepth(value: string): number {
  const depth = Number(value);
  if (!Number.isInteger(depth) || depth < 1 || depth > 32) {
    throw new BundleError("usage", `invalid depth: ${value}`);
  }
  return depth;
}

export function run(argv: string[], write: (line: string) => void = console.log): number {
  let options: CliOptions;

  try {
    options = parseArgs(argv);
  } catch (error) {
    if (error instanceof BundleError && error.code === "help") {
      write(error.message);
      return 0;
    }
    return report(error, write);
  }

  try {
    const entry = resolve(options.entry);
    const bundle = resolveEntry(entry, {
      partialsDir: resolve(options.partialsDir),
      maxDepth: options.maxDepth,
    });
    const digest = sha256(bundle.text);
    const bytes = Buffer.byteLength(bundle.text, "utf8");

    if (options.out) {
      writeFileSync(options.out, bundle.text, "utf8");
    } else {
      write(bundle.text.trimEnd());
    }

    if (options.jsonl) {
      const base = {
        entry: options.entry,
        bytes,
        sha256: digest,
        partialCount: bundle.partials.length,
      };
      writeJsonl(options.jsonl, [
        { kind: "bundle", ...base },
        { kind: "done", ...base },
      ]);
    }

    const target = options.out ?? "stdout";
    write(`bundled ${options.entry} -> ${target} (${bundle.partials.length} partials, ${bytes} bytes)`);
    return 0;
  } catch (error) {
    return report(error, write);
  }
}

function report(error: unknown, write: (line: string) => void): number {
  if (error instanceof BundleError) {
    write(`error: ${error.message}`);
    return error.code === "usage" ? 2 : 1;
  }
  write(`error: ${String(error)}`);
  return 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = run(process.argv.slice(2));
}
