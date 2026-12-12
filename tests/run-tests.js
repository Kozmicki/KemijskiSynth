import { spawnSync } from "node:child_process";

// Zajednički runner uzastopno pokreće Node i Python testove pa prvi neuspjeh prekida daljnje pokretanje.
const python = process.env.PYTHON || (process.platform === "win32" ? "python" : "python3");
for (const [command, args] of [
  [process.execPath, ["--test", "tests/chemistry.test.js"]],
  [python, ["-m", "unittest", "discover", "-s", "tests", "-p", "test_*.py", "-v"]],
]) {
  const result = spawnSync(command, args, { stdio: "inherit" });
  if (result.error) {
    console.error(`Ne mogu pokrenuti ${command}: ${result.error.message}`);
    process.exit(1);
  }
  if (result.status !== 0) process.exit(result.status ?? 1);
}
