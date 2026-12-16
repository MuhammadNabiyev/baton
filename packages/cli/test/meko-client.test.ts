import { describe, expect, it } from "vitest";
import { CliError, redact } from "../src/errors.js";
import { MekoError, describeShape, requireApiKey, unwrapToolResult, withDebug } from "../src/meko/client.js";
import { FakeMeko } from "./helpers.js";

const text = (value: string) => ({ content: [{ type: "text", text: value }] });

describe("unwrapToolResult", () => {
  it("parses JSON text", () => {
    expect(unwrapToolResult("t", text('{"id":"abc"}'))).toEqual({ id: "abc" });
    expect(unwrapToolResult("t", text("[1,2]"))).toEqual([1, 2]);
  });

  it("returns plain text as is", () => {
    expect(unwrapToolResult("t", text("done"))).toBe("done");
  });

  it("prefers structuredContent", () => {
    expect(unwrapToolResult("t", { content: [], structuredContent: { a: 1 } })).toEqual({ a: 1 });
  });

  it("joins several JSON parts into an array", () => {
    const result = { content: [{ type: "text", text: '{"a":1}' }, { type: "text", text: '{"b":2}' }] };
    expect(unwrapToolResult("t", result)).toEqual([{ a: 1 }, { b: 2 }]);
  });

  it("throws on isError", () => {
    expect(() => unwrapToolResult("memory_add", { ...text("boom"), isError: true })).toThrow(/memory_add failed: boom/);
  });

  it("treats an {error, detail} result as a failure", () => {
    expect(() => unwrapToolResult("t", text('{"error":"not allowed","detail":"no grant"}'))).toThrow(/not allowed.*no grant/);
  });

  it("treats pydantic validation text as a failure even without isError", () => {
    const message = "1 validation error for call[memory_add]\nmetadata\n  Input should be a valid string";
    expect(() => unwrapToolResult("memory_add", text(message))).toThrow(MekoError);
  });

  it("does not mistake normal results for failures", () => {
    expect(unwrapToolResult("t", text('{"results":[],"error":null}'))).toEqual({ results: [], error: null });
  });
});

describe("requireApiKey", () => {
  it("returns the key", () => {
    expect(requireApiKey({ MEKO_API_KEY: " mko_tkn_abc " })).toBe("mko_tkn_abc");
  });

  it("fails with a clear message when missing or blank", () => {
    expect(() => requireApiKey({})).toThrow(CliError);
    expect(() => requireApiKey({ MEKO_API_KEY: "  " })).toThrow(/MEKO_API_KEY is not set/);
  });
});

describe("redact", () => {
  it("removes every copy of the secret", () => {
    expect(redact("a mko_tkn_secret b mko_tkn_secret", "mko_tkn_secret")).toBe("a [redacted] b [redacted]");
  });

  it("leaves text alone without a usable secret", () => {
    expect(redact("hello", undefined)).toBe("hello");
    expect(redact("hello", "ab")).toBe("hello");
  });
});

describe("describeShape and withDebug", () => {
  it("describes shapes without content", () => {
    expect(describeShape({ results: [{ id: "x" }], total: 3 })).toBe("{results:array[1]<{id:string}>,total:number}");
  });

  it("logs the call, the shape and a raw copy", async () => {
    const fake = new FakeMeko();
    const lines: string[] = [];
    const client = withDebug(fake, (line) => lines.push(line));
    await client.callTool("conversation_create", { title: "t", agent_id: "claude" });
    expect(lines[0]).toContain("meko> conversation_create");
    expect(lines.some((line) => line.includes("shape={"))).toBe(true);
    expect(lines.some((line) => line.includes("raw="))).toBe(true);
  });
});
