// Token counting — simplified for Tap

const DEFAULT_CHARS_PER_TOKEN = 4;

export function countTokens(text: string, _model?: string): number {
  if (!text) return 0;
  return Math.ceil(text.length / DEFAULT_CHARS_PER_TOKEN);
}

export function pruneLinesFromTop(
  prompt: string,
  maxTokens: number,
  modelName: string,
): string {
  const lines = prompt.split("\n");
  const lineTokens = lines.map((line) => countTokens(line, modelName));
  let totalTokens = lineTokens.reduce((sum, tokens) => sum + tokens, 0);
  let start = 0;
  const currentLines = lines.length;

  totalTokens += Math.max(0, currentLines - 1);

  while (totalTokens > maxTokens && start < currentLines) {
    totalTokens -= lineTokens[start];
    if (currentLines - start > 1) {
      totalTokens--;
    }
    start++;
  }

  return lines.slice(start).join("\n");
}

export function pruneLinesFromBottom(
  prompt: string,
  maxTokens: number,
  modelName: string,
): string {
  const lines = prompt.split("\n");
  const lineTokens = lines.map((line) => countTokens(line, modelName));
  let totalTokens = lineTokens.reduce((sum, tokens) => sum + tokens, 0);
  let end = lines.length;

  totalTokens += Math.max(0, end - 1);

  while (totalTokens > maxTokens && end > 0) {
    end--;
    totalTokens -= lineTokens[end];
    if (end > 0) {
      totalTokens--;
    }
  }

  return lines.slice(0, end).join("\n");
}

export function pruneStringFromBottom(
  _modelName: string,
  maxTokens: number,
  prompt: string,
): string {
  const totalTokens = countTokens(prompt);
  if (totalTokens <= maxTokens) {
    return prompt;
  }
  // Simple approximation: truncate from bottom
  const charLimit = maxTokens * DEFAULT_CHARS_PER_TOKEN;
  return prompt.slice(0, charLimit);
}

export function pruneStringFromTop(
  _modelName: string,
  maxTokens: number,
  prompt: string,
): string {
  const totalTokens = countTokens(prompt);
  if (totalTokens <= maxTokens) {
    return prompt;
  }
  // Simple approximation: truncate from top
  const charLimit = maxTokens * DEFAULT_CHARS_PER_TOKEN;
  return prompt.slice(prompt.length - charLimit);
}

export function getTokenCountingBufferSafety(contextLength: number): number {
  return Math.min(1000, contextLength * 0.02);
}

export const DEFAULT_MAX_TOKENS = 4096;
