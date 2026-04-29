import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export type BundleOptions = {
  partialsDir: string;
  maxDepth: number;
};

export type ResolvedSource = {
  text: string;
  partials: string[];
};

export type ResolvedPrompt = ResolvedSource & {
  name: string;
  bytes: number;
};

const INCLUDE_SOURCE = "<!--\\s*include:\\s*([A-Za-z0-9._-]+)\\s*-->";

export class BundleError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.code = code;
    this.name = "BundleError";
  }
}

export function partialPath(options: BundleOptions, name: string): string {
  return join(options.partialsDir, `${name}.md`);
}

export function resolveSource(
  source: string,
  options: BundleOptions,
  chain: string[] = [],
): ResolvedSource {
  const pattern = new RegExp(INCLUDE_SOURCE, "g");
  const seen: string[] = [];

  const text = source.replace(pattern, (_match: string, ref: string) => {
    const child = resolvePartial(ref, options, chain);
    seen.push(...child.partials);
    return child.text.trimEnd();
  });

  return { text, partials: unique(seen) };
}

export function resolvePartial(
  name: string,
  options: BundleOptions,
  chain: string[] = [],
): ResolvedPrompt {
  if (chain.includes(name)) {
    throw new BundleError("cycle", `include cycle: ${[...chain, name].join(" -> ")}`);
  }
  if (chain.length >= options.maxDepth) {
    throw new BundleError("depth", `include depth limit ${options.maxDepth} hit at ${name}`);
  }

  const file = partialPath(options, name);
  if (!existsSync(file)) {
    throw new BundleError("missing", `partial not found: ${file}`);
  }

  const inner = resolveSource(readFileSync(file, "utf8"), options, [...chain, name]);

  return {
    name,
    text: inner.text,
    bytes: Buffer.byteLength(inner.text, "utf8"),
    partials: unique([name, ...inner.partials]),
  };
}

export function resolveEntry(entryPath: string, options: BundleOptions): ResolvedSource {
  if (!existsSync(entryPath)) {
    throw new BundleError("missing", `entry not found: ${entryPath}`);
  }
  return resolveSource(readFileSync(entryPath, "utf8"), options, []);
}

function unique(values: string[]): string[] {
  return [...new Set(values)];
}
