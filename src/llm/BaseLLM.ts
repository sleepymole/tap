// Stripped-down BaseLLM for Tap autocomplete only

import { countTokens } from "./countTokens";
import {
  ChatMessage,
  CompletionOptions,
  ILLM,
  LLMOptions,
  PromptTemplate,
} from "./types";

const DEFAULT_CONTEXT_LENGTH = 8192;
const DEFAULT_MAX_TOKENS = 256;

export abstract class BaseLLM implements ILLM {
  static providerName: string;
  static defaultOptions: Partial<LLMOptions> | undefined = undefined;

  get providerName(): string {
    return (this.constructor as typeof BaseLLM).providerName;
  }

  get underlyingProviderName(): string {
    return this.providerName;
  }

  uniqueId: string;
  model: string;
  title?: string;
  _contextLength: number | undefined;
  maxStopWords?: number;
  completionOptions: CompletionOptions;
  requestOptions?: { headers?: Record<string, string>; extraBodyProperties?: Record<string, any> };
  promptTemplates?: Record<string, PromptTemplate>;
  templateMessages?: (messages: ChatMessage[]) => string;
  apiKey?: string;
  apiBase?: string;
  apiVersion?: string;
  apiType?: string;
  deployment?: string;
  useLegacyCompletionsEndpoint?: boolean;
  autocompleteOptions?: Record<string, any>;

  constructor(options: LLMOptions) {
    const defaults = (this.constructor as typeof BaseLLM).defaultOptions ?? {};
    const merged = { ...defaults, ...options };

    this.model = merged.model || "gpt-4";
    this.title = merged.title ?? this.providerName;
    this.uniqueId = merged.uniqueId ?? "0";
    this._contextLength = merged.contextLength;
    this.completionOptions = {
      ...merged.completionOptions,
      model: this.model,
      maxTokens: merged.completionOptions?.maxTokens ?? DEFAULT_MAX_TOKENS,
    };
    this.requestOptions = merged.requestOptions;
    this.promptTemplates = merged.promptTemplates;
    this.templateMessages = merged.templateMessages;
    this.apiKey = merged.apiKey;
    this.apiBase = merged.apiBase;
    this.apiVersion = merged.apiVersion;
    this.apiType = merged.apiType;
    this.deployment = merged.deployment;
    this.useLegacyCompletionsEndpoint = merged.useLegacyCompletionsEndpoint;
    this.autocompleteOptions = merged.autocompleteOptions;

    if (this.apiBase && !this.apiBase.endsWith("/")) {
      this.apiBase = `${this.apiBase}/`;
    }
  }

  get contextLength(): number {
    return this._contextLength ?? DEFAULT_CONTEXT_LENGTH;
  }

  supportsFim(): boolean {
    return false;
  }

  supportsCompletions(): boolean {
    return true;
  }

  // Fetch with retry
  async fetch(url: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    const maxRetries = 3;
    let lastError: Error | undefined;

    for (let attempt = 0; attempt < maxRetries; attempt++) {
      try {
        const resp = await fetch(url as any, {
          ...init,
          headers: {
            ...init?.headers,
            ...this.requestOptions?.headers,
          },
        });

        if (!resp.ok && resp.status !== 499) {
          const text = await resp.text();
          throw new Error(
            `HTTP ${resp.status} ${resp.statusText} from ${resp.url}\n\n${text}`,
          );
        }

        return resp;
      } catch (e: any) {
        lastError = e;
        if (e.name === "AbortError") throw e;
        if (attempt < maxRetries - 1) {
          await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
        }
      }
    }
    throw lastError;
  }

  // --- Public API ---

  async *streamFim(
    prefix: string,
    suffix: string,
    signal: AbortSignal,
    options: Partial<CompletionOptions> = {},
  ): AsyncGenerator<string> {
    const completionOptions = this._mergeOptions(options);
    for await (const chunk of this._streamFim(
      prefix,
      suffix,
      signal,
      completionOptions,
    )) {
      yield chunk;
    }
  }

  async *streamComplete(
    prompt: string,
    signal: AbortSignal,
    options: Partial<CompletionOptions> = {},
  ): AsyncGenerator<string> {
    const completionOptions = this._mergeOptions(options);
    if (!options.raw && this.templateMessages) {
      prompt = this.templateMessages([{ role: "user", content: prompt }]);
    }
    for await (const chunk of this._streamComplete(
      prompt,
      signal,
      completionOptions,
    )) {
      yield chunk;
    }
  }

  async complete(
    prompt: string,
    signal: AbortSignal,
    options: Partial<CompletionOptions> = {},
  ): Promise<string> {
    let completion = "";
    for await (const chunk of this.streamComplete(prompt, signal, options)) {
      completion += chunk;
    }
    return completion;
  }

  countTokens(text: string): number {
    return countTokens(text, this.model);
  }

  // --- Protected methods for subclasses ---

  protected _mergeOptions(
    options: Partial<CompletionOptions>,
  ): CompletionOptions {
    return { ...this.completionOptions, ...options };
  }

  protected async *_streamFim(
    prefix: string,
    suffix: string,
    signal: AbortSignal,
    options: CompletionOptions,
  ): AsyncGenerator<string> {
    throw new Error("Not implemented");
  }

  protected async *_streamComplete(
    prompt: string,
    signal: AbortSignal,
    options: CompletionOptions,
  ): AsyncGenerator<string> {
    throw new Error("Not implemented");
  }

  protected async *_streamChat(
    messages: ChatMessage[],
    signal: AbortSignal,
    options: CompletionOptions,
  ): AsyncGenerator<ChatMessage> {
    if (!this.templateMessages) {
      throw new Error(
        "You must either implement templateMessages or _streamChat",
      );
    }
    for await (const chunk of this._streamComplete(
      this.templateMessages(messages),
      signal,
      options,
    )) {
      yield { role: "assistant", content: chunk };
    }
  }

  protected async _complete(
    prompt: string,
    signal: AbortSignal,
    options: CompletionOptions,
  ): Promise<string> {
    let completion = "";
    for await (const chunk of this._streamComplete(prompt, signal, options)) {
      completion += chunk;
    }
    return completion;
  }
}
