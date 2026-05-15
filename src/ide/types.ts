import { Range, RangeInFile, Location, Position } from "../types";

export interface SignatureHelp {
  signatures: { label: string }[];
  activeSignature: number;
  activeParameter: number;
}

export interface IDE {
  readFile(filepath: string): Promise<string>;
  readRangeInFile(filepath: string, range: Range): Promise<string>;
  getWorkspaceDirs(): Promise<string[]>;
  fileExists(filepath: string): Promise<boolean>;
  gotoDefinition(location: Location): Promise<RangeInFile[]>;
  gotoTypeDefinition(location: Location): Promise<RangeInFile[]>;
  getSignatureHelp(location: Location): Promise<SignatureHelp | undefined>;
  getOpenFiles(): Promise<string[]>;
  getClipboardContent(): Promise<{ text: string; copiedAt: string }>;
  getRepoName(dir: string): Promise<string | undefined>;
  listDir(dir: string): Promise<[string, string][]>;
  onDidChangeActiveTextEditor(callback: (filepath: string) => void): void;
}
