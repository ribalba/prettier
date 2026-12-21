import normalizeFormatOptions from "../../src/main/normalize-format-options.js";
import { getSupportInfo } from "../../src/main/support.js";

const createPlugin = (defaultValue) => ({
  name: `plugin-${defaultValue}`,
  languages: [{ name: "foo", parsers: ["foo"] }],
  parsers: {
    foo: { astFormat: "foo", parse() {}, locStart() {}, locEnd() {} },
  },
  printers: { foo: { print() {} } },
  options: {
    fooOption: {
      type: "choice",
      category: "foo",
      default: defaultValue,
      description: "foo",
      choices: ["a", "b", "c"].map((value) => ({ value, description: value })),
    },
  },
});

// The API creates a new `plugins` array for every call
const normalize = (plugins, options) =>
  normalizeFormatOptions({ parser: "foo", ...options, plugins: [...plugins] });

test("different plugin lists do not share defaults", async () => {
  const a = createPlugin("a");
  const b = createPlugin("b");

  for (let i = 0; i < 2; i++) {
    expect((await normalize([a])).fooOption).toBe("a");
    expect((await normalize([b])).fooOption).toBe("b");
    expect((await normalize([a, b])).fooOption).toBe("b");
    expect((await normalize([b, a])).fooOption).toBe("a");
  }
});

test("many plugin lists", async () => {
  const plugins = Array.from({ length: 30 }, (_, index) =>
    createPlugin("abc"[index % 3]),
  );

  for (let i = 0; i < 2; i++) {
    for (const plugin of plugins) {
      const { fooOption } = await normalize([plugin]);
      expect(fooOption).toBe(plugin.options.fooOption.default);
    }
  }
});

test("replaced plugin options are used", async () => {
  const plugin = createPlugin("a");
  expect((await normalize([plugin])).fooOption).toBe("a");

  plugin.options = createPlugin("c").options;
  expect((await normalize([plugin])).fooOption).toBe("c");
});

test("changed plugin default options are used", async () => {
  const plugin = createPlugin("a");
  expect((await normalize([plugin])).tabWidth).toBe(2);

  plugin.defaultOptions = { tabWidth: 8 };
  expect((await normalize([plugin])).tabWidth).toBe(8);

  plugin.defaultOptions.tabWidth = 4;
  expect((await normalize([plugin])).tabWidth).toBe(4);
});

test("calls do not affect each other", async () => {
  const plugin = createPlugin("a");
  const first = await normalize([plugin]);
  const expected = { ...first };

  expect((await normalize([plugin], { fooOption: "b" })).fooOption).toBe("b");
  for (let i = 0; i < 2; i++) {
    await expect(normalize([plugin], { fooOption: "x" })).rejects.toThrow(
      "fooOption",
    );
  }
  first.fooOption = "c";
  first.tabWidth = 100;

  expect(await normalize([plugin])).toEqual(expected);
});

test("getSupportInfo returns new objects", async () => {
  const plugin = createPlugin("a");
  await normalize([plugin]);

  const { options } = getSupportInfo({ plugins: [plugin] });
  for (const option of options) {
    option.default = "changed";
  }

  expect((await normalize([plugin])).fooOption).toBe("a");
});
