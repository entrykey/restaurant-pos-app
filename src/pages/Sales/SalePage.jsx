import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import {
    ArrowLeft, Save, Plus, Trash2, Search, User, Building, Package,
    Check, X, Phone, Mail, MapPin, Loader2, ShoppingBag, CreditCard, Banknote, Printer,
    Layers, FileText, FileCheck, ChevronRight
} from "lucide-react";
import { useNavigate, Link } from "react-router-dom";
import { itemService, taxService, unitService, orderService, customerService } from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import { useApp } from "../../context/AppContext";
import { useOrder } from "../../context/OrderContext";
import { useTheme } from "../../context/ThemeContext";
import ProductPage from "../Inventory/ProductPage";
import DatePicker from "../../components/ui/DatePicker";
import CommonSelect from "../../components/ui/CommonSelect";
import { toast } from "react-hot-toast";
import { findTaxForItem, resolveIsExclusiveTax } from "../../utils/taxUtils";
import { applyBogoQuantity, getCrossItemFreeAdds } from "../../utils/posOfferHelpers";
import { loadBillPrintSettings, buildBillExtraInfo, buildPrintHeader, printSaleOrder } from "../../utils/printSettingsUtils";

const PAYMENT_METHODS = [
    { id: "CASH", label: "Cash", icon: Banknote },
    { id: "CARD", label: "Card", icon: CreditCard },
    { id: "UPI", label: "UPI", icon: CreditCard },
    { id: "ONLINE", label: "Online", icon: CreditCard },
];

const calcLineTax = (price, qty, taxPercent, isExclusiveTax = false) => {
    const lineTotal = (Number(price) || 0) * (Number(qty) || 0);
    const r = Number(taxPercent) || 0;
    if (!r) return 0;
    if (isExclusiveTax) {
        return parseFloat(((lineTotal * r) / 100).toFixed(4));
    } else {
        const baseLine = lineTotal / (1 + r / 100);
        return parseFloat((lineTotal - baseLine).toFixed(4));
    }
};

