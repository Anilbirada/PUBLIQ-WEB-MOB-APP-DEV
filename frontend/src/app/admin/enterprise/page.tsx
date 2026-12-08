"use client";

import React, { useEffect, useState } from "react";
import {
  Layers, Bot, FileSpreadsheet, Printer, Wine, Package,
  Users, Globe, MessageSquare, Calculator, Building2, Download, Send, RefreshCw
} from "lucide-react";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8001/api/v1";

type TabKey = "ai" | "reports" | "pos_kds" | "bar_inv" | "integrations" | "outlets";

export default function PubliqEnterpriseHubPage() {
  const [activeTab, setActiveTab] = useState<TabKey>("ai");
  const [token, setToken] = useState<string>("");

  // AI BI State
  const [aiQuestion, setAiQuestion] = useState<string>("What were today's total sales?");
  const [aiAnswer, setAiAnswer] = useState<any>(null);
  const [aiLoading, setAiLoading] = useState(false);

  // 84 Reports State
  const [reports, setReports] = useState<any[]>([]);
  const [reportFilter, setReportFilter] = useState<string>("");
  const [selectedReportData, setSelectedReportData] = useState<any>(null);

  // KDS Stations & Printers
  const [stations, setStations] = useState<any[]>([]);
  const [printers, setPrinters] = useState<any[]>([]);

  // Bar Analytics & Inventory Alerts
  const [barAnalytics, setBarAnalytics] = useState<any>(null);
  const [invAlerts, setInvAlerts] = useState<any>(null);

  // Integrations (Aggregators, Tally)
  const [aggregators, setAggregators] = useState<any>(null);
  const [tallyExports, setTallyExports] = useState<any[]>([]);

  // Multi-Outlet
  const [outletSummary, setOutletSummary] = useState<any>(null);

  // Interactive POS Coupons & Held Bills + Tally Action
  const [coupons, setCoupons] = useState<any[]>([]);
  const [heldBills, setHeldBills] = useState<any[]>([]);
  const [newCouponCode, setNewCouponCode] = useState("");
  const [newCouponPct, setNewCouponPct] = useState("10");
  const [actionMsg, setActionMsg] = useState("");

  useEffect(() => {
    try {
      const t = localStorage.getItem("publiq_auth_token") || "";
      setToken(t);
    } catch (_) {}
  }, []);

  const authHeaders = () => ({
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  });

  useEffect(() => {
    if (!token) return;
    if (activeTab === "reports" && reports.length === 0) {
      fetch(`${API_BASE}/enterprise/reports/catalog`, { headers: authHeaders() })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => d && setReports(d.reports || []))
        .catch(() => {});
    } else if (activeTab === "pos_kds") {
      fetch(`${API_BASE}/enterprise/kds/stations`, { headers: authHeaders() })
        .then((r) => (r.ok ? r.json() : []))
        .then((d) => Array.isArray(d) && setStations(d))
        .catch(() => {});
      fetch(`${API_BASE}/enterprise/kds/printers`, { headers: authHeaders() })
        .then((r) => (r.ok ? r.json() : []))
        .then((d) => Array.isArray(d) && setPrinters(d))
        .catch(() => {});
      fetch(`${API_BASE}/enterprise/pos/coupons`, { headers: authHeaders() })
        .then((r) => (r.ok ? r.json() : []))
        .then((d) => Array.isArray(d) && setCoupons(d))
        .catch(() => {});
      fetch(`${API_BASE}/enterprise/pos/bills/held`, { headers: authHeaders() })
        .then((r) => (r.ok ? r.json() : []))
        .then((d) => Array.isArray(d) && setHeldBills(d))
        .catch(() => {});
    } else if (activeTab === "bar_inv") {
      fetch(`${API_BASE}/enterprise/bar/analytics`, { headers: authHeaders() })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => d && setBarAnalytics(d))
        .catch(() => {});
      fetch(`${API_BASE}/enterprise/inventory/alerts`, { headers: authHeaders() })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => d && setInvAlerts(d))
        .catch(() => {});
    } else if (activeTab === "integrations") {
      fetch(`${API_BASE}/enterprise/aggregators/connectors`, { headers: authHeaders() })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => d && setAggregators(d))
        .catch(() => {});
      fetch(`${API_BASE}/enterprise/tally/exports`, { headers: authHeaders() })
        .then((r) => (r.ok ? r.json() : []))
        .then((d) => Array.isArray(d) && setTallyExports(d))
        .catch(() => {});
    } else if (activeTab === "outlets") {
      fetch(`${API_BASE}/enterprise/outlets/consolidated-dashboard`, { headers: authHeaders() })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => d && setOutletSummary(d))
        .catch(() => {});
    }
  }, [activeTab, token]);

  const askAi = async () => {
    if (!aiQuestion.trim()) return;
    setAiLoading(true);
    try {
      const res = await fetch(`${API_BASE}/enterprise/ai/query`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ question: aiQuestion }),
      });
      if (res.ok) {
        setAiAnswer(await res.json());
      }
    } finally {
      setAiLoading(false);
    }
  };

  const runReport = async (code: string) => {
    const res = await fetch(`${API_BASE}/enterprise/reports/run/${code}`, { headers: authHeaders() });
    if (res.ok) setSelectedReportData(await res.json());
  };

  const filteredReports = reports.filter(
    (r) =>
      r.name.toLowerCase().includes(reportFilter.toLowerCase()) ||
      r.category.toLowerCase().includes(reportFilter.toLowerCase()) ||
      r.code.toLowerCase().includes(reportFilter.toLowerCase())
  );

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-amber-50/40 p-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 bg-white border border-amber-200/70 rounded-2xl p-6 shadow-xs">
        <div>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-full">
            <Layers className="w-3.5 h-3.5" /> PUBLIQ 3.0 Enterprise ERP
          </span>
          <h1 className="text-2xl font-serif font-bold text-slate-900 mt-2">
            Unified Hospitality Command Center
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Real-time POS, KDS Stations, Bar Analytics, FIFO/FEFO Inventory, 84 Reports, Aggregators, Tally &amp; AI Intelligence
          </p>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { key: "ai", label: "AI Intelligence", icon: Bot },
          { key: "reports", label: `84 Reports Engine`, icon: FileSpreadsheet },
          { key: "pos_kds", label: "KDS Stations & Printers", icon: Printer },
          { key: "bar_inv", label: "Bar & Inventory Alerts", icon: Wine },
          { key: "integrations", label: "Zomato / Swiggy / Tally", icon: Globe },
          { key: "outlets", label: "Multi-Outlet Owner View", icon: Building2 },
        ].map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.key;
          return (
            <button
              key={t.key}
              onClick={() => setActiveTab(t.key as TabKey)}
              className={`px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 transition cursor-pointer ${
                active
                  ? "bg-slate-900 text-amber-300 shadow-md"
                  : "bg-white text-slate-700 border border-slate-200 hover:border-amber-300"
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: AI INTELLIGENCE */}
      {activeTab === "ai" && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4 shadow-xs">
          <h2 className="font-serif font-bold text-lg text-slate-900 flex items-center gap-2">
            <Bot className="w-5 h-5 text-amber-600" /> AI Restaurant Intelligence (Real DB Data)
          </h2>
          <div className="flex flex-wrap gap-2">
            {[
              "What were today's total sales?",
              "Which drinks are selling fastest?",
              "Which ingredients are running low?",
              "What is the monthly food cost percentage?",
            ].map((q) => (
              <button
                key={q}
                onClick={() => setAiQuestion(q)}
                className="text-xs px-3 py-1.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100 cursor-pointer"
              >
                {q}
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            <input
              value={aiQuestion}
              onChange={(e) => setAiQuestion(e.target.value)}
              className="flex-1 px-4 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900"
              placeholder="Ask about sales, food cost, low stock, or forecasts..."
            />
            <button
              onClick={askAi}
              disabled={aiLoading}
              className="px-5 py-2.5 rounded-xl bg-slate-900 text-amber-300 font-bold text-xs uppercase tracking-wider flex items-center gap-2 cursor-pointer"
            >
              <Send className="w-4 h-4" /> {aiLoading ? "Querying..." : "Ask AI"}
            </button>
          </div>
          {aiAnswer && (
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2">
              <p className="text-sm font-semibold text-slate-900">{aiAnswer.answer}</p>
              <div className="text-[11px] text-slate-500 flex flex-wrap gap-4">
                <span>Period: <strong>{aiAnswer.reporting_period}</strong></span>
                <span>Source: <strong>{aiAnswer.data_source}</strong></span>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: 84 REPORTS */}
      {activeTab === "reports" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
            <input
              value={reportFilter}
              onChange={(e) => setReportFilter(e.target.value)}
              placeholder="Search 84 reports (Sales, GST, Inventory...)"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
            />
            <div className="max-h-96 overflow-y-auto space-y-1.5">
              {filteredReports.map((r) => (
                <button
                  key={r.code}
                  onClick={() => runReport(r.code)}
                  className="w-full text-left p-2.5 rounded-xl border border-slate-100 hover:border-amber-300 hover:bg-amber-50/40 text-xs cursor-pointer"
                >
                  <div className="font-bold text-slate-900">{r.name}</div>
                  <div className="text-[10px] text-slate-500">{r.category} · {r.code}</div>
                </button>
              ))}
            </div>
          </div>
          <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-6">
            {selectedReportData ? (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="font-bold text-lg text-slate-900">{selectedReportData.report?.name}</h3>
                    <p className="text-[11px] text-slate-500">Data Source: {selectedReportData.data_source}</p>
                  </div>
                  <a
                    href={`${API_BASE}/enterprise/reports/run/${selectedReportData.report?.code}?export_format=csv`}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" /> CSV
                  </a>
                </div>
                <pre className="bg-slate-50 p-3 rounded-xl text-xs overflow-auto max-h-80 border border-slate-200">
                  {JSON.stringify(selectedReportData.summary, null, 2)}
                </pre>
                <p className="text-xs text-slate-600">Total matching rows: {selectedReportData.total_rows}</p>
              </div>
            ) : (
              <p className="text-sm text-slate-500">Select any of the {reports.length || 84} reports on the left to execute against live database transactions.</p>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: KDS STATIONS & PRINTERS */}
      {activeTab === "pos_kds" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-3">
            <h3 className="font-bold text-base text-slate-900">Configured Kitchen Stations ({stations.length})</h3>
            {stations.map((s) => (
              <div key={s.id} className="flex justify-between items-center p-3 rounded-xl bg-slate-50 border border-slate-100 text-xs">
                <div>
                  <span className="font-bold text-slate-900">{s.name}</span>
                  <span className="ml-2 text-slate-500">({s.code})</span>
                </div>
                <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 font-bold">SLA {s.sla_minutes}m</span>
              </div>
            ))}
          </div>
          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-3">
            <h3 className="font-bold text-base text-slate-900">POS Coupons ({coupons.length}) &amp; Held Bills ({heldBills.length})</h3>
            {actionMsg && <p className="text-xs text-emerald-700 font-semibold">{actionMsg}</p>}
            <div className="flex gap-2">
              <input value={newCouponCode} onChange={(e) => setNewCouponCode(e.target.value)} placeholder="Coupon Code" className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs flex-1" />
              <input value={newCouponPct} onChange={(e) => setNewCouponPct(e.target.value)} type="number" placeholder="%" className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs w-20" />
              <button
                onClick={async () => {
                  const res = await fetch(`${API_BASE}/enterprise/pos/coupons`, {
                    method: "POST",
                    headers: authHeaders(),
                    body: JSON.stringify({ code: newCouponCode, discount_type: "PERCENT", discount_value: Number(newCouponPct || 10) }),
                  });
                  if (res.ok) {
                    const c = await res.json();
                    setCoupons((prev) => [c, ...prev]);
                    setNewCouponCode("");
                    setActionMsg(`Coupon ${c.code} created.`);
                  }
                }}
                className="px-3 py-1.5 rounded-lg bg-slate-900 text-amber-300 text-xs font-bold cursor-pointer"
              >
                Create
              </button>
            </div>
            <div className="space-y-1.5 max-h-40 overflow-y-auto">
              {heldBills.map((hb) => (
                <div key={hb.id} className="flex justify-between items-center p-2 rounded-lg bg-slate-50 border border-slate-100 text-xs">
                  <span>Table {hb.table_number || "POS"} · ₹{hb.subtotal}</span>
                  <button
                    onClick={async () => {
                      const r = await fetch(`${API_BASE}/enterprise/pos/bills/${hb.id}/resume`, { method: "POST", headers: authHeaders() });
                      if (r.ok) setHeldBills((prev) => prev.filter((x) => x.id !== hb.id));
                    }}
                    className="px-2 py-1 rounded bg-emerald-600 text-white text-[10px] font-bold cursor-pointer"
                  >
                    Resume
                  </button>
                </div>
              ))}
            </div>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-3">
            <h3 className="font-bold text-base text-slate-900">Physical Thermal / Network Printers ({printers.length})</h3>
            {printers.length === 0 ? (
              <p className="text-xs text-slate-500">No physical printers registered yet. Digital KDS tickets operate independently.</p>
            ) : (
              printers.map((p) => (
                <div key={p.id} className="flex justify-between items-center p-3 rounded-xl bg-slate-50 border border-slate-100 text-xs">
                  <span><strong>{p.name}</strong> ({p.protocol})</span>
                  <span className="px-2 py-0.5 rounded bg-slate-200 text-slate-700 font-bold">{p.connection_status}</span>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 4: BAR ANALYTICS & INVENTORY ALERTS */}
      {activeTab === "bar_inv" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-2">
            <h3 className="font-bold text-base text-slate-900">Bar Stock &amp; Peg Analytics</h3>
            <pre className="bg-slate-50 p-3 rounded-xl text-xs overflow-auto max-h-72 border border-slate-200">
              {JSON.stringify(barAnalytics, null, 2)}
            </pre>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-2">
            <h3 className="font-bold text-base text-slate-900">FIFO / FEFO Low-Stock &amp; Expiry Alerts</h3>
            <pre className="bg-slate-50 p-3 rounded-xl text-xs overflow-auto max-h-72 border border-slate-200">
              {JSON.stringify(invAlerts, null, 2)}
            </pre>
          </div>
        </div>
      )}

      {/* TAB 5: INTEGRATIONS */}
      {activeTab === "integrations" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-3">
            <h3 className="font-bold text-base text-slate-900">Zomato &amp; Swiggy Connectors</h3>
            {(aggregators?.connectors || []).map((c: any) => (
              <div key={c.id} className="flex justify-between items-center p-3 rounded-xl bg-slate-50 border border-slate-100 text-xs">
                <span className="font-bold">{c.platform}</span>
                <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 font-bold">{c.status} ({c.mode})</span>
              </div>
            ))}
          </div>
          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-3">
            <h3 className="font-bold text-base text-slate-900">Tally Accounting Export Batches ({tallyExports.length})</h3>
            {tallyExports.slice(0, 5).map((b: any) => (
              <div key={b.id} className="flex justify-between items-center p-3 rounded-xl bg-slate-50 border border-slate-100 text-xs">
                <span>{b.voucher_type} ({b.period_start}..{b.period_end})</span>
                <span className="font-bold">₹{b.total_amount} · {b.status}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 6: MULTI-OUTLET */}
      {activeTab === "outlets" && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-3">
          <h3 className="font-bold text-base text-slate-900">Multi-Outlet Consolidated Owner Dashboard</h3>
          <pre className="bg-slate-50 p-3 rounded-xl text-xs overflow-auto max-h-80 border border-slate-200">
            {JSON.stringify(outletSummary, null, 2)}
          </pre>
        </div>
      )}
    </div>
  );
}
