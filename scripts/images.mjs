import { SaxesParser } from "saxes";

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const SVG_NAMESPACE = "http://www.w3.org/2000/svg";
const BLOCKED_SVG_ELEMENTS = new Set([
  "script",
  "handler",
  "listener",
  "foreignobject",
  "iframe",
  "image",
  "video",
  "audio",
  "a",
  "style",
]);

function svgProblem(bytes) {
  let source;
  try {
    source = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return "is not valid UTF-8";
  }
  let problem = null;
  let root = null;
  const report = (message) => {
    problem ??= message;
  };
  const parser = new SaxesParser({ xmlns: true });
  parser.on("doctype", () => report("must not have a doctype"));
  parser.on("processinginstruction", () =>
    report("must not have processing instructions"),
  );
  parser.on("error", (error) => report(`is not valid SVG: ${error.message}`));
  parser.on("opentag", (tag) => {
    root ??= tag;
    if (BLOCKED_SVG_ELEMENTS.has(tag.local.toLowerCase())) {
      report(`must not contain <${tag.local}>`);
    }
    for (const attribute of Object.values(tag.attributes)) {
      const name = attribute.local.toLowerCase();
      if (name.startsWith("on")) {
        report(`must not contain the event handler "${attribute.name}"`);
      }
      if (name === "href" && !attribute.value.startsWith("#")) {
        report("must not link to anything outside the file");
      }
      if (/(?:url|src|image-set|image)\(\s*["']?\s*(?!["'\s#])/i.test(attribute.value)) {
        report("must not load anything from outside the file");
      }
    }
  });
  parser.write(source).close();
  if (problem !== null) return problem;
  return root?.local === "svg" && ["", SVG_NAMESPACE].includes(root.uri)
    ? null
    : "must have an <svg> root element";
}

function jpegSize(bytes) {
  let offset = 2;
  while (offset + 9 < bytes.length) {
    if (bytes[offset] !== 0xff) return null;
    const marker = bytes[offset + 1];
    if (marker === 0xff) {
      offset += 1;
      continue;
    }
    const isFrame =
      marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
    if (isFrame) {
      return {
        type: "jpg",
        width: bytes.readUInt16BE(offset + 7),
        height: bytes.readUInt16BE(offset + 5),
      };
    }
    offset += 2 + bytes.readUInt16BE(offset + 2);
  }
  return null;
}

function webpSize(bytes) {
  const chunk = bytes.toString("latin1", 12, 16);
  if (chunk === "VP8X") {
    return {
      type: "webp",
      width: bytes.readUIntLE(24, 3) + 1,
      height: bytes.readUIntLE(27, 3) + 1,
    };
  }
  if (chunk === "VP8L") {
    const bits = bytes.readUInt32LE(21);
    return {
      type: "webp",
      width: (bits & 0x3fff) + 1,
      height: ((bits >>> 14) & 0x3fff) + 1,
    };
  }
  if (chunk === "VP8 ") {
    return {
      type: "webp",
      width: bytes.readUInt16LE(26) & 0x3fff,
      height: bytes.readUInt16LE(28) & 0x3fff,
    };
  }
  return null;
}

export function imageSize(bytes) {
  if (bytes.length < 30) return null;
  if (bytes.subarray(0, 8).equals(PNG)) {
    return {
      type: "png",
      width: bytes.readUInt32BE(16),
      height: bytes.readUInt32BE(20),
    };
  }
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return jpegSize(bytes);
  const isWebp =
    bytes.toString("latin1", 0, 4) === "RIFF" &&
    bytes.toString("latin1", 8, 12) === "WEBP";
  return isWebp ? webpSize(bytes) : null;
}

export function iconProblem(bytes, extension) {
  if (extension === "svg") return svgProblem(bytes);
  return imageSize(bytes)?.type === extension
    ? null
    : `is not a ${extension.toUpperCase()} image`;
}
