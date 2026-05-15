import { AutocompleteSnippet } from "../snippets/types";

export const isValidSnippet = (snippet: AutocompleteSnippet): boolean => {
  return snippet.content.trim() !== "";
};
