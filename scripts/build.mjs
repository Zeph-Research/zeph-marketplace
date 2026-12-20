import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { commandOptions, finish } from "./command.mjs";
import { buildDocument, readListing } from "./listing.mjs";

const options = commandOptions({ out: { type: "string", default: "dist" } });
const listing = readListing(options.root);
const problems = [...listing.problems];

if (problems.length === 0) {
  const built = buildDocument(options.root, listing);
  problems.push(...built.problems);
  if (problems.length === 0) {
    const site = resolve(options.out);
    const target = join(site, "v2");
    rmSync(target, { recursive: true, force: true });
    mkdirSync(target, { recursive: true });
    writeFileSync(
      join(target, "marketplace.json"),
      `${JSON.stringify(built.document, null, 2)}\n`,
    );
    for (const asset of listing.assets) {
      mkdirSync(dirname(join(target, asset)), { recursive: true });
      cpSync(join(options.root, asset), join(target, asset));
    }
  }
}

finish(problems, `Built ${listing.entries.length} listing(s).`);
