"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Store, CheckCircle2, ArrowRight, Sparkles } from "lucide-react";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8001/api/v1";

export default function RestaurantOnboardingPage() {
  const router = useRouter();
  const [form, setForm] = useState({
    restaurant_name: "",
    owner_name: "",
    owner_email: "",
    owner_phone: "",
    password: "",
    outlet_name: "",
    address: "",
    city: "Bengaluru",
    gstin: "",
    upi_id: "",
    cgst_rate: "2.5",
    sgst_rate: "2.5",
    initial_tables: "6",
    currency: "INR",
    timezone_name: "Asia/Kolkata",
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<any>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`${API_BASE}/saas/onboarding/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          cgst_rate: Number(form.cgst_rate),
          sgst_rate: Number(form.sgst_rate),
          initial_tables: Number(form.initial_tables),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Onboarding failed");
      try {
        localStorage.setItem("publiq_auth_token", data.access_token);
        localStorage.setItem("publiq_auth_user", JSON.stringify({
          id: data.restaurant_id,
          fullName: form.owner_name,
          role: "SUPER_ADMIN",
          restaurantId: data.restaurant_id,
          outletId: data.outlet_id,
        }));
      } catch (_) {}
      setResult(data);
    } catch (err: any) {
      setError(err.message || "Registration failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-amber-50/40 py-12 px-4">
      <div className="max-w-3xl mx-auto bg-white rounded-3xl border border-amber-200/70 shadow-xl p-8 space-y-6">
        <div className="text-center space-y-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-amber-700 bg-amber-50 border border-amber-200 px-3 py-1 rounded-full">
            <Sparkles className="w-3.5 h-3.5" /> PUBLIQ Hospitality SaaS
          </span>
          <h1 className="text-3xl font-serif font-bold text-slate-900">
            Launch Your Restaurant &amp; Bar Workspace
          </h1>
          <p className="text-sm text-slate-500">
            Self-service onboarding: configure your restaurant, tax rules, tables, QR codes, and kitchen stations in one step.
          </p>
        </div>

        {result ? (
          <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-6 space-y-4 text-center">
            <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" />
            <h2 className="text-xl font-bold text-slate-900">Workspace Provisioned!</h2>
            <p className="text-xs text-slate-600">
              Restaurant ID: <span className="font-mono font-bold">{result.restaurant_id}</span> · Outlet Code: <span className="font-mono font-bold">{result.outlet_code}</span>
            </p>
            <p className="text-xs text-slate-600">
              Tables Created: {result.tables_created?.join(", ")}
            </p>
            <button
              onClick={() => router.push("/admin/enterprise")}
              className="px-6 py-3 rounded-xl bg-slate-900 text-amber-300 font-bold text-xs uppercase tracking-wider inline-flex items-center gap-2 cursor-pointer"
            >
              <span>Open Your ERP Command Center</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold">{error}</div>}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <input required placeholder="Restaurant / Bar Name *" value={form.restaurant_name} onChange={(e) => setForm({ ...form, restaurant_name: e.target.value })} className="px-4 py-2.5 rounded-xl border border-slate-300 text-sm" />
              <input required placeholder="Owner Full Name *" value={form.owner_name} onChange={(e) => setForm({ ...form, owner_name: e.target.value })} className="px-4 py-2.5 rounded-xl border border-slate-300 text-sm" />
              <input required type="email" placeholder="Owner Email *" value={form.owner_email} onChange={(e) => setForm({ ...form, owner_email: e.target.value })} className="px-4 py-2.5 rounded-xl border border-slate-300 text-sm" />
              <input required placeholder="Owner Mobile *" value={form.owner_phone} onChange={(e) => setForm({ ...form, owner_phone: e.target.value })} className="px-4 py-2.5 rounded-xl border border-slate-300 text-sm" />
              <input required type="password" minLength={6} placeholder="Admin Password (min 6 chars) *" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className="px-4 py-2.5 rounded-xl border border-slate-300 text-sm" />
              <input placeholder="First Branch / Outlet Name" value={form.outlet_name} onChange={(e) => setForm({ ...form, outlet_name: e.target.value })} className="px-4 py-2.5 rounded-xl border border-slate-300 text-sm" />
              <input placeholder="Business Address" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="px-4 py-2.5 rounded-xl border border-slate-300 text-sm" />
              <input placeholder="GSTIN (Optional)" value={form.gstin} onChange={(e) => setForm({ ...form, gstin: e.target.value })} className="px-4 py-2.5 rounded-xl border border-slate-300 text-sm" />
              <input placeholder="Merchant UPI ID (Optional)" value={form.upi_id} onChange={(e) => setForm({ ...form, upi_id: e.target.value })} className="px-4 py-2.5 rounded-xl border border-slate-300 text-sm" />
              <input type="number" min={1} max={50} placeholder="Initial Tables (e.g. 6)" value={form.initial_tables} onChange={(e) => setForm({ ...form, initial_tables: e.target.value })} className="px-4 py-2.5 rounded-xl border border-slate-300 text-sm" />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full py-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-amber-300 font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer"
            >
              <Store className="w-4 h-4" />
              <span>{loading ? "Provisioning Workspace..." : "Create Restaurant Workspace & Go Live"}</span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
