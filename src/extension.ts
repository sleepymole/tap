import * as vscode from "vscode";

import { VsCodeIde } from "./ide/VsCodeIde";
import { loadConfig } from "./config";
import { TapCompletionProvider } from "./vscode/CompletionProvider";
import {
  setupStatusBar,
  StatusBarStatus,
  toggleAutocomplete,
  getStatusBarStatus,
} from "./vscode/statusBar";

let completionProvider: TapCompletionProvider | undefined = undefined;

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  // Create the IDE implementation
  const ide = new VsCodeIde();

  // Load initial config
  let { llm, options } = loadConfig();

  // Create the completion provider
  completionProvider = new TapCompletionProvider(
    ide,
    async () => {
      // Always read the current config to pick up live changes
      const config = loadConfig();
      return config.llm;
    },
    async () => {
      const config = loadConfig();
      return config.options;
    },
  );

  // Register the inline completion provider for all languages
  const inlineProvider = vscode.languages.registerInlineCompletionItemProvider(
    { pattern: "**" },
    completionProvider,
  );

  // Register toggle command
  const toggleCommand = vscode.commands.registerCommand(
    "tap.toggleAutocomplete",
    () => {
      toggleAutocomplete();
    },
  );

  // Register log outcome command (required by InlineCompletionItem command)
  const logOutcomeCommand = vscode.commands.registerCommand(
    "tap.logAutocompleteOutcome",
    (_completionId: string) => {
      // No-op for now — acceptance tracking happens internally
    },
  );

  // Setup status bar
  const enabled = vscode.workspace
    .getConfiguration("tap")
    .get<boolean>("enabled", true);
  setupStatusBar(enabled ? StatusBarStatus.Enabled : StatusBarStatus.Disabled);

  // Listen for config changes to refresh the LLM
  const configListener = vscode.workspace.onDidChangeConfiguration((event) => {
    if (event.affectsConfiguration("tap")) {
      const newConfig = loadConfig();
      llm = newConfig.llm;
      options = newConfig.options;
    }
  });

  // Push all disposables
  context.subscriptions.push(
    inlineProvider,
    toggleCommand,
    logOutcomeCommand,
    configListener,
  );
}

export async function deactivate(): Promise<void> {
  if (completionProvider) {
    await completionProvider.dispose();
    completionProvider = undefined;
  }
}
