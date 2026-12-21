import { FRONT_MATTER_MARK } from "../../src/main/front-matter/constants.js";
import { printEmbedFrontMatter } from "../../src/main/front-matter/index.js";
import { normalizePrinter } from "../../src/main/parser-and-printer.js";

const frontMatter = {
  type: "front-matter",
  language: "yaml",
  raw: "---\na: 1\n---",
  [FRONT_MATTER_MARK]: true,
};
const node = { type: "node", child: {}, other: {} };

const createPrinter = (support) => {
  const calls = [];
  const record = (name, result) =>
    function (...args) {
      calls.push({ name, thisArgument: this, args });
      return result;
    };

  const print = Object.assign(record("print", "printed"), { custom: "print" });
  const embed = Object.assign(
    function embed(path, options) {
      calls.push({ name: "embed", thisArgument: this, args: [path, options] });
      return "embedded";
    },
    { custom: "embed" },
  );
  const massageAstNode = Object.assign(record("clean", "cleaned"), {
    ignoredProperties: new Set(["ignored"]),
  });

  return {
    calls,
    original: { print, embed, massageAstNode },
    printer: normalizePrinter({
      features: { experimental_frontMatterSupport: support },
      print,
      embed,
      massageAstNode,
      getVisitorKeys: () => ["child"],
    }),
  };
};

const allFeatures = { massageAstNode: true, embed: true, print: true };

test("properties of the original functions are available", () => {
  for (const support of [undefined, allFeatures]) {
    const { printer, original } = createPrinter(support);

    for (const name of ["print", "embed", "massageAstNode"]) {
      expect(typeof printer[name]).toBe("function");
      expect(printer[name]).toHaveLength(original[name].length);
      expect(printer[name].name).toBe(original[name].name);
    }

    expect(printer.print.custom).toBe("print");
    expect(printer.embed.custom).toBe("embed");
    expect(printer.massageAstNode.ignoredProperties).toBe(
      original.massageAstNode.ignoredProperties,
    );

    // Properties added later
    original.embed.later = "later";
    expect(printer.embed.later).toBe("later");
  }
});

test("too many parameters of `embed` are visible", () => {
  const { embed } = normalizePrinter({
    print() {},
    // eslint-disable-next-line no-unused-vars
    embed(path, print, textToDoc, options) {},
  });
  expect(embed).toHaveLength(4);
});

test("arguments and `this` are passed to the original functions", () => {
  const { printer, calls } = createPrinter(allFeatures);
  const path = { node };
  const options = {};
  const print = () => {};
  const args = {};
  const cloned = {};
  const parent = {};

  expect(printer.print(path, options, print, args)).toBe("printed");
  expect(printer.embed(path, options)).toBe("embedded");
  expect(printer.massageAstNode(node, cloned, parent)).toBe("cleaned");

  expect(calls.map(({ name, args }) => [name, args])).toStrictEqual([
    ["print", [path, options, print, args]],
    ["embed", [path, options]],
    ["clean", [node, cloned, parent]],
  ]);
  for (const { thisArgument } of calls) {
    expect(thisArgument).toBe(printer);
  }
});

test("front matter is handled if supported", () => {
  const { printer, calls } = createPrinter(allFeatures);
  const path = { node: frontMatter };

  expect(printer.print(path)).toBe(frontMatter.raw);
  expect(printer.embed(path)).toBe(printEmbedFrontMatter);
  expect(printer.getVisitorKeys(frontMatter)).toStrictEqual([]);
  expect(printer.getVisitorKeys(node)).toStrictEqual(["child"]);
  expect(calls).toStrictEqual([]);

  const cloned = { ...frontMatter, value: "a: 1", end: {} };
  printer.massageAstNode(frontMatter, cloned);
  expect(cloned.raw).toBeUndefined();
  expect(cloned.value).toBeUndefined();
  expect(cloned.end).toBeUndefined();
});

test("front matter is not handled if not supported", () => {
  const { printer } = createPrinter();
  const path = { node: frontMatter };

  expect(printer.print(path)).toBe("printed");
  expect(printer.embed(path)).toBe("embedded");
  expect(printer.getVisitorKeys(frontMatter)).toStrictEqual(["child"]);

  const cloned = { ...frontMatter };
  printer.massageAstNode(frontMatter, cloned);
  expect(cloned.raw).toBe(frontMatter.raw);
});

test("`embed.getVisitorKeys`", () => {
  const print = () => {};
  const getVisitorKeys = () => ["child"];

  {
    const printer = normalizePrinter({ print, getVisitorKeys, embed() {} });
    expect(printer.embed.getVisitorKeys).toBe(printer.getVisitorKeys);
  }

  {
    const printer = normalizePrinter({
      features: { experimental_frontMatterSupport: allFeatures },
      print,
      getVisitorKeys,
      embed: Object.assign(() => {}, { getVisitorKeys: () => ["other"] }),
    });
    expect(printer.embed.getVisitorKeys(node)).toStrictEqual(["other"]);
    expect(printer.embed.getVisitorKeys(frontMatter)).toStrictEqual([]);
    expect(printer.embed.getVisitorKeys).toBe(printer.embed.getVisitorKeys);
    expect(printer.getVisitorKeys(node)).toStrictEqual(["child"]);
  }
});
