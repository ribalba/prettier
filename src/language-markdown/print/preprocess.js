import htmlWhitespace from "../../utilities/html-whitespace.js";
import {
  getOrderedListItemInfo,
  mapAst,
  splitText,
  walkAst,
} from "../utilities.js";
import { getBlockquoteRawText } from "../utilities/get-blockquote-raw-text.js";

// 0x0 ~ 0x10ffff
const isSingleCharRegex = /^\\?.$/su;
const isNewLineBlockquoteRegex = /^\n *>[ >]*$/;

function preprocess(ast, options) {
  // The first step clones the AST, the other steps change the clone in place
  if (options.parser === "mdx") {
    ast = restoreUnescapedCharacter(ast, options);
  } else {
    ast = addRawToText(ast, options);
  }
  mergeContinuousTexts(ast);
  if (options.parser === "mdx") {
    transformIndentedCodeblockAndMarkItsParentList(ast, options);
  } else {
    transformIndentedCodeblock(ast, options);
  }
  if (options.parser !== "mdx") {
    markOriginalImageAndLinkAlt(ast, options);
  }
  if (options.parser === "mdx") {
    markAlignedListLegacy(ast, options);
  } else {
    markAlignedList(ast, options);
  }
  if (options.parser === "mdx") {
    splitTextIntoSentencesLegacy(ast);
  } else {
    splitTextIntoSentences(ast);
  }
  return ast;
}

function restoreUnescapedCharacter(ast, options) {
  return mapAst(ast, (node) => {
    if (node.type !== "text") {
      return node;
    }

    const { value } = node;

    if (
      value === "*" ||
      value === "_" || // handle these cases in printer
      !isSingleCharRegex.test(value) ||
      node.position.end.offset - node.position.start.offset === value.length
    ) {
      return node;
    }

    const text = options.originalText.slice(
      node.position.start.offset,
      node.position.end.offset,
    );

    if (isNewLineBlockquoteRegex.test(text)) {
      return node;
    }

    return { ...node, value: text };
  });
}

function addRawToText(ast, options) {
  return mapAst(ast, (node) => {
    if (node.type === "text") {
      // https://github.com/remarkjs/remark-gfm/issues/16
      node.raw = options.originalText.slice(
        node.position.start.offset,
        node.position.end.offset,
      );
    }
    return node;
  });
}

function mergeChildren(ast, shouldMerge, mergeNode) {
  walkAst(ast, (node) => {
    if (!node.children) {
      return;
    }

    const children = [];
    let lastChild;
    let changed;
    for (let child of node.children) {
      if (lastChild && shouldMerge(lastChild, child)) {
        child = mergeNode(lastChild, child);
        // Replace the previous node
        // eslint-disable-next-line unicorn/no-confusing-array-splice
        children.splice(-1, 1, child);
        changed ||= true;
      } else {
        children.push(child);
      }

      lastChild = child;
    }

    if (changed) {
      node.children = children;
    }
  });
}

function mergeContinuousTexts(ast) {
  mergeChildren(
    ast,
    (prevNode, node) => prevNode.type === "text" && node.type === "text",
    (prevNode, node) => ({
      type: "text",
      value: prevNode.value + node.value,
      position: {
        start: prevNode.position.start,
        end: node.position.end,
      },
    }),
  );
}

function splitTextIntoSentencesLegacy(ast) {
  walkAst(ast, (node, index, ancestors) => {
    if (node.type !== "text") {
      return;
    }

    let { value } = node;
    const parentNode = ancestors.at(-1);

    if (parentNode.type === "paragraph") {
      // CommonMark doesn't remove trailing/leading \f, but it should be
      // removed in the HTML rendering process
      if (index === 0) {
        value = htmlWhitespace.trimStart(value);
      }
      if (index === parentNode.children.length - 1) {
        value = htmlWhitespace.trimEnd(value);
      }
    }

    parentNode.children[index] = {
      type: "sentence",
      position: node.position,
      children: splitText(value),
    };
  });
}

