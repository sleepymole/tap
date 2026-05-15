import { getLastNUriRelativePathParts } from "../util/uri";
import {
  AutocompleteCodeSnippet,
  AutocompleteSnippet,
} from "../snippets/types";
import { HelperVars } from "../util/HelperVars";

const getCommentMark = (helper: HelperVars) => helper.lang.singleLineComment;

const addCommentMarks = (text: string, helper: HelperVars) => {
  const commentMark = getCommentMark(helper);
  return text
    .trim()
    .split("\n")
    .map((line) => `${commentMark} ${line}`)
    .join("\n");
};

const formatCodeSnippet = (
  snippet: AutocompleteCodeSnippet,
  workspaceDirs: string[],
): AutocompleteCodeSnippet => ({
  ...snippet,
  content: `Path: ${getLastNUriRelativePathParts(workspaceDirs, snippet.filepath, 2)}\n${snippet.content}`,
});

export const formatSnippets = (
  helper: HelperVars,
  snippets: AutocompleteSnippet[],
  workspaceDirs: string[],
): string => {
  const currentFilepathComment = addCommentMarks(
    getLastNUriRelativePathParts(workspaceDirs, helper.filepath, 2),
    helper,
  );

  return (
    snippets
      .map((snippet) => formatCodeSnippet(snippet, workspaceDirs))
      .map((item) => ({
        ...item,
        content: addCommentMarks(item.content, helper),
      }))
      .map((item) => item.content)
      .join("\n") + `\n${currentFilepathComment}`
  );
};
