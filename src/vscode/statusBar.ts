import * as vscode from "vscode";

export enum StatusBarStatus {
  Disabled,
  Enabled,
}

let statusBarStatus: StatusBarStatus | undefined = undefined;
let statusBarItem: vscode.StatusBarItem | undefined = undefined;
let configListenerRegistered = false;

const STATUS_BAR_TEXT: Record<StatusBarStatus, string> = {
  [StatusBarStatus.Disabled]: "$(circle-slash) Tap",
  [StatusBarStatus.Enabled]: "$(check) Tap",
};

function statusBarItemTooltip(status: StatusBarStatus | undefined): string {
  switch (status) {
    case StatusBarStatus.Disabled:
      return "Tap autocomplete is disabled — click to enable";
    case StatusBarStatus.Enabled:
      return "Tap autocomplete is enabled — click to disable";
    default:
      return "Click to toggle Tap autocomplete";
  }
}

export function setupStatusBar(
  status: StatusBarStatus,
  loading?: boolean,
): void {
  if (!statusBarItem) {
    statusBarItem = vscode.window.createStatusBarItem(
      vscode.StatusBarAlignment.Right,
    );
    statusBarItem.command = "tap.toggleAutocomplete";
  }

  if (loading) {
    statusBarItem.text = "$(loading~spin) Tap";
  } else {
    statusBarItem.text = STATUS_BAR_TEXT[status] ?? "Tap";
  }

  statusBarItem.tooltip = statusBarItemTooltip(status ?? statusBarStatus);
  statusBarItem.show();

  if (status !== undefined) {
    statusBarStatus = status;
  }

  // Register config listener once
  if (!configListenerRegistered) {
    configListenerRegistered = true;
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration("tap.enabled")) {
        const enabled = vscode.workspace
          .getConfiguration("tap")
          .get<boolean>("enabled", true);
        setupStatusBar(enabled ? StatusBarStatus.Enabled : StatusBarStatus.Disabled);
      }
    });
  }
}

export function getStatusBarStatus(): StatusBarStatus | undefined {
  return statusBarStatus;
}

export function stopStatusBarLoading(): void {
  if (statusBarStatus !== undefined) {
    setupStatusBar(statusBarStatus);
  }
}

export function toggleAutocomplete(): void {
  const config = vscode.workspace.getConfiguration("tap");
  const current = config.get<boolean>("enabled", true);
  config.update("enabled", !current, vscode.ConfigurationTarget.Global);
}
