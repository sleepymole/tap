// Anthropic Claude provider — uses non-FIM holeFiller template via Messages API

import { streamSse } from "../stream";
import { ChatMessage, CompletionOptions, LLMOptions } from "../types";
import { BaseLLM } from "../BaseLLM";

class Anthropic extends BaseLLM {
  static providerName = "anthropic";
  static defaultOptions: Partial<LLMOptions> = {
    apiBase: "https://api.anthropic.com/v1/",
  };

  constructor(options: LLMOptions) {
    super(options);
  }

  supportsFim(): boolean {
    return false; // Anthropic has no native FIM
  }

  private _getHeaders(): Record<string, string> {
    return {
      "Content-Type": "application/json",
      "x-api-key": this.apiKey ?? "",
      "anthropic-version": "2023-06-01",
      "anthropic-dangerous-direct-browser-access": "true",
    };
  }

  protected async *_streamComplete(
    prompt: string,
    signal: AbortSignal,
    options: CompletionOptions,
  ): AsyncGenerator<string> {
    const body = {
      model: options.model,
      max_tokens: options.maxTokens ?? 256,
      messages: [{ role: "user" as const, content: prompt }],
      temperature: options.temperature ?? 0.01,
      top_p: options.topP,
      stop_sequences: options.stop,
      stream: true,
    };

    const response = await this.fetch(new URL("messages", this.apiBase), {
      method: "POST",
      headers: this._getHeaders(),
      body: JSON.stringify(body),
      signal,
    });

    for await (const event of streamSse(response)) {
      if (event.type === "content_block_delta") {
        const text = event.delta?.text;
        if (text) {
          yield text;
        }
      }
    }
  }
}

export default Anthropic;
