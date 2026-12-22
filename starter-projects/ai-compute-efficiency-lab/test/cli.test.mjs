import assert from "node:assert/strict";
import {
  access,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { run } from "../src/cli.mjs";

const FIXTURE_URL = new URL("../fixtures/synthetic-input.json", import.meta.url);
const EXPECTED_URL = new URL("../fixtures/expected-analysis.json", import.meta.url);
const FIXTURE_PATH = fileURLToPath(FIXTURE_URL);

async function sandbox() {
  return mkdtemp(join(tmpdir(), "compute-efficiency-lab-"));
}

function capture() {
  const stdout = [];
  const stderr = [];
  return {
    stdout,
    stderr,
    io: {
      stdout: (line) => stdout.push(line),
      stderr: (line) => stderr.push(line),
    },
  };
}

function argv(inputPath, outputPath, classification = "synthetic") {
  return [
    "--input",
    inputPath,
    "--output-dir",
    outputPath,
    "--data-classification",
    classification,
  ];
}

test("CLI rejects closed-argv violations before file I/O", async () => {
  for (const args of [
    [],
    ["positional"],
    ["--unknown", "x", "--input", "y"],
    ["--input", "a", "--input", "b", "--output-dir", "c", "--data-classification", "synthetic"],
    ["--input", "a", "--output-dir", "b", "--data-classification", "production"],
  ]) {
    let readAttempted = false;
    const captured = capture();
    const code = await run(args, {
      ...captured.io,
      readFile: async () => {
        readAttempted = true;
        throw new Error("must not read");
      },
    });
    assert.equal(code, 2);
    assert.equal(readAttempted, false);
    assert.deepEqual(captured.stderr, ["ERROR CLI_USAGE: arguments"]);
  }
});

test("CLI atomically publishes canonical analysis.json matching golden fixture and brief.md", async (context) => {
  const root = await sandbox();
  context.after(() => rm(root, { recursive: true, force: true }));
  const outputPath = join(root, "result");
  const captured = capture();

  assert.equal(await run(argv(FIXTURE_PATH, outputPath), captured.io), 0);
  const names = (await readdir(outputPath)).sort();
  assert.deepEqual(names, ["analysis.json", "brief.md"]);

  const actualAnalysis = await readFile(join(outputPath, "analysis.json"), "utf8");
  const expectedAnalysis = await readFile(EXPECTED_URL, "utf8");
  assert.equal(actualAnalysis, expectedAnalysis);

  const brief = await readFile(join(outputPath, "brief.md"), "utf8");
  assert.match(brief, /Needs manager verification\./);
  assert.match(brief, /Pareto Frontier/);

  if (process.platform !== "win32") {
    assert.equal((await stat(outputPath)).mode & 0o777, 0o700);
    assert.equal((await stat(join(outputPath, "analysis.json"))).mode & 0o777, 0o600);
    assert.equal((await stat(join(outputPath, "brief.md"))).mode & 0o777, 0o600);
  }

  assert.deepEqual(captured.stdout, [
    "OK ai-compute-efficiency-analysis: synthetic output written",
  ]);
  assert.deepEqual(captured.stderr, []);
  await assert.rejects(access(`${outputPath}.lock`));
  await assert.rejects(access(`${outputPath}.tmp`));
});

test("existing output, temp, and lock are never overwritten or deleted", async (context) => {
  const root = await sandbox();
  context.after(() => rm(root, { recursive: true, force: true }));

  for (const suffix of ["", ".tmp", ".lock"]) {
    const outputPath = join(root, `case-${suffix.length}`);
    const blocker = `${outputPath}${suffix}`;
    await mkdir(dirname(blocker), { recursive: true });
    await writeFile(blocker, "KEEP", "utf8");
    const captured = capture();
    assert.equal(await run(argv(FIXTURE_PATH, outputPath), captured.io), 6);
    assert.equal(await readFile(blocker, "utf8"), "KEEP");
  }
});

test("privacy failures return exit 4 without rejected-value or path echo", async (context) => {
  const root = await sandbox();
  context.after(() => rm(root, { recursive: true, force: true }));
  const unsafePath = join(root, "unsafe.json");
  const input = JSON.parse(await readFile(FIXTURE_URL, "utf8"));
  input.notes = "SENSITIVE_NOTE_PAYLOAD";
  await writeFile(unsafePath, JSON.stringify(input), "utf8");
  const captured = capture();

  assert.equal(await run(argv(unsafePath, join(root, "result")), captured.io), 4);
  assert.doesNotMatch(captured.stderr.join("\n"), /SENSITIVE_NOTE_PAYLOAD|unsafe\.json/);
  assert.deepEqual(captured.stdout, []);
});

test("two concurrent publishers yield exactly one complete winner", async (context) => {
  const root = await sandbox();
  context.after(() => rm(root, { recursive: true, force: true }));
  const outputPath = join(root, "result");
  const first = capture();
  const second = capture();
  const results = await Promise.all([
    run(argv(FIXTURE_PATH, outputPath), first.io),
    run(argv(FIXTURE_PATH, outputPath), second.io),
  ]);

  assert.deepEqual(results.sort(), [0, 6]);
  const names = (await readdir(outputPath)).sort();
  assert.deepEqual(names, ["analysis.json", "brief.md"]);
  assert.equal(first.stdout.length + second.stdout.length, 1);
});

test("runtime source remains offline, advisory, clockless, and model-free", async () => {
  const sourceFiles = [
    "analyze.mjs",
    "cli.mjs",
    "economics.mjs",
    "errors.mjs",
    "pareto.mjs",
    "privacy.mjs",
    "render.mjs",
    "schema.mjs",
    "vram.mjs",
  ];
  const source = (
    await Promise.all(
      sourceFiles.map((name) => readFile(new URL(`../src/${name}`, import.meta.url), "utf8")),
    )
  ).join("\n");
  assert.doesNotMatch(
    source,
    /node:(?:http|https|net|tls|dgram|dns|child_process)|\bfetch\s*\(|\bWebSocket\b|process\.env|Date\.now|Math\.random|openai|anthropic/i,
  );
});
