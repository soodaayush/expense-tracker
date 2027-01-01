// Starts the whole app. The local Azure tools only run on Node 22 or older, so the "node" dev
// dependency supplies that version, whatever is installed on this computer.
import { spawn } from "node:child_process";

// The Functions host starts its own Node process and would otherwise use the installed one.
process.env.languageWorkers__node__defaultExecutablePath = process.execPath;

const swa = spawn(
  'swa start http://localhost:5173 --api-location ./api --run "npm run dev --prefix frontend"',
  { stdio: "inherit", shell: true }
);
swa.on("exit", (code) => process.exit(code ?? 1));
