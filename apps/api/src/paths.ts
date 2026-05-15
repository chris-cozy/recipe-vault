import { mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const apiDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(apiDir, "../../..");

export const dataDir = resolveRuntimePath(process.env.RECIPE_VAULT_DATA_DIR, "data");
export const uploadsDir = resolveRuntimePath(process.env.RECIPE_VAULT_UPLOADS_DIR, "uploads");
export const webDistDir = resolveRuntimePath(process.env.RECIPE_VAULT_WEB_DIST_DIR, "apps/web/dist");
export const databasePath = path.resolve(dataDir, "recipe-vault.sqlite");

export function ensureLocalDirs() {
  mkdirSync(dataDir, { recursive: true });
  mkdirSync(uploadsDir, { recursive: true });
}

function resolveRuntimePath(value: string | undefined, fallback: string): string {
  return path.resolve(repoRoot, value || fallback);
}
