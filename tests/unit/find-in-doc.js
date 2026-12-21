import {
  align,
  breakParent,
  canBreak,
  conditionalGroup,
  cursor,
  fill,
  findInDoc,
  group,
  hardline,
  ifBreak,
  indent,
  indentIfBreak,
  InvalidDocError,
  label,
  line,
  lineSuffix,
  lineSuffixBoundary,
  literalline,
  softline,
  traverseDoc,
  trim,
  willBreak,
} from "../../src/document/index.js";

const wrappers = [
  (doc) => doc,
  (doc) => ["a", ["b", doc], "c"],
  (doc) => fill(["a", line, [doc]]),
  (doc) => fill([[doc], softline, "a"]),
  (doc) => ifBreak(doc, "a"),
  (doc) => ifBreak("a", doc),
  (doc) => group(doc),
  (doc) => align(2, doc),
  (doc) => indent(doc),
  (doc) => indentIfBreak(doc, { groupId: Symbol("id") }),
  (doc) => label("label", doc),
  (doc) => lineSuffix(doc),
  (doc) => conditionalGroup([doc, "a"]),
];

test("willBreak", () => {
  for (const wrap of wrappers) {
    for (const doc of [
      breakParent,
      hardline,
      literalline,
      group("a", { shouldBreak: true }),
    ]) {
      expect(willBreak(wrap(doc))).toBe(true);
    }

    for (const doc of [
      "",
      "a",
      [],
      line,
      softline,
      cursor,
      trim,
      lineSuffixBoundary,
      group("a"),
    ]) {
      expect(willBreak(wrap(doc))).toBe(false);
    }
  }

  // Only the first state is checked
  expect(willBreak(conditionalGroup(["a", hardline]))).toBe(false);
});

test("canBreak", () => {
  for (const wrap of wrappers) {
    for (const doc of [line, softline, hardline, literalline]) {
      expect(canBreak(wrap(doc))).toBe(true);
    }
  }

  for (const doc of [
    "",
    "a",
    [],
    ["a", ["b"]],
    breakParent,
    cursor,
    trim,
    lineSuffixBoundary,
    group("a", { shouldBreak: true }),
    conditionalGroup(["a", line]),
  ]) {
    expect(canBreak(doc)).toBe(false);
  }
});

test("findInDoc visits the same docs as traverseDoc", () => {
  const doc = wrappers.map((wrap) => wrap(["x", line, "", hardline]));
  const expected = [];
  traverseDoc(doc, (doc) => {
    expected.push(doc);
  });

  const visited = [];
  const result = findInDoc(
    doc,
    (doc) => {
      visited.push(doc);
    },
    "default",
  );

  expect(result).toBe("default");
  expect(visited).toHaveLength(expected.length);
  for (const [index, doc] of visited.entries()) {
    expect(doc).toBe(expected[index]);
  }
});

test("findInDoc returns the first result", () => {
  const find = (value) =>
    findInDoc(
      ["a", ["b", "c"], "b"],
      (doc) => (doc === "b" ? value : undefined),
      "default",
    );

  expect(find("found")).toBe("found");
  // Everything except `undefined` is a result
  expect(find(false)).toBe(false);
  expect(find(null)).toBe(null);
  expect(find(undefined)).toBe("default");
});

test("invalid docs", () => {
  for (const invalid of [undefined, null, 1, {}, { type: "invalid-type" }]) {
    for (const fn of [willBreak, canBreak]) {
      expect(() => fn(invalid)).toThrow(InvalidDocError);
      expect(() => fn(["a", invalid])).toThrow(InvalidDocError);
    }
  }
});
