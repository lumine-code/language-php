const { describe, beforeEach, afterEach, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const packagePath = (name) => {
  const sibling = path.resolve(__dirname, "../../..", name);
  return fs.existsSync(sibling) ? sibling : name;
};

describe("PHP static language injections", () => {
  let editor;

  beforeEach(async () => {
    for (const name of ["language-php", "language-html", "language-css"]) {
      await lumine.packages.activatePackage(packagePath(name));
    }
  });

  afterEach(() => editor?.destroy());

  async function setUp(source) {
    editor = await lumine.workspace.open();
    editor.setGrammar(lumine.grammars.grammarForScopeName("text.html.php"));
    editor.setText(source);
    await editor.languageMode.ready;
    await editor.languageMode.atGrammarSettlement();
  }

  const htmlLayers = () =>
    editor.languageMode
      .getAllInjectionLayers()
      .filter((layer) => layer.grammar.scopeName === "text.html.basic");

  it("keeps HTML across nested PHP branches in one parsed document", async () => {
    await setUp("<article><?php if ($ok) { ?><b>Hi</b><?php } ?></article>");
    assert.equal(htmlLayers().length, 1);
    assert.equal(htmlLayers()[0].tree.rootNode.hasError, false);
    assert.equal(htmlLayers()[0].tree.rootNode.descendantsOfType("element").length, 2);
  });

  it("injects current heredoc string_content nodes while excluding PHP interpolation", async () => {
    await setUp("<?php\n$markup = <<<HTML\n<div>$value</div>\nHTML;\n");
    assert.equal(htmlLayers().length, 1);
    assert.equal(htmlLayers()[0].getCurrentRanges().length, 2);
    const index = editor.getText().indexOf("$value");
    const position = editor.getBuffer().positionForCharacterIndex(index + 1);
    assert.ok(
      !editor
        .scopeDescriptorForBufferPosition(position)
        .getScopesArray()
        .includes("text.html.basic"),
    );
  });

  it("injects nowdoc literals using their exact declared language alias", async () => {
    await setUp("<?php\n$markup = <<<'HTML'\n<div>Heading</div>\nHTML;\n");
    assert.equal(htmlLayers().length, 1);
    assert.equal(htmlLayers()[0].tree.rootNode.hasError, false);
  });

  it("keeps PHPDoc annotations inside the documentation layer and ordinary comments in PHP", async () => {
    await lumine.packages.activatePackage(packagePath("language-hyperlink"));
    await lumine.packages.activatePackage(packagePath("language-todo"));
    await setUp(
      "<?php\n// TODO https://example.com/plain\n" +
        "/** TODO https://example.com/docs */\n" +
        "/**** TODO https://example.com/ordinary */\n",
    );
    const annotations = editor.languageMode
      .getAllInjectionLayers()
      .filter((layer) => ["text.todo", "text.hyperlink"].includes(layer.grammar.scopeName));
    assert.equal(
      annotations.some((layer) => layer.depth === 2),
      true,
    );
    const host = annotations.filter((layer) => layer.depth === 1);
    assert.equal(host.length, 4);
    assert.equal(
      host.every((layer) => layer.getCurrentRanges()[0].start.row !== 2),
      true,
    );
  });

  it("annotates real string_content leaves while excluding PHP interpolation", async () => {
    await lumine.packages.activatePackage(packagePath("language-hyperlink"));
    const text = '<?php $url = "$prefix https://example.com/path";';
    await setUp(text);
    const links = editor.languageMode
      .getAllInjectionLayers()
      .filter((layer) => layer.grammar.scopeName === "text.hyperlink");
    assert.equal(links.length, 1);
    assert.deepEqual(
      links[0].getCurrentRanges().map((range) => editor.getTextInBufferRange(range)),
      [" https://example.com/path"],
    );
    const position = editor.getBuffer().positionForCharacterIndex(text.indexOf("/path"));
    assert.ok(
      editor
        .scopeDescriptorForBufferPosition(position)
        .getScopesArray()
        .includes("markup.underline.link.hyperlink"),
    );
  });
});
