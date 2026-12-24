import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { Search, X, Plus, Minus, ShoppingCart, Check, Loader2, AlertCircle, ChevronLeft, ChevronRight, Tag, Info, ArrowRight, Copy, RefreshCw, Clock, Wallet, ExternalLink } from "lucide-react";
import { getResolvedCloudApiUrl } from "../utils/printBridgeInstaller";
import { DEFAULT_ITEM_IMAGE, getBingImage } from "../utils/getImage";
import { getDefaultSeatPositions, renderTableShape } from "./TableManagement/components/TableVisualPreview";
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

const buildUpiPaymentLinks = ({ upiId, shopName, amount, orderNumber, currency }) => {
  const cleanUpi = String(upiId || "").trim();
  const numericAmt = Number(amount || 0);
  if (!cleanUpi || !Number.isFinite(numericAmt) || numericAmt <= 0) return null;

  const pa = encodeURIComponent(cleanUpi);
  const pn = encodeURIComponent(String(shopName || "Shop").trim().slice(0, 50));
  const am = numericAmt.toFixed(2);
  const cu = encodeURIComponent(String(currency || "INR").trim().toUpperCase());
  const tn = encodeURIComponent(`Order ${orderNumber || ""}`.trim());
  const query = `pa=${pa}&pn=${pn}&am=${am}&cu=${cu}&tn=${tn}`;

  const ua = typeof navigator !== "undefined" ? navigator.userAgent || "" : "";
  const isAndroid = /android/i.test(ua);
  const isIOS = /iphone|ipad|ipod/i.test(ua);

  const gpayUrl = isAndroid
    ? `intent://pay?${query}#Intent;scheme=upi;package=com.google.android.apps.nbu.paisa.user;end`
    : isIOS
      ? `gpay://upi/pay?${query}`
      : `tez://upi/pay?${query}`;

  const phonepeUrl = isAndroid
    ? `intent://pay?${query}#Intent;scheme=upi;package=com.phonepe.app;end`
    : `phonepe://pay?${query}`;

  const paytmUrl = isAndroid
    ? `intent://pay?${query}#Intent;scheme=upi;package=net.one97.paytm;end`
    : `paytmmp://pay?${query}`;

  return {
    upiId: cleanUpi,
    amount: am,
    anyUpi: `upi://pay?${query}`,
    gpay: gpayUrl,
    phonepe: phonepeUrl,
    paytm: paytmUrl,
  };
};

