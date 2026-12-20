import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { buildDocument, derivePluginId, readListing, toolsRoot } from "../scripts/listing.mjs";
import { entry, iconPath, listingFiles, marketplace, png } from "./fixture.mjs";

function problems(context, files) {
  return readListing(marketplace(context, files)).problems;
}

test("this repository's own listings are valid", () => {
  const listing = readListing(toolsRoot);
  assert.deepEqual(listing.problems, []);
  assert.deepEqual(buildDocument(toolsRoot, listing).problems, []);
});

test("a good submission builds a document and its files", (context) => {
  const root = marketplace(context, listingFiles("notes"));
  const out = join(root, "dist");
  execFileSync(process.execPath, [
    join(toolsRoot, "scripts/build.mjs"),
    "--root",
    root,
    "--out",
    out,
  ]);
  const document = JSON.parse(readFileSync(join(out, "v2/marketplace.json"), "utf8"));
  assert.equal(document.name, "zeph-community");
  assert.equal(document.plugins[0].overview, "Notes stay beside the thread.");
  assert.match(document.plugins[0].publishedAt, /^\d{4}-\d\d-\d\dT/);
  assert.ok(existsSync(join(out, "v2", iconPath("notes"))));
  assert.ok(existsSync(join(out, "v2/screenshots/notes/main.png")));
});

test("a bad submission fails the build and writes nothing", (context) => {
  const root = marketplace(context, listingFiles("notes", { category: "nope" }));
  const out = join(root, "dist");
  const result = spawnSync(
    process.execPath,
    [join(toolsRoot, "scripts/build.mjs"), "--root", root, "--out", out],
    { encoding: "utf8" },
  );
  assert.equal(result.status, 1);
  assert.match(result.stderr, /category "nope" is not in marketplace\.base\.json/);
  assert.equal(existsSync(out), false);
});

const badEntries = [
  ["an unknown field", { price: 5 }, /additional properties.*price/],
  ["a build-owned date", { publishedAt: "2026-01-01T00:00:00Z" }, /remove the field "publishedAt"/],
  ["no category", { category: undefined }, /category is required/],
  ["no GitHub owner", { author: { name: "Acme" } }, /author\.github is required/],
  ["a different id", { id: "other" }, /must match the file name/],
  ["a bad tag", { tags: ["Not Kebab"] }, /tags\/0/],
  ["an http source", { source: { git: { url: "http://a.example/x.git", ref: "v1" } } }, /source/],
  [
    "a bad range",
    { source: { git: { url: "https://github.com/a/b.git", range: "latest please" } } },
    /not a valid version range/,
  ],
  [
    "a private npm registry",
    { source: { npm: { package: "x", registry: "https://npm.example" } } },
    /registry is not allowed/,
  ],
  ["a remote icon", { icon: { url: "https://a.example/i.svg" } }, /icon must be/],
  ["a missing overview", { overview: undefined }, /overview must be/],
  ["a remote screenshot", { screenshots: ["https://a.example/a.png"] }, /must be in/],
];

for (const [name, changes, expected] of badEntries) {
  test(`rejects an entry with ${name}`, (context) => {
    assert.match(problems(context, listingFiles("notes", changes)).join("\n"), expected);
  });
}

test("rejects broken JSON", (context) => {
  assert.match(problems(context, { "entries/notes.json": "{" })[0], /not valid JSON/);
});

test("rejects ids that ship with the app", (context) => {
  assert.match(problems(context, listingFiles("github")).join("\n"), /ships with the app/);
  assert.match(problems(context, listingFiles("bb--x")).join("\n"), /are reserved/);
});

test("rejects an icon that runs a script", (context) => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>';
  const path = iconPath("notes", svg);
  const files = {
    ...listingFiles("notes", { icon: { url: `./${path}` } }),
    [path]: svg,
  };
  assert.match(problems(context, files).join("\n"), /must not contain <script>/);
});

test("rejects an icon that loads a remote file", (context) => {
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg"><path fill="url(https://a.example/x)"/></svg>';
  const path = iconPath("notes", svg);
  const files = {
    ...listingFiles("notes", { icon: { url: `./${path}` } }),
    [path]: svg,
  };
  assert.match(problems(context, files).join("\n"), /must not load anything/);
});

test("rejects an icon whose name has the wrong hash", (context) => {
  const files = listingFiles("notes", {
    icon: { url: "./icons/notes-00000000.svg" },
  });
  files["icons/notes-00000000.svg"] = files[iconPath("notes")];
  delete files[iconPath("notes")];
  assert.match(problems(context, files).join("\n"), /wrong hash/);
});

test("rejects a narrow or mislabelled screenshot", (context) => {
  const files = listingFiles("notes");
  files["screenshots/notes/main.png"] = png(800);
  assert.match(problems(context, files).join("\n"), /800 pixels wide/);
  files["screenshots/notes/main.png"] = "not an image";
  assert.match(problems(context, files).join("\n"), /is not a PNG, JPEG or WebP/);
});

const badOverviews = [
  ["HTML", "<b>hi</b>", /must not contain html/],
  ["an image", "![x](https://a.example/x.png)", /must not contain image/],
  ["a table", "| a |\n| - |\n| b |", /must not contain table/],
  ["a task list", "- [ ] a", /task lists/],
  ["an http link", "[a](http://a.example)", /not https/],
  ["too much text", "a".repeat(4001), /4001 characters/],
  ["no text", " ", /is empty/],
];

for (const [name, text, expected] of badOverviews) {
  test(`rejects an overview with ${name}`, (context) => {
    const files = { ...listingFiles("notes"), "overview/notes.md": text };
    assert.match(problems(context, files).join("\n"), expected);
  });
}

test("rejects files that no entry uses", (context) => {
  const files = { ...listingFiles("notes"), "overview/old.md": "Old" };
  assert.deepEqual(problems(context, files), ["overview/old.md: no entry uses this file"]);
});

test("rejects a listing file that is a link", (context) => {
  const linked = marketplace(context, { "entries/notes.json": JSON.stringify(entry("notes")) });
  symlinkSync("/etc/hosts", join(linked, "entries/hosts.json"));
  assert.ok(
    readListing(linked).problems.includes("entries/hosts.json: must be a regular file"),
  );
});

test("derives the same plugin id as the app", () => {
  assert.equal(derivePluginId("@acme/bb-plugin-release.notes"), "release-notes");
  assert.equal(derivePluginId("bb_plugin_notes"), "bb-plugin-notes");
});
