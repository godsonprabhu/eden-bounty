"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, RefreshCw, ShieldCheck } from "lucide-react";

type Incident = {
  id: number; fingerprint: string; title: string; description: string;
  severity: "CRITICAL" | "HIGH" | "MEDIUM" | "LOW" | "INFO";
  status: "OPEN" | "ACKNOWLEDGED" | "INVESTIGATING" | "RESOLVED" | "FALSE_POSITIVE";
  source: string; first_seen_at: string; last_seen_at: string; occurrence_count: number;
  assigned_to: string | null; resolution: string | null;
};
type Note = { id: number; author_id: string | null; note: string; created_at: string };

const statusOptions: Incident["status"][] = ["OPEN", "ACKNOWLEDGED", "INVESTIGATING", "RESOLVED", "FALSE_POSITIVE"];
const severityClass: Record<Incident["severity"], string> = {
  CRITICAL: "border-red-500/50 bg-red-500/10 text-red-300",
  HIGH: "border-orange-500/50 bg-orange-500/10 text-orange-300",
  MEDIUM: "border-amber-500/50 bg-amber-500/10 text-amber-300",
  LOW: "border-sky-500/50 bg-sky-500/10 text-sky-300",
  INFO: "border-line-strong bg-panel-2 text-ink-muted",
};