const PublicMenu = () => {
  const { shopId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const branchId = searchParams.get("branchId") || "";
  const tableId = searchParams.get("tableId") || "";
  const tableNumber = searchParams.get("tableNumber") || "";

  const [menuData, setMenuData] = useState({ shop: null, table: null, categories: [], items: [], offers: [] });
  const [tableBookingMode, setTableBookingMode] = useState("TABLE"); // "TABLE" | "SEATS"
  const [selectedSeats, setSelectedSeats] = useState([]);
  const [selectedOfferInfo, setSelectedOfferInfo] = useState(null);
  const [excludedOfferIds, setExcludedOfferIds] = useState([]);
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
  const [trackedOrder, setTrackedOrder] = useState(null);
  const [isTrackModalOpen, setIsTrackModalOpen] = useState(false);
  const [trackInput, setTrackInput] = useState("");
  const [trackingLoading, setTrackingLoading] = useState(false);
  const [trackingError, setTrackingError] = useState("");
  const [copiedOrderId, setCopiedOrderId] = useState(false);
  const [copiedUpiId, setCopiedUpiId] = useState(false);

  const apiBase = useMemo(
    () => (process.env.REACT_APP_API_URL || getResolvedCloudApiUrl()).replace(/\/+$/, ""),
    []
  );

  const storageKey = shopId ? `public_menu_tracked_order_${shopId}` : "";

  const copyOrderId = (orderNum) => {
    if (!orderNum) return;
    navigator.clipboard?.writeText(String(orderNum));
    setCopiedOrderId(true);
    setTimeout(() => setCopiedOrderId(false), 2000);
  };

  const copyUpiId = (upi) => {
    if (!upi) return;
    navigator.clipboard?.writeText(String(upi));
    setCopiedUpiId(true);
    setTimeout(() => setCopiedUpiId(false), 2000);
  };

  const fetchTrackedOrderStatus = useCallback(async ({ orderId: oid, orderNumber: oNum } = {}, silent = false) => {
    if (!shopId || (!oid && !oNum)) return null;
    if (!silent) {
      setTrackingLoading(true);
      setTrackingError("");
    }
    try {
      const qs = new URLSearchParams({ shopId: String(shopId) });
      if (oid) qs.set("orderId", String(oid));
      if (oNum) qs.set("orderNumber", String(oNum));
      const res = await fetch(`${apiBase}/orders/public-menu/status?${qs.toString()}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || "Order not found");
      }
      setTrackedOrder(data);
      if (data?.orderNumber) {
        const nextParams = new URLSearchParams(searchParams);
        nextParams.set("track", String(data.orderNumber));
        setSearchParams(nextParams, { replace: true });
      }
      if (storageKey) {
        try {
          localStorage.setItem(storageKey, JSON.stringify({ orderId: data.orderId, orderNumber: data.orderNumber }));
        } catch {}
      }
      return data;
    } catch (err) {
      if (!silent) {
        setTrackingError(err.message || "Unable to fetch order status");
      }
      return null;
    } finally {
      if (!silent) setTrackingLoading(false);
    }
  }, [shopId, apiBase, storageKey]);

  useEffect(() => {
    if (!shopId) return;
    const urlTrack = searchParams.get("track");
    if (urlTrack) {
      fetchTrackedOrderStatus({ orderNumber: urlTrack });
      return;
    }
    if (storageKey) {
      try {
        const saved = localStorage.getItem(storageKey);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed?.orderId || parsed?.orderNumber) {
            fetchTrackedOrderStatus(parsed, true);
          }
        }
      } catch {}
    }
  }, [shopId, storageKey, searchParams, fetchTrackedOrderStatus]);

  useEffect(() => {
    if (!trackedOrder?.orderId) return;
    const terminal = ["COMPLETED", "CANCELLED"].includes(String(trackedOrder.orderStatus || "").toUpperCase());
    if (terminal) return;
    const interval = setInterval(() => {
      fetchTrackedOrderStatus({ orderId: trackedOrder.orderId, orderNumber: trackedOrder.orderNumber }, true);
    }, 10000);
    return () => clearInterval(interval);
  }, [trackedOrder?.orderId, trackedOrder?.orderNumber, trackedOrder?.orderStatus, fetchTrackedOrderStatus]);

  useEffect(() => {
    let active = true;
    const fetchMenu = async () => {
      setLoading(true);
      setError("");
      try {
        const params = new URLSearchParams();
        if (branchId) params.set("branchId", branchId);
        if (tableId) params.set("tableId", tableId);
        const qs = params.toString() ? `?${params.toString()}` : "";
        const res = await fetch(`${apiBase}/items/public-menu/${encodeURIComponent(shopId)}${qs}`);
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.message || "Unable to load menu");
        }
        if (active) {
          const loadedTable = data.table || null;
          setMenuData({
            shop: data.shop || null,
            table: loadedTable,
            categories: Array.isArray(data.categories) ? data.categories : [],
            items: Array.isArray(data.items) ? data.items : [],
            offers: Array.isArray(data.offers) ? data.offers : [],
          });
          if (loadedTable?.bookingType === "Individual Seat") {
            setTableBookingMode("SEATS");
          } else {
            setTableBookingMode("TABLE");
          }
          if (loadedTable?.availableSeatNumbers?.length === 1) {
            setSelectedSeats([loadedTable.availableSeatNumbers[0]]);
          } else {
            setSelectedSeats([]);
          }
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
  }, [shopId, branchId, tableId, apiBase]);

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

  const activeApplicableOffers = useMemo(
    () => (Array.isArray(menuData.offers) ? menuData.offers : []).filter((o) => !excludedOfferIds.includes(o._id)),
    [menuData.offers, excludedOfferIds]
  );

  const offerEval = useMemo(
    () => evaluatePublicMenuOffers(activeApplicableOffers, cart, cartSummary.totalAmount),
    [activeApplicableOffers, cart, cartSummary.totalAmount]
  );

  const finalCartTotal = Math.max(0, cartSummary.totalAmount - offerEval.offerDiscountTotal);

  const handleRemoveOffer = (offerId) => {
    if (!offerId) return;
    setExcludedOfferIds((prev) => (prev.includes(offerId) ? prev : [...prev, offerId]));
  };

  const handleApplyOffer = (offer) => {
    if (!offer) return;
    setExcludedOfferIds((prev) => prev.filter((id) => id !== offer._id));
    const cond = offer.condition || {};
    const rew = offer.reward || {};

    if (cond.applyOn === "ITEM" && Array.isArray(cond.itemIds) && cond.itemIds.length > 0) {
      const condIds = cond.itemIds.map(String);
      const minQty = Number(cond.minQuantity) || 1;
      const freeQty = rew.rewardType === "FREE_ITEM" ? (Number(rew.rewardQuantity) || 1) : 0;
      const rewardIds = rew.specificItemId ? [String(rew.specificItemId)] : [];
      const isBogo =
        rew.rewardType === "FREE_ITEM" &&
        (rewardIds.length === 0 ||
          rewardIds.includes(condIds[0]) ||
          rew.rewardSelectionStrategy === "SAME_ITEM" ||
          offer.offerType === "BUY_X_GET_Y");
      const targetQty = isBogo ? minQty + freeQty : minQty;

      const existingCartLine = cart.find((c) => condIds.includes(String(c.itemId)));
      const targetItemId = existingCartLine ? String(existingCartLine.itemId) : condIds[0];
      const menuItem = (menuData.items || []).find((it) => String(it._id) === targetItemId && !it.isOutOfStock)
        || (menuData.items || []).find((it) => condIds.includes(String(it._id)) && !it.isOutOfStock);

      if (menuItem) {
        const currentTotalQty = cart
          .filter((c) => condIds.includes(String(c.itemId)))
          .reduce((sum, c) => sum + (Number(c.quantity) || 0), 0);
        const addCount = Math.max(0, targetQty - currentTotalQty);
        const defaultPortion = Array.isArray(menuItem.portionPricing) && menuItem.portionPricing.length > 0
          ? (menuItem.portionPricing.find((p) => p.isDefault && !p.isOutOfStock) || menuItem.portionPricing.find((p) => !p.isOutOfStock) || null)
          : null;
        for (let i = 0; i < addCount; i++) {
          addToCart(menuItem, defaultPortion);
        }
      }

      if (rew.rewardType === "FREE_ITEM" && !isBogo && rewardIds.length > 0) {
        const freeMenuItem = (menuData.items || []).find((it) => String(it._id) === rewardIds[0] && !it.isOutOfStock);
        const alreadyHasFree = cart.some((c) => String(c.itemId) === rewardIds[0]);
        if (freeMenuItem && !alreadyHasFree) {
          const defaultPortion = Array.isArray(freeMenuItem.portionPricing) && freeMenuItem.portionPricing.length > 0
            ? (freeMenuItem.portionPricing.find((p) => p.isDefault && !p.isOutOfStock) || freeMenuItem.portionPricing.find((p) => !p.isOutOfStock) || null)
            : null;
          for (let i = 0; i < freeQty; i++) {
            addToCart(freeMenuItem, defaultPortion);
          }
        }
      }
      return;
    }

    if (cond.applyOn === "CATEGORY" && Array.isArray(cond.categoryIds) && cond.categoryIds.length > 0) {
      const catIds = cond.categoryIds.map(String);
      const minQty = Number(cond.minQuantity) || 1;
      const freeQty = rew.rewardType === "FREE_ITEM" ? (Number(rew.rewardQuantity) || 1) : 0;
      const targetQty = rew.rewardType === "FREE_ITEM" ? minQty + freeQty : minQty;
      const currentTotalQty = cart
        .filter((c) => catIds.includes(String(c.categoryId || "")))
        .reduce((sum, c) => sum + (Number(c.quantity) || 0), 0);
      const addCount = Math.max(0, targetQty - currentTotalQty);
      const existingLine = cart.find((c) => catIds.includes(String(c.categoryId || "")));
      const menuItem = (existingLine && (menuData.items || []).find((it) => String(it._id) === String(existingLine.itemId) && !it.isOutOfStock))
        || (menuData.items || []).find((it) => catIds.includes(String(it.categoryId || "")) && !it.isOutOfStock);
      if (menuItem && addCount > 0) {
        const defaultPortion = Array.isArray(menuItem.portionPricing) && menuItem.portionPricing.length > 0
          ? (menuItem.portionPricing.find((p) => p.isDefault && !p.isOutOfStock) || menuItem.portionPricing.find((p) => !p.isOutOfStock) || null)
          : null;
        for (let i = 0; i < addCount; i++) {
          addToCart(menuItem, defaultPortion);
        }
      }
      return;
    }

    if (cond.applyOn === "BILL") {
      const minBill = Number(cond.minBillAmount) || 0;
      if (minBill > cartSummary.totalAmount) {
        setOrderError(`Add ${formatPrice(minBill - cartSummary.totalAmount)} more to apply "${offer.name}".`);
      }
    }
  };

  const toggleSeatSelection = (seatNum) => {
    setSelectedSeats((prev) =>
      prev.includes(seatNum)
        ? prev.filter((n) => n !== seatNum)
        : [...prev, seatNum].sort((a, b) => a - b)
    );
  };

  const hasActiveTrackedOrder = Boolean(
    trackedOrder?.orderId &&
    !["COMPLETED", "CANCELLED"].includes(String(trackedOrder.orderStatus || "").toUpperCase())
  );

  const handlePlaceOrder = async (e) => {
    e.preventDefault();
    setOrderError("");

    const cleanName = customerName.trim();
    const cleanPhone = customerPhone.trim();
    if (cart.length === 0) {
      setOrderError("Your cart is empty.");
      return;
    }
    if (tableId && tableBookingMode === "SEATS" && selectedSeats.length === 0) {
      setOrderError("Please select at least one seat for your table.");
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
          tableId: tableId || undefined,
          tableNumber: tableNumber || menuData.table?.tableNumber || undefined,
          tableBookingMode: tableId ? tableBookingMode : undefined,
          seatNumbers: tableId && tableBookingMode === "SEATS" ? selectedSeats : undefined,
          existingOrderId: hasActiveTrackedOrder ? trackedOrder.orderId : undefined,
          existingOrderNumber: hasActiveTrackedOrder ? trackedOrder.orderNumber : undefined,
          customerName: cleanName || undefined,
          customerPhone: cleanPhone || undefined,
          notes: orderNotes.trim() || undefined,
          excludedOfferIds: excludedOfferIds.length > 0 ? excludedOfferIds : undefined,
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
      setTrackedOrder({
        orderId: data.orderId,
        orderNumber: data.orderNumber,
        invoiceNumber: data.invoiceNumber,
        orderStatus: data.orderStatus || "OPEN",
        paymentStatus: data.paymentStatus || "PENDING",
        tableNumber: data.tableNumber,
        seatNumbers: data.seatNumbers || [],
        grandTotal: data.grandTotal,
        offerDiscountTotal: data.offerDiscountTotal || 0,
      });
      if (data?.orderNumber) {
        const nextParams = new URLSearchParams(searchParams);
        nextParams.set("track", String(data.orderNumber));
        setSearchParams(nextParams, { replace: true });
      }
      if (storageKey && (data.orderId || data.orderNumber)) {
        try {
          localStorage.setItem(storageKey, JSON.stringify({ orderId: data.orderId, orderNumber: data.orderNumber }));
        } catch {}
      }
      setCart([]);
      setExcludedOfferIds([]);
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

        {/* Condition-Passed Offers in Cart */}
        {(() => {
          const eligibleCartOffers = (Array.isArray(menuData.offers) ? menuData.offers : []).filter((offer) => {
            if ((offerEval.appliedOfferMap[offer._id] || 0) > 0) return true;
            const cond = offer?.condition || {};
            const minQty = Number(cond.minQuantity) || 1;
            if (cond.applyOn === "ITEM") {
              const condIds = (cond.itemIds || []).map(String);
              const totalQty = cart
                .filter((c) => condIds.includes(String(c.itemId)))
                .reduce((sum, c) => sum + (Number(c.quantity) || 0), 0);
              return totalQty >= minQty;
            }
            if (cond.applyOn === "CATEGORY") {
              const catIds = (cond.categoryIds || []).map(String);
              const totalQty = cart
                .filter((c) => catIds.includes(String(c.categoryId || "")))
                .reduce((sum, c) => sum + (Number(c.quantity) || 0), 0);
              return totalQty >= minQty;
            }
            if (cond.applyOn === "BILL") {
              const minBill = Number(cond.minBillAmount) || 0;
              return cartSummary.totalAmount >= minBill;
            }
            return false;
          });

          if (eligibleCartOffers.length === 0) return null;

          return (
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
                {eligibleCartOffers.map((offer) => {
                  const appliedAmt = offerEval.appliedOfferMap[offer._id] || 0;
                  const isApplied = appliedAmt > 0;

                  return (
                    <div
                      key={offer._id}
                      className={`p-2.5 rounded-xl border text-xs flex items-start justify-between gap-2 ${isApplied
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
                            : getOfferShortCondition(offer, currencySymbol)}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {isApplied ? (
                          <div className="flex items-center gap-1">
                            <span className="px-2 py-1 rounded-lg bg-emerald-600 text-white text-[10px] font-bold uppercase tracking-wide">
                              Applied
                            </span>
                            <button
                              type="button"
                              onClick={() => handleRemoveOffer(offer._id)}
                              className="px-2 py-1 rounded-lg border border-red-200 bg-white hover:bg-red-50 text-red-600 text-[10px] font-bold cursor-pointer transition-colors"
                              title="Remove offer"
                            >
                              Remove
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleApplyOffer(offer)}
                            className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold cursor-pointer transition-colors"
                          >
                            Apply
                          </button>
                        )}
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
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })()}

        {/* Table Booking Mode & Seat Selection (Only shown when scanned from a Table QR) */}
        {Boolean(tableId) && (() => {
          const tbl = menuData.table || {
            tableNumber: tableNumber || "",
            capacity: 4,
            totalOriginalCapacity: 4,
            shape: "Rectangle",
            seatingType: "Chair",
            availableSeatNumbers: [1, 2, 3, 4],
            seatPositions: [],
          };
          const availSeats = Array.isArray(tbl.availableSeatNumbers) && tbl.availableSeatNumbers.length > 0
            ? tbl.availableSeatNumbers
            : Array.from({ length: Math.max(1, Number(tbl.capacity) || 1) }, (_, i) => i + 1);
          const layoutCap = Math.max(Number(tbl.totalOriginalCapacity || 0), Number(tbl.capacity || 0), ...availSeats);
          const defaultSeats = getDefaultSeatPositions(tbl.shape || "Rectangle", tbl.seatingType || "Chair", layoutCap);
          const visualSeats = defaultSeats.map((def, idx) => {
            const saved = Array.isArray(tbl.seatPositions) ? tbl.seatPositions[idx] : null;
            return saved && typeof saved.x === "number" && typeof saved.y === "number"
              ? { ...def, x: saved.x, y: saved.y, angle: saved.angle ?? def.angle }
              : def;
          });

          return (
            <div className="space-y-3 pt-4 border-t border-slate-200">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-slate-800">
                  Table {tbl.tableNumber || ""} • Order For
                </p>
                <span className="text-[11px] font-bold text-indigo-600">
                  {tableBookingMode === "TABLE"
                    ? "Whole Table"
                    : (selectedSeats.length > 0 ? selectedSeats.map((s) => `S${s}`).join(", ") : "Select seats")}
                </span>
              </div>

              {/* Whole Table vs Select Seat(s) Choice */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setTableBookingMode("TABLE")}
                  className={`py-2 px-3 rounded-xl text-xs font-bold border transition-all cursor-pointer ${tableBookingMode === "TABLE"
                    ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                    : "bg-white text-slate-700 border-slate-200 hover:border-indigo-400"
                    }`}
                >
                  Whole Table
                </button>
                <button
                  type="button"
                  onClick={() => setTableBookingMode("SEATS")}
                  className={`py-2 px-3 rounded-xl text-xs font-bold border transition-all cursor-pointer ${tableBookingMode === "SEATS"
                    ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                    : "bg-white text-slate-700 border-slate-200 hover:border-indigo-400"
                    }`}
                >
                  Select Seat(s)
                </button>
              </div>

              {tableBookingMode === "SEATS" && (
                <>
                  <div className="w-full h-40 rounded-xl bg-slate-50 border border-slate-200 overflow-hidden">
                    <svg viewBox="0 0 280 180" className="w-full h-full select-none">
                      {renderTableShape(tbl.shape || "Rectangle", false)}
                      <text x="140" y="88" textAnchor="middle" fontSize="11.5" fontWeight="900" fill="#0f172a">
                        Table {tbl.tableNumber}
                      </text>
                      <text x="140" y="102" textAnchor="middle" fontSize="9" fontWeight="700" fill="#4f46e5">
                        {availSeats.length} {availSeats.length === 1 ? "seat" : "seats"}
                      </text>
                      {visualSeats.map((pos, idx) => {
                        const seatNum = idx + 1;
                        const isAvailable = availSeats.includes(seatNum);
                        const isSelected = isAvailable && selectedSeats.includes(seatNum);
                        return (
                          <g
                            key={seatNum}
                            transform={`translate(${pos.x}, ${pos.y})`}
                            onClick={() => isAvailable && toggleSeatSelection(seatNum)}
                            style={{ cursor: isAvailable ? "pointer" : "not-allowed", opacity: isAvailable ? 1 : 0.3 }}
                          >
                            <g transform={`rotate(${pos.angle || 0})`}>
                              <rect
                                x="-11"
                                y="-9"
                                width="22"
                                height="18"
                                rx="5"
                                fill={isSelected ? "#4f46e5" : (isAvailable ? "#ffffff" : "#e2e8f0")}
                                stroke={isSelected ? "#3730a3" : (isAvailable ? "#4f46e5" : "#94a3b8")}
                                strokeWidth="1.75"
                              />
                              <rect
                                x="-9"
                                y="-12"
                                width="18"
                                height="3.5"
                                rx="1.75"
                                fill={isSelected ? "#312e81" : (isAvailable ? "#4f46e5" : "#94a3b8")}
                              />
                            </g>
                            <text
                              y="3.5"
                              textAnchor="middle"
                              fontSize="8"
                              fontWeight="900"
                              fill={isSelected ? "#ffffff" : (isAvailable ? "#312e81" : "#64748b")}
                              className="pointer-events-none"
                            >
                              S{seatNum}
                            </text>
                          </g>
                        );
                      })}
                    </svg>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {availSeats.map((seatNum) => {
                      const isSelected = selectedSeats.includes(seatNum);
                      return (
                        <button
                          key={seatNum}
                          type="button"
                          onClick={() => toggleSeatSelection(seatNum)}
                          className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition-all cursor-pointer ${isSelected
                            ? "bg-indigo-600 text-white border-indigo-600"
                            : "bg-white text-slate-700 border-slate-200 hover:border-indigo-400"
                            }`}
                        >
                          S{seatNum}
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          );
        })()}

        {/* Customer Name & Phone Entry (Optional) */}
        <div className="space-y-3 pt-4 border-t border-slate-200">
          <p className="text-xs font-semibold text-slate-700">Customer details (optional)</p>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Name (optional)
            </label>
            <input
              type="text"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="Enter your name"
              className="w-full px-3 py-2 rounded-lg bg-white border border-slate-300 focus:border-indigo-500 text-sm text-slate-900 outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Phone number (optional)
            </label>
            <input
              type="tel"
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

        {hasActiveTrackedOrder && (
          <div className="p-2.5 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-800 text-xs font-semibold flex items-center justify-between gap-2">
            <span>Adding to active order <strong>#{trackedOrder.orderNumber}</strong></span>
          </div>
        )}

        <button
          type="submit"
          disabled={placingOrder || cart.length === 0}
          className="w-full py-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer transition-colors"
        >
          {placingOrder && <Loader2 size={16} className="animate-spin" />}
          {placingOrder
            ? "Placing Order..."
            : hasActiveTrackedOrder
              ? `Add to Order #${trackedOrder.orderNumber} • ${formatPrice(finalCartTotal)}`
              : `Place Order • ${formatPrice(finalCartTotal)}`}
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
        className={`fixed top-0 inset-x-0 z-30 w-full bg-white/95 backdrop-blur-md border-b border-slate-200 shadow-xs transition-all duration-300 ${isScrolled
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
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all cursor-pointer border ${selectedCategory === "ALL"
                  ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                  : "bg-white text-slate-700 border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/50"
                  }`}
              >
                <span>All</span>
                <span
                  className={`text-[11px] px-1.5 py-0.2 rounded-full tabular-nums ${selectedCategory === "ALL"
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
                    className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all cursor-pointer border ${active
                      ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                      : "bg-white text-slate-700 border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/50"
                      }`}
                  >
                    <span className="capitalize">{String(cat.name || "").toLowerCase()}</span>
                    <span
                      className={`text-[11px] px-1.5 py-0.2 rounded-full tabular-nums ${active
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
                  <div className="inline-flex items-center gap-2 flex-wrap mb-1.5">
                    <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full bg-white/15 border border-white/20 text-[11px] font-semibold">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                      <span>Open Now • {menuData.items.length} {menuData.items.length === 1 ? "item" : "items"}</span>
                    </div>
                    {tableNumber && (
                      <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white text-indigo-700 text-[11px] font-extrabold shadow-xs">
                        <span>Table {tableNumber}</span>
                      </div>
                    )}
                  </div>
                  <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white truncate">
                    {menuData.shop.name}
                  </h1>
                  <p className="text-xs sm:text-sm text-indigo-100 mt-1 max-w-xl">
                    Glad you&apos;re here! Explore our catalog, unlock special offers, and place your order effortlessly.
                  </p>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full md:w-auto shrink-0">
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
                <button
                  type="button"
                  onClick={() => {
                    setTrackingError("");
                    setTrackInput(trackedOrder?.orderNumber || "");
                    setIsTrackModalOpen(true);
                  }}
                  className="px-4 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors shrink-0"
                >
                  <Clock size={14} />
                  <span>Track Order</span>
                </button>
              </div>
            </div>
          </section>

          {/* Persistent Live Order Status Card (survives page refresh) */}
          {trackedOrder && (() => {
            const st = String(trackedOrder.orderStatus || "OPEN").toUpperCase();
            const steps = [
              { key: "OPEN", label: "Placed" },
              { key: "IN_PROGRESS", label: "Preparing" },
              { key: "READY", label: "Ready" },
              { key: "COMPLETED", label: "Completed" },
            ];
            const activeIdx = st === "CANCELLED"
              ? -1
              : st === "SERVED" || st === "COMPLETED"
                ? 3
                : st === "READY"
                  ? 2
                  : st === "IN_PROGRESS"
                    ? 1
                    : 0;

            return (
              <section className="mb-6 rounded-2xl bg-white border border-indigo-200 shadow-sm p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 text-xs font-black">
                      <Clock size={13} />
                      <span>Order #{trackedOrder.orderNumber}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => copyOrderId(trackedOrder.orderNumber)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 hover:border-indigo-400 text-[11px] font-bold text-slate-700 cursor-pointer"
                      title="Copy Order ID"
                    >
                      {copiedOrderId ? <Check size={12} className="text-emerald-600" /> : <Copy size={12} />}
                      <span>{copiedOrderId ? "Copied" : "Copy ID"}</span>
                    </button>
                    {trackedOrder.tableNumber && (
                      <span className="text-xs font-bold text-slate-600">
                        • Table {trackedOrder.tableNumber}
                        {Array.isArray(trackedOrder.seatNumbers) && trackedOrder.seatNumbers.length > 0
                          ? ` (${trackedOrder.seatNumbers.map((s) => `S${s}`).join(", ")})`
                          : ""}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <span className={`text-[11px] font-extrabold uppercase px-2.5 py-0.5 rounded-full border ${
                      st === "CANCELLED"
                        ? "bg-red-50 text-red-700 border-red-200"
                        : st === "READY" || st === "COMPLETED" || st === "SERVED"
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                          : st === "IN_PROGRESS"
                            ? "bg-indigo-50 text-indigo-700 border-indigo-200"
                            : "bg-amber-50 text-amber-700 border-amber-200"
                    }`}>
                      {st === "IN_PROGRESS" ? "Preparing" : st === "OPEN" ? "Order Placed" : st}
                    </span>
                    <button
                      type="button"
                      onClick={() => fetchTrackedOrderStatus({ orderId: trackedOrder.orderId, orderNumber: trackedOrder.orderNumber })}
                      disabled={trackingLoading}
                      className="p-1.5 rounded-lg border border-slate-200 hover:border-indigo-400 text-slate-600 cursor-pointer disabled:opacity-50"
                      title="Refresh status"
                    >
                      <RefreshCw size={13} className={trackingLoading ? "animate-spin" : ""} />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setTrackedOrder(null);
                        const nextParams = new URLSearchParams(searchParams);
                        nextParams.delete("track");
                        setSearchParams(nextParams, { replace: true });
                        if (storageKey) {
                          try { localStorage.removeItem(storageKey); } catch {}
                        }
                      }}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 cursor-pointer"
                      title="Dismiss tracker"
                    >
                      <X size={14} />
                    </button>
                  </div>
                </div>

                {st !== "CANCELLED" && (
                  <div className="grid grid-cols-4 gap-2 pt-1">
                    {steps.map((step, idx) => {
                      const done = idx <= activeIdx;
                      return (
                        <div key={step.key} className="space-y-1">
                          <div className={`h-1.5 rounded-full transition-colors ${done ? "bg-indigo-600" : "bg-slate-200"}`} />
                          <p className={`text-[11px] font-bold text-center ${done ? "text-indigo-700" : "text-slate-400"}`}>
                            {step.label}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}

                {(() => {
                  const isPaid = String(trackedOrder.paymentStatus || "").toUpperCase() === "PAID";
                  if (isPaid) {
                    return (
                      <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                        <span className="inline-flex items-center gap-1.5 font-bold text-emerald-700">
                          <Check size={14} />
                          <span>Payment Completed</span>
                        </span>
                        <span className="font-black text-slate-900 tabular-nums">
                          {formatPrice(trackedOrder.grandTotal)}
                        </span>
                      </div>
                    );
                  }
                  if (st === "CANCELLED") return null;
                  const upiLinks = buildUpiPaymentLinks({
                    upiId: menuData?.shop?.upiId,
                    shopName: menuData?.shop?.name,
                    amount: trackedOrder.grandTotal,
                    orderNumber: trackedOrder.orderNumber,
                    currency: menuData?.shop?.currency,
                  });
                  if (!upiLinks) return null;

                  return (
                    <div className="pt-3 border-t border-slate-100 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-indigo-50 text-indigo-600">
                            <Wallet size={14} />
                          </span>
                          <div>
                            <p className="text-xs font-extrabold text-slate-900">
                              Pay {formatPrice(trackedOrder.grandTotal)} via UPI
                            </p>
                            <p className="text-[11px] text-slate-500">
                              UPI ID: <span className="font-semibold text-slate-700">{upiLinks.upiId}</span>
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => copyUpiId(upiLinks.upiId)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 hover:border-indigo-400 text-[11px] font-bold text-slate-700 cursor-pointer"
                        >
                          {copiedUpiId ? <Check size={12} className="text-emerald-600" /> : <Copy size={12} />}
                          <span>{copiedUpiId ? "Copied UPI" : "Copy UPI ID"}</span>
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <a
                          href={upiLinks.gpay}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition-colors"
                        >
                          <span>Google Pay</span>
                          <ExternalLink size={12} />
                        </a>
                        <a
                          href={upiLinks.phonepe}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold transition-colors"
                        >
                          <span>PhonePe</span>
                          <ExternalLink size={12} />
                        </a>
                        <a
                          href={upiLinks.paytm}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold transition-colors"
                        >
                          <span>Paytm</span>
                          <ExternalLink size={12} />
                        </a>
                        <a
                          href={upiLinks.anyUpi}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition-colors"
                        >
                          <span>Other UPI App</span>
                          <ExternalLink size={12} />
                        </a>
                      </div>
                    </div>
                  );
                })()}
              </section>
            );
          })()}

          {/* Inline Category Pills at Top of Page */}
          <div className="mb-5 flex items-center gap-2 overflow-x-auto py-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <button
              type="button"
              onClick={() => setSelectedCategory("ALL")}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all cursor-pointer border ${selectedCategory === "ALL"
                ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                : "bg-white text-slate-700 border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/50"
                }`}
            >
              <span>All</span>
              <span
                className={`text-[11px] px-1.5 py-0.2 rounded-full tabular-nums ${selectedCategory === "ALL" ? "bg-white/20 text-white" : "bg-slate-100 text-slate-500"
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
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all cursor-pointer border ${active
                    ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                    : "bg-white text-slate-700 border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/50"
                    }`}
                >
                  <span className="capitalize">{String(cat.name || "").toLowerCase()}</span>
                  <span
                    className={`text-[11px] px-1.5 py-0.2 rounded-full tabular-nums ${active ? "bg-white/20 text-white" : "bg-slate-100 text-slate-500"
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
                                className={`h-1.5 rounded-full transition-all cursor-pointer ${idx === safeIdx ? "w-4 bg-indigo-600" : "w-1.5 bg-slate-300"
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
            <div className={`grid gap-4 ${cartSummary.totalItems > 0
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
                    className={`rounded-xl border bg-white overflow-hidden flex flex-col justify-between transition-shadow ${item.isOutOfStock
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
                                className={`flex items-center justify-between gap-2 py-1 text-xs ${disabled ? "text-slate-400 line-through" : "text-slate-800"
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
          <aside className={`hidden lg:flex w-96 shrink-0 bg-white border-l border-slate-200 flex-col sticky transition-all duration-300 ${
            isScrolled ? "top-[69px] h-[calc(100vh-69px)]" : "top-0 h-screen"
          }`}>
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
              <h2 className="text-lg font-bold text-slate-900">
                {confirmedOrder.isAddon ? "Items added to order" : "Order placed"}
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Thank you{confirmedOrder.customer?.name ? `, ${confirmedOrder.customer.name}` : ""}. Your order has been received by {menuData.shop.name}.
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1.5">
              {confirmedOrder.tableNumber && (
                <div className="flex justify-between">
                  <span className="text-slate-500">Table</span>
                  <span className="text-indigo-700 font-bold">Table {confirmedOrder.tableNumber}</span>
                </div>
              )}
              {Array.isArray(confirmedOrder.seatNumbers) && confirmedOrder.seatNumbers.length > 0 && (
                <div className="flex justify-between">
                  <span className="text-slate-500">Seats</span>
                  <span className="text-indigo-700 font-bold">{confirmedOrder.seatNumbers.map((s) => `S${s}`).join(", ")}</span>
                </div>
              )}
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Order ID</span>
                <div className="flex items-center gap-1.5">
                  <span className="text-slate-900 font-black">{confirmedOrder.orderNumber}</span>
                  <button
                    type="button"
                    onClick={() => copyOrderId(confirmedOrder.orderNumber)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-slate-200 hover:border-indigo-400 text-[11px] font-bold text-indigo-600 cursor-pointer"
                  >
                    {copiedOrderId ? <Check size={11} className="text-emerald-600" /> : <Copy size={11} />}
                    <span>{copiedOrderId ? "Copied" : "Copy"}</span>
                  </button>
                </div>
              </div>
              <p className="text-[11px] text-slate-500 text-left pt-1">
                Save this Order ID to check your live order status anytime, even after refreshing.
              </p>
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
            {(() => {
              const isPaid = String(confirmedOrder.paymentStatus || "").toUpperCase() === "PAID";
              if (isPaid) return null;
              const upiLinks = buildUpiPaymentLinks({
                upiId: menuData?.shop?.upiId,
                shopName: menuData?.shop?.name,
                amount: confirmedOrder.grandTotal,
                orderNumber: confirmedOrder.orderNumber,
                currency: menuData?.shop?.currency,
              });
              if (!upiLinks) return null;
              return (
                <div className="p-3.5 rounded-xl bg-indigo-50/70 border border-indigo-200 text-left space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-extrabold text-slate-900">
                        Pay Now • {formatPrice(confirmedOrder.grandTotal)}
                      </p>
                      <p className="text-[11px] text-slate-600 truncate">
                        {upiLinks.upiId}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => copyUpiId(upiLinks.upiId)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white border border-slate-200 hover:border-indigo-400 text-[11px] font-bold text-slate-700 cursor-pointer shrink-0"
                    >
                      {copiedUpiId ? <Check size={11} className="text-emerald-600" /> : <Copy size={11} />}
                      <span>{copiedUpiId ? "Copied" : "Copy"}</span>
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <a
                      href={upiLinks.gpay}
                      className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold"
                    >
                      <span>Google Pay</span>
                      <ExternalLink size={12} />
                    </a>
                    <a
                      href={upiLinks.anyUpi}
                      className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold"
                    >
                      <span>Any UPI App</span>
                      <ExternalLink size={12} />
                    </a>
                  </div>
                </div>
              );
            })()}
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

      {/* Track Order Modal */}
      {isTrackModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
          onClick={() => !trackingLoading && setIsTrackModalOpen(false)}
        >
          <div
            className="bg-white w-full max-w-sm rounded-2xl shadow-xl p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">Track Your Order</h3>
                <p className="text-xs text-slate-500">Enter your Order ID (e.g. ORD-00019)</p>
              </div>
              <button
                type="button"
                onClick={() => !trackingLoading && setIsTrackModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            {trackingError && (
              <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs font-medium flex items-center gap-2">
                <AlertCircle size={14} className="shrink-0" />
                <span>{trackingError}</span>
              </div>
            )}

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const cleaned = trackInput.trim();
                if (!cleaned) {
                  setTrackingError("Please enter your Order ID.");
                  return;
                }
                const found = await fetchTrackedOrderStatus({ orderNumber: cleaned });
                if (found) {
                  setIsTrackModalOpen(false);
                }
              }}
              className="space-y-3"
            >
              <input
                type="text"
                value={trackInput}
                onChange={(e) => setTrackInput(e.target.value)}
                placeholder="ORD-00019"
                className="w-full px-3 py-2.5 rounded-xl bg-white border border-slate-300 focus:border-indigo-500 text-sm text-slate-900 font-semibold uppercase outline-none"
              />
              <button
                type="submit"
                disabled={trackingLoading}
                className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {trackingLoading && <Loader2 size={14} className="animate-spin" />}
                <span>{trackingLoading ? "Checking..." : "Check Status"}</span>
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default PublicMenu;
