import React, { useState, useEffect, useMemo, useCallback } from "react";
import { X, Save, Plus, Trash2, Search, Calculator, Calendar, User, Building, FileText, ShoppingCart, Package, Info, Check, ArrowLeft, ChevronRight, Phone, Mail, MapPin, Loader2, Printer, Camera, Layers, CreditCard } from "lucide-react";
import { useNavigate, useParams, useLocation, Link } from "react-router-dom";
import { PurchaseService } from "../../services/PurchaseService";
import { SupplierService } from "../Suppliers/SupplierService";
import api, { itemService, shopService, taxService, unitService } from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import { useApp } from "../../context/AppContext";
import { useTheme } from "../../context/ThemeContext";
import ProductPage from "../Inventory/ProductPage";
import Modal from "../../components/ui/Modal";
import DatePicker from "../../components/ui/DatePicker";
import CommonSelect from "../../components/ui/CommonSelect";
import InvoiceScannerModal from "../../components/modals/InvoiceScannerModal";
import { findBestStockMatch, normalizeScannedProductName } from "../../utils/invoiceItemMatch";
import { findTaxForItem, resolveIsExclusiveTax } from "../../utils/taxUtils";
import { toast } from "react-hot-toast";
import { loadPurchaseInvoiceSettings } from "../../utils/printSettingsUtils";
import { validateEmail, sanitizeEmailInput, sanitizeNameInput, sanitizePhoneInput } from "../../utils/validation";
import {
    TAX_SYSTEMS,
    BRANCH_STATUS,
    CURRENCIES,
    saveBranch,
    fetchLocationByPincode,
    fetchCurrentLocation,
} from "../Organization/OrganizationService";

const emptyBranch = (organizationId) => ({
    id: null,
    organizationId,
    name: "",
    address: { line1: "", city: "", state: "", country: "India", pincode: "" },
    taxConfig: {
        taxSystem: TAX_SYSTEMS.GST,
        gstin: "",
        isGstRegistered: false,
        allowInterState: true,
    },
    currency: "INR",
    isMainBranch: false,
    status: BRANCH_STATUS.ACTIVE,
});

