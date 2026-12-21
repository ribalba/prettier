import {
  align,
  breakParent,
  conditionalGroup,
  fill,
  group,
  hardline,
  ifBreak,
  indent,
  indentIfBreak,
  InvalidDocError,
  label,
  line,
  lineSuffix,
} from "../../src/document/index.js";
import { propagateBreaks } from "../../src/document/utilities/index.js";

const PROPAGATED = "propagated";

test("breaks all parent groups, but not siblings", () => {
  const inner = group(["a", hardline]);
  const sibling = group(["b", line]);
  const middle = group([sibling, inner]);
  const outer = group(middle);
  const after = group("c");
  propagateBreaks([outer, after]);

  expect(inner.break).toBe(PROPAGATED);
  expect(middle.break).toBe(PROPAGATED);
  expect(outer.break).toBe(PROPAGATED);
  expect(sibling.break).toBe(false);
  expect(after.break).toBe(false);
});

test("a shared group breaks all of its parents", () => {
  for (const shared of [
    group(["a", breakParent]),
    group("a", { shouldBreak: true }),
  ]) {
    const first = group(["1", shared]);
    const second = group([shared, "2"]);
    const unrelated = group("3");
    propagateBreaks([first, unrelated, second]);

    expect(first.break).toBe(PROPAGATED);
    expect(second.break).toBe(PROPAGATED);
    expect(unrelated.break).toBe(false);
  }
});

test("keeps the value of groups that break already", () => {
  const doc = group(hardline, { shouldBreak: true });
  propagateBreaks(doc);

  expect(doc.break).toBe(true);
});

test("does not break conditional groups, but groups in all states", () => {
  const states = [group("a"), group(["b", hardline])];
  const doc = conditionalGroup(states);
  const parent = group(doc);
  propagateBreaks(parent);

  expect(states[0].break).toBe(false);
  expect(states[1].break).toBe(PROPAGATED);
  expect(doc.break).toBe(false);
  expect(parent.break).toBe(false);
});

test("finds breaks in all docs with contents", () => {
  for (const contents of [
    [["a", [breakParent]]],
    fill(["a", line, [breakParent]]),
    ifBreak(breakParent, "a"),
    ifBreak("a", breakParent),
    align(2, breakParent),
    indent(breakParent),
    indentIfBreak(breakParent, { groupId: Symbol("id") }),
    label("label", breakParent),
    lineSuffix(breakParent),
  ]) {
    const doc = group(contents);
    propagateBreaks(doc);

    expect(doc.break).toBe(PROPAGATED);
  }
});

test("throws on invalid docs", () => {
  for (const invalid of [
    undefined,
    null,
    1,
    {},
    { type: "invalid-type" },
    { type: "string" },
    { type: "array" },
  ]) {
    expect(() => propagateBreaks(invalid)).toThrow(InvalidDocError);
    expect(() => propagateBreaks(["a", invalid])).toThrow(InvalidDocError);
    expect(() =>
      propagateBreaks({ type: "group", contents: invalid }),
    ).toThrow(InvalidDocError);
  }
});
