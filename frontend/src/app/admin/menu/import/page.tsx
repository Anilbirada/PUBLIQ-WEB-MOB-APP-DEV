"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Upload,
  FileText,
  CheckCircle2,
  AlertTriangle,
  ArrowLeft,
  RefreshCw,
  Plus,
  Trash2,
  Eye,
  Send,
  Utensils,
  Wine,
} from "lucide-react";
import { API_BASE } from "@/lib/api";
import MenuPdfModal from "@/components/MenuPdfModal";

interface DraftItem {
  id: string;
  document_id: string;
  menu_type: "FOOD" | "BAR";
  category_name: string;
  item_name: string;
  size_qty: string | null;
  price: number | null;
  is_veg: boolean;
  needs_review: boolean;
  review_reason: string | null;
  is_included: boolean;
  page_number: number;
}

interface ActivePdfDoc {
  id: string;
  menu_type: "FOOD" | "BAR";
  original_filename: string;
  page_count: number;
  is_active: boolean;
  published_at: string | null;
  view_url: string;
  download_url: string;
  active_items_count: number;
}

export default function AdminPdfMenuImportPage() {
  const [activePdfs, setActivePdfs] = useState<{
    food: ActivePdfDoc | null;
    bar: ActivePdfDoc | null;
  }>({ food: null, bar: null });

  const [selectedType, setSelectedType] = useState<"FOOD" | "BAR">("BAR");
  const [draftDoc, setDraftDoc] = useState<ActivePdfDoc | null>(null);
  const [drafts, setDrafts] = useState<DraftItem[]>([]);
  const [filterMode, setFilterMode] = useState<"ALL" | "REVIEW" | "INCLUDED">("ALL");

  const [isUploading, setIsUploading] = useState<"FOOD" | "BAR" | null>(null);
  const [isPublishing, setIsPublishing] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [pdfModalType, setPdfModalType] = useState<"FOOD" | "BAR" | null>(null);

  // Manual new item form
  const [newCategory, setNewCategory] = useState("");
  const [newName, setNewName] = useState("");
  const [newSize, setNewSize] = useState("");
  const [newPrice, setNewPrice] = useState("");

  const backendOrigin = useMemo(() => API_BASE.replace(/\/api\/v1\/?$/, ""), []);

  const loadActivePdfs = async () => {
    try {
      const res = await fetch(`${API_BASE}/menu/pdf/active`);
      if (res.ok) {
        const data = await res.json();
        setActivePdfs({ food: data.food || null, bar: data.bar || null });
      }
    } catch (_) {}
  };

  const loadDrafts = async (mt: "FOOD" | "BAR") => {
    setErrorMsg(null);
    try {
      const res = await fetch(`${API_BASE}/menu/pdf/drafts/${mt}`);
      if (res.ok) {
        const data = await res.json();
        setDraftDoc(data.document || null);
        setDrafts(data.drafts || []);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to load drafts.");
    }
  };

  useEffect(() => {
    loadActivePdfs();
    loadDrafts(selectedType);
  }, [selectedType]);

  const handleUploadPdf = async (mt: "FOOD" | "BAR", file: File | null) => {
    if (!file) return;
    setIsUploading(mt);
    setErrorMsg(null);
    setStatusMsg(null);

    try {
      const formData = new FormData();
      formData.append("menu_type", mt);
      formData.append("uploaded_by", "Admin");
      formData.append("file", file);

      const res = await fetch(`${API_BASE}/menu/pdf/upload`, {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Upload failed");

      setSelectedType(mt);
      setDraftDoc(data.document);
      setDrafts(data.drafts || []);
      setStatusMsg(
        `Extracted ${data.stats?.total_extracted ?? 0} items from ${file.name} (${data.stats?.needs_review ?? 0} flagged for review). Review and click Publish when ready.`
      );
      await loadActivePdfs();
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to upload PDF.");
    } finally {
      setIsUploading(null);
    }
  };

  const handleUpdateDraft = async (id: string, patch: Partial<DraftItem>) => {
    try {
      const res = await fetch(`${API_BASE}/menu/pdf/drafts/items/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Update failed");
      setDrafts((prev) => prev.map((d) => (d.id === id ? data.item : d)));
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to update draft item.");
    }
  };

  const handleDeleteDraft = async (id: string) => {
    try {
      const res = await fetch(`${API_BASE}/menu/pdf/drafts/items/${id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setDrafts((prev) => prev.filter((d) => d.id !== id));
      }
    } catch (_) {}
  };

  const handleAddManualItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCategory.trim() || !newName.trim() || !newPrice) return;
    setErrorMsg(null);
    try {
      const res = await fetch(`${API_BASE}/menu/pdf/drafts/${selectedType}/items`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category_name: newCategory.trim(),
          item_name: newName.trim(),
          size_qty: newSize.trim() || null,
          price: Number(newPrice),
          is_veg: false,
          is_included: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Could not add item");
      setDrafts((prev) => [data.item, ...prev]);
      setNewName("");
      setNewSize("");
      setNewPrice("");
    } catch (err: any) {
      setErrorMsg(err?.message || "Could not add item.");
    }
  };

  const handlePublish = async () => {
    setIsPublishing(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch(`${API_BASE}/menu/pdf/publish/${selectedType}`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Publish failed");
      setStatusMsg(
        `${data.message} (${data.items_published} items, ${data.variants_published} size variants across ${data.categories_published} categories; historical orders preserved.)`
      );
      await loadActivePdfs();
      await loadDrafts(selectedType);
    } catch (err: any) {
      setErrorMsg(err?.message || "Publish failed.");
    } finally {
      setIsPublishing(false);
    }
  };

  const filteredDrafts = useMemo(() => {
    if (filterMode === "REVIEW") return drafts.filter((d) => d.needs_review);
    if (filterMode === "INCLUDED") return drafts.filter((d) => d.is_included);
    return drafts;
  }, [drafts, filterMode]);

  const reviewCount = useMemo(() => drafts.filter((d) => d.needs_review).length, [drafts]);
  const includedCount = useMemo(() => drafts.filter((d) => d.is_included).length, [drafts]);

  const modalDoc = pdfModalType === "FOOD" ? activePdfs.food : pdfModalType === "BAR" ? activePdfs.bar : null;

  return (
    <div className="space-y-8 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 text-slate-100">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-[#D4AF37]/25">
        <div className="flex items-center gap-4">
          <Link
            href="/admin/menu"
            className="p-2.5 rounded-full bg-[#0A111F] hover:bg-[#0F1626] border border-[#D4AF37]/30 text-[#D4AF37]"
          >
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <div>
            <span className="px-2.5 py-0.5 rounded-full bg-[#0F223D] text-[#38BDF8] text-[10px] font-bold uppercase tracking-wider border border-[#38BDF8]/30">
              Official PDF Menu Manager
            </span>
            <h1 className="font-serif text-2xl sm:text-3xl font-bold text-white mt-1">
              Food &amp; Bar Menu PDF Upload &amp; Publish
            </h1>
            <p className="text-xs text-slate-300 mt-1">
              Upload official Food or Bar PDFs, verify extracted items &amp; exact prices, and publish to the live text-only customer menu without deleting historical orders.
            </p>
          </div>
        </div>
      </div>

      {statusMsg && (
        <div className="p-4 rounded-2xl bg-emerald-950/70 border border-emerald-500/50 text-emerald-200 flex items-center gap-3 text-xs font-medium">
          <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div className="p-4 rounded-2xl bg-rose-950/70 border border-rose-500/50 text-rose-200 flex items-center gap-3 text-xs font-medium">
          <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Food & Bar PDF Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {(["FOOD", "BAR"] as const).map((mt) => {
          const info = mt === "FOOD" ? activePdfs.food : activePdfs.bar;
          const isSelected = selectedType === mt;
          return (
            <div
              key={mt}
              className={`rounded-2xl p-6 border transition-all ${
                isSelected
                  ? "bg-[#0F172A] border-[#D4AF37] shadow-[0_0_25px_rgba(212,175,55,0.15)]"
                  : "bg-[#0A111F] border-slate-800"
              }`}
            >
              <div className="flex items-start justify-between gap-4 mb-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-[#D4AF37]/15 border border-[#D4AF37]/40 flex items-center justify-center text-[#D4AF37]">
                    {mt === "FOOD" ? <Utensils className="w-5 h-5" /> : <Wine className="w-5 h-5" />}
                  </div>
                  <div>
                    <h2 className="font-serif text-lg font-bold text-white">
                      {mt === "FOOD" ? "Food Menu PDF" : "Bar Menu PDF"}
                    </h2>
                    <p className="text-xs text-slate-400">
                      {info
                        ? `${info.original_filename} • ${info.page_count} pages • ${info.active_items_count} active items`
                        : "No PDF uploaded yet"}
                    </p>
                  </div>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-full text-[10px] font-bold uppercase ${
                    info?.is_active
                      ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                      : "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                  }`}
                >
                  {info?.is_active ? "Published" : "Pending Upload"}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <label className="px-4 py-2.5 rounded-xl bg-[#D4AF37] hover:bg-[#e5c14d] text-slate-950 text-xs font-extrabold cursor-pointer flex items-center gap-2">
                  <Upload className="w-4 h-4" />
                  <span>{isUploading === mt ? "Extracting..." : `Upload ${mt === "FOOD" ? "Food" : "Bar"} PDF`}</span>
                  <input
                    type="file"
                    accept=".pdf,application/pdf"
                    className="hidden"
                    disabled={isUploading !== null}
                    onChange={(e) => handleUploadPdf(mt, e.target.files?.[0] || null)}
                  />
                </label>

                {info && (
                  <button
                    type="button"
                    onClick={() => setPdfModalType(mt)}
                    className="px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white flex items-center gap-1.5"
                  >
                    <Eye className="w-3.5 h-3.5 text-[#D4AF37]" />
                    <span>Preview PDF</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setSelectedType(mt)}
                  className={`px-3.5 py-2.5 rounded-xl text-xs font-semibold border ${
                    isSelected
                      ? "bg-slate-800 border-[#D4AF37]/60 text-[#D4AF37]"
                      : "bg-transparent border-slate-700 text-slate-300 hover:bg-slate-800"
                  }`}
                >
                  Review Drafts
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Draft Review & Publish Section */}
      <div className="bg-[#0A111F] border border-slate-800 rounded-2xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-serif text-xl font-bold text-white">
              Review Extracted {selectedType === "FOOD" ? "Food" : "Bar"} Items ({drafts.length})
            </h2>
            <p className="text-xs text-slate-400">
              {draftDoc
                ? `Latest upload: ${draftDoc.original_filename} • ${includedCount} included • ${reviewCount} flagged for review`
                : `Upload a ${selectedType.toLowerCase()} menu PDF above to extract items.`}
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {(["ALL", "REVIEW", "INCLUDED"] as const).map((fm) => (
              <button
                key={fm}
                type="button"
                onClick={() => setFilterMode(fm)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                  filterMode === fm
                    ? "bg-[#D4AF37] text-slate-950 border-[#D4AF37]"
                    : "bg-slate-900 text-slate-300 border-slate-700"
                }`}
              >
                {fm === "ALL"
                  ? `All (${drafts.length})`
                  : fm === "REVIEW"
                  ? `Needs Review (${reviewCount})`
                  : `Included (${includedCount})`}
              </button>
            ))}

            <button
              type="button"
              onClick={handlePublish}
              disabled={isPublishing || includedCount === 0}
              className="px-5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-700 text-slate-950 disabled:text-slate-400 text-xs font-extrabold flex items-center gap-2"
            >
              {isPublishing ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              <span>Publish {selectedType === "FOOD" ? "Food" : "Bar"} Menu</span>
            </button>
          </div>
        </div>

        {/* Add Manual Draft Item */}
        {draftDoc && (
          <form onSubmit={handleAddManualItem} className="grid grid-cols-1 sm:grid-cols-5 gap-2.5 bg-slate-900/70 p-3 rounded-xl border border-slate-800">
            <input
              type="text"
              placeholder="Category (e.g. Beer)"
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value)}
              className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
              required
            />
            <input
              type="text"
              placeholder="Item Name"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white sm:col-span-2"
              required
            />
            <input
              type="text"
              placeholder="Size/Qty (e.g. 650 ml BTL)"
              value={newSize}
              onChange={(e) => setNewSize(e.target.value)}
              className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
            />
            <div className="flex gap-2">
              <input
                type="number"
                step="0.01"
                placeholder="₹ Price"
                value={newPrice}
                onChange={(e) => setNewPrice(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                required
              />
              <button
                type="submit"
                className="px-3 py-2 rounded-lg bg-[#D4AF37] text-slate-950 text-xs font-bold flex items-center gap-1 shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add</span>
              </button>
            </div>
          </form>
        )}

        {/* Drafts Table */}
        <div className="overflow-x-auto max-h-[520px] border border-slate-800 rounded-xl">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-900 text-slate-300 sticky top-0 z-10">
              <tr>
                <th className="p-3">Include</th>
                <th className="p-3">Category</th>
                <th className="p-3">Item Name</th>
                <th className="p-3">Size / QTY</th>
                <th className="p-3">Price (₹)</th>
                <th className="p-3">Status</th>
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {filteredDrafts.map((d) => (
                <tr key={d.id} className={d.needs_review ? "bg-amber-950/25" : "hover:bg-slate-900/40"}>
                  <td className="p-3">
                    <input
                      type="checkbox"
                      checked={d.is_included}
                      onChange={(e) => handleUpdateDraft(d.id, { is_included: e.target.checked })}
                    />
                  </td>
                  <td className="p-3">
                    <input
                      type="text"
                      defaultValue={d.category_name}
                      onBlur={(e) =>
                        e.target.value !== d.category_name &&
                        handleUpdateDraft(d.id, { category_name: e.target.value })
                      }
                      className="bg-transparent border-b border-transparent focus:border-[#D4AF37] outline-none w-28 text-slate-200"
                    />
                  </td>
                  <td className="p-3">
                    <input
                      type="text"
                      defaultValue={d.item_name}
                      onBlur={(e) =>
                        e.target.value !== d.item_name &&
                        handleUpdateDraft(d.id, { item_name: e.target.value, needs_review: false })
                      }
                      className="bg-transparent border-b border-transparent focus:border-[#D4AF37] outline-none w-full min-w-[200px] font-medium text-white"
                    />
                  </td>
                  <td className="p-3">
                    <input
                      type="text"
                      defaultValue={d.size_qty || ""}
                      onBlur={(e) =>
                        e.target.value !== (d.size_qty || "") &&
                        handleUpdateDraft(d.id, { size_qty: e.target.value })
                      }
                      className="bg-transparent border-b border-transparent focus:border-[#D4AF37] outline-none w-28 text-slate-300"
                    />
                  </td>
                  <td className="p-3">
                    <input
                      type="number"
                      step="0.01"
                      defaultValue={d.price ?? ""}
                      onBlur={(e) => {
                        const val = parseFloat(e.target.value);
                        if (!isNaN(val) && val !== d.price) {
                          handleUpdateDraft(d.id, { price: val, needs_review: false });
                        }
                      }}
                      className="bg-slate-900 border border-slate-700 rounded px-2 py-1 w-20 text-amber-300 font-bold"
                    />
                  </td>
                  <td className="p-3">
                    {d.needs_review ? (
                      <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px] font-bold">
                        Needs Review
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-bold">
                        Verified
                      </span>
                    )}
                  </td>
                  <td className="p-3 text-right">
                    <button
                      type="button"
                      onClick={() => handleDeleteDraft(d.id)}
                      className="p-1.5 rounded hover:bg-rose-900/60 text-rose-400"
                      title="Delete draft item"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
              {filteredDrafts.length === 0 && (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-slate-400">
                    No draft items to display for {selectedType}.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <MenuPdfModal
        isOpen={pdfModalType !== null}
        onClose={() => setPdfModalType(null)}
        menuType={pdfModalType || "BAR"}
        pdfUrl={modalDoc?.view_url ? `${backendOrigin}${modalDoc.view_url}` : null}
        downloadUrl={modalDoc?.download_url ? `${backendOrigin}${modalDoc.download_url}` : null}
        filename={modalDoc?.original_filename}
        pageCount={modalDoc?.page_count}
      />
    </div>
  );
}
