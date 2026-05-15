import Parser from "web-tree-sitter";

export type AstPath = Parser.SyntaxNode[];

export async function getAst(
  filepath: string,
  fileContents: string,
): Promise<Parser.Tree | undefined> {
  // Tree-sitter parser loading is not available in tap
  // This function returns undefined if no parser is available
  return undefined;
}

export async function getTreePathAtCursor(
  ast: Parser.Tree,
  cursorIndex: number,
): Promise<AstPath> {
  const path = [ast.rootNode];
  while (path[path.length - 1].childCount > 0) {
    let foundChild = false;
    for (const child of path[path.length - 1].children) {
      if (child.startIndex <= cursorIndex && child.endIndex >= cursorIndex) {
        path.push(child);
        foundChild = true;
        break;
      }
    }

    if (!foundChild) {
      break;
    }
  }

  return path;
}
