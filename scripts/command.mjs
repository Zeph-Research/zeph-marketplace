import { resolve } from "node:path";
import { parseArgs } from "node:util";

export function commandOptions(extra = {}) {
  const { values } = parseArgs({
    options: { root: { type: "string", default: process.cwd() }, ...extra },
  });
  return { ...values, root: resolve(values.root) };
}

export function finish(problems, success) {
  if (problems.length === 0) {
    console.log(success);
    return;
  }
  console.error(`Found ${problems.length} problem(s):`);
  for (const problem of problems) console.error(`- ${problem}`);
  process.exitCode = 1;
}
