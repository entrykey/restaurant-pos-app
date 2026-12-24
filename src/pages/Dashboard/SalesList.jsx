import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useNavigate, useSearchParams, useLocation } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { useApp } from '../../context/AppContext';
import { orderService, dashboardService, customerService } from '../../services/api';
import { 
    ShoppingBag, 
    Search, 
    Filter, 
    Calendar, 
    ChevronRight, 
    RotateCcw, 
    CheckCircle2, 
    Clock, 
    AlertCircle,
    ArrowUpRight,
    ArrowRight,
    User,
    Edit3,
    Eye,
    X,
    ChevronDown,
    ChevronUp,
    History,
    TrendingUp,
    TrendingDown,
    Receipt,
    SlidersHorizontal,
    ArrowUpDown,
    CalendarRange,
    Printer,
    Trash2,
    ReceiptText,
    CreditCard,
    Share2
} from 'lucide-react';
import { toast } from 'react-hot-toast';
import { formatCurrency, formatDate } from '../../utils/format';
import OrderReturnSheet from '../../components/modals/OrderReturnSheet';
import PayInSheet from '../../components/modals/PayInSheet';
import CommonTable from '../../components/CommonTable';
import CommonDialog from '../../components/modals/CommonDialog';
import ShareInvoiceModal from '../../components/modals/ShareInvoiceModal';
import { printBill, printBillA4 } from '../../utils/print';
import PrintFormatModal from '../../components/modals/PrintFormatModal';
import { loadBillPrintSettings, buildPrintHeader, buildBillExtraInfo } from '../../utils/printSettingsUtils';
import { getOrderPaymentDetails } from '../../utils/paymentUtils';
import { usePermission } from '../../auth/usePermission';
import { MODULES } from '../../constants/modules';
import { ACTIONS } from '../../constants/actions';

const PAY_PILL = {
    PAID: "bg-emerald-600 text-white font-extrabold px-2.5 py-0.5 rounded-lg text-[9px] shadow-sm dark:bg-emerald-600 dark:text-white",
    PARTIAL: "bg-blue-600 text-white font-extrabold px-2.5 py-0.5 rounded-lg text-[9px] shadow-sm dark:bg-blue-600 dark:text-white",
    UNPAID: "bg-amber-600 text-white font-extrabold px-2.5 py-0.5 rounded-lg text-[9px] shadow-sm dark:bg-amber-600 dark:text-white",
    PENDING: "bg-amber-600 text-white font-extrabold px-2.5 py-0.5 rounded-lg text-[9px] shadow-sm dark:bg-amber-600 dark:text-white",
};

const METHOD_BADGE = {
    CASH: "bg-slate-200 text-slate-900 border-slate-300 dark:bg-slate-700 dark:text-slate-100 dark:border-slate-500",
    UPI: "bg-indigo-100 text-indigo-950 border-indigo-300 dark:bg-indigo-900/80 dark:text-indigo-100 dark:border-indigo-500",
    CARD: "bg-purple-100 text-purple-950 border-purple-300 dark:bg-purple-900/80 dark:text-purple-100 dark:border-purple-500",
    BANK: "bg-blue-100 text-blue-950 border-blue-300 dark:bg-blue-900/80 dark:text-blue-100 dark:border-blue-500",
    SPLIT: "bg-amber-100 text-amber-950 border-amber-300 dark:bg-amber-900/80 dark:text-amber-100 dark:border-amber-500",
    DEFAULT: "bg-gray-200 text-gray-900 border-gray-300 dark:bg-gray-700 dark:text-gray-100 dark:border-gray-500",
};

const getPaymentDetails = getOrderPaymentDetails;

