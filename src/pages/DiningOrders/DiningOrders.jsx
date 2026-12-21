import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  QrCode,
  RefreshCw,
  Search,
  Clock,
  CheckCircle2,
  ChefHat,
  Utensils,
  Phone,
  User,
  Tag,
  CreditCard,
  Loader2,
  AlertCircle,
  Printer,
} from "lucide-react";
import api, { orderService } from "../../services/api";
import { useApp } from "../../context/AppContext";
import { useAuth } from "../../context/AuthContext";
import { useTheme } from "../../context/ThemeContext";
import { usePermission } from "../../auth/usePermission";
import { MODULES } from "../../constants/modules";
import { ACTIONS } from "../../constants/actions";
import { formatCurrency } from "../../utils/format";
import { printKot } from "../../utils/print";
import toast from "react-hot-toast";

const STATUS_TABS = [
  { key: "ALL", label: "All" },
  { key: "OPEN", label: "New / Open" },
  { key: "IN_PROGRESS", label: "Preparing" },
  { key: "READY", label: "Ready" },
  { key: "COMPLETED", label: "Completed" },
];

const STATUS_BADGE = {
  OPEN: "bg-amber-50 text-amber-700 border-amber-200",
  IN_PROGRESS: "bg-indigo-50 text-indigo-700 border-indigo-200",
  READY: "bg-emerald-50 text-emerald-700 border-emerald-200",
  SERVED: "bg-sky-50 text-sky-700 border-sky-200",
  COMPLETED: "bg-slate-100 text-slate-700 border-slate-200",
  CANCELLED: "bg-red-50 text-red-700 border-red-200",
};

