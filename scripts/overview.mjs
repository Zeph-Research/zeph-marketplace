import { fromMarkdown } from "mdast-util-from-markdown";
import { gfmFromMarkdown } from "mdast-util-gfm";
import { gfm } from "micromark-extension-gfm";

const MAX_CHARACTERS = 4000;
const ALLOWED_NODES = new Set([
  "root",
  "heading",
  "paragraph",
  "text",
  "emphasis",
  "strong",
  "delete",
  "inlineCode",
  "code",
  "blockquote",
  "list",
  "listItem",
  "thematicBreak",
  "break",
  "link",
  "linkReference",
  "definition",
]);

function isHttps(url) {
  return URL.canParse(url) && new URL(url).protocol === "https:";
}

function collect(node, problems) {
  if (!ALLOWED_NODES.has(node.type)) problems.add(`must not contain ${node.type}`);
  if (node.type === "listItem" && typeof node.checked === "boolean") {
    problems.add("must not contain task lists");
  }
  if (["link", "definition"].includes(node.type) && !isHttps(node.url)) {
    problems.add(`has a link that is not https: ${node.url}`);
  }
  for (const child of node.children ?? []) collect(child, problems);
}

export function overviewProblems(bytes) {
  let text;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return { text: undefined, problems: ["is not valid UTF-8"] };
  }
  text = text.replace(/\r\n/g, "\n").trim();
  if (text.length === 0) return { text: undefined, problems: ["is empty"] };
  const problems = new Set();
  const length = [...text].length;
  if (length > MAX_CHARACTERS) {
    problems.add(`has ${length} characters; the limit is ${MAX_CHARACTERS}`);
  }
  if (/[\u0000-\u0008\u000b-\u001f\u007f]/.test(text)) {
    problems.add("contains control characters");
  }
  collect(
    fromMarkdown(text, {
      extensions: [gfm()],
      mdastExtensions: [gfmFromMarkdown()],
    }),
    problems,
  );
  return { text, problems: [...problems] };
}