const ReturnDetailModal = ({ isOpen, onClose, returnData, theme, formatCurrency, formatDate }) => {
    if (!isOpen || !returnData) return null;

    const isExchange = returnData.exchangeOrderId || returnData.exchangeItems?.length > 0;

    return (
        <div className="fixed inset-0 z-[60] flex items-center justify-center animate-in fade-in duration-300">
            <div className="absolute inset-0 bg-black/60 backdrop-blur-md" onClick={onClose} />
            <div className={`relative w-full max-w-4xl max-h-[90vh] shadow-2xl flex flex-col rounded-[40px] overflow-hidden animate-in zoom-in-95 duration-300 ${theme.surfaceBg}`}>
                
                {/* Header */}
                <div className={`p-8 border-b flex items-center justify-between ${theme.borderLight} bg-gradient-to-r from-orange-500/10 to-indigo-500/10`}>
                    <div className="flex items-center gap-4">
                        <div className={`w-14 h-14 rounded-2xl flex items-center justify-center ${isExchange ? 'bg-indigo-600' : 'bg-orange-600'} text-white shadow-lg`}>
                            {isExchange ? <ShoppingBag size={28} /> : <RotateCcw size={28} />}
                        </div>
                        <div>
                            <h2 className={`text-2xl font-black ${theme.textHeading}`}>{isExchange ? 'Exchange Details' : 'Return Details'}</h2>
                            <p className={`text-sm font-bold ${theme.textMuted}`}>Return Number: {returnData.returnNumber} • Original Order: #{returnData.orderId?.orderNumber}</p>
                        </div>
                    </div>
                    <button onClick={onClose} className={`p-3 rounded-2xl hover:bg-gray-100 dark:hover:bg-white/10 ${theme.textMuted} transition-all`}>
                        <X size={28} />
                    </button>
                </div>

                {/* Content */}
                <div className="flex-1 overflow-y-auto p-8 custom-scrollbar">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-10">
                        {/* Timestamps & Info */}
                        <div className="md:col-span-2 grid grid-cols-2 md:grid-cols-4 gap-6 p-6 rounded-3xl bg-gray-50/50 dark:bg-white/5 border border-dashed border-gray-200 dark:border-white/10">
                            <div>
                                <p className={`text-[10px] font-black uppercase tracking-widest ${theme.textMuted} mb-1`}>Initially Ordered</p>
                                <p className={`font-black ${theme.textPrimary}`}>{formatDate(returnData.orderId?.createdAt)}</p>
                            </div>
                            <div>
                                <p className={`text-[10px] font-black uppercase tracking-widest ${theme.textMuted} mb-1`}>{isExchange ? 'Exchanged On' : 'Returned On'}</p>
                                <p className={`font-black ${theme.textPrimary}`}>{formatDate(returnData.returnDate)}</p>
                            </div>
                            <div>
                                <p className={`text-[10px] font-black uppercase tracking-widest ${theme.textMuted} mb-1`}>Customer</p>
                                <p className={`font-black ${theme.textPrimary}`}>{returnData.orderId?.customerId?.name || 'Walk-in'}</p>
                            </div>
                            <div>
                                <p className={`text-[10px] font-black uppercase tracking-widest ${theme.textMuted} mb-1`}>Processed By</p>
                                <p className={`font-black ${theme.textPrimary}`}>{returnData.createdBy?.username}</p>
                            </div>
                        </div>

                        {/* Side-by-Side Comparison */}
                        <div className="space-y-4">
                            <h3 className="text-sm font-black uppercase tracking-widest text-orange-600 flex items-center gap-2">
                                <RotateCcw size={16} /> Returned Items
                            </h3>
                            <div className={`rounded-3xl border ${theme.borderLight} overflow-hidden divide-y ${theme.borderLight}`}>
                                {returnData.items?.map((item, idx) => {
                                    const damagedQty = Number(item.damagedQuantity) || (item.isDamaged ? item.quantity : 0);
                                    const restockQty = Number(item.restockableQuantity) || Math.max(0, item.quantity - damagedQty);
                                    return (
                                        <div key={idx} className="p-4 flex justify-between items-center bg-orange-50/20 dark:bg-orange-900/5 hover:bg-orange-50/40 transition-colors">
                                            <div>
                                                <p className={`font-black ${theme.textPrimary}`}>{item.itemName}</p>
                                                <p className={`text-xs font-bold ${theme.textMuted}`}>Quantity: {item.quantity} x {formatCurrency(item.price)}</p>
                                                <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                                                    {damagedQty > 0 && (
                                                        <span className="text-[10px] font-black uppercase text-rose-600 bg-rose-50 dark:bg-rose-950/40 px-2 py-0.5 rounded border border-rose-200 dark:border-rose-900/40">
                                                            {damagedQty} Damaged
                                                        </span>
                                                    )}
                                                    {restockQty > 0 && (
                                                        <span className="text-[10px] font-black uppercase text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 rounded border border-emerald-200 dark:border-emerald-900/40">
                                                            {restockQty} Restocked
                                                        </span>
                                                    )}
                                                    {item.returnReason && (
                                                        <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400">
                                                            &bull; Reason: {item.returnReason}
                                                        </span>
                                                    )}
                                                </div>
                                            </div>
                                            <p className="font-black text-orange-600">{formatCurrency(item.price * item.quantity)}</p>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>

                        <div className="space-y-4">
                            <h3 className="text-sm font-black uppercase tracking-widest text-indigo-600 flex items-center gap-2">
                                <ShoppingBag size={16} /> {isExchange ? 'Exchanged To' : 'Exchange Items (None)'}
                            </h3>
                            <div className={`rounded-3xl border ${theme.borderLight} overflow-hidden divide-y ${theme.borderLight} min-h-[100px] flex flex-col`}>
                                {isExchange ? (
                                    returnData.exchangeItems?.length > 0 ? (
                                        returnData.exchangeItems.map((item, idx) => (
                                            <div key={idx} className="p-4 flex justify-between items-center bg-indigo-50/20 dark:bg-indigo-900/5 hover:bg-indigo-50/40 transition-colors">
                                                <div>
                                                    <p className={`font-black ${theme.textPrimary}`}>{item.itemName}</p>
                                                    <p className={`text-xs font-bold ${theme.textMuted}`}>Quantity: {item.quantity}  {item.price ? `x ${formatCurrency(item.price)}` : ''}</p>
                                                </div>
                                                <p className="font-black text-indigo-600">{item.price ? formatCurrency(item.price * item.quantity) : '-'}</p>
                                            </div>
                                        ))
                                    ) : (
                                        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center text-gray-400">
                                            <AlertCircle size={24} className="mb-2" />
                                            <p className="text-xs font-bold italic">Detailed exchange mapping unavailable for this record.</p>
                                        </div>
                                    )
                                ) : (
                                    <div className="flex-1 flex items-center justify-center p-6 text-gray-300 italic font-medium">
                                        No exchange performed
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Summary */}
                        <div className={`md:col-span-2 p-8 rounded-[32px] shadow-xl ${returnData.netAmount > 0 ? 'bg-gradient-to-br from-emerald-600 to-emerald-800 shadow-emerald-600/20' : 'bg-gradient-to-br from-indigo-600 to-indigo-800 shadow-indigo-600/20'} text-white`}>
                            <div className="flex flex-wrap justify-between items-center gap-8">
                                <div className="space-y-1">
                                    <p className="text-[10px] font-black uppercase tracking-widest opacity-70">Financial Summary</p>
                                    <div className="flex items-center gap-3">
                                        <span className="flex items-center gap-1.5 font-bold"><RotateCcw size={16} /> Returns: {formatCurrency(returnData.totalReturnAmount)}</span>
                                        <ArrowRight size={20} className="opacity-50" />
                                        <span className="flex items-center gap-1.5 font-bold"><ShoppingBag size={16} /> Exchange Value: {formatCurrency(returnData.totalExchangeAmount)}</span>
                                    </div>
                                    {returnData.exchangeOrderId?.paymentStatus && (
                                        <p className="text-[10px] font-black uppercase tracking-widest mt-2 px-2 py-0.5 rounded bg-white/20 w-fit">
                                            Payment Status: {returnData.exchangeOrderId.paymentStatus}
                                        </p>
                                    )}
                                </div>
                                <div className="text-right">
                                    <p className="text-[10px] font-black uppercase tracking-widest opacity-70">
                                        {returnData.netAmount > 0 ? 'Net Amount Paid' : 'Amount Refunded'}
                                    </p>
                                    <p className="text-4xl font-black">{formatCurrency(Math.abs(returnData.netAmount))}</p>
                                </div>
                            </div>
                        </div>

                        {returnData.notes && (
                            <div className="md:col-span-2 space-y-2">
                                <p className={`text-[10px] font-black uppercase tracking-widest ${theme.textMuted}`}>Return Notes</p>
                                <p className={`p-4 rounded-2xl bg-gray-50 dark:bg-white/5 border ${theme.borderLight} text-sm font-medium italic ${theme.textSecondary}`}>
                                    "{returnData.notes}"
                                </p>
                            </div>
                        )}
                    </div>
                </div>

                {/* Footer */}
                <div className={`p-6 border-t ${theme.borderLight} bg-gray-50 dark:bg-white/5 flex justify-end`}>
                    <button 
                        onClick={onClose}
                        className="px-8 py-3 rounded-2xl bg-indigo-600 text-white font-black hover:bg-indigo-700 transition-all shadow-lg shadow-indigo-600/20 active:scale-[0.98]"
                    >
                        Close Details
                    </button>
                </div>
            </div>
        </div>
    );
};

const OrderDetailModal = ({ isOpen, onClose, order, theme, formatCurrency, formatDate, onPrint, onShare }) => {
    if (!isOpen || !order) return null;
    const { paymentStatus, paidAmount, balanceAmount, paymentMethod } = getPaymentDetails(order);

    return (
        <div className="fixed inset-0 z-[60] flex items-center justify-center animate-in fade-in duration-300 p-4">
            <div className="absolute inset-0 bg-black/60 backdrop-blur-md" onClick={onClose} />
            <div className={`relative w-full max-w-3xl max-h-[90vh] shadow-2xl flex flex-col rounded-[40px] overflow-hidden animate-in zoom-in-95 duration-300 ${theme.surfaceBg}`}>
                {/* Header */}
                <div className={`p-6 border-b flex items-center justify-between ${theme.borderLight} bg-gradient-to-r from-indigo-500/10 to-blue-500/10`}>
                    <div className="flex items-center gap-3">
                        <div className="w-12 h-12 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shadow-md">
                            <ReceiptText size={24} />
                        </div>
                        <div>
                            <h2 className={`text-xl font-black ${theme.textHeading}`}>Order #{order.orderNumber}</h2>
                            <p className={`text-xs font-bold ${theme.textMuted}`}>
                                Invoice: {order.invoiceNumber || 'No Invoice'} • {formatDate(order.createdAt)}
                            </p>
                        </div>
                    </div>
                    <div className="flex items-center gap-2">
                        <button
                            onClick={() => onShare && onShare(order)}
                            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-purple-600 text-white font-black text-xs hover:bg-purple-700 transition-all shadow-md active:scale-95"
                            title="Share invoice"
                        >
                            <Share2 size={14} /> Share
                        </button>
                        <button
                            onClick={() => onPrint(order)}
                            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 text-white font-black text-xs hover:bg-indigo-700 transition-all shadow-md active:scale-95"
                        >
                            <Printer size={14} /> Print Receipt
                        </button>
                        <button onClick={onClose} className={`p-2 rounded-xl hover:bg-gray-100 dark:hover:bg-white/10 ${theme.textMuted}`}>
                            <X size={20} />
                        </button>
                    </div>
                </div>

                {/* Content */}
                <div className="flex-1 overflow-y-auto p-6 space-y-6 custom-scrollbar">
                    {/* Info grid */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 rounded-2xl bg-gray-50/50 dark:bg-white/5 border border-dashed border-gray-200 dark:border-white/10 text-xs">
                        <div>
                            <p className={`text-[10px] font-black uppercase tracking-widest ${theme.textMuted}`}>Customer</p>
                            <p className={`font-black ${theme.textPrimary}`}>
                                {order.customerId?.name || (order.tableNumber || order.tableId?.tableNumber ? `Table ${order.tableNumber || order.tableId?.tableNumber}` : (order.orderSource === 'QR_MENU' ? 'QR Guest' : 'Walk-in'))}
                            </p>
                            {order.customerId?.phone && <p className={`text-[10px] ${theme.textMuted}`}>{order.customerId.phone}</p>}
                        </div>
                        <div>
                            <p className={`text-[10px] font-black uppercase tracking-widest ${theme.textMuted}`}>Order Type</p>
                            <p className={`font-black ${theme.textPrimary}`}>
                                {order.orderType || 'TAKEAWAY'}
                                {(order.tableNumber || order.tableId?.tableNumber) ? ` • Table ${order.tableNumber || order.tableId?.tableNumber}` : ''}
                            </p>
                        </div>
                        <div>
                            <p className={`text-[10px] font-black uppercase tracking-widest ${theme.textMuted}`}>Order Status</p>
                            <span className="font-black text-emerald-600">{order.orderStatus || 'COMPLETED'}</span>
                        </div>
                        <div>
                            <p className={`text-[10px] font-black uppercase tracking-widest ${theme.textMuted}`}>Payment Details</p>
                            <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                                <span className={`px-2 py-0.5 rounded text-[9px] font-black border ${PAY_PILL[paymentStatus] || PAY_PILL.UNPAID}`}>
                                    {paymentStatus}
                                </span>
                                <span className={`font-bold ${theme.textPrimary}`}>{paymentMethod}</span>
                            </div>
                        </div>
                    </div>

                    {/* Items table */}
                    <div className="space-y-2">
                        <h3 className={`text-xs font-black uppercase tracking-wider ${theme.textMuted}`}>Billed Items</h3>
                        <div className={`rounded-2xl border ${theme.borderLight} overflow-hidden divide-y ${theme.borderLight}`}>
                            {(order.items || []).map((item, idx) => (
                                <div key={idx} className="p-3.5 flex justify-between items-center text-xs">
                                    <div>
                                        <p className={`font-bold ${theme.textPrimary}`}>{item.name || item.itemId?.name || 'Item'}</p>
                                        {item.selectedVariant && <p className="text-[10px] text-indigo-500 font-bold">{item.selectedVariant.name}</p>}
                                        <p className={`text-[10px] ${theme.textMuted}`}>{item.quantity} x {formatCurrency(item.price || 0)}</p>
                                    </div>
                                    <span className={`font-black ${theme.textHeading}`}>{formatCurrency((item.quantity || 1) * (item.price || 0))}</span>
                                </div>
                            ))}
                        </div>
                    </div>

                    {/* Payment breakdown log if present */}
                    {Array.isArray(order.payments) && order.payments.length > 0 && (
                        <div className="space-y-2">
                            <h3 className={`text-xs font-black uppercase tracking-wider ${theme.textMuted}`}>Payment Breakdown</h3>
                            <div className={`rounded-2xl border ${theme.borderLight} overflow-hidden divide-y ${theme.borderLight}`}>
                                {order.payments.map((p, idx) => (
                                    <div key={idx} className="p-3 flex justify-between items-center text-xs">
                                        <div>
                                            <p className={`font-bold ${theme.textPrimary}`}>{p.paymentMethod || 'CASH'}</p>
                                            <p className={`text-[10px] ${theme.textMuted}`}>
                                                {p.paymentDate ? formatDate(p.paymentDate) : ''} {p.referenceNumber ? `• Ref: ${p.referenceNumber}` : ''}
                                            </p>
                                        </div>
                                        <span className="font-black text-emerald-600">{formatCurrency(p.amount || 0)}</span>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* Summary */}
                    <div className={`p-4 rounded-2xl ${theme.mode === 'dark' ? 'bg-slate-800' : 'bg-gray-100'} space-y-1.5 text-xs font-bold`}>
                        <div className="flex justify-between">
                            <span className={theme.textMuted}>Subtotal</span>
                            <span className={theme.textPrimary}>{formatCurrency(order.subtotal || 0)}</span>
                        </div>
                        {(order.offerDiscountTotal || 0) > 0 && (
                            <div className="flex justify-between text-emerald-600">
                                <span>Offers Discount</span>
                                <span>-{formatCurrency(order.offerDiscountTotal)}</span>
                            </div>
                        )}
                        {(order.discountTotal || 0) > 0 && (
                            <div className="flex justify-between text-orange-600">
                                <span>Bill Discount</span>
                                <span>-{formatCurrency(order.discountTotal)}</span>
                            </div>
                        )}
                        {(order.taxTotal || 0) > 0 && (
                            <div className="flex justify-between">
                                <span className={theme.textMuted}>Tax</span>
                                <span className={theme.textPrimary}>{formatCurrency(order.taxTotal)}</span>
                            </div>
                        )}
                        <div className={`flex justify-between pt-2 border-t ${theme.borderLight} text-sm font-black ${theme.textHeading}`}>
                            <span>Grand Total</span>
                            <span className="text-indigo-600">{formatCurrency(order.grandTotal || 0)}</span>
                        </div>
                        <div className="flex justify-between text-xs font-bold text-emerald-600">
                            <span>Paid Amount</span>
                            <span>{formatCurrency(paidAmount)}</span>
                        </div>
                        {balanceAmount > 0 && (
                            <div className="flex justify-between text-xs font-black text-red-500">
                                <span>Balance Due</span>
                                <span>{formatCurrency(balanceAmount)}</span>
                            </div>
                        )}
                    </div>
                </div>

                <div className={`p-4 border-t ${theme.borderLight} flex justify-end`}>
                    <button onClick={onClose} className="px-6 py-2.5 rounded-xl bg-gray-200 dark:bg-white/10 font-bold text-xs">
                        Close
                    </button>
                </div>
            </div>
        </div>
    );
};

const SalesList = ({ initialTab, hideTabs = false } = {}) => {
    const navigate = useNavigate();
    const location = useLocation();
    const [searchParams, setSearchParams] = useSearchParams();
    const { user } = useAuth();
    const { can } = usePermission();
    const { theme } = useTheme();
    const { formatCurrency: appFormatCurrency } = useApp();
    const fmt = appFormatCurrency || formatCurrency;

    const todayStr = useMemo(() => {
        const d = new Date();
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }, []);

    const queryParams = useMemo(() => new URLSearchParams(location.search), [location.search]);

    const urlStartDate = useMemo(() => {
        const param = queryParams.get('startDate');
        if (param === null) return '';
        return param;
    }, [queryParams]);

    const urlEndDate = useMemo(() => {
        const param = queryParams.get('endDate');
        if (param === null) return '';
        return param;
    }, [queryParams]);

    const [activeTab, setActiveTab] = useState(() => {
        if (initialTab === 'returns' || initialTab === 'history') return initialTab;
        return queryParams.get('tab') === 'returns' ? 'returns' : 'history';
    });

    const handleTabChange = (tab) => {
        setActiveTab(tab);
        // Preserve date filters when switching tabs
        const preserved = {};
        if (queryParams.get('startDate') !== null) preserved.startDate = queryParams.get('startDate');
        if (queryParams.get('endDate') !== null) preserved.endDate = queryParams.get('endDate');
        if (tab === 'returns') {
            setSearchParams({ ...preserved, tab: 'returns' });
        } else {
            setSearchParams(preserved);
        }
    };

    // If a page wants to force a tab (separate returns page), keep it in sync.
    useEffect(() => {
        if (initialTab === 'returns' || initialTab === 'history') {
            setActiveTab(initialTab);
        }
    }, [initialTab]);
    const [loading, setLoading] = useState(true);
    const [sales, setSales] = useState([]);
    const [returns, setReturns] = useState([]);
    const [searchQuery, setSearchQuery] = useState('');

    // Pagination
    const [currentPage, setCurrentPage] = useState(1);
    const [totalPages, setTotalPages] = useState(1);
    const [totalItems, setTotalItems] = useState(0);
    const [pageSize, setPageSize] = useState(10);

    // Filters — pre-populated from URL query params (e.g. navigating from dashboard or default today)
    const [showFilter, setShowFilter] = useState(false);
    const [sortBy, setSortBy] = useState('createdAt');
    const [sortOrder, setSortOrder] = useState('desc');
    const [startDate, setStartDate] = useState(urlStartDate);
    const [endDate, setEndDate] = useState(urlEndDate);
    const [filterPaymentStatus, setFilterPaymentStatus] = useState('');
    const [filterPaymentMethod, setFilterPaymentMethod] = useState('');

    // When URL query params change (e.g. user navigates from dashboard or clicks cards), sync state
    useEffect(() => {
        setStartDate(urlStartDate);
        setEndDate(urlEndDate);
    }, [urlStartDate, urlEndDate]);

    const { branches, organization } = useApp();
    const [selectedOrder, setSelectedOrder] = useState(null);
    const [isReturnSheetOpen, setIsReturnSheetOpen] = useState(false);
    const [selectedReturn, setSelectedReturn] = useState(null);
    const [isReturnDetailOpen, setIsReturnDetailOpen] = useState(false);
    const [viewOrderTarget, setViewOrderTarget] = useState(null);
    const [isViewModalOpen, setIsViewModalOpen] = useState(false);
    const [shareTargetOrder, setShareTargetOrder] = useState(null);
    const [isShareModalOpen, setIsShareModalOpen] = useState(false);
    const [payTargetOrder, setPayTargetOrder] = useState(null);
    const [isPayInOpen, setIsPayInOpen] = useState(false);
    const [confirmDialog, setConfirmDialog] = useState({ isOpen: false, title: '', message: '', type: 'danger', confirmText: '', onConfirm: null });
    const [expandedOrders, setExpandedOrders] = useState({});
    const [printModalOrder, setPrintModalOrder] = useState(null);
    const [isPrintLoading, setIsPrintLoading] = useState(false);

    const handleShareOrder = async (order) => {
        try {
            let orderFromBackend = null;
            try {
                orderFromBackend = await orderService.getOrderById(order._id);
            } catch (e) {
                console.warn("Could not fetch full order details for share, using row:", e);
            }
            const mergedOrder = { ...order, ...(orderFromBackend || {}) };
            setShareTargetOrder(mergedOrder);
            setIsShareModalOpen(true);
        } catch (err) {
            toast.error("Failed to prepare order for sharing");
        }
    };

    const handlePrintBill = async (order, format = 'thermal') => {
        try {
            setIsPrintLoading(true);
            const orderFromBackend = await orderService.getOrderById(order._id);
            const activeBranch = branches?.find(b => b._id === (orderFromBackend?.branchId?._id || orderFromBackend?.branchId)) || branches?.[0];
            const extraInfo = buildBillExtraInfo(activeBranch, organization);
            const header = buildPrintHeader({ organization, branch: activeBranch, orderFromBackend, settings: null, currentUser: user });
            const billSettings = await loadBillPrintSettings(user?.shopId || user?.shop_id, activeBranch?._id);

            const items = (orderFromBackend?.items || []).map(item => ({
                name: item.name || item.itemId?.name || 'Item',
                variant: item.selectedVariant ? item.selectedVariant.name : (item.variant || ''),
                qty: item.quantity || 1,
                lineTotal: (item.quantity || 1) * (item.price || 0)
            }));

            const mergedOrder = { ...order, ...orderFromBackend };
            const payDetails = getOrderPaymentDetails(mergedOrder);

            const totals = {
                subtotal: orderFromBackend?.subtotal || 0,
                discountAmount: orderFromBackend?.discountTotal || 0,
                taxAmount: orderFromBackend?.taxTotal || 0,
                finalTotal: orderFromBackend?.grandTotal || 0,
                paidAmount: payDetails.paidAmount,
                remainingBalance: payDetails.balanceAmount,
                paymentStatus: payDetails.paymentStatus,
                taxBreakdown: {
                    cgst: orderFromBackend?.cgst || 0,
                    sgst: orderFromBackend?.sgst || 0,
                    igst: orderFromBackend?.igst || 0,
                }
            };

            let customerObj = orderFromBackend?.customerId || orderFromBackend?.customer || order?.customerId || order?.customer;
            const custPhone = customerObj?.phone || orderFromBackend?.customerPhone || order?.customerPhone;
            const custId = typeof customerObj === 'string' ? customerObj : (customerObj?._id || customerObj?.id);
            if ((!customerObj || typeof customerObj === 'string' || !customerObj.taxNumber) && (custPhone || custId)) {
                try {
                    const searchParam = custPhone || custId;
                    const res = await customerService.getCustomers({ search: searchParam });
                    const list = res?.data || (Array.isArray(res) ? res : []);
                    const found = (custId && list.find(c => String(c._id || c.id) === String(custId))) ||
                                  (custPhone && list.find(c => c.phone && (c.phone === custPhone || String(c.phone).endsWith(String(custPhone).slice(-10))))) ||
                                  list[0];
                    if (found) {
                        customerObj = {
                            ...(typeof customerObj === 'object' && customerObj ? customerObj : {}),
                            ...found,
                            taxNumber: found.taxNumber || found.taxId || found.gstNumber || found.gstin || customerObj?.taxNumber || ''
                        };
                    }
                } catch (cErr) {
                    console.warn("Failed to enrich customer for bill print:", cErr);
                }
            }

            const meta = {
                invoiceLabel: `INV: ${orderFromBackend?.invoiceNumber || orderFromBackend?.orderNumber}`,
                orderLabel: `#${orderFromBackend?.orderNumber}`,
                tableLabel: orderFromBackend?.tableName ? `Table ${orderFromBackend.tableName}` : null,
                customerLabel: customerObj?.name
                    ? `${customerObj.name}${customerObj.phone ? ` (${customerObj.phone})` : ''}`
                    : (orderFromBackend?.customerId?.name || 'Walk-in Customer'),
                customer: customerObj,
                printedAt: formatDate(new Date()),
            };

            const effectivePaymentMethod = payDetails.paidAmount > 0
                ? payDetails.paymentMethod
                : (payDetails.paymentStatus === 'PAID' ? (payDetails.paymentMethod || 'CASH') : null);

            const printer = format === 'a4' ? printBillA4 : printBill;
            printer({
                header,
                meta,
                customer: customerObj,
                items,
                totals,
                offers: orderFromBackend?.appliedOffers || [],
                staffName: orderFromBackend?.createdBy?.name || user?.name || user?.username || '',
                formatCurrency: fmt,
                billSettings,
                extraInfo,
                paymentMethod: effectivePaymentMethod,
                paymentStatus: payDetails.paymentStatus,
                branchId: activeBranch?._id || activeBranch?.id || null
            });
            toast.success(`Printing ${format === 'a4' ? 'A4 invoice' : 'thermal receipt'}...`);
        } catch (err) {
            console.error("Print bill error:", err);
            toast.error("Failed to print bill: " + (err?.message || "Unknown error"));
        } finally {
            setIsPrintLoading(false);
        }
    };



    const promptDeleteOrder = (order) => {
        const invNum = order.invoiceNumber || order.orderNumber;
        setConfirmDialog({
            isOpen: true,
            title: "Delete Order",
            message: `Are you sure you want to delete order #${invNum}? This action cannot be undone.`,
            type: "danger",
            confirmText: "Delete Order",
            onConfirm: async () => {
                setLoading(true);
                try {
                    await orderService.deleteOrder(order._id);
                    toast.success(`Order #${invNum} deleted successfully`);
                    await fetchSales();
                } catch (err) {
                    toast.error("Failed to delete order: " + (err?.message || "Unknown error"));
                } finally {
                    setLoading(false);
                    setConfirmDialog(prev => ({ ...prev, isOpen: false }));
                }
            }
        });
    };

    const filterRef = useRef(null);

    // Close filter panel on outside click
    useEffect(() => {
        if (!showFilter) return;
        const handler = (e) => {
            if (filterRef.current && !filterRef.current.contains(e.target)) {
                setShowFilter(false);
            }
        };
        document.addEventListener('mousedown', handler);
        return () => document.removeEventListener('mousedown', handler);
    }, [showFilter]);

    const toggleOrderArea = (orderId) => {
        setExpandedOrders(prev => ({ ...prev, [orderId]: !prev[orderId] }));
    };

    const [summaryData, setSummaryData] = useState({ totalSale: 0, totalPaid: 0, totalDue: 0, totalProfit: 0, count: 0, hasPurchaseData: false });

    const isTodayFilter = useMemo(() => {
        if (!startDate && !endDate) return false;
        const s = startDate || todayStr;
        const e = endDate || todayStr;
        return s === todayStr && e === todayStr;
    }, [startDate, endDate, todayStr]);

    const fetchSales = useCallback(async () => {
        const resolvedShopId = user?.shopId || user?.shop_id;
        if (!resolvedShopId) return;
        setLoading(true);
        try {
            if (activeTab === 'history') {
                const response = await orderService.getOrders({
                    shopId: resolvedShopId,
                    search: searchQuery || undefined,
                    // Show all non-cancelled orders (COMPLETED, OPEN, IN_PROGRESS, READY, SERVED, etc.)
                    orderStatus: 'COMPLETED,OPEN,IN_PROGRESS,READY,SERVED',
                    paymentStatus: filterPaymentStatus || undefined,
                    paymentMethod: filterPaymentMethod || undefined,
                    page: currentPage,
                    limit: pageSize,
                    sortBy,
                    sortOrder,
                    startDate: startDate || undefined,
                    endDate: endDate || undefined,
                });
                if (response && response.data) {
                    setSales(response.data);
                    setTotalPages(response.pagination?.totalPages || 1);
                    setTotalItems(response.pagination?.total || 0);
                    if (response.summary) {
                        let totalPaid = response.summary.totalPaid;
                        let totalDue = response.summary.totalDue;
                        if (totalPaid === undefined || totalDue === undefined) {
                            totalPaid = 0;
                            totalDue = 0;
                            response.data.forEach(order => {
                                const pay = getOrderPaymentDetails(order);
                                totalPaid += pay.paidAmount;
                                totalDue += pay.balanceAmount;
                            });
                        }
                        setSummaryData({
                            ...response.summary,
                            totalPaid,
                            totalDue
                        });
                    } else {
                        let totalSale = 0;
                        let totalCost = 0;
                        let totalPaid = 0;
                        let totalDue = 0;
                        let hasPurchaseData = false;
                        response.data.forEach(order => {
                            totalSale += order.grandTotal || 0;
                            const pay = getOrderPaymentDetails(order);
                            totalPaid += pay.paidAmount;
                            totalDue += pay.balanceAmount;
                            if (order.items?.length) {
                                order.items.forEach(item => {
                                    const pp = item.itemId?.pricing?.purchasePrice;
                                    if (pp !== undefined && pp !== null) {
                                        hasPurchaseData = true;
                                        totalCost += pp * (item.quantity || 1);
                                    }
                                });
                            }
                        });
                        setSummaryData({ 
                            totalSale, 
                            totalPaid, 
                            totalDue, 
                            totalProfit: totalSale - totalCost, 
                            count: response.pagination?.total || response.data.length, 
                            hasPurchaseData 
                        });
                    }
                } else {
                    // legacy fallback if server not yet updated
                    setSales(Array.isArray(response) ? response : []);
                }
            } else {
                const data = await orderService.getOrderReturns({
                    shopId: resolvedShopId,
                    search: searchQuery || undefined,
                });
                setReturns(Array.isArray(data) ? data : (data?.data || []));
            }
        } catch (error) {
            console.error("Failed to fetch sales data:", error);
        } finally {
            setLoading(false);
        }
    }, [user?.shopId, user?.shop_id, activeTab, searchQuery, currentPage, pageSize, sortBy, sortOrder, startDate, endDate, filterPaymentStatus, filterPaymentMethod]);

    // Debounce search; reset page on search/filter change
    useEffect(() => {
        setCurrentPage(1);
    }, [searchQuery, sortBy, sortOrder, startDate, endDate, activeTab, pageSize, filterPaymentStatus, filterPaymentMethod]);

    useEffect(() => {
        const delay = setTimeout(() => { fetchSales(); }, searchQuery ? 400 : 0);
        return () => clearTimeout(delay);
    }, [fetchSales]);

    const handlePageSizeChange = (size) => {
        setPageSize(Number(size));
        setCurrentPage(1);
    };

    const formatLocalDate = (d) => {
        const year = d.getFullYear();
        const month = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
    };

    const handleDatePreset = (preset) => {
        const now = new Date();
        if (preset === 'today') {
            const today = formatLocalDate(now);
            setStartDate(today);
            setEndDate(today);
        } else if (preset === 'yesterday') {
            const y = new Date(now);
            y.setDate(y.getDate() - 1);
            const yStr = formatLocalDate(y);
            setStartDate(yStr);
            setEndDate(yStr);
        } else if (preset === 'this_week') {
            const day = now.getDay();
            const diff = now.getDate() - (day === 0 ? 6 : day - 1);
            const monday = new Date(now);
            monday.setDate(diff);
            setStartDate(formatLocalDate(monday));
            setEndDate(formatLocalDate(now));
        } else if (preset === 'this_month') {
            const firstDay = new Date(now.getFullYear(), now.getMonth(), 1);
            const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0);
            setStartDate(formatLocalDate(firstDay));
            setEndDate(formatLocalDate(lastDay));
        } else if (preset === 'this_year') {
            const firstDay = new Date(now.getFullYear(), 0, 1);
            const lastDay = new Date(now.getFullYear(), 11, 31);
            setStartDate(formatLocalDate(firstDay));
            setEndDate(formatLocalDate(lastDay));
        } else if (preset === 'all') {
            setStartDate('');
            setEndDate('');
        }
    };

    const activeDatePreset = useMemo(() => {
        if (!startDate && !endDate) return 'all';
        const now = new Date();
        const today = formatLocalDate(now);
        if (startDate === today && endDate === today) return 'today';

        const y = new Date(now);
        y.setDate(y.getDate() - 1);
        const yStr = formatLocalDate(y);
        if (startDate === yStr && endDate === yStr) return 'yesterday';

        const day = now.getDay();
        const diff = now.getDate() - (day === 0 ? 6 : day - 1);
        const monday = new Date(now);
        monday.setDate(diff);
        const mondayStr = formatLocalDate(monday);
        if (startDate === mondayStr && endDate === today) return 'this_week';

        const firstMonthDay = formatLocalDate(new Date(now.getFullYear(), now.getMonth(), 1));
        const lastMonthDay = formatLocalDate(new Date(now.getFullYear(), now.getMonth() + 1, 0));
        if (startDate === firstMonthDay && (endDate === lastMonthDay || endDate === today)) return 'this_month';

        const firstYearDay = formatLocalDate(new Date(now.getFullYear(), 0, 1));
        const lastYearDay = formatLocalDate(new Date(now.getFullYear(), 11, 31));
        if (startDate === firstYearDay && (endDate === lastYearDay || endDate === today)) return 'this_year';

        return 'custom';
    }, [startDate, endDate]);

    const dateBannerLabel = useMemo(() => {
        if (!startDate && !endDate) return '';
        if (activeDatePreset === 'today') return `Today (${startDate})`;
        if (activeDatePreset === 'yesterday') return `Yesterday (${startDate})`;
        if (activeDatePreset === 'this_week') return `This Week (${startDate} → ${endDate})`;
        if (activeDatePreset === 'this_month') return `This Month (${startDate} → ${endDate})`;
        if (activeDatePreset === 'this_year') return `This Year (${startDate} → ${endDate})`;
        if (startDate === endDate) return `Date: ${startDate}`;
        return `${startDate || 'Start'} → ${endDate || 'End'}`;
    }, [startDate, endDate, activeDatePreset]);

    const handleClearFilters = () => {
        setSortBy('createdAt');
        setSortOrder('desc');
        setStartDate('');
        setEndDate('');
        setFilterPaymentStatus('');
        setFilterPaymentMethod('');
        setCurrentPage(1);
        setSearchParams({ startDate: '', endDate: '' });
    };

    const activeFilterCount = [
        sortBy !== 'createdAt' || sortOrder !== 'desc',
        !!(startDate || endDate),
        !!filterPaymentStatus,
        !!filterPaymentMethod,
    ].filter(Boolean).length;

    const handleProcessReturn = (order) => {
        if (order.returnStatus === 'FULL' || order.isFullyReturned) {
            toast.error('This invoice has already been fully returned. Further returns cannot be processed.');
            return;
        }
        setSelectedOrder(order);
        setIsReturnSheetOpen(true);
    };

    const handleViewReturnDetail = (ret) => {
        setSelectedReturn(ret);
        setIsReturnDetailOpen(true);
    };

    const handleEditSale = (order) => {
        const orderId = order?._id || order?.id;
        if (!orderId) return;
        const prefixMatch = location.pathname.match(/^(.*)\/sales-history$/);
        const prefix = prefixMatch?.[1] || '';
        navigate(`${prefix}/sales/edit/${orderId}`, { state: { order } });
    };

    const summary = summaryData;

    return (
        <div className="p-4 md:p-8 space-y-6 md:space-y-8 min-h-full animate-in fade-in duration-500">
            {/* Header */}
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
                <div>
                    <h1 className={`text-2xl md:text-4xl font-black ${theme.textHeading} tracking-tight`}>
                        {activeTab === 'returns' ? 'Sales Returns' : 'Sales Invoice'}
                    </h1>
                    <p className={`${theme.textMuted} mt-1 font-medium`}>
                        {activeTab === 'returns' ? "Manage your shop's processed returns and exchanges" : "Manage your shop's sales invoices and processed returns"}
                    </p>
                    {/* Date filter banner — shown when navigated from dashboard */}
                    {(startDate || endDate) && (
                        <div className="mt-2 inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-indigo-50 dark:bg-indigo-900/30 border border-indigo-200 dark:border-indigo-700 text-indigo-600 dark:text-indigo-400 text-[11px] font-black uppercase tracking-widest shadow-xs">
                            <Calendar size={13} />
                            <span>Showing: {dateBannerLabel}</span>
                            <button
                                onClick={() => { setStartDate(''); setEndDate(''); setSearchParams({ startDate: '', endDate: '' }); }}
                                className="ml-1 p-0.5 rounded-md hover:bg-rose-100 hover:text-rose-600 dark:hover:bg-rose-950/40 transition-colors"
                                title="Clear date filter"
                            >
                                <X size={12} />
                            </button>
                        </div>
                    )}
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full md:w-auto">
                    <div className="flex items-center gap-2 flex-1">
                        <div className="relative flex-1 md:w-80">
                            <Search className={`absolute left-4 top-1/2 -translate-y-1/2 ${theme.textMuted}`} size={20} />
                            <input
                                type="text"
                                placeholder="Search by Order/Invoice #..."
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                className={`w-full pl-12 pr-4 py-3.5 rounded-2xl border outline-none transition-all font-bold ${theme.surfaceBg} ${theme.borderLight} focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10`}
                            />
                        </div>
                        {/* Filter button with panel */}
                        <div ref={filterRef} className="relative shrink-0">
                        <button
                            type="button"
                            onClick={() => setShowFilter(f => !f)}
                            className={`relative p-3.5 rounded-2xl border transition-colors ${showFilter || activeFilterCount > 0 ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600' : `${theme.borderLight} ${theme.textPrimary} hover:bg-gray-50 dark:hover:bg-white/5`}`}
                        >
                            <SlidersHorizontal size={22} />
                            {activeFilterCount > 0 && (
                                <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-indigo-600 text-white text-[9px] font-black flex items-center justify-center">
                                    {activeFilterCount}
                                </span>
                            )}
                        </button>

                        {showFilter && (
                            <div className={`absolute right-0 top-full mt-2.5 z-50 w-[340px] sm:w-[380px] max-w-[calc(100vw-2rem)] rounded-3xl shadow-2xl border p-4 sm:p-5 space-y-4 ${theme.surfaceBg} ${theme.borderLight} ring-1 ring-black/5 dark:ring-white/10 backdrop-blur-md animate-in fade-in zoom-in-95 duration-150`}>
                                {/* Header */}
                                <div className="flex items-center justify-between pb-3 border-b border-gray-100 dark:border-slate-800">
                                    <div className="flex items-center gap-2.5">
                                        <div className="w-8 h-8 rounded-xl bg-indigo-50 dark:bg-indigo-900/40 text-indigo-600 dark:text-indigo-400 flex items-center justify-center font-bold">
                                            <SlidersHorizontal size={15} />
                                        </div>
                                        <div>
                                            <span className={`text-xs font-black uppercase tracking-wider block ${theme.textHeading}`}>Filters &amp; Sort</span>
                                            <span className="text-[10px] text-slate-400 font-medium">Quick presets &amp; custom view</span>
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-1">
                                        {activeFilterCount > 0 && (
                                            <button
                                                type="button"
                                                onClick={handleClearFilters}
                                                className="text-[11px] font-black text-rose-500 hover:text-rose-600 px-2 py-1 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors"
                                            >
                                                Reset all
                                            </button>
                                        )}
                                        <button
                                            type="button"
                                            onClick={() => setShowFilter(false)}
                                            className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-slate-800 transition-colors"
                                            title="Close"
                                        >
                                            <X size={15} />
                                        </button>
                                    </div>
                                </div>

                                {/* Quick Date Presets */}
                                <div>
                                    <div className="flex items-center justify-between mb-2">
                                        <label className={`text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 ${theme.textSecondary}`}>
                                            <Calendar size={12} className="text-indigo-500" />
                                            Date Period
                                        </label>
                                        {(startDate || endDate) && (
                                            <button
                                                type="button"
                                                onClick={() => { setStartDate(''); setEndDate(''); }}
                                                className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
                                            >
                                                Clear dates
                                            </button>
                                        )}
                                    </div>

                                    <div className="grid grid-cols-3 gap-1.5">
                                        {[
                                            { id: 'today', label: 'Today' },
                                            { id: 'this_month', label: 'This Month' },
                                            { id: 'this_year', label: 'This Year' },
                                            { id: 'yesterday', label: 'Yesterday' },
                                            { id: 'this_week', label: 'This Week' },
                                            { id: 'all', label: 'All Time' },
                                        ].map(preset => {
                                            const isActive = activeDatePreset === preset.id;
                                            return (
                                                <button
                                                    key={preset.id}
                                                    type="button"
                                                    onClick={() => handleDatePreset(preset.id)}
                                                    className={`py-2 px-1 rounded-xl text-[11px] font-black transition-all flex items-center justify-center text-center ${
                                                        isActive
                                                            ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/25 ring-2 ring-indigo-600/20'
                                                            : `${theme.inputBg} ${theme.textSecondary} hover:bg-indigo-50 dark:hover:bg-indigo-950/30 hover:text-indigo-600`
                                                    }`}
                                                >
                                                    {preset.label}
                                                </button>
                                            );
                                        })}
                                    </div>

                                    {/* Custom Range Inputs */}
                                    <div className={`mt-2.5 p-2.5 rounded-2xl border ${theme.borderLight} bg-gray-50/70 dark:bg-slate-800/40 space-y-1.5`}>
                                        <div className="flex items-center justify-between">
                                            <span className="text-[9px] font-black uppercase tracking-wider text-slate-400">Custom Date Range</span>
                                            {activeDatePreset === 'custom' && (
                                                <span className="text-[9px] font-bold text-indigo-500 bg-indigo-50 dark:bg-indigo-950/40 px-1.5 py-0.5 rounded-md">Custom active</span>
                                            )}
                                        </div>
                                        <div className="grid grid-cols-2 gap-2">
                                            <div>
                                                <span className={`text-[9px] font-bold uppercase ${theme.textMuted} mb-1 block`}>From</span>
                                                <input
                                                    type="date"
                                                    value={startDate}
                                                    onChange={e => setStartDate(e.target.value)}
                                                    className={`w-full px-2.5 py-1.5 rounded-xl text-xs font-bold border outline-none transition-all ${theme.inputBg} ${theme.textPrimary} ${theme.borderLight} focus:border-indigo-500`}
                                                />
                                            </div>
                                            <div>
                                                <span className={`text-[9px] font-bold uppercase ${theme.textMuted} mb-1 block`}>To</span>
                                                <input
                                                    type="date"
                                                    value={endDate}
                                                    onChange={e => setEndDate(e.target.value)}
                                                    className={`w-full px-2.5 py-1.5 rounded-xl text-xs font-bold border outline-none transition-all ${theme.inputBg} ${theme.textPrimary} ${theme.borderLight} focus:border-indigo-500`}
                                                />
                                            </div>
                                        </div>
                                    </div>
                                </div>

                                {/* Payment Method */}
                                <div>
                                    <label className={`text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 ${theme.textSecondary} mb-1.5 block`}>
                                        <CreditCard size={12} className="text-indigo-500" />
                                        Payment Method
                                    </label>
                                    <div className="grid grid-cols-3 gap-1.5">
                                        {[
                                            { value: '', label: 'All' },
                                            { value: 'CASH', label: 'Cash' },
                                            { value: 'UPI', label: 'UPI' },
                                            { value: 'CARD', label: 'Card' },
                                            { value: 'BANK', label: 'Bank' },
                                            { value: 'SPLIT', label: 'Split' },
                                        ].map(opt => (
                                            <button
                                                key={opt.value}
                                                type="button"
                                                onClick={() => setFilterPaymentMethod(opt.value)}
                                                className={`py-1.5 rounded-xl text-[11px] font-black transition-all ${
                                                    filterPaymentMethod === opt.value
                                                        ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/25 ring-2 ring-indigo-600/20'
                                                        : `${theme.inputBg} ${theme.textSecondary} hover:opacity-80`
                                                }`}
                                            >
                                                {opt.label}
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                {/* Sort by & Order */}
                                <div className="grid grid-cols-2 gap-3 pt-2 border-t border-gray-100 dark:border-slate-800">
                                    <div>
                                        <label className={`text-[10px] font-black uppercase tracking-wider flex items-center gap-1 ${theme.textSecondary} mb-1.5 block`}>
                                            <ArrowUpDown size={11} className="text-indigo-500" />
                                            Sort By
                                        </label>
                                        <div className="space-y-1">
                                            {[
                                                { value: 'createdAt', label: 'Date' },
                                                { value: 'invoiceNumber', label: 'Invoice' },
                                                { value: 'grandTotal', label: 'Amount' },
                                            ].map(opt => (
                                                <button
                                                    key={opt.value}
                                                    type="button"
                                                    onClick={() => setSortBy(opt.value)}
                                                    className={`w-full py-1.5 px-2.5 rounded-xl text-[11px] font-black text-left transition-all flex items-center justify-between ${
                                                        sortBy === opt.value
                                                            ? 'bg-indigo-600 text-white shadow-sm'
                                                            : `${theme.inputBg} ${theme.textSecondary} hover:opacity-80`
                                                    }`}
                                                >
                                                    <span>{opt.label}</span>
                                                    {sortBy === opt.value && <span className="text-[10px]">✓</span>}
                                                </button>
                                            ))}
                                        </div>
                                    </div>

                                    <div>
                                        <label className={`text-[10px] font-black uppercase tracking-wider ${theme.textSecondary} mb-1.5 block`}>
                                            Order
                                        </label>
                                        <div className="space-y-1">
                                            {[
                                                { value: 'desc', label: '↓ Newest' },
                                                { value: 'asc', label: '↑ Oldest' },
                                            ].map(opt => (
                                                <button
                                                    key={opt.value}
                                                    type="button"
                                                    onClick={() => setSortOrder(opt.value)}
                                                    className={`w-full py-1.5 px-2.5 rounded-xl text-[11px] font-black text-left transition-all flex items-center justify-between ${
                                                        sortOrder === opt.value
                                                            ? 'bg-indigo-600 text-white shadow-sm'
                                                            : `${theme.inputBg} ${theme.textSecondary} hover:opacity-80`
                                                    }`}
                                                >
                                                    <span>{opt.label}</span>
                                                    {sortOrder === opt.value && <span className="text-[10px]">✓</span>}
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                </div>

                                {/* Footer Actions */}
                                <div className="pt-2 border-t border-gray-100 dark:border-slate-800 flex items-center gap-2">
                                    {activeFilterCount > 0 && (
                                        <button
                                            type="button"
                                            onClick={handleClearFilters}
                                            className={`py-2.5 px-3.5 rounded-xl text-xs font-black uppercase tracking-wider border ${theme.borderLight} ${theme.textSecondary} hover:bg-rose-50 hover:text-rose-600 hover:border-rose-200 transition-all`}
                                        >
                                            Reset
                                        </button>
                                    )}
                                    <button
                                        type="button"
                                        onClick={() => setShowFilter(false)}
                                        className="flex-1 py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black uppercase tracking-wider shadow-lg shadow-indigo-600/25 active:scale-[0.98] transition-all flex items-center justify-center gap-1.5"
                                    >
                                        Apply Filters {activeFilterCount > 0 && `(${activeFilterCount})`}
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>
                    </div>
                    <button
                        type="button"
                        onClick={() => navigate(activeTab === 'returns' ? '/sales/return' : '/sales/new')}
                        className={`px-6 py-3.5 rounded-2xl font-black text-sm uppercase tracking-widest text-white active:scale-[0.98] transition-all flex items-center justify-center gap-2 shadow-lg whitespace-nowrap ${
                            activeTab === 'returns'
                                ? 'bg-orange-600 hover:bg-orange-700 shadow-orange-600/20'
                                : 'bg-indigo-600 hover:bg-indigo-700 shadow-indigo-600/20'
                        }`}
                    >
                        {activeTab === 'returns' ? <RotateCcw size={18} /> : <Plus size={18} />}
                        {activeTab === 'returns' ? 'Make Return' : 'Add Sale'}
                    </button>
                </div>
            </div>

            {/* Summary Widgets — only shown for sales tab */}
            {activeTab === 'history' && !loading && (() => {
                const canTotalSales = can(MODULES.SALES_HISTORY, ACTIONS.MANAGE_SALES_TOTALSALES);
                const canTotalPaid = can(MODULES.SALES_HISTORY, ACTIONS.MANAGE_SALES_TOTALPAID);
                const canTotalDue = can(MODULES.SALES_HISTORY, ACTIONS.MANAGE_SALES_TOTALDUE);
                const canEstProfit = can(MODULES.SALES_HISTORY, ACTIONS.MANAGE_SALES_ESTPROFIT);
                const canAvgOrder = can(MODULES.SALES_HISTORY, ACTIONS.MANAGE_SALES_AVGORDER);
                if (!canTotalSales && !canTotalPaid && !canTotalDue && !canEstProfit && !canAvgOrder) {
                    return null;
                }
                return (
                <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3 md:gap-4">
                    {/* Total Sale */}
                    {canTotalSales && (
                    <div className={`rounded-2xl p-3.5 sm:p-4 border ${theme.borderLight} ${theme.surfaceBg} flex items-center gap-3 sm:gap-3.5 shadow-xs min-w-0`}>
                        <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-indigo-500/10 flex items-center justify-center shrink-0">
                            <Receipt size={20} className="text-indigo-500" />
                        </div>
                        <div className="min-w-0 flex-1">
                            <p className={`text-[10px] font-black uppercase tracking-wider ${theme.textSecondary} mb-0.5 truncate`} title={isTodayFilter ? "Today's Sales" : "Total Sales"}>
                                {isTodayFilter ? "Today's Sales" : "Total Sales"}
                            </p>
                            <p className={`text-lg sm:text-xl font-black ${theme.textHeading} truncate leading-tight`} title={fmt(summary.totalSale)}>
                                {fmt(summary.totalSale)}
                            </p>
                            <p className={`text-[11px] font-bold ${theme.textMuted} mt-0.5 truncate whitespace-nowrap`}>
                                {summary.count} invoice{summary.count !== 1 ? 's' : ''}
                            </p>
                        </div>
                    </div>
                    )}

                    {/* Total Amount Paid */}
                    {canTotalPaid && (
                    <div className={`rounded-2xl p-3.5 sm:p-4 border ${theme.borderLight} ${theme.surfaceBg} flex items-center gap-3 sm:gap-3.5 shadow-xs min-w-0`}>
                        <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-emerald-500/10 flex items-center justify-center shrink-0">
                            <CheckCircle2 size={20} className="text-emerald-500" />
                        </div>
                        <div className="min-w-0 flex-1">
                            <p className={`text-[10px] font-black uppercase tracking-wider ${theme.textSecondary} mb-0.5 truncate`} title="Total Paid">
                                Total Paid
                            </p>
                            <p className="text-lg sm:text-xl font-black text-emerald-600 dark:text-emerald-400 truncate leading-tight" title={fmt(summary.totalPaid || 0)}>
                                {fmt(summary.totalPaid || 0)}
                            </p>
                            <p className={`text-[11px] font-bold ${theme.textMuted} mt-0.5 truncate whitespace-nowrap`}>
                                {summary.totalSale > 0 
                                    ? `${((summary.totalPaid / summary.totalSale) * 100).toFixed(1)}% collected` 
                                    : 'Amount received'}
                            </p>
                        </div>
                    </div>
                    )}

                    {/* Total Due to be Paid */}
                    {canTotalDue && (
                    <div className={`rounded-2xl p-3.5 sm:p-4 border ${theme.borderLight} ${theme.surfaceBg} flex items-center gap-3 sm:gap-3.5 shadow-xs min-w-0`}>
                        <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-red-500/10 flex items-center justify-center shrink-0">
                            <Clock size={20} className="text-red-500" />
                        </div>
                        <div className="min-w-0 flex-1">
                            <p className={`text-[10px] font-black uppercase tracking-wider ${theme.textSecondary} mb-0.5 truncate`} title="Total Due">
                                Total Due
                            </p>
                            <p className={`text-lg sm:text-xl font-black ${(summary.totalDue || 0) > 0 ? 'text-red-600 dark:text-red-400' : theme.textHeading} truncate leading-tight`} title={fmt(summary.totalDue || 0)}>
                                {fmt(summary.totalDue || 0)}
                            </p>
                            <p className={`text-[11px] font-bold ${(summary.totalDue || 0) > 0 ? 'text-red-500 dark:text-red-400 font-bold' : theme.textMuted} mt-0.5 truncate whitespace-nowrap`}>
                                {(summary.totalDue || 0) > 0 ? 'Outstanding balance' : 'No balance due'}
                            </p>
                        </div>
                    </div>
                    )}

                    {/* Total Profit */}
                    {canEstProfit && (
                    <div className={`rounded-2xl p-3.5 sm:p-4 border ${theme.borderLight} ${theme.surfaceBg} flex items-center gap-3 sm:gap-3.5 shadow-xs min-w-0`}>
                        <div className={`w-10 h-10 sm:w-11 sm:h-11 rounded-2xl flex items-center justify-center shrink-0 ${summary.hasPurchaseData ? (summary.totalProfit >= 0 ? 'bg-emerald-500/10' : 'bg-red-500/10') : 'bg-amber-500/10'}`}>
                            {summary.hasPurchaseData
                                ? (summary.totalProfit >= 0
                                    ? <TrendingUp size={20} className="text-emerald-500" />
                                    : <TrendingDown size={20} className="text-red-500" />)
                                : <TrendingUp size={20} className="text-amber-500" />
                            }
                        </div>
                        <div className="min-w-0 flex-1">
                            <p className={`text-[10px] font-black uppercase tracking-wider ${theme.textSecondary} mb-0.5 truncate`} title={isTodayFilter ? "Today Profit" : "Est. Profit"}>
                                {isTodayFilter ? "Today Profit" : "Est. Profit"}
                            </p>
                            {summary.hasPurchaseData ? (
                                <>
                                    <p className={`text-lg sm:text-xl font-black ${summary.totalProfit >= 0 ? 'text-emerald-500' : 'text-red-500'} truncate leading-tight`} title={fmt(Math.abs(summary.totalProfit))}>
                                        {fmt(Math.abs(summary.totalProfit))}
                                    </p>
                                    <p className={`text-[11px] font-bold ${theme.textMuted} mt-0.5 truncate whitespace-nowrap`}>
                                        {summary.totalSale > 0 ? `${((summary.totalProfit / summary.totalSale) * 100).toFixed(1)}% margin` : '—'}
                                    </p>
                                </>
                            ) : (
                                <>
                                    <p className={`text-sm sm:text-base font-black ${theme.textPrimary} truncate leading-tight`} title={fmt(summary.totalSale)}>
                                        {fmt(summary.totalSale)}
                                    </p>
                                    <p className={`text-[11px] font-bold text-amber-500 mt-0.5 truncate whitespace-nowrap`}>
                                        See Dashboard
                                    </p>
                                </>
                            )}
                        </div>
                    </div>
                    )}

                    {/* Avg Order Value */}
                    {canAvgOrder && (
                    <div className={`rounded-2xl p-3.5 sm:p-4 border ${theme.borderLight} ${theme.surfaceBg} flex items-center gap-3 sm:gap-3.5 shadow-xs min-w-0`}>
                        <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-amber-500/10 flex items-center justify-center shrink-0">
                            <ShoppingBag size={20} className="text-amber-500" />
                        </div>
                        <div className="min-w-0 flex-1">
                            <p className={`text-[10px] font-black uppercase tracking-wider ${theme.textSecondary} mb-0.5 truncate`} title="Avg Order">
                                Avg Order
                            </p>
                            <p className={`text-lg sm:text-xl font-black ${theme.textHeading} truncate leading-tight`} title={fmt(summary.count > 0 ? summary.totalSale / summary.count : 0)}>
                                {fmt(summary.count > 0 ? summary.totalSale / summary.count : 0)}
                            </p>
                            <p className={`text-[11px] font-bold ${theme.textMuted} mt-0.5 truncate whitespace-nowrap`}>
                                per invoice
                            </p>
                        </div>
                    </div>
                    )}
                </div>
                );
            })()}

            {/* Tabs */}
            {!hideTabs && (
                <div className={`flex flex-row gap-1 p-1.5 rounded-2xl shadow-sm w-full md:w-fit ${theme.surfaceBg}`}>
                    <button
                        type="button"
                        role="tab"
                        aria-selected={activeTab === 'history'}
                        onClick={() => handleTabChange('history')}
                        className={`flex-1 md:flex-none px-4 md:px-6 py-2.5 rounded-xl font-black text-xs md:text-sm transition-all flex items-center justify-center gap-1.5 ${
                            activeTab === 'history'
                                ? `${theme.primaryIconBg} ${theme.primaryIconText}`
                                : `${theme.textSecondary} hover:opacity-80`
                        }`}
                    >
                        <ShoppingBag size={16} />
                        All Sales
                    </button>
                    <button
                        type="button"
                        role="tab"
                        aria-selected={activeTab === 'returns'}
                        onClick={() => handleTabChange('returns')}
                        className={`flex-1 md:flex-none px-4 md:px-6 py-2.5 rounded-xl font-black text-xs md:text-sm transition-all flex items-center justify-center gap-1.5 ${
                            activeTab === 'returns'
                                ? "bg-orange-100 text-orange-700 dark:bg-orange-900/50 dark:text-orange-300"
                                : `${theme.textSecondary} hover:opacity-80`
                        }`}
                    >
                        <RotateCcw size={16} />
                        Sales Returns
                    </button>
                </div>
            )}

            {/* Quick Filter Bar */}
            {activeTab === 'history' && (
                <div className="flex items-center gap-2 overflow-x-auto pb-1 custom-scrollbar text-xs font-black">
                    <span className={`text-[10px] uppercase tracking-wider ${theme.textMuted} mr-1 whitespace-nowrap`}>Filter By:</span>
                    {[
                        { label: 'All Sales', status: '', method: '' },
                        { label: 'Paid', status: 'PAID', method: '' },
                        { label: 'Unpaid / Pending', status: 'UNPAID', method: '' },
                        { label: 'Partial', status: 'PARTIAL', method: '' },
                        { label: 'Cash', status: '', method: 'CASH' },
                        { label: 'UPI', status: '', method: 'UPI' },
                        { label: 'Card', status: '', method: 'CARD' },
                        { label: 'Split', status: '', method: 'SPLIT' },
                    ].map((f, i) => {
                        const isActive = filterPaymentStatus === f.status && filterPaymentMethod === f.method;
                        return (
                            <button
                                key={i}
                                type="button"
                                onClick={() => {
                                    setFilterPaymentStatus(f.status);
                                    setFilterPaymentMethod(f.method);
                                    setCurrentPage(1);
                                }}
                                className={`px-3.5 py-1.5 rounded-xl transition-all whitespace-nowrap border ${
                                    isActive
                                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-md shadow-indigo-600/20 font-black'
                                        : `${theme.surfaceBg} ${theme.textSecondary} ${theme.borderLight} hover:border-indigo-400 font-bold`
                                }`}
                            >
                                {f.label}
                            </button>
                        );
                    })}
                </div>
            )}

            {/* Table */}
            <CommonTable
                tableId={`sales-orders-${activeTab}`}
                columns={activeTab === 'history' ? [
                    {
                        header: 'Order Info',
                        key: 'orderNumber',
                        required: true,
                        render: (_, order) => (
                            <div className="space-y-1">
                                <div className="flex items-center gap-2 flex-wrap">
                                    <span className="text-[10px] font-black px-2 py-0.5 rounded-md bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-400">#{order.orderNumber}</span>
                                    <span className="text-[10px] font-black text-gray-400">{formatDate(order.createdAt)}</span>
                                </div>
                                <p className={`font-black ${theme.textHeading}`}>{order.invoiceNumber || 'No Invoice'}</p>
                            </div>
                        )
                    },
                    {
                        header: 'Customer',
                        key: 'customerId',
                        render: (_, order) => {
                            const tableNum = order.tableNumber || order.tableId?.tableNumber;
                            const customerLabel = order.customerId?.name || (tableNum ? `Table ${tableNum}` : (order.orderSource === 'QR_MENU' ? 'QR Guest' : 'Walk-in'));
                            const subLabel = order.customerId?.phone || (tableNum && order.customerId?.name ? `Table ${tableNum}` : (order.orderType === 'DINE_IN' ? 'Dine-in' : 'No Phone'));
                            return (
                                <div className="flex items-center gap-2">
                                    <div className="w-8 h-8 rounded-xl bg-gray-100 dark:bg-white/10 flex items-center justify-center text-gray-500 flex-shrink-0">
                                        <User size={15} />
                                    </div>
                                    <div className="min-w-0">
                                        <p className={`font-black text-sm truncate ${theme.textPrimary}`}>{customerLabel}</p>
                                        <p className={`text-[10px] font-bold ${theme.textMuted}`}>{subLabel}</p>
                                    </div>
                                </div>
                            );
                        }
                    },
                    {
                        header: 'Items',
                        key: 'items',
                        headerClassName: 'text-center',
                        className: 'text-center',
                        render: (_, order) => (
                            <span className={`px-3 py-1.5 rounded-xl text-xs font-black ${theme.mode === 'dark' ? 'bg-white/5 text-slate-300' : 'bg-gray-100 text-gray-600'}`}>
                                {order.items?.length || 0} Items
                            </span>
                        )
                    },
                    {
                        header: 'Subtotal',
                        key: 'subtotal',
                        render: (_, order) => (
                            <p className={`font-bold text-sm ${theme.textPrimary}`}>{fmt(order.subtotal || 0)}</p>
                        )
                    },
                    {
                        header: 'Offers',
                        key: 'offerDiscountTotal',
                        render: (_, order) => (
                            <p className={`font-bold text-sm ${(order.offerDiscountTotal || 0) > 0 ? 'text-emerald-600' : theme.textMuted}`}>
                                {(order.offerDiscountTotal || 0) > 0 ? `-${fmt(order.offerDiscountTotal)}` : '—'}
                            </p>
                        )
                    },
                    {
                        header: 'Discount',
                        key: 'discountTotal',
                        render: (_, order) => (
                            <p className={`font-bold text-sm ${(order.discountTotal || 0) > 0 ? 'text-orange-600' : theme.textMuted}`}>
                                {(order.discountTotal || 0) > 0 ? `-${fmt(order.discountTotal)}` : '—'}
                            </p>
                        )
                    },
                    {
                        header: 'Tax Total',
                        key: 'taxTotal',
                        defaultVisible: false,
                        headerClassName: 'text-right',
                        className: 'text-right',
                        exportValue: (_, order) => fmt(order.taxTotal || 0),
                        render: (_, order) => (
                            <span className={`text-xs font-bold ${theme.textPrimary}`}>
                                {(order.taxTotal || 0) > 0 ? fmt(order.taxTotal) : '—'}
                            </span>
                        )
                    },
                    {
                        header: 'Round Off',
                        key: 'roundOff',
                        defaultVisible: false,
                        headerClassName: 'text-right',
                        className: 'text-right',
                        exportValue: (_, order) => String(order.roundOff || 0),
                        render: (_, order) => {
                            const val = Number(order.roundOff || 0);
                            if (val === 0) return <span className={`text-xs ${theme.textMuted}`}>—</span>;
                            const isPositive = val > 0;
                            return (
                                <span className={`text-xs font-black ${isPositive ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-500 dark:text-red-400'}`}>
                                    {isPositive ? `+${fmt(val)}` : `-${fmt(Math.abs(val))}`}
                                </span>
                            );
                        }
                    },
                    {
                        header: 'Total',
                        key: 'grandTotal',
                        render: (_, order) => (
                            <div>
                                <p className="font-black text-base text-indigo-600">{fmt(order.grandTotal)}</p>
                                {order.exchangeCredit > 0 && (
                                    <p className="text-[10px] font-black text-orange-600 uppercase">Exch: -{fmt(order.exchangeCredit)}</p>
                                )}
                            </div>
                        )
                    },
                    {
                        header: 'Amount Paid',
                        key: 'paidAmount',
                        exportValue: (_, order) => {
                            const { paidAmount } = getPaymentDetails(order);
                            return fmt(paidAmount);
                        },
                        render: (_, order) => {
                            const { paidAmount, balanceAmount } = getPaymentDetails(order);
                            return (
                                <div>
                                    <p className="font-black text-base text-emerald-600 dark:text-emerald-400">
                                        {fmt(paidAmount)}
                                    </p>
                                    {balanceAmount > 0 && (
                                        <p className="text-[10px] font-black text-red-500 dark:text-red-400">
                                            Due: {fmt(balanceAmount)}
                                        </p>
                                    )}
                                </div>
                            );
                        }
                    },
                    {
                        header: 'Payment',
                        key: 'paymentStatus',
                        render: (_, order) => {
                            const { paymentStatus, balanceAmount, paymentMethod, paymentBreakdown } = getPaymentDetails(order);
                            return (
                                <div className="space-y-1">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                        <span className={`px-2.5 py-0.5 rounded-lg text-[9px] font-black border uppercase tracking-wider ${PAY_PILL[paymentStatus] || PAY_PILL.UNPAID}`}>
                                            {paymentStatus}
                                        </span>
                                        {paymentBreakdown.length > 1 ? (
                                            <div className="flex items-center gap-1 flex-wrap">
                                                {paymentBreakdown.map((b, idx) => (
                                                    <span key={idx} className={`text-[9px] font-black uppercase px-1.5 py-0.5 rounded-md border shadow-xs ${METHOD_BADGE[b.method] || METHOD_BADGE.DEFAULT}`}>
                                                        {b.method}: {fmt(b.amount)}
                                                    </span>
                                                ))}
                                            </div>
                                        ) : paymentMethod ? (
                                            <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-md border shadow-xs ${METHOD_BADGE[paymentMethod] || METHOD_BADGE.DEFAULT}`}>
                                                {paymentMethod}
                                            </span>
                                        ) : null}
                                    </div>
                                    {paymentStatus !== 'PAID' && balanceAmount > 0 && (
                                        <div className="text-[10px] font-black text-red-600 dark:text-red-400">
                                            Bal: {fmt(balanceAmount)}
                                        </div>
                                    )}
                                </div>
                            );
                        }
                    },
                    {
                        header: 'Status',
                        key: 'orderStatus',
                        render: (_, order) => {
                            const isComp = order.orderStatus === 'COMPLETED' || order.orderStatus === 'DELIVERED';
                            const isCanc = order.orderStatus === 'CANCELLED';
                            const colorClass = isComp
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : isCanc
                                ? 'text-red-600 dark:text-red-400'
                                : 'text-amber-600 dark:text-amber-400';
                            return (
                                <div className={`flex items-center gap-1.5 ${colorClass}`}>
                                    {isComp ? <CheckCircle2 size={14} /> : isCanc ? <AlertCircle size={14} /> : <Clock size={14} />}
                                    <span className="text-[10px] font-black uppercase tracking-widest">
                                        {order.isExchange ? 'EXCHANGE' : order.orderStatus}
                                    </span>
                                </div>
                            );
                        }
                    },
                    // Optional / Adjustable Columns (hidden by default)
                    {
                        header: 'Order Type',
                        key: 'orderType',
                        defaultVisible: false,
                        exportValue: (_, order) => order.orderType ? order.orderType.replace(/_/g, ' ') : '—',
                        render: (_, order) => {
                            if (!order.orderType) return <span className={`text-xs ${theme.textMuted}`}>—</span>;
                            return (
                                <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                                    {order.orderType.replace(/_/g, ' ')}
                                </span>
                            );
                        }
                    },
                    {
                        header: 'Cashier',
                        key: 'cashier',
                        defaultVisible: false,
                        exportValue: (_, order) => order.createdBy?.name || order.createdBy?.username || order.creatorId?.name || order.cashierName || '—',
                        render: (_, order) => (
                            <span className={`text-xs font-bold ${theme.textPrimary}`}>
                                {order.createdBy?.name || order.createdBy?.username || order.creatorId?.name || order.cashierName || '—'}
                            </span>
                        )
                    },
                    {
                        header: 'Notes',
                        key: 'orderNotes',
                        defaultVisible: false,
                        exportValue: (_, order) => order.notes || '—',
                        render: (_, order) => (
                            <span className={`text-xs ${theme.textSecondary} truncate max-w-[140px] inline-block`} title={order.notes}>
                                {order.notes || '—'}
                            </span>
                        )
                    },
                    {
                        header: 'Actions',
                        key: '_id',
                        required: true,
                        defaultVisible: true,
                        headerClassName: 'text-right',
                        className: 'text-right',
                        render: (_, order) => {
                            const { paymentStatus, balanceAmount } = getPaymentDetails(order);
                            return (
                                <div className="flex items-center justify-end gap-1.5">
                                    {/* 👁 View order details */}
                                    <button
                                        onClick={e => { e.stopPropagation(); setViewOrderTarget(order); setIsViewModalOpen(true); }}
                                        className="p-2 text-indigo-500 bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-900/30 dark:hover:bg-indigo-900/50 rounded-xl transition-all shadow-sm"
                                        title="View details"
                                    >
                                        <Eye size={15} />
                                    </button>
                                    {/* ✎ Edit sale */}
                                    <button
                                        onClick={e => { e.stopPropagation(); handleEditSale(order); }}
                                        className="p-2 text-amber-500 bg-amber-50 hover:bg-amber-100 dark:bg-amber-900/30 dark:hover:bg-amber-900/50 rounded-xl transition-all shadow-sm"
                                        title="Edit sale"
                                    >
                                        <Edit3 size={15} />
                                    </button>
                                    {/* 💳 Pay button (for balance due / uncompleted payments) */}
                                    {balanceAmount > 0 && paymentStatus !== 'PAID' && (
                                        <button
                                            onClick={e => { e.stopPropagation(); setPayTargetOrder(order); setIsPayInOpen(true); }}
                                            className="p-2 text-emerald-600 bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-900/30 dark:hover:bg-emerald-900/50 rounded-xl transition-all shadow-sm"
                                            title="Record Payment"
                                        >
                                            <CreditCard size={15} />
                                        </button>
                                    )}
                                    {/* 🖨 Print bill */}
                                    <button
                                        onClick={e => { e.stopPropagation(); setPrintModalOrder(order); }}
                                        className="p-2 text-blue-500 bg-blue-50 hover:bg-blue-100 dark:bg-blue-900/30 dark:hover:bg-blue-900/50 rounded-xl transition-all shadow-sm"
                                        title="Print receipt / bill"
                                    >
                                        <Printer size={15} />
                                    </button>
                                    {/* 🔗 Share invoice */}
                                    <button
                                        onClick={e => { e.stopPropagation(); handleShareOrder(order); }}
                                        className="p-2 text-purple-600 bg-purple-50 hover:bg-purple-100 dark:bg-purple-900/30 dark:hover:bg-purple-900/50 rounded-xl transition-all shadow-sm"
                                        title="Share Invoice"
                                    >
                                        <Share2 size={15} />
                                    </button>
                                    {/* 🔄 Return sale */}
                                    <button
                                        onClick={e => { e.stopPropagation(); handleProcessReturn(order); }}
                                        className="px-3 py-1.5 rounded-xl text-xs font-black bg-orange-600 text-white hover:bg-orange-700 flex items-center gap-1.5 shadow-sm transition-all"
                                        title="Process Sales Return"
                                    >
                                        <RotateCcw size={13} />
                                        Return
                                    </button>

                                    {/* 🗑 Delete order */}
                                    <button
                                        onClick={e => { e.stopPropagation(); promptDeleteOrder(order); }}
                                        className="p-2 text-red-400 bg-red-50 hover:bg-red-100 dark:bg-red-900/30 dark:hover:bg-red-900/50 rounded-xl transition-all shadow-sm"
                                        title="Delete order"
                                    >
                                        <Trash2 size={15} />
                                    </button>
                                    {/* Edit history toggle */}
                                    {order.editHistory?.length > 0 && (
                                        <button
                                            onClick={e => { e.stopPropagation(); toggleOrderArea(order._id); }}
                                            className={`p-2 rounded-xl border ${theme.borderLight} ${expandedOrders[order._id] ? 'bg-indigo-50 text-indigo-600 dark:bg-indigo-900/30' : theme.textMuted} hover:text-indigo-600 transition-colors bg-white dark:bg-slate-800 shadow-sm`}
                                            title="Toggle edit history"
                                        >
                                            {expandedOrders[order._id] ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                                        </button>
                                    )}
                                </div>
                            );
                        }
                    }
                ] : [
                    {
                        header: 'Return Info',
                        key: 'returnNumber',
                        render: (_, ret) => (
                            <div className="space-y-1">
                                <div className="flex items-center gap-2">
                                    <span className="text-[10px] font-black px-2 py-0.5 rounded-md bg-orange-100 text-orange-700 dark:bg-orange-900/40 dark:text-orange-400">#{ret.returnNumber}</span>
                                    <span className="text-[10px] font-black text-gray-400">{formatDate(ret.returnDate)}</span>
                                </div>
                                <p className={`font-black ${theme.textHeading}`}>Order #{ret.orderId?.orderNumber}</p>
                            </div>
                        )
                    },
                    {
                        header: 'Customer',
                        key: 'orderId',
                        render: (_, ret) => (
                            <div className="flex items-center gap-2">
                                <div className="w-8 h-8 rounded-xl bg-gray-100 dark:bg-white/10 flex items-center justify-center text-gray-500 flex-shrink-0">
                                    <User size={15} />
                                </div>
                                <div>
                                    <p className={`font-black text-sm ${theme.textPrimary}`}>{ret.orderId?.customerId?.name || 'Walk-in'}</p>
                                    <p className={`text-[10px] font-bold ${theme.textMuted}`}>By {ret.createdBy?.username}</p>
                                </div>
                            </div>
                        )
                    },
                    {
                        header: 'Items',
                        key: 'items',
                        render: (_, ret) => (
                            <div className="flex flex-col gap-1">
                                <span className="text-[10px] font-black uppercase text-orange-500">Returned: {ret.items?.length || 0}</span>
                                {(ret.exchangeOrderId || ret.exchangeItems?.length > 0) && <span className="text-[10px] font-black uppercase text-indigo-500">Exchanged</span>}
                            </div>
                        )
                    },
                    {
                        header: 'Amount',
                        key: 'totalReturnAmount',
                        render: (_, ret) => (
                            <div>
                                <p className="text-sm font-black text-orange-600">-{fmt(ret.totalReturnAmount)}</p>
                                {ret.exchangeOrderId && <p className="text-[10px] font-bold text-indigo-600">Exchange linked</p>}
                            </div>
                        )
                    },
                    {
                        header: 'Net',
                        key: 'netAmount',
                        render: (_, ret) => <p className={`font-black ${theme.textHeading}`}>{fmt(ret.netAmount)}</p>
                    },
                    {
                        header: 'Actions',
                        key: '_id',
                        headerClassName: 'text-right',
                        className: 'text-right',
                        render: (_, ret) => (
                            <div className="flex items-center justify-end gap-1.5">
                                <button onClick={e => { e.stopPropagation(); handleViewReturnDetail(ret); }} className={`p-2 rounded-xl border ${theme.borderLight} ${theme.textMuted} hover:text-indigo-600 transition-colors bg-white dark:bg-slate-800 shadow-sm`}><Eye size={16} /></button>
                                <button className={`p-2 rounded-xl border ${theme.borderLight} ${theme.textMuted} hover:text-indigo-600 transition-colors bg-white dark:bg-slate-800 shadow-sm`}><ArrowUpRight size={16} /></button>
                            </div>
                        )
                    }
                ]}
                data={activeTab === 'history' ? sales : returns}
                rowKey="_id"
                isLoading={loading}
                emptyMessage={activeTab === 'history' ? 'No sales found' : 'No returns found'}
                currentPage={currentPage}
                totalPages={totalPages}
                totalItems={totalItems}
                pageSize={pageSize}
                onPageSizeChange={handlePageSizeChange}
                onPageChange={setCurrentPage}
                renderAdditionalRow={activeTab === 'history' ? (order) => (
                    expandedOrders[order._id] && order.editHistory?.length > 0 ? (
                        <tr key={`history-${order._id}`}>
                            <td colSpan="10" className="p-0">
                                <div className={`${theme.mode === 'dark' ? 'bg-slate-900/50' : 'bg-indigo-50/30'} border-t ${theme.borderLight} p-4 md:p-6`}>
                                    <h4 className={`text-xs font-black uppercase tracking-widest ${theme.textHeading} mb-4 flex items-center gap-2`}>
                                        <History size={14} className="text-indigo-500" /> Edit History
                                    </h4>
                                    <div className="space-y-3">
                                        {order.editHistory.sort((a,b) => new Date(b.editedAt) - new Date(a.editedAt)).map((edit, idx) => (
                                            <div key={idx} className={`p-3 rounded-2xl bg-white dark:bg-slate-800 border ${theme.borderLight} flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm`}>
                                                <div className="flex items-start gap-2">
                                                    <div className="w-7 h-7 rounded-full bg-indigo-100 text-indigo-700 dark:bg-indigo-900/50 flex items-center justify-center flex-shrink-0"><User size={12} /></div>
                                                    <div>
                                                        <p className={`text-sm font-bold ${theme.textPrimary}`}>By <span className="font-black text-indigo-600">{edit.editedByName || 'Unknown'}</span></p>
                                                        <p className={`text-xs ${theme.textMuted} italic`}>"{edit.reason}"</p>
                                                    </div>
                                                </div>
                                                <div className={`flex items-center gap-1.5 text-xs font-bold text-gray-400 px-2.5 py-1 rounded-lg border ${theme.borderLight} bg-gray-50 dark:bg-white/5 whitespace-nowrap`}>
                                                    <Clock size={11} />{formatDate(edit.editedAt)}
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            </td>
                        </tr>
                    ) : null
                ) : undefined}
                mobileCardRender={activeTab === 'history' ? (order) => {
                    const { paymentStatus, balanceAmount, paymentMethod } = getPaymentDetails(order);
                    const tableNum = order.tableNumber || order.tableId?.tableNumber;
                    const customerLabel = order.customerId?.name || (tableNum ? `Table ${tableNum}` : (order.orderSource === 'QR_MENU' ? 'QR Guest' : 'Walk-in Customer'));
                    return (
                        <div className={`p-3 ${theme.surfaceBg}`}>
                            {/* Row 1: order info + amount */}
                            <div className="flex items-start justify-between gap-2 mb-2">
                                <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-1.5 flex-wrap mb-1">
                                        <span className="text-[10px] font-black px-2 py-0.5 rounded-md bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-400">#{order.orderNumber}</span>
                                        <span className="text-[10px] text-gray-400">{formatDate(order.createdAt)}</span>
                                    </div>
                                    <p className={`font-black text-sm truncate ${theme.textHeading}`}>{order.invoiceNumber || 'No Invoice'}</p>
                                    <p className={`text-xs font-bold truncate ${theme.textMuted}`}>
                                        {customerLabel}
                                        {tableNum && order.customerId?.name ? ` · Table ${tableNum}` : ''}
                                    </p>
                                </div>
                                <div className="text-right flex-shrink-0">
                                    <p className={`text-[10px] font-bold ${theme.textMuted}`}>Sub: {fmt(order.subtotal || 0)}</p>
                                    {((order.offerDiscountTotal || 0) > 0 || (order.discountTotal || 0) > 0) && (
                                        <p className="text-[10px] font-bold text-emerald-600">
                                            {(order.offerDiscountTotal || 0) > 0 && `Offer -${fmt(order.offerDiscountTotal)}`}
                                            {(order.offerDiscountTotal || 0) > 0 && (order.discountTotal || 0) > 0 && ' · '}
                                            {(order.discountTotal || 0) > 0 && `Disc -${fmt(order.discountTotal)}`}
                                        </p>
                                    )}
                                    <p className="font-black text-base text-indigo-600">{fmt(order.grandTotal)}</p>
                                    <div className="flex items-center justify-end gap-1.5 flex-wrap mt-0.5">
                                        <span className={`px-2 py-0.5 rounded text-[9px] font-black border ${PAY_PILL[paymentStatus] || PAY_PILL.UNPAID}`}>
                                            {paymentStatus} · {paymentMethod}
                                        </span>
                                        {paymentStatus !== 'PAID' && balanceAmount > 0 && (
                                            <span className="text-[9px] font-black text-red-500">Bal: {fmt(balanceAmount)}</span>
                                        )}
                                    </div>
                                </div>
                            </div>
                            {/* Row 2: items badge + actions */}
                            <div className="flex items-center gap-1.5 flex-wrap">
                                <span className={`px-2 py-1 rounded-lg text-[10px] font-black ${theme.mode === 'dark' ? 'bg-white/5 text-slate-300' : 'bg-gray-100 text-gray-600'}`}>
                                    {order.items?.length || 0} Items
                                </span>
                                <button onClick={e => { e.stopPropagation(); setViewOrderTarget(order); setIsViewModalOpen(true); }} className="p-1.5 text-indigo-500 bg-indigo-50 dark:bg-indigo-900/30 rounded-lg" title="View details">
                                    <Eye size={14} />
                                </button>
                                <button onClick={e => { e.stopPropagation(); handleEditSale(order); }} className="p-1.5 text-amber-500 bg-amber-50 dark:bg-amber-900/30 rounded-lg" title="Edit sale">
                                    <Edit3 size={14} />
                                </button>
                                {balanceAmount > 0 && paymentStatus !== 'PAID' && (
                                    <button onClick={e => { e.stopPropagation(); setPayTargetOrder(order); setIsPayInOpen(true); }} className="p-1.5 text-emerald-600 bg-emerald-50 dark:bg-emerald-900/30 rounded-lg" title="Record Payment">
                                        <CreditCard size={14} />
                                    </button>
                                )}
                                <button onClick={e => { e.stopPropagation(); setPrintModalOrder(order); }} className="p-1.5 text-blue-500 bg-blue-50 dark:bg-blue-900/30 rounded-lg" title="Print receipt">
                                    <Printer size={14} />
                                </button>
                                <button onClick={e => { e.stopPropagation(); handleShareOrder(order); }} className="p-1.5 text-purple-600 bg-purple-50 dark:bg-purple-900/30 rounded-lg" title="Share invoice">
                                    <Share2 size={14} />
                                </button>
                                <button onClick={e => { e.stopPropagation(); handleProcessReturn(order); }} className="px-3 py-1.5 rounded-lg text-[10px] font-black bg-orange-600 text-white flex items-center gap-1 shadow-sm" title="Return">
                                    <RotateCcw size={11} /> Return
                                </button>

                                <button onClick={e => { e.stopPropagation(); promptDeleteOrder(order); }} className="p-1.5 text-red-400 bg-red-50 dark:bg-red-900/30 rounded-lg" title="Delete order">
                                    <Trash2 size={14} />
                                </button>
                                {order.editHistory?.length > 0 && (
                                    <button onClick={e => { e.stopPropagation(); toggleOrderArea(order._id); }} className={`p-1.5 rounded-lg border ${theme.borderLight} ${theme.textMuted}`}>
                                        {expandedOrders[order._id] ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                                    </button>
                                )}
                            </div>
                            {/* Expanded edit history */}
                            {expandedOrders[order._id] && order.editHistory?.length > 0 && (
                                <div className={`mt-3 p-3 rounded-xl ${theme.mode === 'dark' ? 'bg-slate-900/50' : 'bg-indigo-50/30'} border ${theme.borderLight}`}>
                                    <p className={`text-[10px] font-black uppercase tracking-widest ${theme.textSecondary} mb-2`}>Edit History</p>
                                    {order.editHistory.sort((a,b) => new Date(b.editedAt) - new Date(a.editedAt)).map((edit, idx) => (
                                        <div key={idx} className={`mb-2 p-2 rounded-xl bg-white dark:bg-slate-800 border ${theme.borderLight}`}>
                                            <p className={`text-xs font-bold ${theme.textPrimary}`}><span className="text-indigo-600">{edit.editedByName}</span> · {formatDate(edit.editedAt)}</p>
                                            <p className={`text-[10px] ${theme.textMuted} italic`}>"{edit.reason}"</p>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    );
                } : (ret) => (
                    <div className={`p-3 ${theme.surfaceBg}`}>
                        <div className="flex items-start justify-between gap-2 mb-2">
                            <div>
                                <div className="flex items-center gap-1.5 mb-1">
                                    <span className="text-[10px] font-black px-2 py-0.5 rounded-md bg-orange-100 text-orange-700">#{ret.returnNumber}</span>
                                    <span className="text-[10px] text-gray-400">{formatDate(ret.returnDate)}</span>
                                </div>
                                <p className={`font-black text-sm ${theme.textHeading}`}>Order #{ret.orderId?.orderNumber}</p>
                                <p className={`text-xs ${theme.textMuted}`}>{ret.orderId?.customerId?.name || 'Walk-in'}</p>
                            </div>
                            <div className="text-right flex-shrink-0">
                                <p className="font-black text-sm text-orange-600">-{fmt(ret.totalReturnAmount)}</p>
                                <p className={`text-xs font-bold ${theme.textMuted}`}>Net: {fmt(ret.netAmount)}</p>
                            </div>
                        </div>
                        <div className="flex items-center gap-2">
                            <button onClick={e => { e.stopPropagation(); handleViewReturnDetail(ret); }} className={`p-1.5 rounded-lg border ${theme.borderLight} ${theme.textMuted}`}><Eye size={14} /></button>
                            <button className={`p-1.5 rounded-lg border ${theme.borderLight} ${theme.textMuted}`}><ArrowUpRight size={14} /></button>
                        </div>
                    </div>
                )}
            />

            {/* Modals */}
            <OrderDetailModal
                isOpen={isViewModalOpen}
                onClose={() => setIsViewModalOpen(false)}
                order={viewOrderTarget}
                theme={theme}
                formatCurrency={fmt}
                formatDate={formatDate}
                onPrint={(order) => setPrintModalOrder(order)}
                onShare={handleShareOrder}
            />

            <PrintFormatModal
                isOpen={!!printModalOrder}
                onClose={() => setPrintModalOrder(null)}
                order={printModalOrder}
                loading={isPrintLoading}
                onSelectFormat={async (format) => {
                    const target = printModalOrder;
                    setPrintModalOrder(null);
                    await handlePrintBill(target, format);
                }}
            />

            <ShareInvoiceModal
                isOpen={isShareModalOpen}
                onClose={() => { setIsShareModalOpen(false); setShareTargetOrder(null); }}
                type="sale"
                data={shareTargetOrder}
                organization={organization}
                branches={branches}
                currentUser={user}
                formatCurrency={fmt}
            />

            {selectedOrder && (
                <OrderReturnSheet
                    isOpen={isReturnSheetOpen}
                    onClose={() => setIsReturnSheetOpen(false)}
                    order={selectedOrder}
                    onSuccess={fetchSales}
                />
            )}

            <ReturnDetailModal
                isOpen={isReturnDetailOpen}
                onClose={() => setIsReturnDetailOpen(false)}
                returnData={selectedReturn}
                theme={theme}
                formatCurrency={formatCurrency}
                formatDate={formatDate}
            />

            {isPayInOpen && payTargetOrder && (
                <PayInSheet
                    isOpen={isPayInOpen}
                    onClose={() => { setIsPayInOpen(false); setPayTargetOrder(null); }}
                    order={payTargetOrder}
                    onSuccess={fetchSales}
                />
            )}

            <CommonDialog
                isOpen={confirmDialog.isOpen}
                onClose={() => setConfirmDialog(prev => ({ ...prev, isOpen: false }))}
                onConfirm={confirmDialog.onConfirm}
                title={confirmDialog.title}
                message={confirmDialog.message}
                type={confirmDialog.type}
                confirmText={confirmDialog.confirmText}
                cancelText="Cancel"
            />
        </div>
    );
};

export default SalesList;
