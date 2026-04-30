import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";

export type BundleRecord = {
  kind: "bundle" | "done";
  entry: string;
  bytes: number;
  sha256: string;
  partialCount: number;
};

export function sha256(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

export function encodeRecord(record: BundleRecord): string {
  return `${JSON.stringify(record)}\n`;
}

export function writeJsonl(path: string, records: BundleRecord[]): void {
  writeFileSync(path, records.map(encodeRecord).join(""), "utf8");
}
