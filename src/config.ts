import * as vscode from "vscode";

import { ILLM, LLMOptions } from "./llm/types";
import { TabAutocompleteOptions, DEFAULT_AUTOCOMPLETE_OPTS } from "./types";

import OpenAI from "./llm/llms/OpenAI";
import Ollama from "./llm/llms/Ollama";
import Anthropic from "./llm/llms/Anthropic";

export interface TapConfig {
  llm: ILLM;
  options: TabAutocompleteOptions;
}

/**
 * Read the current VS Code configuration and construct the LLM + options.
 */
export function loadConfig(): TapConfig {
  const cfg = vscode.workspace.getConfiguration("tap");

  const provider = cfg.get<string>("provider", "ollama");
  const apiKey = cfg.get<string>("apiKey", "");
  const apiBase = cfg.get<string>("apiBase", "");
  const model = cfg.get<string>("model", "qwen2.5-coder:7b");
  const contextLength = cfg.get<number>("contextLength", 8192);

  const llmOptions: LLMOptions = {
    model,
    apiKey: apiKey || undefined,
    apiBase: apiBase || undefined,
    contextLength,
  };

  let llm: ILLM;

  switch (provider) {
    case "openai":
      llm = new OpenAI(
        apiBase
          ? { ...llmOptions, apiBase }
          : { ...llmOptions, apiBase: "https://api.openai.com/v1/" },
      );
      break;
    case "anthropic":
      llm = new Anthropic(
        apiBase
          ? { ...llmOptions, apiBase }
          : { ...llmOptions, apiBase: "https://api.anthropic.com/v1/" },
      );
      break;
    case "ollama":
    default:
      llm = new Ollama(
        apiBase
          ? { ...llmOptions, apiBase }
          : { ...llmOptions, apiBase: "http://localhost:11434/" },
      );
      break;
  }

  const options: TabAutocompleteOptions = {
    ...DEFAULT_AUTOCOMPLETE_OPTS,
    maxPromptTokens: cfg.get<number>("maxPromptTokens", 1024),
    debounceDelay: cfg.get<number>("debounceDelay", 350),
    template: cfg.get<string>("template", "") || undefined,
    disableInFiles: cfg.get<string[]>("disableInFiles", []),
    multilineCompletions: cfg.get<"always" | "never" | "auto">(
      "multilineCompletions",
      "auto",
    ),
    disable: !cfg.get<boolean>("enabled", true),
  };

  return { llm, options };
}
