# highlighter

Syntax highlighting for sysl, driven by the TextMate grammars Visual Studio Code ships, on the real
Oniguruma. Code goes in; HTML comes out — classes for a stylesheet, or a theme's colours inline — or
the tokens themselves, for a renderer of your own.

```hocon
dependencies {
  highlighter { git = "github.com/sysl-lang/highlighter", version = "0.5.0" }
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
| `from_json(text, mode = classes()) -> Result[Highlighter, string]` | a highlighter over one grammar's `.tmLanguage.json` text, or why it is not one |
| `from_text(text, mode)`, `grammar_from_text(text)`, `reg.from_text(text, mode)`, `reg.add_text(text)` | the same for a grammar's file in either form, JSON or TextMate's older XML, `.tmLanguage`; which it is, is seen in the text — see *The two forms of a grammar* |
| `head_of(text) -> Result[GrammarHead, string]` | what a grammar in either form says of itself, `scope_name`, `name` and `file_types`, its rules not looked at |
| `json_of_plist(text) -> Result[string, string]` | the JSON of a property list in XML, as a theme's `.tmTheme` is one |
| `grammar_from_json(text) -> Result[Grammar, string]` and `highlighter(g, mode)` | the same in two steps |
| `h.highlight(code) -> string` | HTML: each line's tokens escaped and wrapped in a `<span>` naming its category, lines joined by `\n`; no `<pre>` around it |
| `h.tokens(code) -> Buf[Buf[Token]]` | the structured form: one list per line, adjacent tokens with the same scopes merged; each line's texts concatenated are the line |
| `h.initial_state() -> LineState` | the state before a document's first line — the only one under which `\A` holds |
| `h.tokenize_line(line, state, limit = 20000) -> Result[LineTokens, string]` | one line's tokens, merged as `tokens` merges them, and the state after it; refused for a line holding a newline or a state another grammar made — see *A line at a time* |
| `LineTokens(tokens, state)`, `LineState` | what `tokenize_line` answers; a state is opaque, never changes, copies as a reference, and has `==` |
| `carried()`, `registry()`, `registry_from(supply) -> Registry` | the grammars that may include one another: this package's, none yet, or what a function answers for a scope name — see *Languages inside languages* |
| `reg.add(grammar)`, `reg.add_json(text)`, `reg.inject(scope, into)` | add a grammar; inject one into another's text |
| `reg.highlighter(scope, mode)`, `reg.from_json(text, mode) -> Result[Highlighter, string]` | a highlighter whose includes the registry resolves, by scope name, or over a grammar it adds |
| `language_name(name) -> string` | the full name of the language a short name stands for, in lower case: `js` is `javascript`; a name that is no short one is answered as it is — see *The grammars* |
| `scope_for_language(name)`, `scope_for_extension(ext) -> Option[string]` | the scope name of a grammar this package carries |
| `grammar_for_language(name)`, `grammar_for_extension(ext)`, `grammar_for_scope(scope) -> Option[string]` | its `.tmLanguage.json` text — see *The grammars* |
| `Token(text, scopes)` | a piece of a line and its scopes, outermost first — the grammar's scope, then one per enclosing rule and capture |
| `category_of_scopes(scopes: []const string)` | what `h.category_of` answers for a token with that scope stack (outermost first), without building a `Token` |
| `category(scope)`, `h.category_of(token)` | the rendering category of a scope; a token's is read from its whole scope stack: its innermost scope that has one, where a `punctuation.definition.*` scope defers to the nearest enclosing one that has one (a string's quotes are `string`, a comment's marker `comment`) |
| `h.mistakes() -> Buf[Mistake]` | everything wrong with the grammar, for whoever writes it; compiles every pattern — see *What is wrong with a grammar* |
| `h.mistakes_met() -> Buf[Mistake]` | the mistakes that highlighting has run into so far; compiles nothing |
| `h.missing_includes() -> Buf[string]` | each include of a grammar nobody supplies, naming both scopes |
| `h.load_warnings() -> Buf[string]` | the messages of `mistakes`, followed by `missing_includes` |
| `Mistake(scope, message)` | the scope name of the grammar it is in, and what is wrong |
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

## Languages inside languages

A page of HTML holds CSS and JavaScript, a Markdown fence any language at all. A TextMate grammar says so
with `{"include": "source.css"}`, and a `Registry` is where the grammar it names is found. **`carried()`
is the registry of every grammar this package has**:

```sysl
import sh.sysl.highlighter.{carried, scope_for_language}

