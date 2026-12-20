import { changedPluginIds } from "./changes.mjs";
import { commandOptions, finish } from "./command.mjs";
import { readListing } from "./listing.mjs";
import { ownerNotice, sourceProblems } from "./sources.mjs";

const options = commandOptions({ base: { type: "string" } });
const { entries } = readListing(options.root);
const changed =
  options.base === undefined
    ? null
    : changedPluginIds(options.root, options.base);
const selected = entries.filter((entry) => changed === null || changed.has(entry.id));
const problems = [];

for (const entry of selected) {
  const notice = ownerNotice(entry);
  if (notice !== null) console.log(`::warning::${notice}`);
  for (const problem of await sourceProblems(entry)) {
    problems.push(`${entry.id}: ${problem}`);
  }
}

finish(problems, `Checked the source of ${selected.length} listing(s).`);