export default function IncidentManagement() {
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [notes, setNotes] = useState<Note[]>([]);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [reportPeriod, setReportPeriod] = useState<"24h" | "7d" | "30d">("7d");

  const load = useCallback(async () => {
    setBusy(true);
    try {
      const response = await fetch("/api/admin/monitoring/incidents", { cache: "no-store", credentials: "same-origin" });
      if (!response.ok) throw new Error(response.status === 503 ? "Incident register is not available yet. The database migration must be applied after approval." : "Could not load incidents.");
      const payload = await response.json() as { incidents: Incident[] };
      setIncidents(payload.incidents);
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load incidents.");
    } finally { setBusy(false); }
  }, []);

  const loadNotes = useCallback(async (id: number) => {
    try {
      const response = await fetch(`/api/admin/monitoring/incidents/notes?incident_id=${id}`, { cache: "no-store", credentials: "same-origin" });
      if (!response.ok) throw new Error("Could not load investigation notes.");
      const payload = await response.json() as { notes: Note[] };
      setNotes(payload.notes);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not load notes."); }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  async function changeStatus(id: number, status: Incident["status"]) {
    setBusy(true);
    try {
      const response = await fetch("/api/admin/monitoring/incidents", {
        method: "PATCH", credentials: "same-origin", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, status }),
      });
      if (!response.ok) throw new Error("Incident status update failed.");
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Incident status update failed."); }
    finally { setBusy(false); }
  }

  async function addNote() {
    if (selected === null || !note.trim()) return;
    setBusy(true);
    try {
      const response = await fetch("/api/admin/monitoring/incidents/notes", {
        method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ incident_id: selected, note: note.trim() }),
      });
      if (!response.ok) throw new Error("Investigation note could not be saved.");
      setNote("");
      await loadNotes(selected);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Investigation note could not be saved."); }
    finally { setBusy(false); }
  }

  return (
    <section className="space-y-4 rounded-[2px] border border-line eb-glass p-4" aria-labelledby="incident-register-title">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="incident-register-title" className="flex items-center gap-2 text-sm font-semibold text-ink"><ShieldCheck className="h-4 w-4 text-brand" /> Security incident register</h2>
          <p className="mt-1 text-[11px] text-ink-subtle">Persistent incidents, triage status and investigation notes. Restricted to Super Administrators.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2"><select aria-label="Report period" value={reportPeriod} onChange={(event) => setReportPeriod(event.target.value as "24h" | "7d" | "30d")} className="border border-line-strong bg-panel px-2 py-2 text-xs text-ink"><option value="24h">24 hours</option><option value="7d">7 days</option><option value="30d">30 days</option></select><a href={`/api/admin/monitoring/report?period=${reportPeriod}`} className="inline-flex items-center gap-2 border border-brand/50 bg-brand-soft px-3 py-2 text-xs font-semibold text-brand">Download report (CSV)</a><button type="button" onClick={() => void load()} disabled={busy} className="inline-flex items-center gap-2 border border-line-strong px-3 py-2 text-xs text-ink disabled:opacity-50"><RefreshCw className={`h-3.5 w-3.5 ${busy ? "animate-spin" : ""}`} /> Refresh incidents</button></div>
      </div>
      {error && <p role="alert" className="rounded border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200"><AlertTriangle className="mr-2 inline h-4 w-4" />{error}</p>}
      {!error && incidents.length === 0 && <p className="py-5 text-center text-xs text-ink-subtle">No incidents have been recorded. This does not mean external provider or infrastructure threats are being detected; those integrations are separate work.</p>}
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.3fr)_minmax(260px,0.7fr)]">
        <div className="space-y-2">
          {incidents.map((item) => (
            <button key={item.id} type="button" onClick={() => { setSelected(item.id); void loadNotes(item.id); }} className={`block w-full rounded border p-3 text-left ${selected === item.id ? "border-brand bg-brand-soft" : "border-line bg-panel/40"}`}>
              <div className="flex flex-wrap items-center gap-2">
                <span className={`rounded border px-2 py-0.5 font-mono text-[10px] ${severityClass[item.severity]}`}>{item.severity}</span>
                <span className="text-xs font-semibold text-ink">{item.title}</span>
                <span className="ml-auto text-[10px] text-ink-subtle">{item.occurrence_count} occurrence(s)</span>
              </div>
              <p className="mt-2 line-clamp-2 text-[11px] text-ink-muted">{item.description}</p>
              <p className="mt-2 font-mono text-[10px] text-ink-subtle">{item.source} · {item.status} · Last seen {new Date(item.last_seen_at).toLocaleString()}</p>
            </button>
          ))}
        </div>
        <div className="rounded border border-line bg-panel/40 p-3">
          {selected === null ? <p className="text-xs text-ink-subtle">Select an incident to review its status and investigation notes.</p> : (() => {
            const item = incidents.find((entry) => entry.id === selected);
            if (!item) return <p className="text-xs text-ink-subtle">Incident no longer exists. Refresh the register.</p>;
            return <div className="space-y-3">
              <h3 className="text-xs font-semibold text-ink">Incident triage</h3>
              <label className="block text-[11px] text-ink-muted">Status
                <select value={item.status} disabled={busy} onChange={(event) => void changeStatus(item.id, event.target.value as Incident["status"])} className="mt-1 w-full rounded border border-line bg-panel px-2 py-2 text-xs text-ink">
                  {statusOptions.map((status) => <option key={status} value={status}>{status.replace("_", " ")}</option>)}
                </select>
              </label>
              <p className="text-[11px] text-ink-muted">First seen: {new Date(item.first_seen_at).toLocaleString()}</p>
              <p className="text-[11px] text-ink-muted">Fingerprint: <span className="break-all font-mono">{item.fingerprint}</span></p>
              <h4 className="border-t border-line pt-3 text-xs font-semibold text-ink">Investigation notes</h4>
              <div className="max-h-48 space-y-2 overflow-y-auto">
                {notes.map((entry) => <article key={entry.id} className="rounded border border-line p-2"><p className="whitespace-pre-wrap text-[11px] text-ink">{entry.note}</p><p className="mt-1 text-[10px] text-ink-subtle">{new Date(entry.created_at).toLocaleString()}</p></article>)}
                {!notes.length && <p className="text-[11px] text-ink-subtle">No notes recorded.</p>}
              </div>
              <textarea value={note} onChange={(event) => setNote(event.target.value)} maxLength={8000} rows={3} placeholder="Record investigation findings…" className="w-full rounded border border-line bg-panel px-2 py-2 text-xs text-ink" />
              <button type="button" disabled={busy || !note.trim()} onClick={() => void addNote()} className="w-full rounded bg-brand px-3 py-2 text-xs font-semibold text-black disabled:opacity-50">Add investigation note</button>
            </div>;
          })()}
        </div>
      </div>
    </section>
  );
}
