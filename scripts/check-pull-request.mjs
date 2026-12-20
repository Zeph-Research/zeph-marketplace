import { pullRequestProblems } from "./changes.mjs";
import { commandOptions, finish } from "./command.mjs";

const options = commandOptions({
  base: { type: "string" },
  author: { type: "string" },
  association: { type: "string", default: "NONE" },
});
if (options.base === undefined || options.author === undefined) {
  throw new Error("--base and --author are required");
}

finish(
  pullRequestProblems({
    root: options.root,
    base: options.base,
    author: options.author,
    maintainer: ["OWNER", "MEMBER", "COLLABORATOR"].includes(options.association),
  }),
  "The pull request changes only its author's listing.",
);
