import {
  align,
  dedent,
  dedentToRoot,
  hardline,
  indent,
  literalline,
  markAsRoot,
} from "../../src/document/index.js";
import {
  createRootIndent,
  makeAlign,
  makeIndent,
} from "../../src/document/printer/indent.js";
import { printDocToString } from "../../src/document/printer/printer.js";

const spaces = { useTabs: false, tabWidth: 2 };
const tabs = { useTabs: true, tabWidth: 4 };

test("reuses the indentation of the same parent", () => {
  const root = createRootIndent();
  const child = makeIndent(root, spaces);

  expect(makeIndent(root, spaces)).toBe(child);
  expect(makeIndent(child, spaces)).not.toBe(child);
  for (const n of [-1, 1, 3, "1", "> "]) {
    expect(makeAlign(child, n, spaces)).toBe(makeAlign(child, n, spaces));
  }
});

test("does not mix up different indentations", () => {
  const parent = makeIndent(createRootIndent(), spaces);

  for (let i = 0; i < 2; i++) {
    expect(makeIndent(parent, spaces).value).toBe("    ");
    expect(makeAlign(parent, 1, spaces).value).toBe("   ");
    expect(makeAlign(parent, "1", spaces).value).toBe("  1");
    expect(makeAlign(parent, 3, spaces).value).toBe("     ");
    expect(makeAlign(parent, -1, spaces).value).toBe("");
    expect(makeAlign(parent, 0, spaces)).toBe(parent);
  }
});

test("children of a new root do not use the children of the old root", () => {
  const root = createRootIndent();
  const parent = makeIndent(root, spaces);
  const child = makeIndent(parent, spaces);
  const newRoot = makeAlign(parent, { type: "root" }, spaces);
  const childOfNewRoot = makeIndent(newRoot, spaces);

  expect(newRoot.value).toBe(parent.value);
  expect(childOfNewRoot.value).toBe(child.value);
  expect(makeAlign(child, Number.NEGATIVE_INFINITY, spaces)).toBe(root);
  expect(makeAlign(childOfNewRoot, Number.NEGATIVE_INFINITY, spaces)).toBe(
    parent,
  );
});

test("printing the same doc with different options", () => {
  const item = indent([hardline, "a", align(3, [hardline, "b"])]);
  const doc = [
    item,
    item,
    indent([
      markAsRoot(indent([hardline, "c", literalline, "d"])),
      indent([hardline, "e", literalline, "f"]),
      dedent([hardline, "g"]),
      dedentToRoot([hardline, "h"]),
    ]),
  ];
  const print = (options) =>
    printDocToString(doc, { printWidth: 80, ...options }).formatted;

  for (let i = 0; i < 2; i++) {
    expect(print(spaces)).toBe(
      "\n  a\n     b\n  a\n     b\n    c\n  d\n    e\nf\ng\nh",
    );
    expect(print(tabs)).toBe(
      "\n\ta\n\t   b\n\ta\n\t   b\n\t\tc\n\td\n\t\te\nf\ng\nh",
    );
  }
});
