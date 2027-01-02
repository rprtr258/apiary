import {Extension, Transaction, TransactionSpec, EditorState} from "@codemirror/state";
import {EditorView, highlightSpecialChars, keymap, drawSelection, lineNumbers, highlightActiveLineGutter, dropCursor, highlightActiveLine} from "@codemirror/view";
import {defaultKeymap, historyKeymap, standardKeymap, history, indentMore} from "@codemirror/commands";
import {foldGutter, syntaxHighlighting, defaultHighlightStyle, bracketMatching, foldKeymap} from "@codemirror/language";
import {indentOnInput} from "@codemirror/language";
import {highlightSelectionMatches, searchKeymap} from "@codemirror/search";
import {autocompletion, closeBrackets, closeBracketsKeymap, completionKeymap} from "@codemirror/autocomplete";
import {lintKeymap} from "@codemirror/lint";
import {githubDark} from "@fsegurai/codemirror-theme-github-dark";

export const defaultExtensions = [
  keymap.of([
    // Consume CodeMirror's newline command while letting Ctrl+Enter bubble to Mousetrap.
    {key: "Ctrl-Enter", run: () => true},
    ...standardKeymap,
    ...defaultKeymap,
    ...searchKeymap,
    ...historyKeymap,
    ...foldKeymap,
  ]),
  highlightSpecialChars(),
  foldGutter(),
  drawSelection(),
  syntaxHighlighting(defaultHighlightStyle, {fallback: true}),
  bracketMatching(),
  highlightSelectionMatches(),
  EditorState.allowMultipleSelections.of(true),
  EditorView.theme({
    "&": {backgroundColor: "var(--pane)", color: "var(--ink)"},
    "&.cm-focused": {outline: "none"},
    ".cm-scroller": {fontFamily: "var(--mono)", lineHeight: "1.55"},
    ".cm-gutters": {backgroundColor: "var(--pane)", color: "var(--faint)", border: "none"},
    ".cm-activeLine, .cm-activeLineGutter": {backgroundColor: "var(--bg2)"},
    ".cm-cursor": {borderLeftColor: "var(--accent)"},
  }, {dark: true}),
  githubDark,
  EditorView.lineWrapping,
];
export function defaultEditorExtensions(onChange: (doc: string) => void): Extension[] {
  return [
    keymap.of([
      ...closeBracketsKeymap,
      ...completionKeymap,
      ...lintKeymap,
      {key: "Tab", run: indentMore},
    ]),

    EditorView.theme({"&": {fontSize: "var(--editor-size)"}}),
    lineNumbers(),
    highlightActiveLineGutter(),
    history(),
    dropCursor(),
    indentOnInput(),
    closeBrackets(),
    autocompletion(),
    highlightActiveLine(),
    EditorState.transactionFilter.of((tr: Readonly<Transaction>): TransactionSpec => {
      if (!tr.changes.empty) {
        onChange(tr.newDoc.toString());
      }
      return tr;
    }),
  ];
}
