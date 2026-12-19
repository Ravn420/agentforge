/* eslint-disable @typescript-eslint/no-require-imports */
const { spawnSync } = require("node:child_process");

const commands = [
  ["--test", "scripts/**/*.test.mjs"],
  [
    "--experimental-strip-types",
    "--test",
    "src/lib/app-data/app-data.test.ts",
    "src/lib/app-data/readiness-schedule.test.ts",
    "src/lib/auth/gate-identity.test.ts",
    "src/lib/auth/sign-in-gate.test.ts",
    "src/lib/preview-path-prefix.test.ts",
  ],
];

for (const args of commands) {
  const result = spawnSync(process.execPath, args, { stdio: "inherit" });
  if (result.error) {
    console.error(result.error.message);
    process.exit(1);
  }
  if (result.status !== 0) process.exit(result.status ?? 1);
}
