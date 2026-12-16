import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { runCli, type CliDeps } from "../src/program.js";
import { DATAPACK_ID, FakeMeko, tempDir } from "./helpers.js";

const SECRET = "mko_tkn_super_secret_value_123";

function setup(env: NodeJS.ProcessEnv = {}, fake = new FakeMeko()) {
  const dir = tempDir();
  const out: string[] = [];
  const err: string[] = [];
  const deps: CliDeps = { cwd: dir, env, out: (line) => out.push(line), err: (line) => err.push(line), createClient: () => fake };
  return { dir, out, err, deps, fake };
}

describe("runCli", () => {
  it("runs a command end to end through commander", async () => {
    const { deps, out, dir } = setup({ MEKO_API_KEY: SECRET });
    writeFileSync(join(dir, ".baton.json"), JSON.stringify({ datapackId: DATAPACK_ID, name: "x" }));
    expect(await runCli(["recall", "add a loan report"], deps)).toBe(0);
    expect(out.join("\n")).toContain("Baton recall");
  });

  it("fails with a clear message when MEKO_API_KEY is missing", async () => {
    const { deps, err } = setup();
    deps.createClient = undefined;
    expect(await runCli(["recall", "x", "--datapack", "d"], deps)).toBe(1);
    expect(err.join("\n")).toMatch(/MEKO_API_KEY is not set/);
  });

  it("never prints the key, even when an error message contains it", async () => {
    const fake = new FakeMeko();
    fake.handlers.context_search = () => {
      throw new Error(`upstream said: bad token ${SECRET}`);
    };
    const { deps, err, out } = setup({ MEKO_API_KEY: SECRET }, fake);
    expect(await runCli(["recall", "x", "--datapack", "d", "--debug"], deps)).toBe(1);
    const everything = [...err, ...out].join("\n");
    expect(everything).not.toContain(SECRET);
    expect(everything).toContain("[redacted]");
  });

  it("--debug prints the raw response shape to stderr", async () => {
    const { deps, err } = setup({ MEKO_API_KEY: SECRET });
    await runCli(["recall", "x", "--datapack", "d", "--debug"], deps);
    expect(err.some((line) => line.startsWith("meko< context_search shape={results:"))).toBe(true);
  });

  it("rejects unknown options with exit code 1", async () => {
    const { deps } = setup();
    expect(await runCli(["recall", "x", "--nope"], deps)).toBe(1);
  });

  it("prints help and exits 0", async () => {
    const { deps, out } = setup();
    expect(await runCli(["--help"], deps)).toBe(0);
    expect(out.join("\n")).toContain("bench");
  });

  it("note maps flags to the Meko call", async () => {
    const { deps, fake } = setup({ MEKO_API_KEY: SECRET });
    const code = await runCli(["note", "Dates go through lib/time", "--kind", "convention", "--why", "policy check", "--files", "src/lib/time.ts", "--agent", "claude", "--datapack", "d1"], deps);
    expect(code).toBe(0);
    expect(fake.named("memory_add")[0]?.args).toMatchObject({ datapack_id: "d1", agent_id: "claude" });
  });
});
