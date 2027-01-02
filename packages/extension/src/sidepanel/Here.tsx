// "This site": Instant MCP for the tab the person is looking at (one click), what AnyMCP may do there, and the tools
// they taught for it. Built only from what Chrome reveals: a tab's address is visible to AnyMCP after the person clicks
// the AnyMCP toolbar icon (or its page menu item) on that tab, or on a site they allowed.

import { useState } from "react";
import type { InstantMode, PanelState } from "../shared/types";
import { call } from "./api";
import { Banner, originLabel } from "./ui";

const ago = (iso: string) => {
  const s = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000));
  return s < 60 ? `${s} s ago` : s < 3600 ? `${Math.round(s / 60)} min ago` : `${Math.round(s / 3600)} h ago`;
};

const MODES: { id: InstantMode; label: string; short: string; hint: string }[] = [
  { id: "read", label: "Read only", short: "Read only", hint: "Reads and scrolls this page. No clicks, typing, choices or opening pages." },
  { id: "ask_risky", label: "Ask before risky actions", short: "Asks before risky actions", hint: "Acts for you; asks first before anything that looks like buying, sending, deleting, saving or submitting." },
  { id: "ask_all", label: "Ask before every action", short: "Asks before every action", hint: "Every click, typing, choice and page change waits for your approval here." },
];

/** The person decides what the AI app may do on this site. Takes effect from the AI app's next call. */
function ModePicker({ tabId, mode, site }: { tabId: number; mode: InstantMode; site: string }) {
  const [err, setErr] = useState<string | null>(null);
  const [pending, setPending] = useState<InstantMode | null>(null); // shown at once, until the panel state catches up
  const shown = pending ?? mode;
  async function choose(m: InstantMode) {
    setErr(null);
    setPending(m);
    const r = await call({ type: "instant.mode", tabId, mode: m });
    setPending(null);
    if (!r.ok) setErr(r.error);
  }
  return (
    <fieldset className="modes">
      <legend>What your AI app may do on {site}</legend>
      {MODES.map((m) => (
        <label key={m.id} className={`mode${shown === m.id ? " on" : ""}`}>
          <input type="radio" name={`mode-${tabId}`} value={m.id} checked={shown === m.id} onChange={() => void choose(m.id)} />
          <span className="mode-text">
            <strong>{m.label}</strong>
            <small>{m.hint}</small>
          </span>
        </label>
      ))}
      {shown !== "ask_risky" && (
        <p className="mode-note">
          Remembered for {site}: Instant starts as “{MODES.find((m) => m.id === shown)?.label}” next time. Choose “Ask before risky actions” to go back to the default, or forget it in Settings.
        </p>
      )}
      {err && <Banner tone="bad">{err}</Banner>}
    </fieldset>
  );
}

