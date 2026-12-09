"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  FileText,
  Search,
  ShoppingBag,
  Plus,
  Minus,
  RefreshCw,
  Utensils,
  Wine,
  ShieldAlert,
  CheckCircle2,
  ArrowRight,
  Sparkles,
} from "lucide-react";

import { api, API_BASE } from "../../lib/api";
import { useCart } from "../../context/CartContext";
import { useTableSession } from "../../context/TableSessionContext";
import MenuPdfModal from "../../components/MenuPdfModal";
import { PubliqLogo } from "../../components/PubliqLogo";

interface MenuVariant {
  id: string;
  name: string;
  price_delta: number;
  is_default: boolean;
}

interface MenuItemType {
  id: string;
  category_id: string;
  name: string;
  slug: string;
  description?: string | null;
  base_price: number;
  is_veg: boolean;
  is_alcohol: boolean;
  menu_type?: string;
  serving_size?: string | null;
  is_available: boolean;
  variants?: MenuVariant[];
}

interface MenuCategoryType {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
  display_order: number;
  is_alcohol: boolean;
  menu_type?: string;
  is_active: boolean;
  items: MenuItemType[];
}

interface ActivePdfInfo {
  id: string;
  menu_type: "FOOD" | "BAR";
  original_filename: string;
  page_count: number;
  view_url: string;
  download_url: string;
  active_items_count: number;
}

