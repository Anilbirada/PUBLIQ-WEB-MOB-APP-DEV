"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { 
  UtensilsCrossed, PlusCircle, Search, Filter, 
  Check, X, AlertTriangle, EyeOff, Sparkles, Clock, FileSpreadsheet, RefreshCw
} from "lucide-react";
import { api } from "@/lib/api";

interface MenuItemAdmin {
  id: string;
  name: string;
  category: string;
  type: "FOOD" | "BEVERAGE";
  price: number;
  is_veg: boolean;
  is_available: boolean;
  prep_time_minutes: number;
  description: string;
}

const INITIAL_MENU: MenuItemAdmin[] = [
  {
    id: "item-1",
    name: "Charcoal Kalmi Kebab",
    category: "Starters",
    type: "FOOD",
    price: 440,
    is_veg: false,
    is_available: true,
    prep_time_minutes: 18,
    description: "Tender chicken drumsticks steeped in roasted gram flour, hung curd and Kashmiri saffron."
  },
  {
    id: "item-2",
    name: "Old Delhi Butter Chicken",
    category: "Main Course",
    type: "FOOD",
    price: 490,
    is_veg: false,
    is_available: true,
    prep_time_minutes: 20,
    description: "Smoked tandoori boneless chicken in a velvety San Marzano tomato gravy with churned butter."
  },
  {
    id: "item-3",
    name: "PUBLIQ 24-Hour Dal Makhani",
    category: "Main Course",
    type: "FOOD",
    price: 375,
    is_veg: true,
    is_available: true,
    prep_time_minutes: 12,
    description: "Slow-simmered black lentils cooked overnight on tandoor embers with churned white butter."
  },
  {
    id: "item-4",
    name: "Truffle Malai Paneer Tikka",
    category: "Starters",
    type: "FOOD",
    price: 420,
    is_veg: true,
    is_available: true,
    prep_time_minutes: 15,
    description: "Organic cottage cheese cubes infused with aromatic cardamom cream and Italian white truffle oil."
  },
  {
    id: "item-5",
    name: "Awadhi Gosht Dum Biryani",
    category: "Rice & Biryani",
    type: "FOOD",
    price: 590,
    is_veg: false,
    is_available: false, // 86'd
    prep_time_minutes: 25,
    description: "Prime mountain mutton cuts layered with aged Daawat Gold Basmati in a sealed earthen pot."
  },
  {
    id: "item-6",
    name: "Smoked Bourbon Old Fashioned",
    category: "Craft Cocktails",
    type: "BEVERAGE",
    price: 580,
    is_veg: true,
    is_available: true,
    prep_time_minutes: 5,
    description: "Buffalo Trace Bourbon, Angostura aromatic bitters, brown sugar cube, finished with oak smoke."
  },
  {
    id: "item-7",
    name: "Glenfiddich 12 Yrs Speyside (30ml Peg)",
    category: "Single Malt",
    type: "BEVERAGE",
    price: 650,
    is_veg: true,
    is_available: true,
    prep_time_minutes: 3,
    description: "Signature Speyside single malt whisky with notes of fresh pear and subtle oak."
  },
  {
    id: "item-8",
    name: "The Macallan 12 Yrs Sherry Oak (30ml)",
    category: "Single Malt",
    type: "BEVERAGE",
    price: 950,
    is_veg: true,
    is_available: true,
    prep_time_minutes: 3,
    description: "Matured exclusively in hand-picked Oloroso sherry seasoned oak casks from Jerez, Spain."
  },
  {
    id: "item-9",
    name: "Botanical Gin & Tonic (Bombay Sapphire)",
    category: "Craft Cocktails",
    type: "BEVERAGE",
    price: 480,
    is_veg: true,
    is_available: true,
    prep_time_minutes: 4,
    description: "Vapour-infused gin paired with artisan elderflower tonic and dehydrated citrus wheel."
  },
  {
    id: "item-10",
    name: "Chur-Chur Garlic Naan",
    category: "Breads",
    type: "FOOD",
    price: 110,
    is_veg: true,
    is_available: true,
    prep_time_minutes: 8,
    description: "Multi-layered flaky bread stuffed with roasted garlic cloves and brushed with clarified ghee."
  }
];