main()
    val html = carried().highlighter("text.html.basic").expect("carried")

    println(html.highlight("<style>p { color: red; }</style>"))

    val page = carried().highlighter(scope_for_language("md").expect("carried")).expect("carried")

    println(page.highlight("```js\nconst x = 1;\n```"))
```

A registry of your own holds the grammars you give it, and `registry_from` one that asks a function for
the rest:

```sysl
import sh.sysl.highlighter.{Highlighter, registry}

both(html: string, css: string) -> Result[Highlighter, string]
    val reg = registry()

    reg.add_json(css)?
    reg.from_json(html)
```

- **Grammars may be added in any order and include each other in a cycle**, even from their top-level
  lists, on which VS Code's tokenizer overflows its stack. A highlighter looks its
  includes up when it first tokenizes; a grammar added after that is for the highlighters that come
  after. `mistakes` and `missing_includes` before the first text answer for the grammars there at the
  time, so ask them when all are added.
- **`source.css` is all of that grammar's rules, `source.css#name` one of its repository, `$self` the
  grammar the include is written in, and `$base` the grammar the text started in** — as in VS Code.
- **An include nobody supplies is normal**, and `missing_includes` names it: `'text.html.basic'
  includes 'source.css', and no grammar supplies 'source.css'`. The rule that holds nothing else is
  dropped.
- **Nothing is read before text needs it.** A grammar is parsed, and a rule's patterns compiled, when text
  first reaches them: a page with three languages in it costs three, whatever else is carried.
- **A grammar added stands in for one supplied** under the same scope name, so a site's own CSS grammar
  colours its HTML's `<style>` too.
- **Injections**: a grammar's own `injections` apply in documents of its language, and
  `reg.inject("todo.scope", "source.x")` applies the rules of a grammar with an `injectionSelector` inside
  another's text, as an extension's `injectTo` does. `L:` and `R:`, exclusions and alternatives are read
  as VS Code reads them.

`from_json(text)` is a grammar on its own: what it includes from others is plain, and is in its
`missing_includes`.

## The two forms of a grammar

Most grammars are JSON, and many repositories have only the older form of TextMate itself, a property list in
XML. `from_text` and its companions read both, and so does a registry with what its `supply` answers: a
`<dict>` is an object, an `<array>` an array, and the rules are read from them by the same code. A text in
YAML or CSON, from which some authors make the JSON, is refused, and the message says so; so is a
`.sublime-syntax`, which is YAML and another language.

```sysl
import sh.sysl.highlighter.{from_text, head_of}

main()
    val text = "<plist version=\"1.0\"><dict><key>scopeName</key><string>source.toy</string><key>fileTypes</key><array><string>toy</string></array><key>patterns</key><array><dict><key>match</key><string>zap</string><key>name</key><string>keyword.toy</string></dict></array></dict></plist>"

    println(head_of(text).expect("a grammar").file_types[0])          // toy
    println(from_text(text).expect("a grammar").highlight("a zap"))   // a <span class="hl-keyword">zap</span>
```

## What is wrong with a grammar

Two things can be amiss, and only one is anybody's fault. **A mistake** is a pattern that does not
compile (the rule holding it is left out and the rest of the grammar works), an include of a rule that
is not there — `#name` not in the grammar's own repository, or `source.x#name` where `source.x` is a
grammar there is — or a supplied text that is no grammar. **A missing include** names a grammar nobody
supplies: a Markdown grammar names dozens of languages for its fences, and most programs have a few.

- **A grammar's author asks `mistakes()`**, which compiles every pattern, used or not.
- **A program that only uses grammars asks `mistakes_met()` after it has highlighted.** It answers what
  the text ran into and compiles nothing, so a site pays for the languages it uses and no others.

```sysl
import sh.sysl.highlighter.from_json

main()
    val h = from_json("{ \"scopeName\": \"source.x\", \"patterns\": [ { \"match\": \"(\" } ] }").expect("a grammar")

    h.highlight("text")

    for m in h.mistakes_met().view()
        println(s"${m.scope}: ${m.message}")
```

Each `Mistake` carries the scope name of the grammar it is in, which for one met through an include is
not the highlighter's own. That is how a program tells the mistakes of its users' grammars from the
rest. **The carried grammars have none.** Seven of them — bash, C, C++, GraphQL, Kotlin, Less and
Swift — include rules they do not have as their authors publish them, and are mended here:

