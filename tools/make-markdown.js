// Writes `grammars/markdown.tmLanguage.json` from VS Code's Markdown grammar and the grammars already in
// `grammars/`.
//
//   node tools/make-markdown.js grammars
//
// The Markdown rules are VS Code's own (`extensions/markdown-basics`, converted from
// microsoft/vscode-markdown-tm-grammar, MIT — `tools/vscode-markdown.LICENSE.txt`), carried unchanged in
// `tools/vscode-markdown.tmLanguage.json`: block quotes, lists, paragraphs and indented code are
// `begin`/`while` rules, as CommonMark's blocks are, and HTML blocks, front matter, setext headings and
// a paragraph's continuation lines are all recognised.
//
// A fence whose info string names a language this package carries is coloured as that language.
// VS Code's fences for shell, JSON, JSONC and YAML (and the YAML of front matter) include those grammars
// by scope; fences for Avin, sysl, Literate Avin and HOCON are added ahead of VS Code's, in the same
// shape. An `include` of another grammar is resolved only within the grammar given to `from_json`, so
// each embedded grammar's rules are merged into this one's repository under a `<language>-` prefix (both
// Avin and YAML have a `string`…), with `$self` and `$base` made the include of its top-level patterns,
// and each include of its scope made the include of those. An include of Markdown's own scope is
// `$self`. Every other language's fence includes only a grammar this package does not carry, so that
// rule is dropped and the fence is VS Code's fence of no known language, whose body is set as written,
// `markup.raw.block.markdown` as an indented block's is — the one scope added to VS Code's; every other
// scope is unchanged. Re-run it when any of these grammars change.
const path = require('path');
const fs = require('fs');
const dir = process.argv[2];

// language -> the info strings that name it, for the fences VS Code's grammar does not have.
const added = [
  ['avin', ['avin']],
  ['sysl', ['sysl']],
  ['lavin', ['lavin']],
  ['hocon', ['hocon', 'conf']],
];

// language -> the scopes VS Code's grammar includes it by, beyond the grammar's own `scopeName`.
const embedded = [
  ['avin', []],
  ['sysl', []],
  ['lavin', []],
  ['bash', []],
  ['json', ['source.json.comments']],
  ['yaml', []],
  ['hocon', []],
];

const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const carried = (name) => read(path.join(dir, name + '.tmLanguage.json'));
const md = read(path.join(__dirname, 'vscode-markdown.tmLanguage.json'));

// A grammar's rules with every local include under `prefix`, and `$self`/`$base` the root.
function prefixed(node, prefix) {
  if (Array.isArray(node)) return node.map((n) => prefixed(n, prefix));
  if (node && typeof node === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(node)) {
      if (k === 'include' && typeof v === 'string') {
        if (v.startsWith('#')) out[k] = '#' + prefix + v.slice(1);
        else if (v === '$self' || v === '$base') out[k] = '#' + prefix + 'root';
        else out[k] = v;
      } else out[k] = prefixed(v, prefix);
    }
    return out;
  }
  return node;
}

// Every include of a scope in `map` made the include `map` gives it.
function retarget(node, map) {
  if (Array.isArray(node)) return node.map((n) => retarget(n, map));
  if (node && typeof node === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(node)) {
      out[k] = k === 'include' && typeof v === 'string' && v in map ? map[v] : retarget(v, map);
    }
    return out;
  }
  return node;
}

// A fenced block coloured as `lang`, the shape of each of VS Code's.
function fence(lang, infos) {
  return {
    begin: '(^|\\G)(\\s*)(`{3,}|~{3,})\\s*(?i:(' + infos.join('|') + ')((\\s+|:|,|\\{|\\?)[^`]*)?$)',
    name: 'markup.fenced_code.block.markdown',
    end: '(^|\\G)(\\2|\\s{0,3})(\\3)\\s*$',
    beginCaptures: {
      3: { name: 'punctuation.definition.markdown' },
      4: { name: 'fenced_code.block.language.markdown' },
      5: { name: 'fenced_code.block.language.attributes.markdown' },
    },
    endCaptures: { 3: { name: 'punctuation.definition.markdown' } },
    patterns: [
      {
        begin: '(^|\\G)(\\s*)(.*)',
        while: '(^|\\G)(?!\\s*([`~]{3,})\\s*$)',
        contentName: 'meta.embedded.block.' + lang,
        patterns: [{ include: '#' + lang + '-root' }],
      },
    ],
  };
}

const map = { [md.scopeName]: '$self' };
const repository = { ...md.repository };

for (const [lang, aliases] of embedded) {
  const g = carried(lang);
  for (const scope of [g.scopeName, ...aliases]) map[scope] = '#' + lang + '-root';

  repository[lang + '-root'] = { patterns: prefixed(g.patterns, lang + '-') };

  for (const [name, rule] of Object.entries(g.repository || {})) {
    const key = lang + '-' + name;
    if (key in repository) throw new Error('name clash: ' + key);
    repository[key] = prefixed(rule, lang + '-');
  }
}

const fences = [];

for (const [lang, infos] of added) {
  const key = 'fenced_code_block_' + lang;
  if (key in repository) throw new Error('name clash: ' + key);
  repository[key] = fence(lang, infos);
  fences.push({ include: '#' + key });
}

// Ahead of VS Code's own, so that `conf` is HOCON rather than INI.
repository.fenced_code_block = { ...repository.fenced_code_block, patterns: [...fences, ...repository.fenced_code_block.patterns] };

const merged = retarget(repository, map);

// A fence naming no language is set as written, as an indented code block is: its body is
// `markup.raw.block.markdown` as well, the one scope added to VS Code's. So is a fence naming a
// language not carried here, since the rule for it includes nothing that resolves and is dropped, as
// vscode-textmate drops it, leaving the fence to this rule.
merged.fenced_code_block_unknown.contentName = 'markup.raw.block.markdown';

const grammar = {
  information_for_contributors: [
    ...md.information_for_contributors,
    'This copy is VS Code\'s (microsoft/vscode, extensions/markdown-basics/syntaxes/markdown.tmLanguage.json),',
    'MIT, Copyright (c) Microsoft 2018, with the grammars of the fenced languages sh.sysl.highlighter carries',
    'merged into its repository. Generated by tools/make-markdown.js; do not edit by hand.',
  ],
  version: md.version,
  name: md.name,
  scopeName: md.scopeName,
  patterns: md.patterns,
  repository: merged,
};

fs.writeFileSync(path.join(dir, 'markdown.tmLanguage.json'), JSON.stringify(grammar, null, 2) + '\n');
