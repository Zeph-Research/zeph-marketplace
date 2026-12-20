import assert from "node:assert/strict";
import { before, test } from "node:test";
import { manifestProblems, ownerNotice, selectTag, sourceProblems } from "../scripts/sources.mjs";
import { commit, entry, git, marketplace } from "./fixture.mjs";

const manifest = {
  name: "@acme/bb-plugin-notes",
  engines: { bb: ">=1" },
  bb: { name: "Notes", description: "Notes" },
};

before(() => {
  process.env.MARKETPLACE_TEST_PROTOCOL = "file";
});

test("picks the newest release inside the range", () => {
  const tags = ["v1.0.0", "v1.4.0", "v2.0.0", "v1.5.0-rc.1", "notes/v1.9.0", "v1.x"];
  assert.equal(selectTag(tags, { range: "^1.0.0" }), "v1.4.0");
  assert.equal(selectTag(tags, { range: "^1.0.0", tagPrefix: "notes/" }), "notes/v1.9.0");
  assert.equal(selectTag(tags, { range: "^3.0.0" }), null);
});

test("reads the released package from Git", async (context) => {
  const repository = marketplace(context, {
    "plugins/notes/package.json": JSON.stringify(manifest),
  });
  git(repository, "tag", "notes/v1.0.0");
  const url = `file://${repository}`;
  const source = (changes) =>
    entry("notes", {
      source: { git: { url, subdir: "plugins/notes", range: "^1.0.0", tagPrefix: "notes/", ...changes } },
    });
  assert.deepEqual(await sourceProblems(source({})), []);
  assert.match((await sourceProblems(source({ range: "^2.0.0" })))[0], /push a tag such as notes\/v1\.2\.3/);
  assert.match((await sourceProblems(source({ subdir: "missing" })))[0], /could not read/);
  commit(repository, { "plugins/notes/package.json": JSON.stringify({ ...manifest, name: "other" }) });
  const pinned = entry("notes", { source: { git: { url, subdir: "plugins/notes", ref: "main" } } });
  assert.match((await sourceProblems(pinned))[0], /gives the id "other"/);
});

test("explains a package that is not a plugin", () => {
  assert.deepEqual(manifestProblems(entry("notes"), manifest), []);
  assert.deepEqual(manifestProblems(entry("notes"), { name: "notes" }), [
    "package.json has no bb.name",
    "package.json has no bb.description",
    "package.json has no engines.bb version range",
  ]);
});

test("tells the reviewer when the source has another owner", () => {
  assert.equal(ownerNotice(entry("notes")), null);
  assert.match(
    ownerNotice(entry("notes", { author: { name: "M", github: "mallory" } })),
    /confirm the submitter owns it/,
  );
});
