// Path-to-URI conversion utilities

export function pathToUri(filepath: string): string {
  // Normalize backslashes to forward slashes
  let normalized = filepath.replace(/\\/g, "/");
  // Remove leading slash on Windows paths like /C:/...
  if (normalized.match(/^\/[A-Za-z]:/)) {
    normalized = normalized.slice(1);
  }
  // Encode and prepend file://
  return "file://" + encodeURI(normalized);
}

export function localPathOrUriToPath(pathOrUri: string): string {
  if (pathOrUri.startsWith("file://")) {
    let path = pathOrUri.slice("file://".length);
    // Decode URI components
    try {
      path = decodeURIComponent(path);
    } catch {
      // leave as-is if decode fails
    }
    // Remove leading slash on Windows paths
    if (path.match(/^\/[A-Za-z]:/)) {
      path = path.slice(1);
    }
    return path;
  }
  return pathOrUri;
}
