const { describe, beforeEach, afterEach, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { Point } = require("lumine");

const highlightsPath = path.join(__dirname, "../..", "grammars", "php-shared-highlights.scm");

describe("PHP Tree-sitter highlighting", () => {
  let editor;
  let languageMode;

  beforeEach(async () => {
    await lumine.packages.activatePackage("language-php");
  });

  afterEach(() => editor?.destroy());

  async function setUp(source) {
    editor = await lumine.workspace.open("structural-highlights.php");
    editor.setText(source);
    editor.setGrammar(lumine.grammars.grammarForScopeName("source.php.only"));
    languageMode = editor.getBuffer().languageMode;
    await languageMode.ready;
  }

  async function rawCaptures(startRow, endRow) {
    const options =
      startRow == null
        ? undefined
        : {
            startPosition: new Point(startRow, 0),
            endPosition: new Point(endRow, 0),
          };
    const query = await editor.getGrammar().getQuery("highlightsQuery");
    const root = editor.getBuffer().getLanguageMode().rootLanguageLayer.tree.rootNode;
    return query.captures(root, options);
  }

  it("keeps unbounded containers leaf-rooted and bounded parameters structural", () => {
    const query = fs.readFileSync(highlightsPath, "utf8").replaceAll("\r\n", "\n");

    assert.doesNotMatch(query, /\((?:array_creation_expression|list_literal)\s*\n\s*"/);
    assert.ok(query.includes("(#is? test.childOfType array_creation_expression)"));
    assert.ok(query.includes("(#is? test.childOfType list_literal)"));
    assert.ok(query.includes("(#is? test.childOfType formal_parameters)"));
    assert.ok(query.includes("(simple_parameter\n  name: (variable_name)"));
    assert.equal(query.match(/adjust\.endBeforeFirstMatchOf "\\\\r\?\$"/g)?.length, 2);
  });

  it("highlights parameter names, sigils, and delimiters", async () => {
    const source = "function f($value) {}";
    await setUp(source);

    const scopesAt = (column) =>
      editor.scopeDescriptorForBufferPosition([0, column]).getScopesArray();
    const openParen = source.indexOf("(");
    const sigil = source.indexOf("$");
    const closeParen = source.indexOf(")");

    assert.ok(
      scopesAt(openParen).includes("punctuation.definition.parameters.begin.bracket.round.php"),
    );
    assert.ok(scopesAt(sigil).includes("variable.parameter.php"));
    assert.ok(scopesAt(sigil).includes("punctuation.definition.variable.php"));
    assert.ok(scopesAt(sigil + 1).includes("variable.parameter.php"));
    assert.ok(
      scopesAt(closeParen).includes("punctuation.definition.parameters.end.bracket.round.php"),
    );
  });

  it("parses both bare and opening-tagged fenced PHP", async () => {
    for (const source of ["$value = 1;", "<?php\n$value = 1;"]) {
      await setUp(source);
      assert.equal(
        editor.getBuffer().getLanguageMode().rootLanguageLayer.tree.rootNode.hasError,
        false,
      );
      editor.destroy();
      editor = null;
    }
  });

  it("highlights array/list syntax and enum cases with local captures", async () => {
    const source = `enum Choice { case Alpha; }
$array = array(1, 2);
list($first, $second) = $array;`;
    await setUp(source);

    const lines = source.split("\n");
    const scopesAt = (row, column) =>
      editor.scopeDescriptorForBufferPosition([row, column]).getScopesArray();
    assert.ok(scopesAt(0, lines[0].indexOf("Alpha")).includes("constant.other.enum.php"));
    assert.ok(
      scopesAt(1, lines[1].lastIndexOf("array")).includes("support.function.builtin.array.php"),
    );
    assert.ok(
      scopesAt(1, lines[1].indexOf("(")).includes(
        "punctuation.definition.parameters.begin.bracket.round.php",
      ),
    );
    assert.ok(
      scopesAt(1, lines[1].indexOf(")")).includes(
        "punctuation.definition.parameters.end.bracket.round.php",
      ),
    );
    assert.ok(scopesAt(2, 0).includes("support.function.builtin.list.php"));
    assert.ok(scopesAt(2, 4).includes("punctuation.definition.parameters.begin.bracket.round.php"));
    assert.ok(
      scopesAt(2, lines[2].indexOf(")")).includes(
        "punctuation.definition.parameters.end.bracket.round.php",
      ),
    );
  });

  it("keeps leaf-rooted captures viewport-local", async () => {
    await setUp(`function f(
  $first,
  $second,
) {
  $array = array(
    1,
    2,
  );
}`);

    const parameterCaptures = (await rawCaptures(2, 4)).filter(
      (capture) =>
        capture.name === "variable.parameter.php" ||
        capture.name.startsWith("punctuation.definition.parameters."),
    );
    assert.equal(
      parameterCaptures.every((capture) => capture.node.startPosition.row >= 2),
      true,
    );
    assert.equal(
      parameterCaptures.some(
        (capture) =>
          capture.name === "variable.parameter.php" && capture.node.startPosition.row === 2,
      ),
      true,
    );
    assert.equal(
      parameterCaptures.some(
        (capture) =>
          capture.name === "punctuation.definition.parameters.end.bracket.round.php" &&
          capture.node.startPosition.row === 3,
      ),
      true,
    );

    const arrayCaptures = (await rawCaptures(6, 8)).filter((capture) =>
      capture.name.startsWith("punctuation.definition.parameters."),
    );
    assert.equal(
      arrayCaptures.every((capture) => capture.node.startPosition.row >= 6),
      true,
    );
    assert.equal(
      arrayCaptures.some((capture) => capture.node.startPosition.row === 7),
      true,
    );
  });

  it("bounds raw work inside a 6000-row array parent", async () => {
    const lines = ["$value = array("];
    for (let i = 0; i < 6000; i++) lines.push(`  $value_${i},`);
    lines.push(");");
    await setUp(lines.join("\r\n"));

    const tileCaptures = await rawCaptures(2998, 3004);
    assert.ok(tileCaptures.length <= 64);
    assert.equal(
      tileCaptures.every(
        (capture) =>
          capture.node.startPosition.row >= 2998 && capture.node.startPosition.row < 3004,
      ),
      true,
    );
  });

  it("keeps escapes local inside a 6000-row encapsed string", async () => {
    const query = fs.readFileSync(highlightsPath, "utf8");
    assert.ok(!query.includes("(encapsed_string\n"));
    assert.ok(!query.includes("(string\n"));
    assert.ok(query.includes("(#is? test.childOfType encapsed_string)"));

    const lines = ['$value = "'];
    for (let index = 0; index < 6000; index++) lines.push("  \\n");
    lines.push('";');
    await setUp(lines.join("\r\n"));
    assert.equal(
      editor.getBuffer().getLanguageMode().rootLanguageLayer.tree.rootNode.hasError,
      false,
    );

    const openingColumn = editor.lineTextForBufferRow(0).lastIndexOf('"');
    assert.ok(
      editor
        .scopeDescriptorForBufferPosition([0, openingColumn])
        .getScopesArray()
        .includes("punctuation.definition.string.begin.php"),
    );
    assert.ok(
      editor
        .scopeDescriptorForBufferPosition([6001, 0])
        .getScopesArray()
        .includes("punctuation.definition.string.end.php"),
    );

    const escapes = (await rawCaptures(3000, 3006)).filter(
      (capture) => capture.name === "constant.character.escape.php",
    );
    assert.equal(escapes.length, 6);
    assert.equal(
      escapes.every(
        (capture) =>
          capture.node.startPosition.row >= 3000 && capture.node.startPosition.row < 3006,
      ),
      true,
    );
  });

  it("keeps trait method adaptations local inside a large use list", async () => {
    const lines = ["<?php", "class Example {", "  use ReusableTrait {"];
    for (let index = 0; index < 6000; index++) {
      lines.push(`    ReusableTrait::method_${index} as alias_${index};`);
    }
    lines.push("  }", "}");
    await setUp(lines.join("\r\n"));
    assert.equal(
      editor.getBuffer().getLanguageMode().rootLanguageLayer.tree.rootNode.hasError,
      false,
    );

    const methodColumn = editor.lineTextForBufferRow(3).indexOf("method_0");
    assert.ok(
      editor
        .scopeDescriptorForBufferPosition([3, methodColumn])
        .getScopesArray()
        .includes("support.other.function.method.php"),
    );
    const startRow = 3000;
    const endRow = startRow + 6;
    const captures = await rawCaptures(startRow, endRow);
    assert.ok(captures.length <= 64);
    assert.equal(
      captures
        .filter(({ name }) => name === "support.other.function.method.php")
        .every(({ node }) => node.startPosition.row >= startRow && node.startPosition.row < endRow),
      true,
    );

    const query = fs.readFileSync(highlightsPath, "utf8");
    assert.doesNotMatch(query, /\(use_list\s+\(_/);
    assert.ok(query.includes('(#is? test.typeAt "parent.parent.parent use_list")'));
  });
});
