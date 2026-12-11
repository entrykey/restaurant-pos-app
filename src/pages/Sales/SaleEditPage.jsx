import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import {
    ArrowLeft, Save, Plus, Minus, Trash2, Search, AlertCircle,
    ShoppingBag, Loader2, ChevronDown
} from 'lucide-react';
import { toast } from 'react-hot-toast';
import { useTheme } from '../../context/ThemeContext';
import { useApp } from '../../context/AppContext';
import { formatCurrency } from '../../utils/format';
import { orderService, itemService } from '../../services/api';

const SaleEditPage = () => {
    const { id } = useParams();
    const navigate = useNavigate();
    const location = useLocation();
    const { theme } = useTheme();
    const { currentShopId, formatCurrency: appFormatCurrency } = useApp();
    const fmt = appFormatCurrency || formatCurrency;

    const [order, setOrder] = useState(location.state?.order || null);
    const [loadingOrder, setLoadingOrder] = useState(!location.state?.order);
    const [saving, setSaving] = useState(false);
    const [items, setItems] = useState([]);
    const [notes, setNotes] = useState('');
    const [error, setError] = useState(null);
    const [discountTotal, setDiscountTotal] = useState(0);
    const [discountType, setDiscountType] = useState('flat');
    const [discountInput, setDiscountInput] = useState('');
    const [isBreakdownOpen, setIsBreakdownOpen] = useState(true);

    const [searchQuery, setSearchQuery] = useState('');
    const [searchResults, setSearchResults] = useState([]);
    const [isSearching, setIsSearching] = useState(false);

    const goBackToSales = useCallback(() => {
        const match = location.pathname.match(/^(.*)\/sales\/edit\/[^/]+$/);
        const base = match?.[1] || '';
        navigate(`${base}/sales-history`);
    }, [location.pathname, navigate]);

    useEffect(() => {
        let active = true;
        const loadOrder = async () => {
            if (!id) return;
            setLoadingOrder(true);
            try {
                const res = await orderService.getOrderById(id);
                const fetched = res?.data || res;
                if (active && fetched) {
                    setOrder(fetched);
                }
            } catch (err) {
                if (active && !order) {
                    setError(err?.message || 'Failed to load sale details');
                }
            } finally {
                if (active) setLoadingOrder(false);
            }
        };
        loadOrder();
        return () => { active = false; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [id]);

    useEffect(() => {
        if (!order) return;
        setItems((order.items || []).map(item => ({
            itemId: item.itemId?._id || item.itemId,
            name: item.itemId?.name || item.itemName,
            quantity: item.quantity,
            price: item.price,
            taxPercent: item.taxPercent || item.itemId?.taxPercent || 0,
            weightBased: item.itemId?.weightBased || false,
        })));
        setNotes(order.notes || '');
        const existingDiscount = order.discountTotal || 0;
        setDiscountTotal(existingDiscount);
        setDiscountInput(existingDiscount > 0 ? String(existingDiscount) : '');
        setDiscountType('flat');
        setError(null);
    }, [order]);

    const handleSearch = useCallback(async (query) => {
        if (!query || query.length < 2) {
            setSearchResults([]);
            return;
        }
        setIsSearching(true);
        try {
            const response = await itemService.getItems({
                search: query,
                filters: { shopId: order?.shopId || currentShopId },
            });
            setSearchResults(response.data || []);
        } catch (err) {
            console.error('Search failed:', err);
        } finally {
            setIsSearching(false);
        }
    }, [order?.shopId, currentShopId]);

    useEffect(() => {
        if (!searchQuery) {
            setSearchResults([]);
            return;
        }
        const timer = setTimeout(() => {
            handleSearch(searchQuery);
        }, 400);
        return () => clearTimeout(timer);
    }, [searchQuery, handleSearch]);

    const updateQty = (itemId, delta) => {
        setItems(prev => prev.map(i => {
            if (String(i.itemId) === String(itemId)) {
                const isWeight = i.weightBased || (Number(i.quantity) % 1 !== 0);
                const step = isWeight ? 0.1 : 1;
                const minQty = isWeight ? 0.001 : 1;
                const newQty = Math.max(minQty, parseFloat((Number(i.quantity) + (delta * step)).toFixed(3)));
                return { ...i, quantity: newQty };
            }
            return i;
        }));
    };

    const setExactQty = (itemId, rawVal) => {
        const parsed = parseFloat(rawVal);
        if (rawVal === '' || isNaN(parsed)) return;
        setItems(prev => prev.map(i => (
            String(i.itemId) === String(itemId)
                ? { ...i, quantity: Math.max(0.001, parsed) }
                : i
        )));
    };

    const addItem = (item) => {
        const existing = items.find(i => String(i.itemId) === String(item._id));
        if (existing) {
            updateQty(item._id, 1);
        } else {
            setItems(prev => [...prev, {
                itemId: item._id,
                name: item.name,
                quantity: 1,
                price: item.pricing?.sellingPrice || 0,
                taxPercent: item.taxPercent || 0,
                weightBased: item.weightBased || false,
            }]);
        }
        setSearchQuery('');
        setSearchResults([]);
    };

    const removeItem = (itemId) => {
        setItems(prev => prev.filter(i => String(i.itemId) !== String(itemId)));
    };

    const calculateTotals = () => {
        let subtotal = 0;
        let taxTotal = 0;
        const taxBreakdown = {};

        items.forEach(item => {
            const itemTotal = (Number(item.price) || 0) * (Number(item.quantity) || 0);
            subtotal += itemTotal;

            const txRate = item.taxPercent || 0;
            if (txRate > 0) {
                const itemTax = parseFloat(((itemTotal * txRate) / 100).toFixed(4));
                taxTotal += itemTax;
                const key = `GST ${txRate}%`;
                if (!taxBreakdown[key]) taxBreakdown[key] = { name: key, rate: txRate, amount: 0 };
                taxBreakdown[key].amount = parseFloat((taxBreakdown[key].amount + itemTax).toFixed(4));
            }
        });

        subtotal = parseFloat(subtotal.toFixed(4));
        taxTotal = parseFloat(taxTotal.toFixed(4));
        const clampedDiscTotal = discountType === 'percent'
            ? Math.min(100, Math.max(0, discountTotal))
            : Math.min(subtotal, Math.max(0, discountTotal));
        const disc = discountType === 'percent'
            ? parseFloat(((subtotal * clampedDiscTotal) / 100).toFixed(4))
            : clampedDiscTotal;
        const grandTotal = parseFloat(Math.max(0, subtotal + taxTotal - disc).toFixed(4));
        return { subtotal, taxTotal, grandTotal, discountTotal: disc, taxBreakdown: Object.values(taxBreakdown) };
    };

    const totals = calculateTotals();

    const applyDiscount = (type, raw) => {
        let val = parseFloat(raw);
        if (isNaN(val) || val < 0) {
            val = 0;
            raw = '';
        }
        let cleanRaw = raw;
        if (type === 'percent') {
            if (val > 100) {
                val = 100;
                cleanRaw = '100';
                setError('Percentage discount cannot exceed 100%');
            } else if (error && error.includes('Percentage discount')) {
                setError(null);
            }
        }
        setDiscountType(type);
        setDiscountInput(cleanRaw);
        setDiscountTotal(val);
    };

    const handleSave = async () => {
        setError(null);
        if (!order?._id) return;
        if (items.length === 0) {
            setError('Cannot save an empty order. Please add at least one item.');
            return;
        }
        if (!notes || notes.trim() === '') {
            setError('Please provide a reason for editing this sale in the Order Notes field.');
            return;
        }
        setSaving(true);
        try {
            await orderService.updateOrder(order._id, {
                items,
                notes,
                ...totals,
                paymentStatus: (order.totalPaid >= totals.grandTotal) ? 'PAID' : 'PARTIAL',
            });
            toast.success('Sale updated successfully');
            goBackToSales();
        } catch (err) {
            setError(err.response?.data?.message || err.message || 'Failed to update sale');
        } finally {
            setSaving(false);
        }
    };

    if (loadingOrder) {
        return (
            <div className={`min-h-full p-6 flex items-center justify-center ${theme.pageBg}`}>
                <div className="flex flex-col items-center gap-3">
                    <Loader2 size={32} className="animate-spin text-indigo-600" />
                    <p className={`text-sm font-bold ${theme.textMuted}`}>Loading sale details...</p>
                </div>
            </div>
        );
    }

    if (!order) {
        return (
            <div className={`min-h-full p-6 flex items-center justify-center ${theme.pageBg}`}>
                <div className={`max-w-md w-full p-8 rounded-3xl border ${theme.borderLight} ${theme.surfaceBg} text-center space-y-4`}>
                    <AlertCircle size={36} className="text-red-500 mx-auto" />
                    <h2 className={`text-xl font-black ${theme.textHeading}`}>Sale Not Found</h2>
                    <p className={`text-sm font-medium ${theme.textMuted}`}>{error || 'Unable to locate this sale.'}</p>
                    <button
                        type="button"
                        onClick={goBackToSales}
                        className="px-5 py-2.5 rounded-xl bg-indigo-600 text-white font-bold text-sm hover:bg-indigo-700"
                    >
                        Back to Sales History
                    </button>
                </div>
            </div>
        );
    }

    return (
        <div className={`min-h-full p-4 md:p-8 space-y-6 ${theme.pageBg}`}>
            {/* Top Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                    <button
                        type="button"
                        onClick={goBackToSales}
                        className={`p-2.5 rounded-2xl border ${theme.borderLight} ${theme.surfaceBg} ${theme.textPrimary} hover:bg-indigo-50 dark:hover:bg-white/10 transition-colors`}
                        title="Back to Sales History"
                    >
                        <ArrowLeft size={20} />
                    </button>
                    <div className={`w-12 h-12 ${theme.mode === 'dark' ? 'bg-indigo-900/40 text-indigo-400' : 'bg-indigo-100 text-indigo-600'} rounded-2xl flex items-center justify-center shrink-0`}>
                        <ShoppingBag size={24} />
                    </div>
                    <div>
                        <h1 className={`text-2xl font-black ${theme.textHeading}`}>Edit Sale</h1>
                        <p className={`text-sm font-bold ${theme.textMuted}`}>
                            {order.invoiceNumber || `Order #${order.orderNumber}`} • {order.customerId?.name || 'Walk-in'}
                        </p>
                    </div>
                </div>

                <div className="flex items-center gap-3">
                    <button
                        type="button"
                        onClick={goBackToSales}
                        className={`px-4 py-2.5 rounded-xl border ${theme.borderLight} ${theme.surfaceBg} font-bold text-sm ${theme.textSecondary} hover:opacity-80`}
                    >
                        Cancel
                    </button>
                    <button
                        type="button"
                        onClick={handleSave}
                        disabled={saving || items.length === 0}
                        className="px-6 py-2.5 rounded-xl font-black text-sm text-white bg-indigo-600 hover:bg-indigo-700 shadow-lg flex items-center gap-2 disabled:opacity-50"
                    >
                        {saving ? <Loader2 size={18} className="animate-spin" /> : <Save size={18} />}
                        {saving ? 'Saving...' : 'Save & Update Sale'}
                    </button>
                </div>
            </div>

            {error && (
                <div className="p-4 rounded-2xl bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-900/30 flex items-center gap-3 text-red-600">
                    <AlertCircle size={20} className="shrink-0" />
                    <p className="text-sm font-bold">{error}</p>
                </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Left Column: Add Item + Ordered Items + Notes */}
                <div className="lg:col-span-2 space-y-6">
                    {/* Add Item Search */}
                    <div className={`p-5 rounded-3xl border ${theme.borderLight} ${theme.surfaceBg} space-y-3 shadow-xs`}>
                        <h3 className={`text-xs font-black uppercase tracking-widest flex items-center gap-2 ${theme.textSecondary}`}>
                            <Plus size={15} /> Add New Item
                        </h3>
                        <div className="relative">
                            <Search className={`absolute left-4 top-1/2 -translate-y-1/2 ${theme.textMuted}`} size={18} />
                            <input
                                type="text"
                                placeholder="Search products by name or code..."
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                className={`w-full pl-11 pr-11 py-3.5 rounded-2xl border outline-none transition-all font-bold text-sm ${theme.inputBg} ${theme.textPrimary} ${theme.borderLight} focus:border-indigo-500`}
                            />
                            {isSearching && <Loader2 className="absolute right-4 top-1/2 -translate-y-1/2 animate-spin text-indigo-500" size={18} />}
                        </div>

                        {searchResults.length > 0 && (
                            <div className={`rounded-2xl border ${theme.borderLight} ${theme.surfaceBg} overflow-hidden shadow-lg max-h-60 overflow-y-auto`}>
                                {searchResults.map(item => (
                                    <button
                                        key={item._id}
                                        type="button"
                                        onClick={() => addItem(item)}
                                        className={`w-full p-3.5 flex items-center justify-between hover:bg-gray-100 dark:hover:bg-white/5 transition-all text-left border-b last:border-b-0 ${theme.borderLight}`}
                                    >
                                        <div>
                                            <p className={`font-black text-sm ${theme.textPrimary}`}>{item.name}</p>
                                            <p className={`text-xs font-bold ${theme.textMuted}`}>{item.itemCode}</p>
                                        </div>
                                        <p className="font-black text-sm text-indigo-600 dark:text-indigo-400">
                                            {fmt(item.pricing?.sellingPrice || 0)}
                                        </p>
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>

                    {/* Ordered Items */}
                    <div className={`p-5 rounded-3xl border ${theme.borderLight} ${theme.surfaceBg} space-y-4 shadow-xs`}>
                        <div className="flex items-center justify-between">
                            <h3 className={`text-xs font-black uppercase tracking-widest ${theme.textSecondary}`}>
                                Ordered Items
                            </h3>
                            <span className={`text-[11px] font-black px-2.5 py-0.5 rounded-lg ${theme.mode === 'dark' ? 'bg-indigo-900/30 text-indigo-400' : 'bg-indigo-50 text-indigo-600'}`}>
                                {items.length} total
                            </span>
                        </div>

                        <div className={`rounded-2xl border overflow-hidden ${theme.borderLight} divide-y ${theme.borderLight}`}>
                            {items.map((item, idx) => (
                                <div key={`${item.itemId}_${idx}`} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                                    <div className="flex-1 min-w-0">
                                        <p className={`font-black text-sm ${theme.textPrimary} truncate`}>{item.name}</p>
                                        <p className={`text-xs font-bold ${theme.textMuted}`}>{fmt(item.price)} each</p>
                                    </div>

                                    <div className="flex items-center justify-between sm:justify-end gap-4">
                                        <div className={`flex items-center gap-2 p-1 rounded-xl border ${theme.borderLight} ${theme.inputBg}`}>
                                            <button
                                                type="button"
                                                onClick={() => updateQty(item.itemId, -1)}
                                                className={`w-8 h-8 rounded-lg flex items-center justify-center ${theme.surfaceBg} border ${theme.borderLight} ${theme.textPrimary} shadow-xs`}
                                            >
                                                <Minus size={14} />
                                            </button>
                                            <input
                                                type="number"
                                                step="any"
                                                min="0.001"
                                                onWheel={(e) => e.target.blur()}
                                                value={item.quantity}
                                                onChange={(e) => setExactQty(item.itemId, e.target.value)}
                                                className={`w-16 text-center font-black text-sm bg-transparent outline-none ${theme.textPrimary}`}
                                            />
                                            <button
                                                type="button"
                                                onClick={() => updateQty(item.itemId, 1)}
                                                className={`w-8 h-8 rounded-lg flex items-center justify-center ${theme.surfaceBg} border ${theme.borderLight} ${theme.textPrimary} shadow-xs`}
                                            >
                                                <Plus size={14} />
                                            </button>
                                        </div>

                                        <div className="text-right min-w-[96px]">
                                            <p className={`font-black text-sm ${theme.textPrimary}`}>{fmt((Number(item.price) || 0) * (Number(item.quantity) || 0))}</p>
                                        </div>

                                        <button
                                            type="button"
                                            onClick={() => removeItem(item.itemId)}
                                            className={`p-2 transition-colors ${theme.textMuted} hover:text-red-500`}
                                            title="Remove Item"
                                        >
                                            <Trash2 size={18} />
                                        </button>
                                    </div>
                                </div>
                            ))}
                            {items.length === 0 && (
                                <div className={`p-10 text-center italic font-bold ${theme.textMuted}`}>
                                    No items in order
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Order Notes */}
                    <div className={`p-5 rounded-3xl border ${theme.borderLight} ${theme.surfaceBg} space-y-3 shadow-xs`}>
                        <h3 className={`text-xs font-black uppercase tracking-widest ${theme.textSecondary}`}>
                            Order Notes <span className="text-red-500">*</span>
                        </h3>
                        <textarea
                            value={notes}
                            onChange={(e) => setNotes(e.target.value)}
                            placeholder="Add reason for edit or general order notes..."
                            className={`w-full p-4 rounded-2xl border outline-none h-24 resize-none transition-all text-sm font-medium ${theme.inputBg} ${theme.textPrimary} ${theme.borderLight} focus:border-indigo-500`}
                        />
                    </div>
                </div>

                {/* Right Column: Summary & Save */}
                <div className="lg:col-span-1">
                    <div className={`p-6 rounded-3xl border ${theme.borderLight} ${theme.surfaceBg} space-y-4 shadow-sm sticky top-6`}>
                        <button
                            type="button"
                            onClick={() => setIsBreakdownOpen(prev => !prev)}
                            className={`flex items-center justify-between w-full text-xs font-black ${theme.textMuted} border-b ${theme.borderLight} pb-3`}
                        >
                            <span className="uppercase tracking-wider text-[11px] font-black text-indigo-600 dark:text-indigo-400">
                                Bill Breakdown & Discount
                            </span>
                            <ChevronDown size={15} className={`transition-transform duration-200 text-indigo-600 dark:text-indigo-400 ${isBreakdownOpen ? 'rotate-180' : ''}`} />
                        </button>

                        {isBreakdownOpen && (
                            <div className="space-y-3">
                                <div className="flex justify-between items-center text-sm font-bold">
                                    <span className={theme.textMuted}>Subtotal</span>
                                    <span className={theme.textPrimary}>{fmt(totals.subtotal)}</span>
                                </div>

                                <div className={`rounded-xl border ${theme.borderLight} ${theme.inputBg} overflow-hidden`}>
                                    <div className={`flex items-center border-b ${theme.borderLight}`}>
                                        <span className={`px-3 text-[10px] font-black uppercase tracking-wider ${theme.textMuted}`}>Discount</span>
                                        <div className="ml-auto flex">
                                            <button
                                                type="button"
                                                onClick={() => applyDiscount('flat', discountInput)}
                                                className={`px-3 py-1.5 text-[10px] font-black transition-all ${discountType === 'flat' ? 'bg-indigo-600 text-white' : theme.textMuted}`}
                                            >
                                                Flat
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => applyDiscount('percent', discountInput)}
                                                className={`px-3 py-1.5 text-[10px] font-black transition-all ${discountType === 'percent' ? 'bg-indigo-600 text-white' : theme.textMuted}`}
                                            >
                                                % Off
                                            </button>
                                        </div>
                                    </div>
                                    <input
                                        type="number"
                                        min="0"
                                        onWheel={(e) => e.target.blur()}
                                        max={discountType === 'percent' ? '100' : undefined}
                                        value={discountInput}
                                        onChange={e => applyDiscount(discountType, e.target.value)}
                                        placeholder={discountType === 'percent' ? 'Enter % (max 100)' : 'Enter amount'}
                                        className={`w-full px-3 py-2 text-sm font-black outline-none bg-transparent ${theme.textPrimary}`}
                                    />
                                </div>

                                {totals.discountTotal > 0 && (
                                    <div className="flex justify-between items-center text-sm font-bold text-emerald-600">
                                        <span>Discount Applied</span>
                                        <span>-{fmt(totals.discountTotal)}</span>
                                    </div>
                                )}

                                <div className="flex justify-between items-center text-sm font-bold">
                                    <span className={theme.textMuted}>Tax Total</span>
                                    <span className={theme.textPrimary}>{fmt(totals.taxTotal)}</span>
                                </div>
                            </div>
                        )}

                        <div className={`flex justify-between items-center pt-3 border-t border-dashed ${theme.borderLight}`}>
                            <span className={`text-base font-black ${theme.textPrimary}`}>Grand Total</span>
                            <span className={`text-2xl font-black ${theme.mode === 'dark' ? 'text-indigo-400' : 'text-indigo-600'}`}>
                                {fmt(totals.grandTotal)}
                            </span>
                        </div>

                        <button
                            type="button"
                            onClick={handleSave}
                            disabled={saving || items.length === 0}
                            className="w-full py-3.5 rounded-2xl font-black text-white bg-indigo-600 hover:bg-indigo-700 shadow-xl flex items-center justify-center gap-2 disabled:opacity-50"
                        >
                            {saving ? <Loader2 size={20} className="animate-spin" /> : <Save size={18} />}
                            {saving ? 'Saving...' : 'Save & Update Sale'}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default SaleEditPage;
