# prompt-bundler

`pbundle` resolves a prompt template and the partials it includes into one
markdown file, then writes a JSON Lines manifest describing the result. It
runs on Node built-ins only: no template engine, no network, no npm packages.

## Quick start

```sh
node --experimental-strip-types src/cli.ts prompts/main.md \
  --partials prompts/partials \
  --out build/main.md \
  --jsonl build/main.jsonl
```

```
bundled prompts/main.md -> build/main.md (3 partials, 812 bytes)
```

`build/main.jsonl` holds one record per stream event:

```
{"kind":"bundle","entry":"prompts/main.md","bytes":812,"sha256":"9b1f...","partialCount":3}
{"kind":"done","entry":"prompts/main.md","bytes":812,"sha256":"9b1f...","partialCount":3}
```

## How it works

An include is an HTML comment directive inside any template:

```md
You are reviewing a diff.

<!-- include: rules/terse -->
```

Resolution walks directives left to right, reads `partials/<name>.md`, expands
it recursively, and trims trailing whitespace so partials stack cleanly. The
manifest lists each unique partial name that was touched.

Errors carry a code: `missing` for unknown partials or entries, `cycle` for
self-including chains, `depth` past `--max-depth`, and `usage` for bad flags.

## Options

| Flag | Default | Meaning |
| --- | --- | --- |
| `--partials <dir>` | `partials` | Directory searched for `<name>.md` |
| `--out <file>` | stdout | Where the resolved bundle is written |
| `--jsonl <file>` | off | Write `bundle` and `done` records |
| `--max-depth <n>` | `8` | Include depth limit, 1..32 |
| `-h`, `--help` | | Print usage and exit 0 |

Exit codes: `0` success, `1` bundle error, `2` usage error.

## Project layout

```
src/bundle.ts   include parsing, cycle and depth guards
src/cli.ts      flag parsing, exit codes, stdout reporting
src/jsonl.ts    record shape, sha256 digest, file writer
tests/          node:test cases for resolver, cli and records
```

## Development

```sh
node --experimental-strip-types --test tests/
```

Tests build throwaway fixtures under the system temp directory, so nothing in
the repository is touched. TypeScript stays erasable here: no enums,
namespaces, or parameter properties.

## Limitations

Partials resolve from a flat directory, so nested folders are not supported.
The bundle is plain text; variables and conditionals are not evaluated.

## License

MIT. See [LICENSE](LICENSE) and the source at
https://github.com/akqm74/prompt-bundler.
