// Writes `grammars/markdown.tmLanguage.json` from the grammars already in `grammars/`.
//
//   node tools/make-markdown.js grammars
//
// The Markdown rules are Literate Avin's prose rules (written for this engine, which reads no `while`
// rule, so a block is one that begins and ends): headings, block quotes, lists, tables, emphasis,
// links, code spans and fences. The program rules and the Avin fences of Literate Avin are left out.
//
// A fence whose info string names a language this package carries is coloured as that language. An
// `include` is resolved only within the grammar given to `from_json`, so each embedded grammar's rules
// are merged into this one's repository under a `<language>-` prefix (both Avin and YAML have a
// `string`…), with `$self` and `$base` made the include of its top-level patterns. The scopes every
// rule gives are unchanged. Re-run it when any of the grammars below change.
const path = require('path');
const fs = require('fs');
const dir = process.argv[2];

// language -> the info strings that name it.
const embedded = [
  ['avin', ['avin']],
  ['sysl', ['sysl']],
  ['lavin', ['lavin']],
  ['bash', ['bash', 'sh', 'shell', 'zsh']],
  ['json', ['json', 'jsonc']],
  ['yaml', ['yaml', 'yml']],
  ['hocon', ['hocon', 'conf']],
];

const read = (name) => JSON.parse(fs.readFileSync(path.join(dir, name + '.tmLanguage.json'), 'utf8'));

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

const lavin = read('lavin');
const proseKeep = ['heading', 'setext', 'rule', 'quote', 'list', 'table', 'paragraph', 'reference-definition',
  'inline', 'escape', 'code-span', 'image', 'link', 'autolink', 'html', 'strong', 'emphasis', 'strike'];
const repository = {};

for (const name of proseKeep) {
  if (!(name in lavin.repository)) throw new Error('lavin has no rule ' + name);
  repository[name] = lavin.repository[name];
}

// A fenced block coloured as `lang`. `indent` is what may stand ahead of the fence: three columns at
// the top level, any under a list item or a quote.
function fence(lang, infos, indent) {
  return {
    comment: 'A fenced block whose info string is ' + infos.join(', ') + ', coloured as ' + lang + '.',
    name: 'markup.fenced_code.block.markdown',
    begin: '^' + indent + '(`{3,}|~{3,})[ \\t]*((?i:' + infos.join('|') + '))(?![\\w-]).*$',
    beginCaptures: {
      1: { name: 'punctuation.definition.markdown' },
      2: { name: 'fenced_code.block.language.markdown' },
    },
    end: '^' + indent + '(\\1[`~]*)[ \\t]*$',
    endCaptures: { 1: { name: 'punctuation.definition.markdown' } },
    contentName: 'meta.embedded.block.' + lang,
    patterns: [{ include: '#' + lang + '-root' }],
  };
}

function plainFence(indent) {
  return {
    comment: 'Any other fenced block is set as it is written.',
    name: 'markup.fenced_code.block.markdown',
    begin: '^' + indent + '(`{3,}|~{3,})(.*)$',
    beginCaptures: {
      1: { name: 'punctuation.definition.markdown' },
      2: { name: 'fenced_code.block.language.markdown' },
    },
    end: '^' + indent + '(\\1[`~]*)[ \\t]*$',
    endCaptures: { 1: { name: 'punctuation.definition.markdown' } },
    contentName: 'markup.raw.block.markdown',
  };
}

const top = [];
const nested = [];

for (const [lang, infos] of embedded) {
  repository['fence-' + lang] = fence(lang, infos, ' {0,3}');
  repository['nested-fence-' + lang] = fence(lang, infos, '[ \\t]*');
  top.push({ include: '#fence-' + lang });
  nested.push({ include: '#nested-fence-' + lang });

  const g = read(lang);
  repository[lang + '-root'] = { patterns: prefixed(g.patterns, lang + '-') };

  for (const [name, rule] of Object.entries(g.repository || {})) {
    const key = lang + '-' + name;
    if (key in repository) throw new Error('name clash: ' + key);
    repository[key] = prefixed(rule, lang + '-');
  }
}

repository.fence = plainFence(' {0,3}');
repository['nested-fence'] = plainFence('[ \\t]*');
top.push({ include: '#fence' });
nested.push({ include: '#nested-fence' });

// A list item or a quote holds fences indented under it; they are tried before the inline rules.
repository.list = { ...repository.list, patterns: [...nested, ...repository.list.patterns] };
repository.quote = { ...repository.quote, patterns: [...nested, ...repository.quote.patterns] };

const grammar = {
  information_for_contributors: [
    'Written for this package, under its ISC licence: the prose rules of Literate Avin (avin repository,',
    'editors/vscode/syntaxes/lavin.tmLanguage.json, ISC) with a fence rule for each language embedded.',
    'Generated by tools/make-markdown.js; do not edit by hand.',
  ],
  name: 'Markdown',
  scopeName: 'text.html.markdown',
  patterns: [
    ...top,
    { include: '#heading' },
    { include: '#setext' },
    { include: '#rule' },
    { include: '#quote' },
    { include: '#list' },
    { include: '#table' },
    { include: '#paragraph' },
  ],
  repository,
};

fs.writeFileSync(path.join(dir, 'markdown.tmLanguage.json'), JSON.stringify(grammar, null, 2) + '\n');
