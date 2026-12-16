// Brings the Avin grammars in `grammars/` up to date from the avin repository.
//
//   node tools/make-lavin.js <avin repo>/editors/vscode/syntaxes grammars
//
// `avin.tmLanguage.json` is copied byte for byte. `lavin.tmLanguage.json` (Literate Avin) includes
// `source.avin` from outside its own file, and this package resolves an `include` only within the
// grammar it is given, so the file written here is Literate Avin with the Avin grammar's rules
// merged into its repository, each under an `avin-` prefix (both grammars have a `string`, an
// `escape`…), and `source.avin` replaced by the include of Avin's top-level patterns. The scopes
// every rule gives are unchanged.
const path = require('path');
const fs = require('fs');
const [from, to] = process.argv.slice(2);

const avinText = fs.readFileSync(path.join(from, 'avin.tmLanguage.json'), 'utf8');
const avin = JSON.parse(avinText);
const lavin = JSON.parse(fs.readFileSync(path.join(from, 'lavin.tmLanguage.json'), 'utf8'));

// Every `#name` include in Avin's rules becomes `#avin-name`.
function prefixed(node) {
  if (Array.isArray(node)) return node.map(prefixed);
  if (node && typeof node === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(node)) {
      if (k === 'include' && typeof v === 'string' && v.startsWith('#')) out[k] = '#avin-' + v.slice(1);
      else out[k] = prefixed(v);
    }
    return out;
  }
  return node;
}

function replaced(node) {
  if (Array.isArray(node)) return node.map(replaced);
  if (node && typeof node === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(node)) {
      if (k === 'include' && v === 'source.avin') out[k] = '#avin-root';
      else out[k] = replaced(v);
    }
    return out;
  }
  return node;
}

const merged = replaced(lavin);
merged.repository['avin-root'] = { patterns: prefixed(avin.patterns) };
for (const [name, rule] of Object.entries(avin.repository)) {
  if (('avin-' + name) in merged.repository) throw new Error('name clash: avin-' + name);
  merged.repository['avin-' + name] = prefixed(rule);
}

fs.writeFileSync(path.join(to, 'avin.tmLanguage.json'), avinText);
fs.writeFileSync(path.join(to, 'lavin.tmLanguage.json'), JSON.stringify(merged, null, 2) + '\n');
