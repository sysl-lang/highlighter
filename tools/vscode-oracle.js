// VS Code's own tokenizer over the corpus, rendered the way sh.sysl.highlighter renders tokens with
// `Classes("hl-")` — the `.vscode.html` files `equivalence_tests.sysl` compares against.
//
// The two packages are VS Code's own, installed anywhere outside this tree:
//
//   npm install --ignore-scripts vscode-textmate@9 vscode-oniguruma@2
//   node tools/vscode-oracle.js <that node_modules> grammars equivalence equivalence
//
// Each corpus file is `<language>.<n>.txt`, highlighted with `grammars/<language>.tmLanguage.json`
// and every other grammar there available to its includes, which is how HTML's `<style>` and
// `<script>` reach the CSS and JavaScript grammars.
const path = require('path');
const fs = require('fs');
const [nm, grammars, corpus, outDir] = process.argv.slice(2);
const vsctm = require(path.join(nm, 'vscode-textmate'));
const oniguruma = require(path.join(nm, 'vscode-oniguruma'));

const wasm = fs.readFileSync(path.join(nm, 'vscode-oniguruma/release/onig.wasm')).buffer;

function category(scope) {
  const i = scope.indexOf('.');
  const head = i >= 0 ? scope.slice(0, i) : scope;
  if (head === 'keyword' || head === 'storage') return 'keyword';
  if (head === 'string') return 'string';
  if (head === 'comment') return 'comment';
  if (head === 'constant') return scope.includes('numeric') ? 'number' : 'variable';
  if (head === 'entity') return scope.includes('name.type') ? 'type' : 'function';
  if (head === 'variable') return 'variable';
  if (head === 'support') {
    if (scope.includes('type')) return 'type';
    if (scope.includes('function')) return 'function';
  }
  if (head === 'punctuation') return 'punctuation';
  if (scope.startsWith('fenced_code.block.language')) return 'type';
  if (head === 'markup') {
    if (scope.startsWith('markup.heading')) return 'function';
    if (scope.startsWith('markup.bold') || scope.startsWith('markup.italic') || scope.startsWith('markup.strikethrough')) return 'type';
    if (scope.startsWith('markup.inline.raw') || scope.startsWith('markup.raw')) return 'string';
    if (scope.startsWith('markup.underline.link')) return 'variable';
    if (scope.startsWith('markup.quote')) return 'comment';
  }
  if (scope.startsWith('meta.separator')) return 'punctuation';
  return '';
}

// A token's category from its whole scope stack, innermost first: the first scope with a category
// wins, except that `punctuation.definition.*` defers to the nearest enclosing scope with one and is
// `punctuation` only where none encloses it.
function tokenCategory(scopes) {
  let deferred = false;
  for (let i = scopes.length - 1; i >= 0; i--) {
    const c = category(scopes[i]);
    if (!c) continue;
    if (!scopes[i].startsWith('punctuation.definition.')) return c;
    deferred = true;
  }
  return deferred ? 'punctuation' : '';
}

const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

(async () => {
  await oniguruma.loadWASM(wasm);
  const lib = Promise.resolve({
    createOnigScanner: ps => new oniguruma.OnigScanner(ps),
    createOnigString: s => new oniguruma.OnigString(s),
  });
  const byScope = {};
  for (const f of fs.readdirSync(grammars)) {
    const g = JSON.parse(fs.readFileSync(path.join(grammars, f), 'utf8'));
    byScope[g.scopeName] = { file: f, raw: g };
  }
  const registry = new vsctm.Registry({
    onigLib: lib,
    // As Vue's own extension injects them, into Vue components alone.
    getInjections: scope => scope === "text.html.vue" ? ["vue.directives", "vue.interpolations"] : undefined,
    loadGrammar: async scope => byScope[scope] ? vsctm.parseRawGrammar(JSON.stringify(byScope[scope].raw), byScope[scope].file) : null,
  });
  for (const f of fs.readdirSync(corpus).filter(f => f.endsWith('.txt')).sort()) {
    const lang = f.slice(0, f.indexOf('.'));
    const raw = JSON.parse(fs.readFileSync(path.join(grammars, lang + '.tmLanguage.json'), 'utf8'));
    const grammar = await registry.loadGrammar(raw.scopeName);
    const code = fs.readFileSync(path.join(corpus, f), 'utf8');
    let state = vsctm.INITIAL;
    const out = [];
    const scopes = [];
    for (const line of code.split('\n')) {
      const r = grammar.tokenizeLine(line, state);
      state = r.ruleStack;
      const merged = [];
      for (const t of r.tokens) {
        const text = line.slice(t.startIndex, t.endIndex);
        const last = merged[merged.length - 1];
        if (last && last.scopes.join(' ') === t.scopes.join(' ')) last.text += text;
        else merged.push({ text, scopes: t.scopes });
      }
      out.push(merged.map(t => {
        if (!t.text) return '';
        const c = tokenCategory(t.scopes);
        return c ? `<span class="hl-${c}">${esc(t.text)}</span>` : esc(t.text);
      }).join(''));
      scopes.push(merged.filter(t => t.text).map(t => t.text + ':' + t.scopes.slice(1).join(',')).join(' | '));
    }
    fs.writeFileSync(path.join(outDir, f.replace(/\.txt$/, '.vscode.html')), out.join('\n'));
    // Many of the scopes a token takes carry no category, so each page is also written scope for scope:
    // each token as `text:scopes` (the grammar's own scope left out, adjacent tokens with the same
    // scopes joined), separated by ` | `.
    fs.writeFileSync(path.join(outDir, f.replace(/\.txt$/, ".vscode.scopes")), scopes.join("\n"));
    console.log(f, 'ok');
  }
})();
