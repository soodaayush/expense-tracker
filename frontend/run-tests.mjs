// Vitest fails to start when Windows reports the folder with a lowercase drive letter ("c:"), as
// VS Code terminals often do. Start it from the real, correctly cased path instead.
import { spawnSync } from "node:child_process";
import { realpathSync } from "node:fs";

const cwd = realpathSync.native(process.cwd());
const args = [`${cwd}/node_modules/vitest/vitest.mjs`, "run", ...process.argv.slice(2)];
process.exit(spawnSync(process.execPath, args, { cwd, stdio: "inherit" }).status ?? 1);
