import React from "react";
import {
  ArcElement,
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Filler,
  Legend,
  LinearScale,
  LineElement,
  PointElement,
  Tooltip
} from "chart.js";
import { Bar, Doughnut, Line } from "react-chartjs-2";

ChartJS.register(
  ArcElement,
  BarElement,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Filler,
  Tooltip,
  Legend
);

const commonOptions = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: {
      labels: { color: "#cbd5e1", font: { size: 11, family: "Inter, sans-serif" } }
    }
  }
};

export function LiveTelemetryChart({ samples = [] }) {
  const data = {
    labels: samples.map((s) => s.label),
    datasets: [
      {
        label: "EAR (x100)",
        data: samples.map((s) => (s.ear != null ? +(s.ear * 100).toFixed(1) : null)),
        borderColor: "#2dd4bf",
        backgroundColor: "rgba(45,212,191,0.14)",
        tension: 0.3,
        pointRadius: 0,
        borderWidth: 2,
        fill: true
      },
      {
        label: "MAR (x100)",
        data: samples.map((s) => (s.mar != null ? +(s.mar * 100).toFixed(1) : null)),
        borderColor: "#f59e0b",
        tension: 0.3,
        pointRadius: 0,
        borderWidth: 2
      },
      {
        label: "Risk Score",
        data: samples.map((s) => s.risk ?? 0),
        borderColor: "#f43f5e",
        borderDash: [4, 4],
        tension: 0.25,
        pointRadius: 0,
        borderWidth: 2
      }
    ]
  };
  const options = {
    ...commonOptions,
    animation: false,
    scales: {
      x: {
        ticks: { color: "#64748b", maxTicksLimit: 6, font: { size: 10 } },
        grid: { display: false }
      },
      y: {
        min: 0,
        max: 100,
        ticks: { color: "#64748b", font: { size: 10 } },
        grid: { color: "rgba(30,44,72,0.5)" }
      }
    }
  };
  return (
    <div className="panel p-4">
      <div className="mb-2.5 flex items-center justify-between">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200">
          Live Signal Waveform
        </h3>
        <span className="text-[10px] text-slate-400">
          Last {samples.length} frames (EAR/MAR scaled 0–100)
        </span>
      </div>
      <div className="h-44">
        {samples.length > 1 ? (
          <Line data={data} options={options} />
        ) : (
          <div className="flex h-full items-center justify-center text-xs text-slate-500">
            Start monitoring to stream real-time EAR, MAR, and Risk telemetry.
          </div>
        )}
      </div>
    </div>
  );
}

export function CategoryDoughnutChart({ byCategory = {} }) {
  const data = {
    labels: ["Drowsiness", "Alcohol Risk", "Cardiac Distress"],
    datasets: [
      {
        data: [
          byCategory.drowsiness || 0,
          byCategory.alcohol_risk || 0,
          byCategory.cardiac_distress || 0
        ],
        backgroundColor: ["#14b8a6", "#f59e0b", "#f43f5e"],
        borderColor: "#0b1e1f",
        borderWidth: 3
      }
    ]
  };
  return (
    <div className="panel p-5">
      <h3 className="mb-3 text-sm font-bold text-slate-100">
        Incidents by Risk Category
      </h3>
      <div className="h-56">
        <Doughnut data={data} options={commonOptions} />
      </div>
    </div>
  );
}

export function SeverityBarChart({ bySeverity = {} }) {
  const data = {
    labels: ["LOW", "MEDIUM", "HIGH", "CRITICAL"],
    datasets: [
      {
        label: "Incidents",
        data: [
          bySeverity.LOW || 0,
          bySeverity.MEDIUM || 0,
          bySeverity.HIGH || 0,
          bySeverity.CRITICAL || 0
        ],
        backgroundColor: ["#2dd4bf", "#f59e0b", "#f97316", "#f43f5e"],
        borderRadius: 8
      }
    ]
  };
  const options = {
    ...commonOptions,
    plugins: { legend: { display: false } },
    scales: {
      x: { ticks: { color: "#94a3b8" }, grid: { display: false } },
      y: {
        beginAtZero: true,
        ticks: { color: "#94a3b8", precision: 0 },
        grid: { color: "rgba(30,44,72,0.55)" }
      }
    }
  };
  return (
    <div className="panel p-5">
      <h3 className="mb-3 text-sm font-bold text-slate-100">
        Incidents by Severity
      </h3>
      <div className="h-56">
        <Bar data={data} options={options} />
      </div>
    </div>
  );
}

export function TimelineLineChart({ timeline = [] }) {
  const data = {
    labels: timeline.map((t) => t.date),
    datasets: [
      {
        label: "Daily Alerts",
        data: timeline.map((t) => t.count),
        borderColor: "#2dd4bf",
        backgroundColor: "rgba(45, 212, 191, 0.16)",
        fill: true,
        tension: 0.35
      }
    ]
  };
  const options = {
    ...commonOptions,
    scales: {
      x: { ticks: { color: "#94a3b8" }, grid: { display: false } },
      y: {
        beginAtZero: true,
        ticks: { color: "#94a3b8", precision: 0 },
        grid: { color: "rgba(30,44,72,0.55)" }
      }
    }
  };
  return (
    <div className="panel p-5">
      <h3 className="mb-3 text-sm font-bold text-slate-100">
        Alert Trend Over Time
      </h3>
      <div className="h-56">
        {timeline.length ? (
          <Line data={data} options={options} />
        ) : (
          <div className="flex h-full items-center justify-center text-xs text-slate-500">
            No recorded incidents yet.
          </div>
        )}
      </div>
    </div>
  );
}
