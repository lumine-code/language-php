const { describe, beforeEach, afterEach, it } = require("node:test");
const assert = require("node:assert/strict");
describe("PHP upstream parser regressions", () => {
  let editor;

  beforeEach(async () => {
    await lumine.packages.activatePackage("language-php");
    editor = await lumine.workspace.open();
  });

  afterEach(() => editor?.destroy());

  for (const [scope, prefix] of [
    ["source.php", "<?php "],
    ["source.php.only", ""],
  ]) {
    it(`parses absolute grouped imports in ${scope}`, async () => {
      editor.setGrammar(lumine.grammars.grammarForScopeName(scope));
      editor.setText(`${prefix}use \\Vendor\\Package\\{Thing, Other};\n`);
      await editor.languageMode.ready;
      const root = editor.languageMode.tree.rootNode;
      assert.equal(root.hasError, false);
      assert.equal(root.descendantsOfType("namespace_use_group").length, 1);
    });

    it(`accepts keyword constants and casts of match expressions in ${scope}`, async () => {
      editor.setGrammar(lumine.grammars.grammarForScopeName(scope));
      editor.setText(
        `${prefix}const void = 1, mixed = 2;\n(int) match ($value) { default => 1 };\n`,
      );
      assert.equal(await editor.whenGrammarSettled(), true);
      const root = editor.getSyntaxNodeAtBufferPosition([0, 0], (node) => !node.parent);
      assert.equal(root.hasError, false);
      assert.deepEqual(
        root.descendantsOfType("const_element").map((node) => node.firstNamedChild.text),
        ["void", "mixed"],
      );
      const [cast] = root.descendantsOfType("cast_expression");
      assert.equal(cast.childForFieldName("value").type, "match_expression");
    });

    it(`keeps delimiter text and keyword array keys in interpolated strings in ${scope}`, async () => {
      editor.setGrammar(lumine.grammars.grammarForScopeName(scope));
      editor.setText(
        `${prefix}echo <<<BOUNDARY\n$name BOUNDARY\nBOUNDARY;\necho "$values[while] $values[class]";\n`,
      );
      assert.equal(await editor.whenGrammarSettled(), true);
      const root = editor.getSyntaxNodeAtBufferPosition([0, 0], (node) => !node.parent);
      assert.equal(root.hasError, false);
      const [heredoc] = root.descendantsOfType("heredoc");
      const body = heredoc.childForFieldName("value");
      assert.ok(body.descendantsOfType("string_content")[0].text.includes("BOUNDARY"));
      assert.equal(heredoc.childForFieldName("end_tag").startPosition.row, 2);
      assert.deepEqual(
        root.descendantsOfType("subscript_expression").map((node) => node.text),
        ["$values[while]", "$values[class]"],
      );
    });
  }
});