| grammar | the include | here |
|---|---|---|
| bash | `#arithmetic_dollar` | the rule its source has commented out, so `$((1 + 2))` is arithmetic and no subshell; it begins only where `))` follows on the line, and holds commands and nested parentheses |
| bash, C | `#line_continuation_character`, `#string_context` | `#line_continuation`, `#strings` |
| C++ | `#preprocessor_number_literal` | the rule under the name it has, so the number after `#line` is coloured |
| Swift | `#member-references` | `#member-reference`, so the member in `if a.b {` is coloured |
| C++, GraphQL, Kotlin, Less, Swift | `#string_escaped_char`, `#literal-quasi-embedded`, `#graphql-object-type`, `#type-constraint`, `#at-viewport`, `#constraint` | taken out, which changes no colour |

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
  — the suite checks this over all 1118 lines of the corpus.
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
  includes all name a scope nobody supplies, a `#name` the repository lacks, or a rule dropped the same way —
  so its `begin` never matches;
- **a name may hold several scopes**, separated by spaces (`string.json support.type.property-name.json`),
  and `$1` or `${1:/downcase}` in a name is the group's text;
- **captures** apply to the `end` as well where a rule has only `captures`, layer over group 0's scope,
  and a capture with `patterns` has its text tokenized again with them;
- **`applyEndPatternLast`** makes the `end` lose a tie with an inner rule rather than win it;
- **another grammar's rules** are followed through a `Registry`, and **injections** apply, their selectors
  read by vscode-textmate's own rules (see *Languages inside languages*);
- **a list of `patterns` with a `repository` of its own** gives the rules written in it those names first;
- **`\z`** holds at the end of a capture's text and nowhere in a line, as VS Code rewrites it;
- **VS Code's loop guards**: a rule matching nothing where the line stands ends the line's matching,
  and a pair that opens and closes in one place, or opens again where it already is, does not loop.

All the rules in force at a position are searched as one Oniguruma regset — leftmost match, lowest
index on a tie — so a line costs one search per token rather than one per rule.

**The dialect is vscode-oniguruma's**: `\w`, `\d`, `\s`, `\b` and the POSIX brackets are Unicode. The
Scala port's engine read `\w` as ASCII and `\b` as Unicode, a combination no setting of the C library
gives; here `\w+` takes `naïve` whole, and `\bif\b` finds no keyword inside `síif` — as in VS Code.

**Not here**: a rule inside a list with its own `repository` sees the names written around it, where
vscode-textmate gives a rule the names around whichever include reached it first. No grammar carried here
tells the two apart.

## The corpus, and how it is checked

`equivalence/` holds 52 pages: one or more of each language here but Avin, sysl and HOCON, the Scala suite's own
inputs, two Markdown pages of nested quotes and lists, paragraph continuation, indented code,
HTML blocks and front matter, and pages that embed the others — HTML's style and script, a Markdown fence
of every carried language, a Vue component, PHP's and Ruby's heredocs, Literate Avin, a squiggly template. Beside each,
`<name>.vscode.html` is what VS Code's tokenizer — vscode-textmate 9.3.2 on vscode-oniguruma 2.0.1 — makes of
it with the same grammars, rendered as `Classes("hl-")` renders, and `<name>.vscode.scopes` every token's
full scope list. `tools/vscode-oracle.js` writes them; how to run it is at its top.

**All 1118 lines agree, scope for scope.** The Scala highlighter agrees on 230 of the first 476.

**The port was first made faithful and measured against the Scala highlighter itself**: over the same
24 files it reproduced the Scala output byte for byte, all 24, once `end` back-references were left
unresolved as the Scala port left them. Every difference since is one of the changes listed above.

## The tests

366, all against something outside the code under test:

