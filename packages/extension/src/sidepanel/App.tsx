import { useState } from "react";
import { call, usePanelState } from "./api";
import { ApprovalSheet } from "./screens/Approval";
import { Connect } from "./screens/Connect";
import { Record } from "./screens/Record";
import { Runs } from "./screens/Runs";
import { Settings } from "./screens/Settings";
import { Tools } from "./screens/Tools";
import { HereCard } from "./Here";
import { SetupChecklist } from "./Setup";
import { Loading, originLabel } from "./ui";

type View = "tools" | "record" | "runs" | "settings";
const TABS: { id: View; label: string }[] = [
  { id: "tools", label: "Tools" },
  { id: "record", label: "Teach" },
  { id: "runs", label: "Runs" },
  { id: "settings", label: "Settings" },
];

export function App() {
  const state = usePanelState();
  const [view, setView] = useState<View>("tools");
  const [selected, setSelected] = useState<string | null>(null);

  if (!state) {
    return (
      <div className="app">
        <header className="top"><span className="brand"><img src="icons/icon-32.png" alt="" />AnyMCP</span></header>
        <main><Loading /></main>
      </div>
    );
  }

  const c = state.conn;
  const connPill =
    c.state === "connected"
      ? { cls: "ok", text: "Bridge connected" }
      : c.state === "connecting"
        ? { cls: "warn", text: "Connecting to bridge…" }
        : c.state === "unpaired"
          ? { cls: "", text: "Bridge not paired" }
          : { cls: "bad", text: "Bridge offline" };
  const awaiting = !!state.approval;

  return (
    <div className="app">
      <div className="chrome">
      <header className="top">
        <span className="brand"><img src="icons/icon-32.png" alt="" />AnyMCP</span>
        <span className={`pill ${connPill.cls}`} title={c.error ?? undefined}>
          <span className="dot" aria-hidden="true" />
          {connPill.text}
        </span>
        <span className="spacer" />
        {/* Persistent automation indicator + immediate stop. Always visible while anything runs. */}
        <div aria-live="polite" role="status" className="row">
          {state.active && (
            <>
              <span className={`pill ${awaiting ? "warn" : "run"}`}>
                <span className="dot" aria-hidden="true" />
                {awaiting ? "Needs your approval" : `Running “${state.active.toolTitle}”`}
              </span>
              <button type="button" className="btn danger small" onClick={() => void call({ type: "run.stop" })}>
                Stop
              </button>
            </>
          )}
          {!state.active && state.instant.busy && (
            <>
              <span className={`pill ${awaiting ? "warn" : "run"}`}>
                <span className="dot" aria-hidden="true" />
                {awaiting ? "Needs your approval" : `AI using ${state.instant.busy.origin ? originLabel(state.instant.busy.origin) : "a site"}`}
              </span>
              <button type="button" className="btn danger small" onClick={() => void call({ type: "run.stop" })}>
                Stop
              </button>
            </>
          )}
          {!state.active && !state.instant.busy && state.recording?.status === "recording" && (
            <span className="pill run"><span className="dot" aria-hidden="true" />Recording</span>
          )}
        </div>
      </header>

      <nav className="nav" aria-label="AnyMCP sections">
        {TABS.map((t) => (
          <button key={t.id} type="button" aria-current={view === t.id ? "page" : undefined} onClick={() => { setView(t.id); if (t.id !== "tools") setSelected(null); }}>
            {t.label}
            {t.id === "runs" && awaiting ? " •" : ""}
          </button>
        ))}
      </nav>
      </div>

      <main>
        {state.approval && <ApprovalSheet req={state.approval} />}

        {view === "tools" && (
          <>
            {!c.paired && !selected && <Connect state={state} compact />}
            {c.paired && c.state !== "connected" && !selected && (
              <div className="banner warn" role="alert">
                <strong>Your AI assistant can’t reach AnyMCP right now</strong>
                <p>{c.error ?? "The bridge is not running."} AnyMCP keeps trying to reconnect.</p>
                <button type="button" className="btn small" onClick={() => void call({ type: "reconnect" })}>Reconnect now</button>
              </div>
            )}
            {!selected && <HereCard state={state} openTool={setSelected} goTeach={() => setView("record")} />}
            {!selected && <SetupChecklist state={state} nav={{ record: () => setView("record"), settings: () => setView("settings") }} />}
            <Tools state={state} selected={selected} setSelected={setSelected} goRecord={() => setView("record")} />
          </>
        )}
        {view === "record" && <Record state={state} onSaved={(id) => { setSelected(id); setView("tools"); }} />}
        {view === "runs" && <Runs state={state} />}
        {view === "settings" && <Settings state={state} />}
      </main>
    </div>
  );
}