const SalePage = () => {
    const navigate = useNavigate();
    const { user } = useAuth();
    const { activeBranchId, formatCurrency, branches, currentShopId, businessType, organization, currencySymbol } = useApp();
    const { calculateBillDetails, fetchActiveOffers, dismissOffer, offers } = useOrder();
    const { theme } = useTheme();

    const [loading, setLoading] = useState(false);
    const [customers, setCustomers] = useState([]);
    const [stockItems, setStockItems] = useState([]);
    const [shopTaxes, setShopTaxes] = useState([]);
    const [allShopTaxes, setAllShopTaxes] = useState([]);
    const [units, setUnits] = useState([]);
    const [paymentMethod, setPaymentMethod] = useState("CASH");

    const [formData, setFormData] = useState({
        customerId: "",
        branchId: activeBranchId || "",
        saleDate: new Date().toISOString().split("T")[0],
        notes: "",
        discountTotal: 0,
        items: [],
        subtotal: 0,
        taxTotal: 0,
        grandTotal: 0,
    });

    const [customerSearch, setCustomerSearch] = useState("");
    const [showCustomerResults, setShowCustomerResults] = useState(false);
    const customerContainerRef = useRef(null);
    const [isCustomerModalOpen, setIsCustomerModalOpen] = useState(false);
    const [savingCustomer, setSavingCustomer] = useState(false);
    const [customerFormData, setCustomerFormData] = useState({
        name: "",
        phone: "",
        email: "",
        taxId: "",
        address: "",
    });
    const [isProductModalOpen, setIsProductModalOpen] = useState(false);
    const [productPrefillData, setProductPrefillData] = useState(null);
    const [discountType, setDiscountType] = useState('flat'); // 'flat' | 'percent'
    const [isAutoRoundOff, setIsAutoRoundOff] = useState(true);
    const [printInvoice, setPrintInvoice] = useState(true);
    const [printFormat, setPrintFormat] = useState("thermal");
    const [billPrintSettings, setBillPrintSettings] = useState(null);

    const fetchInitialData = useCallback(async (branchIdArg) => {
        const branchId = branchIdArg || formData.branchId || activeBranchId;
        if (!currentShopId) return;
        try {
            const [customersData, itemsRes, taxesRes, unitsRes] = await Promise.all([
                customerService.getCustomers({ branchId, limit: 200 }),
                itemService.getItems({
                    filters: {
                        shopId: currentShopId,
                        itemType: ["STOCK", "TRADE"],
                        branchId: branchId || undefined,
                    },
                    limit: 500,
                }),
                taxService.getTaxes({ branchId }),
                unitService.getUnits(),
            ]);
            setCustomers(Array.isArray(customersData) ? customersData : customersData?.data || []);
            const items = itemsRes.data || [];
            const allTaxes = Array.isArray(taxesRes) ? taxesRes : [];
            const activeTaxes = allTaxes.filter(t => t.isActive !== false);
            setAllShopTaxes(allTaxes);
            setShopTaxes(activeTaxes);

            setStockItems(items.map((item) => {
                const taxList = allTaxes.length ? allTaxes : activeTaxes;
                const taxObj = findTaxForItem(item, taxList);
                const taxPercent = taxObj?.percentage !== undefined && taxObj?.percentage !== null
                    ? Number(taxObj.percentage)
                    : Number(
                        item.taxPercent ?? 
                        item.tax_percent ?? 
                        item.taxRate ?? 
                        item.tax_rate ?? 
                        item.gst ?? 
                        item.tax ?? 
                        (typeof item.taxId === 'object' ? item.taxId?.percentage : undefined) ?? 
                        0
                    );
                const isExclusiveTax = resolveIsExclusiveTax(item, taxObj);
                const resolvedTaxId = taxObj?._id || taxObj?.id || (typeof item.taxId === 'string' ? item.taxId : item.taxId?._id) || null;
                const resolvedTaxType = (taxObj?.taxType || (typeof item.taxId === 'object' ? item.taxId?.taxType : null) || (isExclusiveTax ? 'EXCLUSIVE' : 'INCLUSIVE')).toUpperCase();

                const allUnits = unitsRes || [];
                const priUnitName = item.primaryUnitName || item.unitId?.name || (allUnits.find(u => String(u._id || u.id) === String(item.unitId?._id || item.unitId))?.name) || "";
                const secUnitName = item.secondaryUnitName || item.secondaryUnitId?.name || (allUnits.find(u => String(u._id || u.id) === String(item.secondaryUnitId?._id || item.secondaryUnitId))?.name) || "";

                return {
                    ...item,
                    taxId: resolvedTaxId,
                    taxPercent,
                    taxType: resolvedTaxType,
                    isExclusiveTax,
                    primaryUnitName: priUnitName,
                    unitName: priUnitName,
                    secondaryUnitName: secUnitName,
                };
            }));
            setUnits(unitsRes || []);
        } catch (error) {
            console.error("Error loading sale form data:", error);
            toast.error("Failed to load products");
        }
    }, [currentShopId, formData.branchId, activeBranchId]);

    useEffect(() => {
        if (currentShopId) fetchInitialData(activeBranchId);
        if (activeBranchId) {
            setFormData((prev) => ({ ...prev, branchId: activeBranchId }));
        }
    }, [currentShopId, activeBranchId, fetchInitialData]);

    useEffect(() => {
        if (currentShopId && activeBranchId) {
            fetchActiveOffers(currentShopId, activeBranchId);
        }
    }, [currentShopId, activeBranchId, fetchActiveOffers]);

    useEffect(() => {
        const loadPrintPrefs = async () => {
            const branchId = formData.branchId || activeBranchId;
            if (!currentShopId || !branchId) return;
            try {
                const settings = await loadBillPrintSettings(currentShopId, branchId);
                setBillPrintSettings(settings);
                setPrintInvoice(settings.printOnCompleteSale !== false);
                if (settings?.defaultFormat) {
                    setPrintFormat(String(settings.defaultFormat).toLowerCase() === 'a4' ? 'a4' : 'thermal');
                }
            } catch {
                setPrintInvoice(true);
            }
        };
        loadPrintPrefs();
    }, [currentShopId, activeBranchId, formData.branchId]);

    const buildLineItem = useCallback((item, quantity) => {
        const sellingPrice = item.pricing?.sellingPrice ?? item.sellingPrice ?? 0;
        const taxList = allShopTaxes.length ? allShopTaxes : shopTaxes;
        const taxObj = findTaxForItem(item, taxList);
        const resolvedTaxPercent = taxObj?.percentage !== undefined && taxObj?.percentage !== null
            ? Number(taxObj.percentage)
            : Number(
                item.taxPercent ?? 
                item.tax_percent ?? 
                item.taxRate ?? 
                item.tax_rate ?? 
                item.gst ?? 
                item.tax ?? 
                (typeof item.taxId === 'object' ? item.taxId?.percentage : undefined) ?? 
                0
            );
        const isExclusiveTax = resolveIsExclusiveTax(item, taxObj);
        const resolvedTaxId = taxObj?._id || taxObj?.id || (typeof item.taxId === 'string' ? item.taxId : item.taxId?._id) || null;
        const resolvedTaxType = (taxObj?.taxType || (typeof item.taxId === 'object' ? item.taxId?.taxType : null) || (isExclusiveTax ? 'EXCLUSIVE' : 'INCLUSIVE')).toUpperCase();

        return {
            itemId: item._id || item.itemId,
            name: item.name,
            itemCode: item.itemCode,
            quantity,
            sellingPrice,
            discountAmount: 0,
            categoryId: item.categoryId?._id || item.categoryId || null,
            category_id: item.categoryId?._id || item.categoryId || null,
            taxId: resolvedTaxId,
            taxPercent: resolvedTaxPercent,
            taxType: resolvedTaxType,
            taxAmount: calcLineTax(sellingPrice, quantity, resolvedTaxPercent, isExclusiveTax),
            isExclusiveTax,
            unitId: item.unitId?._id || item.unitId,
            primaryUnitName: item.primaryUnitName || item.unitId?.name || (units.find(u => String(u._id || u.id) === String(item.unitId?._id || item.unitId))?.name) || "",
            unitName: item.unitName || item.primaryUnitName || item.unitId?.name || "",
            secondaryUnitId: item.secondaryUnitId?._id || item.secondaryUnitId,
            secondaryUnitName: item.secondaryUnitName || item.secondaryUnitId?.name || (units.find(u => String(u._id || u.id) === String(item.secondaryUnitId?._id || item.secondaryUnitId))?.name) || "",
            conversionFactor: item.conversionFactor || 1,
            selectedUnit: item.selectedUnit || item.defaultSaleUnit || item.defaultPurchaseUnit || "PRIMARY",
        };
    }, [shopTaxes, allShopTaxes]);

    const appendCrossItemFreeAdds = useCallback((items, sourceItemId, paidQty, catalog) => {
        const crossAdds = getCrossItemFreeAdds(paidQty, sourceItemId, offers, catalog);
        let next = [...items];
        crossAdds.forEach(({ item, quantity, offerName }) => {
            const existingIdx = next.findIndex((it) => it.itemId === item._id);
            if (existingIdx >= 0) {
                const row = next[existingIdx];
                const newQty = row.quantity + quantity;
                next[existingIdx] = {
                    ...row,
                    quantity: newQty,
                    taxAmount: calcLineTax(row.sellingPrice, newQty, row.taxPercent, row.isExclusiveTax),
                };
            } else {
                next.push(buildLineItem(item, quantity));
            }
            toast.success(`${offerName}: added ${quantity} ${item.name}`, { icon: "🎁", duration: 3000 });
        });
        return next;
    }, [offers, buildLineItem]);

    const handleAddItem = useCallback((item) => {
        if (!item?._id) return;
        setFormData((prev) => {
            const existingIdx = prev.items.findIndex((it) => it.itemId === item._id);
            let items = [...prev.items];

            if (existingIdx >= 0) {
                const row = items[existingIdx];
                const currentPaid = row.paidQuantity !== undefined ? row.paidQuantity : row.quantity;
                const newPaid = currentPaid + 1;
                const withBogo = applyBogoQuantity(newPaid, item._id, offers);
                if (withBogo > newPaid && withBogo > row.quantity) {
                    toast.success(`Offer applied: ${withBogo - newPaid} free ${item.name}`, { icon: "🎁", duration: 3000 });
                }
                items[existingIdx] = {
                    ...row,
                    paidQuantity: newPaid,
                    freeQuantity: withBogo - newPaid,
                    quantity: withBogo,
                    taxAmount: calcLineTax(row.sellingPrice, withBogo, row.taxPercent, row.isExclusiveTax),
                };
            } else {
                const withBogo = applyBogoQuantity(1, item._id, offers);
                if (withBogo > 1) {
                    toast.success(`Offer applied: ${withBogo - 1} free ${item.name}`, { icon: "🎁", duration: 3000 });
                }
                const lineItem = buildLineItem(item, withBogo);
                lineItem.paidQuantity = 1;
                lineItem.freeQuantity = withBogo - 1;
                items.push(lineItem);
                items = appendCrossItemFreeAdds(items, item._id, 1, stockItems);
            }

            return { ...prev, items };
        });
    }, [offers, stockItems, buildLineItem, appendCrossItemFreeAdds]);

    const handleItemChange = (index, field, value) => {
        const updatedItems = [...formData.items];
        if (typeof field === "object") {
            updatedItems[index] = { ...updatedItems[index], ...field };
        } else {
            if (field === "selectedUnit") {
                const row = updatedItems[index];
                const oldUnit = row.selectedUnit;
                if (value === "SECONDARY" && oldUnit !== "SECONDARY") {
                    const factor = Number(row.conversionFactor) || 1;
                    updatedItems[index].sellingPrice = parseFloat(
                        (row.sellingPrice / factor).toFixed(4)
                    );
                    updatedItems[index].unitName = row.secondaryUnitName;
                } else if (value === "PRIMARY" && oldUnit !== "PRIMARY") {
                    const factor = Number(row.conversionFactor) || 1;
                    updatedItems[index].sellingPrice = parseFloat(
                        (row.sellingPrice * factor).toFixed(4)
                    );
                    updatedItems[index].unitName = row.primaryUnitName;
                }
            }
            if (field === "quantity") {
                const row = updatedItems[index];
                const rawVal = value;
                const numVal = parseFloat(rawVal);
                if (rawVal === "" || rawVal === null || rawVal === undefined || isNaN(numVal)) {
                    row.paidQuantity = rawVal;
                    row.freeQuantity = 0;
                    row.quantity = rawVal;
                } else {
                    const newPaid = numVal;
                    const itemId = row.itemId || row._id || row.id;
                    const withBogo = applyBogoQuantity(newPaid, itemId, offers);
                    row.paidQuantity = rawVal;
                    row.freeQuantity = withBogo - newPaid;
                    row.quantity = withBogo > newPaid ? withBogo : rawVal;
                }
            } else {
                updatedItems[index][field] = value;
            }
        }

        const needsRecalc =
            typeof field === "object"
                ? "sellingPrice" in field || "taxPercent" in field || "quantity" in field
                : field === "sellingPrice" || field === "taxPercent" || field === "quantity";

        if (needsRecalc) {
            const row = updatedItems[index];
            const taxList = allShopTaxes.length ? allShopTaxes : shopTaxes;
            const taxObj = findTaxForItem(row, taxList);
            const isExclusiveTax = resolveIsExclusiveTax(row, taxObj);
            row.isExclusiveTax = isExclusiveTax;
            const q = parseFloat(row.quantity) || 0;
            const sp = parseFloat(row.sellingPrice) || 0;
            const tp = parseFloat(row.taxPercent) || 0;
            row.taxAmount = calcLineTax(sp, q, tp, isExclusiveTax);
        }

        setFormData((prev) => ({
            ...prev,
            items: prev.items.map((it, i) => (i === index ? updatedItems[index] : it)),
        }));
    };

    const removeItem = (index) => {
        setFormData((prev) => {
            const removedItem = prev.items[index];
            const remainingItems = prev.items.filter((_, i) => i !== index);
            if (!removedItem) return { ...prev, items: remainingItems };

            const removedItemId = removedItem.itemId || removedItem._id || removedItem.id;
            const crossAdds = getCrossItemFreeAdds(1, removedItemId, offers, stockItems);
            const crossFreeIds = crossAdds.map((ca) => String(ca.item._id || ca.item.id));

            const cleanedItems = remainingItems.filter((it) => {
                const itId = String(it.itemId || it._id || it.id);
                if (crossFreeIds.includes(itId) && (it.paidQuantity === 0 || it.isAutoAddedFree)) {
                    return false;
                }
                return true;
            });

            return { ...prev, items: cleanedItems };
        });
    };

    const orderItemsForBill = useMemo(() =>
        (formData.items || []).map((it) => ({
            ...it,
            id: it.itemId,
            _id: it.itemId,
            quantity: parseFloat(it.quantity) || 0,
            price: parseFloat(it.sellingPrice) || 0,
            sellingPrice: parseFloat(it.sellingPrice) || 0,
            categoryId: it.categoryId,
            category_id: it.category_id,
            taxPercent: parseFloat(it.taxPercent) || 0,
            isExclusiveTax: it.isExclusiveTax,
        })),
    [formData.items]);

    const billDetails = useMemo(() =>
        calculateBillDetails(
            orderItemsForBill,
            { type: "flat", value: Number(formData.discountTotal) || 0 },
            0,
            isAutoRoundOff
        ),
    [orderItemsForBill, formData.discountTotal, isAutoRoundOff, calculateBillDetails]);

    const filteredCustomers = useMemo(() => {
        const q = customerSearch.trim().toLowerCase();
        if (!q) return customers.slice(0, 12);
        return customers
            .filter(
                (c) =>
                    (c.name || "").toLowerCase().includes(q) ||
                    (c.phone || "").includes(q) ||
                    (c.customerCode || "").toLowerCase().includes(q)
            )
            .slice(0, 12);
    }, [customers, customerSearch]);

    const selectedCustomer = customers.find((c) => c._id === formData.customerId);
    const selectedBranch = branches.find(
        (b) => b._id === formData.branchId || b.id === formData.branchId
    );

    const handleProductDialogClose = async (newProduct) => {
        setIsProductModalOpen(false);
        if (newProduct && (newProduct._id || newProduct.id) && newProduct.name) {
            try {
                const response = await itemService.getItems({
                    limit: 500,
                    filters: {
                        shopId: currentShopId,
                        branchId: formData.branchId || activeBranchId || undefined,
                        itemType: ["STOCK", "TRADE"],
                    },
                });
                const updated = response.data || [];
                setStockItems(updated);
                const full = updated.find((it) => (it._id || it.id) === (newProduct._id || newProduct.id)) || newProduct;
                handleAddItem(full);
            } catch {
                handleAddItem(newProduct);
            }
        }
    };

    const handleSubmit = async (e) => {
        e?.preventDefault?.();
        if (!formData.branchId) {
            toast.error("Branch is required.");
            return;
        }
        if (formData.items.length === 0) {
            toast.error("Add at least one product.");
            return;
        }
        if ((billDetails.finalTotal || 0) <= 0) {
            toast.error("Sale total must be greater than zero.");
            return;
        }

        setLoading(true);
        try {
            const payloadItems = formData.items.map((it) => {
                const qty = parseFloat(it.quantity) || 1;
                const price = parseFloat(it.sellingPrice) || 0;
                const taxP = parseFloat(it.taxPercent) || 0;
                const taxA = parseFloat(it.taxAmount) || 0;
                const discA = parseFloat(it.discountAmount) || 0;
                return {
                    itemId: it.itemId,
                    itemName: it.name,
                    price,
                    quantity: qty,
                    totalAmount: it.isExclusiveTax
                        ? qty * price + taxA - discA
                        : qty * price - discA,
                    taxPercent: taxP,
                    taxAmount: taxA,
                    discountAmount: discA,
                    selectedUnit: it.selectedUnit || "PRIMARY",
                    conversionFactor: it.conversionFactor || 1,
                    notes: "",
                };
            });

            const orderPayload = {
                shopId: currentShopId,
                branchId: formData.branchId,
                businessType: businessType || "RESTAURANT",
                orderType: "DIRECT_SALE",
                customerId: formData.customerId || null,
                customerName: selectedCustomer?.name || "",
                customerPhone: selectedCustomer?.phone || "",
                items: payloadItems,
                subtotal: billDetails.subtotal,
                discountTotal: billDetails.discountAmount || formData.discountTotal || 0,
                offerDiscountTotal: billDetails.offerDiscountTotal || 0,
                appliedOffers: (billDetails.appliedOffers || []).map((o) => ({
                    offerId: o.offerId,
                    offerName: o.name,
                    discountAmount: o.discount || 0,
                })),
                taxTotal: billDetails.taxAmount,
                roundOff: billDetails.roundOff || 0,
                grandTotal: billDetails.finalTotal,
                notes: formData.notes || "Manual sale entry",
                createdBy: user?._id || user?.id,
            };

            const created = await orderService.createOrder(orderPayload);
            const orderId = created._id || created.id;

            await orderService.addPayment(orderId, {
                paymentMethod: paymentMethod.toUpperCase(),
                amount: billDetails.finalTotal,
                customerName: selectedCustomer?.name,
                customerPhone: selectedCustomer?.phone,
            });

            await orderService.updateStatus(orderId, { status: "COMPLETED" });

            if (printInvoice) {
                try {
                    const orderFromBackend = await orderService.getOrderById(orderId);
                    const branch = branches.find((b) => (b._id || b.id) === formData.branchId);
                    const settings = billPrintSettings || await loadBillPrintSettings(currentShopId, formData.branchId);
                    await printSaleOrder({
                        order: orderFromBackend,
                        format: printFormat || settings.defaultFormat || 'thermal',
                        billSettings: settings,
                        header: buildPrintHeader({ organization, branch, orderFromBackend, currentUser: user }),
                        extraInfo: buildBillExtraInfo(branch, organization),
                        formatCurrency,
                        staffName: user?.name,
                        paymentMethod: paymentMethod,
                    });
                } catch (printErr) {
                    console.error('Print invoice failed:', printErr);
                    toast.error('Sale saved but printing failed');
                }
            }

            toast.success("Sale recorded successfully");
            navigate("/sales-history");
        } catch (error) {
            console.error("Save sale error:", error);
            toast.error(error?.message || error?.response?.data?.message || "Failed to save sale");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        const handleClickOutside = (e) => {
            if (customerContainerRef.current && !customerContainerRef.current.contains(e.target)) {
                setShowCustomerResults(false);
            }
        };
        document.addEventListener("mousedown", handleClickOutside);
        return () => document.removeEventListener("mousedown", handleClickOutside);
    }, []);

    const handleOpenCustomerModal = () => {
        const trimmed = (customerSearch || "").trim();
        const isDigits = /^\d+$/.test(trimmed);
        setCustomerFormData({
            name: !isDigits ? trimmed : "",
            phone: isDigits ? trimmed : "",
            email: "",
            taxId: "",
            address: "",
        });
        setIsCustomerModalOpen(true);
    };

    const handleSaveCustomer = async (e) => {
        e.preventDefault();
        const name = customerFormData.name.trim();
        if (!name) {
            toast.error("Customer name is required");
            return;
        }
        setSavingCustomer(true);
        try {
            const payload = {
                name,
                phone: customerFormData.phone.trim() || undefined,
                email: customerFormData.email.trim() || undefined,
                taxId: customerFormData.taxId.trim() || undefined,
                address: customerFormData.address.trim() || undefined,
                branchId: formData.branchId || activeBranchId || undefined,
                status: "ACTIVE",
            };
            const res = await customerService.createCustomer(payload);
            const created = res?.data || res;
            const createdId = created?._id || created?.id;
            if (createdId) {
                setCustomers((prev) => [created, ...prev.filter((c) => (c._id || c.id) !== createdId)]);
                setFormData((prev) => ({ ...prev, customerId: createdId }));
                setCustomerSearch(created.name || name);
            }
            setIsCustomerModalOpen(false);
            toast.success("Customer added and selected");
        } catch (err) {
            console.error("Create customer error:", err);
            toast.error(err?.response?.data?.message || err?.message || "Failed to create customer");
        } finally {
            setSavingCustomer(false);
        }
    };

    return (
        <div className={`min-h-full ${theme.pageBg} p-3 md:p-8`}>
            <div className="max-w-[1400px] mx-auto space-y-4 md:space-y-8 pb-10">
                <div className="mb-2">
                    <Link to="/sales-history" className={`inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-widest transition-colors hover:opacity-70 ${theme.textMuted}`}>
                        <ArrowLeft size={14} /> Back to Sales
                    </Link>
                </div>

                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 mb-4 md:mb-8">
                    <div>
                        <h1 className={`text-xl md:text-3xl font-black uppercase ${theme.textHeading}`}>
                            New Manual Sale
                        </h1>
                        <p className={`font-bold text-[10px] uppercase tracking-widest mt-0.5 ${theme.textMuted}`}>
                            Product selection & optional customer
                        </p>
                    </div>
                </div>

                <form onSubmit={handleSubmit} className="space-y-4 md:space-y-6">
                    <div className={`${theme.surfaceBg} rounded-2xl md:rounded-3xl shadow-lg p-4 md:p-6 lg:p-7 border ${theme.borderLight}`}>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-8">
                            <div className="space-y-3" ref={customerContainerRef}>
                                <label className={`flex items-center gap-2 text-[10px] font-black uppercase tracking-widest px-1 ${theme.textMuted}`}>
                                    <User size={12} /> Customer <span className="opacity-50">(optional)</span>
                                </label>
                                <div className="relative">
                                    {formData.customerId && selectedCustomer ? (
                                        <div className={`p-3 md:p-6 rounded-2xl md:rounded-3xl border-2 border-indigo-500/20 bg-indigo-50/30 dark:bg-indigo-900/10 relative group`}>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setFormData((prev) => ({ ...prev, customerId: "" }));
                                                    setCustomerSearch("");
                                                }}
                                                className="absolute top-4 right-4 p-2 hover:bg-red-50 hover:text-red-600 rounded-full transition-all opacity-0 group-hover:opacity-100 text-[8px] font-black uppercase flex items-center gap-1"
                                            >
                                                <X size={14} /> Clear
                                            </button>
                                            <h3 className={`text-lg font-black ${theme.textHeading}`}>{selectedCustomer.name}</h3>
                                            {selectedCustomer.phone && (
                                                <p className={`text-xs font-bold ${theme.textMuted} mt-1 flex items-center gap-1`}>
                                                    <Phone size={12} /> {selectedCustomer.phone}
                                                </p>
                                            )}
                                        </div>
                                    ) : (
                                        <>
                                            <div className="relative">
                                                <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
                                                <input
                                                    value={customerSearch}
                                                    onChange={(e) => {
                                                        setCustomerSearch(e.target.value);
                                                        setShowCustomerResults(true);
                                                    }}
                                                    onFocus={() => setShowCustomerResults(true)}
                                                    placeholder="Search customer or leave empty for walk-in..."
                                                    className={`w-full pl-12 pr-4 py-4 border-2 border-transparent focus:border-indigo-500 rounded-2xl outline-none transition-all font-bold ${theme.inputBg} ${theme.textPrimary}`}
                                                />
                                            </div>
                                            {showCustomerResults && (
                                                <div className={`absolute top-full left-0 right-0 mt-2 rounded-2xl shadow-2xl border z-[2000] overflow-hidden divide-y max-h-80 overflow-y-auto ${theme.surfaceBg} ${theme.borderLight}`}>
                                                    {filteredCustomers.map((c) => (
                                                        <button
                                                            key={c._id}
                                                            type="button"
                                                            onClick={() => {
                                                                setFormData((prev) => ({ ...prev, customerId: c._id }));
                                                                setCustomerSearch(c.name);
                                                                setShowCustomerResults(false);
                                                            }}
                                                            className="w-full p-4 text-left hover:bg-indigo-50 dark:hover:bg-indigo-900/20 flex items-center justify-between"
                                                        >
                                                            <div>
                                                                <div className={`font-black ${theme.textPrimary}`}>{c.name}</div>
                                                                {c.phone && (
                                                                    <div className={`text-[10px] font-bold ${theme.textSecondary}`}>{c.phone}</div>
                                                                )}
                                                            </div>
                                                            <Check size={16} className="text-indigo-600 opacity-60" />
                                                        </button>
                                                    ))}
                                                    {filteredCustomers.length === 0 && (
                                                        <div className={`p-4 text-center text-xs font-bold uppercase ${theme.textMuted}`}>
                                                            No customers found
                                                        </div>
                                                    )}
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            setShowCustomerResults(false);
                                                            handleOpenCustomerModal();
                                                        }}
                                                        className={`w-full p-4 text-left hover:bg-indigo-50 dark:hover:bg-indigo-900/20 flex items-center justify-between group transition-colors border-t ${theme.borderLight}`}
                                                    >
                                                        <div className="flex items-center gap-3">
                                                            <div className="bg-indigo-100 dark:bg-indigo-900/40 p-2 rounded-xl text-indigo-600 dark:text-indigo-400 group-hover:bg-indigo-600 group-hover:text-white transition-colors">
                                                                <Plus size={18} />
                                                            </div>
                                                            <div className="font-black text-indigo-600 dark:text-indigo-400">Add New Customer</div>
                                                        </div>
                                                        <ChevronRight size={18} className="text-indigo-400 opacity-0 group-hover:opacity-100 transition-all -translate-x-4 group-hover:translate-x-0" />
                                                    </button>
                                                </div>
                                            )}
                                        </>
                                    )}
                                </div>
                            </div>

                            <div className="space-y-3">
                                <label className={`flex items-center gap-2 text-[10px] font-black uppercase tracking-widest px-1 ${theme.textMuted}`}>
                                    <Building size={12} /> Branch *
                                </label>
                                <select
                                    required
                                    value={formData.branchId}
                                    onChange={(e) => {
                                        const bid = e.target.value;
                                        setFormData((prev) => ({ ...prev, branchId: bid }));
                                        fetchInitialData(bid);
                                    }}
                                    className={`w-full p-4 border-2 border-transparent focus:border-indigo-500 rounded-2xl outline-none font-black ${theme.inputBg} ${theme.textPrimary}`}
                                >
                                    <option value="">Select branch</option>
                                    {branches.map((b) => (
                                        <option key={b._id || b.id} value={b._id || b.id}>
                                            {b.name}
                                        </option>
                                    ))}
                                </select>
                                {selectedBranch?.address?.line1 && (
                                    <p className={`text-[10px] font-bold ${theme.textMuted} flex items-start gap-1`}>
                                        <MapPin size={10} className="mt-0.5 shrink-0" />
                                        {selectedBranch.address.line1}
                                    </p>
                                )}
                            </div>

                            <div className="space-y-3">
                                <label className={`text-[10px] font-black uppercase tracking-widest px-1 ${theme.textMuted}`}>
                                    Sale date
                                </label>
                                <DatePicker
                                    value={formData.saleDate}
                                    onChange={(val) => setFormData((prev) => ({ ...prev, saleDate: val }))}
                                    className={`w-full px-4 py-3 border-2 border-transparent focus-within:border-indigo-500 rounded-2xl font-black ${theme.inputBg} ${theme.textPrimary}`}
                                />
                            </div>

                            <div className="space-y-3">
                                <label className={`text-[10px] font-black uppercase tracking-widest px-1 ${theme.textMuted}`}>
                                    Notes
                                </label>
                                <input
                                    value={formData.notes}
                                    onChange={(e) => setFormData((prev) => ({ ...prev, notes: e.target.value }))}
                                    placeholder="Optional notes..."
                                    className={`w-full p-4 border-2 border-transparent focus:border-indigo-500 rounded-2xl outline-none font-bold ${theme.inputBg} ${theme.textPrimary}`}
                                />
                            </div>
                        </div>
                    </div>

                    <div className={`${theme.surfaceBg} rounded-2xl md:rounded-3xl shadow-lg p-4 md:p-6 lg:p-7 border ${theme.borderLight} space-y-4 md:space-y-6`}>
                        <h2 className={`text-base md:text-xl font-black flex items-center gap-3 uppercase ${theme.textHeading}`}>
                            <Package className="text-indigo-600" /> Products
                        </h2>

                        <CommonSelect
                            options={stockItems}
                            value={null}
                            onChange={(_id, item) => handleAddItem(item)}
                            placeholder="Search and add products..."
                            searchPlaceholder="Search by name or code..."
                            labelKey="name"
                            valueKey="_id"
                            className="w-full"
                            renderOption={(item) => (
                                <div className="flex items-center justify-between gap-2 py-1">
                                    <div>
                                        <div className={`font-black ${theme.textPrimary}`}>{item.name}</div>
                                        <div className={`text-[10px] font-bold ${theme.textMuted}`}>
                                            {item.itemCode ? `Code: ${item.itemCode}` : ''}
                                            {item.quantityOnHand !== undefined ? ` • Stock: ${item.quantityOnHand}` : ''}
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <span className="font-black text-xs text-indigo-600">
                                            {formatCurrency(item.pricing?.sellingPrice ?? item.sellingPrice ?? 0)}
                                        </span>
                                        {item.taxPercent > 0 && (
                                            <span className={`text-[9px] font-black px-1.5 py-0.5 rounded-lg border ${item.isExclusiveTax ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300' : 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300'}`}>
                                                {item.taxPercent}% {item.isExclusiveTax ? 'Excl.' : 'Incl.'}
                                            </span>
                                        )}
                                    </div>
                                </div>
                            )}
                            extraAction={
                                <button
                                    type="button"
                                    onClick={() => {
                                        setProductPrefillData(null);
                                        setIsProductModalOpen(true);
                                    }}
                                    className={`w-full p-4 text-left hover:bg-emerald-50 dark:hover:bg-emerald-900/20 flex items-center gap-3 border-t ${theme.borderLight}`}
                                >
                                    <Plus size={18} className="text-emerald-600" />
                                    <span className="font-black text-emerald-600 text-sm">Add new product</span>
                                </button>
                            }
                        />

                        {formData.items.length === 0 ? (
                            <div className={`text-center py-12 rounded-3xl border-2 border-dashed ${theme.borderLight}`}>
                                <ShoppingBag size={36} className="mx-auto mb-3 text-gray-300" />
                                <p className={`font-bold ${theme.textMuted}`}>No products added yet</p>
                            </div>
                        ) : (
                            <>
                                {/* Desktop table lg+ */}
                                <div className="hidden lg:block overflow-x-auto">
                                    <table className="w-full text-left">
                                        <thead>
                                            <tr className={`text-[10px] font-black uppercase tracking-widest ${theme.textMuted} border-b ${theme.borderLight}`}>
                                                <th className="py-4 pr-4">Product</th>
                                                <th className="py-4 px-2 w-24">Qty</th>
                                                <th className="py-4 px-2 w-36">Unit</th>
                                                <th className="py-4 px-2 w-28">Price</th>
                                                <th className="py-4 px-2 w-24">Tax %</th>
                                                <th className="py-4 px-2 w-28">Disc {currencySymbol || '₹'}</th>
                                                <th className="py-4 px-2 text-right">Line total</th>
                                                <th className="py-4 w-12" />
                                            </tr>
                                        </thead>
                                        <tbody className={`divide-y ${theme.borderLight}`}>
                                            {formData.items.map((row, idx) => {
                                                const q = parseFloat(row.quantity) || 0;
                                                const sp = parseFloat(row.sellingPrice) || 0;
                                                const ta = parseFloat(row.taxAmount) || 0;
                                                const da = parseFloat(row.discountAmount) || 0;
                                                const lineTotal = row.isExclusiveTax
                                                    ? q * sp + ta - da
                                                    : q * sp - da;
                                                const freeItemInfo = billDetails.freeItems?.find(
                                                    (fi) => String(fi.itemId) === String(row.itemId)
                                                );
                                                const isOfferApplied = billDetails.appliedOfferItemIds?.map(String).includes(String(row.itemId));
                                                return (
                                                    <tr key={row.itemId}>
                                                        <td className="py-4 pr-4">
                                                            <p className={`font-black ${theme.textPrimary}`}>
                                                                {row.name}
                                                                {row.taxPercent > 0 && (
                                                                    <span className={`text-[9px] font-black px-1.5 py-0.5 rounded-lg border ml-1.5 inline-block ${row.isExclusiveTax ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300' : 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300'}`}>
                                                                        {row.taxPercent}% {row.isExclusiveTax ? 'Excl.' : 'Incl.'}
                                                                    </span>
                                                                )}
                                                            </p>
                                                            <p className={`text-[10px] font-bold ${theme.textMuted}`}>{row.itemCode}</p>
                                                            {(freeItemInfo || isOfferApplied) && (
                                                                <div className="flex flex-wrap items-center gap-1.5 mt-1">
                                                                    {freeItemInfo && (
                                                                        <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-400">
                                                                            + {freeItemInfo.quantity} FREE
                                                                        </span>
                                                                    )}
                                                                    {billDetails.appliedOffers?.filter((o) =>
                                                                        o.name?.toLowerCase().includes("buy") || freeItemInfo
                                                                    ).map((o) => (
                                                                        <span key={o.offerId || o.name} className="text-[10px] font-black uppercase text-emerald-600">
                                                                            {o.name}
                                                                        </span>
                                                                    ))}
                                                                </div>
                                                            )}
                                                        </td>
                                                        <td className="py-4 px-2">
                                                            <input type="number" min="0.01" step="any" value={row.quantity}
                                                                onWheel={(e) => e.target.blur()}
                                                                onChange={(e) => handleItemChange(idx, "quantity", e.target.value)}
                                                                onBlur={(e) => {
                                                                    const val = parseFloat(e.target.value);
                                                                    if (e.target.value === "" || isNaN(val) || val <= 0) {
                                                                        handleItemChange(idx, "quantity", 1);
                                                                    }
                                                                }}
                                                                className={`w-full p-2 rounded-xl font-black text-center ${theme.inputBg} border ${theme.borderLight}`} />
                                                        </td>
                                                         <td className="py-4 px-2">
                                                             <div className="flex flex-col gap-1">
                                                                 {row.secondaryUnitId && row.secondaryUnitName && row.secondaryUnitName !== row.primaryUnitName ? (
                                                                     <div className={`flex rounded-xl border ${theme.borderLight} overflow-hidden font-black text-xs shadow-sm bg-white dark:bg-gray-800`}>
                                                                         <button
                                                                             type="button"
                                                                             onClick={() => handleItemChange(idx, "selectedUnit", "PRIMARY")}
                                                                             className={`flex-1 px-2.5 py-1.5 transition-all text-center ${row.selectedUnit !== "SECONDARY" ? "bg-indigo-600 text-white shadow-sm" : `${theme.textMuted} hover:bg-indigo-50 dark:hover:bg-indigo-900/20`}`}
                                                                         >
                                                                             {row.primaryUnitName || "Primary"}
                                                                         </button>
                                                                         <button
                                                                             type="button"
                                                                             onClick={() => handleItemChange(idx, "selectedUnit", "SECONDARY")}
                                                                             className={`flex-1 px-2.5 py-1.5 border-l ${theme.borderLight} transition-all text-center ${row.selectedUnit === "SECONDARY" ? "bg-indigo-600 text-white shadow-sm" : `${theme.textMuted} hover:bg-indigo-50 dark:hover:bg-indigo-900/20`}`}
                                                                         >
                                                                             {row.secondaryUnitName || "Sec"}
                                                                         </button>
                                                                     </div>
                                                                 ) : (
                                                                     <div className="px-3 py-1.5 rounded-xl font-black text-xs text-center bg-indigo-600 text-white shadow-sm">
                                                                         {row.primaryUnitName || row.unitName || "Primary"}
                                                                     </div>
                                                                 )}
                                                                 {row.secondaryUnitId && row.selectedUnit === "SECONDARY" && row.conversionFactor > 1 && (
                                                                     <div className={`text-[8px] font-black text-indigo-500/80 text-center uppercase tracking-tight flex items-center justify-center gap-1 bg-indigo-50/50 dark:bg-indigo-900/20 py-0.5 rounded-md`}>
                                                                         <Layers size={8} /> 1 {row.primaryUnitName || "Pri"} = {row.conversionFactor} {row.secondaryUnitName || "Sec"}
                                                                     </div>
                                                                 )}
                                                             </div>
                                                         </td>
                                                        <td className="py-4 px-2">
                                                            <input type="number" min="0" step="any" value={row.sellingPrice}
                                                                onWheel={(e) => e.target.blur()}
                                                                onChange={(e) => handleItemChange(idx, "sellingPrice", e.target.value)}
                                                                onBlur={(e) => {
                                                                    const val = parseFloat(e.target.value);
                                                                    if (e.target.value === "" || isNaN(val) || val < 0) {
                                                                        handleItemChange(idx, "sellingPrice", 0);
                                                                    }
                                                                }}
                                                                className={`w-full p-2 rounded-xl font-black text-right ${theme.inputBg} border ${theme.borderLight}`} />
                                                        </td>
                                                        <td className="py-4 px-2">
                                                            <input type="number" min="0" value={row.taxPercent}
                                                                onWheel={(e) => e.target.blur()}
                                                                onChange={(e) => handleItemChange(idx, "taxPercent", e.target.value)}
                                                                onBlur={(e) => {
                                                                    const val = parseFloat(e.target.value);
                                                                    if (e.target.value === "" || isNaN(val) || val < 0) {
                                                                        handleItemChange(idx, "taxPercent", 0);
                                                                    }
                                                                }}
                                                                className={`w-full p-2 rounded-xl font-black text-center ${theme.inputBg} border ${theme.borderLight}`} />
                                                        </td>
                                                        <td className="py-4 px-2">
                                                            <input type="number" min="0" step="any" value={row.discountAmount}
                                                                onWheel={(e) => e.target.blur()}
                                                                onChange={(e) => handleItemChange(idx, "discountAmount", e.target.value)}
                                                                onBlur={(e) => {
                                                                    const val = parseFloat(e.target.value);
                                                                    if (e.target.value === "" || isNaN(val) || val < 0) {
                                                                        handleItemChange(idx, "discountAmount", 0);
                                                                    }
                                                                }}
                                                                placeholder="0"
                                                                className={`w-full p-2 rounded-xl font-black text-center text-emerald-600 ${theme.inputBg} border ${theme.borderLight}`} />
                                                        </td>
                                                        <td className={`py-4 px-2 text-right font-black ${theme.textPrimary}`}>{formatCurrency(lineTotal)}</td>
                                                        <td className="py-4">
                                                            <button type="button" onClick={() => removeItem(idx)} className="p-2 text-red-500 hover:bg-red-50 rounded-xl">
                                                                <Trash2 size={18} />
                                                            </button>
                                                        </td>
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                </div>

                                {/* Mobile/Tablet cards below lg */}
                                <div className={`lg:hidden divide-y ${theme.borderLight}`}>
                                    {formData.items.map((row, idx) => {
                                        const q = parseFloat(row.quantity) || 0;
                                        const sp = parseFloat(row.sellingPrice) || 0;
                                        const ta = parseFloat(row.taxAmount) || 0;
                                        const da = parseFloat(row.discountAmount) || 0;
                                        const lineTotal = row.isExclusiveTax
                                            ? q * sp + ta - da
                                            : q * sp - da;
                                        const freeItemInfo = billDetails.freeItems?.find(
                                            (fi) => String(fi.itemId) === String(row.itemId)
                                        );
                                        return (
                                            <div key={row.itemId} className="py-3 space-y-3">
                                                <div className="flex items-start justify-between gap-2">
                                                    <div>
                                                        <p className={`font-black ${theme.textPrimary}`}>
                                                            {row.name}
                                                            {row.taxPercent > 0 && (
                                                                <span className={`text-[9px] font-black px-1.5 py-0.5 rounded-lg border ml-1.5 inline-block ${row.isExclusiveTax ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300' : 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300'}`}>
                                                                    {row.taxPercent}% {row.isExclusiveTax ? 'Excl.' : 'Incl.'}
                                                                </span>
                                                            )}
                                                        </p>
                                                        <p className={`text-[10px] font-bold ${theme.textMuted}`}>{row.itemCode}</p>
                                                        {freeItemInfo && (
                                                            <span className="inline-block mt-1 text-[10px] font-black uppercase px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-700">
                                                                + {freeItemInfo.quantity} FREE
                                                            </span>
                                                        )}
                                                    </div>
                                                    <div className="flex items-center gap-2 flex-shrink-0">
                                                        <span className={`font-black text-sm text-indigo-600`}>{formatCurrency(lineTotal)}</span>
                                                        <button type="button" onClick={() => removeItem(idx)} className="p-1.5 text-red-500 hover:bg-red-50 rounded-lg">
                                                            <Trash2 size={15} />
                                                        </button>
                                                    </div>
                                                </div>
                                                <div className="grid grid-cols-2 gap-2">
                                                    <div>
                                                        <p className={`text-[9px] font-black uppercase ${theme.textMuted} mb-1`}>Qty</p>
                                                        <input type="number" min="0.01" step="any" value={row.quantity}
                                                            onChange={(e) => handleItemChange(idx, "quantity", e.target.value)}
                                                            onBlur={(e) => {
                                                                const val = parseFloat(e.target.value);
                                                                if (e.target.value === "" || isNaN(val) || val <= 0) {
                                                                    handleItemChange(idx, "quantity", 1);
                                                                }
                                                            }}
                                                            className={`w-full p-2 rounded-xl font-black text-center text-sm ${theme.inputBg} border ${theme.borderLight}`} />
                                                    </div>
                                                     <div>
                                                         <p className={`text-[9px] font-black uppercase ${theme.textMuted} mb-1`}>Unit</p>
                                                         {row.secondaryUnitId && row.secondaryUnitName && row.secondaryUnitName !== row.primaryUnitName ? (
                                                             <div className={`flex rounded-xl border ${theme.borderLight} overflow-hidden font-black text-[10px] h-[38px]`}>
                                                                 <button type="button" onClick={() => handleItemChange(idx, "selectedUnit", "PRIMARY")} className={`flex-1 px-2 py-1.5 transition-all text-center ${row.selectedUnit !== "SECONDARY" ? "bg-indigo-600 text-white" : theme.textMuted}`}>{row.primaryUnitName || "Pri"}</button>
                                                                 <button type="button" onClick={() => handleItemChange(idx, "selectedUnit", "SECONDARY")} className={`flex-1 px-2 py-1.5 border-l ${theme.borderLight} transition-all text-center ${row.selectedUnit === "SECONDARY" ? "bg-indigo-600 text-white" : theme.textMuted}`}>{row.secondaryUnitName || "Sec"}</button>
                                                             </div>
                                                         ) : (
                                                             <div className="px-3 py-2 rounded-xl font-black text-xs text-center bg-indigo-600 text-white shadow-sm">
                                                                 {row.primaryUnitName || row.unitName || "Primary"}
                                                             </div>
                                                         )}
                                                     </div>
                                                    <div>
                                                        <p className={`text-[9px] font-black uppercase ${theme.textMuted} mb-1`}>Price</p>
                                                        <input type="number" min="0" step="any" value={row.sellingPrice}
                                                            onChange={(e) => handleItemChange(idx, "sellingPrice", e.target.value)}
                                                            onBlur={(e) => {
                                                                const val = parseFloat(e.target.value);
                                                                if (e.target.value === "" || isNaN(val) || val < 0) {
                                                                    handleItemChange(idx, "sellingPrice", 0);
                                                                }
                                                            }}
                                                            className={`w-full p-2 rounded-xl font-black text-right text-sm ${theme.inputBg} border ${theme.borderLight}`} />
                                                    </div>
                                                    <div>
                                                        <p className={`text-[9px] font-black uppercase ${theme.textMuted} mb-1`}>Tax %</p>
                                                        <input type="number" min="0" value={row.taxPercent}
                                                            onChange={(e) => handleItemChange(idx, "taxPercent", e.target.value)}
                                                            onBlur={(e) => {
                                                                const val = parseFloat(e.target.value);
                                                                if (e.target.value === "" || isNaN(val) || val < 0) {
                                                                    handleItemChange(idx, "taxPercent", 0);
                                                                }
                                                            }}
                                                            className={`w-full p-2 rounded-xl font-black text-center text-sm ${theme.inputBg} border ${theme.borderLight}`} />
                                                    </div>
                                                    <div>
                                                        <p className={`text-[9px] font-black uppercase ${theme.textMuted} mb-1`}>Disc {currencySymbol || '₹'}</p>
                                                        <input type="number" min="0" step="any" value={row.discountAmount}
                                                            onChange={(e) => handleItemChange(idx, "discountAmount", e.target.value)}
                                                            onBlur={(e) => {
                                                                const val = parseFloat(e.target.value);
                                                                if (e.target.value === "" || isNaN(val) || val < 0) {
                                                                    handleItemChange(idx, "discountAmount", 0);
                                                                }
                                                            }}
                                                            placeholder="0"
                                                            className={`w-full p-2 rounded-xl font-black text-center text-sm text-emerald-600 ${theme.inputBg} border ${theme.borderLight}`} />
                                                    </div>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            </>
                        )}
                    </div>

                    <div className={`${theme.surfaceBg} rounded-2xl md:rounded-[40px] shadow-md md:shadow-2xl p-4 md:p-12 border ${theme.borderLight}`}>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-10">
                            <div className="space-y-4">
                                <p className={`text-[10px] font-black uppercase tracking-widest ${theme.textMuted}`}>Payment method</p>
                                {/* 2-column grid on mobile for payment buttons */}
                                <div className="grid grid-cols-2 gap-2 md:flex md:flex-wrap md:gap-2">
                                    {PAYMENT_METHODS.map(({ id, label, icon: Icon }) => (
                                        <button
                                            key={id}
                                            type="button"
                                            onClick={() => setPaymentMethod(id)}
                                            className={`w-full py-3 md:w-auto md:px-5 rounded-2xl text-xs font-black uppercase tracking-widest flex items-center justify-center gap-2 transition-all ${
                                                paymentMethod === id
                                                    ? "bg-indigo-600 text-white shadow-lg shadow-indigo-600/25"
                                                    : `${theme.mode === "dark" ? "bg-white/5 text-gray-400 hover:bg-white/10" : "bg-gray-100 text-gray-500 hover:bg-gray-200"}`
                                            }`}
                                        >
                                            <Icon size={16} />
                                            {label}
                                        </button>
                                    ))}
                                </div>
                                <div className="space-y-2">
                                    <label className={`text-[10px] font-black uppercase tracking-widest ${theme.textMuted}`}>
                                        Bill Discount
                                    </label>
                                    <div className={`rounded-2xl border ${theme.borderLight} ${theme.inputBg} overflow-hidden`}>
                                        <div className={`flex items-center border-b ${theme.borderLight}`}>
                                            <span className={`px-3 text-[10px] font-black uppercase tracking-wider ${theme.textMuted}`}>Discount</span>
                                            <div className="ml-auto flex">
                                                <button type="button"
                                                    onClick={() => setDiscountType('flat')}
                                                    className={`px-3 py-1.5 text-[10px] font-black transition-all ${discountType === 'flat' ? 'bg-indigo-600 text-white' : `${theme.textMuted} hover:opacity-80`}`}>
                                                    {currencySymbol || '₹'} Flat
                                                </button>
                                                <button type="button"
                                                    onClick={() => setDiscountType('percent')}
                                                    className={`px-3 py-1.5 text-[10px] font-black transition-all ${discountType === 'percent' ? 'bg-indigo-600 text-white' : `${theme.textMuted} hover:opacity-80`}`}>
                                                    % Off
                                                </button>
                                            </div>
                                        </div>
                                        <input
                                            type="number"
                                            min="0"
                                            max={discountType === 'percent' ? "100" : undefined}
                                            value={formData.discountTotal === 0 ? "" : formData.discountTotal}
                                            onFocus={e => e.target.select()}
                                            onWheel={e => e.target.blur()}
                                            onChange={(e) => {
                                                const rawVal = e.target.value;
                                                if (rawVal === "") {
                                                    setFormData((prev) => ({ ...prev, discountTotal: 0 }));
                                                    return;
                                                }
                                                let raw = parseFloat(rawVal);
                                                if (isNaN(raw) || raw < 0) raw = 0;
                                                if (discountType === 'percent' && raw > 100) {
                                                    raw = 100;
                                                    toast.error("Percentage discount cannot exceed 100%");
                                                }
                                                const discAmt = discountType === 'percent'
                                                    ? parseFloat(((billDetails.subtotal * raw) / 100).toFixed(4))
                                                    : raw;
                                                setFormData((prev) => ({ ...prev, discountTotal: discAmt }));
                                            }}
                                            placeholder={discountType === 'percent' ? "Enter % (Max 100)" : "Enter amount"}
                                            className={`w-full px-4 py-3 font-black outline-none bg-transparent ${theme.textPrimary}`}
                                        />
                                    </div>
                                </div>
                            </div>
                            <div className={`p-4 md:p-8 rounded-2xl md:rounded-3xl ${theme.mode === "dark" ? "bg-indigo-950/40" : "bg-indigo-50"} space-y-3`}>
                                <div className="flex justify-between text-sm font-bold">
                                    <span className={theme.textMuted}>Subtotal</span>
                                    <span>{formatCurrency(billDetails.subtotal)}</span>
                                </div>
                                <div className="flex justify-between text-sm font-bold">
                                    <span className={theme.textMuted}>Tax</span>
                                    <span>{formatCurrency(billDetails.taxAmount)}</span>
                                </div>
                                {billDetails.appliedOffers?.length > 0 && (
                                    <div className="space-y-1.5">
                                        <p className={`text-[10px] font-black uppercase tracking-widest text-emerald-600`}>Applied Offers</p>
                                        {billDetails.appliedOffers.map((offer, idx) => {
                                            if (!offer) return null;
                                            const title = offer.offerName || offer.name || "Special Offer";
                                            const amt = Number(offer.discountAmount ?? offer.discount ?? 0);
                                            return (
                                                <div key={offer.offerId || idx} className="flex justify-between items-center text-sm font-bold text-emerald-600 gap-2">
                                                    <span className="truncate">{title}</span>
                                                    <div className="flex items-center gap-2 flex-shrink-0">
                                                        <span>-{formatCurrency(amt)}</span>
                                                        {offer.offerId && (
                                                            <button
                                                                type="button"
                                                                onClick={() => dismissOffer(offer.offerId)}
                                                                className="p-1 rounded-md hover:bg-emerald-100 dark:hover:bg-emerald-900/30"
                                                                title="Remove offer"
                                                            >
                                                                <X size={14} />
                                                            </button>
                                                        )}
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                                {formData.discountTotal > 0 && (
                                    <div className="flex justify-between text-sm font-bold text-orange-600">
                                        <span>Discount</span>
                                        <span>-{formatCurrency(formData.discountTotal)}</span>
                                    </div>
                                )}
                                <div className="flex justify-between items-center text-sm font-bold pt-1">
                                    <label className={`flex items-center gap-2 cursor-pointer select-none ${theme.textMuted}`}>
                                        <input
                                            type="checkbox"
                                            checked={isAutoRoundOff}
                                            onChange={(e) => setIsAutoRoundOff(e.target.checked)}
                                            className="w-4 h-4 text-indigo-600 rounded border-gray-300 focus:ring-indigo-500 cursor-pointer"
                                        />
                                        <span>Round Off</span>
                                    </label>
                                    <span className={billDetails.roundOff !== 0 ? (billDetails.roundOff > 0 ? 'text-emerald-600 font-black' : 'text-amber-600 font-black') : theme.textMuted}>
                                        {isAutoRoundOff && billDetails.roundOff !== 0
                                            ? `${billDetails.roundOff > 0 ? '+' : ''}${formatCurrency(billDetails.roundOff)}`
                                            : (isAutoRoundOff ? '₹0.00' : 'Off')}
                                    </span>
                                </div>
                                <div className={`flex justify-between items-center pt-4 border-t ${theme.borderLight}`}>
                                    <span className={`text-base md:text-lg font-black ${theme.textHeading}`}>Grand total</span>
                                    <span className="text-xl md:text-3xl font-black text-indigo-600">
                                        {formatCurrency(billDetails.finalTotal)}
                                    </span>
                                </div>
                            </div>
                        </div>

                        <div className="flex flex-col gap-3 mt-6 md:mt-10 md:flex-row md:items-center">
                            <div className="flex items-center gap-2 flex-wrap md:order-first">
                                <label className={`flex items-center gap-2 px-4 py-3 rounded-2xl border ${theme.borderLight} cursor-pointer ${theme.surfaceBg}`}>
                                    <input
                                        type="checkbox"
                                        checked={printInvoice}
                                        onChange={(e) => setPrintInvoice(e.target.checked)}
                                        className="rounded text-indigo-500"
                                    />
                                    <Printer size={16} className={theme.textMuted} />
                                    <span className={`text-xs font-black uppercase tracking-widest ${theme.textSecondary}`}>Print Invoice</span>
                                </label>

                                {printInvoice && (
                                    <div className={`flex rounded-2xl border ${theme.borderLight} overflow-hidden p-1 ${theme.inputBg}`}>
                                        <button
                                            type="button"
                                            onClick={() => setPrintFormat('thermal')}
                                            className={`px-3 py-2 rounded-xl text-xs font-black uppercase transition-all flex items-center gap-1.5 ${
                                                printFormat === 'thermal'
                                                    ? 'bg-indigo-600 text-white shadow-sm'
                                                    : `${theme.textMuted} hover:text-indigo-600`
                                            }`}
                                        >
                                            <FileText size={14} /> Thermal Receipt
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setPrintFormat('a4')}
                                            className={`px-3 py-2 rounded-xl text-xs font-black uppercase transition-all flex items-center gap-1.5 ${
                                                printFormat === 'a4'
                                                    ? 'bg-indigo-600 text-white shadow-sm'
                                                    : `${theme.textMuted} hover:text-indigo-600`
                                            }`}
                                        >
                                            <FileCheck size={14} /> A4 Print
                                        </button>
                                    </div>
                                )}
                            </div>
                            <button
                                type="submit"
                                disabled={loading || formData.items.length === 0}
                                className="w-full md:flex-[2] py-3 md:py-4 rounded-2xl font-black uppercase tracking-widest text-sm bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 flex items-center justify-center gap-2 shadow-lg shadow-indigo-600/20"
                            >
                                {loading ? <Loader2 size={18} className="animate-spin" /> : <Save size={18} />}
                                {loading ? "Saving..." : "Complete sale"}
                            </button>
                            <button
                                type="button"
                                onClick={() => navigate("/sales-history")}
                                className={`w-full md:flex-1 py-2.5 md:py-4 rounded-2xl font-black uppercase tracking-widest text-sm ${theme.mode === "dark" ? "bg-gray-800 text-gray-400" : "bg-gray-100 text-gray-500"}`}
                            >
                                Cancel
                            </button>
                        </div>
                    </div>
                </form>
            </div>

            {isCustomerModalOpen && (
                <div className="fixed inset-0 z-[2000] flex items-end md:items-center justify-center bg-black/60 backdrop-blur-sm md:p-8">
                    <div className={`w-full max-w-2xl h-full md:h-auto md:max-h-[90vh] overflow-hidden md:rounded-[32px] shadow-2xl relative flex flex-col ${theme.surfaceBg}`}>
                        <div className={`p-6 md:p-8 border-b sticky top-0 z-10 flex justify-between items-center ${theme.surfaceBg} ${theme.borderLight}`}>
                            <h3 className={`text-lg md:text-2xl font-black flex items-center gap-3 ${theme.textHeading}`}>
                                <Plus className="text-indigo-600" />
                                Add New Customer
                            </h3>
                            <button
                                type="button"
                                onClick={() => setIsCustomerModalOpen(false)}
                                className="p-2 bg-gray-100 hover:bg-gray-200 rounded-full transition-colors"
                            >
                                <X size={20} className="text-gray-600" />
                            </button>
                        </div>
                        <form onSubmit={handleSaveCustomer} className="p-6 md:p-8 space-y-6 overflow-y-auto">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                <div className="space-y-2">
                                    <label className={`text-xs font-black uppercase ${theme.textMuted}`}>Customer Name *</label>
                                    <input
                                        required
                                        className={`w-full p-4 border rounded-2xl outline-none focus:border-indigo-500 transition-all font-bold ${theme.inputBg} ${theme.borderLight} ${theme.textPrimary}`}
                                        value={customerFormData.name}
                                        onChange={(e) => setCustomerFormData({ ...customerFormData, name: e.target.value })}
                                        placeholder="Enter customer name"
                                    />
                                </div>
                                <div className="space-y-2">
                                    <label className={`text-xs font-black uppercase ${theme.textMuted}`}>Phone Number</label>
                                    <div className="relative">
                                        <Phone className={`absolute left-4 top-4 ${theme.textSecondary}`} size={20} />
                                        <input
                                            className={`w-full pl-12 pr-4 py-4 border rounded-2xl outline-none focus:border-indigo-500 transition-all font-bold ${theme.inputBg} ${theme.borderLight} ${theme.textPrimary}`}
                                            value={customerFormData.phone}
                                            onChange={(e) => setCustomerFormData({ ...customerFormData, phone: e.target.value })}
                                            placeholder="Enter mobile number"
                                        />
                                    </div>
                                </div>
                                <div className="space-y-2">
                                    <label className={`text-xs font-black uppercase ${theme.textMuted}`}>Email Address</label>
                                    <div className="relative">
                                        <Mail className={`absolute left-4 top-4 ${theme.textSecondary}`} size={20} />
                                        <input
                                            type="email"
                                            className={`w-full pl-12 pr-4 py-4 border rounded-2xl outline-none focus:border-indigo-500 transition-all font-bold ${theme.inputBg} ${theme.borderLight} ${theme.textPrimary}`}
                                            value={customerFormData.email}
                                            onChange={(e) => setCustomerFormData({ ...customerFormData, email: e.target.value })}
                                            placeholder="name@domain.com"
                                        />
                                    </div>
                                </div>
                                <div className="space-y-2">
                                    <label className={`text-xs font-black uppercase ${theme.textMuted}`}>Tax ID / GSTIN</label>
                                    <input
                                        className={`w-full p-4 border rounded-2xl outline-none focus:border-indigo-500 transition-all font-bold ${theme.inputBg} ${theme.borderLight} ${theme.textPrimary}`}
                                        value={customerFormData.taxId}
                                        onChange={(e) => setCustomerFormData({ ...customerFormData, taxId: e.target.value })}
                                        placeholder="Optional GSTIN / Tax ID"
                                    />
                                </div>
                                <div className="space-y-2 md:col-span-2">
                                    <label className={`text-xs font-black uppercase ${theme.textMuted}`}>Address</label>
                                    <div className="relative">
                                        <MapPin className={`absolute left-4 top-4 ${theme.textSecondary}`} size={20} />
                                        <input
                                            className={`w-full pl-12 pr-4 py-4 border rounded-2xl outline-none focus:border-indigo-500 transition-all font-bold ${theme.inputBg} ${theme.borderLight} ${theme.textPrimary}`}
                                            value={customerFormData.address}
                                            onChange={(e) => setCustomerFormData({ ...customerFormData, address: e.target.value })}
                                            placeholder="Optional address"
                                        />
                                    </div>
                                </div>
                            </div>
                            <div className="flex justify-end gap-3 pt-2">
                                <button
                                    type="button"
                                    onClick={() => setIsCustomerModalOpen(false)}
                                    className={`px-6 py-3 rounded-2xl font-black uppercase text-xs ${theme.mode === "dark" ? "bg-gray-800 text-gray-300" : "bg-gray-100 text-gray-600"}`}
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    disabled={savingCustomer}
                                    className="px-6 py-3 rounded-2xl font-black uppercase text-xs bg-indigo-600 hover:bg-indigo-700 text-white flex items-center gap-2 shadow-lg shadow-indigo-600/20 disabled:opacity-50"
                                >
                                    {savingCustomer ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
                                    {savingCustomer ? "Saving..." : "Save Customer"}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {isProductModalOpen && (
                <div className="fixed inset-0 z-[2000] flex items-end md:items-center justify-center bg-black/60 backdrop-blur-sm md:p-8">
                    <div className={`w-full max-w-6xl h-full md:h-auto md:max-h-[90vh] overflow-hidden md:rounded-[40px] shadow-2xl relative flex flex-col ${theme.surfaceBg}`}>
                        <button
                            type="button"
                            onClick={() => setIsProductModalOpen(false)}
                            className={`absolute top-6 right-6 z-10 p-2 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-full ${theme.textMuted}`}
                        >
                            <X size={24} />
                        </button>
                        <div className="flex-1 overflow-hidden flex flex-col">
                            <ProductPage
                                asDialog
                                onClose={handleProductDialogClose}
                                fixedBranchId={formData.branchId || activeBranchId}
                                prefillData={productPrefillData}
                                sourcePage="sale"
                                activeTabOverride={productPrefillData?.itemType === "TRADE" ? "trade" : "raw"}
                            />
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default SalePage;
