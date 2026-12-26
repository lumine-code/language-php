const { describe, beforeEach, it } = require("node:test");
const assert = require("node:assert/strict");

// Compile shared queries against both mixed and bare PHP parsers.
// Four Tree-sitter configs: `text.html.php` (the mixed HTML+PHP root),
// `source.php` (PHP between `<?php` delimiters), `source.php.only` (bare PHP,
// for template languages) and the PHPDoc dialect.
const PACKAGE_NAME = "language-php";
const EXPECTED_GRAMMARS = 4;

describe(`${PACKAGE_NAME} Tree-sitter queries`, () => {
  let grammars;

  beforeEach(async () => {
    grammars = await globalThis.grammarFixtures.load(PACKAGE_NAME);
  });

  it(`registers all ${EXPECTED_GRAMMARS} Tree-sitter grammar config(s)`, () => {
    assert.equal(grammars.length, EXPECTED_GRAMMARS);
  });

  it("loads every parser and compiles every query", () =>
    globalThis.grammarFixtures.compileQueries(grammars));

  it("routes bare and mixed PHP injection names to the matching dialects", () => {
    // Blade reaches the bare parser through `php_only`; fenced Markdown reaches
    // it through `php`, because a fence normally omits the opening PHP tag.
    for (const languageString of ["php", "php_only", "php-only"]) {
      const grammar = lumine.grammars.treeSitterGrammarForLanguageString(languageString);
      assert.equal(grammar?.scopeName, "source.php.only");
    }

    for (const languageString of ["html+php", "php-html"]) {
      const grammar = lumine.grammars.treeSitterGrammarForLanguageString(languageString);
      assert.equal(grammar?.scopeName, "text.html.php");
    }

    assert.equal(
      lumine.grammars.treeSitterGrammarForLanguageString("internal-php")?.scopeName,
      "source.php",
    );
    assert.equal(
      lumine.grammars.treeSitterGrammarForLanguageString("phpdoc")?.scopeName,
      "comment.block.documentation.phpdoc.php",
    );
  });
});
