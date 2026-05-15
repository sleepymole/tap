import { AutocompleteCodeSnippet } from "./snippets/types";

export type GetLspDefinitionsFunction = (
  filepath: string,
  contents: string,
  cursorIndex: number,
  ide: any,
  lang: any,
) => Promise<AutocompleteCodeSnippet[]>;
