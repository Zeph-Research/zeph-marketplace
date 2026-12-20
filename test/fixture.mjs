import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { toolsRoot } from "../scripts/listing.mjs";

export const ICON =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><path d="M0 0h1v1z"/></svg>';

export function iconPath(id, svg = ICON) {
  const hash = createHash("sha256").update(svg).digest("hex").slice(0, 8);
  return `icons/${id}-${hash}.svg`;
}

export function png(width) {
  const bytes = Buffer.alloc(64);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(bytes);
  bytes.writeUInt32BE(width, 16);
  bytes.writeUInt32BE(800, 20);
  return bytes;
}

export function entry(id, changes = {}) {
  return {
    id,
    displayName: "Notes",
    description: "Keeps notes beside each thread.",
    icon: { url: `./${iconPath(id)}` },
    screenshots: [`./screenshots/${id}/main.png`],
    overview: `./overview/${id}.md`,
    tags: ["notes"],
    author: { name: "Acme", github: "acme" },
    category: "thread-content",
    source: {
      git: { url: "https://github.com/acme/bb-plugin-notes.git", range: "^1.0.0" },
    },
    ...changes,
  };
}

export function listingFiles(id, changes = {}) {
  return {
    [`entries/${id}.json`]: JSON.stringify(entry(id, changes)),
    [iconPath(id)]: ICON,
    [`screenshots/${id}/main.png`]: png(1200),
    [`overview/${id}.md`]: "Notes stay beside the thread.\n",
  };
}

export function git(root, ...args) {
  return execFileSync(
    "git",
    ["-C", root, "-c", "user.name=Test", "-c", "user.email=test@example.com", ...args],
    { encoding: "utf8" },
  ).trim();
}

export function writeFiles(root, files) {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
}

export function commit(root, files, message = "Change") {
  writeFiles(root, files);
  git(root, "add", "--all");
  git(root, "commit", "--quiet", "--message", message);
  return git(root, "rev-parse", "HEAD");
}

export function marketplace(context, files = {}) {
  const root = mkdtempSync(join(tmpdir(), "zeph-marketplace-test-"));
  context.after(() => rmSync(root, { recursive: true, force: true }));
  cpSync(join(toolsRoot, "marketplace.base.json"), join(root, "marketplace.base.json"));
  git(root, "init", "--quiet", "--initial-branch=main");
  commit(root, files, "Start");
  return root;
}
