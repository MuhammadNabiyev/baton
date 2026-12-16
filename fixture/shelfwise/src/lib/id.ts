import { randomBytes } from "node:crypto";

const PREFIX = /^[a-z]{2,4}$/;

export function newId(prefix: string): string {
  if (!PREFIX.test(prefix)) {
    throw new Error(`Invalid id prefix: ${prefix}`);
  }
  return `${prefix}_${randomBytes(5).toString("hex")}`;
}

export function hasPrefix(id: string, prefix: string): boolean {
  return id.startsWith(`${prefix}_`);
}