| file | | |
|---|---|---|
| `tests.sysl` | 44 | the Scala `Tests` suite, test for test |
| `grammar_tests.sysl` | 111 | the Scala `RealWorldGrammarTests`, test for test, over the vendored grammars |
| `vscode_tests.sysl` | 21 | each VS Code rule above, every exact expectation confirmed against vscode-textmate |
| `port_tests.sysl` | 27 | `\b`/`\w` (`síif`, `realíssimo`, `naïve`), back-references, character boundaries, the error paths, the renderer, `Languages` and the Markdown composition |
| `equivalence_tests.sysl` | 3 | the corpus against VS Code, colour for colour and scope for scope |
| `registry_tests.sysl` | 26 | grammars that include one another: order, cycles, `$self` and `$base`, one rule of another grammar, lazy supply, what is missing and its warnings, states between highlighters, a list's own repository, injections and their selectors, `\z` and `\A` — the token lists confirmed against vscode-textmate — and HTML, Markdown, Vue and Literate Avin through `carried()` |
| `while_tests.sysl` | 11 | `begin`/`while` rules against vscode-textmate: a quote in a list in a quote, a `begin`/`end` pair inside one, back-references, `\G`, an empty line, the last line, a `while` that never matches or does not compile, `whileCaptures` with `patterns`, line-at-a-time; and the dropping of a rule whose every pattern is missing |
| `lines_tests.sysl` | 19 | `tokenize_line` against `tokens` over the whole corpus, state equality (an unchanged end, a comment opened and closed, a heredoc's `end` made from its `begin`), comments and strings spanning lines, `\A`, the byte limit (1 MB, a split character, zero, pairs and `\G` across a cut line), and what is refused |
| `bundled_tests.sysl` | 17 | the carried grammars against the files in `grammars/`, byte for byte, every pattern compiled and every rule they include there; arithmetic in bash, and the other includes mended; names, scopes, extensions, case and absences; the scopes no carried grammar supplies |
| `markdown_hocon_tests.sysl` | 27 | the Markdown and HOCON grammars: every construct's scopes, a fence for each embedded language and its aliases, the closing rules of longer and tilde fences, indented code and paragraph continuation, HTML blocks and front matter, this repository's own `README.md` and `sysl.hocon`, and the categories |
| `readme_tests.sysl` | 7 | this README's examples, as written here, and what they print |
| `plist_tests.sysl` | 9 | a grammar in XML against the same one in JSON, every carried grammar written as XML and read again; what is no property list, and no grammar in any form; the head of a grammar |
| `mistakes_tests.sysl` | 18 | mistakes told apart from missing grammars, all of them and those text has met, what each is filed under, language names, and squiggly's tags inside its HTML |
| `sysl_grammar_tests.sysl` | 27 | sysl's own grammar against the sysl reference's lexical rules: nested comments, doc tags, text blocks, holes, escapes, number suffixes, `:=`, the contextual words |

**No Scala test's expectation changed.** All 148 pass as written; the loading tests are stronger here,
asserting that no pattern of any of those thirteen grammars is refused. `PARITY.md` maps every Scala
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

`grammars/` carries 40 grammars. **A program can take them from the package**: `carried()` has them all by
scope name, and `grammar_for_language(name)`, `grammar_for_extension(ext)` and `grammar_for_scope(scope)`
answer a grammar's text, embedded while compiling (`embed`), so nothing has to sit beside the executable.
Only a program that calls one of them carries the grammars — about 2.5 MB for all of them; one that brings
its own pays nothing.

| grammar | scope | other names | extensions | from | licence |
|---|---|---|---|---|---|
| `avin` | `source.avin` | | `avin` | the avin repository | ISC |
| `bash` | `source.shell` | `shell`, `sh`, `zsh`, `console` | `sh`, `bash`, `zsh`, `ksh` | [better-shell-syntax](https://github.com/jeff-hykin/better-shell-syntax) | MIT |
| `c` | `source.c` | `h` | `c`, `h` | [better-c-syntax](https://github.com/jeff-hykin/better-c-syntax) | MIT |
| `cpp` | `source.cpp` | `c++`, `cxx`, `cc`, `hpp` | `cpp`, `cc`, `cxx`, `hpp`, `hh`, `hxx` | [better-cpp-syntax](https://github.com/jeff-hykin/better-cpp-syntax) | MIT |
| `css` | `source.css` | | `css` | [vscode-css](https://github.com/microsoft/vscode-css) | MIT |
| `diff` | `source.diff` | `patch` | `diff`, `patch` | [diff.tmbundle](https://github.com/textmate/diff.tmbundle) | TextMate |
| `dockerfile` | `source.dockerfile` | `docker` | `dockerfile` | [moby](https://github.com/moby/moby) | Apache 2.0 |
| `fish` | `source.fish` | | `fish` | [vscode-fish](https://github.com/bmalehorn/vscode-fish) | MIT |
| `go` | `source.go` | | `go` | [go-syntax](https://github.com/worlpaker/go-syntax) | MIT |
| `graphql` | `source.graphql` | `gql` | `graphql`, `graphqls`, `gql` | [graphiql](https://github.com/graphql/graphiql) | MIT |
| `hocon` | `source.hocon` | | `hocon`, `conf` | written here | ISC |
| `html` | `text.html.basic` | | `html`, `htm`, `xhtml` | [html.tmbundle](https://github.com/textmate/html.tmbundle) | TextMate |
| `html-derivative` | `text.html.derivative` | | | [html.tmbundle](https://github.com/textmate/html.tmbundle) | TextMate |
| `javascript` | `source.js` | `js`, `jsx`, `mjs`, `cjs` | `js`, `jsx`, `mjs`, `cjs` | [TypeScript-TmLanguage](https://github.com/microsoft/TypeScript-TmLanguage) | MIT |
| `json` | `source.json` | `jsonl` | `json`, `jsonl` | [vscode-JSON.tmLanguage](https://github.com/microsoft/vscode-JSON.tmLanguage) | MIT |
| `jsonc` | `source.json.comments` | `json5` | `jsonc`, `json5` | [vscode-JSON.tmLanguage](https://github.com/microsoft/vscode-JSON.tmLanguage) | MIT |
| `kotlin` | `source.kotlin` | `kt`, `kts` | `kt`, `kts` | [vscode-kotlin](https://github.com/fwcd/vscode-kotlin) | MIT |
| `lavin` | `text.lavin` | | `lavin` | the avin repository | ISC |
| `less` | `source.css.less` | | `less` | [Better-Less](https://github.com/radium-v/Better-Less) | MIT |
| `makefile` | `source.makefile` | `make` | `mk`, `mak` | [make.tmbundle](https://github.com/fadeevab/make.tmbundle) | MIT |
| `markdown` | `text.html.markdown` | `md` | `md`, `markdown` | [vscode-markdown-tm-grammar](https://github.com/microsoft/vscode-markdown-tm-grammar) | MIT |
| `php` | `source.php` | | `php` | [language-php](https://github.com/KapitanOczywisty/language-php) | MIT |
| `powershell` | `source.powershell` | `pwsh`, `ps1` | `ps1`, `psm1`, `psd1` | [EditorSyntax](https://github.com/PowerShell/EditorSyntax) | MIT |
| `python` | `source.python` | `py` | `py`, `pyi`, `pyw` | [MagicPython](https://github.com/MagicStack/MagicPython) | MIT |
| `ruby` | `source.ruby` | `rb` | `rb`, `rake`, `gemspec` | [ruby-lsp](https://github.com/Shopify/ruby-lsp) | MIT |
| `rust` | `source.rust` | `rs` | `rs` | [rust-syntax](https://github.com/dustypomerleau/rust-syntax) | MIT |
| `scala` | `source.scala` | | `scala`, `sc`, `sbt` | written for the Scala highlighter | ISC |
| `scss` | `source.css.scss` | | `scss` | [language-sass](https://github.com/atom/language-sass) | MIT |
| `sql` | `source.sql` | | `sql` | [vscode-mssql](https://github.com/microsoft/vscode-mssql) | MIT |
| `squiggly` | `source.squiggly` | | `squiggly` | written for [juicer](https://github.com/sysl-lang/juicer) | ISC |
| `swift` | `source.swift` | | `swift` | [swift-tmlanguage](https://github.com/jtbandes/swift-tmlanguage) | MIT |
| `sysl` | `source.sysl` | | `sysl` | the sysl repository | ISC |
| `toml` | `source.toml` | | `toml` | [taplo](https://github.com/tamasfe/taplo) | MIT |
| `tsx` | `source.tsx` | | `tsx` | [TypeScript-TmLanguage](https://github.com/microsoft/TypeScript-TmLanguage) | MIT |
| `typescript` | `source.ts` | `ts` | `ts`, `mts`, `cts` | [TypeScript-TmLanguage](https://github.com/microsoft/TypeScript-TmLanguage) | MIT |
| `vue` | `text.html.vue` | | `vue` | [language-tools](https://github.com/vuejs/language-tools) | MIT |
| `vue-directives`, `vue-interpolations` | `vue.directives`, `vue.interpolations` | | | [language-tools](https://github.com/vuejs/language-tools), injected into `vue` by `carried()` | MIT |
| `xml` | `text.xml` | | `xml`, `svg`, `xsd`, `xsl`, `xslt`, `plist` | [language-xml](https://github.com/atom/language-xml) | MIT |
| `yaml` | `source.yaml` | `yml` | `yaml`, `yml` | [yaml.tmbundle](https://github.com/textmate/yaml.tmbundle) | TextMate |

Names and extensions are matched in any case. **`language_name` turns a short name into the full one**,
and knows two languages that no grammar here is for — `cs` and `c#` are `csharp`, `tf` is `terraform` —
so that a program filing grammars of its own by language finds them by the names people write.

**`squiggly`'s HTML is the HTML grammar's**, which it includes, and it injects its `{{ … }}` tags into
it: a tag is coloured in an attribute's value, a `<style>` and a `<script>`. That needs `carried()`;
`from_json` on its text alone leaves the HTML plain. In a fence of another language's document, such as
Markdown's, a grammar's injections do not apply, as in VS Code, and a tag inside an HTML attribute is
part of the string.

**`THIRD-PARTY-NOTICES.txt` holds each project's copyright
line, licence and the commit its grammar was taken from; a program that embeds the grammars distributes
copies of them and owes those notices.** Only permissively licensed grammars are carried: Java's (EPL) and
HashiCorp's for HCL and Terraform (MPL) are not, and a program may add them to a registry itself. The
Scala grammar is a small one, and colours less than the others do.

`sysl.tmLanguage.json` is sysl's own grammar, the subject of `sysl_grammar_tests.sysl`.
It is a byte-identical copy of `docs/grammars/sysl.tmLanguage.json` at sysl commit
[`faf3b48a`](https://github.com/sysl-lang/sysl/commit/faf3b48a1a50cd8a3a184c8d6db00b876d2c37b0);
a change to it is made there and copied here. `avin.tmLanguage.json` and `lavin.tmLanguage.json` are
likewise copies of Avin's and Literate Avin's grammars, from the avin repository's
`editors/vscode/syntaxes/`; Literate Avin includes `source.avin`, so its program lines are coloured
through a registry that has Avin's.

`hocon.tmLanguage.json` was written for this package from the HOCON specification: keys
(dotted, quoted, ahead of `=`, `:`, `+=` or `{`), `"` and `"""` strings, numbers with their units,
`true`/`false`/`null`, `//` and `#` comments, `${a.b}` and `${?a}` substitutions, and `include`.

`markdown.tmLanguage.json` is **VS Code's own Markdown grammar with fences added** for the languages here
that it has none for — Avin, sysl, Literate Avin, HOCON (`conf` too), fish, GraphQL, Kotlin, Squiggly, TOML
and Vue — written by `node tools/make-markdown.js grammars`. The source is carried unchanged as
`tools/vscode-markdown.tmLanguage.json` — `extensions/markdown-basics/syntaxes/markdown.tmLanguage.json`
from [microsoft/vscode at `6d8ab973`](https://github.com/microsoft/vscode/blob/6d8ab9737d58fc5eaf07e2ae6553b38183a5de47/extensions/markdown-basics/syntaxes/markdown.tmLanguage.json)
(SHA-256 `ff4c245072aa0628b298481de17a1c8026b1587410bbb8ab74f3c29cc0f19b9e`), itself converted from
[microsoft/vscode-markdown-tm-grammar](https://github.com/microsoft/vscode-markdown-tm-grammar) at
`0812fc4b`, **MIT, Copyright (c) Microsoft 2018**. It is the grammar every Markdown editor's colours are
written against, its blocks are CommonMark's shape, and it can be checked against VS Code scope for scope.

**A fence is coloured as its language where the registry has that grammar**, HTML blocks as HTML and front
matter as YAML. Any other fence is VS Code's fence of no known language, whose body is
`markup.raw.block.markdown`, as an indented block's is — the one scope added to VS Code's. An embedded scope
is VS Code's name for it — `meta.embedded.block.shellscript` for the shell. A shell fence indented under a
list item is not coloured, in VS Code either; a JSON or YAML one is.

The scopes need no new category. `category` reads `markup.heading` as `function`, bold, italic and
strikethrough as `type`, inline code and raw blocks as `string`, link targets as `variable`, quotes as
`comment`, a rule as `punctuation` and a fence's language label as `type`; list markers are
`punctuation`. Lists, paragraphs, tables and a fence's own frame carry no colour. HOCON's keys are
`function`, its substitutions and constants `variable`.

## Licence

ISC, as `LICENSE` says; the carried grammars are under their own projects' licences, in
`THIRD-PARTY-NOTICES.txt`.