function splitTextIntoSentences(ast) {
  const canOpenAccidentalWikiLink = new Set();
  const riskyParagraphs = new Set();

  walkAst(ast, (node, index, ancestors) => {
    if (node.type === "wikiLink") {
      markAncestors(ancestors); // word wrapping can accidentally merge nodes like `[[foo\n[[wiki link]]`
      return;
    }

    if (node.type !== "text") {
      return;
    }

    if (node.raw.includes("[[")) {
      for (const ancestor of ancestors) {
        if (ancestor.type === "paragraph") {
          canOpenAccidentalWikiLink.add(ancestor);
        }
      }
    }

    if (node.raw.includes("]]")) {
      markAncestors(ancestors);
    }
  });

  walkAst(ast, (node, index, ancestors) => {
    if (node.type !== "text") {
      return;
    }

    // NOTE: there's trade-off between using `node.value` or `node.raw` here.
    // Using `node.raw`, we can better preserve the original text, especially escaped characters.
    // Using `node.value`, we don't need to care about markers like `\n > ` in `blockquote`s.
    let text = node.raw;

    // A setext heading's text can span multiple raw source lines too, e.g.
    // `> Title\n> continued\n> ===`.
    const paragraphIndex = ancestors.findLastIndex(
      (ancestor) =>
        ancestor.type === "paragraph" || ancestor.type === "heading",
    );

    const paragraphNode =
      paragraphIndex === -1 ? undefined : ancestors[paragraphIndex];
    const parentNode = ancestors.at(-1);

    if (paragraphNode) {
      const blockquoteIndex = ancestors.findIndex(
        (ancestor) => ancestor.type === "blockquote",
      );
      if (blockquoteIndex !== -1 && blockquoteIndex < paragraphIndex) {
        text = getBlockquoteRawText(text, node);
      }

      if (parentNode.type === "paragraph") {
        if (index === 0) {
          text = htmlWhitespace.trimStart(text);
        }
        if (index === parentNode.children.length - 1) {
          text = htmlWhitespace.trimEnd(text);
        }
      }
    }

    parentNode.children[index] = riskyParagraphs.has(paragraphNode)
      ? {
          type: "text",
          position: node.position,
          value: text,
        }
      : {
          type: "sentence",
          position: node.position,
          children: splitText(text),
        };
  });

  function markAncestors(ancestors) {
    for (const ancestor of ancestors) {
      if (
        ancestor.type === "paragraph" &&
        canOpenAccidentalWikiLink.has(ancestor)
      ) {
        riskyParagraphs.add(ancestor);
      }
    }
  }
}

function transformIndentedCodeblock(ast, options) {
  walkAst(ast, (node) => {
    if (node.type !== "code") {
      return;
    }
    // the first char may point to `\n`, e.g. `\n\t\tbar`, just ignore it
    const isIndented = /^\n?(?: {4,}|\t)/.test(
      options.originalText.slice(
        node.position.start.offset,
        node.position.end.offset,
      ),
    );

    node.isIndented = isIndented;
  });
}

function transformIndentedCodeblockAndMarkItsParentList(ast, options) {
  walkAst(ast, (node, index, ancestors) => {
    if (node.type === "code") {
      // the first char may point to `\n`, e.g. `\n\t\tbar`, just ignore it
      const isIndented = /^\n?(?: {4,}|\t)/.test(
        options.originalText.slice(
          node.position.start.offset,
          node.position.end.offset,
        ),
      );

      node.isIndented = isIndented;

      if (isIndented) {
        for (let i = ancestors.length - 1; i >= 0; i--) {
          const parent = ancestors[i];

          // no need to check checked items
          if (parent.hasIndentedCodeblock) {
            break;
          }

          if (parent.type === "list") {
            parent.hasIndentedCodeblock = true;
          }
        }
      }
    }
  });
}

// remark 11 removes nested links so we need to recover the original alt text
function markOriginalImageAndLinkAlt(ast, options) {
  const { originalText } = options;
  walkAst(ast, (node) => {
    if (node.type === "image" || node.type === "imageReference") {
      node.originalAltText = getBracketContent(
        originalText,
        node.position.start.offset,
        node.position.end.offset,
      );
      return;
    }

    if (node.type !== "link" || !node.url) {
      return;
    }

    const originalAlt = getBracketContent(
      originalText,
      node.position.start.offset,
      node.position.end.offset,
    );

    if (originalAlt && /[[\]]/.test(originalAlt)) {
      node.originalLabelText = originalAlt;
    }
  });
}

function getBracketContent(text, startOffset, endOffset) {
  const firstBracket = text.indexOf("[", startOffset);

  if (firstBracket === -1 || firstBracket >= endOffset) {
    return null;
  }

  let depth = 1;
  let index = firstBracket + 1;

  while (index < endOffset) {
    const char = text[index];

    if (char === "\\") {
      index += 2;
      continue;
    }

    if (char === "[") {
      depth++;
    } else if (char === "]") {
      depth--;
      if (depth === 0) {
        return text.slice(firstBracket + 1, index);
      }
    }

    index++;
  }

  return null;
}

