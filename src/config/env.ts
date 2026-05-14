import { existsSync, readFileSync } from "node:fs";
import { isAbsolute, resolve } from "node:path";
import { z } from "zod";
import "dotenv/config";

const jsonShape = z.object({
  DISCORD_TOKEN: z.string().optional(),
  DISCORD_CLIENT_ID: z.string().optional(),
  DATABASE_URL: z.string().optional(),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).optional(),
});

function resolveConfigFilePath(): string | null {
  if (process.env.CONFIG_PATH) {
    const raw = process.env.CONFIG_PATH;
    const candidate = isAbsolute(raw) ? raw : resolve(process.cwd(), raw);
    if (!existsSync(candidate)) {
      throw new Error(`CONFIG_PATH points to a missing file: ${candidate}`);
    }
    return candidate;
  }

  for (const name of ["config.json", "json.config"] as const) {
    const p = resolve(process.cwd(), name);
    if (existsSync(p)) return p;
  }

  return null;
}

function readJsonConfig(path: string | null): z.infer<typeof jsonShape> {
  if (!path) return {};

  try {
    const parsed: unknown = JSON.parse(readFileSync(path, "utf8"));
    return jsonShape.parse(parsed);
  } catch (err) {
    throw new Error(`Failed to read/parse config JSON at ${path}: ${String(err)}`);
  }
}

function pick(
  key: keyof z.infer<typeof jsonShape>,
  json: z.infer<typeof jsonShape>
): string | undefined {
  const fromEnv = process.env[key];
  if (fromEnv != null && fromEnv !== "") return fromEnv;
  const fromJson = json[key];
  if (typeof fromJson === "string" && fromJson !== "") return fromJson;
  return undefined;
}

export const loadedConfigPath = resolveConfigFilePath();
const json = readJsonConfig(loadedConfigPath);

const merged = {
  DISCORD_TOKEN: pick("DISCORD_TOKEN", json),
  DISCORD_CLIENT_ID: pick("DISCORD_CLIENT_ID", json),
  DATABASE_URL: pick("DATABASE_URL", json),
  LOG_LEVEL: pick("LOG_LEVEL", json) ?? "info",
};

const envSchema = z.object({
  DISCORD_TOKEN: z.string().min(1),
  DISCORD_CLIENT_ID: z.string().min(1),
  DATABASE_URL: z.string().min(1),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
});

export const env = envSchema.parse(merged);
