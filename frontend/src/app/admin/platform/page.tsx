"use client";

import React, { useEffect, useState } from "react";
import { ShieldCheck, Building2, Activity } from "lucide-react";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8001/api/v1";

export default function PlatformSuperAdminPage() {
  const [tenants, setTenants] = useState<any[]>([]);
  const [health, setHealth] = useState<any>(null);

  useEffect(() => {
    const token = typeof window !== "undefined" ? localStorage.getItem("publiq_auth_token") || "" : "";
    const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
    fetch(`${API_BASE}/saas/platform/tenants`, { headers })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setTenants(d.tenants || []))
      .catch(() => {});
    fetch(`${API_BASE}/saas/platform/health`, { headers })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setHealth(d))
      .catch(() => {});
  }, []);

  return (
    <div className="p-6 space-y-6 bg-slate-50 min-h-screen">
      <div className="bg-white rounded-2xl border border-slate-200 p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-widest text-amber-700">Platform Governance</span>
          <h1 className="text-2xl font-serif font-bold text-slate-900 flex items-center gap-2 mt-1">
            <ShieldCheck className="w-6 h-6 text-amber-600" /> PUBLIQ SaaS Platform Admin
          </h1>
        </div>
        {health && (
          <div className="flex gap-4 text-xs">
            <span className="px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-800 font-bold flex items-center gap-1.5">
              <Activity className="w-3.5 h-3.5" /> {health.status} · {health.restaurants_count} Tenants · {health.outlets_count} Outlets
            </span>
          </div>
        )}
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-3">
        <h2 className="font-bold text-base text-slate-900 flex items-center gap-2">
          <Building2 className="w-4 h-4 text-slate-600" /> Registered Restaurant Tenants ({tenants.length})
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 uppercase">
                <th className="py-2 pr-4">Restaurant</th>
                <th className="py-2 pr-4">Owner</th>
                <th className="py-2 pr-4">Outlets</th>
                <th className="py-2 pr-4">Plan</th>
                <th className="py-2 pr-4">Status</th>
              </tr>
            </thead>
            <tbody>
              {tenants.map((t) => (
                <tr key={t.restaurant_id} className="border-b border-slate-100">
                  <td className="py-2.5 pr-4 font-bold text-slate-900">{t.name}</td>
                  <td className="py-2.5 pr-4 text-slate-600">{t.owner_name || "—"}</td>
                  <td className="py-2.5 pr-4">{t.outlets_count}</td>
                  <td className="py-2.5 pr-4 font-mono">{t.plan_name}</td>
                  <td className="py-2.5 pr-4">
                    <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold">{t.status}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
