import React, { useCallback, useEffect, useState } from "react";
import { BarChart3, Plus, RefreshCw, Search, ShieldCheck, Trash2, Users } from "lucide-react";
import DisclaimerBanner from "../components/DisclaimerBanner";
import { api } from "../services/api";

export default function Admin() {
  const [drivers, setDrivers] = useState([]);
  const [metrics, setMetrics] = useState([]);
  const [summary, setSummary] = useState(null);
  const [query, setQuery] = useState("");
  const [showMetricForm, setShowMetricForm] = useState(false);
  const [metricForm, setMetricForm] = useState({
    model_name: "yolo11n.pt",
    task: "alcohol_container_detection",
    precision: "",
    recall: "",
    f1_score: "",
    map50: "",
    inference_ms: "",
    fps: "",
    dataset_name: ""
  });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState("");

  const loadAll = useCallback((showNotice = false) => {
    setLoading(true);
    setError("");
    return Promise.all([
      api.listDrivers(),
      api.listModelMetrics(),
      api.analyticsSummary()
    ])
      .then(([drv, met, sum]) => {
        setDrivers(drv);
        setMetrics(met);
        setSummary(sum);
        if (showNotice) {
          setNotice(`Refreshed at ${new Date().toLocaleTimeString()}.`);
          setTimeout(() => setNotice(""), 3000);
        }
      })
      .catch((err) => setError(err.message || "Admin data failed to load."))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    loadAll(false);
  }, [loadAll]);

  const handleFleetReset = async () => {
    if (!window.confirm("Reset ALL fleet incidents, alert logs, and completed sessions? Accounts will stay safe.")) {
      return;
    }
    try {
      const res = await api.resetData("all");
      await loadAll(false);
      setNotice(`Fleet reset complete: ${res.deleted_incidents} incidents cleared.`);
    } catch (err) {
      setError(err.message || "Reset failed.");
    }
  };

  const submitMetric = async (e) => {
    e.preventDefault();
    setError("");
    const toNum = (v) => (v === "" ? null : Number(v));
    try {
      await api.recordModelMetric({
        model_name: metricForm.model_name,
        task: metricForm.task,
        precision: toNum(metricForm.precision),
        recall: toNum(metricForm.recall),
        f1_score: toNum(metricForm.f1_score),
        map50: toNum(metricForm.map50),
        inference_ms: toNum(metricForm.inference_ms),
        fps: toNum(metricForm.fps),
        dataset_name: metricForm.dataset_name
      });
      setShowMetricForm(false);
      loadAll();
    } catch (err) {
      setError(err.message);
    }
  };

  const filteredDrivers = drivers.filter((d) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      d.full_name.toLowerCase().includes(q) ||
      d.email.toLowerCase().includes(q) ||
      String(d.vehicle_id || "").toLowerCase().includes(q)
    );
  });

  return (
    <div className="mx-auto max-w-[1440px] space-y-5 px-4 py-6 sm:px-6">
      <div className="panel flex flex-wrap items-center justify-between gap-3 px-5 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-teal-400/35 bg-teal-500/15 text-teal-300 shadow-glow">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold text-white">
              Admin Fleet &amp; Model Benchmark Console
            </h1>
            <p className="text-xs text-slate-400">
              Monitor registered drivers, fleet risk totals, and real YOLO evaluation runs
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={loading}
            onClick={() => loadAll(true)}
            className="btn-secondary text-xs"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin text-teal-400" : ""}`} />
            {loading ? "Refreshing..." : "Refresh"}
          </button>
          <button
            type="button"
            onClick={handleFleetReset}
            className="btn-secondary border-rose-500/35 text-xs text-rose-300 hover:bg-rose-500/15"
          >
            <Trash2 className="h-4 w-4" />
            Reset Fleet Data
          </button>
        </div>
      </div>

      {notice && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200">
          {notice}
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="panel-interactive p-5">
          <p className="text-xs text-slate-400">Registered Accounts</p>
          <p className="metric-value mt-1.5 text-3xl font-extrabold text-white">
            {drivers.length}
          </p>
        </div>
        <div className="panel-interactive p-5">
          <p className="text-xs text-slate-400">Total Fleet Incidents</p>
          <p className="metric-value mt-1.5 text-3xl font-extrabold text-amber-300">
            {summary?.total_incidents ?? 0}
          </p>
        </div>
        <div className="panel-interactive p-5">
          <p className="text-xs text-slate-400">Alert Deliveries Logged</p>
          <p className="metric-value mt-1.5 text-3xl font-extrabold text-teal-300">
            {summary?.total_alert_deliveries ?? 0}
          </p>
        </div>
        <div className="panel-interactive p-5">
          <p className="text-xs text-slate-400">Avg Session FPS</p>
          <p className="metric-value mt-1.5 text-3xl font-extrabold text-emerald-300">
            {summary?.avg_session_fps ?? 0}
          </p>
        </div>
      </div>

      {/* Drivers Table */}
      <div className="panel space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-white">
            <Users className="h-4 w-4 text-teal-400" />
            <h2 className="text-sm font-bold">Registered Drivers</h2>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
            <input
              type="text"
              placeholder="Search name, email, vehicle..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="input-field py-2 pl-9 text-xs"
            />
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-cockpit-700 text-slate-400">
                <th className="py-2.5 pr-3">Name</th>
                <th className="py-2.5 pr-3">Email</th>
                <th className="py-2.5 pr-3">Role</th>
                <th className="py-2.5 pr-3">Vehicle</th>
                <th className="py-2.5 pr-3">Sessions</th>
                <th className="py-2.5 pr-3">Incidents</th>
                <th className="py-2.5">High / Critical</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-cockpit-800/80">
              {filteredDrivers.map((d) => (
                <tr key={d.driver_id} className="transition hover:bg-cockpit-800/40">
                  <td className="py-3 pr-3 font-semibold text-white">
                    <div className="flex items-center gap-2.5">
                      {d.avatar_url ? (
                        <img
                          src={api.resolveAssetUrl(d.avatar_url)}
                          alt={d.full_name}
                          className="h-7 w-7 rounded-full border border-teal-400/40 object-cover"
                        />
                      ) : (
                        <div className="flex h-7 w-7 items-center justify-center rounded-full border border-cockpit-600 bg-cockpit-800 text-[10px] font-bold text-slate-300">
                          {d.full_name
                            .split(/\s+/)
                            .slice(0, 2)
                            .map((p) => p[0]?.toUpperCase() || "")
                            .join("")}
                        </div>
                      )}
                      <span>{d.full_name}</span>
                    </div>
                  </td>
                  <td className="py-3 pr-3 text-slate-300">{d.email}</td>
                  <td className="py-3 pr-3">
                    <span className="rounded-full bg-teal-500/15 px-2.5 py-0.5 text-[10px] font-bold uppercase text-teal-300">
                      {d.role}
                    </span>
                  </td>
                  <td className="py-3 pr-3 text-slate-300">
                    {d.vehicle_id || "--"}
                  </td>
                  <td className="metric-value py-3 pr-3">{d.sessions}</td>
                  <td className="metric-value py-3 pr-3">{d.incidents}</td>
                  <td className="metric-value py-3 font-semibold text-rose-300">
                    {d.high_critical_alerts}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Model Benchmark Logs */}
      <div className="panel space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-white">
            <BarChart3 className="h-4 w-4 text-teal-400" />
            <h2 className="text-sm font-bold">
              Real Model Evaluation Benchmarks (YOLOv8 / YOLO11 / CNN)
            </h2>
          </div>
          <button
            onClick={() => setShowMetricForm((v) => !v)}
            className="btn-secondary px-3 py-1.5 text-xs"
          >
            <Plus className="h-3.5 w-3.5" />
            {showMetricForm ? "Close Form" : "Record Real Result"}
          </button>
        </div>

        {showMetricForm && (
          <form
            onSubmit={submitMetric}
            className="grid gap-3 rounded-xl border border-cockpit-700/70 bg-cockpit-950/70 p-4 sm:grid-cols-4"
          >
            <input
              required
              placeholder="Model (e.g. yolo11n.pt)"
              className="input-field py-2 text-xs"
              value={metricForm.model_name}
              onChange={(e) =>
                setMetricForm({ ...metricForm, model_name: e.target.value })
              }
            />
            <input
              placeholder="Dataset Name"
              className="input-field py-2 text-xs"
              value={metricForm.dataset_name}
              onChange={(e) =>
                setMetricForm({ ...metricForm, dataset_name: e.target.value })
              }
            />
            <input
              type="number"
              step="0.001"
              placeholder="Precision (0-1)"
              className="input-field py-2 text-xs"
              value={metricForm.precision}
              onChange={(e) =>
                setMetricForm({ ...metricForm, precision: e.target.value })
              }
            />
            <input
              type="number"
              step="0.001"
              placeholder="Recall (0-1)"
              className="input-field py-2 text-xs"
              value={metricForm.recall}
              onChange={(e) =>
                setMetricForm({ ...metricForm, recall: e.target.value })
              }
            />
            <input
              type="number"
              step="0.001"
              placeholder="F1 Score (0-1)"
              className="input-field py-2 text-xs"
              value={metricForm.f1_score}
              onChange={(e) =>
                setMetricForm({ ...metricForm, f1_score: e.target.value })
              }
            />
            <input
              type="number"
              step="0.001"
              placeholder="mAP@0.5 (0-1)"
              className="input-field py-2 text-xs"
              value={metricForm.map50}
              onChange={(e) =>
                setMetricForm({ ...metricForm, map50: e.target.value })
              }
            />
            <input
              type="number"
              step="0.1"
              placeholder="Latency (ms)"
              className="input-field py-2 text-xs"
              value={metricForm.inference_ms}
              onChange={(e) =>
                setMetricForm({ ...metricForm, inference_ms: e.target.value })
              }
            />
            <button type="submit" className="btn-primary py-2 text-xs">
              Save Benchmark
            </button>
          </form>
        )}

        {metrics.length === 0 ? (
          <p className="text-xs text-slate-400">
            No model benchmark records posted yet. Run{" "}
            <code className="text-teal-300">ml/evaluation/evaluate_yolo.py</code>{" "}
            after training and log real measured metrics here. Fabricated numbers
            are intentionally omitted.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-cockpit-700 text-slate-400">
                  <th className="py-2 pr-3">Model</th>
                  <th className="py-2 pr-3">Dataset</th>
                  <th className="py-2 pr-3">Precision</th>
                  <th className="py-2 pr-3">Recall</th>
                  <th className="py-2 pr-3">F1</th>
                  <th className="py-2 pr-3">mAP@0.5</th>
                  <th className="py-2 pr-3">Latency (ms)</th>
                  <th className="py-2">FPS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-cockpit-800">
                {metrics.map((m) => (
                  <tr key={m.id}>
                    <td className="py-2.5 pr-3 font-semibold text-white">
                      {m.model_name}
                    </td>
                    <td className="py-2.5 pr-3 text-slate-300">
                      {m.dataset_name || "--"}
                    </td>
                    <td className="metric-value py-2.5 pr-3">{m.precision ?? "--"}</td>
                    <td className="metric-value py-2.5 pr-3">{m.recall ?? "--"}</td>
                    <td className="metric-value py-2.5 pr-3">{m.f1_score ?? "--"}</td>
                    <td className="metric-value py-2.5 pr-3">{m.map50 ?? "--"}</td>
                    <td className="metric-value py-2.5 pr-3">{m.inference_ms ?? "--"}</td>
                    <td className="metric-value py-2.5">{m.fps ?? "--"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <DisclaimerBanner />
    </div>
  );
}
