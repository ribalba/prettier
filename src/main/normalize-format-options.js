import { UndefinedParserError } from "../common/errors.js";
import { getSupportInfo } from "../main/support.js";
import inferParser from "../utilities/infer-parser.js";
import normalizeOptions, { optionInfosToSchemas } from "./normalize-options.js";
import {
  getParserPluginByParserName,
  getPrinterPluginByAstFormat,
  initParser,
  initPrinter,
} from "./parser-and-printer.js";

const formatOptionsHiddenDefaults = {
  astFormat: "estree",
  printer: {},
  originalText: undefined,
  locStart: null,
  locEnd: null,
  getVisitorKeys: null,
};

/**
 * Everything `normalizeFormatOptions` derives from the plugins alone.
 * @typedef {{
 *   plugins: any[],
 *   pluginOptions: any[],
 *   pluginLanguages: any[],
 *   supportOptions: any[],
 *   defaults: Record<string, any>,
 *   schemas?: any[],
 * }} PluginsOptionsInfo
 */

const MAX_CACHED_PLUGIN_LISTS = 8;
/** @type {PluginsOptionsInfo[]} */
const pluginsOptionsInfoCache = [];

const isSamePlugins = (cached, plugins) =>
  cached.plugins.length === plugins.length &&
  cached.plugins.every((plugin, index) => plugin === plugins[index]);

// Lazy loaded plugins can replace these properties
const isUpToDate = (cached) =>
  cached.plugins.every(
    (plugin, index) =>
      plugin.options === cached.pluginOptions[index] &&
      plugin.languages === cached.pluginLanguages[index],
  );

/**
 * The plugins array is new on every API call, so compare the plugins in it.
 * @param {any[]} [plugins]
 * @returns {PluginsOptionsInfo}
 */
function getPluginsOptionsInfo(plugins = []) {
  const cacheIndex = pluginsOptionsInfoCache.findIndex((cached) =>
    isSamePlugins(cached, plugins),
  );

  if (cacheIndex !== -1) {
    const cached = pluginsOptionsInfoCache[cacheIndex];
    if (isUpToDate(cached)) {
      return cached;
    }
    pluginsOptionsInfoCache.splice(cacheIndex, 1);
  }

  const supportOptions = getSupportInfo({
    plugins,
    showDeprecated: true,
  }).options;

  const info = {
    plugins: [...plugins],
    pluginOptions: plugins.map((plugin) => plugin.options),
    pluginLanguages: plugins.map((plugin) => plugin.languages),
    supportOptions,
    defaults: {
      ...formatOptionsHiddenDefaults,
      ...Object.fromEntries(
        supportOptions
          .filter((optionInfo) => optionInfo.default !== undefined)
          .map((option) => [option.name, option.default]),
      ),
    },
  };

  pluginsOptionsInfoCache.unshift(info);
  if (pluginsOptionsInfoCache.length > MAX_CACHED_PLUGIN_LISTS) {
    pluginsOptionsInfoCache.pop();
  }

  return info;
}

// Copy options and fill in default values.
async function normalizeFormatOptions(options, opts = {}) {
  const rawOptions = { ...options };

  if (!rawOptions.parser) {
    if (!rawOptions.filepath) {
      throw new UndefinedParserError(
        "No parser and no file path given, couldn't infer a parser.",
      );
    }

    rawOptions.parser = inferParser(rawOptions, {
      physicalFile: rawOptions.filepath,
    });

    if (!rawOptions.parser) {
      throw new UndefinedParserError(
        `No parser could be inferred for file "${rawOptions.filepath}".`,
      );
    }
  }

  const pluginsOptionsInfo = getPluginsOptionsInfo(options.plugins);
  const { supportOptions, defaults } = pluginsOptionsInfo;

  const parserPlugin = getParserPluginByParserName(
    rawOptions.plugins,
    rawOptions.parser,
  );

  const parser = await initParser(parserPlugin, rawOptions.parser);
  rawOptions.astFormat = parser.astFormat;
  rawOptions.locEnd = parser.locEnd;
  rawOptions.locStart = parser.locStart;

  const printerPlugin = parserPlugin.printers?.[parser.astFormat]
    ? parserPlugin
    : getPrinterPluginByAstFormat(rawOptions.plugins, parser.astFormat);
  const printer = await initPrinter(printerPlugin, parser.astFormat);

  rawOptions.printer = printer;
  rawOptions.getVisitorKeys = printer.getVisitorKeys;

  const pluginDefaults = printerPlugin.defaultOptions
    ? Object.fromEntries(
        Object.entries(printerPlugin.defaultOptions).filter(
          ([, value]) => value !== undefined,
        ),
      )
    : {};

  const mixedDefaults = { ...defaults, ...pluginDefaults };

  for (const [k, value] of Object.entries(mixedDefaults)) {
    rawOptions[k] ??= value;
  }

  if (rawOptions.parser === "json") {
    rawOptions.trailingComma = "none";
  }

  pluginsOptionsInfo.schemas ??= optionInfosToSchemas(supportOptions);

  return normalizeOptions(rawOptions, supportOptions, {
    passThrough: Object.keys(formatOptionsHiddenDefaults),
    schemas: pluginsOptionsInfo.schemas,
    ...opts,
  });
}

export default normalizeFormatOptions;
export { formatOptionsHiddenDefaults };
