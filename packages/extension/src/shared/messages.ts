// Messages between the service worker, content scripts and the side panel.

import type { Condition, Locator, NamedCondition, Step, ToolDefinition } from "anymcp-protocol";
import type { Binding, CommitAction, StepResult, Watch } from "../content/engine";
import type { ActResult, CheckResult, InstantAction, PageSnapshot } from "../content/instant";

// ---- service worker -> content script ----
export type ToContent =
  | { kind: "ping" }
  | { kind: "begin"; runId: string; args: Record<string, unknown>; origins: string[]; title: string }
  | { kind: "end" }
  | { kind: "eval"; list: NamedCondition[] }
  | { kind: "step"; step: Step; watch: Watch; timeoutMs: number; /** before this action: note what these read now (armChange) */ arm?: Locator[] }
  | { kind: "terminal"; watch: Watch }
  | { kind: "prepare-commit"; target: string; fields: { id: string; locator: Locator }[]; action: CommitAction }
  | { kind: "peek"; target: string; fields: { id: string; locator: Locator }[] }
  | { kind: "commit"; target: string; fields: { id: string; locator: Locator }[]; expected: Binding; action: CommitAction }
  | { kind: "outline" }
  | { kind: "record.start"; origin: string }
  | { kind: "record.stop" }
  | { kind: "record.pick"; mode: "text" | "table" | "list" | "success" | null }
  // ---- Instant mode (content/instant.ts) ----
  | { kind: "instant.banner"; show: boolean; origin: string; readOnly?: boolean }
  | { kind: "instant.read"; origin: string; find?: string; part?: number; did?: string; settleMs?: number }
  | { kind: "instant.check"; origin: string; action: InstantAction }
  | { kind: "instant.act"; origin: string; action: InstantAction; expected: string | null }
  | { kind: "instant.scroll"; direction: "down" | "up" | "top" | "bottom" }
  | { kind: "instant.wait"; text: string; timeoutMs: number };

export type FromContent =
  | { kind: "content.stop"; runId: string }
  /** The person pressed Stop on the Instant banner in this tab. */
  | { kind: "instant.stop" }
  | { kind: "record.event"; event: unknown }
  | { kind: "record.pick.done"; pick: unknown }
  | { kind: "record.stop-requested" };

export interface PingResult {
  runId: string | null;
  url: string;
  readyState: DocumentReadyState;
  recording: boolean;
}

export type TerminalHit = { terminal: "session_expired" | "failure" | "empty"; id: string };

export type ContentReply =
  | PingResult
  | StepResult
  | { results: { id: string; passed: boolean; detail?: string }[] }
  | { terminal: TerminalHit | null }
  | { outline: string[] }
  | { ok: true }
  | PageSnapshot
  | ActResult
  | CheckResult
  | { did: string }
  | { found: boolean };

export type { ActResult, CheckResult, InstantAction, PageSnapshot };

export type { Condition, ToolDefinition };
