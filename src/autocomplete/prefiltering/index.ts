import { IDE } from "../../ide/types";
import { HelperVars } from "../util/HelperVars";

async function shouldLanguageSpecificPrefilter(helper: HelperVars) {
  const line = helper.fileLines[helper.pos.line] ?? "";
  for (const endOfLine of helper.lang.endOfLine) {
    if (line.endsWith(endOfLine) && helper.pos.character >= line.length) {
      return true;
    }
  }
}

export async function shouldPrefilter(
  helper: HelperVars,
  ide: IDE,
): Promise<boolean> {
  // Allow disabling autocomplete from config
  if (helper.options.disable) {
    return true;
  }

  // Don't offer completions when we have no information (untitled file and no file contents)
  if (
    helper.filepath.includes("Untitled") &&
    helper.fileContents.trim() === ""
  ) {
    return true;
  }

  return false;
}
