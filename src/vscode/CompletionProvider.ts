import { CompletionProvider as CoreCompletionProvider } from "../autocomplete/CompletionProvider";
import { processSingleLineCompletion } from "../autocomplete/util/processSingleLineCompletion";
import {
  AutocompleteInput,
  AutocompleteOutcome,
} from "../autocomplete/util/types";
import * as vscode from "vscode";
import { v4 as uuidv4 } from "uuid";

import { IDE } from "../ide/types";
import { ILLM } from "../llm/types";
import { DEFAULT_AUTOCOMPLETE_OPTS, TabAutocompleteOptions } from "../types";
import { getStatusBarStatus, setupStatusBar, stopStatusBarLoading, StatusBarStatus } from "./statusBar";
import { RecentlyEditedTracker, RecentlyEditedRange } from "./recentlyEdited";
import { RecentlyVisitedRangesService, VisitedSnippet } from "./RecentlyVisitedRangesService";

export class TapCompletionProvider
  implements vscode.InlineCompletionItemProvider
{
  private completionProvider: CoreCompletionProvider;
  private _lastShownCompletion: AutocompleteOutcome | undefined;

  public recentlyEditedTracker: RecentlyEditedTracker;
  public recentlyVisitedRanges: RecentlyVisitedRangesService;

  private onError(e: unknown): void {
    let message = "Tap Autocomplete Error";
    if (e instanceof Error) {
      message += `: ${e.message}`;
    }
    vscode.window.showErrorMessage(message);
  }

  constructor(
    private readonly ide: IDE,
    private readonly getLlm: () => Promise<ILLM | undefined>,
    private readonly getOptions: () => Promise<TabAutocompleteOptions>,
  ) {
    this.completionProvider = new CoreCompletionProvider(
      DEFAULT_AUTOCOMPLETE_OPTS,
      ide,
      getLlm,
      this.onError.bind(this),
    );

    this.recentlyEditedTracker = new RecentlyEditedTracker();
    this.recentlyVisitedRanges = new RecentlyVisitedRangesService();
  }

  public async provideInlineCompletionItems(
    document: vscode.TextDocument,
    position: vscode.Position,
    context: vscode.InlineCompletionContext,
    token: vscode.CancellationToken,
    // @ts-ignore — VS Code ProviderResult type
  ): ProviderResult<InlineCompletionItem[] | InlineCompletionList> {
    const enabled = getStatusBarStatus() === StatusBarStatus.Enabled;
    if (token.isCancellationRequested || !enabled) {
      return null;
    }

    // Skip SCM (git diff) editors
    if (document.uri.scheme === "vscode-scm") {
      return null;
    }

    const editor = vscode.window.activeTextEditor;
    if (!editor) {
      return undefined;
    }

    // Don't autocomplete with multi-cursor
    if (editor.selections.length > 1) {
      return null;
    }

    const selectedCompletionInfo = context.selectedCompletionInfo;

    // Validate selected completion info: require at least 4 characters typed
    if (selectedCompletionInfo) {
      const { text, range } = selectedCompletionInfo;
      const typedText = document.getText(range);
      const typedLength = range.end.character - range.start.character;

      if (typedLength < 4) {
        return null;
      }

      if (!text.startsWith(typedText)) {
        return null;
      }
    }

    try {
      const abortController = new AbortController();
      const signal = abortController.signal;
      const completionId = uuidv4();

      token.onCancellationRequested(() => {
        abortController.abort();
      });

      // Handle notebook cells — concatenate all cells for full file context
      let pos = {
        line: position.line,
        character: position.character,
      };

      let manuallyPassFileContents: string | undefined = undefined;
      if (document.uri.scheme === "vscode-notebook-cell") {
        const notebook = vscode.workspace.notebookDocuments.find((nb) =>
          nb
            .getCells()
            .some((cell) => cell.document.uri.toString() === document.uri.toString()),
        );
        if (notebook) {
          const cells = notebook.getCells();
          manuallyPassFileContents = cells
            .map((cell) => {
              const text = cell.document.getText();
              if (cell.kind === vscode.NotebookCellKind.Markup) {
                return `"""${text}"""`;
              } else {
                return text;
              }
            })
            .join("\n\n");

          for (const cell of cells) {
            if (cell.document.uri.toString() === document.uri.toString()) {
              break;
            } else {
              pos.line += cell.document.getText().split("\n").length + 1;
            }
          }
        }
      }

      // Manually pass file contents for unsaved, untitled files
      if (document.isUntitled) {
        manuallyPassFileContents = document.getText();
      }

      const wasManuallyTriggered =
        context.triggerKind === vscode.InlineCompletionTriggerKind.Invoke;

      const filepath = document.uri.toString();
      const recentlyVisitedRanges: VisitedSnippet[] =
        this.recentlyVisitedRanges.getSnippets();
      const recentlyEditedRanges: RecentlyEditedRange[] =
        await this.recentlyEditedTracker.getRecentlyEditedRanges();

      const input: AutocompleteInput = {
        completionId,
        filepath,
        pos,
        manuallyPassFileContents,
        selectedCompletionInfo: selectedCompletionInfo
          ? {
              text: selectedCompletionInfo.text,
              range: {
                start: {
                  line: selectedCompletionInfo.range.start.line,
                  character: selectedCompletionInfo.range.start.character,
                },
                end: {
                  line: selectedCompletionInfo.range.end.line,
                  character: selectedCompletionInfo.range.end.character,
                },
              },
            }
          : undefined,
        isUntitledFile: document.isUntitled,
        recentlyVisitedRanges: recentlyVisitedRanges.map((s) => ({
          filepath: s.filepath,
          content: s.content,
          type: 0 as any, // AutocompleteSnippetType.Code
        })),
        recentlyEditedRanges,
      };

      setupStatusBar(StatusBarStatus.Enabled, true);

      const outcome = await this.completionProvider.provideInlineCompletionItems(
        input,
        signal,
        wasManuallyTriggered,
      );

      // Return early if no valid outcome
      if (!outcome || !outcome.completion) {
        return null;
      }

      // Prepend selected completion text if IntelliSense dropdown is open
      if (selectedCompletionInfo) {
        outcome.completion = selectedCompletionInfo.text + outcome.completion;
      }

      // Validate that the completion starts with the selected completion text
      if (selectedCompletionInfo) {
        const { text } = selectedCompletionInfo;
        if (!outcome.completion.startsWith(text)) {
          return null;
        }
      }

      if (signal.aborted) {
        return null;
      }

      this.completionProvider.markDisplayed(completionId, outcome);
      this._lastShownCompletion = outcome;

      // Construct the range/text to show
      const startPos = selectedCompletionInfo?.range.start ?? position;
      let range = new vscode.Range(startPos, startPos);
      let completionText = outcome.completion;

      const isSingleLineCompletion = completionText.split("\n").length <= 1;

      if (isSingleLineCompletion) {
        const lastLineOfCompletionText =
          completionText.split("\n").pop() || "";
        const currentText = document
          .lineAt(startPos)
          .text.substring(startPos.character);

        const result = processSingleLineCompletion(
          lastLineOfCompletionText,
          currentText,
          startPos.character,
        );

        if (result === undefined) {
          return undefined;
        }

        completionText = result.completionText;
        if (result.range) {
          range = new vscode.Range(
            new vscode.Position(startPos.line, result.range.start),
            new vscode.Position(startPos.line, result.range.end),
          );
        }
      } else {
        // Extend the range to the end of the line for multiline completions
        range = new vscode.Range(
          startPos,
          document.lineAt(startPos).range.end,
        );
      }

      const completionItem = new vscode.InlineCompletionItem(
        completionText,
        range,
      );

      (completionItem as any).completeBracketPairs = true;

      return [completionItem];
    } finally {
      stopStatusBarLoading();
    }
  }

  public accept(completionId: string, completion: string, filepath: string): void {
    this.completionProvider.accept(completionId, completion, filepath);
  }

  public async dispose(): Promise<void> {
    this.recentlyEditedTracker.dispose();
    this.recentlyVisitedRanges.dispose();
    await this.completionProvider.dispose();
  }
}
