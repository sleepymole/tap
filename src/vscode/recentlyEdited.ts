import { Range, RangeInFile } from "../types";
import * as vscode from "vscode";

export interface RecentlyEditedRange extends RangeInFile {
  timestamp: number;
  lines: string[];
  symbols: Set<string>;
}

type VsCodeRecentlyEditedRange = {
  uri: vscode.Uri;
  range: vscode.Range;
  timestamp: number;
};

const RX = /[\s.,\/#!$%\^&\*;:{}=\-_`~()\[\]]/g;

function getSymbolsForSnippet(snippet: string): Set<string> {
  return new Set(
    snippet
      .split(RX)
      .map((s) => s.trim())
      .filter((s) => s !== ""),
  );
}

export class RecentlyEditedTracker {
  private static staleTime = 1000 * 60 * 2; // 2 minutes
  private static maxRecentlyEditedRanges = 3;
  private recentlyEditedRanges: (VsCodeRecentlyEditedRange & {
    lines: string[];
    symbols: Set<string>;
  })[] = [];

  private disposables: vscode.Disposable[] = [];

  constructor() {
    this.disposables.push(
      vscode.workspace.onDidChangeTextDocument((event) => {
        for (const change of event.contentChanges) {
          const editedRange: VsCodeRecentlyEditedRange = {
            uri: event.document.uri,
            range: new vscode.Range(
              new vscode.Position(change.range.start.line, 0),
              new vscode.Position(change.range.end.line + 1, 0),
            ),
            timestamp: Date.now(),
          };
          this.insertRange(editedRange);
        }
      }),
    );

    // Periodically remove stale entries
    const interval = setInterval(() => {
      this.removeOldEntries();
    }, 1000 * 15);
    this.disposables.push(
      new vscode.Disposable(() => clearInterval(interval)),
    );
  }

  private async insertRange(
    editedRange: VsCodeRecentlyEditedRange,
  ): Promise<void> {
    if (editedRange.uri.scheme !== "file") {
      return;
    }

    // Check for overlap with any existing ranges and merge if found
    for (let i = 0; i < this.recentlyEditedRanges.length; i++) {
      const existing = this.recentlyEditedRanges[i];
      if (existing.range.intersection(editedRange.range)) {
        const union = existing.range.union(editedRange.range);
        const contents = await this._getContentsForRange({
          uri: editedRange.uri,
          range: union,
          timestamp: editedRange.timestamp,
        });
        this.recentlyEditedRanges[i] = {
          uri: editedRange.uri,
          range: union,
          timestamp: editedRange.timestamp,
          lines: contents.split("\n"),
          symbols: getSymbolsForSnippet(contents),
        };
        return;
      }
    }

    // Otherwise add the new range and maintain max size (LRU)
    const contents = await this._getContentsForRange(editedRange);
    this.recentlyEditedRanges.unshift({
      ...editedRange,
      lines: contents.split("\n"),
      symbols: getSymbolsForSnippet(contents),
    });
    if (this.recentlyEditedRanges.length >= RecentlyEditedTracker.maxRecentlyEditedRanges) {
      this.recentlyEditedRanges = this.recentlyEditedRanges.slice(
        0,
        RecentlyEditedTracker.maxRecentlyEditedRanges,
      );
    }
  }

  private removeOldEntries(): void {
    this.recentlyEditedRanges = this.recentlyEditedRanges.filter(
      (entry) => entry.timestamp > Date.now() - RecentlyEditedTracker.staleTime,
    );
  }

  private async _getContentsForRange(
    entry: VsCodeRecentlyEditedRange,
  ): Promise<string> {
    try {
      const bytes = await vscode.workspace.fs.readFile(entry.uri);
      const content = new TextDecoder().decode(bytes);
      const lines = content.split("\n");
      return lines
        .slice(entry.range.start.line, entry.range.end.line + 1)
        .join("\n");
    } catch {
      return "";
    }
  }

  public async getRecentlyEditedRanges(): Promise<RecentlyEditedRange[]> {
    return this.recentlyEditedRanges.map((entry) => ({
      filepath: entry.uri.toString(),
      range: {
        start: {
          line: entry.range.start.line,
          character: entry.range.start.character,
        },
        end: {
          line: entry.range.end.line,
          character: entry.range.end.character,
        },
      },
      timestamp: entry.timestamp,
      lines: entry.lines,
      symbols: entry.symbols,
    }));
  }

  public dispose(): void {
    for (const d of this.disposables) {
      d.dispose();
    }
  }
}
