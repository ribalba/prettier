import * as assert from "#universal/assert";
import { ConfigError } from "../common/errors.js";
import { getOrInsertComputed } from "../utilities/get-or-insert.js";
import createGetVisitorKeysFunction from "./create-get-visitor-keys-function.js";
import {
  cleanFrontMatter,
  isEmbedFrontMatter,
  isFrontMatter,
  printEmbedFrontMatter,
  printFrontMatter,
} from "./front-matter/index.js";

function getParserPluginByParserName(plugins, parserName) {
  if (!parserName) {
    throw new Error("parserName is required.");
  }

  /*
  Loop from end to allow plugins override builtin plugins,
  this is how `resolveParser` works in v2.
  This is a temporarily solution, see #13729
  */
  const plugin = plugins.findLast(
    (plugin) => plugin.parsers && Object.hasOwn(plugin.parsers, parserName),
  );
  if (plugin) {
    return plugin;
  }

  let message = `Couldn't resolve parser "${parserName}".`;
  if (process.env.PRETTIER_TARGET === "universal") {
    message += " Plugins must be explicitly added to the standalone bundle.";
  }

  throw new ConfigError(message);
}

function getPrinterPluginByAstFormat(plugins, astFormat) {
  if (!astFormat) {
    throw new Error("astFormat is required.");
  }

  // Loop from end to consistent with parser resolve logic
  const plugin = plugins.findLast(
    (plugin) => plugin.printers && Object.hasOwn(plugin.printers, astFormat),
  );
  if (plugin) {
    return plugin;
  }

  let message = `Couldn't find plugin for AST format "${astFormat}".`;
  if (process.env.PRETTIER_TARGET === "universal") {
    message += " Plugins must be explicitly added to the standalone bundle.";
  }

  throw new ConfigError(message);
}

function resolveParser({ plugins, parser }) {
  const plugin = getParserPluginByParserName(plugins, parser);
  return initParser(plugin, parser);
}

function initParser(plugin, parserName) {
  const parserOrParserInitFunction = plugin.parsers[parserName];
  return typeof parserOrParserInitFunction === "function"
    ? parserOrParserInitFunction()
    : parserOrParserInitFunction;
}

async function initPrinter(plugin, astFormat) {
  const printerOrPrinterInitFunction = plugin.printers[astFormat];
  const printer =
    typeof printerOrPrinterInitFunction === "function"
      ? await printerOrPrinterInitFunction()
      : printerOrPrinterInitFunction;
  return normalizePrinter(printer);
}

/**
 * Make properties of the original function, like `massageAstNode.ignoredProperties`,
 * available on the wrapper. The wrappers run for every node, a `Proxy` would do
 * the same but is slow to call.
 * @template {Function} T
 * @param {T} wrapper
 * @param {Function} original
 * @returns {T}
 */
function inheritFunctionProperties(wrapper, original) {
  Object.setPrototypeOf(wrapper, original);
  // Every function has its own `length` and `name`
  Object.defineProperties(wrapper, {
    length: { value: original.length },
    name: { value: original.name },
  });
  return wrapper;
}

const PRINTER_NORMALIZED_MARK = Symbol("PRINTER_NORMALIZED_MARK");
function normalizePrinterWithoutCache(printer) {
  /* c8 ignore next 6 */
  if (process.env.NODE_ENV !== "production") {
    assert.ok(
      !printer[PRINTER_NORMALIZED_MARK],
      "Unexpected printer normalization",
    );
  }

  let {
    features,
    getVisitorKeys,
    embed: originalEmbed,
    massageAstNode: originalCleanFunction,
    print: originalPrint,
    ...printerRestProperties
  } = printer;

  features = normalizePrinterFeatures(features);
  const frontMatterSupport = features.experimental_frontMatterSupport;

  getVisitorKeys = createGetVisitorKeysFunction(
    getVisitorKeys,
    /** frontMatterVisitorKeys */ frontMatterSupport.massageAstNode ||
      frontMatterSupport.embed ||
      frontMatterSupport.print,
  );

  let massageAstNode = originalCleanFunction;
  if (originalCleanFunction && frontMatterSupport.massageAstNode) {
    massageAstNode = inheritFunctionProperties(function (
      original,
      cloned,
      parent,
    ) {
      cleanFrontMatter(original, cloned);
      return originalCleanFunction.call(this, original, cloned, parent);
    }, originalCleanFunction);
  }

  let embed = originalEmbed;
  if (originalEmbed) {
    let embedGetVisitorKeys;
    embed = inheritFunctionProperties(function (path, options) {
      return frontMatterSupport.embed && isEmbedFrontMatter(path)
        ? printEmbedFrontMatter
        : originalEmbed.call(this, path, options);
    }, originalEmbed);
    Object.defineProperty(embed, "getVisitorKeys", {
      get() {
        embedGetVisitorKeys ??= originalEmbed.getVisitorKeys
          ? createGetVisitorKeysFunction(
              originalEmbed.getVisitorKeys,
              /** frontMatterVisitorKeys */ frontMatterSupport.massageAstNode ||
                frontMatterSupport.embed,
            )
          : getVisitorKeys;
        return embedGetVisitorKeys;
      },
    });
  }

  let print = originalPrint;
  if (frontMatterSupport.print) {
    print = inheritFunctionProperties(function (path, options, print, args) {
      return isFrontMatter(path.node)
        ? printFrontMatter(path)
        : originalPrint.call(this, path, options, print, args);
    }, originalPrint);
  }

  const normalizedPrinter = {
    features,
    getVisitorKeys,
    embed,
    massageAstNode,
    print,
    ...printerRestProperties,
  };

  /* c8 ignore next 3 */
  if (process.env.NODE_ENV !== "production") {
    normalizedPrinter[PRINTER_NORMALIZED_MARK] = true;
  }

  return normalizedPrinter;
}

const normalizedPrinters = new WeakMap();
function normalizePrinter(printer) {
  return getOrInsertComputed(
    normalizedPrinters,
    printer,
    normalizePrinterWithoutCache,
  );
}

const PRINTER_FRONT_MATTER_SUPPORT_FEATURES = ["clean", "embed", "print"];
const PRINTER_FRONT_MATTER_SUPPORT_OFF = Object.fromEntries(
  PRINTER_FRONT_MATTER_SUPPORT_FEATURES.map((feature) => [feature, false]),
);
function normalizePrinterFrontMatterSupport(frontMatterSupport) {
  return {
    ...PRINTER_FRONT_MATTER_SUPPORT_OFF,
    ...frontMatterSupport,
  };
}

function normalizePrinterFeatures(features) {
  return {
    experimental_avoidAstMutation: false,
    ...features,
    experimental_frontMatterSupport: normalizePrinterFrontMatterSupport(
      features?.experimental_frontMatterSupport,
    ),
  };
}

export {
  getParserPluginByParserName,
  getPrinterPluginByAstFormat,
  initParser,
  initPrinter,
  normalizePrinter,
  resolveParser,
};
