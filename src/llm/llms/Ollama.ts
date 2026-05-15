import { streamResponse } from "../stream";
import { ChatMessage, CompletionOptions, LLMOptions } from "../types";
import { BaseLLM } from "../BaseLLM";

interface OllamaRawResponse {
  response?: string;
  error?: string;
  done?: boolean;
}

class Ollama extends BaseLLM {
  static providerName = "ollama";
  static defaultOptions: Partial<LLMOptions> = {
    apiBase: "http://localhost:11434/",
    model: "codellama:7b",
  };

  private fimSupported: boolean = false;
  private modelInfoPromise: Promise<void> | undefined;
  private explicitContextLength: boolean;

  constructor(options: LLMOptions) {
    super(options);
    this.explicitContextLength = options.contextLength !== undefined;
  }

  private ensureModelInfo(): Promise<void> {
    if (this.modelInfoPromise) return this.modelInfoPromise;
    if (this.model === "AUTODETECT") return Promise.resolve();

    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (this.apiKey) headers.Authorization = `Bearer ${this.apiKey}`;

    this.modelInfoPromise = this.fetch(this.getEndpoint("api/show"), {
      method: "POST",
      headers,
      body: JSON.stringify({ name: this.model }),
    })
      .then(async (response) => {
        if (response?.status !== 200) return;
        const body = await response.json();
        if (body.parameters) {
          for (const line of body.parameters.split("\n")) {
            const parts = line.match(/^(\S+)\s+((?:".*")|\S+)$/);
            if (!parts || parts.length < 2) continue;
            if (parts[1] === "num_ctx" && !this.explicitContextLength) {
              this._contextLength = Number.parseInt(parts[2]);
            }
          }
        }
        this.fimSupported = !!body?.template?.includes(".Suffix");
      })
      .catch(() => {});

    return this.modelInfoPromise;
  }

  get contextLength() {
    return this._contextLength ?? 8192;
  }

  private getEndpoint(endpoint: string): URL {
    let base = this.apiBase;
    if (process.env.IS_BINARY) {
      base = base?.replace("localhost", "127.0.0.1");
    }
    return new URL(endpoint, base);
  }

  private _getModelFileParams(options: CompletionOptions) {
    return {
      temperature: options.temperature,
      top_p: options.topP,
      top_k: options.topK,
      num_predict: options.maxTokens,
      stop: options.stop,
      num_ctx: this.contextLength,
      mirostat: options.mirostat,
      num_thread: options.numThreads,
      use_mmap: options.useMmap,
      min_p: options.minP,
      num_gpu: options.numGpu,
    };
  }

  supportsFim(): boolean {
    return this.fimSupported;
  }

  protected async *_streamComplete(
    prompt: string,
    signal: AbortSignal,
    options: CompletionOptions,
  ): AsyncGenerator<string> {
    await this.ensureModelInfo();
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (this.apiKey) headers.Authorization = `Bearer ${this.apiKey}`;

    const response = await this.fetch(this.getEndpoint("api/generate"), {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: this.model,
        prompt,
        raw: options.raw,
        options: this._getModelFileParams(options),
        keep_alive: options.keepAlive ?? 60 * 30,
        stream: true,
      }),
      signal,
    });

    let buffer = "";
    for await (const value of streamResponse(response)) {
      buffer += value;
      const chunks = buffer.split("\n");
      buffer = chunks.pop() ?? "";

      for (const chunk of chunks) {
        if (chunk.trim() === "") continue;
        try {
          const j = JSON.parse(chunk) as OllamaRawResponse;
          if ("error" in j && j.error) throw new Error(j.error);
          if (j.response) yield j.response;
        } catch (e) {
          throw new Error(`Error parsing Ollama response: ${e} ${chunk}`);
        }
      }
    }
  }

  protected async *_streamFim(
    prefix: string,
    suffix: string,
    signal: AbortSignal,
    options: CompletionOptions,
  ): AsyncGenerator<string> {
    await this.ensureModelInfo();
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (this.apiKey) headers.Authorization = `Bearer ${this.apiKey}`;

    const response = await this.fetch(this.getEndpoint("api/generate"), {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: this.model,
        prompt: prefix,
        suffix,
        raw: options.raw,
        options: this._getModelFileParams(options),
        keep_alive: options.keepAlive ?? 60 * 30,
        stream: true,
      }),
      signal,
    });

    let buffer = "";
    for await (const value of streamResponse(response)) {
      buffer += value;
      const chunks = buffer.split("\n");
      buffer = chunks.pop() ?? "";

      for (const chunk of chunks) {
        if (chunk.trim() === "") continue;
        try {
          const j = JSON.parse(chunk);
          if ("response" in j) yield j.response;
          else if ("error" in j) throw new Error(j.error);
        } catch (e) {
          throw new Error(`Error parsing Ollama response: ${e} ${chunk}`);
        }
      }
    }
  }
}

export default Ollama;
