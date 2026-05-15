import { streamSse } from "../stream";
import { ChatMessage, CompletionOptions, LLMOptions } from "../types";
import { BaseLLM } from "../BaseLLM";

class OpenAI extends BaseLLM {
  static providerName = "openai";
  static defaultOptions: Partial<LLMOptions> = {
    apiBase: "https://api.openai.com/v1/",
  };

  constructor(options: LLMOptions) {
    super(options);
    this.apiVersion = options.apiVersion ?? "2023-07-01-preview";
  }

  protected _getHeaders(): Record<string, string> {
    return {
      "Content-Type": "application/json",
      ...(this.apiKey && { Authorization: `Bearer ${this.apiKey}` }),
      "api-key": this.apiKey ?? "",
    };
  }

  protected _getEndpoint(
    endpoint: "chat/completions" | "completions" | "models" | "fim/completions",
  ): URL {
    if (!this.apiBase) {
      throw new Error("No API base URL provided.");
    }
    return new URL(endpoint, this.apiBase);
  }

  protected async *_streamComplete(
    prompt: string,
    signal: AbortSignal,
    options: CompletionOptions,
  ): AsyncGenerator<string> {
    if (this.useLegacyCompletionsEndpoint || options.raw) {
      yield* this._legacyStreamComplete(prompt, signal, options);
      return;
    }

    const messages: ChatMessage[] = [{ role: "user", content: prompt }];
    const body = this._buildChatBody(messages, options);

    const response = await this.fetch(this._getEndpoint("chat/completions"), {
      method: "POST",
      headers: this._getHeaders(),
      body: JSON.stringify(body),
      signal,
    });

    for await (const value of streamSse(response)) {
      const delta = value.choices?.[0]?.delta;
      if (delta?.content) {
        yield delta.content;
      }
    }
  }

  protected async *_legacyStreamComplete(
    prompt: string,
    signal: AbortSignal,
    options: CompletionOptions,
  ): AsyncGenerator<string> {
    const body: any = {
      model: options.model,
      prompt,
      max_tokens: options.maxTokens,
      temperature: options.temperature,
      top_p: options.topP,
      frequency_penalty: options.frequencyPenalty,
      presence_penalty: options.presencePenalty,
      stop: options.stop,
      stream: true,
    };

    const response = await this.fetch(this._getEndpoint("completions"), {
      method: "POST",
      headers: this._getHeaders(),
      body: JSON.stringify(body),
      signal,
    });

    for await (const value of streamSse(response)) {
      if (value.choices?.[0]?.text && value.finish_reason !== "eos") {
        yield value.choices[0].text;
      }
    }
  }

  protected async *_streamFim(
    prefix: string,
    suffix: string,
    signal: AbortSignal,
    options: CompletionOptions,
  ): AsyncGenerator<string> {
    const endpoint = this._getEndpoint("fim/completions");
    const resp = await this.fetch(endpoint, {
      method: "POST",
      body: JSON.stringify({
        model: options.model,
        prompt: prefix,
        suffix,
        max_tokens: options.maxTokens,
        temperature: options.temperature,
        top_p: options.topP,
        frequency_penalty: options.frequencyPenalty,
        presence_penalty: options.presencePenalty,
        stop: options.stop,
        stream: true,
      }),
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        Authorization: `Bearer ${this.apiKey}`,
      },
      signal,
    });
    for await (const chunk of streamSse(resp)) {
      yield chunk.choices[0].delta.content;
    }
  }

  private _buildChatBody(
    messages: ChatMessage[],
    options: CompletionOptions,
  ): any {
    return {
      model: options.model,
      messages: messages.map((m) => ({
        role: m.role,
        content: typeof m.content === "string" ? m.content : m.content,
      })),
      max_tokens: options.maxTokens,
      temperature: options.temperature,
      top_p: options.topP,
      frequency_penalty: options.frequencyPenalty,
      presence_penalty: options.presencePenalty,
      stop: options.stop,
      stream: true,
    };
  }
}

export default OpenAI;