function markAlignedList(ast, options) {
  walkAst(ast, (node, index, ancestors) => {
    if (node.type === "list" && node.children.length > 0) {
      // if one of its parents is not aligned, it's not possible to be aligned in sub-lists
      for (const parent of ancestors) {
        if (parent.type === "list" && !parent.isAligned) {
          node.isAligned = false;
          return;
        }
      }

      const next = ancestors.at(-1)?.children[index + 1];
      if (next?.type === "code" && next.isIndented) {
        // hard to align in this case
        node.isAligned = false;
        return;
      }

      node.isAligned = isAligned(node);
    }
  });

  function getListItemStart(listItem) {
    return listItem.children.length === 0
      ? -1
      : listItem.children[0].position.start.column - 1;
  }

  function isAligned(list) {
    if (!list.ordered) {
      /**
       * - 123
       * - 123
       */
      return true;
    }

    const [firstItem, secondItem] = list.children;

    const firstInfo = getOrderedListItemInfo(firstItem, options);

    if (firstInfo.leadingSpaces.length > 1) {
      /**
       * 1.   123
       *
       * 1.   123
       * 1. 123
       */
      return true;
    }

    const firstStart = getListItemStart(firstItem);

    if (firstStart === -1) {
      /**
       * 1.
       *
       * 1.
       * 1.
       */
      return false;
    }

    if (list.children.length === 1) {
      /**
       * aligned:
       *
       * 11. 123
       *
       * not aligned:
       *
       * 1. 123
       */
      return firstStart % options.tabWidth === 0;
    }

    const secondStart = getListItemStart(secondItem);

    if (firstStart !== secondStart) {
      /**
       * 11. 123
       * 1. 123
       *
       * 1. 123
       * 11. 123
       */
      return false;
    }

    if (firstStart % options.tabWidth === 0) {
      /**
       * 11. 123
       * 12. 123
       */
      return true;
    }

    /**
     * aligned:
     *
     * 11. 123
     * 1.  123
     *
     * not aligned:
     *
     * 1. 123
     * 2. 123
     */
    const secondInfo = getOrderedListItemInfo(secondItem, options);
    return secondInfo.leadingSpaces.length > 1;
  }
}

function markAlignedListLegacy(ast, options) {
  walkAst(ast, (node, index, ancestors) => {
    if (node.type === "list" && node.children.length > 0) {
      // if one of its parents is not aligned, it's not possible to be aligned in sub-lists
      for (const parent of ancestors) {
        if (parent.type === "list" && !parent.isAligned) {
          node.isAligned = false;
          return;
        }
      }

      node.isAligned = isAligned(node);
    }
  });

  function getListItemStart(listItem) {
    return listItem.children.length === 0
      ? -1
      : listItem.children[0].position.start.column - 1;
  }

  function isAligned(list) {
    if (!list.ordered) {
      /**
       * - 123
       * - 123
       */
      return true;
    }

    const [firstItem, secondItem] = list.children;

    const firstInfo = getOrderedListItemInfo(firstItem, options);

    if (firstInfo.leadingSpaces.length > 1) {
      /**
       * 1.   123
       *
       * 1.   123
       * 1. 123
       */
      return true;
    }

    const firstStart = getListItemStart(firstItem);

    if (firstStart === -1) {
      /**
       * 1.
       *
       * 1.
       * 1.
       */
      return false;
    }

    if (list.children.length === 1) {
      /**
       * aligned:
       *
       * 11. 123
       *
       * not aligned:
       *
       * 1. 123
       */
      return firstStart % options.tabWidth === 0;
    }

    const secondStart = getListItemStart(secondItem);

    if (firstStart !== secondStart) {
      /**
       * 11. 123
       * 1. 123
       *
       * 1. 123
       * 11. 123
       */
      return false;
    }

    if (firstStart % options.tabWidth === 0) {
      /**
       * 11. 123
       * 12. 123
       */
      return true;
    }

    /**
     * aligned:
     *
     * 11. 123
     * 1.  123
     *
     * not aligned:
     *
     * 1. 123
     * 2. 123
     */
    const secondInfo = getOrderedListItemInfo(secondItem, options);
    return secondInfo.leadingSpaces.length > 1;
  }
}

export default preprocess;
