import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { BundleError, resolveEntry, resolvePartial, resolveSource } from "../src/bundle.ts";
import { parseArgs, run } from "../src/cli.ts";
import { encodeRecord, sha256 } from "../src/jsonl.ts";

type Fixture = {
  root: string;
  partials: string;
};

function makeFixture(files: Record<string, string>): Fixture {
  const root = mkdtempSync(join(tmpdir(), "pbundle-"));
  const partials = join(root, "partials");
  mkdirSync(partials, { recursive: true });
  for (const [name, body] of Object.entries(files)) {
    writeFileSync(join(partials, `${name}.md`), body, "utf8");
  }
  return { root, partials };
}

function cleanup(t: { after: (fn: () => void) => void }, root: string): void {
  t.after(() => rmSync(root, { recursive: true, force: true }));
}

test("expands nested partials in order", (t) => {
  const fixture = makeFixture({
    intro: "Hello <!-- include: rules -->",
    rules: "stay terse",
  });
  cleanup(t, fixture.root);

  const result = resolveSource("<!-- include: intro -->\nbody", {
    partialsDir: fixture.partials,
    maxDepth: 8,
  });

  assert.equal(result.text, "Hello stay terse\nbody");
  assert.deepEqual(result.partials, ["intro", "rules"]);
});

test("deduplicates repeated partials", (t) => {
  const fixture = makeFixture({ note: "same" });
  cleanup(t, fixture.root);

  const result = resolveSource("<!-- include: note --> <!-- include: note -->", {
    partialsDir: fixture.partials,
    maxDepth: 8,
  });

  assert.equal(result.text, "same same");
  assert.deepEqual(result.partials, ["note"]);
});

test("rejects include cycles", (t) => {
  const fixture = makeFixture({
    a: "<!-- include: b -->",
    b: "<!-- include: a -->",
  });
  cleanup(t, fixture.root);

  assert.throws(
    () => resolvePartial("a", { partialsDir: fixture.partials, maxDepth: 8 }),
    (error: unknown) => error instanceof BundleError && error.code === "cycle",
  );
});

test("stops at the depth limit", (t) => {
  const fixture = makeFixture({
    a: "<!-- include: b -->",
    b: "end",
  });
  cleanup(t, fixture.root);

  assert.throws(
    () => resolvePartial("a", { partialsDir: fixture.partials, maxDepth: 1 }),
    (error: unknown) => error instanceof BundleError && error.code === "depth",
  );
});

test("reports missing partials and entries", (t) => {
  const fixture = makeFixture({});
  cleanup(t, fixture.root);
  const options = { partialsDir: fixture.partials, maxDepth: 8 };

  assert.throws(
    () => resolveSource("<!-- include: absent -->", options),
    (error: unknown) => error instanceof BundleError && error.code === "missing",
  );
  assert.throws(
    () => resolveEntry(join(fixture.root, "absent.md"), options),
    (error: unknown) => error instanceof BundleError && error.code === "missing",
  );
});

test("parses cli flags", () => {
  const options = parseArgs([
    "main.md",
    "--partials",
    "parts",
    "--out",
    "build/out.md",
    "--jsonl",
    "build/out.jsonl",
    "--max-depth",
    "3",
  ]);

  assert.equal(options.entry, "main.md");
  assert.equal(options.partialsDir, "parts");
  assert.equal(options.out, "build/out.md");
  assert.equal(options.jsonl, "build/out.jsonl");
  assert.equal(options.maxDepth, 3);
});

test("rejects invalid depth", () => {
  assert.throws(
    () => parseArgs(["main.md", "--max-depth", "0"]),
    (error: unknown) => error instanceof BundleError && error.code === "usage",
  );
});

test("help exits zero and usage errors exit two", () => {
  const lines: string[] = [];

  assert.equal(run(["-h"], (line) => lines.push(line)), 0);
  assert.ok(lines[0].startsWith("usage: pbundle"));
  assert.equal(run([], (line) => lines.push(line)), 2);
});

test("writes bundle and jsonl output", (t) => {
  const fixture = makeFixture({ rules: "be brief" });
  cleanup(t, fixture.root);

  const entry = join(fixture.root, "main.md");
  writeFileSync(entry, "<!-- include: rules -->", "utf8");
  const out = join(fixture.root, "out.md");
  const manifest = join(fixture.root, "out.jsonl");
  const lines: string[] = [];

  const code = run(
    [entry, "--partials", fixture.partials, "--out", out, "--jsonl", manifest],
    (line) => lines.push(line),
  );

  assert.equal(code, 0);
  assert.equal(readFileSync(out, "utf8"), "be brief");
  assert.match(lines[0], /1 partials, 8 bytes/);
  const kinds = readFileSync(manifest, "utf8")
    .trimEnd()
    .split("\n")
    .map((line) => JSON.parse(line).kind);
  assert.deepEqual(kinds, ["bundle", "done"]);
});

test("encodes one record per line", () => {
  const digest = sha256("hi");
  const line = encodeRecord({
    kind: "bundle",
    entry: "main.md",
    bytes: 2,
    sha256: digest,
    partialCount: 1,
  });

  assert.ok(line.endsWith("\n"));
  const parsed = JSON.parse(line);
  assert.equal(parsed.kind, "bundle");
  assert.equal(parsed.sha256, digest);
});
