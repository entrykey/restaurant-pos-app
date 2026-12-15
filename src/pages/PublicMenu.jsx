import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { Search, X, Plus, Minus, ShoppingCart, Check, Loader2, AlertCircle, ChevronLeft, ChevronRight, Tag, Info, ArrowRight } from "lucide-react";
import { getResolvedCloudApiUrl } from "../utils/printBridgeInstaller";
import { DEFAULT_ITEM_IMAGE, getBingImage } from "../utils/getImage";
import {
  formatOfferBadge,
  getOfferShortCondition,
  getOfferConditionsList,
  evaluatePublicMenuOffers,
} from "../utils/publicMenuOffers";

const CURRENCY_SYMBOLS = {
  INR: "₹",
  USD: "$",
  EUR: "€",
  GBP: "£",
  AED: "AED ",
  SAR: "SAR ",
};

const getCartKey = (itemId, portionName = "") => `${itemId}__${portionName || "BASE"}`;

const PublicMenu = () => {
  const { shopId } = useParams();
  const [searchParams] = useSearchParams();
  const branchId = searchParams.get("branchId") || "";

  const [menuData, setMenuData] = useState({ shop: null, categories: [], items: [], offers: [] });
  const [selectedOfferInfo, setSelectedOfferInfo] = useState(null);
  const [activeOfferIdx, setActiveOfferIdx] = useState(0);
  const [isScrolled, setIsScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      setIsScrolled(window.scrollY > 140);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("ALL");
  const [searchTerm, setSearchTerm] = useState("");
  const categoryScrollRef = useRef(null);
  const [catScrollState, setCatScrollState] = useState({ left: false, right: false });

  const updateCatScrollState = useCallback(() => {
    const el = categoryScrollRef.current;
    if (!el) return;
    setCatScrollState({
      left: el.scrollLeft > 4,
      right: el.scrollLeft + el.clientWidth < el.scrollWidth - 4,
    });
  }, []);

  useEffect(() => {
    updateCatScrollState();
    window.addEventListener("resize", updateCatScrollState);
    return () => window.removeEventListener("resize", updateCatScrollState);
  }, [menuData.categories, menuData.items, updateCatScrollState]);

  const scrollCategories = (direction) => {
    const el = categoryScrollRef.current;
    if (!el) return;
    el.scrollBy({ left: direction * 260, behavior: "smooth" });
  };

  // Cart & Checkout State
  const [cart, setCart] = useState([]);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [orderNotes, setOrderNotes] = useState("");
  const [placingOrder, setPlacingOrder] = useState(false);
  const [orderError, setOrderError] = useState("");
  const [confirmedOrder, setConfirmedOrder] = useState(null);

  const apiBase = useMemo(
    () => (process.env.REACT_APP_API_URL || getResolvedCloudApiUrl()).replace(/\/+$/, ""),
    []
  );

  useEffect(() => {
    let active = true;
    const fetchMenu = async () => {
      setLoading(true);
      setError("");
      try {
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
            offers: Array.isArray(data.offers) ? data.offers : [],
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
  }, [shopId, branchId, apiBase]);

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

  const addToCart = (item, portion = null) => {
    if (item.isOutOfStock || portion?.isOutOfStock) return;
    const portionName = portion?.name || "";
    const unitPrice = Number(portion ? portion.price : item.price) || 0;
    const key = getCartKey(item._id, portionName);

    setCart((prev) => {
      const existing = prev.find((c) => c.key === key);
      if (existing) {
        return prev.map((c) => (c.key === key ? { ...c, quantity: c.quantity + 1 } : c));
      }
      return [
        ...prev,
        {
          key,
          itemId: item._id,
          categoryId: item.categoryId || "",
          name: item.name,
          portionName,
          variantId: portion?._id || portion?.id || null,
          price: unitPrice,
          quantity: 1,
        },
      ];
    });
  };

  const updateCartQty = (key, delta) => {
    setCart((prev) =>
      prev
        .map((c) => (c.key === key ? { ...c, quantity: c.quantity + delta } : c))
        .filter((c) => c.quantity > 0)
    );
  };

  const removeFromCart = (key) => {
    setCart((prev) => prev.filter((c) => c.key !== key));
  };

  const cartSummary = useMemo(() => {
    const totalItems = cart.reduce((sum, c) => sum + c.quantity, 0);
    const totalAmount = cart.reduce((sum, c) => sum + c.price * c.quantity, 0);
    return { totalItems, totalAmount };
  }, [cart]);

  const offerEval = useMemo(
    () => evaluatePublicMenuOffers(menuData.offers, cart, cartSummary.totalAmount),
    [menuData.offers, cart, cartSummary.totalAmount]
  );

  const finalCartTotal = Math.max(0, cartSummary.totalAmount - offerEval.offerDiscountTotal);

  const handlePlaceOrder = async (e) => {
    e.preventDefault();
    setOrderError("");

    const cleanName = customerName.trim();
    const cleanPhone = customerPhone.trim();
    if (!cleanName) {
      setOrderError("Please enter your name.");
      return;
    }
    if (!cleanPhone || cleanPhone.length < 6) {
      setOrderError("Please enter a valid phone number.");
      return;
    }
    if (cart.length === 0) {
      setOrderError("Your cart is empty.");
      return;
    }

    setPlacingOrder(true);
    try {
      const res = await fetch(`${apiBase}/orders/public-menu`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          shopId,
          branchId: branchId || undefined,
          customerName: cleanName,
          customerPhone: cleanPhone,
          notes: orderNotes.trim() || undefined,
          items: cart.map((c) => ({
            itemId: c.itemId,
            quantity: c.quantity,
            portionName: c.portionName || undefined,
            variantId: c.variantId || undefined,
          })),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || "Failed to place order");
      }
      setConfirmedOrder(data);
      setCart([]);
      setOrderNotes("");
      setIsCartOpen(false);
    } catch (err) {
      setOrderError(err.message || "Unable to place order. Please try again.");
    } finally {
      setPlacingOrder(false);
    }
  };

  const renderCheckoutForm = () => (
    <form onSubmit={handlePlaceOrder} className="flex-1 flex flex-col overflow-hidden">
      <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
        {orderError && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs font-medium flex items-center gap-2">
            <AlertCircle size={15} className="shrink-0" />
            <span>{orderError}</span>
          </div>
        )}

        {/* Cart Items */}
        <div className="divide-y divide-slate-100">
          {cart.map((c) => (
            <div key={c.key} className="py-3 flex items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-sm text-slate-900 truncate">
                  {c.name}
                  {c.portionName ? <span className="ml-1.5 text-xs font-normal text-slate-500">({c.portionName})</span> : null}
                </p>
                <p className="text-xs text-slate-500 tabular-nums mt-0.5">
                  {formatPrice(c.price * c.quantity)}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <div className="inline-flex items-center border border-slate-300 rounded-lg bg-white overflow-hidden">
                  <button
                    type="button"
                    onClick={() => updateCartQty(c.key, -1)}
                    className="w-7 h-7 flex items-center justify-center text-slate-600 hover:bg-slate-100 cursor-pointer"
                  >
                    <Minus size={13} />
                  </button>
                  <span className="text-xs font-semibold text-slate-900 min-w-[22px] text-center tabular-nums">
                    {c.quantity}
                  </span>
                  <button
                    type="button"
                    onClick={() => updateCartQty(c.key, 1)}
                    className="w-7 h-7 flex items-center justify-center text-indigo-600 hover:bg-indigo-50 cursor-pointer"
                  >
                    <Plus size={13} />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => removeFromCart(c.key)}
                  className="text-xs text-slate-400 hover:text-red-600 px-1 cursor-pointer"
                  aria-label="Remove item"
                >
                  <X size={14} />
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* Available Offers in Cart */}
        {Array.isArray(menuData.offers) && menuData.offers.length > 0 && (
          <div className="space-y-2 pt-3 border-t border-slate-200">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                <Tag size={13} className="text-emerald-600" />
                <span>Available Offers</span>
              </p>
              {offerEval.offerDiscountTotal > 0 && (
                <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                  Saving {formatPrice(offerEval.offerDiscountTotal)}
                </span>
              )}
            </div>
            <div className="space-y-1.5">
              {menuData.offers.map((offer) => {
                const appliedAmt = offerEval.appliedOfferMap[offer._id] || 0;
                const isApplied = appliedAmt > 0;
                const minBill = Number(offer.condition?.minBillAmount) || 0;
                const needMore =
                  !isApplied && offer.condition?.applyOn === "BILL" && minBill > cartSummary.totalAmount
                    ? minBill - cartSummary.totalAmount
                    : 0;

                return (
                  <div
                    key={offer._id}
                    className={`p-2.5 rounded-xl border text-xs flex items-start justify-between gap-2 ${
                      isApplied
                        ? "bg-emerald-50/70 border-emerald-200"
                        : "bg-slate-50 border-slate-200"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[10px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-indigo-600 text-white">
                          {formatOfferBadge(offer, currencySymbol)}
                        </span>
                        <span className="font-semibold text-slate-900 truncate">{offer.name}</span>
                      </div>
                      <p className="text-[11px] text-slate-600 mt-0.5">
                        {isApplied
                          ? `Applied • You save ${formatPrice(appliedAmt)}`
                          : needMore > 0
                            ? `Add ${formatPrice(needMore)} more to unlock`
                            : getOfferShortCondition(offer, currencySymbol)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedOfferInfo(offer)}
                      className="p-1 text-slate-400 hover:text-indigo-600 shrink-0 cursor-pointer"
                      title="View offer conditions"
                      aria-label={`View conditions for ${offer.name}`}
                    >
                      <Info size={14} />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Customer Name & Phone Entry */}
        <div className="space-y-3 pt-4 border-t border-slate-200">
          <p className="text-xs font-semibold text-slate-700">Customer details</p>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Name <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              required
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="Enter your name"
              className="w-full px-3 py-2 rounded-lg bg-white border border-slate-300 focus:border-indigo-500 text-sm text-slate-900 outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Phone number <span className="text-red-500">*</span>
            </label>
            <input
              type="tel"
              required
              value={customerPhone}
              onChange={(e) => setCustomerPhone(e.target.value)}
              placeholder="Enter phone number"
              className="w-full px-3 py-2 rounded-lg bg-white border border-slate-300 focus:border-indigo-500 text-sm text-slate-900 outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Notes (optional)
            </label>
            <input
              type="text"
              value={orderNotes}
              onChange={(e) => setOrderNotes(e.target.value)}
              placeholder="Table number or cooking note"
              className="w-full px-3 py-2 rounded-lg bg-white border border-slate-300 focus:border-indigo-500 text-sm text-slate-900 outline-none"
            />
          </div>
        </div>
      </div>

      <div className="px-5 py-4 border-t border-slate-200 bg-slate-50 space-y-2.5">
        {offerEval.offerDiscountTotal > 0 && (
          <>
            <div className="flex items-center justify-between text-xs text-slate-600">
              <span>Subtotal</span>
              <span className="tabular-nums font-medium">{formatPrice(cartSummary.totalAmount)}</span>
            </div>
            <div className="flex items-center justify-between text-xs text-emerald-700 font-semibold">
              <span>Offer Discount</span>
              <span className="tabular-nums">-{formatPrice(offerEval.offerDiscountTotal)}</span>
            </div>
          </>
        )}
        <div className="flex items-center justify-between text-sm">
          <span className="font-medium text-slate-600">Total</span>
          <span className="text-lg font-bold text-slate-900 tabular-nums">{formatPrice(finalCartTotal)}</span>
        </div>

        <button
          type="submit"
          disabled={placingOrder || cart.length === 0}
          className="w-full py-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer transition-colors"
        >
          {placingOrder && <Loader2 size={16} className="animate-spin" />}
          {placingOrder ? "Placing Order..." : `Place Order • ${formatPrice(finalCartTotal)}`}
        </button>
      </div>
    </form>
  );

  if (loading) {
    return (
      <div className="min-h-screen w-full bg-slate-50 flex flex-col items-center justify-center p-6">
        <Loader2 size={28} className="animate-spin text-indigo-600 mb-2" />
        <p className="text-sm text-slate-600">Loading menu...</p>
      </div>
    );
  }

  if (error || !menuData.shop) {
    return (
      <div className="min-h-screen w-full bg-slate-50 flex flex-col items-center justify-center p-6 text-center">
        <AlertCircle size={32} className="text-red-600 mb-2" />
        <h1 className="text-lg font-bold text-slate-900">Menu Unavailable</h1>
        <p className="text-sm text-slate-500 mt-1 max-w-sm">
          {error || "This shop menu could not be found."}
        </p>
      </div>
    );
  }

  const shopInitial = (menuData.shop.name || "R").trim().charAt(0).toUpperCase();

  return (
    <div className="min-h-screen w-full bg-slate-50 text-slate-900 flex flex-col">
      {/* Scroll-Triggered Sticky Navbar (hidden initially at top of page) */}
      <header
        className={`fixed top-0 inset-x-0 z-30 w-full bg-white/95 backdrop-blur-md border-b border-slate-200 shadow-xs transition-all duration-300 ${
          isScrolled
            ? "translate-y-0 opacity-100"
            : "-translate-y-full opacity-0 pointer-events-none"
        }`}
      >
        <div className="w-full px-4 sm:px-6 lg:px-8 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            {menuData.shop.logoUrl ? (
              <img
                src={menuData.shop.logoUrl}
                alt={menuData.shop.name}
                className="w-10 h-10 rounded-lg object-cover border border-slate-200 shrink-0"
              />
            ) : (
              <div className="w-10 h-10 rounded-lg bg-indigo-600 text-white font-bold text-base flex items-center justify-center shrink-0">
                {shopInitial}
              </div>
            )}
            <div className="min-w-0">
              <h1 className="text-lg sm:text-xl font-bold text-slate-900 truncate">
                {menuData.shop.name}
              </h1>
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <span className="inline-flex items-center gap-1.5 text-emerald-600 font-medium">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  Open
                </span>
                <span>•</span>
                <span>{menuData.items.length} {menuData.items.length === 1 ? "item" : "items"}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden md:block relative w-72 lg:w-80">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search menu..."
                className="w-full pl-9 pr-8 py-2 rounded-lg bg-slate-100 border border-transparent focus:border-indigo-500 focus:bg-white text-sm outline-none transition-colors"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                  aria-label="Clear search"
                >
                  <X size={14} />
                </button>
              )}
            </div>

            {cartSummary.totalItems > 0 && (
              <button
                type="button"
                onClick={() => {
                  setOrderError("");
                  setIsCartOpen(true);
                }}
                className="lg:hidden flex items-center gap-2 px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
              >
                <ShoppingCart size={14} />
                <span>{cartSummary.totalItems}</span>
                <span>•</span>
                <span className="tabular-nums">{formatPrice(finalCartTotal)}</span>
              </button>
            )}
          </div>
        </div>

        {/* Mobile Search + Category Tabs */}
        <div className="w-full px-4 sm:px-6 lg:px-8 pb-3 space-y-2.5 md:space-y-0">
          <div className="md:hidden relative">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search menu..."
              className="w-full pl-9 pr-8 py-2 rounded-lg bg-slate-100 border border-transparent focus:border-indigo-500 focus:bg-white text-sm outline-none"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400"
              >
                <X size={14} />
              </button>
            )}
          </div>

          <div className="relative flex items-center gap-1.5">
            {catScrollState.left && (
              <button
                type="button"
                onClick={() => scrollCategories(-1)}
                aria-label="Scroll categories left"
                className="hidden sm:flex items-center justify-center w-8 h-8 rounded-full bg-white border border-slate-200 text-slate-600 hover:text-indigo-600 hover:border-indigo-300 shadow-xs shrink-0 transition-colors cursor-pointer"
              >
                <ChevronLeft size={16} />
              </button>
            )}

            <div
              ref={categoryScrollRef}
              onScroll={updateCatScrollState}
              className="flex-1 flex items-center gap-2 overflow-x-auto scroll-smooth py-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              <button
                type="button"
                onClick={() => setSelectedCategory("ALL")}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all cursor-pointer border ${
                  selectedCategory === "ALL"
                    ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                    : "bg-white text-slate-700 border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/50"
                }`}
              >
                <span>All</span>
                <span
                  className={`text-[11px] px-1.5 py-0.2 rounded-full tabular-nums ${
                    selectedCategory === "ALL"
                      ? "bg-white/20 text-white"
                      : "bg-slate-100 text-slate-500"
                  }`}
                >
                  {menuData.items.length}
                </span>
              </button>
              {menuData.categories.map((cat) => {
                const count = menuData.items.filter((i) => i.categoryId === cat._id).length;
                const active = selectedCategory === cat._id;
                return (
                  <button
                    key={cat._id}
                    type="button"
                    onClick={() => setSelectedCategory(cat._id)}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all cursor-pointer border ${
                      active
                        ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                        : "bg-white text-slate-700 border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/50"
                    }`}
                  >
                    <span className="capitalize">{String(cat.name || "").toLowerCase()}</span>
                    <span
                      className={`text-[11px] px-1.5 py-0.2 rounded-full tabular-nums ${
                        active
                          ? "bg-white/20 text-white"
                          : "bg-slate-100 text-slate-500"
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            {catScrollState.right && (
              <button
                type="button"
                onClick={() => scrollCategories(1)}
                aria-label="Scroll categories right"
                className="hidden sm:flex items-center justify-center w-8 h-8 rounded-full bg-white border border-slate-200 text-slate-600 hover:text-indigo-600 hover:border-indigo-300 shadow-xs shrink-0 transition-colors cursor-pointer"
              >
                <ChevronRight size={16} />
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Full-Screen Main Layout */}
      <div className="flex-1 w-full flex flex-col lg:flex-row">
        <main className={`flex-1 w-full p-4 sm:p-6 lg:p-8 ${cartSummary.totalItems > 0 ? "pb-24 lg:pb-8" : ""}`}>
          {/* Initial Welcome Hero (shown before scrolling) */}
          <section className="mb-6 rounded-3xl bg-gradient-to-br from-indigo-600 via-indigo-600 to-indigo-700 text-white p-6 sm:p-8 shadow-md relative overflow-hidden">
            <div className="relative z-10 flex flex-col md:flex-row md:items-center md:justify-between gap-5">
              <div className="flex items-start sm:items-center gap-4 min-w-0">
                {menuData.shop.logoUrl ? (
                  <img
                    src={menuData.shop.logoUrl}
                    alt={menuData.shop.name}
                    className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl object-cover border-2 border-white/30 bg-white shadow-sm shrink-0"
                  />
                ) : (
                  <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-white/15 border border-white/25 text-white font-black text-2xl flex items-center justify-center shrink-0">
                    {shopInitial}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full bg-white/15 border border-white/20 text-[11px] font-semibold mb-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                    <span>Open Now • {menuData.items.length} {menuData.items.length === 1 ? "item" : "items"}</span>
                  </div>
                  <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white truncate">
                    {menuData.shop.name}
                  </h1>
                  <p className="text-xs sm:text-sm text-indigo-100 mt-1 max-w-xl">
                    Glad you&apos;re here! Explore our catalog, unlock special offers, and place your order effortlessly.
                  </p>
                </div>
              </div>

              <div className="w-full md:w-72 lg:w-80 relative shrink-0">
                <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Search items, categories..."
                  className="w-full pl-10 pr-9 py-2.5 rounded-xl bg-white text-slate-900 placeholder:text-slate-400 text-sm shadow-sm outline-none focus:ring-2 focus:ring-white/40"
                />
                {searchTerm && (
                  <button
                    type="button"
                    onClick={() => setSearchTerm("")}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    aria-label="Clear search"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>
            </div>
          </section>

          {/* Inline Category Pills at Top of Page */}
          <div className="mb-5 flex items-center gap-2 overflow-x-auto py-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <button
              type="button"
              onClick={() => setSelectedCategory("ALL")}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all cursor-pointer border ${
                selectedCategory === "ALL"
                  ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                  : "bg-white text-slate-700 border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/50"
              }`}
            >
              <span>All</span>
              <span
                className={`text-[11px] px-1.5 py-0.2 rounded-full tabular-nums ${
                  selectedCategory === "ALL" ? "bg-white/20 text-white" : "bg-slate-100 text-slate-500"
                }`}
              >
                {menuData.items.length}
              </span>
            </button>
            {menuData.categories.map((cat) => {
              const count = menuData.items.filter((i) => i.categoryId === cat._id).length;
              const active = selectedCategory === cat._id;
              return (
                <button
                  key={cat._id}
                  type="button"
                  onClick={() => setSelectedCategory(cat._id)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all cursor-pointer border ${
                    active
                      ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                      : "bg-white text-slate-700 border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/50"
                  }`}
                >
                  <span className="capitalize">{String(cat.name || "").toLowerCase()}</span>
                  <span
                    className={`text-[11px] px-1.5 py-0.2 rounded-full tabular-nums ${
                      active ? "bg-white/20 text-white" : "bg-slate-100 text-slate-500"
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Full-Screen Attractive Offer Hero Banner (Swiggy-style card in Indigo/White theme) */}
          {Array.isArray(menuData.offers) && menuData.offers.length > 0 && (() => {
            const safeIdx = activeOfferIdx % menuData.offers.length;
            const heroOffer = menuData.offers[safeIdx];
            const appliedAmt = offerEval.appliedOfferMap[heroOffer._id] || 0;

            const condItemIds = (heroOffer.condition?.itemIds || []).map(String);
            const condCatIds = (heroOffer.condition?.categoryIds || []).map(String);
            const matchedVisualItem =
              menuData.items.find((it) => condItemIds.includes(String(it._id))) ||
              menuData.items.find((it) => condCatIds.includes(String(it.categoryId))) ||
              menuData.items[0];
            const heroImgSrc =
              matchedVisualItem?.image ||
              matchedVisualItem?.imageUrl ||
              getBingImage(
                matchedVisualItem || { name: heroOffer.name },
                { w: 360, h: 360, businessType: menuData.shop?.businessType || "" }
              );

            const handleExploreOffer = () => {
              if (condCatIds.length > 0) {
                setSelectedCategory(condCatIds[0]);
              } else if (matchedVisualItem?.categoryId && condItemIds.length > 0) {
                setSelectedCategory(matchedVisualItem.categoryId);
                setSearchTerm(matchedVisualItem.name || "");
              } else {
                setSelectedOfferInfo(heroOffer);
              }
            };

            return (
              <section className="mb-6 w-full rounded-[28px] bg-gradient-to-r from-indigo-600 via-indigo-600 to-indigo-700 p-3 sm:p-4 shadow-md">
                <div className="relative bg-white rounded-[22px] p-5 sm:p-7 lg:px-9 lg:py-7 shadow-sm flex items-center justify-between gap-4 sm:gap-8 overflow-hidden">
                  <div className="min-w-0 flex-1 space-y-2.5 sm:space-y-3 z-10">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-indigo-50 text-indigo-700 text-[11px] sm:text-xs font-extrabold uppercase tracking-wide">
                        <Tag size={12} />
                        {formatOfferBadge(heroOffer, currencySymbol)}
                      </span>
                      {appliedAmt > 0 && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-700 text-[11px] font-bold">
                          <Check size={12} />
                          Applied (-{formatPrice(appliedAmt)})
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => setSelectedOfferInfo(heroOffer)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-full border border-slate-200 text-slate-500 hover:text-indigo-600 hover:border-indigo-300 hover:bg-indigo-50/50 text-[11px] font-semibold cursor-pointer transition-colors"
                        title="Offer terms & conditions"
                        aria-label={`View conditions for ${heroOffer.name}`}
                      >
                        <Info size={13} />
                        <span className="hidden sm:inline">T&amp;C</span>
                      </button>
                    </div>

                    <div>
                      <h2 className="text-xl sm:text-2xl lg:text-3xl font-black tracking-tight text-slate-900 uppercase leading-tight">
                        {heroOffer.name}
                      </h2>
                      <p className="text-xs sm:text-sm font-semibold uppercase tracking-wide text-slate-500 mt-1">
                        {getOfferShortCondition(heroOffer, currencySymbol)}
                      </p>
                    </div>

                    <div className="pt-1 flex items-center gap-3 flex-wrap">
                      <button
                        type="button"
                        onClick={handleExploreOffer}
                        className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-bold shadow-sm cursor-pointer transition-all active:scale-95"
                      >
                        <span>Explore</span>
                        <ArrowRight size={15} />
                      </button>

                      {menuData.offers.length > 1 && (
                        <div className="flex items-center gap-1.5 ml-auto sm:ml-2">
                          <button
                            type="button"
                            onClick={() => setActiveOfferIdx((prev) => (prev - 1 + menuData.offers.length) % menuData.offers.length)}
                            className="w-7 h-7 rounded-full border border-slate-200 flex items-center justify-center text-slate-600 hover:border-indigo-400 hover:text-indigo-600 cursor-pointer"
                            aria-label="Previous offer"
                          >
                            <ChevronLeft size={14} />
                          </button>
                          <div className="flex items-center gap-1">
                            {menuData.offers.map((o, idx) => (
                              <button
                                key={o._id}
                                type="button"
                                onClick={() => setActiveOfferIdx(idx)}
                                aria-label={`Show offer ${idx + 1}`}
                                className={`h-1.5 rounded-full transition-all cursor-pointer ${
                                  idx === safeIdx ? "w-4 bg-indigo-600" : "w-1.5 bg-slate-300"
                                }`}
                              />
                            ))}
                          </div>
                          <button
                            type="button"
                            onClick={() => setActiveOfferIdx((prev) => (prev + 1) % menuData.offers.length)}
                            className="w-7 h-7 rounded-full border border-slate-200 flex items-center justify-center text-slate-600 hover:border-indigo-400 hover:text-indigo-600 cursor-pointer"
                            aria-label="Next offer"
                          >
                            <ChevronRight size={14} />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Right Visual Food Circle */}
                  <div className="w-24 h-24 sm:w-36 sm:h-36 lg:w-44 lg:h-44 rounded-full overflow-hidden border-4 border-indigo-50 bg-slate-100 shadow-md shrink-0">
                    <img
                      src={heroImgSrc}
                      alt={heroOffer.name}
                      onError={(e) => {
                        e.currentTarget.onerror = null;
                        e.currentTarget.src = DEFAULT_ITEM_IMAGE;
                      }}
                      className="w-full h-full object-cover"
                    />
                  </div>
                </div>
              </section>
            );
          })()}

          {filteredItems.length === 0 ? (
            <div className="bg-white rounded-xl border border-slate-200 p-12 text-center">
              <p className="text-sm font-medium text-slate-500">No items match your search.</p>
            </div>
          ) : (
            <div className={`grid gap-4 ${
              cartSummary.totalItems > 0
                ? "grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4"
                : "grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5"
            }`}>
              {filteredItems.map((item) => {
                const hasVariants = Array.isArray(item.portionPricing) && item.portionPricing.length > 0;
                const baseCartKey = getCartKey(item._id);
                const baseCartEntry = cart.find((c) => c.key === baseCartKey);

                return (
                  <div
                    key={item._id}
                    aria-disabled={item.isOutOfStock ? "true" : undefined}
                    className={`rounded-xl border bg-white overflow-hidden flex flex-col justify-between transition-shadow ${
                      item.isOutOfStock
                        ? "border-slate-200 opacity-55 grayscale cursor-not-allowed select-none"
                        : "border-slate-200 hover:shadow-md"
                    }`}
                  >
                    <div>
                      <div className="relative h-40 w-full bg-slate-100 overflow-hidden">
                        <img
                          src={item.image || item.imageUrl || getBingImage(item, { w: 400, h: 300, businessType: menuData.shop?.businessType || "" })}
                          alt={item.name}
                          loading="lazy"
                          onError={(e) => {
                            e.currentTarget.onerror = null;
                            e.currentTarget.src = DEFAULT_ITEM_IMAGE;
                          }}
                          className="w-full h-full object-cover"
                        />
                        {item.isOutOfStock && (
                          <span className="absolute top-2.5 right-2.5 text-[11px] font-semibold text-white bg-slate-900/85 px-2.5 py-0.5 rounded-md">
                            Out of stock
                          </span>
                        )}
                      </div>

                      <div className="p-4 pb-2">
                        <p className="text-[11px] font-medium text-slate-500 mb-0.5">
                          {item.categoryName}
                        </p>
                        <h2 className="font-semibold text-base text-slate-900 leading-snug">
                          {item.name}
                        </h2>
                        {item.description && (
                          <p className="text-xs text-slate-500 mt-1 line-clamp-2">
                            {item.description}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="px-4 pb-4 pt-2">
                      {hasVariants ? (
                        <div className="space-y-1.5 pt-2 border-t border-slate-100">
                          {item.portionPricing.map((p, idx) => {
                            const pKey = getCartKey(item._id, p.name);
                            const pEntry = cart.find((c) => c.key === pKey);
                            const disabled = item.isOutOfStock || p.isOutOfStock;
                            return (
                              <div
                                key={idx}
                                className={`flex items-center justify-between gap-2 py-1 text-xs ${
                                  disabled ? "text-slate-400 line-through" : "text-slate-800"
                                }`}
                              >
                                <div className="min-w-0">
                                  <span className="font-medium">{p.name}</span>
                                  <span className="ml-2 font-semibold text-slate-900 tabular-nums">{formatPrice(p.price)}</span>
                                </div>
                                {!disabled && (
                                  pEntry ? (
                                    <div className="inline-flex items-center border border-indigo-600 rounded-lg bg-white overflow-hidden">
                                      <button
                                        type="button"
                                        onClick={() => updateCartQty(pKey, -1)}
                                        className="w-6 h-6 flex items-center justify-center text-indigo-600 hover:bg-indigo-50 cursor-pointer"
                                      >
                                        <Minus size={12} />
                                      </button>
                                      <span className="font-semibold text-xs text-indigo-700 min-w-[20px] text-center tabular-nums">
                                        {pEntry.quantity}
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => updateCartQty(pKey, 1)}
                                        className="w-6 h-6 flex items-center justify-center text-indigo-600 hover:bg-indigo-50 cursor-pointer"
                                      >
                                        <Plus size={12} />
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => addToCart(item, p)}
                                      className="px-3 py-1 rounded-lg border border-slate-300 bg-white hover:border-indigo-600 hover:text-indigo-600 text-slate-800 text-xs font-semibold cursor-pointer transition-colors"
                                    >
                                      Add
                                    </button>
                                  )
                                )}
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                          <span className="text-base font-bold text-slate-900 tabular-nums">
                            {formatPrice(item.price)}
                          </span>
                          {!item.isOutOfStock && (
                            baseCartEntry ? (
                              <div className="inline-flex items-center border border-indigo-600 rounded-lg bg-white overflow-hidden">
                                <button
                                  type="button"
                                  onClick={() => updateCartQty(baseCartKey, -1)}
                                  className="w-8 h-8 flex items-center justify-center text-indigo-600 hover:bg-indigo-50 cursor-pointer"
                                >
                                  <Minus size={14} />
                                </button>
                                <span className="font-semibold text-sm text-indigo-700 min-w-[24px] text-center tabular-nums">
                                  {baseCartEntry.quantity}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => updateCartQty(baseCartKey, 1)}
                                  className="w-8 h-8 flex items-center justify-center text-indigo-600 hover:bg-indigo-50 cursor-pointer"
                                >
                                  <Plus size={14} />
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => addToCart(item)}
                                className="px-4 py-1.5 rounded-lg border border-slate-300 bg-white hover:border-indigo-600 hover:text-indigo-600 text-slate-800 text-xs font-semibold cursor-pointer transition-colors"
                              >
                                Add
                              </button>
                            )
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </main>

        {/* Desktop Right-Side Order Panel */}
        {cartSummary.totalItems > 0 && (
          <aside className="hidden lg:flex w-96 shrink-0 bg-white border-l border-slate-200 flex-col sticky top-[112px] h-[calc(100vh-112px)]">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-slate-900">Your Order</h2>
                <p className="text-xs text-slate-500">
                  {cartSummary.totalItems} {cartSummary.totalItems === 1 ? "item" : "items"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCart([])}
                className="text-xs font-medium text-slate-500 hover:text-red-600 cursor-pointer"
              >
                Clear all
              </button>
            </div>
            {renderCheckoutForm()}
          </aside>
        )}
      </div>

      {/* Mobile Sticky Bottom Cart Bar */}
      {cartSummary.totalItems > 0 && !isCartOpen && (
        <div className="lg:hidden fixed bottom-4 inset-x-4 z-30">
          <button
            type="button"
            onClick={() => {
              setOrderError("");
              setIsCartOpen(true);
            }}
            className="w-full py-3.5 px-5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white shadow-lg flex items-center justify-between font-semibold text-sm cursor-pointer"
          >
            <span>{cartSummary.totalItems} {cartSummary.totalItems === 1 ? "item" : "items"} • {formatPrice(finalCartTotal)}</span>
            <span>View Cart →</span>
          </button>
        </div>
      )}

      {/* Mobile Checkout Modal */}
      {isCartOpen && (
        <div
          className="lg:hidden fixed inset-0 z-40 bg-black/45 flex items-end sm:items-center justify-center sm:p-4"
          onClick={() => !placingOrder && setIsCartOpen(false)}
        >
          <div
            className="bg-white w-full sm:max-w-lg max-h-[90vh] rounded-t-2xl sm:rounded-2xl shadow-xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">Your Order</h2>
              <button
                type="button"
                onClick={() => !placingOrder && setIsCartOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500"
              >
                <X size={18} />
              </button>
            </div>
            {renderCheckoutForm()}
          </div>
        </div>
      )}

      {/* Order Confirmation Modal */}
      {confirmedOrder && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
          onClick={() => setConfirmedOrder(null)}
        >
          <div
            className="bg-white w-full max-w-sm rounded-2xl shadow-xl p-6 text-center space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-12 h-12 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
              <Check size={24} />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">Order placed</h2>
              <p className="text-xs text-slate-500 mt-1">
                Thank you, {confirmedOrder.customer?.name}. Your order has been received by {menuData.shop.name}.
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1.5">
              <div className="flex justify-between">
                <span className="text-slate-500">Order #</span>
                <span className="text-slate-900 font-semibold">{confirmedOrder.orderNumber}</span>
              </div>
              {confirmedOrder.invoiceNumber && (
                <div className="flex justify-between">
                  <span className="text-slate-500">Invoice #</span>
                  <span className="text-slate-900 font-semibold">{confirmedOrder.invoiceNumber}</span>
                </div>
              )}
              {confirmedOrder.offerDiscountTotal > 0 && (
                <div className="flex justify-between text-emerald-700 font-semibold">
                  <span>Offer Savings</span>
                  <span className="tabular-nums">-{formatPrice(confirmedOrder.offerDiscountTotal)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-slate-500">Total</span>
                <span className="text-slate-900 font-bold tabular-nums">{formatPrice(confirmedOrder.grandTotal)}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setConfirmedOrder(null)}
              className="w-full py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      )}

      {/* Offer Terms & Conditions Modal (Flipkart / Amazon style i-icon details) */}
      {selectedOfferInfo && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
          onClick={() => setSelectedOfferInfo(null)}
        >
          <div
            className="bg-white w-full max-w-sm rounded-2xl shadow-xl p-5 space-y-3.5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="inline-block text-[10px] font-extrabold uppercase px-2 py-0.5 rounded bg-indigo-600 text-white">
                  {formatOfferBadge(selectedOfferInfo, currencySymbol)}
                </span>
                <h3 className="text-base font-bold text-slate-900 mt-1.5">
                  {selectedOfferInfo.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOfferInfo(null)}
                className="p-1.5 rounded-full bg-slate-100 text-slate-500 hover:text-slate-900 cursor-pointer"
                aria-label="Close offer details"
              >
                <X size={16} />
              </button>
            </div>

            <div className="border-t border-slate-100 pt-3">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                Offer Conditions &amp; Terms
              </p>
              <ul className="space-y-1.5 text-xs text-slate-700 list-disc pl-4">
                {getOfferConditionsList(selectedOfferInfo, currencySymbol).map((line, idx) => (
                  <li key={idx}>{line}</li>
                ))}
              </ul>
            </div>

            <button
              type="button"
              onClick={() => setSelectedOfferInfo(null)}
              className="w-full py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default PublicMenu;
