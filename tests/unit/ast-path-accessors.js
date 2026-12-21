import AstPath from "../../src/common/ast-path.js";

const getState = (path) => ({
  key: path.key,
  index: path.index,
  node: path.node,
  parent: path.parent,
  grandparent: path.grandparent,
  isInArray: path.isInArray,
  siblings: path.siblings,
  next: path.next,
  previous: path.previous,
  isFirst: path.isFirst,
  isLast: path.isLast,
  isRoot: path.isRoot,
  root: path.root,
  ancestors: path.ancestors,
  name: path.getName(),
  value: path.getValue(),
});

const notInArray = {
  index: null,
  isInArray: false,
  siblings: null,
  next: null,
  previous: null,
  isFirst: false,
  isLast: false,
};

describe("AstPath accessors", () => {
  const first = { name: "first" };
  const second = { name: "second", property: { name: "deep" } };
  const third = { name: "third" };
  const children = [first, second, third];
  const parent = { name: "parent", children };
  const ast = { name: "root", parent };

  test("root", () => {
    expect(getState(new AstPath(ast))).toStrictEqual({
      ...notInArray,
      key: null,
      node: ast,
      parent: null,
      grandparent: null,
      isRoot: true,
      root: ast,
      ancestors: [],
      name: null,
      value: ast,
    });
  });

  test("property", () => {
    const path = new AstPath(ast);
    expect(path.call(getState, "parent")).toStrictEqual({
      ...notInArray,
      key: "parent",
      node: parent,
      parent: ast,
      grandparent: null,
      isRoot: false,
      root: ast,
      ancestors: [ast],
      name: "parent",
      value: parent,
    });
  });

  test("elements of an array", () => {
    const path = new AstPath(ast);
    const states = path.call(() => path.map(getState, "children"), "parent");
    const shared = {
      key: "children",
      parent,
      grandparent: ast,
      isInArray: true,
      siblings: children,
      isRoot: false,
      root: ast,
      ancestors: [parent, ast],
    };

    expect(states).toStrictEqual([
      {
        ...shared,
        index: 0,
        node: first,
        next: second,
        previous: undefined,
        isFirst: true,
        isLast: false,
        name: 0,
        value: first,
      },
      {
        ...shared,
        index: 1,
        node: second,
        next: third,
        previous: first,
        isFirst: false,
        isLast: false,
        name: 1,
        value: second,
      },
      {
        ...shared,
        index: 2,
        node: third,
        next: undefined,
        previous: second,
        isFirst: false,
        isLast: true,
        name: 2,
        value: third,
      },
    ]);
  });

  test("property of an element", () => {
    const path = new AstPath(ast);
    expect(
      path.call(getState, "parent", "children", 1, "property"),
    ).toStrictEqual({
      ...notInArray,
      key: "property",
      node: second.property,
      parent: second,
      grandparent: parent,
      isRoot: false,
      root: ast,
      ancestors: [second, parent, ast],
      name: "property",
      value: second.property,
    });
  });

  test("array as root", () => {
    const path = new AstPath(children);
    expect(path.call(getState, 0)).toStrictEqual({
      key: null,
      index: 0,
      node: first,
      parent: null,
      grandparent: null,
      isInArray: true,
      siblings: children,
      next: second,
      previous: undefined,
      isFirst: true,
      isLast: false,
      isRoot: false,
      root: children,
      ancestors: [],
      name: 0,
      value: first,
    });
  });

  test("findAncestor() and hasAncestor()", () => {
    const path = new AstPath(ast);
    path.call(
      () => {
        const visited = [];
        expect(
          path.findAncestor((node) => {
            visited.push(node);
            return false;
          }),
        ).toBeUndefined();
        // Without arrays and the node itself, nearest first
        expect(visited).toStrictEqual([second, parent, ast]);

        expect(path.findAncestor(({ name }) => name === "parent")).toBe(parent);
        expect(path.findAncestor(() => true)).toBe(second);
        expect(path.hasAncestor(({ name }) => name === "root")).toBe(true);
        expect(path.hasAncestor(({ name }) => name === "deep")).toBe(false);
        // Always a boolean
        expect(path.hasAncestor(({ name }) => name)).toBe(true);
      },
      "parent",
      "children",
      1,
      "property",
    );

    expect(path.findAncestor(() => true)).toBeUndefined();
    expect(path.hasAncestor(() => true)).toBe(false);
  });
});
