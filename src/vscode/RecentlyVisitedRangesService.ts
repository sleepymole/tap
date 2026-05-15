import * as vscode from "vscode";

export interface VisitedSnippet {
  filepath: string;
  content: string;
  timestamp: number;
}

export class RecentlyVisitedRangesService {
  private maxRecentFiles = 3;
  private maxSnippetsPerFile = 3;
  private numSurroundingLines = 20;

  // Map from filepath -> array of snippets (most recent first)
  private cache = new Map<string, VisitedSnippet[]>();

  private disposables: vscode.Disposable[] = [];

  constructor() {
    this.disposables.push(
      vscode.window.onDidChangeTextEditorSelection(
        this.cacheCurrentSelectionContext,
      ),
    );
  }

  private cacheCurrentSelectionContext = async (
    event: vscode.TextEditorSelectionChangeEvent,
  ): Promise<void> => {
    const fsPath = event.textEditor.document.fileName;
    // Skip non-file schemes
    if (!fsPath || event.textEditor.document.uri.scheme !== "file") {
      return;
    }

    const filepath = event.textEditor.document.uri.toString();
    const line = event.selections[0].active.line;
    const startLine = Math.max(0, line - this.numSurroundingLines);
    const endLine = Math.min(
      line + this.numSurroundingLines,
      event.textEditor.document.lineCount - 1,
    );

    try {
      const fileContents = event.textEditor.document.getText();
      const lines = fileContents.split("\n");
      const relevantLines = lines
        .slice(startLine, endLine + 1)
        .join("\n")
        .trim();

      const snippet: VisitedSnippet = {
        filepath,
        content: relevantLines,
        timestamp: Date.now(),
      };

      const existing = this.cache.get(filepath) || [];
      const newSnippets = [...existing, snippet]
        .sort((a, b) => b.timestamp - a.timestamp)
        .slice(0, this.maxSnippetsPerFile);

      this.cache.set(filepath, newSnippets);

      // Evict oldest file if we exceed max
      if (this.cache.size > this.maxRecentFiles) {
        // Find the entry with the oldest most-recent snippet
        let oldestKey: string | undefined;
        let oldestTime = Infinity;
        for (const [key, snippets] of this.cache) {
          const newestInFile = snippets[0]?.timestamp ?? 0;
          if (newestInFile < oldestTime) {
            oldestTime = newestInFile;
            oldestKey = key;
          }
        }
        if (oldestKey) {
          this.cache.delete(oldestKey);
        }
      }
    } catch (err) {
      console.error("Error caching recently visited ranges: ", err);
    }
  };

  /**
   * Returns snippets from recently visited files.
   * Excludes snippets from the currently active file.
   */
  public getSnippets(): VisitedSnippet[] {
    const currentFilepath =
      vscode.window.activeTextEditor?.document.uri.toString();

    const allSnippets: VisitedSnippet[] = [];

    for (const [, snippets] of this.cache) {
      for (const snippet of snippets) {
        if (
          !currentFilepath ||
          (snippet.filepath !== currentFilepath &&
            !snippet.filepath.startsWith("output:"))
        ) {
          allSnippets.push(snippet);
        }
      }
    }

    return allSnippets.sort((a, b) => b.timestamp - a.timestamp);
  }

  public dispose(): void {
    for (const d of this.disposables) {
      d.dispose();
    }
  }
}
