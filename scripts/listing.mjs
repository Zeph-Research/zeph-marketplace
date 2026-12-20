import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, lstatSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Ajv2020 } from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import semver from "semver";
import { iconProblem, imageSize } from "./images.mjs";
import { overviewProblems } from "./overview.mjs";

export const toolsRoot = dirname(dirname(fileURLToPath(import.meta.url)));

const ENTRY_FIELDS = new Set([
  "id",
  "displayName",
  "description",
  "icon",
  "tags",
  "author",
  "source",
  "category",
  "screenshots",
  "overview",
]);
const PLUGIN_ID = /^[a-z0-9][a-z0-9-]*$/;
const ICON_MAX_BYTES = 256 * 1024;
const SCREENSHOT_MAX_BYTES = 2 * 1024 * 1024;
const SCREENSHOT_MIN_WIDTH = 1200;

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

const schema = readJson(
  join(toolsRoot, "schema", "marketplace-v2.schema.json"),
);
const ajv = new Ajv2020({ allErrors: true, strict: false });
addFormats.default(ajv);
ajv.addSchema(schema);
const validateDocument = ajv.getSchema(schema.$id);
const validateEntry = ajv.compile({ $ref: `${schema.$id}#/$defs/entry` });
const reserved = readJson(join(toolsRoot, "reserved-plugin-ids.json"));

function schemaProblems(validate, prefix) {
  return (validate.errors ?? []).map((error) => {
    const extra =
      error.params?.additionalProperty === undefined
        ? ""
        : ` ("${error.params.additionalProperty}")`;
    return `${prefix}${error.instancePath} ${error.message}${extra}`;
  });
}

