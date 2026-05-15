import { RangeInFileWithContents } from "../../types";
import { IDE } from "../../ide/types";
import { LRUCache } from "lru-cache";
import {
  getFullLanguageName,
  getParserForFile,
  getQueryForFile,
} from "../util/treeSitter";
import { findUriInDirs } from "../util/uri";

interface FileInfo {
  imports: { [key: string]: RangeInFileWithContents[] };
}

class SimpleLruCache<T> {
  private cache = new LRUCache<string, Promise<T | null>>({ max: 10 });
  private loader: (key: string) => Promise<T | null>;

  constructor(loader: (key: string) => Promise<T | null>, _maxSize: number) {
    this.loader = loader;
  }

  async initKey(key: string): Promise<void> {
    if (!this.cache.has(key)) {
      const promise = this.loader(key);
      this.cache.set(key, promise);
    }
    await this.cache.get(key);
  }

  get(key: string): T | undefined {
    const val = this.cache.get(key);
    // Only return if already resolved
    if (val && typeof val === "object" && "then" in val) {
      return undefined;
    }
    return val as unknown as T | undefined;
  }
}

export class ImportDefinitionsService {
  static N = 10;

  private cache = new SimpleLruCache<FileInfo>(
    this._getFileInfo.bind(this),
    ImportDefinitionsService.N,
  );

  constructor(private readonly ide: IDE) {
    ide.onDidChangeActiveTextEditor((filepath) => {
      this.cache
        .initKey(filepath)
        .catch((e: unknown) =>
          console.warn(
            `Failed to initialize ImportDefinitionService: ${(e as Error).message}`,
          ),
        );
    });
  }

  get(filepath: string): FileInfo | undefined {
    return this.cache.get(filepath);
  }

  private async _getFileInfo(filepath: string): Promise<FileInfo | null> {
    if (filepath.endsWith(".ipynb")) {
      return null;
    }

    const parser = await getParserForFile(filepath);
    if (!parser) {
      return {
        imports: {},
      };
    }

    let fileContents: string | undefined = undefined;
    try {
      const { foundInDir } = findUriInDirs(
        filepath,
        await this.ide.getWorkspaceDirs(),
      );
      if (!foundInDir) {
        return null;
      } else {
        fileContents = await this.ide.readFile(filepath);
      }
    } catch (err) {
      // File removed
      return null;
    }

    const ast = parser.parse(fileContents, undefined, {
      includedRanges: [
        {
          startIndex: 0,
          endIndex: 10_000,
          startPosition: { row: 0, column: 0 },
          endPosition: { row: 100, column: 0 },
        },
      ],
    });
    const language = getFullLanguageName(filepath);
    const query = await getQueryForFile(
      filepath,
      `import-queries/${language}.scm`,
    );
    if (!query) {
      return {
        imports: {},
      };
    }

    const matches = query?.matches(ast.rootNode);

    const fileInfo: FileInfo = {
      imports: {},
    };
    for (const match of matches) {
      const startPosition = match.captures[0].node.startPosition;
      const defs = await this.ide.gotoDefinition({
        filepath,
        position: {
          line: startPosition.row,
          character: startPosition.column,
        },
      });
      fileInfo.imports[match.captures[0].node.text] = await Promise.all(
        defs.map(async (def) => ({
          ...def,
          contents: await this.ide.readRangeInFile(def.filepath, def.range),
        })),
      );
    }

    return fileInfo;
  }
}