const DiningOrders = () => {
  const { activeBranchId, currentShopId } = useApp();
  const { user: currentUser } = useAuth();
  const { theme } = useTheme();
  const { can } = usePermission();
  const canManage = can(MODULES.DINING_ORDERS, ACTIONS.DINING_ORDERS_MANAGE);

  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [statusFilter, setStatusFilter] = useState("OPEN");
  const [search, setSearch] = useState("");
  const [updatingId, setUpdatingId] = useState(null);

  const fetchOrders = useCallback(
    async (silent = false) => {
      if (!currentShopId) return;
      if (!silent) setLoading(true);
      else setRefreshing(true);

      try {
        const res = await orderService.getOrders({
          orderSource: "QR_MENU",
          generalQrOnly: true,
          branchId: activeBranchId || undefined,
          limit: 50,
          sortBy: "createdAt",
          sortOrder: "desc",
        });
        const rawList = Array.isArray(res?.orders)
          ? res.orders
          : Array.isArray(res?.data)
            ? res.data
            : Array.isArray(res)
              ? res
              : [];
        const list = rawList.filter((ord) => !ord.tableId && !ord.tableNumber);
        setOrders(list);
      } catch (err) {
        console.error("Failed to fetch QR dining orders:", err);
        if (!silent) toast.error("Failed to load dining orders");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [currentShopId, activeBranchId]
  );

  useEffect(() => {
    fetchOrders(false);
    const interval = setInterval(() => fetchOrders(true), 30000);
    return () => clearInterval(interval);
  }, [fetchOrders]);

  const handleStatusChange = async (orderId, nextStatus) => {
    setUpdatingId(orderId);
    try {
      await orderService.updateOrderStatus(orderId, { orderStatus: nextStatus });
      toast.success(`Order marked as ${nextStatus.replace("_", " ")}`);
      await fetchOrders(true);
      window.dispatchEvent(new Event("qr-orders-updated"));
    } catch (err) {
      toast.error(err?.message || "Failed to update order status");
    } finally {
      setUpdatingId(null);
    }
  };

  const handleSendKot = async (order) => {
    const itemsList = Array.isArray(order.items) ? order.items : [];
    if (itemsList.length === 0) {
      toast.error("No items found in this order to send to KOT");
      return;
    }

    setUpdatingId(order._id);
    try {
      const resolvedBranchId = order.branchId?._id || order.branchId || activeBranchId || undefined;
      await api.post("/kitchen/kots", {
        shopId: currentShopId,
        branchId: resolvedBranchId,
        orderId: order._id,
        tableId: order.tableId?._id || order.tableId || null,
        items: itemsList.map((it) => ({
          itemId: it.itemId?._id || it.itemId,
          itemName: it.itemName,
          quantity: Number(it.quantity) || 1,
          notes: order.notes || "",
          variant: it.portionName || "",
        })),
        isAddon: order.orderStatus !== "OPEN",
      });

      if (order.orderStatus === "OPEN") {
        await orderService.updateOrderStatus(order._id, { orderStatus: "IN_PROGRESS" });
      }

      const baseTable = order.tableNumber || order.tableId?.name || "General QR";
      const seatsLabel = Array.isArray(order.seatNumbers) && order.seatNumbers.length > 0
        ? ` (${order.seatNumbers.map((s) => `S${s}`).join(", ")})`
        : "";
      const tableLabel = `${baseTable}${seatsLabel}`;

      printKot({
        meta: {
          orderLabel: order.orderNumber ? `Order #${order.orderNumber}` : "",
          tableLabel: `Table: ${tableLabel}`,
          printedAt: new Date().toLocaleString(),
        },
        items: itemsList.map((it) => ({
          itemId: it.itemId?._id || it.itemId,
          name: it.itemName,
          qty: Number(it.quantity) || 1,
          notes: order.notes || "",
          variant: it.portionName || "",
        })),
        staffName: currentUser?.name || "",
        branchId: resolvedBranchId,
      });

      toast.success("KOT sent to kitchen");
      await fetchOrders(true);
      window.dispatchEvent(new Event("qr-orders-updated"));
    } catch (err) {
      console.error("Failed to send KOT:", err);
      toast.error(err?.response?.data?.message || err?.message || "Failed to send KOT");
    } finally {
      setUpdatingId(null);
    }
  };

  const handleMarkPaid = async (order) => {
    setUpdatingId(order._id);
    try {
      const due = Math.max(0, (Number(order.grandTotal) || 0) - (Number(order.totalPaid) || 0));
      await orderService.addPayment(order._id, {
        amount: due,
        paymentMethod: "CASH",
      });
      await orderService.updateOrderStatus(order._id, { orderStatus: "COMPLETED" });
      toast.success("Payment recorded & order completed");
      await fetchOrders(true);
      window.dispatchEvent(new Event("qr-orders-updated"));
    } catch (err) {
      toast.error(err?.message || "Failed to record payment");
    } finally {
      setUpdatingId(null);
    }
  };

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((ord) => {
      if (statusFilter !== "ALL" && ord.orderStatus !== statusFilter) {
        return false;
      }
      if (!q) return true;
      const tbl = String(ord.tableNumber || ord.tableId?.name || "").toLowerCase();
      const ordNo = String(ord.orderNumber || "").toLowerCase();
      const invNo = String(ord.invoiceNumber || "").toLowerCase();
      const custName = String(ord.customerId?.name || "").toLowerCase();
      const custPhone = String(ord.customerId?.phone || "").toLowerCase();
      return (
        tbl.includes(q) ||
        ordNo.includes(q) ||
        invNo.includes(q) ||
        custName.includes(q) ||
        custPhone.includes(q)
      );
    });
  }, [orders, statusFilter, search]);

  return (
    <div className={`p-4 sm:p-6 lg:p-8 space-y-6 ${theme.pageBg} min-h-full`}>
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shadow-sm shrink-0">
            <QrCode size={22} />
          </div>
          <div>
            <h1 className={`text-xl sm:text-2xl font-black ${theme.textHeading}`}>
              QR Orders
            </h1>
            <p className={`text-xs sm:text-sm ${theme.textMuted}`}>
              Orders placed via the general digital menu QR code
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => fetchOrders(true)}
          disabled={refreshing}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl border ${theme.borderLight} ${theme.surfaceBg} ${theme.textPrimary} text-xs font-bold hover:border-indigo-400 cursor-pointer transition-colors self-start sm:self-auto`}
        >
          <RefreshCw size={14} className={refreshing ? "animate-spin text-indigo-600" : ""} />
          <span>{refreshing ? "Refreshing..." : "Refresh"}</span>
        </button>
      </div>

      {/* Filters & Search */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {STATUS_TABS.map((tab) => {
            const count =
              tab.key === "ALL"
                ? orders.length
                : orders.filter((o) => o.orderStatus === tab.key).length;
            const active = statusFilter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setStatusFilter(tab.key)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold whitespace-nowrap border transition-colors cursor-pointer ${
                  active
                    ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                    : `${theme.surfaceBg} ${theme.textPrimary} ${theme.borderLight} hover:border-indigo-300`
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`px-1.5 py-0.2 rounded-full text-[10px] tabular-nums ${
                    active ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative w-full md:w-72">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search order #, customer, phone..."
            className={`w-full pl-9 pr-3 py-2 rounded-xl border ${theme.borderLight} ${theme.surfaceBg} ${theme.textPrimary} text-xs sm:text-sm outline-none focus:border-indigo-500`}
          />
        </div>
      </div>

      {/* Content */}
      {loading ? (
        <div className="flex flex-col items-center justify-center py-16">
          <Loader2 size={28} className="animate-spin text-indigo-600 mb-2" />
          <p className={`text-xs font-medium ${theme.textMuted}`}>Loading QR orders...</p>
        </div>
      ) : filteredOrders.length === 0 ? (
        <div className={`${theme.surfaceBg} border ${theme.borderLight} rounded-2xl p-10 text-center`}>
          <AlertCircle size={32} className="mx-auto text-slate-400 mb-2" />
          <p className={`text-sm font-bold ${theme.textHeading}`}>No QR orders found</p>
          <p className={`text-xs ${theme.textMuted} mt-1`}>
            General QR orders will appear here automatically.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredOrders.map((order) => {
            const tableLabel = order.tableNumber || order.tableId?.name || "General QR";
            const itemsList = Array.isArray(order.items) ? order.items : [];
            const statusClass = STATUS_BADGE[order.orderStatus] || STATUS_BADGE.OPEN;
            const isPaid = order.paymentStatus === "PAID";
            const isBusy = updatingId === order._id;

            return (
              <div
                key={order._id}
                className={`${theme.surfaceBg} border ${theme.borderLight} rounded-2xl p-4 flex flex-col justify-between gap-3.5 shadow-2xs`}
              >
                <div className="space-y-3">
                  {/* Top Row: Table + Order # + Status */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-indigo-600 text-white text-xs font-black">
                          <QrCode size={11} />
                          {tableLabel === "General QR" || tableLabel.startsWith("Table") ? tableLabel : `Table ${tableLabel}`}
                        </span>
                        <span className={`text-xs font-bold ${theme.textHeading}`}>
                          #{order.orderNumber}
                        </span>
                      </div>
                      <p className={`text-[11px] ${theme.textMuted} flex items-center gap-1 mt-1`}>
                        <Clock size={11} />
                        <span>
                          {order.createdAt
                            ? new Date(order.createdAt).toLocaleString("en-IN", {
                                day: "2-digit",
                                month: "short",
                                hour: "2-digit",
                                minute: "2-digit",
                              })
                            : ""}
                        </span>
                      </p>
                    </div>

                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <span className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full border ${statusClass}`}>
                        {String(order.orderStatus || "OPEN").replace("_", " ")}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          isPaid
                            ? "bg-emerald-100 text-emerald-700"
                            : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {order.paymentStatus || "PENDING"}
                      </span>
                    </div>
                  </div>

                  {/* Customer Info */}
                  {order.customerId && (
                    <div className={`p-2.5 rounded-xl ${theme.pageBg} flex items-center justify-between gap-2 text-xs`}>
                      <span className={`font-semibold ${theme.textPrimary} flex items-center gap-1.5 truncate`}>
                        <User size={13} className="text-indigo-600 shrink-0" />
                        {order.customerId.name || "Guest"}
                      </span>
                      {order.customerId.phone && (
                        <span className={`${theme.textMuted} flex items-center gap-1 shrink-0 tabular-nums`}>
                          <Phone size={12} />
                          {order.customerId.phone}
                        </span>
                      )}
                    </div>
                  )}

                  {/* Items List */}
                  <div className={`border-t border-b ${theme.borderLight} py-2.5 space-y-1.5 max-h-40 overflow-y-auto`}>
                    {itemsList.map((it, idx) => (
                      <div key={idx} className="flex items-center justify-between gap-2 text-xs">
                        <span className={`${theme.textPrimary} truncate`}>
                          <strong className="font-bold text-indigo-600">{it.quantity}×</strong>{" "}
                          {it.itemName}
                          {it.portionName ? ` (${it.portionName})` : ""}
                        </span>
                        <span className={`font-semibold ${theme.textPrimary} tabular-nums shrink-0`}>
                          {formatCurrency(it.totalAmount ?? it.price * it.quantity)}
                        </span>
                      </div>
                    ))}
                  </div>

                  {order.offerDiscountTotal > 0 && (
                    <div className="flex items-center justify-between text-xs text-emerald-700 font-semibold">
                      <span className="flex items-center gap-1">
                        <Tag size={12} />
                        Offer Discount
                      </span>
                      <span className="tabular-nums">-{formatCurrency(order.offerDiscountTotal)}</span>
                    </div>
                  )}

                  {order.notes && (
                    <p className={`text-[11px] italic ${theme.textMuted} line-clamp-2`}>
                      Note: {order.notes}
                    </p>
                  )}
                </div>

                {/* Footer: Total + Actions */}
                <div className="space-y-2.5 pt-1">
                  <div className="flex items-center justify-between">
                    <span className={`text-xs font-semibold ${theme.textMuted}`}>Total</span>
                    <span className={`text-base font-black ${theme.textHeading} tabular-nums`}>
                      {formatCurrency(order.grandTotal)}
                    </span>
                  </div>

                  {canManage && order.orderStatus !== "COMPLETED" && order.orderStatus !== "CANCELLED" && (
                    <div className="flex flex-wrap items-center gap-2">
                      {order.orderStatus === "OPEN" && (
                        <button
                          type="button"
                          disabled={isBusy || itemsList.length === 0}
                          onClick={() => handleSendKot(order)}
                          className="flex-1 py-2 px-3 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          <Printer size={13} />
                          <span>Send KOT</span>
                        </button>
                      )}
                      {order.orderStatus === "IN_PROGRESS" && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleStatusChange(order._id, "READY")}
                          className="flex-1 py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          <CheckCircle2 size={13} />
                          <span>Mark Ready</span>
                        </button>
                      )}
                      {!isPaid && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleMarkPaid(order)}
                          className="flex-1 py-2 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          <CreditCard size={13} />
                          <span>Mark Paid</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default DiningOrders;
