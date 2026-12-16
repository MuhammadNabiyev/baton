import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { renderBlock } from "../src/agentsBlock.js";
import { hookSettings, installHook, mergeHookSettings } from "../src/claudeHook.js";
import { runInit } from "../src/commands/init.js";
import { makeCtx, tempDir } from "./helpers.js";

type Settings = { hooks: { UserPromptSubmit: Array<{ hooks: Array<{ command: string }> }>; PreToolUse?: unknown[] }; model?: string; theme?: string };

describe("hook settings", () => {
  it("has the shape Claude Code expects", () => {
    expect(hookSettings("baton hook claude")).toEqual({ hooks: { UserPromptSubmit: [{ hooks: [{ type: "command", command: "baton hook claude" }] }] } });
  });

  it("merges into existing settings without touching them", () => {
    const existing = JSON.stringify({
      model: "sonnet",
      hooks: {
        PreToolUse: [{ matcher: "Bash", hooks: [{ type: "command", command: "x" }] }],
        UserPromptSubmit: [{ hooks: [{ type: "command", command: "other" }] }],
      },
    });
    const merged = JSON.parse(mergeHookSettings(existing, "baton hook claude")) as Settings;
    expect(merged.model).toBe("sonnet");
    expect(merged.hooks.PreToolUse).toHaveLength(1);
    expect(merged.hooks.UserPromptSubmit).toHaveLength(2);
    expect(merged.hooks.UserPromptSubmit[1]?.hooks[0]?.command).toBe("baton hook claude");
  });

  it("is idempotent and replaces an older Baton command", () => {
    const first = mergeHookSettings(undefined, "baton hook claude");
    expect(mergeHookSettings(first, "baton hook claude")).toBe(first);
    const replaced = JSON.parse(mergeHookSettings(first, 'node "/x/index.js" hook claude')) as Settings;
    expect(replaced.hooks.UserPromptSubmit).toHaveLength(1);
    expect(replaced.hooks.UserPromptSubmit[0]?.hooks[0]?.command).toBe('node "/x/index.js" hook claude');
  });

  it("refuses to overwrite settings that are not JSON", () => {
    expect(() => mergeHookSettings("{ not json", "baton hook claude")).toThrow(/not valid JSON/);
  });

  it("installHook creates, then reports unchanged, then updates a file that had other settings", () => {
    const dir = tempDir();
    expect(installHook(dir)).toBe("created");
    expect(installHook(dir)).toBe("unchanged");

    const other = tempDir();
    mkdirSync(join(other, ".claude"), { recursive: true });
    writeFileSync(join(other, ".claude", "settings.json"), '{"theme":"dark"}');
    expect(installHook(other)).toBe("updated");
    expect((JSON.parse(readFileSync(join(other, ".claude", "settings.json"), "utf8")) as Settings).theme).toBe("dark");
  });
});

describe("agent block modes", () => {
  it("automatic mode drops the recall step and keeps asking for a note", () => {
    const auto = renderBlock("dp-1", "automatic");
    expect(auto).toContain("added to your task automatically");
    expect(auto).not.toContain("context_search");
    expect(auto).toContain("memory_add");
    expect(auto).toContain("conversation_create");
    const manual = renderBlock("dp-1", "agent");
    expect(manual).toContain("context_search");
    expect(manual).toContain("memory_add");
  });
});

describe("init and the hook", () => {
  it("prints the settings snippet and the exec hint by default", async () => {
    const { ctx, out, dir } = makeCtx();
    await runInit(ctx, {});
    const text = out.join("\n");
    expect(text).toContain("UserPromptSubmit");
    expect(text).toContain("baton hook claude");
    expect(text).toContain("baton exec -- codex exec");
    expect(() => readFileSync(join(dir, ".claude", "settings.json"))).toThrow();
    expect(readFileSync(join(dir, "AGENTS.md"), "utf8")).toContain("context_search");
  });

  it("--install-hook writes .claude/settings.json and the automatic block", async () => {
    const { ctx, dir } = makeCtx();
    await runInit(ctx, { installHook: true, hookCommand: "node /x/index.js hook claude" });
    const settings = JSON.parse(readFileSync(join(dir, ".claude", "settings.json"), "utf8")) as Settings;
    expect(settings.hooks.UserPromptSubmit[0]?.hooks[0]?.command).toBe("node /x/index.js hook claude");
    expect(readFileSync(join(dir, "CLAUDE.md"), "utf8")).toContain("added to your task automatically");
  });
});
