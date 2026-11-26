// Runs every test file in test/ and reports PASS / FAIL per file. Run: node test/run_all.js
"use strict";
const { spawnSync } = require("child_process"), fs = require("fs"), path = require("path");
const files = fs.readdirSync(__dirname).filter(f => f.endsWith("_test.js")).sort();
let failed = 0;
for (const f of files) {
  const r = spawnSync(process.execPath, [path.join(__dirname, f)], { encoding: "utf8" });
  process.stdout.write(r.stdout + r.stderr);
  console.log(r.status === 0 ? "PASS" : "FAIL", f, "\n");
  if (r.status !== 0) failed++;
}
console.log(`${files.length - failed} of ${files.length} test files passed`);
process.exit(failed ? 1 : 0);
