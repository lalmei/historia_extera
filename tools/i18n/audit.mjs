// Static audit of the viewer's localization. Reports, never edits.
// Usage: node tools/i18n/audit.mjs [--json]
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const app = join(root, 'viewer', 'src', 'app');
const ts = createRequire(join(root, 'viewer', 'package.json'))('typescript');
const catalog = (code) => JSON.parse(readFileSync(join(app, 'i18n', 'lang', `${code}.json`), 'utf8'));
const en = catalog('en');
const fr = catalog('fr');

const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
  entry.isDirectory() ? walk(join(dir, entry.name)) : [join(dir, entry.name)]);
const files = walk(app).filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f) && !f.includes('i18n'));

// Same resolution as lookup() in translations.ts: exact key first, then a dotted path.
function lookup(file, namespace, key) {
  let current = file[namespace];
  if (current && typeof current[key] === 'string') return current[key];
  for (const segment of key.split('.')) current = current?.[segment];
  return typeof current === 'string' ? current : undefined;
}
const flat = (node, path = [], out = new Map()) => {
  for (const [key, value] of Object.entries(node)) {
    if (typeof value === 'object') flat(value, [...path, key], out);
    else out.set([...path, key].join('\u0000'), value);
  }
  return out;
};
const placeholders = (text) => new Set([...text.matchAll(/\{([a-zA-Z0-9_]+)\}/g)].map((m) => m[1]));

// Helpers that wrap one namespace under another name.
const NAMED = {
  loreLabel: 'lore', commonText: 'common', cosmologyText: 'cosmology', worldNavText: 'worldNav',
  translate: 'ui',
};
const TEXT_ATTRIBUTES = /^(title|aria-label|ariaLabel|placeholder|alt|label|header|heading|caption|hint|note|detail|description|subtitle|empty|summary|text|unit)$/;
const isProse = (text) => /[A-Za-z]{2}/.test(text) && !/^[a-z0-9]+([-_.:/][a-z0-9]+)+$/i.test(text.trim());

const missing = [];
const dynamic = [];
const placeholderErrors = [];
const hardcoded = [];
const languageBranches = [];
const locales = [];
const usedKeys = new Set();
const allFrenchKeys = new Set([...flat(fr).keys()].flatMap((k) => k.split('\u0000').slice(1)));

function literals(node) {
  if (ts.isStringLiteralLike(node)) return [node.text];
  if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node)) return literals(node.expression);
  if (ts.isConditionalExpression(node)) {
    const a = literals(node.whenTrue);
    const b = literals(node.whenFalse);
    return a && b ? [...a, ...b] : undefined;
  }
  return undefined;
}

