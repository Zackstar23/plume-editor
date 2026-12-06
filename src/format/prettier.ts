// Prettier and sql-formatter, bundled and loaded only the first time they're needed.
import type { Plugin } from 'prettier';

export interface Indent { size: number; tabs: boolean; str: string }

const PLUGINS: Record<string, () => Promise<Plugin>> = {
  babel: () => import('prettier/plugins/babel').then(m => (m.default ?? m) as Plugin),
  estree: () => import('prettier/plugins/estree').then(m => (m.default ?? m) as Plugin),
  typescript: () => import('prettier/plugins/typescript').then(m => (m.default ?? m) as Plugin),
  postcss: () => import('prettier/plugins/postcss').then(m => (m.default ?? m) as Plugin),
  html: () => import('prettier/plugins/html').then(m => (m.default ?? m) as Plugin),
  markdown: () => import('prettier/plugins/markdown').then(m => (m.default ?? m) as Plugin),
  yaml: () => import('prettier/plugins/yaml').then(m => (m.default ?? m) as Plugin),
  graphql: () => import('prettier/plugins/graphql').then(m => (m.default ?? m) as Plugin),
  glimmer: () => import('prettier/plugins/glimmer').then(m => (m.default ?? m) as Plugin),
};

/** Monaco language → [Prettier parser, plugins it needs]. */
export const PRETTIER: Record<string, [string, string[]]> = {
  javascript: ['babel', ['babel', 'estree']], typescript: ['typescript', ['typescript', 'estree']],
  css: ['css', ['postcss']], scss: ['scss', ['postcss']], less: ['less', ['postcss']], html: ['html', ['html', 'postcss', 'babel', 'estree']],
  markdown: ['markdown', ['markdown']], yaml: ['yaml', ['yaml']], graphql: ['graphql', ['graphql']], handlebars: ['glimmer', ['glimmer']],
  // JSON with comments (tsconfig, VS Code settings); plain JSON uses Plume's lossless formatter
  json: ['json', ['babel', 'estree']],
};

export async function prettierFormat(src: string, lang: string, ind: Indent): Promise<string> {
  const [parser, names] = PRETTIER[lang];
  const [{ format }, ...plugins] = await Promise.all([import('prettier/standalone'), ...names.map(n => PLUGINS[n]())]);
  return format(src, { parser, plugins, tabWidth: ind.size, useTabs: ind.tabs, printWidth: 100 });
}

/** Monaco language → sql-formatter dialect. */
export const SQL: Record<string, 'sql' | 'mysql' | 'postgresql' | 'redshift'> = { sql: 'sql', mysql: 'mysql', pgsql: 'postgresql', redshift: 'redshift' };

export async function sqlFormat(src: string, lang: string, ind: Indent): Promise<string> {
  const { format } = await import('sql-formatter');
  return format(src, { language: SQL[lang], tabWidth: ind.size, useTabs: ind.tabs, keywordCase: 'preserve' }) + '\n';
}