export function derivePluginId(packageName) {
  const base = packageName.split("/").at(-1) ?? packageName;
  return base
    .replace(/^bb-plugin-/, "")
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function reservedIdProblem(id) {
  const prefix = reserved.prefixes.find((value) => id.startsWith(value));
  if (prefix !== undefined) return `ids that start with "${prefix}" are reserved`;
  return reserved.ids.includes(id)
    ? `"${id}" belongs to a plugin that ships with the app; rename your package`
    : null;
}

function regularFile(path) {
  return existsSync(path) && lstatSync(path).isFile();
}

function listFiles(root, directory) {
  const path = join(root, directory);
  if (!existsSync(path)) return [];
  return readdirSync(path, { withFileTypes: true }).flatMap((item) => {
    if (item.name === ".gitkeep" || item.name === "README.md") return [];
    const relative = `${directory}/${item.name}`;
    return item.isDirectory() ? listFiles(root, relative) : [relative];
  });
}

function assetPath(value) {
  return value.startsWith("./") ? value.slice(2) : value;
}

function checkIcon(root, entry, fail) {
  if (typeof entry.icon === "string") return [];
  const path = assetPath(entry.icon.url);
  const match = /^icons\/(.+)-([0-9a-f]{8})\.(svg|png|webp)$/.exec(path);
  if (match === null || match[1] !== entry.id) {
    fail(
      `icon must be "./icons/${entry.id}-<first 8 characters of its SHA-256>.svg" (or .png, .webp)`,
    );
    return [];
  }
  const file = join(root, path);
  if (!regularFile(file)) {
    fail(`icon file ${path} does not exist`);
    return [];
  }
  const bytes = readFileSync(file);
  if (bytes.length > ICON_MAX_BYTES) fail(`${path} is larger than 256 KB`);
  const hash = createHash("sha256").update(bytes).digest("hex").slice(0, 8);
  if (hash !== match[2]) {
    fail(`${path} has the wrong hash; rename it to ${entry.id}-${hash}.${match[3]}`);
  }
  const problem = iconProblem(bytes, match[3]);
  if (problem !== null) fail(`${path} ${problem}`);
  return [path];
}

function checkScreenshots(root, entry, fail) {
  return (entry.screenshots ?? []).flatMap((value) => {
    const path = assetPath(value);
    if (!path.startsWith(`screenshots/${entry.id}/`)) {
      fail(`screenshot "${value}" must be in ./screenshots/${entry.id}/`);
      return [];
    }
    const file = join(root, path);
    if (!regularFile(file)) {
      fail(`screenshot file ${path} does not exist`);
      return [];
    }
    const bytes = readFileSync(file);
    if (bytes.length > SCREENSHOT_MAX_BYTES) fail(`${path} is larger than 2 MB`);
    const image = imageSize(bytes);
    const extension = path.split(".").at(-1).toLowerCase().replace("jpeg", "jpg");
    if (image === null) fail(`${path} is not a PNG, JPEG or WebP image`);
    else if (image.type !== extension) {
      fail(`${path} is a ${image.type} image; fix its file extension`);
    } else if (image.width < SCREENSHOT_MIN_WIDTH) {
      fail(`${path} is ${image.width} pixels wide; use at least ${SCREENSHOT_MIN_WIDTH}`);
    }
    return [path];
  });
}

function checkOverview(root, entry, fail) {
  const path = `overview/${entry.id}.md`;
  if (entry.overview !== `./${path}`) {
    fail(`overview must be "./${path}"`);
    return { files: [], text: undefined };
  }
  const file = join(root, path);
  if (!regularFile(file)) {
    fail(`overview file ${path} does not exist`);
    return { files: [], text: undefined };
  }
  const { text, problems } = overviewProblems(readFileSync(file));
  for (const problem of problems) fail(`${path} ${problem}`);
  return { files: [path], text };
}

function checkSource(entry, fail) {
  const spec = entry.source.npm ?? entry.source.git;
  if (spec.range !== undefined && semver.validRange(spec.range) === null) {
    fail(`source range "${spec.range}" is not a valid version range`);
  }
  if (entry.source.npm?.registry !== undefined) {
    fail("source.npm.registry is not allowed; publish to npmjs.com");
  }
}

export function readListing(root) {
  const problems = [];
  const base = readJson(join(root, "marketplace.base.json"));
  const categories = new Set(base.categories.map((category) => category.id));
  const entries = [];
  const used = new Set();
  for (const path of listFiles(root, "entries").sort()) {
    const fail = (message) => problems.push(`${path}: ${message}`);
    const match = /^entries\/([^/]+)\.json$/.exec(path);
    if (match === null || !PLUGIN_ID.test(match[1])) {
      fail("name the file entries/<plugin-id>.json");
      continue;
    }
    if (!regularFile(join(root, path))) {
      fail("must be a regular file");
      continue;
    }
    let entry;
    try {
      entry = readJson(join(root, path));
    } catch (error) {
      fail(`is not valid JSON: ${error.message}`);
      continue;
    }
    if (!validateEntry(entry)) {
      problems.push(...schemaProblems(validateEntry, `${path}: `));
      continue;
    }
    for (const field of Object.keys(entry)) {
      if (!ENTRY_FIELDS.has(field)) fail(`remove the field "${field}"`);
    }
    if (entry.id !== match[1]) fail(`id "${entry.id}" must match the file name`);
    const idProblem = reservedIdProblem(entry.id);
    if (idProblem !== null) fail(idProblem);
    if (entry.author.github === undefined) {
      fail("author.github is required; it decides who can change this listing");
    }
    if (entry.category === undefined) fail("category is required");
    else if (!categories.has(entry.category)) {
      fail(`category "${entry.category}" is not in marketplace.base.json`);
    }
    checkSource(entry, fail);
    const overview = checkOverview(root, entry, fail);
    for (const file of [
      path,
      ...checkIcon(root, entry, fail),
      ...checkScreenshots(root, entry, fail),
      ...overview.files,
    ]) {
      used.add(file);
    }
    entries.push({ ...entry, overview: overview.text });
  }
  for (const directory of ["icons", "screenshots", "overview"]) {
    for (const path of listFiles(root, directory)) {
      if (!used.has(path)) problems.push(`${path}: no entry uses this file`);
    }
  }
  const assets = [...used].filter((path) => /^(icons|screenshots)\//.test(path));
  return { base, entries, assets, problems };
}

function firstPublished(root, id) {
  const output = execFileSync(
    "git",
    [
      "-C",
      root,
      "log",
      "--diff-filter=A",
      "--format=%cI",
      "--",
      `entries/${id}.json`,
    ],
    { encoding: "utf8" },
  );
  return output.trim().split("\n").at(-1) || undefined;
}

export function buildDocument(root, { base, entries }) {
  const document = {
    ...base,
    plugins: entries.map((entry) => {
      const publishedAt = firstPublished(root, entry.id);
      return publishedAt === undefined ? entry : { ...entry, publishedAt };
    }),
  };
  const plain = JSON.parse(JSON.stringify(document));
  const problems = validateDocument(plain)
    ? []
    : schemaProblems(validateDocument, "marketplace.json");
  return { document: plain, problems };
}
