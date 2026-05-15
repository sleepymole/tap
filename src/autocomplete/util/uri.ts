/**
 * Simplified URI utilities for autocomplete module.
 */

function getCleanPath(uri: string): string {
  // Handle file:// URIs
  let path = uri;
  if (path.startsWith("file://")) {
    path = path.slice("file://".length);
  }
  // Remove leading slash on Windows-style paths
  if (path.match(/^\/[A-Za-z]:/)) {
    path = path.slice(1);
  }
  // Normalize backslashes
  path = path.replace(/\\/g, "/");
  // Remove leading slash
  path = path.replace(/^\//, "");
  // Remove trailing slash
  path = path.replace(/\/$/, "");
  return path;
}

export function getUriPathBasename(uri: string): string {
  const path = getCleanPath(uri);
  const basename = path.split("/").pop() || "";
  try {
    return decodeURIComponent(basename);
  } catch {
    return basename;
  }
}

export function getLastNPathParts(filepath: string, n: number): string {
  if (n <= 0) {
    return "";
  }
  return filepath.split(/[\\/]/).slice(-n).join("/");
}

export function getLastNUriRelativePathParts(
  dirUriCandidates: string[],
  uri: string,
  n: number,
): string {
  // Try to find relative path from workspace dirs
  for (const dir of dirUriCandidates) {
    const cleanDir = getCleanPath(dir);
    const cleanUri = getCleanPath(uri);
    if (cleanUri.startsWith(cleanDir + "/")) {
      const relativePath = cleanUri.slice(cleanDir.length + 1);
      return getLastNPathParts(relativePath, n);
    }
  }
  // Fallback: just use last n parts of the full path
  return getLastNPathParts(getCleanPath(uri), n);
}

export function getShortestUniqueRelativeUriPaths(
  uris: string[],
  dirUriCandidates: string[],
): {
  uri: string;
  uniquePath: string;
}[] {
  // Split all URIs into segments and count occurrences of each suffix combination
  const segmentCombinationsMap = new Map<string, number>();
  const segmentsInfo = uris.map((uri) => {
    const relativePathOrBasename = getLastNUriRelativePathParts(
      dirUriCandidates,
      uri,
      10,
    );
    const segments = relativePathOrBasename.split("/");
    const suffixes: string[] = [];

    for (let i = segments.length - 1; i >= 0; i--) {
      const suffix = segments.slice(i).join("/");
      suffixes.push(suffix);
      segmentCombinationsMap.set(
        suffix,
        (segmentCombinationsMap.get(suffix) || 0) + 1,
      );
    }

    return { uri, segments, suffixes, relativePathOrBasename };
  });

  return segmentsInfo.map(({ uri, suffixes, relativePathOrBasename }) => {
    const uniquePath =
      suffixes.find((suffix) => segmentCombinationsMap.get(suffix) === 1) ??
      relativePathOrBasename;
    return { uri, uniquePath };
  });
}

export function findUriInDirs(
  uri: string,
  dirUriCandidates: string[],
): { foundInDir: string | undefined; relPath: string | undefined } {
  for (const dir of dirUriCandidates) {
    const cleanDir = getCleanPath(dir);
    const cleanUri = getCleanPath(uri);
    if (cleanUri.startsWith(cleanDir + "/")) {
      return {
        foundInDir: dir,
        relPath: cleanUri.slice(cleanDir.length + 1),
      };
    }
  }
  return { foundInDir: undefined, relPath: undefined };
}
