import { cpSync, existsSync, mkdirSync, readdirSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const pluginRoot = join(__dirname, "..");
const assetsDir = join(pluginRoot, "assets");

function installAssets(): void {
  const projectDir = process.cwd();
  const opencodeDir = join(projectDir, ".opencode");

  const dirs = ["agents", "commands"] as const;
  for (const dir of dirs) {
    const src = join(assetsDir, dir);
    if (!existsSync(src)) continue;

    copyDirectory(src, join(opencodeDir, dir));
  }

  const installed = dirs
    .filter((d) => existsSync(join(assetsDir, d)))
    .map((d) => `.opencode/${d}/`);
  console.error(`[spec-refiner] Installed assets: ${installed.join(", ")}`);
}

function copyDirectory(src: string, dest: string): void {
  if (!existsSync(dest)) {
    mkdirSync(dest, { recursive: true });
  }

  const entries = readdirSync(src, { withFileTypes: true });
  for (const entry of entries) {
    const srcPath = join(src, entry.name);
    const destPath = join(dest, entry.name);

    if (entry.isDirectory()) {
      copyDirectory(srcPath, destPath);
    } else if (entry.isFile() && !existsSync(destPath)) {
      cpSync(srcPath, destPath);
    }
  }
}

installAssets();

export default {
  name: "spec-refiner",
  description: "Feature spec refinement: clarifies requirements, writes spec.md artifact",
};
