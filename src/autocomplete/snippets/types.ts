export enum AutocompleteSnippetType {
  Code = "code",
}

export interface AutocompleteCodeSnippet {
  content: string;
  filepath: string;
  type: AutocompleteSnippetType.Code;
}

export type AutocompleteSnippet = AutocompleteCodeSnippet;
