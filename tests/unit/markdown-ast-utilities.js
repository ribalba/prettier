import { mapAst, walkAst } from "../../src/language-markdown/utilities.js";

const createAst = () => ({
  type: "root",
  children: [
    {
      type: "list",
      children: [{ type: "item", children: [{ type: "a" }, { type: "b" }] }],
    },
    { type: "c" },
    { type: "empty", children: [] },
  ],
});

const getTypes = (nodes) => nodes.map(({ type }) => type);

test("mapAst clones all nodes and passes the parent first", () => {
  const ast = createAst();
  const visited = [];
  const result = mapAst(ast, (node, index, parentStack) => {
    visited.push([node.type, index, getTypes(parentStack)]);
    return node.type === "b" ? { type: "replaced" } : node;
  });

  expect(visited).toStrictEqual([
    ["root", null, []],
    ["list", 0, ["root"]],
    ["item", 0, ["list", "root"]],
    ["a", 0, ["item", "list", "root"]],
    ["b", 1, ["item", "list", "root"]],
    ["c", 1, ["root"]],
    ["empty", 2, ["root"]],
  ]);
  expect(ast).toStrictEqual(createAst());
  expect(result).not.toBe(ast);
  expect(result.children[1]).not.toBe(ast.children[1]);
  expect(result.children[1]).toStrictEqual(ast.children[1]);
  expect(result.children[0].children[0].children).toStrictEqual([
    { type: "a" },
    { type: "replaced" },
  ]);
});

test("walkAst visits all nodes in place and passes the root first", () => {
  const ast = createAst();
  const visited = [];
  walkAst(ast, (node, index, ancestors) => {
    visited.push([node.type, index, getTypes(ancestors)]);
  });

  expect(visited).toStrictEqual([
    ["root", null, []],
    ["list", 0, ["root"]],
    ["item", 0, ["root", "list"]],
    ["a", 0, ["root", "list", "item"]],
    ["b", 1, ["root", "list", "item"]],
    ["c", 1, ["root"]],
    ["empty", 2, ["root"]],
  ]);
  expect(ast).toStrictEqual(createAst());
});

test("walkAst does not visit the children of a replacement", () => {
  const ast = createAst();
  const visited = [];
  walkAst(ast, (node, index, ancestors) => {
    visited.push(node.type);
    if (node.type === "a") {
      ancestors.at(-1).children[index] = {
        type: "replaced",
        children: [{ type: "new" }],
      };
    }
  });

  expect(visited).toStrictEqual([
    "root",
    "list",
    "item",
    "a",
    "b",
    "c",
    "empty",
  ]);
  expect(getTypes(ast.children[0].children[0].children)).toStrictEqual([
    "replaced",
    "b",
  ]);
});
