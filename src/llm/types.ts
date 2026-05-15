// LLM types for Tap autocomplete

export interface CompletionOptions {
  model: string;
  temperature?: number;
  topP?: number;
  topK?: number;
  minP?: number;
  presencePenalty?: number;
  frequencyPenalty?: number;
  mirostat?: number;
  stop?: string[];
  maxTokens?: number;
  numThreads?: number;
  useMmap?: boolean;
  keepAlive?: number;
  numGpu?: number;
  raw?: boolean;
  stream?: boolean;
}

export type PromptTemplate = string | PromptTemplateFunction;
export type PromptTemplateFunction = (
  history: ChatMessage[],
  otherData: Record<string, string>,
) => string | ChatMessage[];

export interface LLMOptions {
  model: string;
  title?: string;
  uniqueId?: string;
  systemMessage?: string;
  contextLength?: number;
  maxStopWords?: number;
  completionOptions?: CompletionOptions;
  requestOptions?: RequestOptions;
  promptTemplates?: Record<string, PromptTemplate>;
  templateMessages?: (messages: ChatMessage[]) => string;
  apiKey?: string;
  apiBase?: string;
  apiVersion?: string;
  apiType?: string;
  deployment?: string;
  useLegacyCompletionsEndpoint?: boolean;
  embeddingId?: string;
  maxEmbeddingChunkSize?: number;
  maxEmbeddingBatchSize?: number;
  // Autocomplete-specific options
  autocompleteOptions?: Record<string, any>;
}

export interface RequestOptions {
  headers?: Record<string, string>;
  extraBodyProperties?: Record<string, any>;
}

export type ChatMessageRole = "user" | "assistant" | "system" | "tool";

export interface MessagePart {
  type: "text" | "imageUrl";
  text?: string;
  imageUrl?: { url: string };
}

export type MessageContent = string | MessagePart[];

export interface UserChatMessage {
  role: "user";
  content: MessageContent;
}

export interface AssistantChatMessage {
  role: "assistant";
  content: MessageContent;
}

export interface SystemChatMessage {
  role: "system";
  content: string;
}

export interface ToolResultChatMessage {
  role: "tool";
  content: string;
  toolCallId: string;
}

export type ChatMessage =
  | UserChatMessage
  | AssistantChatMessage
  | SystemChatMessage
  | ToolResultChatMessage;

export interface ILLM extends LLMOptions {
  providerName: string;
  model: string;
  contextLength: number;
  completionOptions: CompletionOptions;

  complete(
    prompt: string,
    signal: AbortSignal,
    options?: Partial<CompletionOptions>,
  ): Promise<string>;
  streamComplete(
    prompt: string,
    signal: AbortSignal,
    options?: Partial<CompletionOptions>,
  ): AsyncGenerator<string>;
  streamFim(
    prefix: string,
    suffix: string,
    signal: AbortSignal,
    options?: Partial<CompletionOptions>,
  ): AsyncGenerator<string>;
  countTokens(text: string): number;
  supportsFim(): boolean;
}
