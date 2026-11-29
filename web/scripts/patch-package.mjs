// Run once from web/. Preserves unrelated scripts and all dependency declarations.
import fs from "node:fs";
const path = "package.json";
const p = JSON.parse(fs.readFileSync(path, "utf8"));
p.scripts = { ...p.scripts,
  lint: "eslint .",
  typecheck: "tsc --noEmit",
  "test:unit": "vitest run tests",
  "test:rls": "node --env-file=.env.test.local scripts/test-rls.mjs",
  "test:anonymous": "node --env-file=.env.local scripts/verify-anonymous.mjs",
};
fs.writeFileSync(path, JSON.stringify(p, null, 2) + "\n");
console.log("Added lint, typecheck, test:unit, test:rls, and test:anonymous scripts.");