export default function MenuManagementPage() {
  const [menuItems, setMenuItems] = useState<MenuItemAdmin[]>(INITIAL_MENU);
  const [searchTerm, setSearchTerm] = useState("");
  const [typeFilter, setTypeFilter] = useState<"ALL" | "FOOD" | "BEVERAGE">("ALL");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [toastMsg, setToastMsg] = useState("");
  const [isSyncing, setIsSyncing] = useState(false);

  // Fetch real menu database items
  useEffect(() => {
    async function fetchDatabaseMenu() {
      try {
        const categories = await api.getMenu({ include_unavailable: true });
        if (categories && Array.isArray(categories) && categories.length > 0) {
          const flatItems: MenuItemAdmin[] = [];
          categories.forEach((cat: any) => {
            if (cat.items && Array.isArray(cat.items)) {
              cat.items.forEach((it: any) => {
                flatItems.push({
                  id: it.id,
                  name: it.name,
                  category: cat.name,
                  type: cat.is_alcohol || it.is_alcohol ? "BEVERAGE" : "FOOD",
                  price: it.base_price,
                  is_veg: it.is_veg,
                  is_available: it.is_available !== false,
                  prep_time_minutes: it.preparation_time_minutes || 15,
                  description: it.description || "",
                });
              });
            }
          });
          if (flatItems.length > 0) {
            setMenuItems(flatItems);
          }
        }
      } catch (err) {
        console.error("Failed to fetch menu items:", err);
      }
    }
    fetchDatabaseMenu();
  }, []);

  const toggleAvailability = async (id: string) => {
    const currentItem = menuItems.find(i => i.id === id);
    if (!currentItem) return;
    const nextState = !currentItem.is_available;

    // Optimistic UI update
    setMenuItems(prev => prev.map(item => {
      if (item.id === id) {
        return { ...item, is_available: nextState };
      }
      return item;
    }));

    setToastMsg(`${currentItem.name} is now ${nextState ? "ACTIVE on customer menus" : "86'd / OUT OF STOCK (Customers cannot click or order)"}`);
    setTimeout(() => setToastMsg(""), 3500);

    // Persist to backend database
    try {
      await api.toggleItemAvailability(id, nextState);
    } catch (err) {
      console.error("Failed to update availability on server:", err);
    }
  };

  const categories = ["ALL", ...Array.from(new Set(menuItems.map(m => m.category)))];

  const filtered = menuItems.filter(item => {
    const matchesSearch = item.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          item.description.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesType = typeFilter === "ALL" || item.type === typeFilter;
    const matchesCategory = categoryFilter === "ALL" || item.category === categoryFilter;
    return matchesSearch && matchesType && matchesCategory;
  });

  const totalFood = menuItems.filter(i => i.type === "FOOD").length;
  const totalBev = menuItems.filter(i => i.type === "BEVERAGE").length;
  const eightysixed = menuItems.filter(i => !i.is_available).length;

  return (
    <div className="space-y-6">
      {/* 1. Header Banner */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-[#0B1528]/80 border border-[#38BDF8]/25 rounded-3xl p-6 shadow-xl">
        <div>
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse"></span>
            <span className="text-xs uppercase tracking-widest text-[#38BDF8] font-bold flex items-center gap-1.5">
              <UtensilsCrossed className="w-4 h-4 text-[#38BDF8]" /> Centralized Menu & Stock Availability
            </span>
          </div>
          <h1 className="font-serif text-3xl font-bold text-slate-900 mt-1">
            Central Menu & Availability Control
          </h1>
          <p className="text-xs text-slate-300 mt-0.5">
            Real-time catalog pricing, prep timing, and instant 86&#39;d out-of-stock sync across Mobile Apps and QR Web.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Link
            href="/admin/menu/import"
            className="px-5 py-2.5 rounded-2xl bg-gradient-to-r from-[#D4AF37] to-[#B38728] text-[#070B12] font-black text-xs uppercase tracking-wider transition-all shadow-lg hover:shadow-[0_0_20px_rgba(212,175,55,0.4)] flex items-center gap-2"
          >
            <FileSpreadsheet className="w-4 h-4 text-[#070B12]" />
            <span>+ Import Excel / CSV Menu</span>
          </Link>
        </div>
      </div>

      {toastMsg && (
        <div className="p-4 bg-[#0F223D] border border-[#38BDF8] text-white rounded-2xl text-xs font-semibold flex items-center gap-2 shadow-xl">
          <Sparkles className="w-4 h-4 shrink-0 text-[#38BDF8]" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* 2. KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-[#0B1528]/80 border border-[#38BDF8]/20 rounded-2xl p-5 shadow-xl space-y-1">
          <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Total Menu Items</p>
          <div className="flex items-baseline justify-between">
            <span className="font-serif text-3xl font-bold text-slate-900">{menuItems.length}</span>
            <span className="text-xs font-semibold text-[#38BDF8] bg-[#070E1A] px-2 py-0.5 rounded-md border border-[#38BDF8]/30">Active Catalog</span>
          </div>
        </div>

        <div className="bg-[#0B1528]/80 border border-[#38BDF8]/20 rounded-2xl p-5 shadow-xl space-y-1">
          <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Kitchen Dishes</p>
          <div className="flex items-baseline justify-between">
            <span className="font-serif text-3xl font-bold text-slate-900">{totalFood}</span>
            <span className="text-xs font-semibold text-[#38BDF8] bg-[#070E1A] px-2 py-0.5 rounded-md border border-[#38BDF8]/30">KOT Routed</span>
          </div>
        </div>

        <div className="bg-[#0B1528]/80 border border-[#38BDF8]/20 rounded-2xl p-5 shadow-xl space-y-1">
          <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Bar Offerings</p>
          <div className="flex items-baseline justify-between">
            <span className="font-serif text-3xl font-bold text-slate-900">{totalBev}</span>
            <span className="text-xs font-semibold text-blue-600 bg-[#070E1A] px-2 py-0.5 rounded-md border border-slate-200">Bar Dispense</span>
          </div>
        </div>

        <div className="bg-[#0B1528]/80 border border-[#38BDF8]/20 rounded-2xl p-5 shadow-xl space-y-1">
          <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">86&#39;d / Out of Stock</p>
          <div className="flex items-baseline justify-between">
            <span className="font-serif text-3xl font-bold text-rose-400">{eightysixed}</span>
            <span className="text-xs font-semibold bg-rose-950/80 text-rose-300 px-2 py-0.5 rounded-md border border-rose-500/40">Hidden from Guests</span>
          </div>
        </div>
      </div>

      {/* 3. Search and Filters */}
      <div className="bg-[#0B1528]/80 border border-[#38BDF8]/20 rounded-3xl p-5 flex flex-col md:flex-row gap-3 items-center justify-between shadow-xl">
        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3.5" />
          <input
            type="text"
            placeholder="Search dish, cocktail, or ingredients..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full bg-[#070E1A] border border-[#38BDF8]/30 text-white placeholder-slate-400 text-xs pl-9 pr-3 py-2.5 rounded-xl focus:outline-none focus:border-[#38BDF8]"
          />
        </div>

        <div className="flex items-center gap-2 overflow-x-auto w-full md:w-auto pb-1 md:pb-0">
          <div className="flex bg-[#070E1A] p-1 rounded-2xl border border-[#38BDF8]/25 shrink-0">
            <button
              onClick={() => setTypeFilter("ALL")}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${typeFilter === "ALL" ? "bg-gradient-to-r from-[#0284C7] to-[#38BDF8] text-[#070B12] shadow-sm" : "text-slate-400 hover:text-white"}`}
            >
              All
            </button>
            <button
              onClick={() => setTypeFilter("FOOD")}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${typeFilter === "FOOD" ? "bg-gradient-to-r from-[#0284C7] to-[#38BDF8] text-[#070B12] shadow-sm" : "text-slate-400 hover:text-white"}`}
            >
              Food
            </button>
            <button
              onClick={() => setTypeFilter("BEVERAGE")}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${typeFilter === "BEVERAGE" ? "bg-gradient-to-r from-[#0284C7] to-[#38BDF8] text-[#070B12] shadow-sm" : "text-slate-400 hover:text-white"}`}
            >
              Bar
            </button>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto">
            {categories.map(cat => (
              <button
                key={cat}
                onClick={() => setCategoryFilter(cat)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
                  categoryFilter === cat 
                    ? "bg-gradient-to-r from-[#0284C7] to-[#38BDF8] text-[#070B12] shadow-sm" 
                    : "bg-[#070E1A] text-slate-300 hover:text-white border border-[#38BDF8]/20"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 4. Menu Items Table */}
      <div className="bg-[#0B1528]/80 border border-[#38BDF8]/25 rounded-3xl overflow-hidden shadow-xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#070E1A] text-[#38BDF8] uppercase tracking-wider border-b border-[#38BDF8]/20">
              <tr>
                <th className="py-3.5 px-5 font-bold">Item Details</th>
                <th className="py-3.5 px-4 font-bold">Category</th>
                <th className="py-3.5 px-4 font-bold text-center">Type</th>
                <th className="py-3.5 px-4 font-bold text-center">Dietary</th>
                <th className="py-3.5 px-4 font-bold text-center">Prep Time</th>
                <th className="py-3.5 px-4 font-bold text-right">Price</th>
                <th className="py-3.5 px-4 font-bold text-center">Guest Visibility</th>
                <th className="py-3.5 px-5 font-bold text-right">86&#39;d Switch</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#38BDF8]/15">
              {filtered.map(item => (
                <tr key={item.id} className="hover:bg-[#0E1D35]/60 transition-colors">
                  <td className="py-4 px-5 max-w-xs">
                    <div className="font-serif font-bold text-slate-900 text-sm">{item.name}</div>
                    <div className="text-[11px] text-slate-400 line-clamp-1 mt-0.5">{item.description}</div>
                  </td>
                  <td className="py-4 px-4">
                    <span className="inline-block px-2.5 py-0.5 rounded-md bg-[#070E1A] border border-[#38BDF8]/20 text-[#38BDF8] text-xs font-semibold">
                      {item.category}
                    </span>
                  </td>
                  <td className="py-4 px-4 text-center">
                    <span className={`inline-block px-2.5 py-1 rounded-full text-[10px] font-bold ${
                      item.type === "FOOD" 
                        ? "bg-amber-950/80 text-amber-300 border border-amber-500/40" 
                        : "bg-blue-950/80 text-sky-300 border border-sky-500/40"
                    }`}>
                      {item.type}
                    </span>
                  </td>
                  <td className="py-4 px-4 text-center">
                    {item.is_veg ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold text-emerald-400 bg-emerald-950/80 border border-emerald-500/40">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span> VEG
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold text-rose-400 bg-rose-950/80 border border-rose-500/40">
                        <span className="w-1.5 h-1.5 rounded-full bg-rose-400"></span> NON-VEG
                      </span>
                    )}
                  </td>
                  <td className="py-4 px-4 text-center text-slate-300">
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium">
                      <Clock className="w-3.5 h-3.5 text-[#38BDF8]" /> {item.prep_time_minutes}m
                    </span>
                  </td>
                  <td className="py-4 px-4 text-right font-serif font-bold text-slate-900 text-base">
                    ₹{item.price.toFixed(2)}
                  </td>
                  <td className="py-4 px-4 text-center">
                    {item.is_available ? (
                      <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-[10px] font-bold bg-emerald-950/80 text-emerald-400 border border-emerald-500/40">
                        <Check className="w-3 h-3 text-emerald-400" /> ONLINE
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-[10px] font-bold bg-rose-950/80 text-rose-400 border border-rose-500/40">
                        <EyeOff className="w-3 h-3 text-rose-400" /> 86&#39;D (OFFLINE)
                      </span>
                    )}
                  </td>
                  <td className="py-4 px-5 text-right">
                    <button
                      onClick={() => toggleAvailability(item.id)}
                      className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all shadow-sm ${
                        item.is_available 
                          ? "bg-rose-950/80 hover:bg-rose-900 text-rose-300 border border-rose-500/40" 
                          : "bg-emerald-950/80 hover:bg-emerald-900 text-emerald-300 border border-emerald-500/40"
                      }`}
                    >
                      {item.is_available ? "86 This Dish" : "Restore to Menu"}
                    </button>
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
