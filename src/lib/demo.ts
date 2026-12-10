import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

export interface DemoConfig {
  wallet: string;
  asOf: number;
  maxTx: number;
  recordedAt: string;
}

/** The recorded demo wallet (fixtures/demo.json), replayable offline with no API keys. */
export function demoConfig(): DemoConfig | null {
  const p = path.join(process.cwd(), "fixtures", "demo.json");
  if (!existsSync(p)) return null;
  return JSON.parse(readFileSync(p, "utf8")) as DemoConfig;
}
