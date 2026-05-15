import * as vscode from "vscode";

import { IDE } from "./types";
import { Range, RangeInFile, Location } from "../types";
import { SignatureHelp } from "./types";

export class VsCodeIde implements IDE {
  async readFile(filepath: string): Promise<string> {
    try {
      const uri = vscode.Uri.parse(filepath);

      // Check for notebook documents
      const notebook = vscode.workspace.notebookDocuments.find((doc) =>
        doc.uri.toString() === uri.toString(),
      );
      if (notebook) {
        return notebook
          .getCells()
          .map((cell) => cell.document.getText())
          .join("\n\n");
      }

      // Check for open text documents
      const openDoc = vscode.workspace.textDocuments.find(
        (doc) => doc.uri.toString() === uri.toString(),
      );
      if (openDoc !== undefined) {
        return openDoc.getText();
      }

      // Fall back to reading from filesystem
      const bytes = await vscode.workspace.fs.readFile(uri);
      return new TextDecoder().decode(bytes);
    } catch {
      return "";
    }
  }

  async readRangeInFile(filepath: string, range: Range): Promise<string> {
    try {
      const uri = vscode.Uri.parse(filepath);

      // Check for open documents first
      const openDoc = vscode.workspace.textDocuments.find(
        (doc) => doc.uri.toString() === uri.toString(),
      );
      if (openDoc !== undefined) {
        const lines = openDoc.getText().split("\n");
        return lines.slice(range.start.line, range.end.line + 1).join("\n");
      }

      // Fall back to reading the full file and slicing
      const content = await this.readFile(filepath);
      const lines = content.split("\n");
      return lines.slice(range.start.line, range.end.line + 1).join("\n");
    } catch {
      return "";
    }
  }

  async getWorkspaceDirs(): Promise<string[]> {
    if (!vscode.workspace.workspaceFolders) {
      return [];
    }
    return vscode.workspace.workspaceFolders.map(
      (folder) => folder.uri.toString(),
    );
  }

  async fileExists(filepath: string): Promise<boolean> {
    try {
      const uri = vscode.Uri.parse(filepath);
      await vscode.workspace.fs.stat(uri);
      return true;
    } catch {
      return false;
    }
  }

  async gotoDefinition(location: Location): Promise<RangeInFile[]> {
    try {
      const uri = vscode.Uri.parse(location.filepath);
      const position = new vscode.Position(
        location.position.line,
        location.position.character,
      );

      const definitions = (await vscode.commands.executeCommand(
        "vscode.executeDefinitionProvider",
        uri,
        position,
      )) as vscode.Location[] | undefined;

      if (!definitions || definitions.length === 0) {
        return [];
      }

      return definitions.map((def) => ({
        filepath: def.uri.toString(),
        range: {
          start: {
            line: def.range.start.line,
            character: def.range.start.character,
          },
          end: {
            line: def.range.end.line,
            character: def.range.end.character,
          },
        },
      }));
    } catch {
      return [];
    }
  }

  async gotoTypeDefinition(location: Location): Promise<RangeInFile[]> {
    try {
      const uri = vscode.Uri.parse(location.filepath);
      const position = new vscode.Position(
        location.position.line,
        location.position.character,
      );

      const definitions = (await vscode.commands.executeCommand(
        "vscode.executeTypeDefinitionProvider",
        uri,
        position,
      )) as vscode.Location[] | undefined;

      if (!definitions || definitions.length === 0) {
        return [];
      }

      return definitions.map((def) => ({
        filepath: def.uri.toString(),
        range: {
          start: {
            line: def.range.start.line,
            character: def.range.start.character,
          },
          end: {
            line: def.range.end.line,
            character: def.range.end.character,
          },
        },
      }));
    } catch {
      return [];
    }
  }

  async getSignatureHelp(location: Location): Promise<SignatureHelp | undefined> {
    try {
      const uri = vscode.Uri.parse(location.filepath);
      const position = new vscode.Position(
        location.position.line,
        location.position.character,
      );

      const sigHelp = (await vscode.commands.executeCommand(
        "vscode.executeSignatureHelpProvider",
        uri,
        position,
        ",(",
      )) as vscode.SignatureHelp | undefined;

      if (!sigHelp || sigHelp.signatures.length === 0) {
        return undefined;
      }

      return {
        signatures: sigHelp.signatures.map((s) => ({
          label: s.label,
        })),
        activeSignature: sigHelp.activeSignature,
        activeParameter: sigHelp.activeParameter,
      };
    } catch {
      return undefined;
    }
  }

  async getOpenFiles(): Promise<string[]> {
    return vscode.window.visibleTextEditors.map(
      (editor) => editor.document.uri.toString(),
    );
  }

  async getClipboardContent(): Promise<{ text: string; copiedAt: string }> {
    const text = await vscode.env.clipboard.readText();
    return {
      text,
      copiedAt: new Date().toISOString(),
    };
  }

  async getRepoName(_dir: string): Promise<string | undefined> {
    // Basic implementation using git extension API if available
    try {
      const gitExtension = vscode.extensions.getExtension("vscode.git");
      if (!gitExtension?.isActive) {
        return undefined;
      }
      const git = gitExtension.exports.getAPI(1);
      const repo = git.repositories?.[0];
      if (!repo) {
        return undefined;
      }
      const remotes = repo.state.remotes;
      const origin =
        remotes?.find((r: any) => r.name === "origin") ?? remotes?.[0];
      if (!origin) {
        return undefined;
      }
      const fetchUrl = origin.fetchUrl ?? origin.pushUrl;
      if (!fetchUrl) {
        return undefined;
      }
      const parts = fetchUrl.replace(".git", "").split("/").slice(-2);
      return parts.join("/");
    } catch {
      return undefined;
    }
  }

  async listDir(dir: string): Promise<[string, string][]> {
    try {
      const uri = vscode.Uri.parse(dir);
      const entries = await vscode.workspace.fs.readDirectory(uri);
      return entries.map(([name, type]) => [
        name,
        type === vscode.FileType.Directory ? "1" : "0",
      ]);
    } catch {
      return [];
    }
  }

  onDidChangeActiveTextEditor(
    callback: (filepath: string) => void,
  ): void {
    vscode.window.onDidChangeActiveTextEditor((editor) => {
      if (editor) {
        callback(editor.document.uri.toString());
      }
    });
  }
}
