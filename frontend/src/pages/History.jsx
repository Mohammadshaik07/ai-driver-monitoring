import React, { useEffect, useState } from "react";
import { Check, Download, Eye, RefreshCw, X } from "lucide-react";
import {
  CategoryDoughnutChart,
  SeverityBarChart,
  TimelineLineChart
} from "../components/Charts";
import { api } from "../services/api";

const SEV_BADGE = {
  CRITICAL: "bg-rose-500/20 text-rose-300 border-rose-500/40",
  HIGH: "bg-orange-500/20 text-orange-300 border-orange-500/40",
  MEDIUM: "bg-amber-500/20 text-amber-300 border-amber-500/40",
  LOW: "bg-teal-500/20 text-teal-300 border-teal-500/40"
};

export default function History() {
  const [incidents, setIncidents] = useState([]);
  const [summary, setSummary] = useState(null);
  const [category, setCategory] = useState("");
  const [severity, setSeverity] = useState("");
  const [selected, setSelected] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const loadData = async () => {
    setLoading(true);
    setError("");
    try {
      const [incList, sum] = await Promise.all([
        api.listIncidents({ category, severity, limit: 150 }),
        api.analyticsSummary()
      ]);
      setIncidents(incList);
      setSummary(sum);
    } catch (err) {
      setError(err.message || "Failed to load incident history.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [category, severity]);

  const handleAck = async (id) => {
    try {
      const updated = await api.acknowledgeIncident(id);
      setIncidents((prev) =>
        prev.map((i) => (i.id === id ? { ...i, acknowledged: true } : i))
      );
      if (selected && selected.id === id) {
        setSelected(updated);
      }
    } catch (err) {
      setError(err.message);
    }
  };

  const parsedExplanation = (inc) => {
    try {
      return JSON.parse(inc.explanation_json || "{}");
    } catch {
      return {};
    }
  };

  return (
    <div className="mx-auto max-w-[1440px] space-y-5 px-4 py-6 sm:px-6">
      <div className="panel flex flex-wrap items-center justify-between gap-3 px-5 py-4">
        <div>
          <h1 className="text-xl font-extrabold text-white">
            Incident History &amp; Analytics
          </h1>
          <p className="text-xs text-slate-400">
            Explainable risk events, delivery logs, visual trends, and CSV export
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button onClick={loadData} className="btn-secondary text-xs">
            <RefreshCw className="h-4 w-4" />
            Refresh
          </button>
          <button
            onClick={() =>
              api.downloadIncidentsCsv().catch((e) => setError(e.message))
            }
            className="btn-primary text-xs"
          >
            <Download className="h-4 w-4" />
            Export CSV
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="panel-interactive p-5">
          <p className="text-xs font-medium text-slate-400">Total Incidents</p>
          <p className="metric-value mt-1.5 text-3xl font-extrabold text-white">
            {summary?.total_incidents ?? 0}
          </p>
        </div>
        <div className="panel-interactive p-5">
          <p className="text-xs font-medium text-slate-400">Unacknowledged</p>
          <p className="metric-value mt-1.5 text-3xl font-extrabold text-amber-300">
            {summary?.unacknowledged_incidents ?? 0}
          </p>
        </div>
        <div className="panel-interactive p-5">
          <p className="text-xs font-medium text-slate-400">Monitoring Sessions</p>
          <p className="metric-value mt-1.5 text-3xl font-extrabold text-teal-300">
            {summary?.total_sessions ?? 0}
          </p>
        </div>
        <div className="panel-interactive p-5">
          <p className="text-xs font-medium text-slate-400">Avg Risk Score</p>
          <p className="metric-value mt-1.5 text-3xl font-extrabold text-emerald-300">
            {summary?.avg_risk_score ?? 0}
          </p>
        </div>
      </div>

      {/* Charts */}
      <div className="grid gap-4 lg:grid-cols-3">
        <CategoryDoughnutChart byCategory={summary?.by_category} />
        <SeverityBarChart bySeverity={summary?.by_severity} />
        <TimelineLineChart timeline={summary?.timeline} />
      </div>

      {/* Filters & Table */}
      <div className="panel space-y-4 p-5">
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="input-field w-auto py-2 text-xs"
          >
            <option value="">All Categories</option>
            <option value="drowsiness">Drowsiness</option>
            <option value="alcohol_risk">Alcohol Risk</option>
            <option value="cardiac_distress">Cardiac Distress</option>
          </select>
          <select
            value={severity}
            onChange={(e) => setSeverity(e.target.value)}
            className="input-field w-auto py-2 text-xs"
          >
            <option value="">All Severities</option>
            <option value="LOW">LOW</option>
            <option value="MEDIUM">MEDIUM</option>
            <option value="HIGH">HIGH</option>
            <option value="CRITICAL">CRITICAL</option>
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-cockpit-700 text-slate-400">
                <th className="py-3 pr-3">Time</th>
                <th className="py-3 pr-3">Category</th>
                <th className="py-3 pr-3">Severity</th>
                <th className="py-3 pr-3">Score</th>
                <th className="py-3 pr-3">Summary</th>
                <th className="py-3 pr-3">Status</th>
                <th className="py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-cockpit-800/80">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-500">
                    Loading incidents...
                  </td>
                </tr>
              ) : incidents.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-500">
                    No incidents recorded yet. Real detections from live sessions will appear here.
                  </td>
                </tr>
              ) : (
                incidents.map((inc) => (
                  <tr key={inc.id} className="transition hover:bg-cockpit-800/40">
                    <td className="whitespace-nowrap py-3 pr-3 font-mono text-slate-300">
                      {new Date(inc.created_at).toLocaleString()}
                    </td>
                    <td className="py-3 pr-3 capitalize text-slate-200">
                      {inc.category.replace("_", " ")}
                    </td>
                    <td className="py-3 pr-3">
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${
                          SEV_BADGE[inc.severity] || SEV_BADGE.LOW
                        }`}
                      >
                        {inc.severity}
                      </span>
                    </td>
                    <td className="metric-value py-3 pr-3 font-semibold text-white">
                      {inc.risk_score.toFixed(1)}
                    </td>
                    <td className="max-w-sm py-3 pr-3 text-slate-300">
                      <p className="truncate">{inc.summary}</p>
                    </td>
                    <td className="py-3 pr-3">
                      {inc.acknowledged ? (
                        <span className="font-medium text-emerald-400">Acknowledged</span>
                      ) : (
                        <span className="font-medium text-amber-300">Open</span>
                      )}
                    </td>
                    <td className="py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          onClick={() => setSelected(inc)}
                          className="btn-secondary px-2.5 py-1 text-[11px]"
                        >
                          <Eye className="h-3 w-3" />
                          Details
                        </button>
                        {!inc.acknowledged && (
                          <button
                            onClick={() => handleAck(inc.id)}
                            className="btn-secondary border-emerald-500/35 px-2.5 py-1 text-[11px] text-emerald-300"
                          >
                            <Check className="h-3 w-3" />
                            Ack
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Explainability Detail Modal */}
      {selected && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => setSelected(null)}
        >
          <div
            className="panel w-full max-w-lg space-y-4 p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${
                    SEV_BADGE[selected.severity] || SEV_BADGE.LOW
                  }`}
                >
                  {selected.severity}
                </span>
                <h2 className="mt-2 text-base font-bold text-white capitalize">
                  {selected.category.replace("_", " ")} Incident #{selected.id}
                </h2>
                <p className="text-xs text-slate-400">
                  {new Date(selected.created_at).toLocaleString()}
                </p>
              </div>
              <button
                onClick={() => setSelected(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-cockpit-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-sm text-slate-200">{selected.summary}</p>

            <div className="grid grid-cols-3 gap-2 text-center text-xs">
              <div className="rounded-xl bg-cockpit-950/80 p-2.5">
                <p className="text-slate-400">Score</p>
                <p className="metric-value text-lg font-bold text-white">
                  {selected.risk_score.toFixed(1)}
                </p>
              </div>
              <div className="rounded-xl bg-cockpit-950/80 p-2.5">
                <p className="text-slate-400">Confidence</p>
                <p className="metric-value text-lg font-bold text-teal-300">
                  {(selected.confidence * 100).toFixed(0)}%
                </p>
              </div>
              <div className="rounded-xl bg-cockpit-950/80 p-2.5">
                <p className="text-slate-400">Duration</p>
                <p className="metric-value text-lg font-bold text-amber-300">
                  {selected.duration_seconds.toFixed(1)}s
                </p>
              </div>
            </div>

            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Explainable Trigger Details
              </p>
              <div className="rounded-xl border border-cockpit-700/70 bg-cockpit-950/90 p-3 font-mono text-[11px] text-teal-200">
                {Object.entries(parsedExplanation(selected)).length ? (
                  Object.entries(parsedExplanation(selected)).map(([k, v]) => (
                    <div key={k} className="flex justify-between gap-4 py-0.5">
                      <span className="text-slate-400">{k}</span>
                      <span>{String(v)}</span>
                    </div>
                  ))
                ) : (
                  <span className="text-slate-500">No extra metrics recorded.</span>
                )}
              </div>
            </div>

            {selected.alert_logs?.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Alert Delivery Logs
                </p>
                <div className="space-y-1 text-xs">
                  {selected.alert_logs.map((l) => (
                    <div
                      key={l.id}
                      className="flex items-center justify-between rounded-lg bg-cockpit-950/70 px-3 py-1.5"
                    >
                      <span className="uppercase text-slate-300">{l.channel}</span>
                      <span
                        className={
                          l.delivery_status === "sent"
                            ? "text-emerald-400"
                            : l.delivery_status === "dry_run"
                            ? "text-amber-300"
                            : "text-rose-400"
                        }
                      >
                        {l.delivery_status}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {selected.disclaimer && (
              <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-100/90">
                {selected.disclaimer}
              </p>
            )}

            <div className="flex justify-end gap-2 pt-2">
              {!selected.acknowledged && (
                <button
                  onClick={() => handleAck(selected.id)}
                  className="btn-primary text-xs"
                >
                  <Check className="h-4 w-4" />
                  Acknowledge Incident
                </button>
              )}
              <button onClick={() => setSelected(null)} className="btn-secondary text-xs">
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
