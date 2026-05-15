import { ILLM } from "../llm/types";
import { IDE } from "../ide/types";
import { DEFAULT_AUTOCOMPLETE_OPTS, TabAutocompleteOptions } from "../types";

import { shouldCompleteMultiline } from "./classification/shouldCompleteMultiline";
import { ContextRetrievalService } from "./context/ContextRetrievalService";

import { BracketMatchingService } from "./filtering/BracketMatchingService";
import { CompletionStreamer } from "./generation/CompletionStreamer";
import { postprocessCompletion } from "./postprocessing/index";
import { shouldPrefilter } from "./prefiltering/index";
import { getAllSnippetsWithoutRace } from "./snippets/index";
import { renderPromptWithTokenLimit } from "./templating/index";
import { AutocompleteDebouncer } from "./util/AutocompleteDebouncer";
import AutocompleteLruCache from "./util/AutocompleteLruCache";
import { HelperVars } from "./util/HelperVars";
import { AutocompleteInput, AutocompleteOutcome } from "./util/types";

// Errors that can be expected on occasion even during normal functioning should not be shown.
// Not worth disrupting the user to tell them that a single autocomplete request didn't go through
const ERRORS_TO_IGNORE = [
  // From Ollama
  "unexpected server status",
  "operation was aborted",
];

export class CompletionProvider {
  private autocompleteCache: AutocompleteLruCache;
  public errorsShown: Set<string> = new Set();
  private bracketMatchingService = new BracketMatchingService();
  private debouncer = new AutocompleteDebouncer();
  private completionStreamer: CompletionStreamer;
  private contextRetrievalService: ContextRetrievalService;
  private abortControllers = new Map<string, AbortController>();

  constructor(
    private readonly autocompleteOptions: TabAutocompleteOptions,
    private readonly ide: IDE,
    private readonly getLlm: () => Promise<ILLM | undefined>,
    private readonly _onError: (e: any) => void,
  ) {
    this.completionStreamer = new CompletionStreamer(this.onError.bind(this));
    this.contextRetrievalService = new ContextRetrievalService(this.ide);
    this.autocompleteCache = new AutocompleteLruCache();
  }

  private onError(e: any) {
    if (
      ERRORS_TO_IGNORE.some((err) =>
        typeof e === "string" ? e.includes(err) : e?.message?.includes(err),
      )
    ) {
      return;
    }

    console.warn("Error generating autocompletion: ", e);
    if (!this.errorsShown.has(e.message)) {
      this.errorsShown.add(e.message);
      this._onError(e);
    }
  }

  public cancel() {
    // Cancel all active abort controllers
    for (const [, controller] of this.abortControllers) {
      controller.abort();
    }
    this.abortControllers.clear();
  }

  public accept(completionId: string, completion: string, filepath: string) {
    this.bracketMatchingService.handleAcceptedCompletion(
      completion,
      filepath,
    );
  }

  public markDisplayed(_completionId: string, _outcome: AutocompleteOutcome) {
    // No-op: simplified from original which tracked display for logging
  }

  private getAutocompleteOptions(llm: ILLM): TabAutocompleteOptions {
    const options = {
      ...DEFAULT_AUTOCOMPLETE_OPTS,
      ...this.autocompleteOptions,
      ...llm.autocompleteOptions,
    };

    return options;
  }

  public async provideInlineCompletionItems(
    input: AutocompleteInput,
    token: AbortSignal | undefined,
    force?: boolean,
  ): Promise<AutocompleteOutcome | undefined> {
    try {
      // Create abort signal if not given
      if (!token) {
        const controller = new AbortController();
        this.abortControllers.set(input.completionId, controller);
        token = controller.signal;
      }
      const startTime = Date.now();

      const llm = await this.getLlm();

      if (!llm) {
        return undefined;
      }

      if (llm.model === undefined && llm.completionOptions?.model !== undefined) {
        llm.model = llm.completionOptions.model;
      }

      // Set temperature (but don't override)
      if (llm.completionOptions.temperature === undefined) {
        llm.completionOptions.temperature = 0.01;
      }

      const options = this.getAutocompleteOptions(llm);

      // Debounce
      if (!force) {
        if (
          await this.debouncer.delayAndShouldDebounce(options.debounceDelay)
        ) {
          return undefined;
        }
      }

      if (llm.promptTemplates?.autocomplete) {
        options.template = llm.promptTemplates.autocomplete as string;
      }

      const helper = await HelperVars.create(
        input,
        options,
        llm.model,
        this.ide,
      );

      if (await shouldPrefilter(helper, this.ide)) {
        return undefined;
      }

      const [snippetPayload, workspaceDirs] = await Promise.all([
        getAllSnippetsWithoutRace({
          helper,
          ide: this.ide,
          contextRetrievalService: this.contextRetrievalService,
        }),
        this.ide.getWorkspaceDirs(),
      ]);

      const { prompt, prefix, suffix, completionOptions } =
        renderPromptWithTokenLimit({
          snippetPayload,
          workspaceDirs,
          helper,
          llm,
        });

      // Completion
      let completion: string | undefined = "";
      const cache = this.autocompleteCache;
      const cachedCompletion = helper.options.useCache
        ? await cache.get(helper.prunedPrefix)
        : undefined;
      let cacheHit = false;
      if (cachedCompletion) {
        cacheHit = true;
        completion = cachedCompletion;
      } else {
        const multiline =
          !helper.options.transform || shouldCompleteMultiline(helper);

        const completionStream =
          this.completionStreamer.streamCompletionWithFilters(
            token,
            llm,
            prefix,
            suffix,
            prompt,
            multiline,
            completionOptions,
            helper,
          );

        for await (const update of completionStream) {
          completion += update;
        }

        // Don't postprocess if aborted
        if (token.aborted) {
          return undefined;
        }

        const processedCompletion = helper.options.transform
          ? postprocessCompletion({
              completion,
              prefix: helper.prunedPrefix,
              suffix: helper.prunedSuffix,
              llm,
            })
          : completion;

        completion = processedCompletion;
      }

      if (!completion) {
        return undefined;
      }

      const outcome: AutocompleteOutcome = {
        time: Date.now() - startTime,
        completion,
        prefix,
        suffix,
        prompt,
        modelProvider: llm.providerName,
        modelName: llm.model,
        completionOptions,
        cacheHit,
        filepath: helper.filepath,
        numLines: completion.split("\n").length,
        completionId: helper.input.completionId,
        timestamp: new Date().toISOString(),
        ...helper.options,
      };

      if (!outcome.cacheHit && helper.options.useCache) {
        void cache
          .put(outcome.prefix, outcome.completion)
          .catch((e) => console.warn(`Failed to save to cache: ${e.message}`));
      }

      return outcome;
    } catch (e: any) {
      this.onError(e);
    } finally {
      this.abortControllers.delete(input.completionId);
    }
  }

  public async dispose() {
    if (this.autocompleteCache) {
      await this.autocompleteCache.close();
    }
  }
}