export default function DigitalMenuPage() {
  const { tableNumber } = useTableSession();
  const { items: cartItems, itemCount, subtotal, addItem, updateItemQuantity, removeItem } = useCart();

  const [categories, setCategories] = useState<MenuCategoryType[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);

  const [activeMenuTab, setActiveMenuTab] = useState<"FOOD" | "DRINKS">("DRINKS");
  const [selectedCategorySlug, setSelectedCategorySlug] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [dietaryFilter, setDietaryFilter] = useState<"ALL" | "VEG" | "NON_VEG">("ALL");
  const [availableOnly, setAvailableOnly] = useState<boolean>(true);

  // Per-item selected variant & pending quantity before Add to Cart
  const [selectedVariantByItem, setSelectedVariantByItem] = useState<Record<string, string>>({});
  const [pendingQtyByKey, setPendingQtyByKey] = useState<Record<string, number>>({});
  const [notice, setNotice] = useState<string | null>(null);

  // Age verification acknowledgement for Bar ordering
  const [isAgeVerified, setIsAgeVerified] = useState<boolean>(false);

  // Official PDF state (Food vs Bar strictly separated)
  const [activePdfs, setActivePdfs] = useState<{
    food: ActivePdfInfo | null;
    bar: ActivePdfInfo | null;
  }>({ food: null, bar: null });
  const [pdfModalType, setPdfModalType] = useState<"FOOD" | "BAR" | null>(null);

  const backendOrigin = useMemo(() => {
    return API_BASE.replace(/\/api\/v1\/?$/, "");
  }, []);

  const loadData = async (manual = false) => {
    if (manual) setIsRefreshing(true);
    try {
      const [menuRes, pdfRes] = await Promise.allSettled([
        api.getMenu({ include_unavailable: true }),
        fetch(`${API_BASE}/menu/pdf/active`).then((r) => (r.ok ? r.json() : null)),
      ]);

      if (menuRes.status === "fulfilled" && Array.isArray(menuRes.value)) {
        setCategories(menuRes.value);
        // If Food items exist and user didn't pass tab=DRINKS, default to FOOD; otherwise DRINKS if BAR items exist
        const hasFood = menuRes.value.some(
          (c: MenuCategoryType) => (c.menu_type || (c.is_alcohol ? "BAR" : "FOOD")) === "FOOD" && c.items?.length > 0
        );
        const params = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
        if (!params?.get("tab") && !params?.get("category")) {
          setActiveMenuTab(hasFood ? "FOOD" : "DRINKS");
        }
      }

      if (pdfRes.status === "fulfilled" && pdfRes.value) {
        setActivePdfs({
          food: pdfRes.value.food || null,
          bar: pdfRes.value.bar || null,
        });
      }

      // If Render backend is waking from cold start and returned empty, auto-retry once
      if (
        (menuRes.status !== "fulfilled" || !Array.isArray(menuRes.value) || menuRes.value.length === 0) &&
        !manual
      ) {
        setTimeout(() => {
          loadData(true);
        }, 3500);
      }
    } catch (_) {
      // Never populate sample/dummy fallback items
    } finally {
      setIsLoading(false);
      if (manual) {
        setNotice("Menu synchronized with official restaurant catalogue.");
        setTimeout(() => setNotice(null), 2500);
        setTimeout(() => setIsRefreshing(false), 400);
      }
    }
  };

  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const urlTab = params.get("tab")?.toUpperCase();
      const urlCategory = params.get("category")?.toLowerCase().trim();
      if (urlTab === "FOOD" || urlTab === "DRINKS") {
        setActiveMenuTab(urlTab);
      } else if (urlCategory) {
        const drinkKeys = ["beer", "brandy", "gin", "liqueur", "rum", "tequila", "vodka", "whisky", "rtd", "wine", "drink"];
        setActiveMenuTab(drinkKeys.some((k) => urlCategory.includes(k)) ? "DRINKS" : "FOOD");
        setSelectedCategorySlug(urlCategory);
      }
      if (localStorage.getItem("publiq_age_verified_21") === "true") {
        setIsAgeVerified(true);
      }
    }
    loadData(false);
  }, []);

  const handleConfirmAge = () => {
    setIsAgeVerified(true);
    if (typeof window !== "undefined") {
      localStorage.setItem("publiq_age_verified_21", "true");
    }
  };

  const isCategoryBar = (cat: MenuCategoryType) => {
    if (cat.menu_type) return cat.menu_type.toUpperCase() === "BAR";
    return Boolean(cat.is_alcohol);
  };

  const tabCategories = useMemo(() => {
    return categories.filter((cat) => {
      const isBar = isCategoryBar(cat);
      if (activeMenuTab === "FOOD" && isBar) return false;
      if (activeMenuTab === "DRINKS" && !isBar) return false;
      return cat.items && cat.items.length > 0;
    });
  }, [categories, activeMenuTab]);

  const displayedCategories = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tabCategories
      .filter((cat) => {
        if (selectedCategorySlug === "all") return true;
        return (
          cat.slug.toLowerCase() === selectedCategorySlug.toLowerCase() ||
          cat.name.toLowerCase() === selectedCategorySlug.toLowerCase()
        );
      })
      .map((cat) => ({
        ...cat,
        items: (cat.items || []).filter((item) => {
          if (availableOnly && !item.is_available) return false;
          if (activeMenuTab === "FOOD") {
            if (dietaryFilter === "VEG" && !item.is_veg) return false;
            if (dietaryFilter === "NON_VEG" && item.is_veg) return false;
          }
          if (q && !item.name.toLowerCase().includes(q)) return false;
          return true;
        }),
      }))
      .filter((cat) => cat.items.length > 0);
  }, [tabCategories, selectedCategorySlug, availableOnly, activeMenuTab, dietaryFilter, searchQuery]);

  const getActiveVariant = (item: MenuItemType): MenuVariant | undefined => {
    if (!item.variants || item.variants.length === 0) return undefined;
    const chosenId = selectedVariantByItem[item.id];
    if (chosenId) {
      const found = item.variants.find((v) => v.id === chosenId);
      if (found) return found;
    }
    return item.variants.find((v) => v.is_default) || item.variants[0];
  };

  const getCartEntry = (itemId: string, variantId?: string) => {
    return cartItems.find(
      (ci) => ci.item_id === itemId && (ci.variant_id || undefined) === (variantId || undefined)
    );
  };

  const getSelectionKey = (itemId: string, variantId?: string) => `${itemId}::${variantId || "base"}`;

  const handlePendingDelta = (key: string, delta: number) => {
    setPendingQtyByKey((prev) => {
      const current = prev[key] ?? 1;
      const next = Math.max(1, current + delta);
      return { ...prev, [key]: next };
    });
  };

  const handleAddToCart = async (item: MenuItemType, variant?: MenuVariant) => {
    if (!item.is_available) {
      setNotice(`"${item.name}" is currently unavailable.`);
      setTimeout(() => setNotice(null), 2500);
      return;
    }
    if (item.is_alcohol && !isAgeVerified) {
      setNotice("Please confirm you are 21+ years of age before ordering alcoholic beverages.");
      setTimeout(() => setNotice(null), 3500);
      return;
    }

    const key = getSelectionKey(item.id, variant?.id);
    const qtyToAdd = pendingQtyByKey[key] ?? 1;

    try {
      await addItem({
        item_id: item.id,
        variant_id: variant?.id,
        quantity: qtyToAdd,
      });
      setPendingQtyByKey((prev) => ({ ...prev, [key]: 1 }));
      setNotice(`Added ${qtyToAdd} × ${item.name}${variant ? ` (${variant.name})` : ""} to cart`);
      setTimeout(() => setNotice(null), 2200);
    } catch (err: any) {
      setNotice(err?.message || "Could not add item to cart.");
      setTimeout(() => setNotice(null), 3000);
    }
  };

  const formatPdfUrl = (relUrl?: string | null) => {
    if (!relUrl) return null;
    if (relUrl.startsWith("http")) return relUrl;
    return `${backendOrigin}${relUrl}`;
  };

  const modalPdfInfo = pdfModalType === "FOOD" ? activePdfs.food : pdfModalType === "BAR" ? activePdfs.bar : null;
  const fallbackStaticPdf =
    pdfModalType === "FOOD"
      ? "/menus/publiq-food-menu.pdf"
      : pdfModalType === "BAR"
      ? "/menus/publiq-bar-menu.pdf"
      : null;
  const resolvedModalPdfUrl = formatPdfUrl(modalPdfInfo?.view_url) || fallbackStaticPdf;
  const resolvedModalDownloadUrl = formatPdfUrl(modalPdfInfo?.download_url) || fallbackStaticPdf;

  return (
    <div className="min-h-screen bg-white text-slate-900 pb-28">
      {/* Pure White Sticky Menu Toolbar with Official PUBLIQ Logo & Gradient Accents */}
      <header className="bg-white/95 backdrop-blur-md text-slate-900 border-b border-slate-200 sticky top-0 z-30 shadow-xs">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <PubliqLogo variant="full" size="sm" href="/" />
            {tableNumber && (
              <span className="px-3 py-1 rounded-full bg-gradient-to-r from-emerald-500 to-teal-600 text-white text-xs font-bold shadow-xs">
                Table {tableNumber}
              </span>
            )}
          </div>

          {/* Official PDF Buttons + Cart */}
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setPdfModalType("FOOD")}
              className="px-3 sm:px-4 py-2 rounded-xl bg-white hover:bg-blue-50 border border-slate-200 hover:border-blue-300 text-xs sm:text-sm font-bold text-slate-800 flex items-center gap-1.5 transition-all shadow-2xs"
            >
              <FileText className="w-4 h-4 text-blue-600" />
              <span>View Food Menu</span>
            </button>

            <button
              type="button"
              onClick={() => setPdfModalType("BAR")}
              className="px-3 sm:px-4 py-2 rounded-xl bg-white hover:bg-purple-50 border border-slate-200 hover:border-purple-300 text-xs sm:text-sm font-bold text-slate-800 flex items-center gap-1.5 transition-all shadow-2xs"
            >
              <FileText className="w-4 h-4 text-purple-600" />
              <span>View Bar Menu</span>
            </button>

            <button
              type="button"
              onClick={() => loadData(true)}
              className="p-2.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-600"
              title="Refresh Menu"
            >
              <RefreshCw className={`w-4 h-4 ${isRefreshing ? "animate-spin text-blue-600" : ""}`} />
            </button>

            <Link
              href="/checkout"
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 hover:opacity-95 text-white text-xs sm:text-sm font-bold flex items-center gap-2 transition-all shadow-md shadow-indigo-500/25"
            >
              <ShoppingBag className="w-4 h-4" />
              <span>Cart ({itemCount})</span>
              {subtotal > 0 && <span>• ₹{subtotal.toFixed(0)}</span>}
            </Link>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-3 sm:px-6 pt-6 space-y-6">
        {/* Page Heading */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <h1 className="publiq-page-title">
              Digital <span className="gradient-text-blue">Food &amp; Bar</span> Ordering
            </h1>
            <p className="text-sm sm:text-base text-slate-600 mt-1">
              Official restaurant prices • Direct table ordering with instant kitchen &amp; bar routing
            </p>
          </div>
        </div>

        {/* Toast Notice */}
        {notice && (
          <div className="fixed top-20 right-4 z-40 max-w-sm bg-gradient-to-r from-blue-600 to-purple-600 text-white px-4 py-3 rounded-xl shadow-xl text-xs sm:text-sm font-semibold flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-200 shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        {/* Order Mode Switcher: Order Food vs Order Drinks */}
        <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="inline-flex p-1 rounded-xl bg-slate-100 border border-slate-200 self-start">
              <button
                type="button"
                onClick={() => {
                  setActiveMenuTab("FOOD");
                  setSelectedCategorySlug("all");
                }}
                className={`px-5 py-2.5 rounded-lg text-sm font-bold flex items-center gap-2 transition-all ${
                  activeMenuTab === "FOOD"
                    ? "bg-gradient-to-r from-orange-500 to-pink-500 text-white shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Utensils className="w-4 h-4" />
                <span>Order Food</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveMenuTab("DRINKS");
                  setSelectedCategorySlug("all");
                }}
                className={`px-5 py-2.5 rounded-lg text-sm font-bold flex items-center gap-2 transition-all ${
                  activeMenuTab === "DRINKS"
                    ? "bg-gradient-to-r from-blue-600 to-purple-600 text-white shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Wine className="w-4 h-4" />
                <span>Order Drinks</span>
              </button>
            </div>

            {/* Search & Filters */}
            <div className="flex flex-wrap items-center gap-2 flex-1 sm:justify-end">
              <div className="relative flex-1 sm:flex-initial sm:w-64">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={activeMenuTab === "FOOD" ? "Search dishes..." : "Search drinks, brands..."}
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:bg-white"
                />
              </div>

              {activeMenuTab === "FOOD" && (
                <div className="inline-flex rounded-xl border border-slate-200 overflow-hidden text-xs font-semibold">
                  {(["ALL", "VEG", "NON_VEG"] as const).map((df) => (
                    <button
                      key={df}
                      type="button"
                      onClick={() => setDietaryFilter(df)}
                      className={`px-3 py-2 ${
                        dietaryFilter === df
                          ? "bg-slate-900 text-white"
                          : "bg-white text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      {df === "ALL" ? "All" : df === "VEG" ? "Veg" : "Non-Veg"}
                    </button>
                  ))}
                </div>
              )}

              <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 cursor-pointer px-2">
                <input
                  type="checkbox"
                  checked={availableOnly}
                  onChange={(e) => setAvailableOnly(e.target.checked)}
                  className="rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                />
                <span>In Stock Only</span>
              </label>
            </div>
          </div>

          {/* Category Filter Pills */}
          {tabCategories.length > 0 && (
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setSelectedCategorySlug("all")}
                className={`px-3.5 py-1.5 rounded-full text-xs font-bold whitespace-nowrap border transition-colors ${
                  selectedCategorySlug === "all"
                    ? "bg-gradient-to-r from-blue-600 to-purple-600 text-white border-transparent shadow-xs"
                    : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                }`}
              >
                All Categories ({tabCategories.reduce((s, c) => s + c.items.length, 0)})
              </button>
              {tabCategories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategorySlug(cat.slug)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap border transition-colors ${
                    selectedCategorySlug === cat.slug
                      ? "bg-gradient-to-r from-cyan-500 to-blue-600 text-white border-transparent shadow-xs"
                      : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  {cat.name} ({cat.items.length})
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Age Verification Banner for Bar Ordering */}
        {activeMenuTab === "DRINKS" && !isAgeVerified && (
          <div className="bg-amber-50 border border-amber-300 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
            <div className="flex items-start gap-3">
              <ShieldAlert className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Legal Drinking Age Verification (21+)
                </h3>
                <p className="text-xs text-slate-700 mt-0.5">
                  Alcoholic beverages are served strictly to guests aged 21 and above. Waiter &amp; Bar verification applies at table service.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleConfirmAge}
              className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-amber-300 text-xs font-bold whitespace-nowrap shrink-0"
            >
              I Confirm I am 21+
            </button>
          </div>
        )}

        {/* Menu List (Text-Only, Zero Product Images) */}
        {isLoading ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-sm text-slate-500">
            Loading official restaurant menu...
          </div>
        ) : displayedCategories.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center mx-auto">
              <Sparkles className="w-6 h-6 text-amber-600" />
            </div>
            <div className="max-w-md mx-auto space-y-1.5">
              <h3 className="font-serif text-lg font-bold text-slate-900">
                {activeMenuTab === "FOOD"
                  ? "Official Food Menu PDF Not Uploaded Yet"
                  : "No Matching Drinks Found"}
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                {activeMenuTab === "FOOD"
                  ? "Sample food items have been removed. Once the restaurant uploads and publishes the official Food Menu PDF, all dishes and exact prices will appear here."
                  : "Try clearing your search filter or selecting another Bar category."}
              </p>
            </div>
            <div className="flex items-center justify-center gap-3 pt-1">
              {activeMenuTab === "FOOD" && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveMenuTab("DRINKS");
                    setSelectedCategorySlug("all");
                  }}
                  className="px-4 py-2 rounded-xl bg-slate-900 text-amber-300 text-xs font-bold"
                >
                  Browse Official Bar Menu
                </button>
              )}
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 text-xs font-semibold"
                >
                  Clear Search
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            {displayedCategories.map((cat) => (
              <section
                key={cat.id}
                className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden"
              >
                <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                  <div>
                    <h2 className="font-serif text-base sm:text-lg font-bold text-slate-900">
                      {cat.name}
                    </h2>
                    {cat.description && (
                      <p className="text-[11px] text-slate-500">{cat.description}</p>
                    )}
                  </div>
                  <span className="text-xs font-bold text-slate-500 bg-white px-2.5 py-1 rounded-full border border-slate-200">
                    {cat.items.length} {cat.items.length === 1 ? "item" : "items"}
                  </span>
                </div>

                <div className="divide-y divide-slate-100">
                  {cat.items.map((item) => {
                    const activeVariant = getActiveVariant(item);
                    const exactPrice = Number(item.base_price) + Number(activeVariant?.price_delta || 0);
                    const cartEntry = getCartEntry(item.id, activeVariant?.id);
                    const selKey = getSelectionKey(item.id, activeVariant?.id);
                    const pendingQty = pendingQtyByKey[selKey] ?? 1;

                    return (
                      <div
                        key={item.id}
                        className="px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-amber-50/30 transition-colors"
                      >
                        {/* Left: Item Name + Size/Variant Pills */}
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            {!item.is_alcohol && (
                              <span
                                className={`inline-block w-2.5 h-2.5 rounded-full border ${
                                  item.is_veg
                                    ? "bg-emerald-600 border-emerald-700"
                                    : "bg-rose-600 border-rose-700"
                                }`}
                                title={item.is_veg ? "Vegetarian" : "Non-Vegetarian"}
                              />
                            )}
                            <span className="font-semibold text-sm sm:text-base text-slate-900">
                              {item.name}
                            </span>
                            {!item.is_available && (
                              <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-700 text-[10px] font-bold uppercase">
                                Unavailable
                              </span>
                            )}
                          </div>

                          {/* Size / Variant Selector */}
                          {item.variants && item.variants.length > 0 ? (
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {item.variants.map((v) => {
                                const isSel = activeVariant?.id === v.id;
                                const vPrice = Number(item.base_price) + Number(v.price_delta || 0);
                                return (
                                  <button
                                    key={v.id}
                                    type="button"
                                    onClick={() =>
                                      setSelectedVariantByItem((prev) => ({ ...prev, [item.id]: v.id }))
                                    }
                                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                                      isSel
                                        ? "bg-slate-900 text-amber-300 border-slate-900"
                                        : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                                    }`}
                                  >
                                    {v.name} • ₹{vPrice.toFixed(0)}
                                  </button>
                                );
                              })}
                            </div>
                          ) : item.serving_size ? (
                            <div className="text-xs text-slate-500 font-medium">{item.serving_size}</div>
                          ) : null}
                        </div>

                        {/* Right: Exact Price + Quantity + Add to Cart */}
                        <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                          <div className="text-base sm:text-lg font-extrabold text-slate-900 tabular-nums min-w-[68px] sm:text-right">
                            ₹{exactPrice.toFixed(0)}
                          </div>

                          {cartEntry ? (
                            <div className="flex items-center gap-1.5 bg-slate-900 text-white rounded-xl p-1">
                              <button
                                type="button"
                                onClick={() =>
                                  cartEntry.quantity <= 1
                                    ? removeItem(cartEntry.id)
                                    : updateItemQuantity(cartEntry.id, cartEntry.quantity - 1)
                                }
                                className="w-7 h-7 rounded-lg hover:bg-slate-800 flex items-center justify-center"
                                aria-label="Decrease quantity"
                              >
                                <Minus className="w-3.5 h-3.5" />
                              </button>
                              <span className="w-6 text-center text-xs font-bold text-amber-300 tabular-nums">
                                {cartEntry.quantity}
                              </span>
                              <button
                                type="button"
                                onClick={() => updateItemQuantity(cartEntry.id, cartEntry.quantity + 1)}
                                className="w-7 h-7 rounded-lg hover:bg-slate-800 flex items-center justify-center"
                                aria-label="Increase quantity"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center gap-2">
                              <div className="flex items-center border border-slate-200 rounded-xl bg-slate-50">
                                <button
                                  type="button"
                                  onClick={() => handlePendingDelta(selKey, -1)}
                                  className="w-7 h-8 flex items-center justify-center text-slate-600 hover:text-slate-900"
                                  aria-label="Decrease pending quantity"
                                >
                                  <Minus className="w-3 h-3" />
                                </button>
                                <span className="w-6 text-center text-xs font-bold tabular-nums">
                                  {pendingQty}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handlePendingDelta(selKey, 1)}
                                  className="w-7 h-8 flex items-center justify-center text-slate-600 hover:text-slate-900"
                                  aria-label="Increase pending quantity"
                                >
                                  <Plus className="w-3 h-3" />
                                </button>
                              </div>

                              <button
                                type="button"
                                disabled={!item.is_available}
                                onClick={() => handleAddToCart(item, activeVariant)}
                                className="px-4 py-2 rounded-xl bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 hover:opacity-95 disabled:from-slate-200 disabled:to-slate-200 text-white disabled:text-slate-500 text-xs font-bold tracking-wide transition-all shadow-sm whitespace-nowrap"
                              >
                                ADD TO CART
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        )}
      </main>

      {/* Persistent Sticky Bottom Cart Bar (Pure White + Gradient CTA) */}
      <div className="fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 text-slate-900 shadow-[0_-4px_20px_rgba(15,23,42,0.06)]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-4">
          {itemCount > 0 ? (
            <>
              <div>
                <div className="text-xs font-semibold text-slate-500">
                  {itemCount} {itemCount === 1 ? "item" : "items"} in cart
                </div>
                <div className="text-base sm:text-lg font-extrabold gradient-text-blue">
                  Subtotal: ₹{subtotal.toFixed(2)}
                </div>
              </div>
              <Link
                href="/checkout"
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 hover:opacity-95 text-white text-xs sm:text-sm font-extrabold flex items-center gap-2 shadow-md shadow-teal-500/25 transition-all"
              >
                <span>Review Cart &amp; Order</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </>
          ) : (
            <div className="w-full flex items-center justify-between text-xs sm:text-sm text-slate-600">
              <span>Your cart is empty. Add food or drinks from the official menu above.</span>
              <Link href="/checkout" className="text-blue-600 font-bold hover:underline shrink-0 ml-2">
                View Cart
              </Link>
            </div>
          )}
        </div>
      </div>

      {/* Official PDF Viewer Modal (Food & Bar strictly separated) */}
      <MenuPdfModal
        isOpen={pdfModalType !== null}
        onClose={() => setPdfModalType(null)}
        menuType={pdfModalType || "BAR"}
        pdfUrl={resolvedModalPdfUrl}
        downloadUrl={resolvedModalDownloadUrl}
        filename={
          modalPdfInfo?.original_filename ||
          (pdfModalType === "FOOD" ? "PUBLIQ-Food-Menu.pdf" : "PUBLIQ-Bar-Menu.pdf")
        }
        pageCount={modalPdfInfo?.page_count || (pdfModalType === "FOOD" ? 4 : 8)}
      />
    </div>
  );
}
