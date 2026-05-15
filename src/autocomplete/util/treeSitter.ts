// Tree-sitter utilities stub for autocomplete
import Parser from "web-tree-sitter";

export type LanguageName = string;

let _parser: Parser | undefined;

export async function initTreeSitter(): Promise<void> {
  if (_parser) return;
  await Parser.init();
  _parser = new Parser();
}

export function getFullLanguageName(filepath: string): LanguageName {
  const ext = filepath.split(".").pop()?.toLowerCase() ?? "";
  const map: Record<string, LanguageName> = {
    ts: "typescript",
    tsx: "tsx",
    js: "javascript",
    jsx: "javascript",
    py: "python",
    rs: "rust",
    go: "go",
    java: "java",
    cpp: "cpp",
    c: "c",
    cs: "c_sharp",
    rb: "ruby",
    php: "php",
    swift: "swift",
    kt: "kotlin",
    scala: "scala",
  };
  return map[ext] ?? "typescript";
}

export async function getParserForFile(
  filepath: string,
): Promise<Parser | undefined> {
  await initTreeSitter();
  const parser = new Parser();
  try {
    // Try to load language — this may fail if WASM files aren't available
    const langName = getFullLanguageName(filepath);
    // In a real setup, we'd load the language WASM here
    // For now, return the parser without a language set
    return parser;
  } catch {
    return undefined;
  }
}

export async function getQueryForFile(
  _filepath: string,
  _queryPath: string,
): Promise<Parser.Query | undefined> {
  // Stub: queries require language WASM files and .scm files
  return undefined;
}

export const IGNORE_PATH_PATTERNS: Record<string, RegExp[]> = {
  typescript: [/node_modules/],
  javascript: [/node_modules/],
  python: [/__pycache__/],
};

export function parseContent(
  filepath: string,
  content: string,
): Parser.Tree | undefined {
  // Synchronous parse is not available with web-tree-sitter init
  // Use getAst from ast.ts instead
  return undefined;
}