/** Every tab where Instant is on, with Turn off. */
export function InstantSessions({ state, exceptTab }: { state: PanelState; exceptTab?: number }) {
  const list = state.instant.sessions.filter((s) => s.tabId !== exceptTab);
  if (!list.length) return null;
  return (
    <section className="card" aria-labelledby="instant-on-h">
      <h2 id="instant-on-h">{exceptTab === undefined ? "Instant MCP is on for" : "Instant MCP is also on for"}</h2>
      <ul className="plain" aria-label="Sites your AI app can use now">
        {list.map((s) => (
          <li key={s.tabId} className="row between">
            <span className="stack" style={{ gap: 0 }}>
              <span className="mono">{originLabel(s.origin)}</span>
              <small className="muted">
                {MODES.find((m) => m.id === s.mode)?.short ?? ""} · {s.lastAction ? `Last: ${s.lastAction.text} (${ago(s.lastAction.at)})` : "No action yet"}
              </small>
            </span>
            <button type="button" className="btn small" onClick={() => void call({ type: "instant.stop", tabId: s.tabId })}>
              Turn off
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function HereCard({ state, openTool, goTeach }: { state: PanelState; openTool: (id: string) => void; goTeach: () => void }) {
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const h = state.here;
  const notice = state.instant.notice;
  const bridgeNote =
    state.instant.bridgeSupports === false ? (
      <Banner tone="warn">Your bridge is older than 0.2.0, so your AI app does not see the Instant tools yet. Start the bridge from the 0.2.0 release (Settings → Connection).</Banner>
    ) : null;

  if (h.kind === "other") {
    return (
      <>
        {notice && <Banner tone="bad">{notice}</Banner>}
        <InstantSessions state={state} />
      </>
    );
  }

  if (h.kind === "hidden") {
    return (
      <>
        <section className="card" aria-labelledby="here-h">
          <h2 id="here-h">Instant MCP for this tab</h2>
          <p style={{ margin: 0 }}>
            To let your AI app use the site in this tab, click the <strong>AnyMCP icon in Chrome’s toolbar</strong> while the tab is showing (or right-click the page and choose
            “AnyMCP: give my AI app this page”). Until then Chrome hides the tab from AnyMCP, and AnyMCP has no access to it.
          </p>
          {notice && <Banner tone="bad">{notice}</Banner>}
        </section>
        <InstantSessions state={state} />
      </>
    );
  }

  const origin = h.origin;
  const site = originLabel(origin);
  const tools = state.tools.filter((t) => t.origins.includes(origin));

  async function turnOn() {
    setErr(null);
    setBusy(true);
    const r = await call({ type: "instant.start", tabId: h.kind === "site" ? h.tabId : undefined });
    setBusy(false);
    if (!r.ok) setErr(r.error);
  }

  async function allow() {
    setErr(null);
    const granted = await chrome.permissions.request({ origins: [`${origin}/*`] }); // first await: keeps the user gesture
    if (!granted) return setErr("Chrome did not grant access to this site.");
    const r = await call({ type: "origin.granted", origin });
    if (!r.ok) setErr(r.error);
  }

  const session = state.instant.sessions.find((s) => s.tabId === h.tabId);

  return (
    <>
      <section className={`card ${h.instant ? "instant-on" : ""}`} aria-labelledby="here-h">
        <h2 id="here-h">
          This site: <span className="mono">{site}</span>
        </h2>
        {h.closed ? (
          <p style={{ margin: 0 }}>{h.closed}</p>
        ) : h.anymcpTab ? (
          <p className="muted" style={{ margin: 0 }}>This is a tab AnyMCP opened to run recorded tools. Use a tab of your own for Instant MCP.</p>
        ) : h.instant ? (
          <>
            <p style={{ margin: 0 }}>
              {session?.mode === "read" ? (
                <>
                  <strong>Instant MCP is on, read only.</strong> Your AI app can read and scroll this page with the <span className="mono">site_*</span> tools. It cannot click,
                  type, choose or open pages. Password and payment fields are never read.
                </>
              ) : session?.mode === "ask_all" ? (
                <>
                  <strong>Instant MCP is on.</strong> Your AI app can read this page with the <span className="mono">site_*</span> tools, and every click, typing, choice and page
                  change on {site} asks you here first. Password and payment fields are never touched.
                </>
              ) : (
                <>
                  <strong>Instant MCP is on.</strong> Your AI app can read this page and click, type and move around {site} in this tab, using the <span className="mono">site_*</span>{" "}
                  tools. It asks you here before anything that looks like buying, sending, deleting, saving or submitting. Password and payment fields are never touched.
                </>
              )}
            </p>
            {session && <ModePicker tabId={h.tabId} mode={session.mode} site={site} />}
            {session?.lastAction && <small className="muted">Last action: {session.lastAction.text} ({ago(session.lastAction.at)})</small>}
            <div className="row">
              <button type="button" className="btn small danger" onClick={() => void call({ type: "instant.stop", tabId: h.tabId })}>
                Turn off for this tab
              </button>
            </div>
          </>
        ) : (
          <>
            <p style={{ margin: 0 }}>
              Give your AI app an MCP for this website, right now: it can read the page and click, type and move around {site} in <strong>this tab</strong>. Nothing to set up per site.
            </p>
            <div>
              <button type="button" className="btn primary" disabled={busy} onClick={() => void turnOn()}>
                {busy ? "Turning on…" : "Turn on Instant MCP"}
              </button>
            </div>
            <small className="muted">
              It asks you before anything that looks like buying, sending, deleting, saving or submitting, never touches password or payment fields, and stops when you
              press Stop, close the tab or leave the site.
            </small>
          </>
        )}
        {(err || notice) && <Banner tone="bad">{err ?? notice}</Banner>}
        {h.instant && bridgeNote}

        {!h.closed && !h.anymcpTab && (
          <details>
            <summary>Recorded tools for {site}{tools.length ? ` (${tools.length})` : ""}</summary>
            <div className="stack" style={{ marginTop: 6 }}>
              <p className="muted" style={{ margin: 0 }}>
                For a task you repeat, teach it once: it becomes its own reviewed, tested MCP tool that runs the same way every time{h.allowed ? "" : " (this needs a permanent permission for the site)"}.
              </p>
              {tools.length > 0 && (
                <ul className="plain" aria-label={`Tools for ${site}`}>
                  {tools.map((t) => (
                    <li key={t.id} className="row between">
                      <button type="button" className="btn small" onClick={() => openTool(t.id)}>{t.title}</button>
                      <small className="muted">
                        {t.enabledVersion !== null ? `Available to your AI assistant${t.kind === "write" ? " · asks you before every change" : " · read-only"}` : "Not enabled"}
                      </small>
                    </li>
                  ))}
                </ul>
              )}
              <div className="row">
                {h.allowed ? (
                  <button type="button" className="btn small" onClick={goTeach}>Teach a task here</button>
                ) : (
                  <button type="button" className="btn small" onClick={() => void allow()}>Allow this site permanently</button>
                )}
              </div>
            </div>
          </details>
        )}
      </section>
      <InstantSessions state={state} exceptTab={h.tabId} />
    </>
  );
}
