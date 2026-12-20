import { execFileSync } from "node:child_process";

const LISTING_FILE =
  /^(?:entries\/(?<entry>[^/]+)\.json|icons\/(?<icon>[^/]+)-[0-9a-f]{8}\.(?:svg|png|webp)|screenshots\/(?<screenshot>[^/]+)\/[^/]+|overview\/(?<overview>[^/]+)\.md)$/;
const LISTING_DIRECTORY = /^(?:entries|icons|screenshots|overview)\//;

function git(root, ...args) {
  return execFileSync("git", ["-C", root, ...args], { encoding: "utf8" });
}

export function changedFiles(root, base) {
  return git(root, "diff", "--name-only", "--no-renames", "-z", `${base}...HEAD`)
    .split("\0")
    .filter((path) => path.length > 0);
}

export function pluginIdForFile(path) {
  const groups = LISTING_FILE.exec(path)?.groups;
  if (groups === undefined) return null;
  return groups.entry ?? groups.icon ?? groups.screenshot ?? groups.overview;
}

export function changedPluginIds(root, base) {
  const ids = changedFiles(root, base).map(pluginIdForFile);
  return new Set(ids.filter((id) => id !== null));
}

export function entryOwner(root, commit, id) {
  let source;
  try {
    source = execFileSync(
      "git",
      ["-C", root, "show", `${commit}:entries/${id}.json`],
      { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
    );
  } catch {
    return undefined;
  }
  try {
    return JSON.parse(source).author?.github ?? null;
  } catch {
    return null;
  }
}

export function pullRequestProblems({ root, base, author, maintainer }) {
  const files = changedFiles(root, base);
  const listingFiles = files.filter((path) => LISTING_DIRECTORY.test(path));
  if (maintainer || listingFiles.length === 0) return [];
  const problems = files
    .filter((path) => !LISTING_DIRECTORY.test(path))
    .map((path) => `${path}: change this file in a separate pull request`);
  const ids = new Set();
  for (const path of listingFiles) {
    const id = pluginIdForFile(path);
    if (id === null) problems.push(`${path}: is not a listing file`);
    else ids.add(id);
  }
  if (ids.size > 1) {
    problems.push(
      `this pull request changes ${[...ids].sort().join(", ")}; submit one plugin at a time`,
    );
  }
  const same = (login) => login?.toLowerCase() === author.toLowerCase();
  const mergeBase = git(root, "merge-base", base, "HEAD").trim();
  for (const id of ids) {
    const before = entryOwner(root, mergeBase, id);
    const after = entryOwner(root, "HEAD", id);
    if (before !== undefined && !same(before)) {
      problems.push(`${id}: only ${before ?? "a maintainer"} can change this listing`);
    } else if (before === undefined && !same(after)) {
      problems.push(
        `${id}: set author.github to "${author}", the account that opened this pull request`,
      );
    }
  }
  return problems;
}