const PurchasePage = () => {
    const { id } = useParams();
    const navigate = useNavigate();
    const { user } = useAuth();
    const { activeBranchId, formatCurrency, businessTypeData, branches, currentShopId } = useApp();
    const { theme } = useTheme();
    const location = useLocation();
    const isEditing = !!id;

    // --- State ---
    const [loading, setLoading] = useState(false);
    const [suppliers, setSuppliers] = useState([]);
    // Removed local branches state, using from useApp
    const [stockItems, setStockItems] = useState([]);
    const [shopInfo, setShopInfo] = useState(null);
    const [shopTaxes, setShopTaxes] = useState([]);
    const [units, setUnits] = useState([]);
    const [purchaseInvoiceSettings, setPurchaseInvoiceSettings] = useState(null);
    const [isAutoRoundOff, setIsAutoRoundOff] = useState(true);

    const [formData, setFormData] = useState({
        supplierId: "",
        branchId: activeBranchId || "",
        supplierInvoiceNumber: "",
        invoiceDate: new Date().toISOString().split('T')[0],
        dueDate: "",
        notes: "",
        items: [],
        subtotal: 0,
        taxTotal: 0,
        discountTotal: 0,
        otherCharges: 0,
        grandTotal: 0,
        paidAmount: 0,
        balanceAmount: 0,
        paymentMethod: "CASH",
        paymentReference: ""
    });

    const [itemSearch, setItemSearch] = useState("");
    const [isProductModalOpen, setIsProductModalOpen] = useState(false);
    const [supplierSearch, setSupplierSearch] = useState("");
    const [showSupplierResults, setShowSupplierResults] = useState(false);
    const [isSupplierModalOpen, setIsSupplierModalOpen] = useState(false);
    const [supplierValidationErrors, setSupplierValidationErrors] = useState({});
    const [isScannerOpen, setIsScannerOpen] = useState(false);
    const [savingSupplier, setSavingSupplier] = useState(false);
    const [supplierFormData, setSupplierFormData] = useState({
        name: "",
        contactPerson: "",
        phone: "",
        email: "",
        address: "",
        taxId: "",
        status: "ACTIVE"
    });

    const [branchSearch, setBranchSearch] = useState("");
    const [showBranchResults, setShowBranchResults] = useState(false);
    const [isBranchModalOpen, setIsBranchModalOpen] = useState(false);
    const [savingBranch, setSavingBranch] = useState(false);
    const [branchForm, setBranchForm] = useState(emptyBranch(null));
    const [isLocationLoading, setIsLocationLoading] = useState(false);
    const [productPrefillData, setProductPrefillData] = useState(null);
    const [editNote, setEditNote] = useState("");
    const [barcodeInput, setBarcodeInput] = useState("");


    const [barcodePrintDialog, setBarcodePrintDialog] = useState({
        isOpen: false,
        item: null,
        barcode: null,
        copies: 1,
        includeName: true,
        includeCode: true,
        includePrice: false,
        includeLogo: false,
        includeBatch: false,
        includeExpiry: false,
        customText: "",
        batchOverride: "",
        expiryOverride: "",
        layout: "ROWS",
        labelWidth: 50,
        labelHeight: 25,
        labelGapX: 2,
        labelGapY: 2,
        elementsOrder: ["logo", "barcode", "name", "code", "price", "batch", "expiry", "custom"]
    });

    const handlePrintBarcode = async (lineItem) => {
        try {
            if (!lineItem.itemId) return;
            const barcodes = await itemService.getItemBarcodes(lineItem.itemId);
            if (!barcodes || barcodes.length === 0) {
                alert("No barcode found for this item.");
                return;
            }
            const barcode = barcodes[0];
            if (!barcode.imageUrl) {
                alert("Barcode exists but no printable image is available.");
                return;
            }
            const base = api.defaults.baseURL || "";
            const root = base.replace(/\/api\/?$/, "");
            const fullUrl = `${root}${barcode.imageUrl}`;

            setBarcodePrintDialog(prev => ({
                ...prev,
                isOpen: true,
                item: lineItem,
                barcode: { ...barcode, fullUrl },
                copies: Math.max(1, Number(lineItem.quantity || 1)),
                includeName: true,
                includeCode: true,
                includePrice: false,
                includeLogo: !!shopInfo?.logoUrl,
                includeBatch: !!lineItem.batchNo,
                includeExpiry: !!lineItem.expiryDate,
                customText: "",
                batchOverride: "",
                expiryOverride: "",
                layout: "ROWS",
                elementsOrder: ["logo", "barcode", "name", "code", "price", "batch", "expiry", "custom"]
            }));
        } catch (error) {
            console.error("Failed to prepare barcode for printing:", error);
            alert("Failed to load barcode for printing.");
        }
    };

    const fetchInitialData = React.useCallback(async (branchIdArg) => {
        try {
            const branchId = branchIdArg || formData.branchId || activeBranchId;
            console.log("FETCH_INITIAL_DATA_FOR_BRANCH:", branchId);
            const [suppliersData, shopData, itemsRes, taxesRes, unitsRes] = await Promise.all([
                SupplierService.getSuppliers(currentShopId),
                shopService.getShopById(currentShopId),
                itemService.getItems({
                    filters: {
                        shopId: currentShopId,
                        itemType: ["STOCK", "TRADE"],
                        branchId: branchId || undefined
                    },
                    limit: 100
                }),
                taxService.getTaxes({ branchId }),
                unitService.getUnits()
            ]);
            const activeTaxes = (taxesRes || []).filter(t => t.isActive !== false);
            setSuppliers(suppliersData?.data || []);
            setShopInfo(shopData);
            setShopTaxes(activeTaxes);
            setUnits(unitsRes || []);

            const mappedItems = (itemsRes.data || []).map(item => {
                const taxObj = findTaxForItem(item, activeTaxes);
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
                const isExclusive = resolveIsExclusiveTax(item, taxObj);
                const taxType = (taxObj?.taxType || (typeof item.taxId === 'object' ? item.taxId?.taxType : null) || (isExclusive ? 'EXCLUSIVE' : 'INCLUSIVE')).toUpperCase();
                const resolvedTaxId = taxObj?._id || taxObj?.id || (typeof item.taxId === 'string' ? item.taxId : item.taxId?._id) || null;
                return {
                    ...item,
                    taxPercent,
                    taxId: resolvedTaxId,
                    taxType,
                    isExclusiveTax: isExclusive
                };
            });
            setStockItems(mappedItems);
        } catch (error) {
            console.error("Error fetching form data:", error);
        }
    }, [currentShopId, activeBranchId]);

    const loadPurchase = React.useCallback(async () => {
        setLoading(true);
        try {
            const data = await PurchaseService.getPurchaseById(id);
            const p = data.purchase;
            setFormData({
                ...p,
                otherCharges: p.otherCharges || 0,
                supplierId: p.supplierId?._id || p.supplierId,
                branchId: p.branchId?._id || p.branchId,
                invoiceDate: new Date(p.invoiceDate).toISOString().split('T')[0],
                dueDate: p.dueDate ? new Date(p.dueDate).toISOString().split('T')[0] : "",
                paidAmount: p.paidAmount != null ? p.paidAmount : (p.paymentStatus === "PAID" ? p.grandTotal : 0),
                balanceAmount: p.balanceAmount != null ? p.balanceAmount : Math.max(0, (p.grandTotal || 0) - (p.paidAmount || 0)),
                paymentMethod: p.paymentMethod || (p.payments && p.payments[0]?.paymentMethod) || "CASH",
                paymentReference: p.paymentReference || p.referenceNumber || (p.payments && p.payments[0]?.referenceNumber) || "",
                items: data.items.map(it => {
                    const productMaster = it.itemId;
                    const taxObj = findTaxForItem({ ...productMaster, ...it }, shopTaxes);
                    const resolvedTaxPercent = taxObj?.percentage !== undefined && taxObj?.percentage !== null
                        ? Number(taxObj.percentage)
                        : Number(it.taxPercent ?? productMaster?.taxPercent ?? 0);
                    const resolvedTaxId = taxObj?._id || taxObj?.id || (typeof it.taxId === 'string' ? it.taxId : it.taxId?._id) || (typeof productMaster?.taxId === 'string' ? productMaster.taxId : productMaster?.taxId?._id) || null;
                    const isExclusive = resolveIsExclusiveTax({ ...productMaster, ...it }, taxObj);
                    const resolvedTaxType = (taxObj?.taxType || (typeof it.taxId === 'object' ? it.taxId?.taxType : null) || (isExclusive ? 'EXCLUSIVE' : 'INCLUSIVE')).toUpperCase();

                    return {
                        ...it,
                        itemId: productMaster?._id || productMaster,
                        name: productMaster?.name || it.itemName || "Unknown Item",
                        itemCode: productMaster?.itemCode || "",
                        taxId: resolvedTaxId,
                        taxPercent: resolvedTaxPercent,
                        taxType: resolvedTaxType,
                        isExclusiveTax: isExclusive,
                        unitId: it.unitId || productMaster?.unitId?._id || productMaster?.unitId,
                        primaryUnitName: productMaster?.unitId?.name || it.unitName || "",
                        unitName: it.unitName || productMaster?.unitId?.name || "",
                        secondaryUnitId: it.secondaryUnitId || productMaster?.secondaryUnitId?._id || productMaster?.secondaryUnitId,
                        secondaryUnitName: it.secondaryUnitName || productMaster?.secondaryUnitId?.name || "",
                        conversionFactor: it.conversionFactor || productMaster?.conversionFactor || 1,
                        selectedUnit: it.selectedUnit || productMaster?.defaultPurchaseUnit || "PRIMARY"
                    };
                })
            });

            if (p.supplierId?.name) setSupplierSearch(p.supplierId.name);
            if (p.branchId?.name) setBranchSearch(p.branchId.name);
        } catch (error) {
            console.error("Error loading purchase:", error);
            toast.error("Failed to load purchase details");
        } finally {
            setLoading(false);
        }
    }, [id]);

    const handleAddItem = React.useCallback((item) => {
        const itemIdStr = String(item._id || item.id || item.itemId);
        const existing = formData.items.find(it => String(it.itemId) === itemIdStr);
        if (existing) {
            toast.error("Item already added. Adjust quantity in the list.");
            return;
        }

        const taxList = shopTaxes || [];
        const taxObj = findTaxForItem(item, taxList);
        const resolvedTaxId = taxObj?._id || taxObj?.id || (typeof item.taxId === 'string' ? item.taxId : item.taxId?._id) || null;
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
        const isExclusive = resolveIsExclusiveTax(item, taxObj);
        const resolvedTaxType = (taxObj?.taxType || (typeof item.taxId === 'object' ? item.taxId?.taxType : null) || (isExclusive ? 'EXCLUSIVE' : 'INCLUSIVE')).toUpperCase();

        const purchasePrice = item.pricing?.purchasePrice ?? item.purchasePrice ?? 0;
        const sellingPrice = item.pricing?.sellingPrice ?? item.sellingPrice ?? 0;
        const mrp = item.pricing?.mrp ?? item.mrp ?? 0;

        const r = resolvedTaxPercent;
        const p = purchasePrice;
        const taxAmt = !r ? 0 : parseFloat((isExclusive ? (p * r) / 100 : p - (p / (1 + r / 100))).toFixed(4));

        const newItem = {
            itemId: item._id || item.id || item.itemId,
            name: item.name,
            itemCode: item.itemCode,
            quantity: 1,
            purchasePrice,
            sellingPrice,
            mrp,
            discountAmount: 0,
            expiryDate: "",
            batchTracking: item.tracking?.batchTracking || false,
            expiryTracking: item.tracking?.expiryTracking || false,
            existingBarcode: item.barcode || "",
            hasIndividualBarcode: item.tracking?.serialTracking || false,
            taxId: resolvedTaxId,
            taxPercent: resolvedTaxPercent,
            taxType: resolvedTaxType,
            taxAmount: taxAmt,
            isExclusiveTax: isExclusive,
            unitId: item.unitId?._id || item.unitId,
            primaryUnitName: item.unitId?.name || (units.find(u => String(u._id || u.id) === String(item.unitId?._id || item.unitId))?.name) || "",
            unitName: item.unitId?.name || (units.find(u => String(u._id || u.id) === String(item.unitId?._id || item.unitId))?.name) || "",
            secondaryUnitId: item.secondaryUnitId?._id || item.secondaryUnitId,
            secondaryUnitName: item.secondaryUnitId?.name || (units.find(u => String(u._id || u.id) === String(item.secondaryUnitId?._id || item.secondaryUnitId))?.name) || "",
            conversionFactor: item.conversionFactor || 1,
            selectedUnit: item.defaultPurchaseUnit || "PRIMARY"
        };

        setFormData(prev => ({
            ...prev,
            items: [...prev.items, newItem]
        }));
        setItemSearch("");
    }, [formData.items, shopTaxes, units]);

    const handleBarcodeSearch = useCallback(async (code) => {
        if (!code) return;

        // 1. Try to find in already loaded stockItems
        const foundLocal = stockItems.find(it => 
            (it.itemCode && it.itemCode.toLowerCase() === code.toLowerCase()) || 
            (it.barcode && it.barcode.toLowerCase() === code.toLowerCase())
        );

        if (foundLocal) {
            handleAddItem(foundLocal);
            setBarcodeInput("");
            toast.success(`Added ${foundLocal.name}`);
            return;
        }

        // 2. If not found locally, try searching via API
        try {
            const response = await itemService.getItems({
                limit: 1,
                filters: {
                    shopId: user.shop_id,
                    $or: [
                        { itemCode: code },
                        { barcode: code }
                    ]
                }
            });
            const itemsList = response.data || response.items || response;
            const itemsArray = Array.isArray(itemsList) ? itemsList : (itemsList.data ? itemsList.data : []);
            const foundRemote = itemsArray[0];

            if (foundRemote) {
                handleAddItem(foundRemote);
                setBarcodeInput("");
                toast.success(`Added ${foundRemote.name}`);
            } else {
                // Not found -> Open creation modal with prefilled barcode
                setProductPrefillData({
                    barcode: code,
                    itemCode: code,
                    itemType: "TRADE",
                    name: "" 
                });
                setIsProductModalOpen(true);
                toast(`Item "${code}" not found. Opening creation dialog.`);
            }
        } catch (error) {
            console.error("Barcode search failed:", error);
            toast.error("Search failed. Please try again.");
        }
    }, [stockItems, user.shop_id, handleAddItem]);

    // Global Barcode Listener
    useEffect(() => {
        let buffer = "";
        let lastKeyTime = Date.now();

        const handleKeyDown = (e) => {
            // Ignore if in common inputs that might need fast typing (e.g. searching suppliers)
            // But usually we want to allow scanning even if in search
            const target = e.target;
            const isInput = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA';
            
            const currentTime = Date.now();
            
            // Scanners are extremely fast (< 30ms between keys)
            // Manual typing is usually > 80ms
            const diff = currentTime - lastKeyTime;
            
            if (diff > 100) {
                buffer = "";
            }

            if (e.key === 'Enter') {
                if (buffer.length >= 3) {
                    e.preventDefault();
                    handleBarcodeSearch(buffer);
                    buffer = "";
                }
            } else if (e.key.length === 1) {
                buffer += e.key;
            }

            lastKeyTime = currentTime;
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [handleBarcodeSearch]);

    useEffect(() => {
        let isMounted = true;
        if (user && (user.shop_id || currentShopId)) {
            const init = async () => {
                await fetchInitialData(activeBranchId);
                if (isEditing && isMounted) {
                    await loadPurchase();
                } else if (activeBranchId && isMounted) {
                    setFormData(prev => ({
                        ...prev,
                        branchId: activeBranchId
                    }));
                }
            };
            init();
        }
        return () => { isMounted = false; };
    }, [user, id, activeBranchId, currentShopId, isEditing]);

    // Handle restoration of state and auto-addition of new products when returning from full-page view
    useEffect(() => {
        if (location.state?.returnState) {
            setFormData(location.state.returnState);
            // Clear location state to avoid re-triggering on unrelated renders
            window.history.replaceState({ ...location.state, returnState: null }, '');
        }
        if (location.state?.newProduct) {
            handleAddItem(location.state.newProduct);
            // Clear location state to avoid re-triggering
            window.history.replaceState({ ...location.state, newProduct: null }, '');
        }
    }, [location.state, handleAddItem]);

    useEffect(() => {
        const branchId = formData.branchId || activeBranchId;
        if (!currentShopId || !branchId) return;
        loadPurchaseInvoiceSettings(currentShopId, branchId)
            .then(setPurchaseInvoiceSettings)
            .catch(() => setPurchaseInvoiceSettings(null));
    }, [currentShopId, activeBranchId, formData.branchId]);



    // --- Calculations ---
    const { subtotal, taxTotal } = useMemo(() => {
        if (!formData.items) return { subtotal: 0, taxTotal: 0 };
        const totals = formData.items.reduce((acc, it) => {
            const taxObj = it.taxId ? shopTaxes.find(t => String(t._id || t.id) === String(it.taxId?._id || it.taxId)) : shopTaxes.find(t => t.percentage === Number(it.taxPercent || 0));
            const isExclusive = it.isExclusiveTax ?? (taxObj ? taxObj.taxType === 'EXCLUSIVE' : false);

            if (isExclusive) {
                acc.subtotal += (it.quantity * it.purchasePrice);
                acc.taxTotal += (it.taxAmount || 0);
            } else {
                acc.subtotal += (it.quantity * it.purchasePrice) - (it.taxAmount || 0);
                acc.taxTotal += (it.taxAmount || 0);
            }
            return acc;
        }, { subtotal: 0, taxTotal: 0 });
        return {
            subtotal: parseFloat(totals.subtotal.toFixed(4)),
            taxTotal: parseFloat(totals.taxTotal.toFixed(4))
        };
    }, [formData.items, shopTaxes]);

    useEffect(() => {
        setFormData(prev => {
            const rawGrand = subtotal + taxTotal + (Number(prev.otherCharges) || 0) - (Number(prev.discountTotal) || 0);
            let grand = rawGrand;
            let roundOff = 0;
            if (isAutoRoundOff) {
                grand = Math.round(rawGrand);
                roundOff = parseFloat((grand - rawGrand).toFixed(4));
            }
            return {
                ...prev,
                subtotal: parseFloat(subtotal.toFixed(4)),
                taxTotal: parseFloat(taxTotal.toFixed(4)),
                roundOff: roundOff,
                grandTotal: parseFloat(grand.toFixed(4)),
                balanceAmount: parseFloat((grand - (Number(prev.paidAmount) || 0)).toFixed(4))
            };
        });
    }, [subtotal, taxTotal, formData.otherCharges, formData.discountTotal, formData.paidAmount, isAutoRoundOff]);

    // --- Handlers ---


    const handleProductDialogClose = async (newProduct, keepOpen = false) => {
        if (newProduct && (newProduct._id || newProduct.id) && newProduct.name) {
            try {
                // Refresh stock items list to get the full item details
                const response = await itemService.getItems({
                    limit: 1000,
                    filters: {
                        shopId: user.shop_id,
                        branchId: formData.branchId || activeBranchId || undefined,
                        itemType: { $in: ["STOCK", "TRADE"] }
                    }
                });
                const updatedStockItems = response.data || response.items || response;
                setStockItems(updatedStockItems);

                // Try to find if there was an 'isNew' item with this name and remove it
                setFormData(prev => {
                    const existsAsNew = prev.items.findIndex(it => it.isNew && it.name.toLowerCase() === newProduct.name.toLowerCase());
                    if (existsAsNew !== -1) {
                        const newItems = [...prev.items];
                        newItems.splice(existsAsNew, 1);
                        return { ...prev, items: newItems };
                    }
                    return prev;
                });

                // Find the newly created product in the updated list
                const fullProduct = updatedStockItems.find(it => (it._id || it.id) === (newProduct._id || newProduct.id));
                if (fullProduct) {
                    handleAddItem(fullProduct);
                } else {
                    handleAddItem(newProduct);
                }
            } catch (error) {
                console.error("Failed to refresh items after adding product:", error);
                handleAddItem(newProduct);
            }
        }

        if (!keepOpen) {
            setIsProductModalOpen(false);
            setProductPrefillData(null);
        }
    };


    const handleDataExtracted = (data) => {
        const needNewSupplier = !data.supplierId && data.supplierName;
        // Handle Supplier Missing
        if (needNewSupplier) {
            setSupplierFormData(prev => ({
                ...prev,
                name: data.supplierName
            }));
            setIsSupplierModalOpen(true);
            toast(`Supplier "${data.supplierName}" not found. Please create it.`);
        }

        const preferTrade = !!businessTypeData?.features?.sellTradeItems;
        let firstNewProductPrefill = null;
        const defaultTaxPercent = shopTaxes.length
            ? (shopTaxes.find((t) => t.isActive !== false)?.percentage ?? shopTaxes[0]?.percentage ?? 0)
            : 0;

        setFormData(prev => {
            const updatedItems = [...prev.items];

            // Try to match and add items
            data.items.forEach(extractedItem => {
                const match = extractedItem.name
                    ? findBestStockMatch(extractedItem.name, stockItems, { preferTrade })
                    : null;

                if (match) {
                    // Avoid duplicate entry of same itemId
                    const alreadyExists = updatedItems.find(it => it.itemId === match._id);
                    if (!alreadyExists) {
                        updatedItems.push({
                            itemId: match._id,
                            name: match.name,
                            itemCode: match.itemCode,
                            quantity: extractedItem.quantity || 1,
                            purchasePrice: extractedItem.purchasePrice || match.pricing?.purchasePrice || 0,
                            sellingPrice: match.pricing?.sellingPrice || 0,
                            mrp: match.pricing?.mrp || 0,
                            taxId: match.taxId || null,
                            taxPercent: match.taxPercent || 0,
                            taxAmount: (() => {
                                const p = extractedItem.purchasePrice || match.pricing?.purchasePrice || 0;
                                const q = extractedItem.quantity || 1;
                                const r = match.taxPercent || 0;
                                const lineTotal = p * q;
                                if (!r) return 0;
                                return parseFloat(((lineTotal * r) / 100).toFixed(4));
                            })(),
                            batchTracking: match.tracking?.batchTracking || false,
                            expiryTracking: match.tracking?.expiryTracking || false,
                            existingBarcode: match.barcode || "",
                            itemType: match.itemType || "STOCK",
                            unitId: match.unitId?._id || match.unitId,
                            primaryUnitName: match.unitId?.name || (units.find(u => (u._id || u.id) === (match.unitId?._id || match.unitId))?.name) || "",
                            unitName: match.unitId?.name || (units.find(u => (u._id || u.id) === (match.unitId?._id || match.unitId))?.name) || "",
                            secondaryUnitId: match.secondaryUnitId?._id || match.secondaryUnitId,
                            secondaryUnitName: match.secondaryUnitId?.name || (units.find(u => (u._id || u.id) === (match.secondaryUnitId?._id || match.secondaryUnitId))?.name) || "",
                            conversionFactor: match.conversionFactor || 1,
                            selectedUnit: match.defaultPurchaseUnit || "PRIMARY"
                        });
                    } else {
                        alreadyExists.quantity += (extractedItem.quantity || 0);
                    }
                } else if (extractedItem.name) {
                    const suggestedType = preferTrade ? "TRADE" : "STOCK";
                    const displayName = normalizeScannedProductName(extractedItem.name) || extractedItem.name;
                    const lineTax =
                        extractedItem.taxPercent != null && extractedItem.taxPercent !== ""
                            ? Number(extractedItem.taxPercent)
                            : defaultTaxPercent;
                    // Add as a "Pending/New" item that needs to be created
                    updatedItems.push({
                        itemId: `new_${Date.now()}_${Math.random()}`,
                        name: displayName,
                        itemCode: "PENDING",
                        quantity: extractedItem.quantity || 1,
                        purchasePrice: extractedItem.purchasePrice || 0,
                        isNew: true,
                        taxPercent: lineTax,
                        taxAmount: (() => {
                            const taxObj = shopTaxes.find(t => t.percentage === Number(lineTax || 0));
                            const isExclusive = taxObj ? taxObj.taxType === 'EXCLUSIVE' : false;
                            const p = extractedItem.purchasePrice || 0;
                            const q = extractedItem.quantity || 1;
                            const r = Number(lineTax) || 0;
                            const lineTotal = p * q;
                            if (!r) return 0;
                            return parseFloat((isExclusive ? (lineTotal * r) / 100 : lineTotal - (lineTotal / (1 + r / 100))).toFixed(4));
                        })(),
                        hsnCode: extractedItem.hsnCode || "",
                        mrp: extractedItem.mrp,
                        scanDescription: extractedItem.name,
                        scanSerialNo: extractedItem.serialNo,
                        scanExtracted: {
                            rawName: extractedItem.name,
                            displayName,
                            quantity: extractedItem.quantity,
                            purchasePrice: extractedItem.purchasePrice,
                            hsnCode: extractedItem.hsnCode || "",
                            mrp: extractedItem.mrp,
                            serialNo: extractedItem.serialNo,
                            suggestedItemType: suggestedType,
                            taxPercent: lineTax
                        }
                    });
                    if (!firstNewProductPrefill) {
                        firstNewProductPrefill = {
                            name: displayName,
                            description: extractedItem.name,
                            purchasePrice: extractedItem.purchasePrice || 0,
                            mrp: extractedItem.mrp ?? extractedItem.purchasePrice ?? 0,
                            hsnSacCode: extractedItem.hsnCode || "",
                            itemType: suggestedType,
                            taxPercent: lineTax
                        };
                    }
                }
            });

            // Format date if it exists
            let validDate = prev.invoiceDate;
            if (data.date) {
                try {
                    const d = new Date(data.date);
                    if (!isNaN(d.getTime())) {
                        validDate = d.toISOString().split('T')[0];
                    }
                } catch (e) { }
            }

            return {
                ...prev,
                supplierInvoiceNumber: data.invoiceNumber || prev.supplierInvoiceNumber,
                invoiceDate: validDate,
                supplierId: data.supplierId || prev.supplierId,
                items: updatedItems
            };
        });



        if (data.supplierName) setSupplierSearch(data.supplierName);
        toast.success("Invoice scanned and synced! Please review the details.");

        if (firstNewProductPrefill && !needNewSupplier) {
            setProductPrefillData(firstNewProductPrefill);
            setIsProductModalOpen(true);
        }
    };

    const handleRemoveItem = (index) => {
        setFormData(prev => ({
            ...prev,
            items: prev.items.filter((_, i) => i !== index)
        }));
    };

    const handleItemChange = async (index, field, value) => {
        let updatedItems = [...formData.items];

        if (typeof field === 'object') {
            updatedItems[index] = { ...updatedItems[index], ...field };
        } else {
            // If unit is changing, adjust the price automatically
            if (field === 'selectedUnit') {
                const row = updatedItems[index];
                const oldUnit = row.selectedUnit;
                if (value === 'SECONDARY' && oldUnit !== 'SECONDARY') {
                    // Changing from Primary (e.g. Roll) to Secondary (e.g. Meter): divide price
                    const factor = Number(row.conversionFactor) || 1;
                    updatedItems[index].purchasePrice = parseFloat((row.purchasePrice / factor).toFixed(4));
                    updatedItems[index].unitName = row.secondaryUnitName;
                } else if (value === 'PRIMARY' && oldUnit !== 'PRIMARY') {
                    // Changing from Secondary (e.g. Meter) to Primary (e.g. Roll): multiply price
                    const factor = Number(row.conversionFactor) || 1;
                    updatedItems[index].purchasePrice = parseFloat((row.purchasePrice * factor).toFixed(4));
                    updatedItems[index].unitName = row.primaryUnitName;
                }
            }
            updatedItems[index][field] = value;
        }

        const needsRecalc = typeof field === 'object'
            ? ('purchasePrice' in field || 'taxPercent' in field || 'quantity' in field || 'taxId' in field || 'selectedUnit' in field)
            : (field === 'purchasePrice' || field === 'taxPercent' || field === 'quantity' || field === 'taxId' || field === 'selectedUnit');

        // Recalculate taxAmount if price or taxPercent changes
        if (needsRecalc) {
            const row = updatedItems[index];
            const p = parseFloat(row.purchasePrice) || 0;
            const r = parseFloat(row.taxPercent) || 0;
            const q = parseFloat(row.quantity) || 0;
            const lineTotal = p * q;
            if (!r) {
                row.taxAmount = 0;
            } else {
                row.taxAmount = parseFloat(((lineTotal * r) / 100).toFixed(4));
            }
        }

        setFormData(prev => ({
            ...prev,
            items: prev.items.map((it, i) => i === index ? updatedItems[index] : it)
        }));

        const isTaxPercentChanged = typeof field === 'object' ? ('taxPercent' in field) : (field === 'taxPercent');

        // If taxPercent is changed, update product master
        if (isTaxPercentChanged) {
            try {
                const row = updatedItems[index];
                await itemService.updateItem(row.itemId, {
                    taxPercent: typeof field === 'object' ? field.taxPercent : value,
                    taxId: row.taxId || null
                });
                toast.success(`Tax updated for ${row.name}`);
            } catch (error) {
                console.error("Failed to update product tax percentage:", error);
                toast.error("Failed to sync tax to product master");
            }
        }
    };

    const handlePrintInvoice = async () => {
        const supplier = suppliers.find(s => s._id === formData.supplierId);
        const branchContext = branches.find(b => b._id === formData.branchId || b.id === formData.branchId);
        const pis = purchaseInvoiceSettings || await loadPurchaseInvoiceSettings(currentShopId, formData.branchId);

        const formatAddress = (addr) => {
            if (!addr) return '';
            const parts = [
                addr.line1,
                addr.line2,
                addr.city,
                addr.state?.name || addr.state,
                addr.pincode
            ].filter(Boolean);
            return parts.join(', ');
        };

        const html = `
<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>Purchase Invoice - ${formData.supplierInvoiceNumber || 'INV'}</title>
    <style>
      @page { size: A4; margin: 15mm; }
      body { 
        font-family: 'Inter', -apple-system, system-ui, sans-serif; 
        padding: 0; 
        color: #1a1a1a; 
        line-height: 1.6;
        background: #fff;
      }
      .container { max-width: 800px; margin: 0 auto; }
      .header { 
        display: flex; 
        justify-content: space-between; 
        align-items: flex-start;
        border-bottom: 2px solid #f0f0f0; 
        padding-bottom: 30px; 
        margin-bottom: 40px; 
      }
      .title-section h1 { 
        font-size: 32px; 
        font-weight: 900; 
        letter-spacing: -0.5px; 
        margin: 0;
        color: #000;
        text-transform: uppercase;
      }
      .meta-info { margin-top: 15px; font-size: 13px; color: #444; }
      .meta-info div { margin-bottom: 4px; }
      .meta-info strong { color: #000; text-transform: uppercase; font-size: 11px; letter-spacing: 0.5px; }

      .address-grid { 
        display: grid; 
        grid-template-columns: 1fr 1fr; 
        gap: 40px; 
        margin-bottom: 50px; 
      }
      .address-box h3 { 
        font-size: 11px; 
        text-transform: uppercase; 
        letter-spacing: 1.5px; 
        color: #666; 
        margin-bottom: 15px;
        border-bottom: 1px solid #eee;
        padding-bottom: 8px;
      }
      .address-content { font-size: 14px; }
      .address-content strong { font-size: 18px; display: block; margin-bottom: 5px; color: #000; }
      .address-detail { color: #444; margin-bottom: 2px; }

      table { width: 100%; border-collapse: collapse; margin-bottom: 40px; }
      th { 
        text-align: left; 
        font-size: 11px; 
        text-transform: uppercase; 
        letter-spacing: 1px; 
        color: #666;
        padding: 15px 10px;
        border-bottom: 2px solid #1a1a1a;
        background: #fafafa;
      }
      td { 
        padding: 15px 10px; 
        border-bottom: 1px solid #f0f0f0; 
        font-size: 14px; 
        vertical-align: top;
      }
      .item-name { font-weight: 600; color: #000; }
      .item-code { font-size: 11px; color: #666; margin-top: 4px; }

      .summary-section { 
        display: flex; 
        justify-content: flex-end; 
      }
      .totals-table { width: 300px; }
      .total-row { 
        display: flex; 
        justify-content: space-between; 
        padding: 10px 0; 
        font-size: 14px; 
        color: #444;
      }
      .total-row.grand { 
        border-top: 2px solid #000; 
        margin-top: 15px; 
        padding-top: 20px; 
        font-weight: 900; 
        font-size: 22px; 
        color: #000; 
      }

      .footer { 
        margin-top: 100px; 
        padding-top: 30px;
        border-top: 1px solid #f0f0f0;
        text-align: center; 
        color: #999; 
        font-size: 10px; 
        text-transform: uppercase; 
        letter-spacing: 2px;
      }
      
      @media print {
        body { padding: 0; }
        .no-print { display: none; }
      }
    </style>
  </head>
  <body>
    <div class="container">
      <div class="header">
        <div class="title-section">
          <h1>Purchase Invoice</h1>
          <div class="meta-info">
            ${pis.includePurchaseDate !== false ? `<div><strong>Date:</strong> ${new Date(formData.invoiceDate).toLocaleDateString()}</div>` : ''}
            ${pis.includeInvoiceNumber !== false ? `<div><strong>Ref No:</strong> ${formData.purchaseNumber || '—'}</div>` : ''}
            ${pis.includeInvoiceNumber !== false ? `<div><strong>Supplier Inv:</strong> ${formData.supplierInvoiceNumber || '—'}</div>` : ''}
            ${pis.includeInvoiceNumber !== false && formData.invoiceNumber ? `<div><strong>System Inv:</strong> ${formData.invoiceNumber}</div>` : ''}
          </div>
        </div>
        <div style="text-align: right;">
          ${shopInfo?.logoUrl ? `<img src="${shopInfo.logoUrl.startsWith('http') ? shopInfo.logoUrl : (api.defaults.baseURL.replace(/\/api\/?$/, '') + shopInfo.logoUrl)}" style="max-height: 60px; margin-bottom: 10px;" />` : ''}
          ${pis.includeShopName !== false ? `<div style="font-size: 18px; font-weight: 900;">${shopInfo?.name || 'Restaurant POS'}</div>` : ''}
        </div>
      </div>

      <div class="address-grid">
        ${pis.includeSupplierDetails !== false ? `
        <div class="address-box">
          <h3>Supplier Details</h3>
          <div class="address-content">
            <strong>${supplier ? supplier.name : 'Unknown Supplier'}</strong>
            <div class="address-detail">${formatAddress(supplier?.address)}</div>
            ${supplier?.phone ? `<div class="address-detail">Ph: ${supplier.phone}</div>` : ''}
            ${supplier?.email ? `<div class="address-detail">Email: ${supplier.email}</div>` : ''}
            ${(supplier?.taxNumber || supplier?.taxId || supplier?.gstNumber || supplier?.gstin) ? `<div class="address-detail"><strong>GSTIN:</strong> ${supplier.taxNumber || supplier.taxId || supplier.gstNumber || supplier.gstin}</div>` : ''}
          </div>
        </div>` : ''}
        <div class="address-box">
          <h3>Billed To (Branch)</h3>
          <div class="address-content">
            <strong>${branchContext ? branchContext.name : (shopInfo?.name || 'Main Branch')}</strong>
            ${pis.includeBranchAddress !== false ? `<div class="address-detail">${formatAddress(branchContext?.address)}</div>` : ''}
            ${pis.includeBranchAddress !== false && branchContext?.address?.city ? `<div class="address-detail">${branchContext.address.city}, ${branchContext.address.state?.name || branchContext.address.state || ''}</div>` : ''}
            ${pis.includeGstNumber && branchContext?.taxProfile?.registrationNumber ? `<div class="address-detail">GST/TAX: ${branchContext.taxProfile.registrationNumber}</div>` : ''}
            ${pis.includeFssai && branchContext?.fssai ? `<div class="address-detail">FSSAI: ${branchContext.fssai}</div>` : ''}
          </div>
        </div>
      </div>
      
      <table>
        <thead>
          <tr>
            <th style="width: 8%">#</th>
            <th style="width: 42%">Item Description</th>
            <th style="width: 12%; text-align: center;">Qty</th>
            <th style="width: 18%; text-align: right;">Price</th>
            <th style="width: 20%; text-align: right;">Total</th>
          </tr>
        </thead>
        <tbody>
          ${formData.items.map((it, idx) => `
            <tr>
              <td style="color:#888">${String(idx + 1).padStart(2, '0')}</td>
              <td>
                <div class="item-name">${it.name || 'Unknown'}</div>
                ${pis.includeItemCode !== false && it.itemCode ? `<div class="item-code">${it.itemCode}</div>` : ''}
              </td>
              <td style="text-align: center;">${it.quantity}</td>
              <td style="text-align: right;">${formatCurrency(it.purchasePrice)}</td>
              <td style="text-align: right; font-weight: 600;">${(() => {
                const taxObj = it.taxId ? shopTaxes.find(t => t._id === it.taxId) : shopTaxes.find(t => t.percentage === Number(it.taxPercent || 0));
                const isExclusive = taxObj ? taxObj.taxType === 'EXCLUSIVE' : false;
                return formatCurrency(isExclusive ? (it.quantity * it.purchasePrice) + (it.taxAmount || 0) : (it.quantity * it.purchasePrice));
            })()}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>

      <div class="summary-section">
        <div class="totals-table">
          <div class="total-row">
            <span>Subtotal</span>
            <span>${formatCurrency(formData.subtotal)}</span>
          </div>
          <div class="total-row">
            <span>Tax (+)</span>
            <span>${formatCurrency(formData.taxTotal)}</span>
          </div>
          ${formData.otherCharges ? `
          <div class="total-row">
            <span>Additional Charges (+)</span>
            <span>${formatCurrency(formData.otherCharges)}</span>
          </div>
          ` : ''}
          <div class="total-row">
            <span>Discount (-)</span>
            <span>${formatCurrency(formData.discountTotal)}</span>
          </div>
          <div class="total-row grand">
            <span>GRAND TOTAL</span>
            <span>${formatCurrency(formData.grandTotal)}</span>
          </div>
        </div>
      </div>

      <div class="footer">
        ${pis.footerText || `Supplier Invoice generated from Restaurant POS system behalf of ${shopInfo?.name || 'Restaurant'}`}
        ${pis.includeNotes !== false && formData.notes ? `<div style="margin-top:8px; text-transform:none; letter-spacing:0;">Notes: ${formData.notes}</div>` : ''}
      </div>
    </div>
    <script>
      window.onload = () => {
        window.print();
        setTimeout(() => window.close(), 500);
      };
    </script>
  </body>
</html>
        `;
        const printWindow = window.open('', '_blank', 'width=900,height=900');
        if (!printWindow) {
            toast.error("Popup blocked. Please allow popups to print.");
            return;
        }
        printWindow.document.write(html);
        printWindow.document.close();
    };

    const handleSubmit = async (e, shouldPrint = false) => {
        if (e && e.preventDefault) e.preventDefault();

        const finalShopId = currentShopId || user?.shopId || user?.shop_id;
        if (!finalShopId) {
            toast.error("Shop session has expired. Please refresh.");
            return;
        }
        if (!formData.supplierId) {
            toast.error("Supplier is required.");
            return;
        }
        if (!formData.branchId) {
            toast.error("Branch is required.");
            return;
        }
        if (formData.items.length === 0) {
            toast.error("Please add at least one item.");
            return;
        }

        // Validation for items requiring batch/expiry tracking
        for (const item of formData.items) {
            if (item.batchTracking && !item.batchNo) {
                toast.error(`Batch number is required for item: ${item.name}`);
                return;
            }
            if (item.expiryTracking && !item.expiryDate) {
                toast.error(`Expiry date is required for item: ${item.name}`);
                return;
            }
        }

        // Validation: If editing a confirmed purchase, editNote is required
        if (isEditing && (formData.status === 'CONFIRMED' || formData.paidAmount > 0) && !editNote.trim()) {
            toast.error("Please provide a reason for editing this confirmed purchase.");
            return;
        }

        setLoading(true);
        try {
            const itemsWithTotal = formData.items.map(it => ({
                ...it,
                totalAmount: (Number(it.quantity) * Number(it.purchasePrice)) + (Number(it.taxAmount) || 0) - (Number(it.discountAmount) || 0)
            }));

            const paidAmt = Number(formData.paidAmount) || 0;
            const grandAmt = Number(formData.grandTotal) || 0;
            const balAmt = Math.max(0, parseFloat((grandAmt - paidAmt).toFixed(4)));
            const payStatus = grandAmt > 0 && paidAmt >= grandAmt ? "PAID" : (paidAmt > 0 ? "PARTIAL" : "UNPAID");

            const payload = {
                ...formData,
                paidAmount: paidAmt,
                balanceAmount: balAmt,
                paymentStatus: payStatus,
                paymentMethod: formData.paymentMethod || "CASH",
                paymentReference: formData.paymentReference || "",
                payments: paidAmt > 0 ? [{
                    amount: paidAmt,
                    paymentMethod: formData.paymentMethod || "CASH",
                    referenceNumber: formData.paymentReference || "",
                    paymentDate: new Date()
                }] : [],
                items: itemsWithTotal,
                shopId: finalShopId,
                editNote: editNote || undefined,
            };
            if (isEditing) {
                await PurchaseService.updatePurchase(id, payload);
                toast.success("Purchase updated successfully");
            } else {
                await PurchaseService.createPurchase(payload);
                toast.success("Purchase created successfully");
            }
            if (shouldPrint) {
                handlePrintInvoice();
            }
            navigate("/purchases");
        } catch (error) {
            console.error("Save error:", error);
            const serverMsg = error.response?.data?.message;
            toast.error(serverMsg || error.message || "Failed to save purchase");
        } finally {
            setLoading(false);
        }
    };

    const handleOpenSupplierModal = () => {
        setSupplierFormData({
            name: "",
            contactPerson: "",
            phone: "",
            email: "",
            address: "",
            taxId: "",
            status: "ACTIVE"
        });
        setIsSupplierModalOpen(true);
    };

    const validateSupplierFormData = () => {
        const errors = {};
        if (!supplierFormData.name || !/[a-zA-Z]/.test(supplierFormData.name) || supplierFormData.name.trim().length < 2) {
            errors.name = "Supplier name must contain at least 2 valid letters";
        }
        const cleanPhone = (supplierFormData.phone || '').replace(/[^0-9]/g, '');
        if (!cleanPhone || cleanPhone.length < 10 || cleanPhone.length > 15) {
            errors.phone = "Please enter a valid 10-15 digit phone number";
        }
        if (supplierFormData.email && !validateEmail(supplierFormData.email)) {
            errors.email = "Please enter a valid email address (e.g. name@domain.com)";
        }
        setSupplierValidationErrors(errors);
        return Object.keys(errors).length === 0;
    };

    const handleSaveSupplier = async (e) => {
        e.preventDefault();
        const shopId = user?.shopId || user?.shop_id || currentShopId;
        if (!shopId) {
            toast.error("Shop session is not fully loaded. Please refresh.");
            return;
        }

        if (!validateSupplierFormData()) {
            return;
        }

        setSavingSupplier(true);
        try {
            const created = await SupplierService.addSupplier({
                name: supplierFormData.name,
                contactPerson: supplierFormData.contactPerson,
                phone: supplierFormData.phone,
                email: supplierFormData.email,
                taxNumber: supplierFormData.taxId,
                status: supplierFormData.status,
                address: {
                    line1: supplierFormData.address
                },
                shopId: currentShopId
            });

            // Refresh supplier list
            const suppliersData = await SupplierService.getSuppliers(shopId);
            setSuppliers(suppliersData?.data || []);

            // If API returns created supplier, preselect it
            if (created && (created._id || created.id)) {
                const createdId = created._id || created.id;
                setFormData(prev => ({
                    ...prev,
                    supplierId: createdId
                }));
            }

            setIsSupplierModalOpen(false);
            setSupplierSearch(created?.name || "");
            setSupplierFormData({
                name: "",
                contactPerson: "",
                phone: "",
                email: "",
                address: "",
                taxId: "",
                status: "ACTIVE"
            });
        } catch (error) {
            console.error("Failed to save supplier:", error);
            toast.error(error.message || "Failed to save supplier");
        } finally {
            setSavingSupplier(false);
        }
    };

    const handleOpenBranchModal = () => {
        if (!user?.shopId && !user?.shop_id) {
            toast.error("Organization details are missing.");
            return;
        }
        setBranchForm(emptyBranch(user?.shopId || user?.shop_id));
        setIsBranchModalOpen(true);
    };

    const handleSaveBranch = async (e) => {
        e.preventDefault();
        const shopId = user?.shopId || user?.shop_id || currentShopId;
        if (!shopId) return;
        setSavingBranch(true);
        try {
            const created = await saveBranch(branchForm);
            // branches should be updated via AppContext if handled globally, 
            // but since PurchasePage was managing its own, we might need to refresh AppContext's branches.
            // For now, let's assume branches from useApp is synced.
            // If useApp's branches doesn't auto-refresh, we might need a setBranches from useApp.

            const createdId = created._id || created.id || created.branchId || created.data?._id || created.data?.branchId || created.data?.id;
            if (createdId) {
                setFormData(prev => ({
                    ...prev,
                    branchId: createdId
                }));
            }

            setIsBranchModalOpen(false);
            setBranchSearch("");
        } catch (error) {
            console.error("Failed to save branch:", error);
            toast.error(error.message || "Failed to save branch");
        } finally {
            setSavingBranch(false);
        }
    };

    const handlePincodeBlur = async () => {
        const pincode = branchForm.address?.pincode;
        if (pincode && pincode.length === 6) {
            setIsLocationLoading(true);
            try {
                const countryCode = branchForm.address?.country?.toLowerCase() === 'india' ? 'in' : 'ae';
                const locationData = await fetchLocationByPincode(countryCode, pincode);

                if (locationData && locationData.places && locationData.places.length > 0) {
                    const place = locationData.places[0];
                    setBranchForm(prev => ({
                        ...prev,
                        address: {
                            ...prev.address,
                            city: place['place name'],
                            state: place['state'],
                        }
                    }));
                }
            } catch (error) {
                console.error("Failed to fetch location from pincode", error);
            } finally {
                setIsLocationLoading(false);
            }
        }
    };

    const handleUseCurrentLocation = () => {
        if (navigator.geolocation) {
            setIsLocationLoading(true);
            navigator.geolocation.getCurrentPosition(async (position) => {
                const { latitude, longitude } = position.coords;
                try {
                    const addressData = await fetchCurrentLocation(latitude, longitude);
                    if (addressData && addressData.address) {
                        const addr = addressData.address;
                        setBranchForm(prev => ({
                            ...prev,
                            address: {
                                ...prev.address,
                                line1: [addr.road, addr.suburb, addr.neighbourhood].filter(Boolean).join(", "),
                                city: addr.city || addr.town || addr.village || addr.county || "",
                                state: addr.state || "",
                                country: addr.country || "",
                                pincode: addr.postcode || prev.address.pincode
                            }
                        }));
                    }
                } catch (error) {
                    console.error("Failed to fetch current location address", error);
                    toast.error("Failed to fetch address from location.");
                } finally {
                    setIsLocationLoading(false);
                }
            }, (error) => {
                console.error("Geolocation error:", error);
                setIsLocationLoading(false);
                toast.error("Location access denied or unavailable.");
            });
        } else {
            toast.error("Geolocation is not supported by this browser.");
        }
    };



    const filteredSuppliers = suppliers.filter(s => {
        const name = String(s.name || "").toLowerCase();
        const contact = String(s.contactPerson || "").toLowerCase();
        const search = (supplierSearch || "").toLowerCase();
        return name.includes(search) || contact.includes(search) || (s.phone || "").includes(supplierSearch);
    }).slice(0, 5);

    const filteredBranches = branches.filter(b => {
        const name = String(b.name || "").toLowerCase();
        const city = String(b.address?.city || "").toLowerCase();
        const stateStr = b.address?.state?.name || b.address?.state || "";
        const state = String(stateStr).toLowerCase();
        const search = (branchSearch || "").toLowerCase();
        return name.includes(search) || city.includes(search) || state.includes(search);
    }).slice(0, 5);

    const handleConfirmBarcodePrint = () => {
        const {
            barcode,
            item,
            copies,
            includeName,
            includeCode,
            includePrice,
            includeLogo,
            includeShopName,
            includeMRP,
            includeBatch,
            includeExpiry,
            includeUnit,
            showNameLabel,
            showCodeLabel,
            showPriceLabel,
            showMRPLabel,
            showBatchLabel,
            showExpiryLabel,
            showUnitLabel,
            customText,
            batchOverride,
            expiryOverride,
            layout,
            labelWidth,
            labelHeight,
            labelGapX,
            labelGapY,
            barcodeHeight = 30,
            baseFontSize = 10,
            printMode = 'ROLL',
            labelsPerRow = 1,
            elementsOrder
        } = barcodePrintDialog;
        if (!barcode || !barcode.fullUrl) {
            toast.error("No barcode image available to print.");
            return;
        }
        const count = Math.max(1, Number(copies) || 1);

        const effectiveBatch = includeBatch ? (batchOverride || item?.batchNo || "") : "";
        const effectiveExpiry = includeExpiry ? (expiryOverride || item?.expiryDate || "") : "";
        if (includeBatch && !effectiveBatch) {
            toast.error("Please enter a batch number to print.");
            return;
        }
        if (includeExpiry && !effectiveExpiry) {
            toast.error("Please enter an expiry date to print.");
            return;
        }

        const root = (api.defaults.baseURL || "").replace(/\/api\/?$/, "");
        const logoUrl = includeLogo && shopInfo?.logoUrl
            ? (shopInfo.logoUrl.startsWith("http") ? shopInfo.logoUrl : `${root}${shopInfo.logoUrl}`)
            : null;
        const unitStr = item?.unitId?.shortName || item?.unitId?.name || item?.unitName || item?.unit || "";

        const renderLabelInner = () => {
            const parts = [];
            (elementsOrder || []).forEach((key) => {
                if (key === "shopName" && includeShopName && shopInfo?.name) {
                    parts.push(`<div class="slot line shop-name" style="font-weight:700;">${shopInfo.name}</div>`);
                }
                if (key === "logo" && logoUrl) {
                    parts.push(`<div class="slot logo"><img class="logo-img" src="${logoUrl}" alt="Logo" /></div>`);
                }
                if (key === "barcode") {
                    parts.push(`<div class="slot barcode"><img class="barcode-img" src="${barcode.fullUrl}" alt="Barcode" /></div>`);
                }
                if (key === "name" && includeName && item?.name) {
                    parts.push(`<div class="slot line name">${showNameLabel ? 'Item: ' : ''}${item.name}</div>`);
                }
                if (key === "code" && includeCode && item?.itemCode) {
                    parts.push(`<div class="slot line code">${showCodeLabel ? 'Code: ' : ''}${item.itemCode}</div>`);
                }
                if (key === "unit" && includeUnit && unitStr) {
                    parts.push(`<div class="slot line unit">${showUnitLabel ? 'Unit: ' : ''}${unitStr}</div>`);
                }
                if (key === "price" && includePrice && (item?.sellingPrice != null || item?.purchasePrice != null)) {
                    const pVal = item?.sellingPrice ?? item?.purchasePrice;
                    parts.push(`<div class="slot line price">${showPriceLabel ? 'Price: ' : ''}${formatCurrency ? formatCurrency(pVal) : Number(pVal).toFixed(2)}</div>`);
                }
                if (key === "mrp" && includeMRP && item?.mrp != null) {
                    parts.push(`<div class="slot line mrp">${showMRPLabel ? 'MRP: ' : ''}${formatCurrency ? formatCurrency(item.mrp) : Number(item.mrp).toFixed(2)}</div>`);
                }
                if (key === "batch" && includeBatch && effectiveBatch) {
                    parts.push(`<div class="slot line batch">${showBatchLabel ? 'Batch: ' : ''}${effectiveBatch}</div>`);
                }
                if (key === "expiry" && includeExpiry && effectiveExpiry) {
                    parts.push(`<div class="slot line expiry">${showExpiryLabel ? 'Exp: ' : ''}${effectiveExpiry}</div>`);
                }
                if (key === "custom" && customText) {
                    parts.push(`<div class="slot line custom">${customText}</div>`);
                }
            });
            return parts.join("");
        };

        const labelHtml = renderLabelInner();

        const labels = [];
        for (let i = 0; i < count; i++) {
            labels.push(`<div class="label">${labelHtml}</div>`);
        }

        const layoutClass = layout === "COLUMNS" ? "columns" : "rows";

        const html = `
<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>Barcode Labels</title>
    <style>
      @page {
        ${printMode === 'ROLL' ? `size: ${(labelWidth * (labelsPerRow || 1)) + (labelGapX * ((labelsPerRow || 1) - 1))}mm ${labelHeight}mm;` : 'size: auto;'}
        margin: ${printMode === 'ROLL' ? '0' : '10mm'};
      }
      body {
        font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        font-size: ${baseFontSize}px;
        margin: 0;
        padding: 0;
      }
      .labels {
        display: flex;
        flex-wrap: wrap;
        gap: ${labelGapY}mm ${labelGapX}mm;
      }
      .labels.rows { flex-direction: row; }
      .labels.columns { flex-direction: column; }
      .label {
        width: ${labelWidth}mm;
        height: ${labelHeight}mm;
        padding: 1mm;
        box-sizing: border-box;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        text-align: center;
        overflow: hidden;
        page-break-inside: avoid;
        break-inside: avoid;
      }
      .label img.barcode-img {
        display: block;
        width: auto;
        max-width: 95%;
        max-height: ${barcodeHeight}%;
        margin: 0 auto;
        padding-bottom: 0.5mm;
      }
      .label img.logo-img {
        display: block;
        width: auto;
        max-width: 80%;
        max-height: 12mm;
        margin: 0 auto;
      }
      .slot {
        margin: 0;
        line-height: 1.2;
      }
      .line {
        margin: 0;
        line-height: 1.2;
      }
      .line.name { font-weight: 600; }
      .line.code { font-size: 9px; }
      .line.price { font-weight: 700; font-size: 9px; }
    </style>
  </head>
  <body>
    <div class="labels ${layoutClass}">
      ${labels.join("")}
    </div>
    <script>
      window.onload = function() {
        window.focus();
        window.print();
      };
    </script>
  </body>
</html>`;

        const win = window.open("", "_blank");
        if (!win) {
            toast.error("Popup blocked. Please allow popups for this site to print labels.");
            return;
        }
        win.document.open();
        win.document.write(html);
        win.document.close();
        setBarcodePrintDialog(prev => ({ ...prev, isOpen: false }));
    };

    if (loading && isEditing) {
        return (
            <div className={`min-h-screen flex items-center justify-center ${theme.pageBg}`}>
                <div className={`animate-spin ${theme.primaryIconText}`}><ShoppingCart size={40} /></div>
            </div>
        );
    }

    return (
        <div className={`p-3 md:p-5 lg:p-6 min-h-full ${theme.pageBg}`}>
            <div className="w-full max-w-[1600px] mx-auto">
                {/* Breadcrumb — compact back link only */}
                <div className="mb-3 md:mb-5">
                    <Link
                        to="/purchases"
                        className={`inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-widest transition-colors hover:opacity-70 ${theme.textMuted}`}
                    >
                        <ArrowLeft size={14} />
                        Back to Purchases
                    </Link>
                </div>

                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 mb-4 md:mb-6">
                    <div>
                        <h1 className={`text-xl md:text-3xl font-black uppercase ${theme.textHeading}`}>
                            {isEditing ? "Edit Purchase" : "New Purchase Entry"}
                        </h1>
                        <p className={`font-bold text-[10px] uppercase tracking-widest mt-0.5 ${theme.textMuted}`}>Invoice Details & Stock Update</p>
                    </div>

                    {!isEditing && (
                        <button
                            type="button"
                            onClick={() => setIsScannerOpen(true)}
                            className={`w-full sm:w-auto flex items-center justify-center gap-2 px-4 py-2.5 md:px-5 md:py-3 rounded-2xl font-black transition-all shadow-lg active:scale-95 group overflow-hidden relative ${theme.mode === 'dark'
                                ? 'bg-indigo-600/10 text-indigo-400 border border-indigo-500/20 hover:bg-indigo-600/20'
                                : 'bg-indigo-50 text-indigo-600 border border-indigo-100 hover:bg-indigo-100'}`}
                        >
                            <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/10 to-transparent -translate-x-full group-hover:animate-shimmer" />
                            <Camera size={18} className="group-hover:rotate-12 transition-transform flex-shrink-0" />
                            <div className="flex flex-col items-start leading-none text-left">
                                <span className="text-[10px] tracking-tight">UPLOAD & SCAN</span>
                                <span className="text-[8px] opacity-60 tracking-widest font-bold">POWERED BY FILEPE AI</span>
                            </div>
                        </button>
                    )}
                </div>

                <form onSubmit={handleSubmit} className="space-y-4 md:space-y-6 pb-8">
                    {/* section: General Info */}
                    <div className={`${theme.surfaceBg} rounded-2xl md:rounded-3xl shadow-lg p-4 md:p-6 lg:p-7 border ${theme.borderLight}`}>
                        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 md:gap-8">
                            <div className="space-y-3">
                                <label className={`flex items-center gap-2 text-[10px] font-black uppercase tracking-widest px-1 ${theme.textMuted}`}>
                                    <User size={12} /> Supplier *
                                </label>
                                <div className="relative">
                                    {formData.supplierId ? (
                                        (() => {
                                            const supplier = suppliers.find(s => s._id === formData.supplierId);
                                            return (
                                                <div className={`p-3 md:p-6 rounded-2xl md:rounded-3xl border-2 border-indigo-500/20 bg-indigo-50/30 dark:bg-indigo-900/10 relative group transition-all`}>
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            setFormData(prev => ({ ...prev, supplierId: "" }));
                                                            setSupplierSearch("");
                                                        }}
                                                        className="absolute top-4 right-4 p-2 hover:bg-red-50 hover:text-red-600 rounded-full transition-all opacity-0 group-hover:opacity-100 flex items-center gap-2 text-[8px] font-black uppercase"
                                                    >
                                                        <X size={14} /> Change
                                                    </button>
                                                    <div className="space-y-3">
                                                        <div className="flex items-center gap-3">
                                                            <div className="p-2 bg-indigo-600 text-white rounded-xl shadow-lg shadow-indigo-200 dark:shadow-none">
                                                                <User size={16} />
                                                            </div>
                                                            <div>
                                                                <h3 className={`text-base font-black leading-none ${theme.textHeading}`}>{supplier?.name || "Unknown Supplier"}</h3>
                                                                <p className={`text-[10px] font-black uppercase tracking-widest mt-1 ${theme.textSecondary}`}>Bill From</p>
                                                            </div>
                                                        </div>

                                                        <div className="grid grid-cols-1 gap-2.5 pt-2 border-t border-indigo-500/10">
                                                            {supplier?.email && (
                                                                <div className="flex items-center gap-2 text-[11px] font-bold text-gray-500 dark:text-gray-400">
                                                                    <Mail size={12} className="text-indigo-400" />
                                                                    {supplier.email}
                                                                </div>
                                                            )}
                                                            {supplier?.phone && (
                                                                <div className="flex items-center gap-2 text-[11px] font-bold text-gray-500 dark:text-gray-400">
                                                                    <Phone size={12} className="text-indigo-400" />
                                                                    {supplier.phone}
                                                                </div>
                                                            )}
                                                            {supplier?.address && (
                                                                <div className="flex items-start gap-2 text-[11px] font-bold text-gray-500 dark:text-gray-400">
                                                                    <MapPin size={12} className="mt-0.5 text-indigo-400 shrink-0" />
                                                                    <span className="leading-relaxed">{typeof supplier.address === 'object' ? supplier.address.line1 : supplier.address}</span>
                                                                </div>
                                                            )}
                                                        </div>
                                                    </div>
                                                </div>
                                            );
                                        })()
                                    ) : (
                                        <>
                                            <div className="relative">
                                                <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
                                                <input
                                                    required
                                                    value={supplierSearch}
                                                    onChange={(e) => {
                                                        setSupplierSearch(e.target.value);
                                                        setShowSupplierResults(true);
                                                    }}
                                                    onFocus={() => setShowSupplierResults(true)}
                                                    placeholder="Search suppliers..."
                                                    className={`w-full pl-12 pr-4 py-4 border-2 border-transparent focus:border-indigo-500 rounded-2xl outline-none transition-all font-bold ${theme.inputBg} ${theme.textPrimary}`}
                                                />
                                            </div>
                                            {showSupplierResults && (
                                                <div className={`absolute top-full left-0 right-0 mt-2 rounded-2xl shadow-2xl border z-[2000] overflow-hidden divide-y animate-in slide-in-from-top-2 duration-200 ${theme.surfaceBg} ${theme.borderLight} ${theme.borderLight.replace('border-', 'divide-')}`}>
                                                    {filteredSuppliers.map(supplier => (
                                                        <button
                                                            key={supplier._id}
                                                            type="button"
                                                            onClick={() => {
                                                                setFormData(prev => ({
                                                                    ...prev,
                                                                    supplierId: supplier._id
                                                                }));
                                                                setSupplierSearch(supplier.name);
                                                                setShowSupplierResults(false);
                                                            }}
                                                            className={`w-full p-4 text-left hover:bg-indigo-50 dark:hover:bg-indigo-900/20 flex items-center justify-between group transition-colors`}
                                                        >
                                                            <div>
                                                                <div className={`font-black ${theme.textPrimary}`}>{supplier.name}</div>
                                                                {supplier.contactPerson && (
                                                                    <div className={`text-[10px] font-bold uppercase ${theme.textSecondary}`}>
                                                                        {supplier.contactPerson}
                                                                    </div>
                                                                )}
                                                            </div>
                                                            <Check size={16} className="text-indigo-600 dark:text-indigo-400 opacity-0 group-hover:opacity-100 transition-all translate-x-4 group-hover:translate-x-0" />
                                                        </button>
                                                    ))}
                                                    {filteredSuppliers.length === 0 && (
                                                        <div className={`p-4 text-center font-bold text-xs uppercase ${theme.textMuted}`}>
                                                            No suppliers found
                                                        </div>
                                                    )}
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            setShowSupplierResults(false);
                                                            handleOpenSupplierModal();
                                                        }}
                                                        className={`w-full p-4 text-left hover:bg-indigo-50 dark:hover:bg-indigo-900/20 flex items-center justify-between group transition-colors border-t mt-2 ${theme.borderLight}`}
                                                    >
                                                        <div className="flex items-center gap-3">
                                                            <div className="bg-indigo-100 dark:bg-indigo-900/40 p-2 rounded-xl text-indigo-600 dark:text-indigo-400 group-hover:bg-indigo-600 group-hover:text-white transition-colors">
                                                                <Plus size={18} />
                                                            </div>
                                                            <div className="font-black text-indigo-600 dark:text-indigo-400">Add New Supplier</div>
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
                                    <Building size={12} /> Bill to / Branch *
                                </label>
                                <div className="relative">
                                    {formData.branchId ? (
                                        (() => {
                                            const branch = branches.find(b => b._id === formData.branchId || b.id === formData.branchId);
                                            return (
                                                <div className={`p-3 md:p-6 rounded-2xl md:rounded-3xl border-2 border-indigo-500/20 bg-indigo-50/30 dark:bg-indigo-900/10 relative group transition-all`}>
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            setFormData(prev => ({ ...prev, branchId: "" }));
                                                            setBranchSearch("");
                                                        }}
                                                        className="absolute top-4 right-4 p-2 hover:bg-red-50 hover:text-red-600 rounded-full transition-all opacity-0 group-hover:opacity-100 flex items-center gap-2 text-[8px] font-black uppercase"
                                                    >
                                                        <X size={14} /> Change
                                                    </button>
                                                    <div className="space-y-4">
                                                        <div className="flex items-center gap-3">
                                                            <div className="p-2.5 bg-indigo-600 text-white rounded-xl shadow-lg shadow-indigo-200 dark:shadow-none">
                                                                <Building size={18} />
                                                            </div>
                                                            <div>
                                                                <h3 className={`text-lg font-black leading-none ${theme.textHeading}`}>{branch?.name || "Unknown Branch"}</h3>
                                                                <p className={`text-[10px] font-black uppercase tracking-widest mt-1.5 ${theme.textSecondary}`}>Bill To / Delivery</p>
                                                            </div>
                                                        </div>

                                                        <div className="grid grid-cols-1 gap-2.5 pt-2 border-t border-indigo-500/10">
                                                            {branch?.address && (
                                                                <div className="flex items-start gap-2 text-[11px] font-bold text-gray-500 dark:text-gray-400">
                                                                    <MapPin size={12} className="mt-0.5 text-indigo-400 shrink-0" />
                                                                    <div className="flex flex-col gap-0.5">
                                                                        <span className="leading-relaxed">{branch.address.line1}</span>
                                                                        <span className="text-[10px] opacity-70">
                                                                            {branch.address.city}{(branch.address.state?.name || branch.address.state) ? `, ${branch.address.state?.name || branch.address.state}` : ""}{branch.address.pincode ? ` - ${branch.address.pincode}` : ""}
                                                                        </span>
                                                                    </div>
                                                                </div>
                                                            )}
                                                        </div>
                                                    </div>
                                                </div>
                                            );
                                        })()
                                    ) : (
                                        <>
                                            <div className="relative">
                                                <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
                                                <input
                                                    required
                                                    value={branchSearch}
                                                    onChange={(e) => {
                                                        setBranchSearch(e.target.value);
                                                        setShowBranchResults(true);
                                                    }}
                                                    onFocus={() => setShowBranchResults(true)}
                                                    placeholder="Search branches..."
                                                    className={`w-full pl-12 pr-4 py-4 border-2 border-transparent focus:border-indigo-500 rounded-2xl outline-none transition-all font-bold ${theme.inputBg} ${theme.textPrimary}`}
                                                />
                                            </div>
                                            {showBranchResults && (
                                                <div className={`absolute top-full left-0 right-0 mt-2 rounded-2xl shadow-2xl border z-[2000] overflow-hidden divide-y animate-in slide-in-from-top-2 duration-200 ${theme.surfaceBg} ${theme.borderLight} ${theme.borderLight.replace('border-', 'divide-')}`}>
                                                    {filteredBranches.map(branch => (
                                                        <button
                                                            key={branch._id}
                                                            type="button"
                                                            onClick={() => {
                                                                setFormData(prev => ({
                                                                    ...prev,
                                                                    branchId: branch._id
                                                                }));
                                                                setBranchSearch(branch.name);
                                                                setShowBranchResults(false);
                                                                // Fetch items and taxes for the newly selected branch
                                                                fetchInitialData(branch._id);
                                                            }}
                                                            className={`w-full p-4 text-left hover:bg-indigo-50 dark:hover:bg-indigo-900/20 flex items-center justify-between group transition-colors`}
                                                        >
                                                            <div>
                                                                <div className={`font-black ${theme.textPrimary}`}>{branch.name}</div>
                                                                <div className={`text-[10px] font-bold uppercase ${theme.textSecondary}`}>
                                                                    {branch.address?.city || ""}{(branch.address?.state?.name || branch.address?.state) ? `, ${branch.address.state.name || branch.address.state}` : ""}
                                                                </div>
                                                            </div>
                                                            <Check size={16} className="text-indigo-600 dark:text-indigo-400 opacity-0 group-hover:opacity-100 transition-all translate-x-4 group-hover:translate-x-0" />
                                                        </button>
                                                    ))}
                                                    {filteredBranches.length === 0 && (
                                                        <div className={`p-4 text-center font-bold text-xs uppercase ${theme.textMuted}`}>
                                                            No branches found
                                                        </div>
                                                    )}
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            setShowBranchResults(false);
                                                            handleOpenBranchModal();
                                                        }}
                                                        className={`w-full p-4 text-left hover:bg-indigo-50 dark:hover:bg-indigo-900/20 flex items-center justify-between group transition-colors border-t mt-2 ${theme.borderLight}`}
                                                    >
                                                        <div className="flex items-center gap-3">
                                                            <div className="bg-indigo-100 dark:bg-indigo-900/40 p-2 rounded-xl text-indigo-600 dark:text-indigo-400 group-hover:bg-indigo-600 group-hover:text-white transition-colors">
                                                                <Plus size={18} />
                                                            </div>
                                                            <div className="font-black text-indigo-600 dark:text-indigo-400">Add New Branch</div>
                                                        </div>
                                                        <ChevronRight size={18} className="text-indigo-400 opacity-0 group-hover:opacity-100 transition-all -translate-x-4 group-hover:translate-x-0" />
                                                    </button>
                                                </div>
                                            )}
                                        </>
                                    )}
                                </div>
                            </div>

                            <div className="flex flex-col gap-6">
                                <div className="space-y-3">
                                    <label className={`flex items-center gap-2 text-[10px] font-black uppercase tracking-widest px-1 ${theme.textMuted}`}>
                                        <FileText size={12} /> Original Invoice No
                                    </label>
                                    <input
                                        className={`w-full p-4 border-2 border-transparent focus:border-indigo-500 rounded-2xl outline-none transition-all font-black ${theme.inputBg} ${theme.textPrimary}`}
                                        value={formData.supplierInvoiceNumber}
                                        onChange={e => setFormData({ ...formData, supplierInvoiceNumber: e.target.value })}
                                        placeholder="INV/2024/001 (Optional)"
                                    />
                                </div>

                                <div className="space-y-3">
                                    <label className={`flex items-center gap-2 text-[10px] font-black uppercase tracking-widest px-1 ${theme.textMuted}`}>
                                        <Calendar size={12} /> Date *
                                    </label>
                                    <DatePicker
                                        value={formData.invoiceDate}
                                        onChange={val => setFormData({ ...formData, invoiceDate: val })}
                                        className={`w-full px-4 py-3 border-2 border-transparent focus-within:border-indigo-500 rounded-2xl outline-none transition-all font-black ${theme.inputBg} ${theme.textPrimary}`}
                                    />
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* section: Item Entry */}
                    <div className={`${theme.surfaceBg} rounded-2xl md:rounded-3xl shadow-lg p-4 md:p-6 lg:p-7 border ${theme.borderLight} flex flex-col gap-4 md:gap-6`}>
                        <div className={`flex flex-col gap-4 border-b pb-4 md:pb-6 ${theme.borderLight}`}>
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-2">
                                <h2 className={`text-base md:text-xl font-black flex items-center gap-3 uppercase tracking-tight ${theme.textHeading}`}>
                                    <Package className="text-indigo-600" /> Items List
                                </h2>
                                <div className="flex items-center gap-3">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setProductPrefillData(null);
                                            setIsProductModalOpen(true);
                                        }}
                                        className={`px-5 py-2 rounded-xl font-black text-[10px] uppercase tracking-widest transition-all flex items-center gap-2 ${theme.mode === 'dark' ? 'bg-emerald-600/10 text-emerald-400 border border-emerald-500/20 hover:bg-emerald-600/20' : 'bg-emerald-50 text-emerald-600 border border-emerald-100 hover:bg-emerald-100'}`}
                                    >
                                        <Plus size={14} /> Add New Item
                                    </button>
                                </div>
                            </div>

                            {/* Search for Adding Items - Now Full Width */}
                            <div className="relative w-full z-[30]">
                                <CommonSelect
                                    options={stockItems}
                                    value={null}
                                    onChange={(id, item) => handleAddItem(item)}
                                    placeholder="Add items to invoice..."
                                    searchPlaceholder="Search by name or code..."
                                    labelKey="name"
                                    valueKey="_id"
                                    className="w-full"
                                    extraAction={(
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setProductPrefillData(null);
                                                setIsProductModalOpen(true);
                                            }}
                                            className={`w-full p-4 text-left hover:bg-emerald-50 dark:hover:bg-emerald-900/20 flex items-center justify-between group transition-colors border-t ${theme.borderLight}`}
                                        >
                                            <div className="flex items-center gap-3">
                                                <div className="bg-emerald-100 dark:bg-emerald-900/40 p-2 rounded-xl text-emerald-600 dark:text-emerald-400 group-hover:bg-emerald-600 group-hover:text-white transition-colors">
                                                    <Plus size={18} />
                                                </div>
                                                <div className="font-black text-emerald-600 dark:text-emerald-400">Add New Product</div>
                                            </div>
                                            <ChevronRight size={18} className="text-emerald-400 opacity-0 group-hover:opacity-100 transition-all -translate-x-4 group-hover:translate-x-0" />
                                        </button>
                                    )}
                                    renderOption={(item) => (
                                        <div>
                                            <div className="flex items-center justify-between">
                                                <div className={`font-black ${theme.textPrimary}`}>{item.name}</div>
                                                {businessTypeData?.features?.sellTradeItems && (
                                                    <span className={`text-[8px] px-1.5 py-0.5 rounded font-black ${item.itemType === 'TRADE' ? 'bg-amber-100 text-amber-600' : 'bg-gray-100 text-gray-600'}`}>
                                                        {item.itemType}
                                                    </span>
                                                )}
                                            </div>
                                            <div className="flex items-center justify-between">
                                                <div className={`text-[10px] font-bold uppercase ${theme.textSecondary}`}>{item.itemCode}</div>
                                                {item.secondaryUnitId && item.conversionFactor > 1 && (
                                                    <div className="text-[9px] font-black text-indigo-500 bg-indigo-50 px-1.5 py-0.5 rounded">
                                                        1 {item.unitId?.name || item.unitId?.code} = {item.conversionFactor} {item.secondaryUnitId.name || item.secondaryUnitId.code}
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    )}
                                />
                            </div>
                        </div>

                        {/* Items Table */}
                        {/* ── Desktop table: lg and above only ── */}
                        <div className="overflow-x-auto custom-scrollbar relative pb-4">
                            <table className="w-full text-left border-collapse">
                                <thead>
                                    <tr className={`text-xs font-black uppercase tracking-wider border-b ${theme.textMuted} ${theme.borderLight}`}>
                                        <th className={`sticky top-0 ${theme.surfaceBg} z-20 py-3 px-2 w-8 text-center`}>#</th>
                                        <th className={`sticky top-0 ${theme.surfaceBg} z-20 py-3 px-2 min-w-[160px]`}>Item Description</th>
                                        <th className={`sticky top-0 ${theme.surfaceBg} z-20 py-3 px-2 w-24 text-center`}>Qty</th>
                                        <th className={`sticky top-0 ${theme.surfaceBg} z-20 py-3 px-2 w-36`}>Unit</th>
                                        <th className={`sticky top-0 ${theme.surfaceBg} z-20 py-3 px-2 w-28`}>Buy Price</th>
                                        <th className={`sticky top-0 ${theme.surfaceBg} z-20 py-3 px-2 w-28`}>Sell Price</th>
                                        <th className={`sticky top-0 ${theme.surfaceBg} z-20 py-3 px-2 w-28`}>MRP</th>
                                        <th className={`sticky top-0 ${theme.surfaceBg} z-20 py-3 px-2 w-28`}>Margin</th>
                                        <th className={`sticky top-0 ${theme.surfaceBg} z-20 py-3 px-2 w-32`}>Batch / Exp</th>
                                        <th className={`sticky top-0 ${theme.surfaceBg} z-20 py-3 px-2 w-36`}>Barcode / Print</th>
                                        <th className={`sticky top-0 ${theme.surfaceBg} z-20 py-3 px-2 w-36`}>Tax (%)</th>
                                        <th className={`sticky top-0 ${theme.surfaceBg} z-20 py-3 px-2 text-right w-28`}>Total</th>
                                        <th className={`sticky top-0 ${theme.surfaceBg} z-20 py-3 px-2 text-right w-10`}></th>
                                    </tr>
                                </thead>
                                <tbody className={`divide-y ${theme.borderLight.replace('border-', 'divide-')} ${theme.textPrimary}`}>
                                    {formData.items.map((it, idx) => (
                                        <tr key={it.itemId} className="group hover:opacity-80 transition-opacity relative" style={{ zIndex: 50 - idx }}>
                                            <td className={`py-3 px-2 text-center font-bold text-xs ${theme.textMuted}`}>{idx + 1}</td>
                                            <td className="py-3 px-2">
                                                <div className="flex items-center gap-2 flex-wrap">
                                                    <div className={`font-black text-sm ${theme.textPrimary}`}>{it.name}</div>
                                                    {it.isNew && (
                                                        <span className="text-[9px] font-black bg-orange-500 text-white px-2 py-0.5 rounded-full animate-pulse">NEW</span>
                                                    )}
                                                </div>
                                                <div className="flex items-center justify-between mt-1">
                                                    <div className={`text-xs font-bold ${theme.textSecondary}`}>{it.itemCode}</div>
                                                    {it.isNew && (
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                const se = it.scanExtracted || {};
                                                                setProductPrefillData({
                                                                    name: se.displayName || it.name,
                                                                    description: se.rawName || it.scanDescription || it.name,
                                                                    purchasePrice: se.purchasePrice ?? it.purchasePrice,
                                                                    mrp: se.mrp ?? it.mrp ?? it.purchasePrice,
                                                                    hsnSacCode: se.hsnCode || it.hsnCode || "",
                                                                    itemType: se.suggestedItemType || (businessTypeData?.features?.sellTradeItems ? "TRADE" : "STOCK"),
                                                                    taxPercent: it.taxPercent ?? (shopTaxes.find((t) => t.isActive !== false)?.percentage ?? shopTaxes[0]?.percentage ?? 0)
                                                                });
                                                                setIsProductModalOpen(true);
                                                            }}
                                                            className="text-[10px] font-black text-indigo-600 hover:underline ml-1"
                                                        >
                                                            + CREATE
                                                        </button>
                                                    )}
                                                </div>
                                            </td>

                                            <td className="py-3 px-2">
                                                <div className="relative group/qty w-full">
                                                    <input
                                                        type="number"
                                                        value={it.quantity}
                                                        onWheel={e => e.target.blur()}
                                                        onChange={e => handleItemChange(idx, 'quantity', e.target.value)}
                                                        onBlur={e => {
                                                            const val = parseFloat(e.target.value);
                                                            if (e.target.value === "" || isNaN(val) || val <= 0) {
                                                                handleItemChange(idx, 'quantity', 1);
                                                            }
                                                        }}
                                                        className={`w-full p-2 rounded-xl font-black text-indigo-600 border border-transparent focus:border-indigo-500 outline-none text-center transition-all ${theme.inputBg} text-sm shadow-sm`}
                                                    />
                                                </div>
                                            </td>
                                             <td className="py-3 px-2">
                                                 <div className="flex flex-col gap-1.5">
                                                     {it.secondaryUnitId && it.secondaryUnitName && it.secondaryUnitName !== it.primaryUnitName ? (
                                                         <div className={`flex rounded-xl border ${theme.borderLight} overflow-hidden font-black text-xs shadow-sm bg-white dark:bg-gray-800`}>
                                                             <button
                                                                 type="button"
                                                                 onClick={() => handleItemChange(idx, "selectedUnit", "PRIMARY")}
                                                                 className={`flex-1 px-2.5 py-1.5 transition-all text-center ${it.selectedUnit !== "SECONDARY" ? "bg-indigo-600 text-white shadow-sm" : `${theme.textMuted} hover:bg-indigo-50 dark:hover:bg-indigo-900/20`}`}
                                                             >
                                                                 {it.primaryUnitName || "Primary"}
                                                             </button>
                                                             <button
                                                                 type="button"
                                                                 onClick={() => handleItemChange(idx, "selectedUnit", "SECONDARY")}
                                                                 className={`flex-1 px-2.5 py-1.5 border-l ${theme.borderLight} transition-all text-center ${it.selectedUnit === "SECONDARY" ? "bg-indigo-600 text-white shadow-sm" : `${theme.textMuted} hover:bg-indigo-50 dark:hover:bg-indigo-900/20`}`}
                                                             >
                                                                 {it.secondaryUnitName || "Sec"}
                                                             </button>
                                                         </div>
                                                     ) : (
                                                         <div className="px-3 py-1.5 rounded-xl font-black text-xs text-center bg-indigo-600 text-white shadow-sm">
                                                             {it.primaryUnitName || it.unitName || "Primary"}
                                                         </div>
                                                     )}
                                                     {it.secondaryUnitId && it.selectedUnit === "SECONDARY" && it.conversionFactor > 1 && (
                                                         <div className={`text-[8px] font-black text-indigo-500/80 text-center uppercase tracking-tight flex items-center justify-center gap-1 bg-indigo-50/50 dark:bg-indigo-900/20 py-0.5 rounded-md`}>
                                                             <Layers size={8} /> 1 {it.primaryUnitName || "Pri"} = {it.conversionFactor} {it.secondaryUnitName || "Sec"}
                                                         </div>
                                                     )}
                                                 </div>
                                             </td>
                                            <td className="py-3 px-2">
                                                <input
                                                    type="number"
                                                    value={it.purchasePrice}
                                                    onWheel={e => e.target.blur()}
                                                    onChange={e => handleItemChange(idx, 'purchasePrice', e.target.value)}
                                                    onBlur={e => {
                                                        const val = parseFloat(e.target.value);
                                                        if (e.target.value === "" || isNaN(val) || val < 0) {
                                                            handleItemChange(idx, 'purchasePrice', 0);
                                                        }
                                                    }}
                                                    className={`w-full p-2 rounded-xl font-black border border-transparent focus:border-indigo-500 outline-none transition-all text-center ${theme.inputBg} ${theme.textPrimary} text-sm shadow-sm`}
                                                />
                                            </td>
                                            <td className="py-3 px-2">
                                                <input
                                                    type="number"
                                                    value={it.sellingPrice}
                                                    onWheel={e => e.target.blur()}
                                                    onChange={e => handleItemChange(idx, 'sellingPrice', e.target.value)}
                                                    onBlur={e => {
                                                        const val = parseFloat(e.target.value);
                                                        if (e.target.value === "" || isNaN(val) || val < 0) {
                                                            handleItemChange(idx, 'sellingPrice', 0);
                                                        }
                                                    }}
                                                    className={`w-full p-2 rounded-xl font-black border border-transparent focus:border-emerald-500 outline-none transition-all text-center ${theme.inputBg} ${theme.textPrimary} text-sm shadow-sm`}
                                                />
                                            </td>
                                            <td className="py-3 px-2">
                                                <input
                                                    type="number"
                                                    value={it.mrp}
                                                    onWheel={e => e.target.blur()}
                                                    onChange={e => handleItemChange(idx, 'mrp', e.target.value)}
                                                    onBlur={e => {
                                                        const val = parseFloat(e.target.value);
                                                        if (e.target.value === "" || isNaN(val) || val < 0) {
                                                            handleItemChange(idx, 'mrp', 0);
                                                        }
                                                    }}
                                                    className={`w-full p-2 rounded-xl font-black border border-transparent focus:border-blue-500 outline-none transition-all text-center ${theme.inputBg} ${theme.textPrimary} text-sm shadow-sm`}
                                                />
                                            </td>
                                            <td className="py-3 px-2">
                                                <div className={`flex flex-col text-xs font-black p-1.5 rounded-xl text-center bg-opacity-10 ${((it.sellingPrice || 0) - (it.purchasePrice || 0)) >= 0 ? 'text-green-500 bg-green-500' : 'text-red-500 bg-red-500'}`}>
                                                    <span>{formatCurrency((it.sellingPrice || 0) - (it.purchasePrice || 0))}</span>
                                                    <span className="opacity-70 text-[9px]">
                                                        {it.sellingPrice > 0
                                                            ? `${(((it.sellingPrice - it.purchasePrice) / it.sellingPrice) * 100).toFixed(1)}%`
                                                            : '0%'}
                                                    </span>
                                                </div>
                                            </td>
                                            <td className="py-3 px-2">
                                                {(!it.batchTracking && !it.expiryTracking) ? (
                                                    <div className="flex justify-center items-center h-full text-gray-400 font-bold opacity-40 text-xs">—</div>
                                                ) : (
                                                    <div className="flex flex-col gap-1 w-full">
                                                        {it.batchTracking && (
                                                            <input
                                                                placeholder="Batch No"
                                                                value={it.batchNo || ""}
                                                                onChange={e => handleItemChange(idx, 'batchNo', e.target.value)}
                                                                className={`w-full p-1.5 text-xs rounded-lg border-transparent focus:border-indigo-400 uppercase font-bold outline-none border ${theme.inputBg} ${theme.textPrimary}`}
                                                            />
                                                        )}
                                                        {it.expiryTracking && (
                                                            <DatePicker
                                                                value={it.expiryDate}
                                                                onChange={val => handleItemChange(idx, 'expiryDate', val)}
                                                                className={`w-full py-1.5 text-xs rounded-lg border-transparent focus-within:border-indigo-400 uppercase font-bold outline-none border ${theme.inputBg} ${theme.textPrimary}`}
                                                                placeholder="Expiry"
                                                            />
                                                        )}
                                                    </div>
                                                )}
                                            </td>
                                            <td className="py-3 px-2">
                                                <div className="space-y-1.5">
                                                    <input
                                                        placeholder="Barcode"
                                                        value={it.existingBarcode || ""}
                                                        onChange={e => handleItemChange(idx, 'existingBarcode', e.target.value)}
                                                        className={`w-full p-1.5 text-xs rounded-lg border-transparent focus:border-indigo-200 outline-none border ${theme.inputBg} ${theme.textPrimary}`}
                                                    />
                                                    <div className="flex items-center justify-between gap-1">
                                                        <label className="flex items-center gap-1 text-[10px] font-bold text-gray-500">
                                                            <input
                                                                type="checkbox"
                                                                checked={!!it.hasIndividualBarcode}
                                                                onChange={e => handleItemChange(idx, 'hasIndividualBarcode', e.target.checked)}
                                                                className="rounded accent-indigo-600 h-3 w-3"
                                                            />
                                                            Per-unit
                                                        </label>
                                                        <button
                                                            type="button"
                                                            onClick={() => handlePrintBarcode(it)}
                                                            className="px-2 py-1 text-[10px] font-black rounded-md bg-indigo-50 text-indigo-600 hover:bg-indigo-100 transition-colors"
                                                        >
                                                            Print
                                                        </button>
                                                    </div>
                                                </div>
                                            </td>
                                             <td className="py-3 px-2">
                                                 {/* Tax Type Selector */}
                                                 <CommonSelect
                                                     options={[
                                                         { label: "Select...", value: "" },
                                                         { label: "Inclusive", value: "INCLUSIVE" },
                                                         { label: "Exclusive", value: "EXCLUSIVE" }
                                                     ]}
                                                     value={it.taxType || (it.isExclusiveTax ? "EXCLUSIVE" : "INCLUSIVE")}
                                                     onChange={(val) => {
                                                         const matchingTax = shopTaxes.find(t => String(t._id || t.id) === String(it.taxId)) ||
                                                             shopTaxes.find(t => (t.taxType || "INCLUSIVE").toUpperCase() === val && Number(t.percentage) === Number(it.taxPercent || 0)) ||
                                                             shopTaxes.find(t => Number(t.percentage) === Number(it.taxPercent || 0));
                                                         handleItemChange(idx, {
                                                             taxType: val,
                                                             taxId: matchingTax ? String(matchingTax._id || matchingTax.id) : (it.taxId || null),
                                                             taxPercent: matchingTax ? Number(matchingTax.percentage) : (it.taxPercent || 0),
                                                             isExclusiveTax: val === "EXCLUSIVE"
                                                         });
                                                     }}
                                                     className="w-full text-xs font-black mb-1"
                                                 />
                                                 
                                                 {/* Tax Percentage Selector */}
                                                 <CommonSelect
                                                     options={[
                                                         { label: "0%", value: "0" },
                                                         ...shopTaxes.map(t => ({
                                                             label: `${t.name} (${t.percentage}%)`,
                                                             value: String(t._id || t.id)
                                                         }))
                                                     ]}
                                                     value={
                                                         it.taxId
                                                             ? String(it.taxId)
                                                             : (it.taxPercent
                                                                 ? String(shopTaxes.find(t => Number(t.percentage) === Number(it.taxPercent))?._id || shopTaxes.find(t => Number(t.percentage) === Number(it.taxPercent))?.id || "0")
                                                                 : "0")
                                                     }
                                                     onChange={(val) => {
                                                         if (val === "0" || val === 0) {
                                                             handleItemChange(idx, { taxId: null, taxPercent: 0, taxAmount: 0 });
                                                         } else {
                                                             const selectedTax = shopTaxes.find(t => String(t._id || t.id) === String(val));
                                                             if (selectedTax) {
                                                                 handleItemChange(idx, {
                                                                     taxId: String(selectedTax._id || selectedTax.id),
                                                                     taxPercent: Number(selectedTax.percentage)
                                                                 });
                                                             }
                                                         }
                                                     }}
                                                     className="w-full text-xs font-black"
                                                 />
                                             </td>
                                            <td className="py-3 px-2 text-right font-black text-sm">
                                                {(() => {
                                                    const taxObj = it.taxId ? shopTaxes.find(t => t._id === it.taxId) : shopTaxes.find(t => t.percentage === Number(it.taxPercent || 0));
                                                    const isExclusive = taxObj ? taxObj.taxType === 'EXCLUSIVE' : false;
                                                    return formatCurrency(isExclusive ? (it.quantity * it.purchasePrice) + (it.taxAmount || 0) : (it.quantity * it.purchasePrice));
                                                })()}
                                            </td>
                                            <td className="py-3 px-2 text-right">
                                                <button
                                                    type="button"
                                                    onClick={() => handleRemoveItem(idx)}
                                                    className="p-1.5 text-red-300 hover:text-red-500 hover:bg-red-50 rounded-xl transition-all"
                                                >
                                                    <Trash2 size={16} />
                                                </button>
                                            </td>
                                        </tr>
                                    ))}
                                    {formData.items.length === 0 && (
                                        <tr>
                                            <td colSpan="13" className={`py-12 text-center font-bold uppercase tracking-widest text-xs italic ${theme.textMuted}`}>
                                                Your invoice is empty. Add items from the search above.
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>

                        {/* ── Mobile/Tablet cards: visible below lg ── */}
                        <div className="block lg:hidden">
                            {formData.items.length === 0 ? (
                                <div className={`py-12 text-center font-bold uppercase tracking-widest text-xs italic ${theme.textMuted}`}>
                                    Your invoice is empty. Add items from the search above.
                                </div>
                            ) : (
                                <div className={`divide-y ${theme.borderLight.replace('border-', 'divide-')}`}>
                                    {formData.items.map((it, idx) => (
                                        <div key={it.itemId} className="py-4 space-y-4">
                                            {/* Header: name + delete */}
                                            <div className="flex items-start justify-between gap-2">
                                                <div className="min-w-0 flex items-start gap-3">
                                                    <span className={`shrink-0 w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-black ${theme.mode === 'dark' ? 'bg-indigo-900/60 text-indigo-400' : 'bg-indigo-50 text-indigo-600'}`}>
                                                        {idx + 1}
                                                    </span>
                                                    <div>
                                                        <div className="flex items-center gap-2 flex-wrap">
                                                            <span className={`font-black text-base leading-tight ${theme.textHeading}`}>{it.name}</span>
                                                            {it.isNew && <span className="text-[9px] font-black bg-orange-500 text-white px-2 py-0.5 rounded-full animate-pulse">NEW</span>}
                                                        </div>
                                                        <div className={`text-[10px] font-bold mt-0.5 ${theme.textSecondary}`}>{it.itemCode}</div>
                                                        {it.isNew && (
                                                            <button type="button" onClick={() => {
                                                                const se = it.scanExtracted || {};
                                                                setProductPrefillData({ name: se.displayName || it.name, purchasePrice: se.purchasePrice ?? it.purchasePrice, mrp: se.mrp ?? it.mrp, hsnSacCode: se.hsnCode || "", itemType: se.suggestedItemType || "STOCK", taxPercent: it.taxPercent ?? 0 });
                                                                setIsProductModalOpen(true);
                                                            }} className="text-[9px] font-black text-indigo-600 mt-1 block">+ CREATE PRODUCT</button>
                                                        )}
                                                    </div>
                                                </div>
                                                <button type="button" onClick={() => handleRemoveItem(idx)} className="p-2 text-red-300 hover:text-red-500 hover:bg-red-50 rounded-xl transition-all shrink-0">
                                                    <Trash2 size={16} />
                                                </button>
                                            </div>

                                            {/* Qty + Unit */}
                                            <div className="grid grid-cols-2 gap-3">
                                                <div>
                                                    <label className={`text-[9px] font-black uppercase tracking-widest block mb-1 ${theme.textMuted}`}>Qty</label>
                                                    <input
                                                        type="number"
                                                        value={it.quantity}
                                                        onChange={e => handleItemChange(idx, 'quantity', e.target.value)}
                                                        onBlur={e => {
                                                            const val = parseFloat(e.target.value);
                                                            if (e.target.value === "" || isNaN(val) || val <= 0) {
                                                                handleItemChange(idx, 'quantity', 1);
                                                            }
                                                        }}
                                                        className={`w-full p-3 rounded-2xl font-black text-indigo-600 border-2 border-transparent focus:border-indigo-500 outline-none text-center ${theme.inputBg} text-sm`}
                                                    />
                                                </div>
                                                 <div>
                                                     <label className={`text-[9px] font-black uppercase tracking-widest block mb-1 ${theme.textMuted}`}>Unit</label>
                                                     {it.secondaryUnitId && it.secondaryUnitName && it.secondaryUnitName !== it.primaryUnitName ? (
                                                         <div className={`flex rounded-2xl border-2 ${theme.borderLight} overflow-hidden font-black text-[10px] h-[46px]`}>
                                                             <button type="button" onClick={() => handleItemChange(idx, "selectedUnit", "PRIMARY")} className={`flex-1 px-2 py-2 transition-all text-center ${it.selectedUnit !== "SECONDARY" ? "bg-indigo-600 text-white" : theme.textMuted}`}>{it.primaryUnitName || "Pri"}</button>
                                                             <button type="button" onClick={() => handleItemChange(idx, "selectedUnit", "SECONDARY")} className={`flex-1 px-2 py-2 border-l-2 ${theme.borderLight} transition-all text-center ${it.selectedUnit === "SECONDARY" ? "bg-indigo-600 text-white" : theme.textMuted}`}>{it.secondaryUnitName || "Sec"}</button>
                                                         </div>
                                                     ) : (
                                                         <div className="px-3 py-2 rounded-2xl font-black text-xs text-center bg-indigo-600 text-white shadow-sm">
                                                             {it.primaryUnitName || it.unitName || "Primary"}
                                                         </div>
                                                     )}
                                                 </div>
                                             </div>

                                            {/* Prices */}
                                            <div className="grid grid-cols-3 gap-2">
                                                <div>
                                                    <label className={`text-[9px] font-black uppercase tracking-widest block mb-1 ${theme.textMuted}`}>Buy Price</label>
                                                    <input
                                                        type="number"
                                                        value={it.purchasePrice}
                                                        onChange={e => handleItemChange(idx, 'purchasePrice', e.target.value)}
                                                        onBlur={e => {
                                                            const val = parseFloat(e.target.value);
                                                            if (e.target.value === "" || isNaN(val) || val < 0) {
                                                                handleItemChange(idx, 'purchasePrice', 0);
                                                            }
                                                        }}
                                                        className={`w-full p-2.5 rounded-xl font-black border-2 border-transparent focus:border-indigo-500 outline-none text-center ${theme.inputBg} ${theme.textPrimary} text-sm`}
                                                    />
                                                </div>
                                                <div>
                                                    <label className={`text-[9px] font-black uppercase tracking-widest block mb-1 ${theme.textMuted}`}>Sell Price</label>
                                                    <input
                                                        type="number"
                                                        value={it.sellingPrice}
                                                        onChange={e => handleItemChange(idx, 'sellingPrice', e.target.value)}
                                                        onBlur={e => {
                                                            const val = parseFloat(e.target.value);
                                                            if (e.target.value === "" || isNaN(val) || val < 0) {
                                                                handleItemChange(idx, 'sellingPrice', 0);
                                                            }
                                                        }}
                                                        className={`w-full p-2.5 rounded-xl font-black border-2 border-transparent focus:border-emerald-500 outline-none text-center ${theme.inputBg} ${theme.textPrimary} text-sm`}
                                                    />
                                                </div>
                                                <div>
                                                    <label className={`text-[9px] font-black uppercase tracking-widest block mb-1 ${theme.textMuted}`}>MRP</label>
                                                    <input
                                                        type="number"
                                                        value={it.mrp}
                                                        onChange={e => handleItemChange(idx, 'mrp', e.target.value)}
                                                        onBlur={e => {
                                                            const val = parseFloat(e.target.value);
                                                            if (e.target.value === "" || isNaN(val) || val < 0) {
                                                                handleItemChange(idx, 'mrp', 0);
                                                            }
                                                        }}
                                                        className={`w-full p-2.5 rounded-xl font-black border-2 border-transparent focus:border-blue-500 outline-none text-center ${theme.inputBg} ${theme.textPrimary} text-sm`}
                                                    />
                                                </div>
                                            </div>

                                            {/* Tax + Total */}
                                            <div className="grid grid-cols-2 gap-3 items-end">
                                                <div className="space-y-2">
                                                    <label className={`text-[9px] font-black uppercase tracking-widest block mb-1 ${theme.textMuted}`}>Tax Type</label>
                                                     <CommonSelect
                                                         options={[
                                                             { label: "Select...", value: "" },
                                                             { label: "Inclusive", value: "INCLUSIVE" },
                                                             { label: "Exclusive", value: "EXCLUSIVE" }
                                                         ]}
                                                         value={it.taxType || (it.isExclusiveTax ? "EXCLUSIVE" : "INCLUSIVE")}
                                                         onChange={(val) => {
                                                             handleItemChange(idx, {
                                                                 taxType: val,
                                                                 isExclusiveTax: val === "EXCLUSIVE"
                                                             });
                                                         }}
                                                         className="w-full text-[11px] font-black"
                                                     />
                                                     
                                                     <label className={`text-[9px] font-black uppercase tracking-widest block mb-1 ${theme.textMuted}`}>Tax %</label>
                                                     <CommonSelect
                                                         options={[
                                                             { label: "0%", value: "0" },
                                                             ...shopTaxes.map(t => ({
                                                                 label: `${t.name} (${t.percentage}%)`,
                                                                 value: String(t._id || t.id)
                                                             }))
                                                         ]}
                                                         value={
                                                             it.taxId
                                                                 ? String(it.taxId)
                                                                 : (it.taxPercent
                                                                     ? String(shopTaxes.find(t => Number(t.percentage) === Number(it.taxPercent))?._id || shopTaxes.find(t => Number(t.percentage) === Number(it.taxPercent))?.id || "0")
                                                                     : "0")
                                                         }
                                                         onChange={(val) => {
                                                             if (val === "0" || val === 0) {
                                                                 handleItemChange(idx, { taxId: null, taxPercent: 0, taxAmount: 0 });
                                                             } else {
                                                                 const selectedTax = shopTaxes.find(t => String(t._id || t.id) === String(val));
                                                                 if (selectedTax) {
                                                                     handleItemChange(idx, {
                                                                         taxId: String(selectedTax._id || selectedTax.id),
                                                                         taxPercent: Number(selectedTax.percentage)
                                                                     });
                                                                 }
                                                             }
                                                         }}
                                                         className="w-full text-[11px] font-black"
                                                     />
                                                </div>
                                                <div className={`p-3 rounded-2xl text-right ${theme.inputBg}`}>
                                                    <div className={`text-[9px] font-black uppercase tracking-widest ${theme.textMuted}`}>Total</div>
                                                    <div className={`font-black text-base ${theme.textHeading}`}>
                                                        {(() => { const taxObj = it.taxId ? shopTaxes.find(t => t._id === it.taxId) : shopTaxes.find(t => t.percentage === Number(it.taxPercent || 0)); const isExc = taxObj ? taxObj.taxType === 'EXCLUSIVE' : false; return formatCurrency(isExc ? (it.quantity * it.purchasePrice) + (it.taxAmount || 0) : (it.quantity * it.purchasePrice)); })()}
                                                    </div>
                                                </div>
                                            </div>

                                            {/* Batch / Expiry */}
                                            {(it.batchTracking || it.expiryTracking) && (
                                                <div className="grid grid-cols-2 gap-3">
                                                    {it.batchTracking && (
                                                        <div>
                                                            <label className="text-[9px] font-black uppercase tracking-widest block mb-1 text-indigo-400">Batch No <span className="text-red-500">*</span></label>
                                                            <input placeholder="BATCH-001" value={it.batchNo || ""} onChange={e => handleItemChange(idx, 'batchNo', e.target.value)} className={`w-full p-2.5 text-[11px] rounded-xl border-transparent focus:border-indigo-400 uppercase font-bold outline-none border ${theme.inputBg} ${theme.textPrimary}`} />
                                                        </div>
                                                    )}
                                                    {it.expiryTracking && (
                                                        <div>
                                                            <label className="text-[9px] font-black uppercase tracking-widest block mb-1 text-pink-400">Expiry <span className="text-red-500">*</span></label>
                                                            <DatePicker value={it.expiryDate} onChange={val => handleItemChange(idx, 'expiryDate', val)} className={`w-full py-2.5 text-[11px] rounded-xl border-transparent focus-within:border-indigo-400 uppercase font-bold outline-none border ${theme.inputBg} ${theme.textPrimary}`} placeholder="DD/MM/YYYY" />
                                                        </div>
                                                    )}
                                                </div>
                                            )}

                                            {/* Barcode */}
                                            <div>
                                                <label className={`text-[9px] font-black uppercase tracking-widest block mb-1 ${theme.textMuted}`}>Barcode</label>
                                                <div className="flex gap-2">
                                                    <input placeholder="Scan / enter barcode" value={it.existingBarcode || ""} onChange={e => handleItemChange(idx, 'existingBarcode', e.target.value)} className={`flex-1 p-2.5 text-[11px] rounded-xl border-transparent focus:border-indigo-200 outline-none border ${theme.inputBg} ${theme.textPrimary}`} />
                                                    <button type="button" onClick={() => handlePrintBarcode(it)} className="px-3 py-2 text-[10px] font-black rounded-xl bg-indigo-50 text-indigo-600 hover:bg-indigo-100 transition-colors shrink-0">Print</button>
                                                </div>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>

                    {/* section: Footer Totals & Save */}
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 md:gap-8">
                        {/* Notes & Payment Area */}
                        <div className={`${theme.surfaceBg} rounded-2xl md:rounded-[40px] shadow-md md:shadow-2xl p-4 md:p-8 border ${theme.borderLight} space-y-6`}>
                            <div>
                                <label className={`text-[10px] font-black uppercase tracking-widest px-1 block mb-3 ${theme.textMuted}`}>Optional Notes</label>
                                <textarea
                                    value={formData.notes}
                                    onChange={e => setFormData({ ...formData, notes: e.target.value })}
                                    placeholder="Any additional information about this purchase..."
                                    className={`w-full min-h-[120px] p-4 md:p-6 rounded-2xl border-2 border-transparent focus:border-indigo-500 outline-none transition-all font-bold resize-none ${theme.inputBg} ${theme.textPrimary}`}
                                />
                            </div>

                            {/* Payment Details & Marking Section */}
                            <div className={`p-5 rounded-3xl border ${theme.borderLight} ${theme.mode === 'dark' ? 'bg-gray-800/40' : 'bg-gray-50/70'} space-y-4`}>
                                <div className="flex items-center justify-between">
                                    <div className="flex items-center gap-2">
                                        <CreditCard size={18} className="text-emerald-500" />
                                        <span className={`text-[11px] font-black uppercase tracking-wider ${theme.textHeading}`}>Payment Details</span>
                                    </div>
                                    {/* Payment Status Pill */}
                                    {(() => {
                                        const paid = Number(formData.paidAmount || 0);
                                        const grand = Number(formData.grandTotal || 0);
                                        if (grand > 0 && paid >= grand) {
                                            return (
                                                <span className="px-3 py-1 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400 border border-emerald-300 dark:border-emerald-800 uppercase tracking-wider">
                                                    FULLY PAID
                                                </span>
                                            );
                                        } else if (paid > 0) {
                                            return (
                                                <span className="px-3 py-1 rounded-full text-[10px] font-black bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-400 border border-blue-300 dark:border-blue-800 uppercase tracking-wider">
                                                    PARTIAL
                                                </span>
                                            );
                                        } else {
                                            return (
                                                <span className="px-3 py-1 rounded-full text-[10px] font-black bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400 border border-amber-300 dark:border-amber-800 uppercase tracking-wider">
                                                    UNPAID / CREDIT
                                                </span>
                                            );
                                        }
                                    })()}
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    {/* Amount Paying */}
                                    <div className="space-y-1.5">
                                        <div className="flex justify-between items-center px-1">
                                            <label className="text-[9px] font-black uppercase tracking-widest text-gray-400">Amount Paying</label>
                                            <button
                                                type="button"
                                                onClick={() => setFormData(prev => ({
                                                    ...prev,
                                                    paidAmount: prev.grandTotal,
                                                    balanceAmount: 0
                                                }))}
                                                className="text-[9px] font-black text-emerald-600 dark:text-emerald-400 hover:underline uppercase"
                                            >
                                                Pay Full
                                            </button>
                                        </div>
                                        <input
                                            type="number"
                                            min="0"
                                            step="any"
                                            value={formData.paidAmount}
                                            onFocus={e => e.target.select()}
                                            onWheel={e => e.target.blur()}
                                            onChange={e => {
                                                const raw = e.target.value;
                                                setFormData(prev => {
                                                    if (raw === "") {
                                                        return {
                                                            ...prev,
                                                            paidAmount: "",
                                                            balanceAmount: prev.grandTotal
                                                        };
                                                    }
                                                    const val = parseFloat(raw);
                                                    const numVal = isNaN(val) ? "" : val;
                                                    return {
                                                        ...prev,
                                                        paidAmount: numVal,
                                                        balanceAmount: Math.max(0, parseFloat((prev.grandTotal - (isNaN(val) ? 0 : val)).toFixed(4)))
                                                    };
                                                });
                                            }}
                                            onBlur={e => {
                                                if (formData.paidAmount === "" || isNaN(formData.paidAmount)) {
                                                    setFormData(prev => ({
                                                        ...prev,
                                                        paidAmount: 0,
                                                        balanceAmount: prev.grandTotal
                                                    }));
                                                }
                                            }}
                                            className={`w-full p-3 rounded-2xl border ${theme.inputBorder} ${theme.inputBg} ${theme.textPrimary} font-black text-base outline-none focus:border-emerald-500`}
                                        />
                                    </div>

                                    {/* Payment Method Selector using CommonSelect */}
                                    <div className="space-y-1.5">
                                        <label className="text-[9px] font-black uppercase tracking-widest text-gray-400 pl-1">Method</label>
                                        <CommonSelect
                                            options={[
                                                { label: "Cash", value: "CASH" },
                                                { label: "Bank Transfer", value: "BANK_TRANSFER" },
                                                { label: "Cheque", value: "CHEQUE" },
                                                { label: "UPI", value: "UPI" },
                                                { label: "Card", value: "CARD" }
                                            ]}
                                            value={formData.paymentMethod || "CASH"}
                                            onChange={val => setFormData(prev => ({ ...prev, paymentMethod: val }))}
                                            placeholder="Select Method"
                                            triggerClassName={`w-full p-3 rounded-2xl border ${theme.inputBorder} ${theme.inputBg} ${theme.textPrimary} text-xs font-bold`}
                                        />
                                    </div>
                                </div>

                                {/* Ref / Txn No. */}
                                <div className="space-y-1.5">
                                    <label className="text-[9px] font-black uppercase tracking-widest text-gray-400 pl-1">Ref / Txn No. (Optional)</label>
                                    <input
                                        type="text"
                                        placeholder="Ref / Txn No..."
                                        value={formData.paymentReference || ""}
                                        onChange={e => setFormData(prev => ({ ...prev, paymentReference: e.target.value }))}
                                        className={`w-full p-3 rounded-2xl border ${theme.inputBorder} ${theme.inputBg} ${theme.textPrimary} text-xs font-bold outline-none focus:border-emerald-500`}
                                    />
                                </div>

                                {/* Remaining Balance Summary */}
                                <div className="flex justify-between items-center pt-2 border-t border-gray-200 dark:border-gray-700/60 text-xs px-1">
                                    <span className={`font-bold text-[10px] uppercase tracking-wider ${theme.textMuted}`}>Remaining Balance</span>
                                    <span className={`font-black text-sm ${formData.balanceAmount > 0 ? "text-amber-600 dark:text-amber-400" : "text-emerald-600 dark:text-emerald-400"}`}>
                                        {formatCurrency ? formatCurrency(formData.balanceAmount || 0) : (formData.balanceAmount || 0).toFixed(2)}
                                    </span>
                                </div>
                            </div>

                            {/* --- Audit Note for Edits --- */}
                            {isEditing && (
                                <div className={`p-6 rounded-[32px] border-2 border-dashed ${theme.mode === 'dark' ? 'bg-amber-500/5 border-amber-500/20' : 'bg-amber-50 border-amber-200'} space-y-4`}>
                                    <div className="flex items-center gap-3">
                                        <div className={`p-2 rounded-xl ${theme.mode === 'dark' ? 'bg-amber-500/20 text-amber-500' : 'bg-amber-500 text-white'}`}>
                                            <Info size={18} />
                                        </div>
                                        <div>
                                            <label className={`text-[10px] font-black uppercase tracking-widest block ${theme.mode === 'dark' ? 'text-amber-400' : 'text-amber-600'}`}>Edit Reason (Internal Audit)</label>
                                            <p className={`text-[9px] font-bold ${theme.mode === 'dark' ? 'text-amber-500/60' : 'text-amber-600/60'}`}>Mandatory for tracking changes to confirmed stock</p>
                                        </div>
                                    </div>
                                    <textarea
                                        required
                                        value={editNote}
                                        onChange={e => setEditNote(e.target.value)}
                                        placeholder="e.g. Corrected item quantity, price adjustment, or wrong supplier selected..."
                                        className={`w-full min-h-[100px] p-4 rounded-2xl border-2 border-transparent focus:border-amber-500 outline-none transition-all font-bold resize-none ${theme.mode === 'dark' ? 'bg-black/20 text-white' : 'bg-white text-gray-800 shadow-sm'}`}
                                    />
                                </div>
                            )}
                        </div>

                        {/* Summary Column */}
                        <div className={`${theme.surfaceBg} rounded-2xl md:rounded-[40px] shadow-md md:shadow-2xl p-4 md:p-8 border ${theme.borderLight} space-y-4`}>
                            <div className="flex justify-between items-center gap-4 px-2">
                                <span className={`font-bold uppercase text-[10px] tracking-widest shrink-0 ${theme.textMuted}`}>Subtotal</span>
                                <span className={`font-black ${theme.textHeading}`}>{formatCurrency ? formatCurrency(formData.subtotal) : formData.subtotal.toFixed(2)}</span>
                            </div>
                            <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-1.5 sm:gap-4 px-2">
                                <span className="text-gray-400 font-bold uppercase text-[10px] tracking-widest">Tax Total (+)</span>
                                <input
                                    type="number"
                                    step="0.0001"
                                    value={formData.taxTotal}
                                    onFocus={e => e.target.select()}
                                    onWheel={e => e.target.blur()}
                                    onChange={e => {
                                        const raw = e.target.value;
                                        if (raw === "") {
                                            setFormData(prev => ({ ...prev, taxTotal: "" }));
                                            return;
                                        }
                                        const val = parseFloat(raw);
                                        setFormData(prev => ({ ...prev, taxTotal: isNaN(val) ? "" : val }));
                                    }}
                                    onBlur={e => {
                                        if (formData.taxTotal === "" || isNaN(formData.taxTotal)) {
                                            setFormData(prev => ({ ...prev, taxTotal: 0 }));
                                        }
                                    }}
                                    className={`text-right font-black ${theme.mode === 'dark' ? 'text-gray-200 bg-gray-800' : 'text-gray-800 bg-gray-50'} w-full sm:w-28 p-2.5 rounded-xl outline-none border ${theme.borderLight}`}
                                />
                            </div>
                            <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-1.5 sm:gap-4 px-2">
                                <span className="text-gray-400 font-bold uppercase text-[10px] tracking-widest">Additional Charges (+)</span>
                                <input
                                    type="number"
                                    value={formData.otherCharges}
                                    onFocus={e => e.target.select()}
                                    onWheel={e => e.target.blur()}
                                    onChange={e => {
                                        const raw = e.target.value;
                                        if (raw === "") {
                                            setFormData(prev => ({ ...prev, otherCharges: "" }));
                                            return;
                                        }
                                        const val = parseFloat(raw);
                                        setFormData(prev => ({ ...prev, otherCharges: isNaN(val) ? "" : val }));
                                    }}
                                    onBlur={e => {
                                        if (formData.otherCharges === "" || isNaN(formData.otherCharges)) {
                                            setFormData(prev => ({ ...prev, otherCharges: 0 }));
                                        }
                                    }}
                                    className={`text-right font-black ${theme.mode === 'dark' ? 'text-gray-200 bg-gray-800' : 'text-gray-800 bg-gray-50'} w-full sm:w-28 p-2.5 rounded-xl outline-none border ${theme.borderLight}`}
                                />
                            </div>
                            <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-1.5 sm:gap-4 px-2 border-b border-gray-100 dark:border-gray-700 pb-4">
                                <span className="text-gray-400 font-bold uppercase text-[10px] tracking-widest">Discount (-)</span>
                                <input
                                    type="number"
                                    min="0"
                                    value={formData.discountTotal}
                                    onFocus={e => e.target.select()}
                                    onWheel={e => e.target.blur()}
                                    onChange={e => {
                                        const raw = e.target.value;
                                        if (raw === "") {
                                            setFormData(prev => ({ ...prev, discountTotal: "" }));
                                            return;
                                        }
                                        const val = parseFloat(raw);
                                        setFormData(prev => ({ ...prev, discountTotal: isNaN(val) ? "" : Math.max(0, val) }));
                                    }}
                                    onBlur={e => {
                                        if (formData.discountTotal === "" || isNaN(formData.discountTotal)) {
                                            setFormData(prev => ({ ...prev, discountTotal: 0 }));
                                        }
                                    }}
                                    className={`text-right font-black ${theme.mode === 'dark' ? 'text-indigo-400 bg-indigo-900/40' : 'text-indigo-600 bg-indigo-50'} w-full sm:w-28 p-2.5 rounded-xl outline-none border ${theme.mode === 'dark' ? 'border-indigo-800' : 'border-indigo-100'}`}
                                />
                            </div>

                            {/* Round Off Toggle */}
                            <div className="flex justify-between items-center px-2 py-1">
                                <label className={`flex items-center gap-2 cursor-pointer select-none text-xs font-bold ${theme.textMuted}`}>
                                    <input
                                        type="checkbox"
                                        checked={isAutoRoundOff}
                                        onChange={e => setIsAutoRoundOff(e.target.checked)}
                                        className="w-4 h-4 text-indigo-600 rounded border-gray-300 focus:ring-indigo-500 cursor-pointer"
                                    />
                                    <span>ROUND OFF</span>
                                </label>
                                <span className={`font-black text-xs ${formData.roundOff !== 0 ? (formData.roundOff > 0 ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400") : theme.textMuted}`}>
                                    {isAutoRoundOff && formData.roundOff !== 0
                                        ? `${formData.roundOff > 0 ? '+' : ''}${formatCurrency ? formatCurrency(formData.roundOff) : formData.roundOff.toFixed(2)}`
                                        : (isAutoRoundOff ? '₹0.00' : 'Off')}
                                </span>
                            </div>

                            <div className="flex justify-between items-center bg-gray-900 rounded-3xl p-5 md:p-6 text-white shadow-2xl">
                                <div className="space-y-1 min-w-0">
                                    <div className="text-[10px] font-black uppercase tracking-widest opacity-50">Grand Total</div>
                                    <div className="text-2xl md:text-3xl font-black truncate">{formatCurrency ? formatCurrency(formData.grandTotal) : formData.grandTotal.toFixed(2)}</div>
                                </div>
                                <Calculator size={28} className="opacity-20 shrink-0 ml-2" />
                            </div>

                            <div className="flex flex-col sm:flex-row gap-3 pt-1">
                                <button
                                    type="button"
                                    onClick={(e) => handleSubmit(e, true)}
                                    disabled={loading}
                                    className={`w-full sm:flex-1 py-4 rounded-3xl font-black transition-all flex items-center justify-center gap-2 shadow-xl border-2 text-sm ${loading
                                        ? "border-gray-200 text-gray-400 cursor-not-allowed"
                                        : theme.mode === 'dark' ? "border-indigo-500 text-indigo-400 hover:bg-indigo-500/10 active:scale-95" : "border-indigo-600 text-indigo-600 hover:bg-indigo-50 active:scale-95"
                                        }`}
                                >
                                    <Printer size={18} />
                                    SAVE & PRINT
                                </button>
                                <button
                                    type="button"
                                    onClick={(e) => handleSubmit(e, false)}
                                    disabled={loading}
                                    className={`w-full sm:flex-[2] py-4 rounded-3xl font-black transition-all flex items-center justify-center gap-2 shadow-xl text-sm ${loading
                                        ? "bg-gray-200 text-gray-400 cursor-not-allowed"
                                        : "bg-indigo-600 text-white hover:bg-indigo-700 shadow-indigo-200 active:scale-95"
                                        }`}
                                >
                                    {loading && <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />}
                                    <Save size={20} />
                                    {isEditing ? "UPDATE INVOICE" : "SAVE PURCHASE"}
                                </button>
                            </div>
                        </div>
                    </div>
                </form>
            </div>

            {/* Barcode Print Dialog */}
            <Modal
                isOpen={barcodePrintDialog.isOpen}
                onClose={() => setBarcodePrintDialog(prev => ({ ...prev, isOpen: false }))}
                title="Print Barcodes"
                className="max-w-4xl"
            >
                <div className="flex flex-col md:flex-row gap-8">
                    {/* Left Panel: Settings */}
                    <div className="flex-1 space-y-6">
                        <div className="grid grid-cols-2 gap-6">
                            <div className="space-y-1 col-span-2">
                                <label className={`text-[10px] font-black uppercase tracking-widest ${theme.textMuted}`}>Selected Item</label>
                                <div className={`text-sm font-black ${theme.textPrimary} p-3 rounded-2xl bg-gray-50 dark:bg-gray-800/40 border ${theme.borderLight} min-h-[44px] flex items-center`}>
                                    {barcodePrintDialog.item?.name || "—"}
                                </div>
                            </div>
                            <div className="space-y-1">
                                <label className={`text-[10px] font-black uppercase tracking-widest ${theme.textMuted}`}>Number of Copies</label>
                                <input
                                    type="number"
                                    min={1}
                                    value={barcodePrintDialog.copies}
                                    onChange={e => setBarcodePrintDialog(prev => ({ ...prev, copies: e.target.value }))}
                                    className={`w-full p-2.5 rounded-xl border ${theme.borderLight} ${theme.inputBg} ${theme.textPrimary} font-black text-sm`}
                                />
                            </div>
                            <div className="space-y-1">
                                <label className={`text-[10px] font-black uppercase tracking-widest ${theme.textMuted}`}>Label Size (W×H mm)</label>
                                <div className="flex items-center gap-2">
                                    <div className="relative flex-1">
                                        <input
                                            type="number"
                                            min={1}
                                            value={barcodePrintDialog.labelWidth}
                                            onChange={e => setBarcodePrintDialog(prev => ({ ...prev, labelWidth: parseFloat(e.target.value || 0) }))}
                                            className={`w-full p-2.5 rounded-xl border ${theme.borderLight} ${theme.inputBg} ${theme.textPrimary} font-black text-xs pl-3 pr-6`}
                                        />
                                        <span className={`absolute right-2 top-1/2 -translate-y-1/2 text-[8px] font-bold ${theme.textMuted}`}>W</span>
                                    </div>
                                    <span className={theme.textMuted}>×</span>
                                    <div className="relative flex-1">
                                        <input
                                            type="number"
                                            min={1}
                                            value={barcodePrintDialog.labelHeight}
                                            onChange={e => setBarcodePrintDialog(prev => ({ ...prev, labelHeight: parseFloat(e.target.value || 0) }))}
                                            className={`w-full p-2.5 rounded-xl border ${theme.borderLight} ${theme.inputBg} ${theme.textPrimary} font-black text-xs pl-3 pr-6`}
                                        />
                                        <span className={`absolute right-2 top-1/2 -translate-y-1/2 text-[8px] font-bold ${theme.textMuted}`}>H</span>
                                    </div>
                                </div>
                            </div>
                        </div>

                        {Number(barcodePrintDialog.copies) > 1 && (
                            <div className="grid grid-cols-2 gap-6 p-4 rounded-2xl bg-indigo-50/50 dark:bg-indigo-900/10 border border-indigo-100 dark:border-indigo-800/50">
                                <div className="space-y-2 col-span-2">
                                    <label className={`text-[10px] font-black uppercase tracking-widest ${theme.textMuted}`}>Layout Direction</label>
                                    <div className="flex gap-2">
                                        <button
                                            type="button"
                                            onClick={() => setBarcodePrintDialog(prev => ({ ...prev, layout: "ROWS" }))}
                                            className={`flex-1 py-1.5 rounded-xl border text-[10px] font-black uppercase tracking-wider transition-all ${barcodePrintDialog.layout === "ROWS"
                                                ? (theme.mode === 'dark' ? "border-indigo-400 text-indigo-300 bg-indigo-400/10" : "border-indigo-500 text-indigo-600 bg-indigo-50")
                                                : `${theme.borderLight} ${theme.textSecondary} ${theme.surfaceBg}`
                                                }`}
                                        >
                                            Row-wise
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setBarcodePrintDialog(prev => ({ ...prev, layout: "COLUMNS" }))}
                                            className={`flex-1 py-1.5 rounded-xl border text-[10px] font-black uppercase tracking-wider transition-all ${barcodePrintDialog.layout === "COLUMNS"
                                                ? (theme.mode === 'dark' ? "border-indigo-400 text-indigo-300 bg-indigo-400/10" : "border-indigo-500 text-indigo-600 bg-indigo-50")
                                                : `${theme.borderLight} ${theme.textSecondary} ${theme.surfaceBg}`
                                                }`}
                                        >
                                            Column-wise
                                        </button>
                                    </div>
                                </div>
                                <div className="space-y-1 col-span-2">
                                    <label className={`text-[10px] font-black uppercase tracking-widest ${theme.textMuted}`}>Label Gaps (H / V mm)</label>
                                    <div className="flex items-center gap-2">
                                        <div className="relative flex-1">
                                            <input
                                                type="number"
                                                min={0}
                                                value={barcodePrintDialog.labelGapX}
                                                onChange={e => setBarcodePrintDialog(prev => ({ ...prev, labelGapX: parseFloat(e.target.value || 0) }))}
                                                className={`w-full p-2.5 rounded-xl border ${theme.borderLight} ${theme.inputBg} ${theme.textPrimary} font-black text-xs pl-3 pr-6`}
                                            />
                                            <span className={`absolute right-2 top-1/2 -translate-y-1/2 text-[8px] font-bold ${theme.textMuted}`}>X</span>
                                        </div>
                                        <div className="relative flex-1">
                                            <input
                                                type="number"
                                                min={0}
                                                value={barcodePrintDialog.labelGapY}
                                                onChange={e => setBarcodePrintDialog(prev => ({ ...prev, labelGapY: parseFloat(e.target.value || 0) }))}
                                                className={`w-full p-2.5 rounded-xl border ${theme.borderLight} ${theme.inputBg} ${theme.textPrimary} font-black text-xs pl-3 pr-6`}
                                            />
                                            <span className={`absolute right-2 top-1/2 -translate-y-1/2 text-[8px] font-bold ${theme.textMuted}`}>Y</span>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        )}

                        <div className="space-y-2">
                            <label className={`text-[10px] font-black uppercase tracking-widest ${theme.textMuted}`}>Include on label</label>
                            <div className="grid grid-cols-2 gap-3 text-[11px] font-bold">
                                <label className={`flex items-center gap-2 p-2 rounded-xl border ${theme.borderLight} cursor-pointer ${theme.mode === 'dark' ? 'hover:bg-white/5' : 'hover:bg-gray-50'} transition-colors`}>
                                    <input
                                        type="checkbox"
                                        checked={barcodePrintDialog.includeLogo}
                                        onChange={e => setBarcodePrintDialog(prev => ({ ...prev, includeLogo: e.target.checked }))}
                                        className="rounded accent-indigo-600"
                                    />
                                    Shop Logo
                                </label>
                                <label className={`flex items-center gap-2 p-2 rounded-xl border ${theme.borderLight} cursor-pointer ${theme.mode === 'dark' ? 'hover:bg-white/5' : 'hover:bg-gray-50'} transition-colors`}>
                                    <input
                                        type="checkbox"
                                        checked={barcodePrintDialog.includeName}
                                        onChange={e => setBarcodePrintDialog(prev => ({ ...prev, includeName: e.target.checked }))}
                                        className="rounded accent-indigo-600"
                                    />
                                    Name
                                </label>
                                <label className={`flex items-center gap-2 p-2 rounded-xl border ${theme.borderLight} cursor-pointer ${theme.mode === 'dark' ? 'hover:bg-white/5' : 'hover:bg-gray-50'} transition-colors`}>
                                    <input
                                        type="checkbox"
                                        checked={barcodePrintDialog.includeCode}
                                        onChange={e => setBarcodePrintDialog(prev => ({ ...prev, includeCode: e.target.checked }))}
                                        className="rounded accent-indigo-600"
                                    />
                                    Item Code
                                </label>
                                <label className={`flex items-center gap-2 p-2 rounded-xl border ${theme.borderLight} cursor-pointer ${theme.mode === 'dark' ? 'hover:bg-white/5' : 'hover:bg-gray-50'} transition-colors`}>
                                    <input
                                        type="checkbox"
                                        checked={barcodePrintDialog.includePrice}
                                        onChange={e => setBarcodePrintDialog(prev => ({ ...prev, includePrice: e.target.checked }))}
                                        className="rounded accent-indigo-600"
                                    />
                                    Purchase Price
                                </label>
                                <label className={`flex items-center gap-2 p-2 rounded-xl border ${theme.borderLight} cursor-pointer ${theme.mode === 'dark' ? 'hover:bg-white/5' : 'hover:bg-gray-50'} transition-colors`}>
                                    <input
                                        type="checkbox"
                                        checked={barcodePrintDialog.includeBatch}
                                        onChange={e => setBarcodePrintDialog(prev => ({ ...prev, includeBatch: e.target.checked }))}
                                        className="rounded accent-indigo-600"
                                    />
                                    Batch No
                                </label>
                                <label className={`flex items-center gap-2 p-2 rounded-xl border ${theme.borderLight} cursor-pointer ${theme.mode === 'dark' ? 'hover:bg-white/5' : 'hover:bg-gray-50'} transition-colors`}>
                                    <input
                                        type="checkbox"
                                        checked={barcodePrintDialog.includeExpiry}
                                        onChange={e => setBarcodePrintDialog(prev => ({ ...prev, includeExpiry: e.target.checked }))}
                                        className="rounded accent-indigo-600"
                                    />
                                    Expiry Date
                                </label>
                            </div>
                        </div>

                        {(barcodePrintDialog.includeBatch || barcodePrintDialog.includeExpiry) && (
                            <div className="grid grid-cols-2 gap-3 text-[11px]">
                                {barcodePrintDialog.includeBatch && (
                                    <div className="space-y-1">
                                        <label className={`text-[10px] font-black uppercase tracking-widest ${theme.textMuted}`}>Batch Number</label>
                                        <input
                                            value={barcodePrintDialog.batchOverride ?? ""}
                                            onChange={e => setBarcodePrintDialog(prev => ({ ...prev, batchOverride: e.target.value }))}
                                            placeholder={barcodePrintDialog.item?.batchNo || "Enter batch"}
                                            className={`w-full p-2 rounded-xl border ${theme.borderLight} ${theme.inputBg} ${theme.textPrimary}`}
                                        />
                                    </div>
                                )}
                                {barcodePrintDialog.includeExpiry && (
                                    <div className="space-y-1">
                                        <label className={`text-[10px] font-black uppercase tracking-widest ${theme.textMuted}`}>Expiry</label>
                                        <DatePicker
                                            value={barcodePrintDialog.expiryOverride ?? ""}
                                            onChange={val => setBarcodePrintDialog(prev => ({ ...prev, expiryOverride: val }))}
                                            className={`w-full p-2 rounded-xl border ${theme.borderLight} ${theme.inputBg} ${theme.textPrimary} text-xs`}
                                        />
                                    </div>
                                )}
                            </div>
                        )}

                        <div className="space-y-1">
                            <label className={`text-[10px] font-black uppercase tracking-widest ${theme.textMuted}`}>Custom Text</label>
                            <input
                                value={barcodePrintDialog.customText}
                                onChange={e => setBarcodePrintDialog(prev => ({ ...prev, customText: e.target.value }))}
                                placeholder="Optional line (e.g. OFFER, location)"
                                className={`w-full p-2 rounded-xl border ${theme.borderLight} ${theme.inputBg} ${theme.textPrimary} text-[11px]`}
                            />
                        </div>

                        <div className="space-y-2">
                            <label className={`text-[10px] font-black uppercase tracking-widest ${theme.textMuted}`}>Order & Layout</label>
                            <div className={`border border-dashed ${theme.borderLight} rounded-2xl p-3 ${theme.inputBg} space-y-2`}>
                                {barcodePrintDialog.elementsOrder.map((key, idx) => {
                                    const labelMap = {
                                        logo: "Shop Logo",
                                        barcode: "Barcode",
                                        name: "Item Name",
                                        code: "Item Code",
                                        price: "Price",
                                        batch: "Batch",
                                        expiry: "Expiry",
                                        custom: "Custom Text"
                                    };
                                    const enabled =
                                        key === "logo" ? barcodePrintDialog.includeLogo :
                                            key === "barcode" ? true :
                                                key === "name" ? barcodePrintDialog.includeName :
                                                    key === "code" ? barcodePrintDialog.includeCode :
                                                        key === "price" ? barcodePrintDialog.includePrice :
                                                            key === "batch" ? barcodePrintDialog.includeBatch :
                                                                key === "expiry" ? barcodePrintDialog.includeExpiry :
                                                                    key === "custom" ? !!barcodePrintDialog.customText : true;
                                    if (!enabled) return null;
                                    return (
                                        <div
                                            key={key}
                                            draggable
                                            onDragStart={(e) => {
                                                e.dataTransfer.setData("text/plain", idx.toString());
                                            }}
                                            onDragOver={(e) => e.preventDefault()}
                                            onDrop={(e) => {
                                                e.preventDefault();
                                                const from = parseInt(e.dataTransfer.getData("text/plain"), 10);
                                                if (isNaN(from)) return;
                                                setBarcodePrintDialog(prev => {
                                                    const order = [...prev.elementsOrder];
                                                    const [moved] = order.splice(from, 1);
                                                    order.splice(idx, 0, moved);
                                                    return { ...prev, elementsOrder: order };
                                                });
                                            }}
                                            className={`px-3 py-1.5 rounded-lg border ${theme.borderLight} text-[10px] font-bold ${theme.textPrimary} ${theme.surfaceBg} cursor-move flex items-center gap-2 hover:border-indigo-300 hover:shadow-sm`}
                                        >
                                            <div className="flex flex-col gap-0.5 opacity-30">
                                                <div className="w-2.5 h-0.5 bg-gray-600" />
                                                <div className="w-2.5 h-0.5 bg-gray-600" />
                                            </div>
                                            {labelMap[key] || key}
                                        </div>
                                    );
                                })}
                            </div>

                        </div>
                    </div>

                    {/* Right Panel: Preview */}
                    <div className={`flex-1 flex flex-col items-center justify-center p-8 rounded-[32px] ${theme.mode === 'dark' ? 'bg-gray-900' : 'bg-gray-100/50'} border-2 border-dashed ${theme.borderLight} min-h-[440px] transition-all`}>
                        <div className="mb-6 text-center">
                            <h4 className={`text-[10px] font-black uppercase tracking-[0.2em] ${theme.textMuted}`}>Live Printing Preview</h4>
                            <p className="text-[9px] font-bold text-indigo-500 mt-1">Reflects actual print output (${barcodePrintDialog.labelWidth}mm × ${barcodePrintDialog.labelHeight}mm)</p>
                        </div>

                        {/* The Actual Label Mockup */}
                        <div
                            style={{ width: `${barcodePrintDialog.labelWidth}mm`, minHeight: `${barcodePrintDialog.labelHeight}mm` }}
                            className={`bg-white text-black p-[2mm] shadow-2xl rounded-sm text-center flex flex-col items-center justify-center border border-gray-200 transition-all`}
                        >
                            {barcodePrintDialog.elementsOrder.map((key) => {
                                if (key === "logo" && barcodePrintDialog.includeLogo && (shopInfo?.logoUrl || shopInfo?.logo)) {
                                    const root = (api.defaults.baseURL || "").replace(/\/api\/?$/, "");
                                    const logoUrl = shopInfo.logoUrl?.startsWith("http") ? shopInfo.logoUrl : `${root}${shopInfo.logoUrl}`;
                                    return (
                                        <div key={key} className="mb-0.5">
                                            <img src={logoUrl} alt="Logo" className="max-h-[5mm] object-contain" />
                                        </div>
                                    );
                                }
                                if (key === "barcode" && barcodePrintDialog.barcode?.fullUrl) {
                                    return (
                                        <div key={key} className="mb-0.5 w-full">
                                            <img src={barcodePrintDialog.barcode.fullUrl} alt="Barcode" className="w-full h-auto" />
                                        </div>
                                    );
                                }
                                if (key === "name" && barcodePrintDialog.includeName && barcodePrintDialog.item?.name) {
                                    return <div key={key} className="text-[8px] font-bold leading-tight uppercase line-clamp-2">{barcodePrintDialog.item.name}</div>;
                                }
                                if (key === "code" && barcodePrintDialog.includeCode && barcodePrintDialog.item?.itemCode) {
                                    return <div key={key} className="text-[7px] text-gray-600">{barcodePrintDialog.item.itemCode}</div>;
                                }
                                if (key === "price" && barcodePrintDialog.includePrice && barcodePrintDialog.item?.purchasePrice != null) {
                                    return <div key={key} className="text-[8px] font-black mt-0.5">{formatCurrency ? formatCurrency(barcodePrintDialog.item.purchasePrice) : Number(barcodePrintDialog.item.purchasePrice).toFixed(2)}</div>;
                                }
                                if (key === "batch" && barcodePrintDialog.includeBatch && (barcodePrintDialog.batchOverride || barcodePrintDialog.item?.batchNo)) {
                                    return <div key={key} className="text-[7px] font-medium">B: {barcodePrintDialog.batchOverride || barcodePrintDialog.item?.batchNo}</div>;
                                }
                                if (key === "expiry" && barcodePrintDialog.includeExpiry && (barcodePrintDialog.expiryOverride || barcodePrintDialog.item?.expiryDate)) {
                                    return <div key={key} className="text-[7px] font-medium">E: {barcodePrintDialog.expiryOverride || barcodePrintDialog.item?.expiryDate}</div>;
                                }
                                if (key === "custom" && barcodePrintDialog.customText) {
                                    return <div key={key} className="text-[7px] italic mt-0.5">{barcodePrintDialog.customText}</div>;
                                }
                                return null;
                            })}
                        </div>

                        <div className="mt-8 flex flex-col gap-4 w-full max-w-[200px]">
                            <button
                                type="button"
                                onClick={handleConfirmBarcodePrint}
                                className={`w-full py-3 rounded-2xl font-black bg-indigo-600 text-white hover:bg-indigo-700 shadow-xl ${theme.mode === 'dark' ? 'shadow-indigo-500/20' : 'shadow-indigo-100'} transition-all flex items-center justify-center gap-2 group`}
                            >
                                <Printer size={18} className="group-hover:scale-110 transition-transform" />
                                PRINT {barcodePrintDialog.copies > 1 ? `${barcodePrintDialog.copies} LABELS` : "LABEL"}
                            </button>
                            <button
                                type="button"
                                onClick={() => setBarcodePrintDialog(prev => ({ ...prev, isOpen: false }))}
                                className={`w-full py-2 rounded-2xl font-bold text-[10px] uppercase tracking-widest ${theme.textMuted} hover:opacity-80 transition-colors`}
                            >
                                Cancel
                            </button>
                        </div>
                    </div>
                </div>
            </Modal>

            {/* AI Scanner Modal */}
            <InvoiceScannerModal
                isOpen={isScannerOpen}
                onClose={() => setIsScannerOpen(false)}
                onDataExtracted={handleDataExtracted}
                theme={theme}
                suppliers={suppliers}
                stockItems={stockItems}
                businessTypeData={businessTypeData}
            />

            {/* Product Modal */}
            {isProductModalOpen && (
                <div className="fixed inset-0 z-[2000] flex items-end md:items-center justify-center bg-black/60 backdrop-blur-sm md:p-8">
                    <div className={`w-full max-w-6xl h-full md:h-auto md:max-h-[90vh] overflow-hidden md:rounded-[40px] shadow-2xl relative flex flex-col ${theme.surfaceBg}`}>
                        <button
                            onClick={() => setIsProductModalOpen(false)}
                            className={`absolute top-6 right-6 z-10 p-2 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-full transition-colors ${theme.textMuted}`}
                        >
                            <X size={24} />
                        </button>
                        <div className="flex-1 w-full relative overflow-hidden flex flex-col">
                            <ProductPage
                                asDialog={true}
                                onClose={handleProductDialogClose}
                                fixedBranchId={formData.branchId || activeBranchId}
                                prefillData={productPrefillData}
                                sourcePage="purchase"
                                activeTabOverride={productPrefillData?.itemType === "TRADE" ? "trade" : "raw"}
                                returnState={formData}
                                returnUrl={location.pathname}
                            />
                        </div>
                    </div>
                </div>
            )}
            {/* Branch Modal Content */}
            <Modal
                isOpen={isBranchModalOpen}
                onClose={() => setIsBranchModalOpen(false)}
                title="Add New Branch"
                className="max-w-lg"
            >
                <div className="space-y-4">
                    <div className="flex justify-between items-center">
                        <label className={`text-xs font-black uppercase block mb-1 ${theme.textMuted}`}>Branch Name</label>
                        <button
                            type="button"
                            onClick={handleUseCurrentLocation}
                            disabled={isLocationLoading}
                            className="text-xs font-bold text-indigo-600 flex items-center gap-1 hover:underline disabled:opacity-50"
                        >
                            {isLocationLoading ? <Loader2 size={12} className="animate-spin" /> : <MapPin size={12} />}
                            Use Current Location
                        </button>
                    </div>
                    <div>
                        <input
                            className={`w-full p-3 border rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none transition-all ${theme.inputBg} ${theme.textPrimary} ${theme.borderLight}`}
                            value={branchForm.name}
                            onChange={(e) => setBranchForm({ ...branchForm, name: e.target.value })}
                            placeholder="e.g. Food Plaza - Dubai"
                        />
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className={`text-xs font-black uppercase block mb-1 ${theme.textMuted}`}>Pincode</label>
                            <div className="relative">
                                <input
                                    className={`w-full p-3 border rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none transition-all ${theme.inputBg} ${theme.textPrimary} ${theme.borderLight}`}
                                    value={branchForm.address?.pincode ?? ""}
                                    onChange={(e) => setBranchForm({ ...branchForm, address: { ...branchForm.address, pincode: e.target.value } })}
                                    onBlur={handlePincodeBlur}
                                    placeholder="Enter to autofill"
                                />
                                {isLocationLoading && <div className="absolute right-3 top-3"><Loader2 size={16} className="animate-spin text-indigo-500" /></div>}
                            </div>
                        </div>
                        <div>
                            <label className={`text-xs font-black uppercase block mb-1 ${theme.textMuted}`}>Address Line 1</label>
                            <input
                                className={`w-full p-3 border rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none transition-all ${theme.inputBg} ${theme.textPrimary} ${theme.borderLight}`}
                                value={branchForm.address?.line1 ?? ""}
                                onChange={(e) => setBranchForm({ ...branchForm, address: { ...branchForm.address, line1: e.target.value } })}
                                placeholder="Street / Area"
                            />
                        </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className={`text-xs font-black uppercase block mb-1 ${theme.textMuted}`}>City</label>
                            <input
                                className={`w-full p-3 border rounded-xl ${theme.inputBg} ${theme.textPrimary} ${theme.borderLight}`}
                                value={branchForm.address?.city ?? ""}
                                onChange={(e) => setBranchForm({ ...branchForm, address: { ...branchForm.address, city: e.target.value } })}
                            />
                        </div>
                        <div>
                            <label className={`text-xs font-black uppercase block mb-1 ${theme.textMuted}`}>State</label>
                            <input
                                className={`w-full p-3 border rounded-xl ${theme.inputBg} ${theme.textPrimary} ${theme.borderLight}`}
                                value={branchForm.address?.state ?? ""}
                                onChange={(e) => setBranchForm({ ...branchForm, address: { ...branchForm.address, state: e.target.value } })}
                            />
                        </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className={`text-xs font-black uppercase block mb-1 ${theme.textMuted}`}>Country</label>
                            <input
                                className={`w-full p-3 border rounded-xl ${theme.inputBg} ${theme.textPrimary} ${theme.borderLight}`}
                                value={branchForm.address?.country ?? ""}
                                onChange={(e) => setBranchForm({ ...branchForm, address: { ...branchForm.address, country: e.target.value } })}
                            />
                        </div>
                    </div>
                    <div>
                        <label className={`text-xs font-black uppercase block mb-1 ${theme.textMuted}`}>Currency</label>
                        <CommonSelect
                            options={CURRENCIES.map(c => ({ label: c.name, value: c.code }))}
                            value={branchForm.currency}
                            onChange={val => setBranchForm({ ...branchForm, currency: val })}
                            placeholder="Select Currency"
                        />
                    </div>
                    <div>
                        <label className={`text-xs font-black uppercase block mb-1 ${theme.textMuted}`}>Tax System</label>
                        <CommonSelect
                            options={Object.values(TAX_SYSTEMS).map(t => ({ label: t, value: t }))}
                            value={branchForm.taxConfig?.taxSystem}
                            onChange={val => setBranchForm({
                                ...branchForm,
                                taxConfig: {
                                    ...branchForm.taxConfig,
                                    taxSystem: val
                                }
                            })}
                            placeholder="Select Tax System"
                        />
                    </div>
                    {(() => {
                        const taxSystem = branchForm.taxConfig?.taxSystem || TAX_SYSTEMS.GST;
                        const isRegistered = branchForm.taxConfig?.isGstRegistered ?? false;
                        const registeredLabel =
                            taxSystem === TAX_SYSTEMS.GST ? "GST Registered" :
                                taxSystem === TAX_SYSTEMS.VAT ? "VAT Registered" : "Tax Registered";
                        const regNumberLabel =
                            taxSystem === TAX_SYSTEMS.GST ? "GSTIN" :
                                taxSystem === TAX_SYSTEMS.VAT ? "VAT / TRN Number" : "Tax Registration No.";
                        const regNumberPlaceholder =
                            taxSystem === TAX_SYSTEMS.GST ? "e.g. 29ABCDE1234F1Z9" :
                                taxSystem === TAX_SYSTEMS.VAT ? "VAT or TRN" : "Optional";
                        return (
                            <>
                                <div className="flex items-center gap-2">
                                    <input
                                        type="checkbox"
                                        id="taxRegistered"
                                        checked={isRegistered}
                                        onChange={(e) => setBranchForm({
                                            ...branchForm,
                                            taxConfig: { ...branchForm.taxConfig, isGstRegistered: e.target.checked },
                                        })}
                                        className="rounded accent-indigo-600"
                                    />
                                    <label htmlFor="taxRegistered" className={`text-sm font-medium ${theme.textPrimary}`}>{registeredLabel}</label>
                                </div>
                                {isRegistered && (
                                    <div>
                                        <label className={`text-xs font-black uppercase block mb-1 ${theme.textMuted}`}>{regNumberLabel}</label>
                                        <input
                                            className={`w-full p-3 border rounded-xl ${theme.inputBg} ${theme.textPrimary} ${theme.borderLight}`}
                                            value={branchForm.taxConfig?.gstin ?? ""}
                                            onChange={(e) => setBranchForm({
                                                ...branchForm,
                                                taxConfig: { ...branchForm.taxConfig, gstin: e.target.value },
                                            })}
                                            placeholder={regNumberPlaceholder}
                                        />
                                    </div>
                                )}
                            </>
                        );
                    })()}
                    <div className="flex items-center gap-2">
                        <input
                            type="checkbox"
                            id="mainBranch"
                            checked={branchForm.isMainBranch ?? false}
                            onChange={(e) => setBranchForm({ ...branchForm, isMainBranch: e.target.checked })}
                            className="rounded accent-indigo-600"
                        />
                        <label htmlFor="mainBranch" className={`text-sm font-medium ${theme.textPrimary}`}>Main Branch</label>
                    </div>
                    <div className="flex justify-end gap-3 pt-4">
                        <button
                            type="button"
                            onClick={() => setIsBranchModalOpen(false)}
                            className="px-4 py-2 rounded-xl font-bold text-gray-600 hover:bg-gray-100"
                        >
                            Cancel
                        </button>
                        <button
                            type="button"
                            onClick={handleSaveBranch}
                            disabled={!branchForm.name?.trim() || savingBranch}
                            className="px-6 py-2 bg-indigo-600 text-white rounded-xl font-bold hover:bg-indigo-700 disabled:opacity-50 flex items-center gap-2"
                        >
                            {savingBranch ? <Loader2 size={18} className="animate-spin" /> : <Save size={18} />} Save
                        </button>
                    </div>
                </div>
            </Modal>
            {/* Supplier Modal */}
            {isSupplierModalOpen && (
                <div className="fixed inset-0 z-[2000] flex items-end md:items-center justify-center bg-black/60 backdrop-blur-sm md:p-8">
                    <div className={`w-full max-w-2xl h-full md:h-auto md:max-h-[90vh] overflow-hidden md:rounded-[32px] shadow-2xl relative flex flex-col ${theme.surfaceBg}`}>
                        <div className={`p-6 md:p-8 border-b sticky top-0 z-10 flex justify-between items-center ${theme.surfaceBg} ${theme.borderLight}`}>
                            <h3 className={`text-lg md:text-2xl font-black flex items-center gap-3 ${theme.textHeading}`}>
                                <Plus className="text-indigo-600" />
                                Add New Supplier
                            </h3>
                            <button
                                onClick={() => setIsSupplierModalOpen(false)}
                                className="p-2 bg-gray-100 hover:bg-gray-200 rounded-full transition-colors"
                            >
                                <X size={20} className="text-gray-600" />
                            </button>
                        </div>
                        <form onSubmit={handleSaveSupplier} className="p-6 md:p-8 space-y-6 overflow-y-auto">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                <div className="space-y-2">
                                    <label className={`text-xs font-black uppercase ${theme.textMuted}`}>Supplier Name *</label>
                                    <input
                                        required
                                        className={`w-full p-4 border rounded-2xl outline-none focus:border-indigo-500 transition-all font-bold ${theme.inputBg} ${supplierValidationErrors.name ? 'border-rose-500' : theme.borderLight} ${theme.textPrimary}`}
                                        value={supplierFormData.name}
                                        onChange={e => {
                                            const nameVal = sanitizeNameInput(e.target.value);
                                            setSupplierFormData({ ...supplierFormData, name: nameVal, contactPerson: supplierFormData.contactPerson || nameVal });
                                            if (supplierValidationErrors.name) setSupplierValidationErrors(prev => ({ ...prev, name: null }));
                                        }}
                                        placeholder="Enter supplier name"
                                    />
                                    {supplierValidationErrors.name && (
                                        <p className="text-rose-500 text-xs font-bold mt-1.5">{supplierValidationErrors.name}</p>
                                    )}
                                </div>
                                <div className="space-y-2">
                                    <label className={`text-xs font-black uppercase ${theme.textMuted}`}>Tax ID / GSTIN</label>
                                    <input
                                        className={`w-full p-4 border rounded-2xl outline-none focus:border-indigo-500 transition-all font-bold ${theme.inputBg} ${theme.borderLight} ${theme.textPrimary}`}
                                        value={supplierFormData.taxId}
                                        onChange={e => setSupplierFormData({ ...supplierFormData, taxId: e.target.value })}
                                        placeholder="Optional GSTIN / Tax ID"
                                    />
                                </div>
                                <div className="space-y-2">
                                    <label className={`text-xs font-black uppercase ${theme.textMuted}`}>Contact Person</label>
                                    <input
                                        className={`w-full p-4 border rounded-2xl outline-none focus:border-indigo-500 transition-all font-bold ${theme.inputBg} ${theme.borderLight} ${theme.textPrimary}`}
                                        value={supplierFormData.contactPerson}
                                        onChange={e => setSupplierFormData({ ...supplierFormData, contactPerson: sanitizeNameInput(e.target.value) })}
                                        placeholder="Enter contact person name (Optional)"
                                    />
                                </div>
                                <div className="space-y-2">
                                    <label className={`text-xs font-black uppercase ${theme.textMuted}`}>Phone Number *</label>
                                    <div className="relative">
                                        <Phone className={`absolute left-4 top-4 ${theme.textSecondary}`} size={20} />
                                        <input
                                            required
                                            className={`w-full pl-12 pr-4 py-4 border rounded-2xl outline-none focus:border-indigo-500 transition-all font-bold ${theme.inputBg} ${supplierValidationErrors.phone ? 'border-rose-500' : theme.borderLight} ${theme.textPrimary}`}
                                            value={supplierFormData.phone}
                                            onChange={e => {
                                                setSupplierFormData({ ...supplierFormData, phone: sanitizePhoneInput(e.target.value) });
                                                if (supplierValidationErrors.phone) setSupplierValidationErrors(prev => ({ ...prev, phone: null }));
                                            }}
                                            placeholder="Enter 10-digit mobile number"
                                        />
                                    </div>
                                    {supplierValidationErrors.phone && (
                                        <p className="text-rose-500 text-xs font-bold mt-1.5">{supplierValidationErrors.phone}</p>
                                    )}
                                </div>
                                <div className="space-y-2">
                                    <label className={`text-xs font-black uppercase ${theme.textMuted}`}>Email Address</label>
                                    <div className="relative">
                                        <Mail className={`absolute left-4 top-4 ${theme.textSecondary}`} size={20} />
                                        <input
                                            type="email"
                                            className={`w-full pl-12 pr-4 py-4 border rounded-2xl outline-none focus:border-indigo-500 transition-all font-bold ${theme.inputBg} ${supplierValidationErrors.email ? 'border-rose-500' : theme.borderLight} ${theme.textPrimary}`}
                                            value={supplierFormData.email}
                                            onChange={e => {
                                                setSupplierFormData({ ...supplierFormData, email: sanitizeEmailInput(e.target.value) });
                                                if (supplierValidationErrors.email) setSupplierValidationErrors(prev => ({ ...prev, email: null }));
                                            }}
                                            placeholder="name@domain.com"
                                        />
                                    </div>
                                    {supplierValidationErrors.email && (
                                        <p className="text-rose-500 text-xs font-bold mt-1.5">{supplierValidationErrors.email}</p>
                                    )}
                                </div>
                            </div>

                            <div className="space-y-2">
                                <label className={`text-xs font-black uppercase ${theme.textMuted}`}>Address</label>
                                <div className="relative">
                                    <MapPin className={`absolute left-4 top-4 ${theme.textSecondary}`} size={20} />
                                    <textarea
                                        className={`w-full pl-12 pr-4 py-4 border rounded-2xl outline-none focus:border-indigo-500 transition-all font-bold min-h-[100px] ${theme.inputBg} ${theme.borderLight} ${theme.textPrimary}`}
                                        value={supplierFormData.address}
                                        onChange={e => setSupplierFormData({ ...supplierFormData, address: e.target.value })}
                                        placeholder="Full business address..."
                                    />
                                </div>
                            </div>

                            <div className="flex flex-row gap-3 pt-4">
                                <button
                                    type="button"
                                    onClick={() => setIsSupplierModalOpen(false)}
                                    className={`flex-1 py-2.5 md:py-4 text-sm md:text-base rounded-2xl font-bold transition-all ${theme.textSecondary} ${theme.inputBg} hover:opacity-80`}
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    disabled={savingSupplier}
                                    className={`flex-[2] py-2.5 md:py-4 text-sm md:text-base rounded-2xl font-bold bg-indigo-600 text-white hover:bg-indigo-700 shadow-xl shadow-indigo-200 transition-all flex items-center justify-center gap-2 ${savingSupplier ? "opacity-70 cursor-not-allowed" : ""}`}
                                >
                                    {savingSupplier && (
                                        <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                    )}
                                    <Save size={16} className="md:w-5 md:h-5" />
                                    Save Supplier
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
};

export default PurchasePage;

