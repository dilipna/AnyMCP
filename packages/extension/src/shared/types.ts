// Shared shapes: persisted storage and what the side panel renders.

import type { ApprovalRequest, Locator, RunRecord, ToolDefinition } from "anymcp-protocol";
import type { PickMode } from "../content/recorder";
import type { DraftOutput, DraftQueryPart, DraftSignal } from "./draft";

export type ToolStatus = "draft" | "tested" | "enabled" | "disabled" | "superseded";

export interface StoredToolVersion {
  definition: ToolDefinition;
  definitionHash: string;
  status: ToolStatus;
  /** Hash of the definition at the last PASSING test. Enabling requires testedHash === definitionHash. */
  testedHash: string | null;
  testedAt: string | null;
  createdAt: string;
  source: "recorded" | "sample" | "edited";
}

export interface Settings {
  /** Keep tool outputs in local run history. Off by default. */
  keepResults: boolean;
  /** On a failure, capture an explicit, redacted outline of visible controls for developer diagnostics. Off by default. */
  captureDiagnostics: boolean;
}

export const DEFAULT_SETTINGS: Settings = { keepResults: false, captureDiagnostics: false };

export interface Pairing {
  bridgeUrl: string;
  secret: string;
  pairedAt: string;
}

export type ConnState = "unpaired" | "connecting" | "connected" | "disconnected" | "error";

export interface ConnView {
  state: ConnState;
  bridgeUrl: string;
  paired: boolean;
  error: string | null;
  bridgeVersion: string | null;
  clientName: string | null;
  lastCallAt: string | null;
}

export interface ToolVersionView {
  version: number;
  status: ToolStatus;
  /** True if the current definition has passed a test. */
  tested: boolean;
  createdAt: string;
}

export interface ToolRow {
  id: string;
  title: string;
  kind: "read" | "write";
  origins: string[];
  /** Latest version (the one shown / edited). */
  latest: ToolVersionView;
  enabledVersion: number | null;
  versions: ToolVersionView[];
}

// ---- recording ----
export interface RecordedStepView {
  seq: number;
  kind: "input" | "click" | "press";
  label: string;
  locator: Locator;
  quality: "semantic" | "testid" | "container" | "fragile" | "ambiguous";
  /** Shown to the user while they choose parameters. Held in memory only; never written to storage. */
  example?: string;
  effect?: "ui" | "navigate" | "commit";
  viaEnter?: boolean;
  /** For input steps: the kind of control that was set. Absent = a text box. */
  control?: "text" | "select" | "checkbox" | "radio";
  /** The choices of a recorded dropdown, or the sibling choices of a clicked option/menu item (labels only). */
  options?: string[];
}

/** A value or table the user picked on the page. `preview` is shown to the user and never stored. */
export interface PickedOutputView extends DraftOutput {
  quality: "semantic" | "testid" | "container" | "fragile" | "ambiguous";
  preview: string;
}

/** A page element the user marked as meaning success / empty / error / expired-session. */
export interface PickedSignalView extends DraftSignal {
  quality: "semantic" | "testid" | "container" | "fragile" | "ambiguous";
  preview: string;
}

export interface RecordingView {
  id: string;
  tabId: number;
  origin: string;
  entryPath: string;
  /** Query string of the start page, already stripped of credential values. Memory only, like the rest. */
  entryQuery: DraftQueryPart[];
  startedAt: string;
  status: "recording" | "paused_off_origin" | "stopped";
  steps: RecordedStepView[];
  skippedSensitive: number;
  outputs: PickedOutputView[];
  signals: PickedSignalView[];
  pick: PickMode;
  notice: string | null;
}

export interface TestOutcomeView {
  toolId: string;
  version: number;
  at: string;
  record: RunRecord;
}

/**
 * What AnyMCP knows about the active tab. Chrome hides the address of tabs on sites the extension may not access,
 * so "hidden" means: not allowed (or a browser page). AnyMCP never asks for broader access to find out.
 */
export type HereView =
  | { kind: "site"; tabId: number; origin: string; allowed: boolean; anymcpTab: boolean; /** Instant is on for this tab. */ instant: boolean; /** Why Instant cannot be turned on here (a page closed to extensions). */ closed: string | null }
  | { kind: "hidden" }
  | { kind: "other" };

/** One tab the person opened up to their AI app with Instant mode. */
/**
 * What the AI app may do on one Instant site, chosen by the person in the panel:
 * - "read": read and scroll the page only; clicks, typing, choices, keys and opening pages are refused;
 * - "ask_risky" (the default): actions run, and those that look like buying, sending, deleting, saving or submitting ask first;
 * - "ask_all": every click, typing, choice, key and page change asks first.
 */
export type InstantMode = "read" | "ask_risky" | "ask_all";
export const INSTANT_MODES: readonly InstantMode[] = ["read", "ask_risky", "ask_all"];

/** A level the person chose for a site, remembered on this computer so Instant starts at it next time. Only levels
 * other than the default are kept; choosing the default again (or Forget in Settings) removes the entry. */
export interface RememberedLevel {
  origin: string;
  mode: Exclude<InstantMode, "ask_risky">;
  setAt: string;
}

export interface InstantSessionView {
  tabId: number;
  origin: string;
  title: string;
  startedAt: string;
  mode: InstantMode;
  /** What the AI app last did there (page text may appear in it; session storage only, gone when Chrome restarts). */
  lastAction: { at: string; text: string } | null;
}

export interface InstantView {
  sessions: InstantSessionView[];
  /** The Instant tool running now, if any. */
  busy: { tool: string; origin: string | null } | null;
  /** The connected bridge knows the Instant tools (0.2.0+). Null when not connected. */
  bridgeSupports: boolean | null;
  /** Why the last attempt from the page's right-click menu did not work. */
  notice: string | null;
  /** Levels remembered per site (local storage), newest first. */
  remembered: RememberedLevel[];
}

export interface PanelState {
  version: string;
  isTestBuild: boolean;
  conn: ConnView;
  tools: ToolRow[];
  grants: { origin: string; grantedAt: string }[];
  runs: RunRecord[];
  active: { executionId: string; toolTitle: string; trigger: "mcp" | "test"; commitStarted: boolean } | null;
  approval: ApprovalRequest | null;
  settings: Settings;
  recording: RecordingView | null;
  lastTest: TestOutcomeView | null;
  /** The tab the person is looking at, as far as Chrome lets AnyMCP see it. */
  here: HereView;
  instant: InstantView;
}
