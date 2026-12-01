import React, { useEffect, useMemo, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { Search, UtensilsCrossed, AlertCircle, X } from "lucide-react";
import { getResolvedCloudApiUrl } from "../utils/printBridgeInstaller";
import { DEFAULT_ITEM_IMAGE, getBingImage } from "../utils/getImage";

const CURRENCY_SYMBOLS = {
  INR: "₹",
  USD: "$",
  EUR: "€",
  GBP: "£",
  AED: "AED ",
  SAR: "SAR ",
};

const PublicMenu = () => {
  const { shopId } = useParams();
  const [searchParams] = useSearchParams();
  const branchId = searchParams.get("branchId") || "";

  const [menuData, setMenuData] = useState({ shop: null, categories: [], items: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("ALL");
  const [searchTerm, setSearchTerm] = useState("");

  useEffect(() => {
    let active = true;
    const fetchMenu = async () => {
      setLoading(true);
      setError("");
      try {
        const apiBase = (process.env.REACT_APP_API_URL || getResolvedCloudApiUrl()).replace(/\/+$/, "");
        const qs = branchId ? `?branchId=${encodeURIComponent(branchId)}` : "";
        const res = await fetch(`${apiBase}/items/public-menu/${encodeURIComponent(shopId)}${qs}`);
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.message || "Unable to load menu");
        }
        if (active) {
          setMenuData({
            shop: data.shop || null,
            categories: Array.isArray(data.categories) ? data.categories : [],
            items: Array.isArray(data.items) ? data.items : [],
          });
        }
      } catch (err) {
        if (active) {
          setError(err.message || "Failed to load menu");
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    if (shopId) {
      fetchMenu();
    } else {
      setLoading(false);
      setError("Invalid menu link");
    }

    return () => {
      active = false;
    };
  }, [shopId, branchId]);

  const currencySymbol = CURRENCY_SYMBOLS[menuData.shop?.currency] || "₹";
  const formatPrice = (val) => `${currencySymbol}${Number(val || 0).toFixed(2)}`;

  const filteredItems = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return (menuData.items || [])
      .filter((item) => {
        if (selectedCategory !== "ALL" && item.categoryId !== selectedCategory) {
          return false;
        }
        if (q) {
          const nameMatch = (item.name || "").toLowerCase().includes(q);
          const descMatch = (item.description || "").toLowerCase().includes(q);
          const catMatch = (item.categoryName || "").toLowerCase().includes(q);
          return nameMatch || descMatch || catMatch;
        }
        return true;
      })
      .sort((a, b) => Number(Boolean(a.isOutOfStock)) - Number(Boolean(b.isOutOfStock)));
  }, [menuData.items, selectedCategory, searchTerm]);

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6">
        <div className="w-10 h-10 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin mb-3" />
        <p className="text-sm font-bold text-slate-600">Loading menu...</p>
      </div>
    );
  }

  if (error || !menuData.shop) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6 text-center">
        <div className="w-14 h-14 rounded-2xl bg-red-50 text-red-500 flex items-center justify-center mb-3">
          <AlertCircle size={28} />
        </div>
        <h1 className="text-lg font-black text-slate-800">Menu Unavailable</h1>
        <p className="text-sm text-slate-500 mt-1 max-w-sm">
          {error || "This shop menu could not be found."}
        </p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Standalone Shop Header (No navigation to any other pages) */}
      <header className="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-slate-200 px-4 py-3.5 shadow-xs">
        <div className="max-w-4xl mx-auto space-y-3">
          <div className="flex items-center gap-3">
            {menuData.shop.logoUrl ? (
              <img
                src={menuData.shop.logoUrl}
                alt={menuData.shop.name}
                className="w-10 h-10 rounded-xl object-cover border border-slate-200 shrink-0"
              />
            ) : (
              <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
                <UtensilsCrossed size={20} />
              </div>
            )}
            <div className="min-w-0">
              <h1 className="text-lg sm:text-xl font-black text-slate-900 truncate">
                {menuData.shop.name}
              </h1>
              <p className="text-[11px] font-bold uppercase tracking-wider text-indigo-600">
                Digital Menu
              </p>
            </div>
          </div>

          {/* Search */}
          <div className="relative">
            <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search dishes, drinks, categories..."
              className="w-full pl-10 pr-9 py-2.5 rounded-xl bg-slate-100 border border-transparent focus:border-indigo-500 focus:bg-white text-sm font-semibold outline-none transition-all"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                aria-label="Clear search"
              >
                <X size={16} />
              </button>
            )}
          </div>

          {/* Category Filter Pills */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
            <button
              type="button"
              onClick={() => setSelectedCategory("ALL")}
              className={`px-3.5 py-1.5 rounded-full text-xs font-black whitespace-nowrap transition-all border ${
                selectedCategory === "ALL"
                  ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                  : "bg-white text-slate-700 border-slate-200 hover:border-indigo-300"
              }`}
            >
              All ({menuData.items.length})
            </button>
            {menuData.categories.map((cat) => {
              const count = menuData.items.filter((i) => i.categoryId === cat._id).length;
              const active = selectedCategory === cat._id;
              return (
                <button
                  key={cat._id}
                  type="button"
                  onClick={() => setSelectedCategory(cat._id)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-black whitespace-nowrap transition-all border ${
                    active
                      ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                      : "bg-white text-slate-700 border-slate-200 hover:border-indigo-300"
                  }`}
                >
                  {cat.name} ({count})
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* Menu Items Grid (Read-only: NO quantities, NO cart/actions; Out of Stock badge shown) */}
      <main className="flex-1 max-w-4xl w-full mx-auto p-4">
        {filteredItems.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center">
            <p className="text-sm font-bold text-slate-500">No items match your filter.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {filteredItems.map((item) => {
              const hasVariants = Array.isArray(item.portionPricing) && item.portionPricing.length > 0;
              const minPrice = hasVariants
                ? Math.min(...item.portionPricing.map((p) => Number(p.price) || 0))
                : item.price;
              const maxPrice = hasVariants
                ? Math.max(...item.portionPricing.map((p) => Number(p.price) || 0))
                : item.price;

              return (
                <div
                  key={item._id}
                  aria-disabled={item.isOutOfStock ? "true" : undefined}
                  className={`rounded-2xl border p-3.5 flex flex-col justify-between gap-3 transition-all ${
                    item.isOutOfStock
                      ? "bg-slate-100/90 border-slate-200 opacity-55 grayscale cursor-not-allowed select-none"
                      : "bg-white border-slate-200 shadow-2xs"
                  }`}
                >
                  <div className="flex gap-3">
                    <img
                      src={item.image || item.imageUrl || getBingImage(item, { w: 200, h: 200 })}
                      alt={item.name}
                      loading="lazy"
                      onError={(e) => {
                        e.currentTarget.onerror = null;
                        e.currentTarget.src = DEFAULT_ITEM_IMAGE;
                      }}
                      className={`w-20 h-20 rounded-xl object-cover border border-slate-100 shrink-0 ${
                        item.isOutOfStock ? "grayscale opacity-75" : ""
                      }`}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-[10px] font-black uppercase tracking-wider text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-full">
                          {item.categoryName}
                        </span>
                        {item.isOutOfStock && (
                          <span className="text-[10px] font-black uppercase tracking-wider text-red-600 bg-red-50 border border-red-200 px-2 py-0.5 rounded-full shrink-0">
                            Out of Stock
                          </span>
                        )}
                      </div>
                      <h2 className="font-black text-sm text-slate-900 mt-1.5 leading-snug">
                        {item.name}
                      </h2>
                      {item.description && (
                        <p className="text-xs text-slate-500 mt-1 line-clamp-2">
                          {item.description}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Price / Variants (No stock quantities) */}
                  <div className="pt-2 border-t border-slate-100">
                    {hasVariants ? (
                      <div className="flex flex-wrap gap-1.5">
                        {item.portionPricing.map((p, idx) => (
                          <span
                            key={idx}
                            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-bold border ${
                              p.isOutOfStock
                                ? "bg-red-50/70 text-red-500 border-red-200 line-through"
                                : "bg-slate-50 text-slate-800 border-slate-200"
                            }`}
                          >
                            <span>{p.name}:</span>
                            <span className="font-black text-indigo-600">{formatPrice(p.price)}</span>
                          </span>
                        ))}
                      </div>
                    ) : (
                      <div className="flex items-center justify-between">
                        <span className="text-base font-black text-indigo-600">
                          {minPrice === maxPrice
                            ? formatPrice(minPrice)
                            : `${formatPrice(minPrice)} - ${formatPrice(maxPrice)}`}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
};

export default PublicMenu;
