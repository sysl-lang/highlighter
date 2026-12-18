# highlighter

Syntax highlighting for sysl, driven by the TextMate grammars Visual Studio Code ships, on the real
Oniguruma. Code goes in; HTML comes out — classes for a stylesheet, or a theme's colours inline — or
the tokens themselves, for a renderer of your own.

```hocon
dependencies {
  highlighter { git = "github.com/sysl-lang/highlighter", version = "0.3.1" }
}
```

The module is `sh.sysl.highlighter`. It needs Oniguruma installed (`brew install oniguruma`, Debian's
`libonig-dev`), through [`sysl-lang/oniguruma`](https://github.com/sysl-lang/oniguruma), and reads
grammars with [`sysl-lang/json`](https://github.com/sysl-lang/json).

```sysl
import sh.sysl.highlighter.{from_json, Inline, one_dark}
import sysl.fs.read_bytes
import sysl.text.from_utf8

main()
    val json = from_utf8(read_bytes("rust.tmLanguage.json").expect("the grammar reads")).expect("the grammar is UTF-8")
    val rust = from_json(json).expect("the grammar loads")

    print(rust.highlight("fn main() {}"))
    // <span class="hl-keyword">fn</span> <span class="hl-function">main</span><span class="hl-punctuation">()</span>…

    val inline = from_json(json, Inline(one_dark())).expect("the grammar loads")

    print(inline.highlight("let x = 1;"))
    // <span style="color:#c678dd">let</span> <span style="color:#e06c75">x</span> …
```

It is a port of the Scala [`io.github.edadma:highlighter`](https://github.com/edadma/highlighter)
0.0.13, every test of it included — and then brought into line with VS Code's own tokenizer, which is
what every one of these grammars is written and tested against (see *How it tokenizes*).

## The API

| | |
|---|---|
| `from_json(text, mode = classes()) -> Result[Highlighter, string]` | a highlighter over a grammar's `.tmLanguage.json` text, or why it is not one |
| `grammar_from_json(text) -> Result[Grammar, string]` and `highlighter(g, mode)` | the same in two steps |
| `h.highlight(code) -> string` | HTML: each line's tokens escaped and wrapped in a `<span>` naming its category, lines joined by `\n`; no `<pre>` around it |
| `h.tokens(code) -> Buf[Buf[Token]]` | the structured form: one list per line, adjacent tokens with the same scopes merged; each line's texts concatenated are the line |
| `h.initial_state() -> LineState` | the state before a document's first line — the only one under which `\A` holds |
| `h.tokenize_line(line, state, limit = 20000) -> Result[LineTokens, string]` | one line's tokens, merged as `tokens` merges them, and the state after it; refused for a line holding a newline or a state another grammar made — see *A line at a time* |
| `LineTokens(tokens, state)`, `LineState` | what `tokenize_line` answers; a state is opaque, never changes, copies as a reference, and has `==` |
| `grammar_for_language(name)`, `grammar_for_extension(ext) -> Option[string]` | the `.tmLanguage.json` text of a grammar this package carries, for `from_json` — see *The grammars* |
| `Token(text, scopes)` | a piece of a line and its scopes, outermost first — the grammar's scope, then one per enclosing rule and capture |
| `category_of_scopes(scopes: []const string)` | what `h.category_of` answers for a token with that scope stack (outermost first), without building a `Token` |
| `category(scope)`, `h.category_of(token)` | the rendering category of a scope; a token's is read from its whole scope stack: its innermost scope that has one, where a `punctuation.definition.*` scope defers to the nearest enclosing one that has one (a string's quotes are `string`, a comment's marker `comment`) |
| `h.load_warnings() -> Buf[string]` | every pattern that did not compile, with Oniguruma's reason; the rule holding it is left out and the rest of the grammar works |
| `Classes(prefix)`, `classes()`, `Inline(theme)` | how `highlight` writes a span: `class="hl-keyword"`, or `style="color:#c678dd"` |
| `one_dark()` … `catppuccin_mocha()` | thirteen themes: One Dark and Light, Monokai, Dracula, Solarized Dark and Light, GitHub Dark and Light, Nord, Gruvbox Dark and Light, Tokyo Night, Catppuccin Mocha |
| `escape_html(s)` | `&`, `<`, `>` and `"` as entities |
| `languages()`, `Languages` | highlighters by language name, for a page renderer — see *With Markdown* |

**The categories** are `keyword`, `string`, `comment`, `number`, `type`, `function`, `variable` and
`punctuation`, or none. A scope's first segment decides, and three look further:

| scope begins | category |
|---|---|
| `keyword`, `storage` | `keyword` |
| `string` | `string` |
| `comment` | `comment` |
| `constant` | `number` where the scope holds `numeric`, else `variable` |
| `entity` | `type` where it holds `name.type`, else `function` |
| `variable` | `variable` |
| `support` | `type` where it holds `type`, `function` where it holds `function`, else none |
| `punctuation` | `punctuation` |

## A line at a time

An editor tokenizes the lines it shows, not the file. `tokenize_line` takes one line and the state the
line above left — the open `begin`/`end` pairs, each one's `end` as its `begin` match made it, and
whether `\G` holds at the next line's start: what vscode-textmate carries as its `StateStack` — and
answers the line's tokens and the state after it:

```sysl
import sh.sysl.highlighter.{from_json, grammar_for_extension}

main()
    val h = from_json(grammar_for_extension("rs").expect("carried")).expect("the grammar loads")
    var state = h.initial_state()

    for line in ["fn main() {", "    /* a comment", "    still */ let x = 1;", "}"]
        val r = h.tokenize_line(line, state).expect("one line, this grammar's state")

        for t in r.tokens.view()
            print(t.text, h.category_of(t))

        state = r.state
```

- **Fed every line of a text in order from `initial_state()`, it answers exactly what `tokens` does**
  — the suite checks this over all 476 lines of the corpus.
- **Two states are `==` when every line goes on from them alike.** An editor keeps the state after
  each line it has tokenized; after an edit it re-tokenizes from the edited line down and stops at
  the first line whose new end state equals the old one, since nothing below it can change.
- **`\A` holds only from `initial_state()`**, at the start of the first line: an editor that starts
  at line 0 gets it, and every later state says it does not hold.
- **A state is never changed**: `tokenize_line` copies its stack before working, so keeping one per
  line and starting again from any of them is safe. A state is the pairs open, a handful in any real
  grammar, so a copy is cheap and an editor can keep one per line of a huge file.
- **Only the first `limit` bytes of a line are matched** (backed off to a character's start), 20000
  by default, as VS Code's `editor.maxTokenizationLineLength` is. The rest of the line is one token
  under the grammar's scope alone, and the pairs open where matching stopped stay open on the next
  line. A grammar's searches can cost far more than a line's length, and a minified file or a
  megabyte of JSON on one line would otherwise hold the editor; with the limit, a 1 MB line costs
  what 20000 bytes do. Pass a larger `limit` to match more.

## With Markdown

[`sh.sysl.markdown`](https://github.com/sysl-lang/markdown)'s `HtmlOptions.highlight` asks a hook
about every code block — the info string and the text — and writes what it answers in place of the
whole `<pre><code>…</code></pre>`. `Languages.hook()` is that hook. **This package does not depend on
Markdown**: a program rendering Markdown names both and composes them:

```sysl
import sh.sysl.highlighter.{from_json, languages}
import sh.sysl.markdown.{commonmark_html, parse, to_html_with}

render(page: string, scala_grammar: string) -> Result[string, string]
    val langs = languages()

    langs.add("scala", from_json(scala_grammar)?)

    var opts = commonmark_html()

    opts.highlight = Some(langs.hook())
    Ok(to_html_with(parse(page), opts))
```

A fenced block whose info string's first word is `scala` (or `language-scala`) becomes
`<pre><code class="language-scala">` around the highlighted text; any other block is left to
Markdown, which writes it exactly as it would with no hook. The suite checks this composition against
the real Markdown package, which it takes as a `dev_dependencies` entry that no consumer fetches.

## How it tokenizes

**As vscode-textmate does** — the tokenizer inside Visual Studio Code. The Scala highlighter's own
loop departs from it in ways the grammars notice, so the port follows VS Code instead, and checks
itself against VS Code's rendering (see *The corpus*):

- **a line is matched with its newline**, since grammars close rules on `\n` — YAML's comments, a
  Python string's `(\2)|(\n)`, bash's `(?=;|&|\n)` — and the newline is cut off the tokens;
- **`begin`/`while` rules** — Markdown's block quotes, lists, paragraphs and indented code — last
  while each next line matches the `while`: at a line's start the open ones are tried outermost first,
  each from where the one outside it stopped, and the first that fails closes with everything opened
  inside it. `whileCaptures` (or `captures`) scope the text a `while` matched, a capture's `patterns`
  included; a `while` beside an `end` wins, as in VS Code, and nothing within a line closes the pair;
- **an `end` or `while` naming its `begin`'s groups** (`\1`) is compiled per match with that text,
  escaped;
- **`\G` holds where the last `begin` match ended**, and at no line's start unless that `begin` ran
  to the end of its line or a `while` matched there, when it holds where that match ended; **`\A`**
  holds on the document's first line only;
- **a rule whose every pattern is missing is dropped** — a pair or a list of `patterns` whose
  includes all name another grammar, a `#name` the repository lacks, or a rule dropped the same way —
  so its `begin` never matches;
- **a name may hold several scopes**, separated by spaces (`string.json support.type.property-name.json`),
  and `$1` or `${1:/downcase}` in a name is the group's text;
- **captures** apply to the `end` as well where a rule has only `captures`, layer over group 0's scope,
  and a capture with `patterns` has its text tokenized again with them;
- **`applyEndPatternLast`** makes the `end` lose a tie with an inner rule rather than win it;
- **VS Code's loop guards**: a rule matching nothing where the line stands ends the line's matching,
  and a pair that opens and closes in one place, or opens again where it already is, does not loop.

All the rules in force at a position are searched as one Oniguruma regset — leftmost match, lowest
index on a tie — so a line costs one search per token rather than one per rule.

**The dialect is vscode-oniguruma's**: `\w`, `\d`, `\s`, `\b` and the POSIX brackets are Unicode. The
Scala port's engine read `\w` as ASCII and `\b` as Unicode, a combination no setting of the C library
gives; here `\w+` takes `naïve` whole, and `\bif\b` finds no keyword inside `síif` — as in VS Code.

**Not here, and each one says why:**

- **one grammar including another** (`source.css`, `source.js`) is not followed — HTML's `<style>` and
  `<script>` bodies are plain. The Scala highlighter did not follow them either; doing it means a
  registry of grammars, which is a design of its own.
- **injections** (`injections`, `injectionSelector`) are not read; no grammar here has one.
- **`\A` in an `end` or `while` pattern** is not rewritten after the first line; no grammar here
  writes one.

## The corpus, and how it is checked

`equivalence/` holds a page of each of the thirteen test languages and the Scala suite's own inputs,
and two Markdown pages — nested quotes and lists, paragraph continuation, indented code, HTML blocks,
front matter, and a fence for every embedded language — 26 files, with `<name>.vscode.html` beside
each: what VS Code's tokenizer — vscode-textmate 9.3.2 on vscode-oniguruma 2.0.1 — makes of it with the
same grammar, rendered as `Classes("hl-")` renders. Markdown's blocks mostly carry no colour, so its
pages also have `<name>.vscode.scopes`, every token's full scope list. `tools/vscode-oracle.js` writes
them; how to run it is at its top.

**609 of the 611 lines agree byte for byte**, and the two that do not are HTML's embedded style and
script; the Markdown pages agree scope for scope as well. The Scala highlighter agrees on 230 of the
first 476.

**The port was first made faithful and measured against the Scala highlighter itself**: over the same
24 files it reproduced the Scala output byte for byte, all 24, once `end` back-references were left
unresolved as the Scala port left them. Every difference since is one of the changes listed above.

## The tests

305, all against something outside the code under test:

| file | | |
|---|---|---|
| `tests.sysl` | 44 | the Scala `Tests` suite, test for test |
| `grammar_tests.sysl` | 111 | the Scala `RealWorldGrammarTests`, test for test, over the vendored grammars |
| `vscode_tests.sysl` | 21 | each VS Code rule above, every exact expectation confirmed against vscode-textmate |
| `port_tests.sysl` | 27 | `\b`/`\w` (`síif`, `realíssimo`, `naïve`), back-references, character boundaries, the error paths, the renderer, `Languages` and the Markdown composition |
| `equivalence_tests.sysl` | 4 | the corpus against VS Code, and the Markdown pages scope for scope |
| `while_tests.sysl` | 11 | `begin`/`while` rules against vscode-textmate: a quote in a list in a quote, a `begin`/`end` pair inside one, back-references, `\G`, an empty line, the last line, a `while` that never matches or does not compile, `whileCaptures` with `patterns`, line-at-a-time; and the dropping of a rule whose every pattern is missing |
| `lines_tests.sysl` | 19 | `tokenize_line` against `tokens` over the whole corpus, state equality (an unchanged end, a comment opened and closed, a heredoc's `end` made from its `begin`), comments and strings spanning lines, `\A`, the byte limit (1 MB, a split character, zero, pairs and `\G` across a cut line), and what is refused |
| `bundled_tests.sysl` | 10 | the carried grammars against the files in `grammars/`, byte for byte; names, extensions, case and absences |
| `markdown_hocon_tests.sysl` | 27 | the Markdown and HOCON grammars: every construct's scopes, a fence for each embedded language and its aliases, the closing rules of longer and tilde fences, indented code and paragraph continuation, HTML blocks and front matter, this repository's own `README.md` and `sysl.hocon`, and the categories |
| `readme_tests.sysl` | 4 | this README's examples, as written here, and what they print |
| `sysl_grammar_tests.sysl` | 27 | sysl's own grammar against the sysl reference's lexical rules: nested comments, doc tags, text blocks, holes, escapes, number suffixes, `:=`, the contextual words |

**No Scala test's expectation changed.** All 148 pass as written; the loading tests are stronger here,
asserting that no pattern of any of the thirteen grammars is refused. `PARITY.md` maps every Scala
test to the test here that covers it.

The fixes the Scala highlighter carried are here with their tests: a keyword is not found inside a
word (`\b` is Unicode); a zero-length `begin`/`end` pair at one position does not loop (bash's
`echo "$HOME"` and `for … done`); XML's grammar loads despite stray keys in a `captures` object, and
nested groups over one character (`((:))`) write it once; and the structured token API beside the HTML
renderer.

**This package has no C.** The suite runs clean under `SYSL_EXTRA_CFLAGS="-fsanitize=address -g"`,
with the sysl code instrumented (`__asan_memcpy` among the binary's imports); Oniguruma is the
machine's prebuilt library, so the run says nothing about its C.

## The grammars

`grammars/` carries the thirteen grammars the Scala suite runs against, as that repository vendored
them from VS Code's built-in extensions (XML from Atom's), and sysl's own. **A program can take them
from the package**: `grammar_for_language(name)` and `grammar_for_extension(ext)` answer a grammar's
text, embedded while compiling (`embed`), so nothing has to sit beside the executable. Only a program
that calls one of them carries the grammars — about 1.2 MB for all of them; one that brings its own
pays nothing.

| grammar | names | extensions | SHA-256 |
|---|---|---|---|
| `avin.tmLanguage.json` | `avin` | `avin` | `180db6d021b1758b09a2d42101c1a3338594677b0530e744b5d0753d670853a8` |
| `lavin.tmLanguage.json` | `lavin` | `lavin` | `ce24047a96ea4998805110a4479f96cf96cd038f19ccca1312a5e630ff269811` |
| `markdown.tmLanguage.json` | `markdown`, `md` | `md`, `markdown` | `9a2590a15eaa3674b499fcea38d183d2e466962fc2887b464b6e5704e6a6ce33` |
| `hocon.tmLanguage.json` | `hocon` | `hocon`, `conf` | `f6ad336f679e014950b1cea4d94bd32c27fe360a9fe48782af8fe0eb9cce3e81` |
| `bash.tmLanguage.json` | `bash`, `shell`, `sh`, `zsh` | `sh`, `bash`, `zsh`, `ksh` | `838a597b9bbc29bcfc89ca0190118550ae57517ec3e4b4baa1f8500edcf601d1` |
| `css.tmLanguage.json` | `css` | `css` | `9678e7410bd051eafc1ad51d3c8562885a17e7d61602d76cc5030d06520724cd` |
| `go.tmLanguage.json` | `go` | `go` | `de8f2fa64ff273ecd3bfd815164c460e2e406759fb7c8ffabf6cb3639a0efc5f` |
| `html.tmLanguage.json` | `html` | `html`, `htm`, `xhtml` | `80dedf4fb27e88889ac8fb72763954a6d2660502c686f4415208d8c8d00352cd` |
| `javascript.tmLanguage.json` | `javascript`, `js`, `jsx` | `js`, `jsx`, `mjs`, `cjs` | `db6f17f15bc4f5e860a3b8fa6055a69720a53df845c8d5121cdc4f128c16291f` |
| `json.tmLanguage.json` | `json` | `json`, `jsonc` | `d7238f1cc9033993b9816b0945cab4bb8ea108de0399663c551f28f913e94c70` |
| `python.tmLanguage.json` | `python`, `py` | `py`, `pyi`, `pyw` | `ca981430eb3df004f4955bb7cba51ad06c4d8408d168c81eec7059d7d9aec5c8` |
| `rust.tmLanguage.json` | `rust`, `rs` | `rs` | `cf54f0f146f8216d80b4982a8ca565ba00b4a94e781e20ac7a7333114797d1a1` |
| `scala.tmLanguage.json` | — | — | `7214593745f861c47321a41eb9baf84d4ee59609ca5c0301833618b0c2976f09` |
| `tsx.tmLanguage.json` | `tsx` | `tsx` | `532fb887df3117e9f4eaf5d3ea1e850114fb6899fe3d3ddabedb153bec08b32a` |
| `typescript.tmLanguage.json` | `typescript`, `ts` | `ts`, `mts`, `cts` | `4e92e0d7de560217d6c8d3236d85e6e17a5d77825b15729a230c761743122661` |
| `xml.tmLanguage.json` | `xml` | `xml`, `svg`, `xsd`, `xsl`, `xslt`, `plist` | `bb51c7b202f20254772c88f86889e0dbcdc734e045b950fe25c0a23b591203d7` |
| `yaml.tmLanguage.json` | `yaml`, `yml` | `yaml`, `yml` | `f350b4e6b7f2a3f5153ebad52918a9851d9fa2bb5245cbb4a03fb85cda1b2b2e` |
| `sysl.tmLanguage.json` | `sysl` | `sysl` | `11a795c84cbb5b789e9e25096e9404995f4b3d692f1a1f43b05c00bdc4675103` |

Names and extensions are matched in any case. **The Scala grammar is not offered**: it is a cut-down
fixture of the Scala suite's own, not Scala's grammar. Each of VS Code's grammars is its upstream
project's work, under that project's licence; each file's `information_for_contributors` and
`version` name the repository and commit it was converted from.

`sysl.tmLanguage.json` is sysl's own grammar, the subject of `sysl_grammar_tests.sysl`.
It is a byte-identical copy of `docs/grammars/sysl.tmLanguage.json` at sysl commit
[`faf3b48a`](https://github.com/sysl-lang/sysl/commit/faf3b48a1a50cd8a3a184c8d6db00b876d2c37b0);
a change to it is made there and copied here.

`avin.tmLanguage.json` and `lavin.tmLanguage.json` are Avin's and Literate Avin's grammars from the
avin repository (`editors/vscode/syntaxes/`, ISC like this package). Literate Avin includes
`source.avin` from outside its file, and an `include` here resolves only within the grammar given to
`from_json`, so `lavin.tmLanguage.json` is generated: `node tools/make-lavin.js
<avin repo>/editors/vscode/syntaxes grammars` copies the Avin grammar byte for byte and writes
Literate Avin with Avin's rules merged into its repository under an `avin-` prefix. Re-run it when the
avin grammars change; the scopes are unchanged.

`hocon.tmLanguage.json` was written for this package from the HOCON specification, ISC like it: keys
(dotted, quoted, ahead of `=`, `:`, `+=` or `{`), `"` and `"""` strings, numbers with their units,
`true`/`false`/`null`, `//` and `#` comments, `${a.b}` and `${?a}` substitutions, and `include`.

`markdown.tmLanguage.json` is **VS Code's own Markdown grammar, generated with the fenced languages
merged in**: `node tools/make-markdown.js grammars`. The source is carried unchanged as
`tools/vscode-markdown.tmLanguage.json` — `extensions/markdown-basics/syntaxes/markdown.tmLanguage.json`
from [microsoft/vscode at `6d8ab973`](https://github.com/microsoft/vscode/blob/6d8ab9737d58fc5eaf07e2ae6553b38183a5de47/extensions/markdown-basics/syntaxes/markdown.tmLanguage.json)
(SHA-256 `ff4c245072aa0628b298481de17a1c8026b1587410bbb8ab74f3c29cc0f19b9e`), itself converted from
[microsoft/vscode-markdown-tm-grammar](https://github.com/microsoft/vscode-markdown-tm-grammar) at
`0812fc4b`, **MIT, Copyright (c) Microsoft 2018** (`tools/vscode-markdown.LICENSE.txt`). It was chosen
over writing `while` rules into 0.2.5's own grammar because it is the grammar every Markdown editor's
colours are written against, its blocks are already CommonMark's shape (block quotes, lists,
paragraphs and indented code are `while` rules; HTML blocks, front matter and setext headings are
there), and it can be checked against VS Code scope for scope — the corpus does — where a grammar of
our own would have no reference.

**A fenced block naming `avin`, `sysl`, `lavin`, `bash` (`sh`, `shell`, `zsh`), `json` (`jsonc`), `yaml`
(`yml`) or `hocon` (`conf`) is coloured as that language**, and so is YAML front matter. An `include`
here resolves only within the grammar given to `from_json`, so the tool merges each language's rules
into the Markdown grammar's repository under a `<language>-` prefix, as `make-lavin.js` does, points
VS Code's includes of those grammars' scopes at them, and adds fence rules for Avin, sysl, Literate Avin
and HOCON in VS Code's shape, ahead of its own (so `conf` is HOCON, not INI). A fence for any other
language includes a grammar not carried here, so that rule is dropped and the fence is VS Code's fence
of no known language; its body, and that of a fence naming none, is `markup.raw.block.markdown`, as an
indented block's is — the one scope added to VS Code's. Re-run the tool when any of these grammars
change.

As in VS Code with no HTML grammar beside it, **an HTML block other than a comment is a paragraph**: its
rules include only the HTML grammar. An embedded scope is VS Code's name for it —
`meta.embedded.block.shellscript` for the shell, `meta.embedded.block.jsonc` for `jsonc`. A shell fence
indented under a list item is not coloured, in VS Code either; a JSON or YAML one is.

The scopes need no new category. `category` reads `markup.heading` as `function`, bold, italic and
strikethrough as `type`, inline code and raw blocks as `string`, link targets as `variable`, quotes as
`comment`, a rule as `punctuation` and a fence's language label as `type`; list markers are
`punctuation`. Lists, paragraphs, tables and a fence's own frame carry no colour. HOCON's keys are
`function`, its substitutions and constants `variable`.

## Licence

ISC, as `LICENSE` says.
