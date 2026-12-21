// Formats real files of the repository in ten languages. A changing comment makes every input different.
import { readFileSync } from 'node:fs';
import { check, format } from '../src/index.js';

const read = (name) => readFileSync(new URL(`./inputs/${name}`, import.meta.url), 'utf8');
const formatCase = (file, parser, comment, options) => {
  const source = read(file);
  return (i) => format(`${source}\n${comment(i % 1000)}\n`, { parser, ...options });
};
const line = (i) => `// run ${i}`;
const block = (i) => `/* run ${i} */`;
const html = (i) => `<!-- run ${i} -->`;

export const cases = {
  'js babel': formatCase('source.js', 'babel', line),
  'js other options': formatCase('source.js', 'babel', line, { printWidth: 120, singleQuote: true, semi: false }),
  jsx: formatCase('page.jsx', 'babel', line),
  'ts typescript': formatCase('types.ts', 'typescript', line),
  css: formatCase('style.css', 'css', block),
  less: formatCase('style.less', 'less', block),
  markdown: formatCase('options.md', 'markdown', html),
  yaml: formatCase('workflow.yml', 'yaml', (i) => `# run ${i}`),
  html: formatCase('component.html', 'angular', html),
  json: formatCase('data.json', 'json', line),
  'check js': ((source) => async (i) => ((await check(`${source}\n// ${i}\n`, { parser: 'babel' })) ? 1 : 2))(read('source.js')),
};