for (const path of files) {
  const text = readFileSync(path, 'utf8');
  const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, path.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const name = relative(root, path).replaceAll('\\', '/');
  const at = (node) => `${name}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`;

  // Find the nearest `const tr = (...) => helper(...)` above a call.
  const localNamespace = (call, id) => {
    for (let scope = call.parent; scope; scope = scope.parent) {
      let found;
      ts.forEachChild(scope, (child) => {
        if (!ts.isVariableStatement(child)) return;
        for (const d of child.declarationList.declarations) {
          if (ts.isIdentifier(d.name) && d.name.text === id && d.initializer) {
            const body = d.initializer.getText();
            found = body.match(/translateIn\([^,]+,\s*'([a-zA-Z]+)'/)?.[1]
              ?? NAMED[Object.keys(NAMED).find((n) => body.includes(`${n}(`))];
          }
        }
      });
      if (found) return found;
    }
    return undefined;
  };

  const usesPageText = /\bpageText\b|\bPageText\b/.test(source.text);

  const check = (call, namespace, keyNode, valuesNode) => {
    const keys = literals(keyNode);
    if (!keys) {
      dynamic.push({ at: at(call), namespace, key: keyNode.getText().slice(0, 90) });
      return;
    }
    for (const key of keys) {
      usedKeys.add(`${namespace}\u0000${key}`);
      const localized = lookup(fr, namespace, key);
      if (localized === undefined) {
        if (/[A-Za-z]/.test(key)) missing.push({ at: at(call), namespace, key });
        continue;
      }
      if (valuesNode && ts.isObjectLiteralExpression(valuesNode) && !valuesNode.properties.some(ts.isSpreadAssignment)) {
        const given = new Set(valuesNode.properties.map((p) => p.name?.getText()));
        for (const p of placeholders(localized)) {
          if (!given.has(p)) placeholderErrors.push({ at: at(call), namespace, key, problem: `{${p}} not supplied` });
          else if (/^e\d/.test(p)) placeholderErrors.push({ at: at(call), namespace, key, problem: `French uses the English fragment {${p}}` });
        }
      }
    }
  };

  // A string beside a `language`/`fr` test already has its other language in the code.
  const mentionsLanguage = (test) => /\blanguage\b|\bfr\b|\bfrench\b/i.test(test.getText());
  const returnsEarly = (statement) => /\breturn\b/.test(statement.getText());
  const bilingual = (node) => {
    for (let child = node, scope = node.parent; scope; child = scope, scope = scope.parent) {
      if (ts.isConditionalExpression(scope) && child !== scope.condition && mentionsLanguage(scope.condition)) return true;
      if (ts.isIfStatement(scope) && child !== scope.expression && mentionsLanguage(scope.expression)) return true;
      if (ts.isBlock(scope) && scope.statements.some((s) =>
        s.end <= child.pos + 1 && ts.isIfStatement(s) && mentionsLanguage(s.expression) && returnsEarly(s.thenStatement))) return true;
      if (ts.isVariableDeclaration(scope) && /^(en|fr|french)/i.test(scope.name.getText())) return true;
    }
    return false;
  };

  const hard = (node, kind, value) => {
    const clean = value.replace(/\s+/g, ' ').trim();
    if (!isProse(clean)) return;
    hardcoded.push({ at: at(node), kind, text: clean, keyed: allFrenchKeys.has(clean), bilingual: bilingual(node) });
  };
  const pieces = (node, kind) => {
    if (ts.isStringLiteralLike(node)) hard(node, kind, node.text);
    else if (ts.isTemplateExpression(node)) {
      const joined = [node.head.text, ...node.templateSpans.map((s) => s.literal.text)].join('{}');
      hard(node, kind, joined);
    } else if (ts.isConditionalExpression(node)) {
      if (/language\s*===/.test(node.condition.getText())) return;
      pieces(node.whenTrue, kind);
      pieces(node.whenFalse, kind);
    } else if (ts.isParenthesizedExpression(node)) pieces(node.expression, kind);
    else if (ts.isBinaryExpression(node) && ['??', '||', '&&', '+'].includes(node.operatorToken.getText())) {
      pieces(node.left, kind);
      pieces(node.right, kind);
    }
  };

  const visit = (node) => {
    if (ts.isCallExpression(node)) {
      const callee = node.expression.getText();
      const [first, second, third, fourth] = node.arguments;
      if (callee === 'translateIn' && second && third && ts.isStringLiteralLike(second)) check(node, second.text, third, fourth);
      else if (NAMED[callee] && second) check(node, NAMED[callee], second, third);
      else if (callee === 't' && first) check(node, usesPageText ? 'common' : 'ui', first, second);
      else if (callee === 't.rich' && first) check(node, 'common', first);
      else if (callee === 't.count' && third) for (const form of [second, third]) check(node, 'common', form);
      else if (['tr', 'label', 'text'].includes(callee) && first) {
        const namespace = localNamespace(node, callee);
        if (namespace) check(node, namespace, first, second);
      }
      if (/toLocale(String|DateString|TimeString)$/.test(callee) && (!first || ts.isStringLiteralLike(first))) {
        locales.push({ at: at(node), text: node.getText().slice(0, 80) });
      }
      if (/(^|\.)NumberFormat$/.test(callee)) locales.push({ at: at(node), text: node.getText().slice(0, 80) });
    }
    if (ts.isNewExpression(node) && /Error$/.test(node.expression.getText()) && node.arguments?.[0]) pieces(node.arguments[0], 'error');
    if (ts.isConditionalExpression(node) && /language\s*===\s*'(fr|en)'/.test(node.condition.getText())) {
      languageBranches.push({ at: at(node), text: node.getText().replace(/\s+/g, ' ').slice(0, 110) });
    }
    if (ts.isJsxText(node)) hard(node, 'jsx', node.text);
    if (ts.isJsxExpression(node) && node.expression && !ts.isJsxAttribute(node.parent)) pieces(node.expression, 'jsx');
    if (ts.isJsxAttribute(node) && TEXT_ATTRIBUTES.test(node.name.getText()) && node.initializer) {
      if (ts.isStringLiteral(node.initializer)) hard(node, 'attribute', node.initializer.text);
      else if (ts.isJsxExpression(node.initializer) && node.initializer.expression) pieces(node.initializer.expression, 'attribute');
    }
    if (ts.isPropertyAssignment(node) && TEXT_ATTRIBUTES.test(node.name.getText().replace(/['"]/g, ''))) pieces(node.initializer, 'property');
    if (ts.isReturnStatement(node) && node.expression) pieces(node.expression, 'return');
    ts.forEachChild(node, visit);
  };
  visit(source);
}

const enKeys = flat(en);
const frKeys = flat(fr);
const show = (k) => k.split('\u0000').join(' > ');
const mismatch = [];
for (const [key, value] of enKeys) {
  const other = frKeys.get(key);
  if (other === undefined) continue;
  const a = [...placeholders(value)].sort().join();
  const b = [...placeholders(other)].sort().join();
  if (a !== b) mismatch.push({ key: show(key), en: a, fr: b });
}
const same = [...enKeys].filter(([key, value]) => frKeys.get(key) === value && /[A-Za-z]{3}/.test(value)).map(([key, value]) => ({ key: show(key), value }));
const report = {
  files: files.length,
  enMissingFromFr: [...enKeys.keys()].filter((k) => !frKeys.has(k)).map(show),
  frMissingFromEn: Object.fromEntries(Object.entries(Object.groupBy([...frKeys.keys()].filter((k) => !enKeys.has(k)), (k) => k.split('\u0000')[0])).map(([k, v]) => [k, v.length])),
  identicalValues: same,
  placeholderMismatch: mismatch,
  missing, placeholderErrors, dynamic, languageBranches, locales,
  hardcoded: hardcoded.filter((h) => !h.bilingual && !h.keyed),
  bilingualInCode: hardcoded.filter((h) => h.bilingual),
  // The same text is a key somewhere, but nothing here proves this use is looked up.
  keyedElsewhere: hardcoded.filter((h) => !h.bilingual && h.keyed),
};
if (process.argv.includes('--json')) console.log(JSON.stringify(report, null, 1));
else for (const [k, v] of Object.entries(report)) console.log(k.padEnd(20), Array.isArray(v) ? v.length : JSON.stringify(v));
