import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { changedPluginIds, pullRequestProblems } from "../scripts/changes.mjs";
import { commit, entry, git, iconPath, listingFiles, marketplace } from "./fixture.mjs";

function check(root, author, maintainer = false) {
  return pullRequestProblems({ root, base: "main", author, maintainer });
}

function branch(context, files = {}) {
  const root = marketplace(context, files);
  git(root, "switch", "--quiet", "--create", "change");
  return root;
}

test("an author can add their own plugin", (context) => {
  const root = branch(context);
  commit(root, listingFiles("notes"));
  assert.deepEqual(check(root, "Acme"), []);
  assert.deepEqual([...changedPluginIds(root, "main")], ["notes"]);
});

test("nobody can add a plugin under another account", (context) => {
  const root = branch(context);
  commit(root, listingFiles("notes"));
  assert.match(check(root, "mallory").join("\n"), /set author\.github to "mallory"/);
});

test("only the owner on main can change a listing", (context) => {
  const root = branch(context, listingFiles("notes"));
  commit(root, {
    "entries/notes.json": JSON.stringify(
      entry("notes", { author: { name: "M", github: "mallory" } }),
    ),
  });
  assert.match(check(root, "mallory").join("\n"), /only acme can change this listing/);
  assert.deepEqual(check(root, "acme"), []);
  assert.deepEqual(check(root, "mallory", true), []);
});

test("only the owner can change a listing's icon or text", (context) => {
  const root = branch(context, listingFiles("notes"));
  commit(root, { "overview/notes.md": "Changed" });
  assert.match(check(root, "mallory").join("\n"), /only acme can change/);
});

test("only the owner can remove a listing", (context) => {
  const root = branch(context, listingFiles("notes"));
  rmSync(join(root, "entries/notes.json"));
  rmSync(join(root, iconPath("notes")));
  commit(root, {});
  assert.match(check(root, "mallory").join("\n"), /only acme can change/);
  assert.deepEqual(check(root, "acme"), []);
});

test("a submission holds one plugin and nothing else", (context) => {
  const root = branch(context);
  commit(root, {
    ...listingFiles("notes"),
    ...listingFiles("other"),
    "scripts/build.mjs": "",
  });
  const problems = check(root, "acme").join("\n");
  assert.match(problems, /one plugin at a time/);
  assert.match(problems, /scripts\/build\.mjs: change this file in a separate/);
});

test("anyone can suggest a change to the documentation", (context) => {
  const root = branch(context);
  commit(root, { "README.md": "Fix" });
  assert.deepEqual(check(root, "mallory"), []);
});
