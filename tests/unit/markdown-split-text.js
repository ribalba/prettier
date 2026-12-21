import { CJK_REGEXP } from "../../src/language-markdown/constants.evaluate.js";
import { splitText } from "../../src/language-markdown/utilities.js";

const getWords = (text) =>
  splitText(text).map(({ kind, value }) => [kind, value]);

test("CJK_REGEXP matches no ASCII character", () => {
  const matched = Array.from({ length: 128 }, (_, code) =>
    String.fromCharCode(code),
  ).filter((character) => CJK_REGEXP.test(character));

  expect(matched).toEqual([]);
});

test("splitText keeps ASCII words in one piece", () => {
  expect(getWords("foo, (bar)\nbaz!")).toEqual([
    ["non-cjk", "foo,"],
    [undefined, " "],
    ["non-cjk", "(bar)"],
    [undefined, "\n"],
    ["non-cjk", "baz!"],
  ]);
  expect(getWords("")).toEqual([]);
  expect(getWords(" foo ")).toEqual([
    [undefined, " "],
    ["non-cjk", "foo"],
    [undefined, " "],
  ]);
});

test("splitText splits words with CJK characters", () => {
  const expected = [
    ["non-cjk", "abc"],
    [undefined, ""],
    ["cj-letter", "中"],
    [undefined, ""],
    ["cj-letter", "文"],
    [undefined, ""],
    ["non-cjk", "def"],
    [undefined, " "],
    ["non-cjk", "é"],
  ];

  expect(getWords("abc中文def é")).toEqual(expected);
  // The shared pattern keeps no state between calls
  expect(getWords("abc中文def é")).toEqual(expected);
});
