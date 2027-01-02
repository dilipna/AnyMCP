import { useEffect, useState } from "react";
import type { TabCandidate } from "../../shared/panel-api";
import type { PanelState, RememberedLevel } from "../../shared/types";
import { call } from "../api";
import { AllowSiteForm } from "../AllowSite";
import { Banner, originLabel } from "../ui";
import { Connect } from "./Connect";

const LEVEL_LABEL: Record<RememberedLevel["mode"], string> = { read: "Read only", ask_all: "Ask before every action" };

/** Instant levels the person chose per site. Shown only when there are some. */
function RememberedLevels({ state }: { state: PanelState }) {
  const list = state.instant.remembered;
  if (list.length === 0) return null;
  return (
    <section className="card" aria-labelledby="levels-h">
      <h2 id="levels-h">Instant levels you chose</h2>
      <p className="muted">When you turn Instant on for one of these sites, it starts at the level you chose there. Kept on this computer only. Forgetting a site does not change a tab Instant is on for right now.</p>
      <ul className="plain">
        {list.map((l) => (
          <li key={l.origin} className="row between">
            <span>
              <span className="mono">{originLabel(l.origin)}</span>
              <small className="muted"> · {LEVEL_LABEL[l.mode]}</small>
            </span>
            <button type="button" className="btn small" aria-label={`Forget the level for ${originLabel(l.origin)}`} onClick={() => void call({ type: "instant.forgetLevel", origin: l.origin })}>
              Forget
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function AllowedSites({ state }: { state: PanelState }) {
  const [tabs, setTabs] = useState<TabCandidate[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const load = () => void call<TabCandidate[]>({ type: "tabs.candidates" }).then((r) => r.ok && setTabs((r.data ?? []).filter((t) => !t.allowed)));
  useEffect(() => {
    load();
    window.addEventListener("focus", load);
    return () => window.removeEventListener("focus", load);
  }, [state.grants.length]);

  const seen = new Set<string>();
  const candidates = tabs.filter((t) => (seen.has(t.origin) ? false : (seen.add(t.origin), true)));

  async function allow(origin: string) {
    setErr(null);
    const granted = await chrome.permissions.request({ origins: [`${origin}/*`] }); // direct from the click: a user gesture
    if (!granted) return setErr("Chrome did not grant access.");
    const r = await call({ type: "origin.granted", origin });
    if (!r.ok) setErr(r.error);
  }

  return (
    <section className="card" aria-labelledby="sites-h">
      <h2 id="sites-h">Allowed sites</h2>
      <p className="muted">Sites allowed permanently, for recorded tools (Instant MCP needs no entry here: it is turned on per tab). Removing a site disables its tools and turns Instant off on its tabs.</p>
      {state.grants.length === 0 ? (
        <p className="muted">No sites allowed yet.</p>
      ) : (
        <ul className="plain">
          {state.grants.map((g) => {
            const used = state.tools.filter((t) => t.origins.includes(g.origin));
            return (
              <li key={g.origin} className="row between">
                <span>
                  <span className="mono">{originLabel(g.origin)}</span>
                  <small className="muted"> · {used.length} tool{used.length === 1 ? "" : "s"}</small>
                </span>
                <button type="button" className="btn small" onClick={() => void call({ type: "origin.revoke", origin: g.origin })}>Remove</button>
              </li>
            );
          })}
        </ul>
      )}
      {err && <Banner tone="bad">{err}</Banner>}
      <details>
        <summary>Allow a website</summary>
        <div style={{ marginTop: 8 }}>
          <AllowSiteForm idPrefix="settings" onAllowed={load} />
        </div>
      </details>
      {candidates.length > 0 && (
        <details>
          <summary>Allow a site you have open</summary>
          <ul className="plain" style={{ marginTop: 8 }}>
            {candidates.map((t) => (
              <li key={t.origin} className="row between">
                <span className="mono">{originLabel(t.origin)}</span>
                <button type="button" className="btn small" onClick={() => void allow(t.origin)}>Allow</button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

function Toggle({ id, checked, onChange, label, hint }: { id: string; checked: boolean; onChange: (v: boolean) => void; label: string; hint: string }) {
  // Optimistic: the stored value arrives from the service worker a moment later; do not make the checkbox snap back meanwhile.
  const [on, setOn] = useState(checked);
  useEffect(() => setOn(checked), [checked]);
  return (
    <div className="row" style={{ alignItems: "flex-start", flexWrap: "nowrap" }}>
      <input id={id} type="checkbox" checked={on} onChange={(e) => { setOn(e.target.checked); onChange(e.target.checked); }} style={{ marginTop: 4 }} />
      <label htmlFor={id}>
        <strong>{label}</strong>
        <div className="muted">{hint}</div>
      </label>
    </div>
  );
}

export function Settings({ state }: { state: PanelState }) {
  const [confirm, setConfirm] = useState(false);
  const [done, setDone] = useState(false);
  return (
    <div className="stack view">
      <Connect state={state} compact />
      <AllowedSites state={state} />
      <RememberedLevels state={state} />

      <section className="card" aria-labelledby="priv-h">
        <h2 id="priv-h">Privacy</h2>
        <p className="muted">By default AnyMCP stores no page content, screenshots or typed values. Run history keeps only what happened, not the data.</p>
        <Toggle id="keep" checked={state.settings.keepResults} onChange={(v) => void call({ type: "settings.update", settings: { keepResults: v } })} label="Keep results in run history" hint="Saves returned values on this computer so you can review them later. Off by default." />
        <Toggle id="diag" checked={state.settings.captureDiagnostics} onChange={(v) => void call({ type: "settings.update", settings: { captureDiagnostics: v } })} label="Capture developer diagnostics on failures" hint="Saves a short outline of visible controls (names only, digits masked, never field values or passwords) to help debug a broken tool. Off by default." />
        <button type="button" className="btn" onClick={() => void call({ type: "history.clear" })}>Delete run history</button>
      </section>

      <section className="card" aria-labelledby="rev-h">
        <h2 id="rev-h">Revoke everything</h2>
        <p className="muted">Turns off every tool, removes access to every site, unpairs this browser and changes the bridge’s token so your AI client is locked out. Your saved tool definitions stay (disabled).</p>
        {done && <Banner tone="ok">Done. AnyMCP has no access to any site, and the AI client’s token no longer works.</Banner>}
        {!confirm ? (
          <button type="button" className="btn danger" onClick={() => setConfirm(true)}>Revoke all access…</button>
        ) : (
          <div className="row">
            <strong>Are you sure?</strong>
            <button type="button" className="btn danger" onClick={() => { void call({ type: "revoke.all" }).then(() => { setConfirm(false); setDone(true); }); }}>Yes, revoke</button>
            <button type="button" className="btn" onClick={() => setConfirm(false)}>Cancel</button>
          </div>
        )}
      </section>

      <section className="card" aria-labelledby="about-h">
        <h2 id="about-h">About AnyMCP</h2>
        <p className="muted">Version {state.version}{state.isTestBuild ? " · TEST BUILD" : ""}</p>
        {/* matches docs/supported-capabilities.md: shadow DOM (web components) IS supported; until 2026-11-27 this said it was not */}
        <p className="muted">
          AnyMCP works on pages built from standard buttons, links, fields, lists and tables, including pages drawn by JavaScript and web components. It has not been verified on arbitrary sites. It does not handle iframes, file uploads or CAPTCHAs, and it never signs in for you.{" "}
          <a href="https://dilipna.github.io/AnyMCP/supported-capabilities" target="_blank" rel="noopener noreferrer">What it supports</a>
          {" · "}
          <a href="https://dilipna.github.io/AnyMCP/known-limitations" target="_blank" rel="noopener noreferrer">Known limitations</a>
        </p>
      </section>
    </div>
  );
}
