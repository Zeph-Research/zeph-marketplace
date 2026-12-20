import { execFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import semver from "semver";
import { derivePluginId } from "./listing.mjs";

const run = promisify(execFile);
const TIMEOUT_MS = 120_000;

async function git(args) {
  const { stdout } = await run(
    "git",
    ["-c", "core.hooksPath=/dev/null", "-c", "credential.helper=", ...args],
    {
      timeout: TIMEOUT_MS,
      maxBuffer: 16 * 1024 * 1024,
      env: {
        PATH: process.env.PATH,
        HOME: tmpdir(),
        GIT_TERMINAL_PROMPT: "0",
        GIT_ALLOW_PROTOCOL: process.env.MARKETPLACE_TEST_PROTOCOL ?? "https",
        GIT_CONFIG_NOSYSTEM: "1",
      },
    },
  );
  return stdout;
}

export function selectTag(refs, { range, tagPrefix = "" }) {
  const start = `${tagPrefix}v`;
  const versions = refs
    .filter((tag) => tag.startsWith(start))
    .map((tag) => tag.slice(start.length))
    .filter((version) => semver.parse(version)?.version === version);
  const best = semver.maxSatisfying(versions, range);
  return best === null ? null : `${start}${best}`;
}

async function releaseRef(source) {
  if (source.ref !== undefined) return source.ref;
  const output = await git(["ls-remote", "--tags", "--refs", "--", source.url]);
  const tags = output
    .split("\n")
    .map((line) => line.split("\t")[1]?.replace(/^refs\/tags\//, ""))
    .filter((tag) => tag !== undefined);
  const tag = selectTag(tags, source);
  if (tag === null) {
    const example = `${source.tagPrefix ?? ""}v1.2.3`;
    throw new Error(
      `no release tag matches ${source.range}; push a tag such as ${example}`,
    );
  }
  return `refs/tags/${tag}`;
}

async function gitManifest(source) {
  const ref = await releaseRef(source);
  const directory = await mkdtemp(join(tmpdir(), "zeph-marketplace-"));
  try {
    await git(["init", "--quiet", directory]);
    await git([
      "-C",
      directory,
      "fetch",
      "--quiet",
      "--depth=1",
      "--",
      source.url,
      ref,
    ]);
    const subdir = source.subdir?.replace(/^\.\//, "");
    const path =
      subdir === undefined ? "package.json" : `${subdir}/package.json`;
    return JSON.parse(await git(["-C", directory, "show", `FETCH_HEAD:${path}`]));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

async function npmManifest(source) {
  const name = source.package.replace("/", "%2f");
  const response = await fetch(`https://registry.npmjs.org/${name}`, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`npm answered ${response.status} for ${source.package}`);
  }
  const packument = await response.json();
  const version =
    source.range === undefined
      ? packument["dist-tags"]?.[source.tag ?? "latest"]
      : semver.maxSatisfying(Object.keys(packument.versions), source.range);
  const manifest = packument.versions?.[version];
  if (manifest === undefined) {
    throw new Error(`no published version matches ${source.range ?? source.tag}`);
  }
  return manifest;
}

export function manifestProblems(entry, manifest) {
  const problems = [];
  if (typeof manifest.name !== "string") {
    problems.push("package.json has no name");
  } else if (derivePluginId(manifest.name) !== entry.id) {
    problems.push(
      `the package "${manifest.name}" gives the id "${derivePluginId(manifest.name)}", not "${entry.id}"`,
    );
  }
  for (const field of ["name", "description"]) {
    if (typeof manifest.bb?.[field] !== "string") {
      problems.push(`package.json has no bb.${field}`);
    }
  }
  if (typeof manifest.engines?.bb !== "string") {
    problems.push("package.json has no engines.bb version range");
  }
  return problems;
}

export async function sourceProblems(entry) {
  try {
    const manifest = await (entry.source.git === undefined
      ? npmManifest(entry.source.npm)
      : gitManifest(entry.source.git));
    return manifestProblems(entry, manifest);
  } catch (error) {
    return [`could not read the released plugin: ${error.stderr || error.message}`.trim()];
  }
}

export function ownerNotice(entry) {
  const url = entry.source.git?.url;
  const owner =
    url === undefined
      ? undefined
      : /^https:\/\/github\.com\/([^/]+)\//i.exec(url)?.[1];
  if (owner?.toLowerCase() === entry.author.github?.toLowerCase()) return null;
  return `${entry.id}: the source is not under github.com/${entry.author.github}; confirm the submitter owns it`;
}
