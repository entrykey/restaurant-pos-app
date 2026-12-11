import React, { useEffect, useState, useRef, useCallback, useMemo } from "react";
import {
    Menu as MenuIcon,
    ShoppingCart,
    Search,
    X,
    Printer,
    Check,
    Utensils,
    Plus,
    Minus,
    Trash2,
    Edit3,
    LayoutGrid,
    List as ListIcon,
    Loader2,
    Info,
    Mic,
    MicOff,
    ArrowUpDown,
    Flame,
    Gift,
    Tag as TagIcon,
    ChevronDown,
    UserPlus,
    AlertTriangle,
    Sliders,
    QrCode,
    Download,
    Copy
} from "lucide-react";
import { QRCodeCanvas } from "qrcode.react";
import SpeechRecognition, { useSpeechRecognition } from 'react-speech-recognition';
import FoodItemCard from "../../components/FoodItemCard";
import ProductQuickViewPanel from "../../components/ProductQuickViewPanel";
import PosTabBar from "../../components/PosTabBar";
import { useApp } from "../../context/AppContext";
import { itemService, customerService, api, loyaltyService } from "../../services/api";
import { DEFAULT_ITEM_IMAGE, getBingImage } from "../../utils/getImage";
import { useTheme } from "../../context/ThemeContext";
import { resolveIsExclusiveTax } from "../../utils/taxUtils";
import { useLocation, useNavigate } from "react-router-dom";
import { useOrder } from "../../context/OrderContext";
import { useTakeaway } from "./TakeawayContext";
import { toast } from "react-hot-toast";
import {
    applyCartStockToMenu,
    buildBaseStockMap,
    canAddToCart,
    collectOpenCartItems,
    isItemTypeAllowedOnSale,
} from "../../utils/cartStockUtils";
import InlineReviewBill from "../../components/pos/InlineReviewBill";
import CartItemEditModal from "../../components/modals/CartItemEditModal";
import { syncItemBogoQuantity } from "../../utils/posOfferHelpers";

const TakeawayOrder = ({
    view,
    isTakeaway,
    activeTableId,
    tables,
    takeawayOrder,
    formatCurrency,
    calculateTotal,
    calculateItemTotal,
    calculateBillDetails,
    handlePrintReceipt,
    handleSendToKOT,
    isSubmittingKOT = false,
    onFinalizePayment,
    setIsPaymentModalOpen,
    setBillingStage,
    initiateAddItem,
    updateItemQuantity,
    removeItemFromCart,
    updateItemUnit,
    updateItemDiscount,
    updateItemPrice: propsUpdateItemPrice,
    onUpdateOrderItem,
    setTables,
    openNoteModal,
    takeawayCustName,
    setTakeawayCustName,
    takeawayCustPhone,
    setTakeawayCustPhone,
    orderSearch,
    setOrderSearch,
    setIsTakeaway,
    setView,
    settings,
    hasPermission,
    hasPermissionFor = () => false,
    currentUser,
    menu,
    setMenu,
    offers = [],
}) => {
    const { theme, themeName } = useTheme();
    const { activeBranchId, currencySymbol, shopCurrency, settings: appSettings } = useApp();
    const activeSettings = settings || appSettings;
    const showAiImage = activeSettings?.SHOW_AI_IMAGE_IN_SALE !== false && String(activeSettings?.SHOW_AI_IMAGE_IN_SALE).toLowerCase() !== 'false';
    const {
        isExchange, setIsExchange, exchangeCredit, setExchangeCredit,
        setOriginalOrderId, setReturnedItems,
        resetExchange, dismissOffer, restoreOffer
    } = useOrder();
    const {
        selectedCustomer, setSelectedCustomer,
        resetTakeaway, tabs, activeTabId,
        billDiscount, setBillDiscount, // Regular customer discount
        loyaltyDiscount, setLoyaltyDiscount, // Separate loyalty points discount
        setTakeawayOrder,
    } = useTakeaway();

    const [isInlineCheckout, setIsInlineCheckout] = useState(false);
    const [isMenuQrOpen, setIsMenuQrOpen] = useState(false);
    const menuQrRef = useRef(null);
    const currentShopId =
        currentUser?.shop_id ||
        currentUser?.shopId ||
        (typeof window !== "undefined" ? (localStorage.getItem("pos_shopId") || localStorage.getItem("pos_organizationId") || "") : "");
    const menuQrUrl = currentShopId
        ? `${window.location.origin}/menu/${currentShopId}${activeBranchId ? `?branchId=${encodeURIComponent(activeBranchId)}` : ""}`
        : "";

    const handleDownloadMenuQr = () => {
        const qrCanvas = menuQrRef.current?.querySelector("canvas");
        if (!qrCanvas) return;
        const padding = 32;
        const headerHeight = 56;
        const footerHeight = 40;
        const size = qrCanvas.width;
        const outCanvas = document.createElement("canvas");
        outCanvas.width = size + padding * 2;
        outCanvas.height = size + padding * 2 + headerHeight + footerHeight;
        const ctx = outCanvas.getContext("2d");
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, outCanvas.width, outCanvas.height);

        const shopTitle = activeSettings?.shopName || "Digital Menu";
        ctx.fillStyle = "#0f172a";
        ctx.font = "bold 20px sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(shopTitle, outCanvas.width / 2, padding + 22);

        ctx.fillStyle = "#4f46e5";
        ctx.font = "bold 12px sans-serif";
        ctx.fillText("SCAN FOR MENU", outCanvas.width / 2, padding + 44);

        ctx.drawImage(qrCanvas, padding, padding + headerHeight);

        ctx.fillStyle = "#64748b";
        ctx.font = "11px sans-serif";
        ctx.fillText("Point your phone camera at the QR code", outCanvas.width / 2, padding + headerHeight + size + 24);

        const link = document.createElement("a");
        const safeName = String(shopTitle).trim().toLowerCase().replace(/[^a-z0-9]+/g, "-") || "shop";
        link.download = `${safeName}-menu-qr.png`;
        link.href = outCanvas.toDataURL("image/png");
        link.click();
    };

    const handleUpdateItemPrice = useCallback((itemIndex, newPrice) => {
        let val = parseFloat(newPrice);
        if (isNaN(val) || val < 0) val = 0;

        if (propsUpdateItemPrice) {
            propsUpdateItemPrice(itemIndex, val);
            return;
        }

        if (setTakeawayOrder) {
            setTakeawayOrder((prev) => {
                const items = [...(prev?.items || [])];
                const item = items[itemIndex];
                if (!item) return prev;

                const updatedItem = {
                    ...item,
                    price: val,
                    sellingPrice: val,
                };
                if (updatedItem.selectedVariant) {
                    updatedItem.selectedVariant = {
                        ...updatedItem.selectedVariant,
                        price: val
                    };
                }
                if (updatedItem.sellingType === "Weight") {
                    updatedItem.pricePerUnit = val;
                }
                items[itemIndex] = updatedItem;
                return {
                    ...prev,
                    items,
                };
            });
        }
    }, [propsUpdateItemPrice, setTakeawayOrder]);

    const [showAvailableOffers, setShowAvailableOffers] = useState(false);
    const [isCartBreakdownExpanded, setIsCartBreakdownExpanded] = useState(false);
    const [priceInputs, setPriceInputs] = useState({});
    const [editingCartItem, setEditingCartItem] = useState(null);
    const [editingCartIndex, setEditingCartIndex] = useState(null);
    const [qtyInputs, setQtyInputs] = useState({});
    const [quickViewItem, setQuickViewItem] = useState(null);
    const [expandedItemId, setExpandedItemId] = useState(null);

    const location = useLocation();
    const navigate = useNavigate();
    const initRef = useRef(false);
    const scanBufferRef = useRef("");
    const lastScanKeyTimeRef = useRef(Date.now());
    
    // Track previous order item count to detect when order is cleared (payment completed)
    const prevOrderItemsCount = useRef(takeawayOrder?.items?.length || 0);

    // --- Voice Recognition Logic ---
    const { transcript, listening, resetTranscript, browserSupportsSpeechRecognition } = useSpeechRecognition();
    const [isProcessingVoice, setIsProcessingVoice] = useState(false);

    const startListening = () => {
        resetTranscript();
        SpeechRecognition.startListening({ continuous: true, language: 'en-IN' });
    };

    const stopListening = async () => {
        SpeechRecognition.stopListening();
        if (!transcript) return;

        setIsProcessingVoice(true);
        try {
            const res = await api.post('/items/voice-search', {
                text: transcript,
                branchId: activeBranchId,
                shopId: currentUser?.shopId || currentUser?.shop_id
            });

            const data = res.data;
            if (data.product) {
                handleInitiateAddItem(data.product, data.quantity || 1);
                toast.success(`Voice added: ${data.quantity || 1} ${data.product.name}`);
            } else {
                toast.error("Could not find matching product from voice input.");
            }
        } catch (error) {
            console.error("Voice processing error:", error);
            toast.error("Failed to process voice input.");
        } finally {
            setIsProcessingVoice(false);
            resetTranscript();
            setOrderSearch(""); // Clear the search bar
        }
    };

    // Live visual feedback: show what is being spoken in the search bar
    useEffect(() => {
        if (listening && transcript) {
            setOrderSearch(transcript);
        }
    }, [transcript, listening, setOrderSearch]);
    // --------------------------------

    // Effect to initialize exchange state from navigation state (fallback/initial)
    useEffect(() => {
        if (location.state?.isExchange && !initRef.current) {
            initRef.current = true;
            // Reset existing takeaway state for a clean exchange order
            resetTakeaway();
            
            setIsExchange(true);
            setExchangeCredit(location.state.creditAmount || 0);
            setOriginalOrderId(location.state.originalOrderId);
            if (location.state.returnedItems) {
                setReturnedItems(location.state.returnedItems);
            }
            if (location.state.customer) {
                setTakeawayCustName(location.state.customer?.name || "");
                setTakeawayCustPhone(location.state.customer?.phone || "");
            }

            // Clear the state from location to prevent re-initialization on re-renders
            navigate(location.pathname, { replace: true, state: {} });
        }
    }, [location.state, setIsExchange, setExchangeCredit, setOriginalOrderId, setReturnedItems, setTakeawayCustName, setTakeawayCustPhone, resetTakeaway, navigate, location.pathname]);

    const isWholesale = takeawayOrder?.orderType === "WHOLESALE";
    const isDirectSale = takeawayOrder?.orderType === "DIRECT_SALE";

    // derives heading from orderType or context

    const orderTypeLabels = {
        'DINE_IN': 'Dine-in Order',
        'TAKEAWAY': 'Takeaway Order',
        'ONLINE_ORDER': 'Online Order',
        'DIRECT_SALE': 'Direct Sale',
        'WHOLESALE': 'Wholesale Order',
    };

    const [activeMenuCategory, setActiveMenuCategory] = useState("All");
    const [mobileOrderTab, setMobileOrderTab] = useState("menu");
    const [viewMode, setViewMode] = useState("grid"); // "grid" | "list"
    const [isSearchingRemote, setIsSearchingRemote] = useState(false);
    const [remoteMenu, setRemoteMenu] = useState(null); // null → use local menu

    // Auto-switch to menu tab on mobile after order is cleared (payment completed)
    useEffect(() => {
        const currentItemsCount = takeawayOrder?.items?.length || 0;
        
        // If previous count was > 0 and current is 0, order was just cleared (payment completed)
        if (prevOrderItemsCount.current > 0 && currentItemsCount === 0 && isTakeaway) {
            // Switch to menu tab on mobile screens with a small delay to ensure smooth transition
            setTimeout(() => {
                setMobileOrderTab("menu");
            }, 100);
        }
        
        // Update the ref for next comparison
        prevOrderItemsCount.current = currentItemsCount;
    }, [takeawayOrder?.items?.length, isTakeaway]);
    const [localMenu, setLocalMenu] = useState([]);
    const [baseStockMap, setBaseStockMap] = useState({});
    const [isMenuLoading, setIsMenuLoading] = useState(false);
    const [activeOfferTip, setActiveOfferTip] = useState(null);

    // Sort state: 'popular' | 'name' | 'stock'
    const [sortMode, setSortMode] = useState('popular');
    // Map of itemId -> totalOrdered
    const [popularityMap, setPopularityMap] = useState({}); // { x: number, y: number, offer: any }

    const fetchMenu = React.useCallback(async () => {
        setIsMenuLoading(true);
        try {
            const payload = {
                page: 1,
                limit: 1000, // Fetch all for POS
                filters: {
                    shopId: currentUser?.shopId || currentUser?.shop_id,
                    branchId: activeBranchId || null,
                    isActive: true,
                },
            };
            const response = await itemService.getItems(payload);
            const items = (response?.data || []).filter(item => isItemTypeAllowedOnSale(item, settings));
            const mapped = items.map((item) => ({
                ...item,
                id: item._id || item.id,
                price: item.pricing?.sellingPrice ?? item.price ?? 0,
                pricePerUnit: item.pricing?.sellingPrice ?? item.price ?? 0,
                sellingPrice: item.pricing?.sellingPrice ?? item.price ?? 0,
                category: item.categoryId?.name || item.category || "Others",
                unitName: item.unitId?.name || item.unitName || "Unit",
                sellingType: item.weightBased
                    ? "Weight"
                    : item.sellingType || "Standard",
                unitId: item.unitId,
                secondaryUnitId: item.secondaryUnitId,
                secondaryUnitName: item.secondaryUnitId?.name || "",
                conversionFactor: item.conversionFactor || 1,
                selectedUnit: item.defaultSalesUnit || "PRIMARY",
                quantityOnHand: item.quantityOnHand ?? 0,
            }));
            setLocalMenu(mapped);
            setBaseStockMap(buildBaseStockMap(mapped));
            if (setMenu) setMenu(mapped); // Sync with global if provided
        } catch (err) {
            console.error("Failed to fetch fresh menu:", err);
        } finally {
            setIsMenuLoading(false);
        }
    }, [currentUser?.shop_id, activeBranchId, setMenu]);

    useEffect(() => {
        fetchMenu();
    }, [fetchMenu, location.pathname]);

    // Re-fetch fresh menu and stock level whenever window gains focus
    useEffect(() => {
        const handleFocus = () => {
            fetchMenu();
        };
        window.addEventListener('focus', handleFocus);
        return () => window.removeEventListener('focus', handleFocus);
    }, [fetchMenu]);

    // Fetch popularity data
    useEffect(() => {
        const shopId = currentUser?.shopId || currentUser?.shop_id;
        if (!shopId) return;
        itemService.getPopularItems({ shopId, branchId: activeBranchId || undefined, limit: 30 })
            .then(data => {
                const map = {};
                (data || []).forEach(p => { map[p.itemId] = p.totalOrdered; });
                setPopularityMap(map);
            })
            .catch(() => {});
    }, [currentUser?.shopId, currentUser?.shop_id, activeBranchId]);

    const [customerSearchResults, setCustomerSearchResults] = useState([]);
    const [showCustomerDropdown, setShowCustomerDropdown] = useState(false);
    const [custSearchTerm, setCustSearchTerm] = useState("");
    const custSearchRef = useRef(null);

    // New customer dialog state
    const [showNewCustDialog, setShowNewCustDialog] = useState(false);
    const [newCustForm, setNewCustForm] = useState({ name: "", phone: "", email: "" });
    const [savingNewCust, setSavingNewCust] = useState(false);

    // Discount UI state
    const [discountInputType, setDiscountInputType] = useState("flat"); // 'flat' | 'percent'
    const [discountInputValue, setDiscountInputValue] = useState("");

    // Loyalty redemption state
    const [showLoyaltyModal, setShowLoyaltyModal] = useState(false);
    const [loyaltyPointsToRedeem, setLoyaltyPointsToRedeem] = useState("");
    const [loyaltySettings, setLoyaltySettings] = useState(null);
    const [isLoadingLoyalty, setIsLoadingLoyalty] = useState(false);

    const handleCustomerSearch = async (term, type) => {
        if (!term || term.trim().length < 1) {
            setCustomerSearchResults([]);
            return;
        }

        try {
            const params = {
                branchId: activeBranchId,
                search: term
            };
            const response = await customerService.getCustomers(params);
            // getCustomers returns { data: [...], pagination: {...} }
            const results = response?.data || (Array.isArray(response) ? response : []);
            setCustomerSearchResults(results);
            setShowCustomerDropdown(true);
        } catch (err) {
            console.error("Customer search failed:", err);
        }
    };

    const selectCustomer = (customer) => {
        setTakeawayCustName(customer?.name || "");
        setTakeawayCustPhone(customer.phone);
        setCustSearchTerm(customer.name || customer.phone || "");
        setSelectedCustomer(customer);
        setShowCustomerDropdown(false);
        setCustomerSearchResults([]);

        // Auto-apply discount if it exists
        if (customer.discountPercentage > 0) {
            setBillDiscount({ type: 'percent', value: customer.discountPercentage });
            setDiscountInputType('percent');
            setDiscountInputValue(String(customer.discountPercentage));
        } else {
            setBillDiscount({ type: 'flat', value: 0 });
            setDiscountInputValue("");
        }
    };

    const handleSaveNewCustomer = async (e) => {
        e.preventDefault();
        if (!newCustForm.name && !newCustForm.phone) return;
        setSavingNewCust(true);
        try {
            const created = await customerService.createCustomer({
                name: newCustForm.name,
                phone: newCustForm.phone,
                email: newCustForm.email || undefined,
                branchId: activeBranchId,
                status: 'ACTIVE'
            });
            selectCustomer(created);
            setShowNewCustDialog(false);
            setNewCustForm({ name: "", phone: "", email: "" });
            toast.success("Customer added and selected");
        } catch (err) {
            toast.error(err?.message || "Failed to create customer");
        } finally {
            setSavingNewCust(false);
        }
    };

    const applyDiscount = (type, raw) => {
        let val = parseFloat(raw);
        if (isNaN(val) || val < 0) val = 0;
        let cleanRaw = raw;
        if (type === 'percent' && val > 100) {
            val = 100;
            cleanRaw = "100";
            toast.error("Percentage discount cannot exceed 100%");
        }
        setDiscountInputType(type);
        setDiscountInputValue(raw === "" ? "" : cleanRaw);
        setBillDiscount({ type, value: val });
    };

    // Load loyalty settings
    useEffect(() => {
        const loadLoyaltySettings = async () => {
            if (!currentUser?.shopId) return;
            try {
                const settings = await loyaltyService.getSettings(currentUser.shopId);
                setLoyaltySettings(settings);
            } catch (error) {
                console.error('Failed to load loyalty settings:', error);
            }
        };
        loadLoyaltySettings();
    }, [currentUser?.shopId]);

    // Calculate max redeemable points based on bill total and settings
    const getMaxRedeemablePoints = () => {
        if (!selectedCustomer || !loyaltySettings) return 0;
        
        const availablePoints = selectedCustomer.loyaltyPoints || 0;
        const billTotal = actualBillDetails.subtotal || 0;
        
        // Calculate max discount allowed (based on maxRedemptionPercentage)
        const maxDiscount = (billTotal * (loyaltySettings.maxRedemptionPercentage || 100)) / 100;
        
        // Calculate max points that can be redeemed
        const maxPointsByDiscount = Math.floor(maxDiscount / (loyaltySettings.redemptionValue || 1));
        
        // Return the minimum of available points and max allowed points
        return Math.min(availablePoints, maxPointsByDiscount);
    };

    const handleUseLoyaltyPoints = async () => {
        const pointsToUse = parseInt(loyaltyPointsToRedeem) || 0;
        
        if (pointsToUse < (loyaltySettings?.minPointsToRedeem || 10)) {
            toast.error(`Minimum ${loyaltySettings?.minPointsToRedeem || 10} points required`);
            return;
        }

        const maxPoints = getMaxRedeemablePoints();
        if (pointsToUse > maxPoints) {
            toast.error(`Maximum ${maxPoints} points can be redeemed`);
            return;
        }

        if (pointsToUse > (selectedCustomer?.loyaltyPoints || 0)) {
            toast.error('Insufficient loyalty points');
            return;
        }

        // Calculate discount amount
        const discountAmount = pointsToUse * (loyaltySettings?.redemptionValue || 1);
        
        // Apply as loyalty discount (separate from customer discount)
        setLoyaltyDiscount({ points: pointsToUse, amount: discountAmount });
        
        setShowLoyaltyModal(false);
        setLoyaltyPointsToRedeem("");
        
        toast.success(`${pointsToUse} points redeemed! ${formatCurrency(discountAmount)} off your bill`, {
            icon: '🎁',
            duration: 3000
        });
    };

    // Debounced AI/Backend search
    useEffect(() => {
        const term = (orderSearch || "").trim();

        // If search cleared or too short, go back to local menu
        if (term.length < 2) {
            setRemoteMenu(null);
            setIsSearchingRemote(false);
            return;
        }

        let cancelled = false;
        setIsSearchingRemote(true);

        const handle = setTimeout(async () => {
            try {
                const payload = {
                    page: 1,
                    limit: 200,
                    search: term,
                    filters: {
                        shopId: currentUser?.shop_id,
                        branchId: activeBranchId || null,
                        isActive: true, // Should probably always be true in search too
                    },
                };

                const response = await itemService.getItems(payload);
                if (cancelled) return;

                const items = (response?.data || []).filter(item => isItemTypeAllowedOnSale(item, settings));

                const mapped = items.map((item) => ({
                    ...item,
                    id: item._id || item.id,
                    price: item.pricing?.sellingPrice ?? item.price ?? 0,
                    pricePerUnit: item.pricing?.sellingPrice ?? item.price ?? 0,
                    sellingPrice: item.pricing?.sellingPrice ?? item.price ?? 0,
                    category: item.categoryId?.name || item.category || "Others",
                    unitName: item.unitId?.name || item.unitName || "Unit",
                    sellingType: item.weightBased
                        ? "Weight"
                        : item.sellingType || "Standard",
                    unitId: item.unitId,
                    secondaryUnitId: item.secondaryUnitId,
                    secondaryUnitName: item.secondaryUnitId?.name || "",
                    conversionFactor: item.conversionFactor || 1,
                    selectedUnit: item.defaultSalesUnit || "PRIMARY",
                    quantityOnHand: item.quantityOnHand ?? 0,
                }));

                setRemoteMenu(mapped);
                setBaseStockMap((prev) => ({ ...prev, ...buildBaseStockMap(mapped) }));
            } catch (err) {
                console.error("Failed to AI-search menu:", err);
                setRemoteMenu(null);
            } finally {
                if (!cancelled) setIsSearchingRemote(false);
            }
        }, 400);

        return () => {
            cancelled = true;
            clearTimeout(handle);
        };
    }, [orderSearch, currentUser?.shop_id, activeBranchId, settings]);

    const activeMenu = useMemo(() => {
        const rawActiveMenu = remoteMenu || localMenu || menu || [];
        return rawActiveMenu.filter(item => isItemTypeAllowedOnSale(item, settings));
    }, [remoteMenu, localMenu, menu, settings]);

    const currentOrder = useMemo(() => (
        isTakeaway
            ? takeawayOrder
            : tables.find((t) => String(t.id) === String(activeTableId) || String(t._id) === String(activeTableId))?.order || { items: [] }
    ), [isTakeaway, takeawayOrder, tables, activeTableId]);

    // Sync KOT status for active order from backend/KDS
    useEffect(() => {
        if (!currentOrder?.isSentToKOT || !currentOrder?.orderId) return;

        let active = true;
        const syncKOTStatus = async () => {
            try {
                const branchId = activeBranchId || currentUser?.branchId || currentUser?.branch_id;
                if (!branchId) return;
                const res = await api.get('/kitchen/kots', { params: { branchId } });
                if (!active) return;
                const kots = res?.data || res || [];
                const orderKots = (kots || []).filter(kot => {
                    const oid = kot.orderId?._id || kot.orderId;
                    return String(oid) === String(currentOrder.orderId);
                });
                if (orderKots.length === 0) return;

                let computedStatus = "preparing";
                if (orderKots.some(k => k.status === "PREPARING" || k.status === "PENDING")) {
                    computedStatus = "preparing";
                } else if (orderKots.every(k => k.status === "SERVED" || k.status === "COMPLETED")) {
                    computedStatus = "served";
                } else if (orderKots.every(k => k.status === "READY" || k.status === "SERVED" || k.status === "COMPLETED")) {
                    computedStatus = "ready";
                }

                if (computedStatus !== currentOrder.kotStatus) {
                    setTakeawayOrder(prev => ({
                        ...prev,
                        kotStatus: computedStatus
                    }));
                }
            } catch (err) {
                console.error("Failed to sync KOT status:", err);
            }
        };

        syncKOTStatus();
        const interval = setInterval(syncKOTStatus, 6000);
        return () => {
            active = false;
            clearInterval(interval);
        };
    }, [currentOrder?.isSentToKOT, currentOrder?.orderId, currentOrder?.kotStatus, activeBranchId, currentUser, setTakeawayOrder]);

    // Deduplicate cart items for display
    const deduplicatedOrderItems = useMemo(() => {
        const items = currentOrder?.items || [];
        if (items.length === 0) return items;
        
        const itemMap = new Map();
        
        items.forEach((item, originalIndex) => {
            const itemId = String(item._id || item.id);
            const extrasKey = (item.selectedExtras || [])
                .map(e => `${e.name}-${e.quantity}`)
                .sort()
                .join("|");
            const variantKey = item.selectedVariant ? item.selectedVariant.name : "std";
            const groupKey = `${itemId}|${variantKey}|${extrasKey}`;
            
            if (itemMap.has(groupKey)) {
                // Merge quantities - keep track of first index for updates
                const existing = itemMap.get(groupKey);
                existing.quantity += item.quantity;
                if (!existing.originalIndices) {
                    existing.originalIndices = [existing._originalIndex];
                }
                existing.originalIndices.push(originalIndex);
            } else {
                // Add new entry (clone to avoid mutation) and track original index
                itemMap.set(groupKey, { ...item, _originalIndex: originalIndex, originalIndices: [originalIndex] });
            }
        });
        
        return Array.from(itemMap.values());
    }, [currentOrder?.items]);

    const allCartItems = useMemo(() => collectOpenCartItems({
        currentOrderItems: currentOrder?.items || [],
        isTakeaway,
        tabs,
        activeTabId,
        tables,
        activeTableId,
    }), [currentOrder?.items, isTakeaway, tabs, activeTabId, tables, activeTableId]);

    const displayMenu = useMemo(
        () => applyCartStockToMenu(activeMenu, allCartItems, baseStockMap),
        [activeMenu, allCartItems, baseStockMap],
    );

    const handleInitiateAddItem = useCallback((menuItem, quantity = 1, preselectedVariant = null) => {
        if (!canAddToCart(menuItem, allCartItems, baseStockMap, quantity, preselectedVariant)) {
            toast.error(`Insufficient stock for ${menuItem.name}`);
            return;
        }
        initiateAddItem(menuItem, quantity, preselectedVariant);
    }, [allCartItems, baseStockMap, initiateAddItem]);

    const handleUpdateItemQuantity = useCallback((itemIndex, delta) => {
        if (delta > 0) {
            const item = currentOrder?.items?.[itemIndex];
            if (item) {
                const addQty = item.sellingType === "Weight" ? delta * 0.25 : delta;
                if (!canAddToCart(item, allCartItems, baseStockMap, addQty, item.selectedVariant)) {
                    toast.error(`Insufficient stock for ${item.name}`);
                    return;
                }
            }
        }
        updateItemQuantity(itemIndex, delta);
    }, [allCartItems, baseStockMap, currentOrder?.items, updateItemQuantity]);

    const handleRemoveItem = useCallback((itemIndex) => {
        setQtyInputs({});
        setPriceInputs({});
        if (removeItemFromCart) {
            removeItemFromCart(itemIndex);
        } else {
            const item = currentOrder?.items?.[itemIndex];
            if (item) {
                updateItemQuantity(itemIndex, -item.quantity);
            }
        }
    }, [currentOrder?.items, removeItemFromCart, updateItemQuantity]);

    const handleSetExactItemQuantity = useCallback((itemIndex, exactQty) => {
        let q = parseFloat(exactQty);
        if (isNaN(q) || q <= 0) return;

        const currentItem = currentOrder?.items?.[itemIndex];
        if (currentItem && updateItemQuantity) {
            const currentPaidQty = currentItem.paidQuantity !== undefined ? currentItem.paidQuantity : currentItem.quantity;
            const delta = q - currentPaidQty;
            if (Math.abs(delta) > 0.0001) {
                updateItemQuantity(itemIndex, delta);
            }
            return;
        }

        if (setTakeawayOrder) {
            setTakeawayOrder((prev) => {
                const items = [...(prev?.items || [])];
                const item = items[itemIndex];
                if (!item) return prev;

                const baseUpdated = {
                    ...item,
                    quantity: q,
                    paidQuantity: q,
                };
                const updatedItem = syncItemBogoQuantity ? syncItemBogoQuantity(baseUpdated, offers) : baseUpdated;
                items[itemIndex] = updatedItem;
                return {
                    ...prev,
                    items,
                };
            });
        }
    }, [currentOrder?.items, updateItemQuantity, setTakeawayOrder, offers]);

    const handleCommitQuantity = useCallback((item, idx, rawValue) => {
        const targetIdx = item._originalIndex !== undefined ? item._originalIndex : idx;
        const itemKey = (item.id || item._id || 'item') + '_' + idx;
        let parsed = parseFloat(rawValue);

        if (isNaN(parsed) || parsed <= 0) {
            setQtyInputs(prev => {
                const next = { ...prev };
                delete next[itemKey];
                return next;
            });
            return;
        }

        if (item.sellingType === "Weight" && item.enteredUnit === "g") {
            parsed = parsed / 1000;
        }

        if (parsed > item.quantity) {
            const addQty = parsed - item.quantity;
            if (!canAddToCart(item, allCartItems, baseStockMap, addQty, item.selectedVariant)) {
                toast.error(`Insufficient stock for ${item.name}`);
                setQtyInputs(prev => {
                    const next = { ...prev };
                    delete next[itemKey];
                    return next;
                });
                return;
            }
        }

        handleSetExactItemQuantity(targetIdx, parsed);
        setQtyInputs(prev => {
            const next = { ...prev };
            delete next[itemKey];
            return next;
        });
    }, [allCartItems, baseStockMap, handleSetExactItemQuantity]);

    const handleOpenItemEditModal = useCallback((item, idx) => {
        const targetIdx = item._originalIndex !== undefined ? item._originalIndex : idx;
        setEditingCartItem(item);
        setEditingCartIndex(targetIdx);
    }, []);

    const handleSaveItemEdit = useCallback((editedData) => {
        if (editingCartIndex === null) return;

        // Clear cached inline stepper and price inputs to ensure newly saved values show immediately
        setQtyInputs({});
        setPriceInputs({});

        if (onUpdateOrderItem) {
            onUpdateOrderItem(editingCartIndex, editedData, editingCartItem?.originalIndices);
        } else {
            const updateList = (items = []) => {
                const list = [...items];
                const target = list[editingCartIndex];
                if (!target) return list;

                const basePrice = Number(editedData.price) >= 0 ? Number(editedData.price) : (target.price || 0);
                const qty = Number(editedData.quantity) > 0 ? Number(editedData.quantity) : (target.quantity || 1);

                const updated = {
                    ...target,
                    quantity: qty,
                    paidQuantity: qty,
                    price: basePrice,
                    sellingPrice: basePrice,
                    pricePerUnit: basePrice,
                    pricing: target.pricing ? { ...target.pricing, sellingPrice: basePrice } : { sellingPrice: basePrice },
                    selectedVariant: editedData.selectedVariant !== undefined ? editedData.selectedVariant : target.selectedVariant,
                    itemDiscount: editedData.itemDiscount !== undefined ? editedData.itemDiscount : target.itemDiscount,
                    itemDiscountType: editedData.itemDiscountType || target.itemDiscountType || 'percent',
                    suggestion: editedData.suggestion !== undefined ? editedData.suggestion : (target.suggestion || ''),
                    selectedUnit: editedData.selectedUnit || target.selectedUnit,
                    enteredUnit: editedData.enteredUnit !== undefined ? editedData.enteredUnit : target.enteredUnit,
                };
                if (updated.selectedVariant) {
                    updated.selectedVariant = {
                        ...updated.selectedVariant,
                        price: basePrice
                    };
                }
                if (updated.sellingType === "Weight") {
                    updated.pricePerUnit = basePrice;
                }

                const synced = syncItemBogoQuantity ? syncItemBogoQuantity(updated, offers) : updated;

                if (Array.isArray(editingCartItem?.originalIndices) && editingCartItem.originalIndices.length > 1) {
                    const indicesToRemove = new Set(editingCartItem.originalIndices.filter(i => i !== editingCartIndex));
                    const filtered = list.filter((_, idx) => !indicesToRemove.has(idx));
                    const newTargetIdx = filtered.findIndex((item, idx) => idx === editingCartIndex || (item.id === target.id && item._id === target._id));
                    if (newTargetIdx !== -1) {
                        filtered[newTargetIdx] = synced;
                    } else {
                        filtered[editingCartIndex] = synced;
                    }
                    return filtered;
                }

                list[editingCartIndex] = synced;
                return list;
            };

            if (isTakeaway || !activeTableId) {
                if (setTakeawayOrder) {
                    setTakeawayOrder((prev) => ({
                        ...prev,
                        items: updateList(prev?.items || [])
                    }));
                }
            } else if (setTables && activeTableId) {
                setTables((prev) =>
                    prev.map((t) => {
                        if (String(t.id) === String(activeTableId) || String(t._id) === String(activeTableId)) {
                            const newItems = updateList(t.order?.items || []);
                            return {
                                ...t,
                                status: newItems.length > 0 ? "occupied" : "available",
                                order: {
                                    ...(t.order || {}),
                                    items: newItems,
                                    _localDraftPending: true
                                }
                            };
                        }
                        return t;
                    })
                );
            }
        }

        setEditingCartItem(null);
        setEditingCartIndex(null);
    }, [editingCartIndex, editingCartItem, onUpdateOrderItem, isTakeaway, activeTableId, setTakeawayOrder, setTables, offers]);

    const sourceMenuItem = useMemo(() => {
        if (!editingCartItem) return null;
        const targetId = editingCartItem._id || editingCartItem.id || editingCartItem.itemId;
        return (displayMenu || []).find(m => String(m._id || m.id) === String(targetId)) || editingCartItem;
    }, [editingCartItem, displayMenu]);

    // Global Barcode Listener for POS
    const handleBarcodeSearch = useCallback(async (code) => {
        if (!code) return;
        
        const cleanCode = String(code).trim().toLowerCase();
        let matchedVariant = null;

        const found = displayMenu.find(it => {
            if ((it.itemCode && String(it.itemCode).toLowerCase() === cleanCode) ||
                (it.barcode && String(it.barcode).toLowerCase() === cleanCode)) {
                return true;
            }
            const variant = (it.portionPricing || []).find(
                (p) => p.barcode && String(p.barcode).toLowerCase() === cleanCode
            );
            if (variant) {
                matchedVariant = variant;
                return true;
            }
            return false;
        });

        if (found) {
            handleInitiateAddItem(found, 1, matchedVariant);
            const label = matchedVariant ? `${found.name} (${matchedVariant.name})` : found.name;
            toast.success(`Added ${label} to cart`, {
                icon: '🛒',
                duration: 2000,
                style: {
                    borderRadius: '12px',
                    background: '#333',
                    color: '#fff',
                    fontWeight: '900',
                    textTransform: 'uppercase',
                    fontSize: '12px'
                },
            });
            return;
        }

        // 2. Fallback: Search via API (maybe item is not in local menu yet)
        try {
            const response = await itemService.getItems({
                limit: 1,
                filters: {
                    shopId: currentUser?.shopId || currentUser?.shop_id,
                    branchId: activeBranchId || undefined,
                    $or: [
                        { itemCode: code },
                        { barcode: code },
                        { "portionPricing.barcode": code }
                    ]
                }
            });
            const itemsList = response.data || response.items || response;
            const itemsArray = Array.isArray(itemsList) ? itemsList : (itemsList.data ? itemsList.data : []);
            const foundRemote = itemsArray[0];

            if (foundRemote) {
                const matchedRemoteVariant = (foundRemote.portionPricing || []).find(
                    (p) => p.barcode && String(p.barcode).toLowerCase() === cleanCode
                );
                // Normalize for POS
                const normalizedItem = {
                    ...foundRemote,
                    id: foundRemote._id || foundRemote.id,
                    price: foundRemote.pricing?.sellingPrice ?? foundRemote.price ?? 0,
                    category: foundRemote.categoryId?.name || foundRemote.category || "Others",
                    unitName: foundRemote.unitId?.name || foundRemote.unitName || "Unit",
                    quantityOnHand: foundRemote.quantityOnHand ?? 0,
                    itemType: foundRemote.itemType,
                    stockSettings: foundRemote.stockSettings,
                };
                handleInitiateAddItem(normalizedItem, 1, matchedRemoteVariant);
                const label = matchedRemoteVariant ? `${normalizedItem.name} (${matchedRemoteVariant.name})` : normalizedItem.name;
                toast.success(`Added ${label} to cart`, { icon: '🛒' });
            } else {
                toast.error(`Code "${code}" not found`);
            }
        } catch (error) {
            console.error("POS Barcode search failed:", error);
            toast.error(`Search failed for "${code}"`);
        }
    }, [displayMenu, handleInitiateAddItem, currentUser?.shop_id, currentUser?.shopId, activeBranchId]);

    useEffect(() => {
        const handleKeyDown = (e) => {
            const currentTime = Date.now();
            
            // If more than 50ms between keys, it's likely manual typing
            // Scanners usually pulse at 10-30ms
            if (currentTime - lastScanKeyTimeRef.current > 50) {
                scanBufferRef.current = "";
            }

            lastScanKeyTimeRef.current = currentTime;

            if (e.key === 'Enter' || e.key === 'Tab') {
                if (scanBufferRef.current.length >= 3) {
                    // Prevent default only if we have a valid buffer that looks like a barcode
                    // This prevents accidental submission of other forms
                    const code = scanBufferRef.current;
                    scanBufferRef.current = "";
                    e.preventDefault();
                    handleBarcodeSearch(code);
                } else {
                    scanBufferRef.current = "";
                }
            } else if (e.key.length === 1) {
                scanBufferRef.current += e.key;
            }
        };

        window.addEventListener('keydown', handleKeyDown, true); // Use capture phase to catch it early
        return () => window.removeEventListener('keydown', handleKeyDown, true);
    }, [handleBarcodeSearch]);

    // Derive categories dynamically from the menu prop (already normalized in AppContent)
    const categories = ["All", ...new Set(displayMenu.map((item) => item.category || "Others"))];

    const activeTable = !isTakeaway && activeTableId ? tables.find((t) => String(t.id) === String(activeTableId) || String(t._id) === String(activeTableId)) : null;
    const displayTitle = activeTable
        ? (activeTable.name || `Table ${activeTable.tableNumber}`)
        : orderTypeLabels[currentOrder.orderType] || "POS Order";

    const isSentToKOT = currentOrder.isSentToKOT;
    const hasPendingKitchenItems = (currentOrder.items || []).some((item) => {
        const previouslySent = item.sentQuantity || 0;
        return (item.quantity || 0) - previouslySent > 0;
    });

    const billDetails = calculateBillDetails(
        currentOrder.items,
        billDiscount,
        settings?.defaultTaxPercent || 0,
        false,
        isTakeaway ? exchangeCredit : 0
    );
    const actualBillDetails = billDetails;

    const finalBillDetails = loyaltyDiscount.amount > 0 ? {
        ...billDetails,
        finalTotal: Math.max(0, billDetails.finalTotal - loyaltyDiscount.amount)
    } : billDetails;

    const appliedOfferIds = (finalBillDetails.appliedOffers || []).map(o => String(o.offerId || o.id));
    const availableUnappliedOffers = (offers || []).filter(o => {
        if (o.isActive === false) return false;
        const oId = String(o._id || o.id);
        return !appliedOfferIds.includes(oId);
    });

    const shouldShowPosTabBar = isTakeaway && !activeTableId && (currentOrder?.orderType !== 'DINE_IN') && !isInlineCheckout;

    return (
        <div className={`flex flex-col h-full overflow-hidden ${theme.pageBg} relative`}>
            {/* Mobile / Tablet POS Tab Bar — in normal document flow so it NEVER overlaps or hides the Cart button */}
            {shouldShowPosTabBar && (
                <div className="lg:hidden w-full px-2 py-1 shrink-0 bg-slate-200/90 dark:bg-slate-900/90 border-b border-slate-300 dark:border-slate-800 flex justify-center z-10">
                    <PosTabBar view={view || (isTakeaway ? 'takeaway' : 'direct-sale')} isMobile={true} />
                </div>
            )}

            {/* Mobile/Tablet Tab Switcher — visible below lg, completely unobstructed */}
            <div className={`lg:hidden flex p-2 ${theme.surfaceBg} border-b ${theme.borderLight} gap-2 shrink-0 z-10`}>
                <button
                    onClick={() => setMobileOrderTab("menu")}
                    className={`flex-1 py-2 rounded-lg font-bold text-sm flex items-center justify-center gap-2 ${mobileOrderTab === "menu" ? "bg-indigo-600 text-white" : `${theme.sectionBg} ${theme.textMuted}`
                        }`}
                >
                    <MenuIcon size={16} /> Menu
                </button>
                <button
                    onClick={() => setMobileOrderTab("cart")}
                    className={`flex-1 py-2 rounded-lg font-bold text-sm flex items-center justify-center gap-2 ${mobileOrderTab === "cart" ? "bg-indigo-600 text-white" : `${theme.sectionBg} ${theme.textMuted}`
                        }`}
                >
                    <ShoppingCart size={16} /> Cart
                    {currentOrder.items.length > 0 && (
                        <span className="bg-red-500 text-white text-[10px] w-5 h-5 rounded-full flex items-center justify-center ml-1">
                            {currentOrder.items.length}
                        </span>
                    )}
                </button>
            </div>

            {/* Desktop Overlay POS Tab Bar with max-width constraint — never expands over header or cart */}
            {shouldShowPosTabBar && (
                <div className="hidden lg:block absolute top-2 left-1/2 -translate-x-1/2 z-50 pointer-events-none max-w-[calc(100%-480px)]">
                    <PosTabBar view={view || (isTakeaway ? 'takeaway' : 'direct-sale')} />
                </div>
            )}

            {isInlineCheckout && window.innerWidth >= 1024 ? (
                <InlineReviewBill
                    onBack={() => setIsInlineCheckout(false)}
                    isTakeaway={isTakeaway}
                    activeTableId={activeTableId}
                    tableName={activeTable ? activeTable.name : ""}
                    orderItems={currentOrder.items}
                    settings={settings}
                    onFinalizePayment={async (method, billDetails, totalPaid, custName, custPhone, payments) => {
                        let res = null;
                        if (onFinalizePayment) {
                            res = await onFinalizePayment(method, billDetails, totalPaid, custName, custPhone, payments);
                        }
                        setIsInlineCheckout(false);
                        return res;
                    }}
                    onPrintBill={handlePrintReceipt}
                    hasPermission={hasPermission}
                    hasPermissionFor={hasPermissionFor}
                    takeawayCustName={takeawayCustName}
                    setTakeawayCustName={setTakeawayCustName}
                    takeawayCustPhone={takeawayCustPhone}
                    setTakeawayCustPhone={setTakeawayCustPhone}
                    updateItemQuantity={updateItemQuantity}
                    removeItemFromCart={removeItemFromCart}
                    calculateItemTotal={calculateItemTotal}
                    calculateBillDetails={calculateBillDetails}
                    formatCurrency={formatCurrency}
                    orderType={displayTitle}
                    billDiscount={billDiscount}
                    loyaltyDiscount={loyaltyDiscount}
                    selectedCustomer={selectedCustomer}
                />
            ) : (
                <div className="flex-1 min-w-0 w-full flex flex-col lg:flex-row overflow-hidden">
                {/* Menu Section */}
                <div
                    className={`flex-1 min-w-0 ${theme.pageBg} flex flex-col min-h-0 ${mobileOrderTab === "cart" ? "hidden lg:flex" : "flex"
                        }`}
                >
                    {/* On small screens: entire section scrolls. On lg+: only grid scrolls */}
                    <div className="flex flex-col flex-1 min-h-0 min-w-0 overflow-y-auto lg:overflow-hidden custom-scrollbar p-2 sm:p-4">
                    {/* Breadcrumb — only shown for table orders */}
                    {!isTakeaway && (
                        <button
                            onClick={() => {
                                setIsTakeaway(false);
                                setView("tables");
                                navigate("/dininghall");
                            }}
                            className={`flex items-center gap-1.5 text-[11px] font-black uppercase tracking-widest mb-3 transition-colors hover:opacity-70 ${theme.textMuted} w-fit`}
                        >
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>
                            Dining Hall
                        </button>
                    )}
                    <div className="flex justify-between items-center mb-2 sm:mb-6 gap-2">
                        <h2 className={`text-lg sm:text-xl md:text-2xl font-black ${theme.textHeading}`}>
                            {displayTitle}
                        </h2>
                        <button
                            type="button"
                            onClick={() => setIsMenuQrOpen(true)}
                            disabled={!menuQrUrl}
                            className="relative z-20 inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-black shadow-sm transition-all active:scale-95 cursor-pointer shrink-0"
                            title="Download customer menu QR code"
                        >
                            <QrCode size={15} />
                            <span>Download Menu QR</span>
                        </button>
                    </div>

                    {isTakeaway && (
                        <div className="mb-2 sm:mb-4 relative">
                            {/* Single unified customer search */}
                            <div className="relative" ref={custSearchRef}>
                                {selectedCustomer ? (
                                    <div className={`space-y-2`}>
                                        <div className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border ${theme.borderLight} ${theme.inputBg}`}>
                                            <div className="min-w-0 flex-1">
                                                <span className={`font-black text-sm ${theme.textPrimary}`}>{selectedCustomer.name || selectedCustomer.phone}</span>
                                                {selectedCustomer.phone && <span className={`text-xs ml-2 ${theme.textMuted}`}>{selectedCustomer.phone}</span>}
                                            </div>
                                            <button
                                                onClick={() => {
                                                    setSelectedCustomer(null);
                                                    setTakeawayCustName("");
                                                    setTakeawayCustPhone("");
                                                    setCustSearchTerm("");
                                                    setBillDiscount({ type: 'flat', value: 0 });
                                                    setLoyaltyDiscount({ points: 0, amount: 0 }); // Clear loyalty discount
                                                    setDiscountInputValue("");
                                                }}
                                                className="text-gray-400 hover:text-red-500 flex-shrink-0"
                                            >
                                                <X size={16} />
                                            </button>
                                        </div>
                                        {/* Loyalty Points Display - Always show if customer is selected */}
                                        <div className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-gradient-to-r from-amber-50 to-orange-50 dark:from-amber-900/20 dark:to-orange-900/20 border border-amber-200 dark:border-amber-800`}>
                                            <div className="flex items-center gap-2">
                                                <div className="w-8 h-8 rounded-full bg-amber-500 flex items-center justify-center">
                                                    <Gift size={16} className="text-white" />
                                                </div>
                                                <div>
                                                    <p className={`text-xs font-bold ${theme.textMuted}`}>Loyalty Points</p>
                                                    <p className={`text-lg font-black ${theme.textPrimary}`}>{selectedCustomer.loyaltyPoints || 0} pts</p>
                                                </div>
                                            </div>
                                            {(selectedCustomer.loyaltyPoints || 0) >= 10 ? (
                                                <button
                                                    type="button"
                                                    onClick={() => setShowLoyaltyModal(true)}
                                                    className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-xs font-black transition-colors flex items-center gap-1"
                                                >
                                                    <Gift size={12} />
                                                    Use Points
                                                </button>
                                            ) : (
                                                <span className={`text-xs ${theme.textMuted}`}>Min: 10 pts</span>
                                            )}
                                        </div>
                                    </div>
                                ) : (
                                    <div className="flex items-center gap-2">
                                        <div className="relative flex-1">
                                            <Search className={`absolute left-3 top-1/2 -translate-y-1/2 ${theme.textMuted}`} size={15} />
                                            <input
                                                value={custSearchTerm}
                                                onChange={(e) => {
                                                    const v = e.target.value;
                                                    setCustSearchTerm(v);
                                                    setTakeawayCustName(v);
                                                    handleCustomerSearch(v, "name");
                                                }}
                                                onFocus={() => { if (custSearchTerm.length >= 1) setShowCustomerDropdown(true); }}
                                                onBlur={() => setTimeout(() => setShowCustomerDropdown(false), 200)}
                                                placeholder="Search customer by name or phone…"
                                                className={`w-full pl-9 pr-4 py-2.5 border ${theme.borderLight} rounded-xl outline-none text-sm ${theme.inputBg} ${theme.textPrimary}`}
                                            />
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                const isPhone = /^\d+$/.test(custSearchTerm.trim());
                                                setNewCustForm({
                                                    name: isPhone ? "" : custSearchTerm.trim(),
                                                    phone: isPhone ? custSearchTerm.trim() : "",
                                                    email: ""
                                                });
                                                setShowNewCustDialog(true);
                                            }}
                                            className="px-3 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black transition-all shadow-sm flex items-center gap-1.5 shrink-0"
                                            title="Add New Customer"
                                        >
                                            <UserPlus size={15} />
                                            <span className="hidden sm:inline">Add Customer</span>
                                        </button>
                                    </div>
                                )}

                                {/* Dropdown results */}
                                {showCustomerDropdown && !selectedCustomer && (
                                    <div className={`absolute top-full left-0 right-0 mt-1 ${theme.surfaceBg} border ${theme.borderLight} rounded-xl shadow-xl z-[60] overflow-hidden`}>
                                        {customerSearchResults.length > 0 ? (
                                            <div>
                                                <div className="max-h-52 overflow-y-auto">
                                                    {customerSearchResults.map(cust => (
                                                        <div
                                                            key={cust._id}
                                                            onMouseDown={() => selectCustomer(cust)}
                                                            className={`p-3 hover:bg-indigo-50 dark:hover:bg-indigo-900/20 cursor-pointer border-b ${theme.borderLight} last:border-0 flex items-center justify-between`}
                                                        >
                                                            <div className="flex-1">
                                                                <div className={`font-bold text-sm ${theme.textPrimary}`}>{cust.name}</div>
                                                                <div className={`text-xs ${theme.textMuted} flex items-center gap-2 flex-wrap`}>
                                                                    <span>{cust.phone}</span>
                                                                    {cust.discountPercentage > 0 && <span className="text-emerald-600">· {cust.discountPercentage}% disc</span>}
                                                                    {cust.loyaltyPoints > 0 && (
                                                                        <span className="flex items-center gap-1 text-amber-600">
                                                                            · <Gift size={10} /> {cust.loyaltyPoints} pts
                                                                        </span>
                                                                    )}
                                                                </div>
                                                            </div>
                                                            <Check size={14} className="text-indigo-500 opacity-0 group-hover:opacity-100" />
                                                        </div>
                                                    ))}
                                                </div>
                                                <div className={`p-2 border-t ${theme.borderLight} bg-gray-50/80 dark:bg-slate-900/80`}>
                                                    <button
                                                        onMouseDown={() => {
                                                            const isPhone = /^\d+$/.test(custSearchTerm.trim());
                                                            setNewCustForm({
                                                                name: isPhone ? "" : custSearchTerm.trim(),
                                                                phone: isPhone ? custSearchTerm.trim() : "",
                                                                email: ""
                                                            });
                                                            setShowCustomerDropdown(false);
                                                            setShowNewCustDialog(true);
                                                        }}
                                                        className="w-full flex items-center gap-2 px-3 py-2 rounded-xl bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 text-xs font-black hover:bg-indigo-100 transition-colors"
                                                    >
                                                        <Plus size={14} /> Add {custSearchTerm.trim() ? `"${custSearchTerm.trim()}"` : "New Customer"} as new customer
                                                    </button>
                                                </div>
                                            </div>
                                        ) : custSearchTerm.length >= 1 ? (
                                            <div className="p-3">
                                                <p className={`text-xs font-bold ${theme.textMuted} mb-2`}>No customer found for "{custSearchTerm}"</p>
                                                <button
                                                    onMouseDown={() => {
                                                        const isPhone = /^\d+$/.test(custSearchTerm.trim());
                                                        setNewCustForm({
                                                            name: isPhone ? "" : custSearchTerm.trim(),
                                                            phone: isPhone ? custSearchTerm.trim() : "",
                                                            email: ""
                                                        });
                                                        setShowCustomerDropdown(false);
                                                        setShowNewCustDialog(true);
                                                    }}
                                                    className="w-full flex items-center gap-2 px-3 py-2 rounded-xl bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 text-xs font-black hover:bg-indigo-100 transition-colors"
                                                >
                                                    <Plus size={14} /> Add "{custSearchTerm}" as new customer
                                                </button>
                                            </div>
                                        ) : null}
                                    </div>
                                )}
                            </div>

                            {/* New Customer Dialog */}
                            {showNewCustDialog && (
                                <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
                                    <div className={`w-full max-w-md rounded-3xl shadow-2xl ${theme.surfaceBg} border ${theme.borderLight}`}>
                                        <div className={`p-5 border-b ${theme.borderLight} flex items-center justify-between`}>
                                            <h3 className={`text-lg font-black ${theme.textHeading} flex items-center gap-2`}>
                                                <Plus size={18} className="text-indigo-600" /> Add New Customer
                                            </h3>
                                            <button onClick={() => setShowNewCustDialog(false)} className={`p-1.5 rounded-full ${theme.textMuted} hover:bg-gray-100 dark:hover:bg-gray-800`}><X size={18} /></button>
                                        </div>
                                        <form onSubmit={handleSaveNewCustomer} className="p-5 space-y-4">
                                            <div>
                                                <label className={`text-[10px] font-black uppercase tracking-widest ${theme.textMuted} block mb-1`}>Name *</label>
                                                <input
                                                    required
                                                    value={newCustForm.name}
                                                    onChange={e => setNewCustForm(f => ({ ...f, name: e.target.value }))}
                                                    placeholder="Customer name"
                                                    className={`w-full p-3 rounded-xl border outline-none font-bold ${theme.inputBg} ${theme.borderLight} ${theme.textPrimary}`}
                                                />
                                            </div>
                                            <div>
                                                <label className={`text-[10px] font-black uppercase tracking-widest ${theme.textMuted} block mb-1`}>Phone *</label>
                                                <input
                                                    required
                                                    value={newCustForm.phone}
                                                    onChange={e => setNewCustForm(f => ({ ...f, phone: e.target.value }))}
                                                    placeholder="Phone number"
                                                    className={`w-full p-3 rounded-xl border outline-none font-bold ${theme.inputBg} ${theme.borderLight} ${theme.textPrimary}`}
                                                />
                                            </div>
                                            <div>
                                                <label className={`text-[10px] font-black uppercase tracking-widest ${theme.textMuted} block mb-1`}>Email</label>
                                                <input
                                                    type="email"
                                                    value={newCustForm.email}
                                                    onChange={e => setNewCustForm(f => ({ ...f, email: e.target.value }))}
                                                    placeholder="Optional"
                                                    className={`w-full p-3 rounded-xl border outline-none font-bold ${theme.inputBg} ${theme.borderLight} ${theme.textPrimary}`}
                                                />
                                            </div>
                                            <div className="flex gap-3 pt-2">
                                                <button type="button" onClick={() => setShowNewCustDialog(false)} className={`flex-1 py-2.5 rounded-xl font-bold text-sm ${theme.textSecondary} ${theme.inputBg}`}>Cancel</button>
                                                <button type="submit" disabled={savingNewCust} className="flex-[2] py-2.5 rounded-xl font-black text-sm bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-60 flex items-center justify-center gap-2">
                                                    {savingNewCust && <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />}
                                                    Save & Select
                                                </button>
                                            </div>
                                        </form>
                                    </div>
                                </div>
                            )}
                        </div>
                    )}

                    {/* Search + view mode */}
                    <div className="flex items-center gap-2 sm:gap-3 mb-2 sm:mb-4">
                        <div className="relative flex-1">
                            <Search className={`absolute left-3 top-1/2 -translate-y-1/2 ${theme.textMuted}`} size={16} />
                            <input
                                value={orderSearch}
                                onChange={(e) => setOrderSearch(e.target.value)}
                                placeholder={listening ? "Listening..." : "Search menu..."}
                                className={`w-full pl-10 pr-10 py-2 sm:py-3 border ${theme.borderLight} rounded-xl outline-none focus:ring-2 focus:ring-indigo-500 text-sm ${theme.inputBg} ${theme.textPrimary}`}
                            />
                            {isSearchingRemote && (
                                <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-indigo-500 animate-spin" />
                            )}
                            {!isSearchingRemote && orderSearch && (
                                <button
                                    type="button"
                                    onClick={() => setOrderSearch("")}
                                    className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-gray-400 hover:text-gray-600"
                                >
                                    Clear
                                </button>
                            )}
                        </div>

                        {/* Voice Billing Button */}
                        {browserSupportsSpeechRecognition && (
                            <button
                                type="button"
                                onClick={listening ? stopListening : startListening}
                                disabled={isProcessingVoice}
                                className={`p-2 sm:p-3 rounded-xl flex items-center justify-center transition-all shrink-0 ${
                                    listening 
                                        ? 'bg-red-500 text-white shadow-lg shadow-red-500/30 animate-pulse' 
                                        : isProcessingVoice 
                                            ? 'bg-amber-500 text-white opacity-70' 
                                            : `bg-indigo-50 text-indigo-600 hover:bg-indigo-100 dark:bg-indigo-900/30 dark:text-indigo-400 dark:hover:bg-indigo-900/50`
                                }`}
                                title={listening ? "Click to process voice command" : "Start Voice Billing. E.g., '2 Pepsi', '1 Lays'"}
                            >
                                {isProcessingVoice ? <Loader2 size={20} className="animate-spin" /> : (listening ? <MicOff size={20} /> : <Mic size={20} />)}
                            </button>
                        )}

                        <div className={`inline-flex rounded-xl ${theme.surfaceBg} shadow-sm border ${theme.borderLight} overflow-hidden shrink-0`}>
                            <button
                                type="button"
                                onClick={() => setViewMode("grid")}
                                className={`px-2 sm:px-3 py-2 text-xs font-semibold flex items-center gap-1 ${viewMode === "grid"
                                    ? "bg-indigo-600 text-white"
                                    : `${theme.textMuted} hover:${theme.sectionBg}`
                                    }`}
                            >
                                <LayoutGrid size={14} />
                                <span className="hidden sm:inline">Grid</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => setViewMode("list")}
                                className={`px-2 sm:px-3 py-2 text-xs font-semibold flex items-center gap-1 border-l ${theme.borderLight} ${viewMode === "list"
                                    ? "bg-indigo-600 text-white"
                                    : `${theme.textMuted} hover:${theme.sectionBg}`
                                    }`}
                            >
                                <ListIcon size={14} />
                                <span className="hidden sm:inline">List</span>
                            </button>
                        </div>

                        {/* Sort buttons */}
                        <div className={`inline-flex rounded-xl ${theme.surfaceBg} shadow-sm border ${theme.borderLight} overflow-hidden shrink-0`}>
                            {[
                                { key: 'popular', icon: <Flame size={13} />, label: 'Hot' },
                                { key: 'name',    icon: <ArrowUpDown size={13} />, label: 'Name' },
                                { key: 'stock',   icon: <ArrowUpDown size={13} />, label: 'Stock' },
                            ].map((s, i) => (
                                <button
                                    key={s.key}
                                    type="button"
                                    onClick={() => setSortMode(s.key)}
                                    className={`px-2 sm:px-3 py-2 text-xs font-semibold flex items-center gap-1 ${i > 0 ? `border-l ${theme.borderLight}` : ''} ${sortMode === s.key ? 'bg-indigo-600 text-white' : `${theme.textMuted} hover:${theme.sectionBg}`}`}
                                    title={`Sort by ${s.label}`}
                                >
                                    {s.icon}
                                    <span className="hidden sm:inline">{s.label}</span>
                                </button>
                            ))}
                        </div>
                    </div>

                    <div className="flex gap-1.5 sm:gap-2 overflow-x-auto pb-1 sm:pb-3 shrink-0 no-scrollbar">
                        {categories.map((cat) => {
                            const catCount = cat === "All"
                                ? activeMenu.length
                                : activeMenu.filter(i => i.category === cat).length;
                            return (
                                <button
                                    key={cat}
                                    onClick={() => setActiveMenuCategory(cat)}
                                    className={`px-3 sm:px-4 py-1.5 sm:py-2 rounded-full font-bold whitespace-nowrap transition-all border-2 text-xs sm:text-sm flex items-center gap-1.5 ${activeMenuCategory === cat
                                        ? "bg-indigo-600 border-indigo-600 text-white shadow-md"
                                        : `${theme.surfaceBg} ${theme.borderLight} ${theme.textMuted}`
                                        }`}
                                >
                                    {cat}
                                    <span className={`text-[10px] font-black px-1.5 py-0.5 rounded-full ${activeMenuCategory === cat ? 'bg-white/25 text-white' : `${theme.pageBg} ${theme.textSecondary}`}`}>
                                        {catCount}
                                    </span>
                                </button>
                            );
                        })}
                    </div>

                    {/* Available item count bar */}
                    {!isMenuLoading && (() => {
                        const filtered = activeMenu.filter(i =>
                            activeMenuCategory === "All" || i.category === activeMenuCategory
                        );
                        const inStock = filtered.filter(i => (i.quantityOnHand || i.openingStock || 0) > 0).length;
                        const outOfStock = filtered.length - inStock;
                        return (
                            <div className="flex items-center gap-3 text-[11px] font-black shrink-0">
                                <span className={`${theme.textSecondary}`}>
                                    <span className="text-indigo-500">{filtered.length}</span> items
                                </span>
                                {inStock > 0 && (
                                    <span className="flex items-center gap-1 text-emerald-500">
                                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 inline-block" />
                                        {inStock} in stock
                                    </span>
                                )}
                                {outOfStock > 0 && (
                                    <span className={`flex items-center gap-1 ${theme.textMuted}`}>
                                        <span className="w-1.5 h-1.5 rounded-full bg-gray-400 inline-block" />
                                        {outOfStock} out of stock
                                    </span>
                                )}
                            </div>
                        );
                    })()}

                    <div
                        className={`${viewMode === "grid"
                            ? "grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-4 xl:grid-cols-4 2xl:grid-cols-4 gap-2.5 items-start content-start min-w-0"
                            : "flex flex-col gap-2 md:gap-3 min-w-0"
                            } pr-1 lg:overflow-y-auto lg:flex-1 lg:min-h-0 custom-scrollbar mt-2 min-h-[320px] lg:min-h-0`}
                    >
                        {isMenuLoading ? (
                            <div className="col-span-full py-20 flex flex-col items-center justify-center gap-4">
                                <Loader2 className="h-10 w-10 text-indigo-500 animate-spin" />
                                <p className={`font-bold ${theme.textSecondary}`}>Refreshing Fresh Menu...</p>
                            </div>
                        ) : (
                            displayMenu
                                .filter((item) =>
                                    activeMenuCategory === "All" ||
                                    item.category === activeMenuCategory
                                )
                                .map(item => ({ ...item, _orderCount: popularityMap[item.id || item._id] || 0 }))
                                .sort((a, b) => {
                                    if (sortMode === 'popular') {
                                        // Primary: most ordered first; secondary: in-stock first
                                        if (b._orderCount !== a._orderCount) return b._orderCount - a._orderCount;
                                        const aStock = (a.quantityOnHand || a.openingStock || 0) > 0;
                                        const bStock = (b.quantityOnHand || b.openingStock || 0) > 0;
                                        if (aStock && !bStock) return -1;
                                        if (!aStock && bStock) return 1;
                                        return 0;
                                    }
                                    if (sortMode === 'name') return (a.name || '').localeCompare(b.name || '');
                                    if (sortMode === 'stock') {
                                        const aQ = a.quantityOnHand || a.openingStock || 0;
                                        const bQ = b.quantityOnHand || b.openingStock || 0;
                                        return bQ - aQ;
                                    }
                                    return 0;
                                })
                                .map((item) => {
                                    const isHot = item._orderCount > 0 && popularityMap[item.id || item._id] > 0;
                                    const itemId = item.id || item._id;
                                    const isExpanded = expandedItemId === itemId;

                                    return (
                                        <div
                                            key={itemId}
                                            className={`relative transition-all duration-300 ${
                                                isExpanded ? "col-span-2 shadow-xl z-20 min-h-[210px]" : "col-span-1 h-full"
                                            }`}
                                        >
                                            {isHot && !isExpanded && (
                                                <div className="absolute top-1.5 left-1.5 z-10 flex items-center gap-0.5 bg-orange-500 text-white text-[9px] font-black px-1.5 py-0.5 rounded-full shadow-md pointer-events-none">
                                                    <Flame size={9} /> HOT
                                                </div>
                                            )}
                                            <FoodItemCard
                                                item={item}
                                                formatCurrency={formatCurrency}
                                                onSelect={(item, variant) => handleInitiateAddItem(item, 1, variant)}
                                                onOpenQuickView={(item) => setQuickViewItem(item)}
                                                isExpanded={isExpanded}
                                                onToggleExpand={() => setExpandedItemId(prev => prev === itemId ? null : itemId)}
                                                viewMode={viewMode}
                                                disabled={false}
                                            />
                                        </div>
                                    );
                                })
                        )}
                    </div>
                    </div>{/* end scroll wrapper */}
                </div>

                {/* Cart Section */}
                <div
                    className={`w-full lg:w-[360px] xl:w-[380px] 2xl:w-[440px] ${theme.surfaceBg} border-t lg:border-t-0 lg:border-l ${theme.borderLight} flex flex-col shrink-0 lg:h-full ${mobileOrderTab === "menu" ? "hidden lg:flex" : "flex h-full"
                        }`}
                >
                    <div className={`p-3 xl:p-6 border-b ${theme.borderLight} ${theme.surfaceBg} z-10 flex justify-between items-center`}>
                        <h3 className={`text-lg md:text-xl font-black ${theme.textPrimary}`}>Order Summary</h3>
                        <div className="flex items-center gap-2">
                            <button
                                className="p-2 bg-gray-100 hover:bg-gray-200 rounded-lg text-gray-600"
                                title="Print Receipt"
                                onClick={handlePrintReceipt}
                            >
                                <Printer size={20} />
                            </button>
                            {isSentToKOT && (
                                <span className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-black uppercase tracking-wider shadow-sm ${
                                    currentOrder.kotStatus === 'preparing' 
                                        ? 'bg-amber-500 text-white dark:bg-amber-950/60 dark:text-amber-300 border border-amber-400 animate-pulse' 
                                        : currentOrder.kotStatus === 'served'
                                        ? 'bg-blue-600 text-white dark:bg-blue-950/60 dark:text-blue-300 border border-blue-400'
                                        : 'bg-emerald-600 text-white dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-400'
                                }`}>
                                    <Check size={13} className="shrink-0 stroke-[3]" />
                                    <span>KOT SENT ({currentOrder.kotStatus === 'preparing' ? "Preparing" : currentOrder.kotStatus === 'served' ? "Served" : "Ready"})</span>
                                </span>
                            )}
                        </div>
                    </div>

                    <div className="flex-1 overflow-y-auto p-3">
                        {currentOrder.items.length === 0 ? (
                            <div className="py-20 flex flex-col items-center justify-center text-gray-300 gap-2 border-2 border-dashed rounded-3xl m-2">
                                <Utensils size={32} />
                                <p className={`text-sm font-bold uppercase tracking-widest ${theme.textMuted}`}>Cart is empty</p>
                            </div>
                        ) : (
                            <div className="space-y-3">
                                {deduplicatedOrderItems.map((item, idx) => {
                                    const itemTotal = calculateItemTotal(item);
                                    const baseUnitPrice = item.selectedVariant 
                                        ? item.selectedVariant.price 
                                        : (item.sellingType === "Weight" ? (item.pricePerUnit || item.sellingPrice || item.price || 0) : (item.sellingPrice || item.price || 0));
                                    const isZeroPrice = itemTotal <= 0 || baseUnitPrice <= 0;
                                    const itemKey = (item.id || item._id || 'item') + '_' + idx;
                                    const currentInputVal = priceInputs[itemKey] !== undefined ? priceInputs[itemKey] : "";

                                    return (
                                        <div
                                            key={item.id + idx}
                                            className={`p-3.5 rounded-xl border transition-all shadow-xs space-y-2.5 ${
                                                isZeroPrice
                                                    ? "bg-amber-50/70 border-amber-300 dark:bg-amber-950/40 dark:border-amber-700/80 ring-1 ring-amber-400/40"
                                                    : `${theme.borderLight} ${theme.surfaceBg} hover:border-indigo-200 dark:hover:border-indigo-900/50`
                                            }`}
                                        >
                                            {/* Top Row: 56px Product Image, Name/Category, Price & Delete Button */}
                                            <div className="flex items-start justify-between gap-3">
                                                <div className="flex items-start gap-3 min-w-0 flex-1">
                                                    {showAiImage && (
                                                        <img
                                                            src={item?.image || item?.imageUrl || getBingImage(item, { w: 64, h: 64 })}
                                                            alt={item?.name || "Item"}
                                                            loading="lazy"
                                                            className={`w-14 h-14 rounded-xl object-cover ${theme.pageBg} border ${theme.borderLight} shrink-0 shadow-2xs ${isZeroPrice ? 'opacity-75' : ''}`}
                                                            onError={(e) => {
                                                                e.currentTarget.onerror = null;
                                                                e.currentTarget.src = DEFAULT_ITEM_IMAGE;
                                                            }}
                                                        />
                                                    )}
                                                    <div className="min-w-0 flex-1">
                                                        <div className="flex flex-wrap items-center gap-1.5">
                                                            <h4 className={`font-bold text-sm leading-snug line-clamp-2 ${theme.textPrimary}`}>
                                                                {item.name}
                                                            </h4>
                                                            {isZeroPrice && (
                                                                <span className="px-1.5 py-0.5 bg-amber-500 text-white font-black text-[9px] uppercase tracking-wider rounded-md shadow-2xs">
                                                                    Disabled (Price 0)
                                                                </span>
                                                            )}
                                                        </div>
                                                        <div className="flex flex-wrap items-center gap-1.5 mt-0.5 text-xs">
                                                            {item.categoryName && (
                                                                <span className={`text-[11px] font-medium ${theme.textMuted}`}>
                                                                    {item.categoryName}
                                                                </span>
                                                            )}
                                                            {item.selectedVariant && (
                                                                <span className="text-[10px] bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 px-1.5 py-0.5 rounded-md font-bold uppercase tracking-wider">
                                                                    {item.selectedVariant.name}
                                                                </span>
                                                            )}
                                                            <span className={`text-[10px] ${theme.textMuted} font-semibold`}>
                                                                ({(item.taxPercent !== undefined && item.taxPercent !== null) ? item.taxPercent : (settings?.defaultTaxPercent || 0)}% {resolveIsExclusiveTax(item) ? 'Excl. Tax' : 'Incl. Tax'})
                                                            </span>
                                                        </div>
                                                    </div>
                                                </div>

                                                {/* Price & Delete Button */}
                                                <div className="flex flex-col items-end shrink-0 gap-1 ml-1">
                                                    <div className="flex items-center gap-1.5">
                                                        <span className={`font-black text-base ${isZeroPrice ? 'text-amber-600 dark:text-amber-400' : theme.textPrimary}`}>
                                                            {formatCurrency(calculateItemTotal(item))}
                                                        </span>
                                                        <button
                                                            type="button"
                                                            onClick={() => handleOpenItemEditModal(item, idx)}
                                                            className="w-8 h-8 flex items-center justify-center text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 rounded-lg transition-all active:scale-95 cursor-pointer border border-transparent hover:border-indigo-200 dark:hover:border-indigo-800"
                                                            title="Edit item (Price, Qty, Portions, Discount & Notes)"
                                                        >
                                                            <Sliders size={15} className="stroke-[2.2]" />
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => handleRemoveItem(item._originalIndex !== undefined ? item._originalIndex : idx)}
                                                            className="w-8 h-8 flex items-center justify-center text-gray-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-lg transition-colors cursor-pointer"
                                                            title="Remove item from cart"
                                                        >
                                                            <Trash2 size={16} />
                                                        </button>
                                                    </div>
                                                </div>
                                            </div>

                                            {/* Reason Banner & Price Input Box — SHOWN ONLY IF PRICE/AMOUNT IS ZERO */}
                                            {isZeroPrice && (
                                                <div className="p-2.5 rounded-xl bg-amber-100/90 dark:bg-amber-950/80 border border-amber-300 dark:border-amber-700/80 space-y-2 text-xs">
                                                    <div className="flex items-start gap-1.5 font-bold text-amber-900 dark:text-amber-200">
                                                        <AlertTriangle size={15} className="shrink-0 text-amber-600 dark:text-amber-400 mt-0.5" />
                                                        <div className="min-w-0 flex-1">
                                                            <p className="font-extrabold text-[12px] leading-tight">Price is zero (0.00). Item disabled for checkout.</p>
                                                            <p className="text-[10px] text-amber-800 dark:text-amber-300 font-medium mt-0.5">Enter a valid price below and click Apply or press Enter to enable checkout.</p>
                                                        </div>
                                                    </div>

                                                    <div className="flex items-center gap-2 pt-1 border-t border-amber-200 dark:border-amber-800/80">
                                                        <span className="text-[11px] font-black text-amber-900 dark:text-amber-200 shrink-0">Set Price:</span>
                                                        <div className="relative flex-1 flex items-center gap-1.5">
                                                            <div className="relative flex-1">
                                                                <input
                                                                    type="number"
                                                                    min="0.01"
                                                                    step="any"
                                                                    value={currentInputVal}
                                                                    placeholder="Enter price..."
                                                                    className="w-full pl-2.5 pr-8 py-1.5 text-xs font-black rounded-lg border-2 border-amber-400 focus:border-amber-600 bg-white dark:bg-slate-900 text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-amber-500 shadow-2xs"
                                                                    onChange={(e) => {
                                                                        const val = e.target.value;
                                                                        setPriceInputs(prev => ({
                                                                            ...prev,
                                                                            [itemKey]: val
                                                                        }));
                                                                    }}
                                                                    onKeyDown={(e) => {
                                                                        if (e.key === 'Enter') {
                                                                            e.preventDefault();
                                                                            const parsed = parseFloat(currentInputVal);
                                                                            if (!isNaN(parsed) && parsed > 0) {
                                                                                const targetIdx = item._originalIndex !== undefined ? item._originalIndex : idx;
                                                                                handleUpdateItemPrice(targetIdx, parsed);
                                                                            } else {
                                                                                toast.error("Please enter a valid price greater than 0");
                                                                            }
                                                                        }
                                                                    }}
                                                                    onBlur={() => {
                                                                        const parsed = parseFloat(currentInputVal);
                                                                        if (!isNaN(parsed) && parsed > 0) {
                                                                            const targetIdx = item._originalIndex !== undefined ? item._originalIndex : idx;
                                                                            handleUpdateItemPrice(targetIdx, parsed);
                                                                        }
                                                                    }}
                                                                />
                                                                <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-black text-amber-600 dark:text-amber-400 pointer-events-none uppercase">
                                                                    {currencySymbol || '₹'}
                                                                </span>
                                                            </div>
                                                            <button
                                                                type="button"
                                                                onClick={() => {
                                                                    const parsed = parseFloat(currentInputVal);
                                                                    if (!isNaN(parsed) && parsed > 0) {
                                                                        const targetIdx = item._originalIndex !== undefined ? item._originalIndex : idx;
                                                                        handleUpdateItemPrice(targetIdx, parsed);
                                                                    } else {
                                                                        toast.error("Please enter a valid price greater than 0");
                                                                    }
                                                                }}
                                                                className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 active:scale-95 text-white font-black text-xs rounded-lg shadow-2xs transition-all cursor-pointer shrink-0"
                                                            >
                                                                Apply
                                                            </button>
                                                        </div>
                                                    </div>
                                                </div>
                                            )}

                                            {/* Unit Selector for multi-unit items */}
                                            {(item.unitId && item.secondaryUnitId) && (
                                                <div className="flex items-center gap-2">
                                                    <div className={`flex rounded-lg border ${theme.borderLight} overflow-hidden text-[10px] font-black`}>
                                                        <button
                                                            onClick={() => updateItemUnit(idx, "PRIMARY")}
                                                            className={`px-2 py-0.5 ${item.selectedUnit !== "SECONDARY" ? "bg-indigo-600 text-white" : `${theme.surfaceBg} ${theme.textMuted}`}`}
                                                        >
                                                            {item.unitName || "Pri"}
                                                        </button>
                                                        <button
                                                            onClick={() => updateItemUnit(idx, "SECONDARY")}
                                                            className={`px-2 py-0.5 border-l ${theme.borderLight} ${item.selectedUnit === "SECONDARY" ? "bg-indigo-600 text-white" : `${theme.surfaceBg} ${theme.textMuted}`}`}
                                                        >
                                                            {item.secondaryUnitName || "Sec"}
                                                        </button>
                                                    </div>
                                                    <span className={`text-[9px] ${theme.textMuted}`}>
                                                        {item.selectedUnit === "SECONDARY" ? `1 ${item.unitName || 'Pri'} = ${item.conversionFactor} ${item.secondaryUnitName || 'Sec'}` : ""}
                                                    </span>
                                                </div>
                                            )}

                                            {/* Offers & Free items badges */}
                                            {(() => {
                                                const freeItemInfo = billDetails.freeItems?.find(fi => fi.itemId === (item.id || item._id));
                                                const isOfferApplied = billDetails.appliedOfferItemIds?.includes(item.id || item._id);
                                                
                                                if (!isOfferApplied && !freeItemInfo) return null;

                                                return (
                                                    <div className="flex flex-wrap gap-1">
                                                        {freeItemInfo ? (
                                                            <div className="flex items-center gap-1">
                                                                <span className="text-[10px] bg-emerald-500 text-white px-1.5 py-0.5 rounded font-black uppercase tracking-tighter flex items-center gap-1 shadow-sm">
                                                                    <Plus size={10} strokeWidth={4} /> {freeItemInfo.quantity} FREE
                                                                </span>
                                                                <span className="text-[9px] text-emerald-600 font-bold uppercase truncate max-w-[120px]">
                                                                    {freeItemInfo.offerName}
                                                                </span>
                                                            </div>
                                                        ) : isOfferApplied ? (
                                                            <div className="flex items-center gap-1">
                                                                <span className="text-[10px] bg-emerald-100 text-emerald-700 px-1.5 py-0.5 rounded font-bold uppercase tracking-wide flex items-center gap-1">
                                                                    <Check size={10} strokeWidth={4} /> Offer Applied
                                                                </span>
                                                            </div>
                                                        ) : null}
                                                    </div>
                                                );
                                            })()}

                                            {/* Note Preview if present */}
                                            {item.suggestion && (
                                                <div className="text-xs text-amber-600 dark:text-amber-400 italic font-medium flex items-center gap-1 truncate">
                                                    <Edit3 size={11} className="shrink-0" />
                                                    <span>Note: {item.suggestion}</span>
                                                </div>
                                            )}

                                            {/* Bottom Controls Row: Horizontal Quantity Pill + Note + Discount Input */}
                                            <div className="pt-2 flex flex-wrap items-center justify-between gap-2 border-t border-dashed border-gray-100 dark:border-gray-800">
                                                {/* Quantity Horizontal Control: [ - ] [ input ] [ + ] */}
                                                <div className={`inline-flex items-center rounded-lg border ${theme.borderLight} ${theme.pageBg} p-0.5 shadow-2xs`}>
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            const typedVal = qtyInputs[itemKey];
                                                            if (typedVal !== undefined && typedVal !== "") {
                                                                const parsed = parseFloat(typedVal);
                                                                if (!isNaN(parsed) && parsed > 0) {
                                                                    handleCommitQuantity(item, idx, String(Math.max(1, parsed - 1)));
                                                                    return;
                                                                }
                                                            }
                                                            setQtyInputs(prev => {
                                                                const next = { ...prev };
                                                                delete next[itemKey];
                                                                return next;
                                                            });
                                                            handleUpdateItemQuantity(item._originalIndex !== undefined ? item._originalIndex : idx, -1);
                                                        }}
                                                        className="w-7 h-7 flex items-center justify-center rounded-md bg-gradient-to-br from-red-500 to-red-600 text-white hover:from-red-600 hover:to-red-700 transition-all active:scale-90 shadow-2xs cursor-pointer"
                                                        title="Decrease quantity"
                                                    >
                                                        <Minus size={14} strokeWidth={3} />
                                                    </button>
                                                    <input
                                                        type="number"
                                                        min="0.001"
                                                        step={item.sellingType === "Weight" ? "0.01" : "1"}
                                                        onWheel={(e) => e.currentTarget.blur()}
                                                        value={qtyInputs[itemKey] !== undefined ? qtyInputs[itemKey] : (
                                                            item.sellingType === "Weight" && item.enteredUnit === "g"
                                                                ? `${parseFloat((item.quantity * 1000).toFixed(0))}`
                                                                : item.quantity
                                                        )}
                                                        onFocus={(e) => {
                                                            const target = e.target;
                                                            setTimeout(() => target?.select?.(), 10);
                                                            setQtyInputs(prev => ({
                                                                ...prev,
                                                                [itemKey]: String(item.sellingType === "Weight" && item.enteredUnit === "g" ? Math.round(item.quantity * 1000) : item.quantity)
                                                            }));
                                                        }}
                                                        onChange={(e) => {
                                                            const val = e.target.value;
                                                            setQtyInputs(prev => ({ ...prev, [itemKey]: val }));
                                                        }}
                                                        onBlur={(e) => {
                                                            handleCommitQuantity(item, idx, e.target.value);
                                                        }}
                                                        onKeyDown={(e) => {
                                                            if (e.key === 'Enter') {
                                                                e.preventDefault();
                                                                handleCommitQuantity(item, idx, e.target.value);
                                                                e.target.blur();
                                                            } else if (e.key === 'ArrowUp') {
                                                                e.preventDefault();
                                                                const currentVal = parseFloat(e.target.value) || item.quantity;
                                                                const nextVal = currentVal + (item.sellingType === "Weight" ? 0.25 : 1);
                                                                handleCommitQuantity(item, idx, String(nextVal));
                                                            } else if (e.key === 'ArrowDown') {
                                                                e.preventDefault();
                                                                const currentVal = parseFloat(e.target.value) || item.quantity;
                                                                const step = item.sellingType === "Weight" ? 0.25 : 1;
                                                                const nextVal = Math.max(item.sellingType === "Weight" ? 0.01 : 1, currentVal - step);
                                                                handleCommitQuantity(item, idx, String(nextVal));
                                                            }
                                                        }}
                                                        className={`w-12 h-7 px-1 text-center font-black text-xs sm:text-sm ${theme.textPrimary} bg-transparent outline-none focus:bg-white dark:focus:bg-slate-800 rounded focus:ring-1.5 focus:ring-indigo-500 transition-all [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none`}
                                                        title="Click to type exact quantity"
                                                    />
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            const typedVal = qtyInputs[itemKey];
                                                            if (typedVal !== undefined && typedVal !== "") {
                                                                const parsed = parseFloat(typedVal);
                                                                if (!isNaN(parsed) && parsed > 0) {
                                                                    handleCommitQuantity(item, idx, String(parsed + 1));
                                                                    return;
                                                                }
                                                            }
                                                            setQtyInputs(prev => {
                                                                const next = { ...prev };
                                                                delete next[itemKey];
                                                                return next;
                                                            });
                                                            handleUpdateItemQuantity(item._originalIndex !== undefined ? item._originalIndex : idx, 1);
                                                        }}
                                                        className="w-7 h-7 flex items-center justify-center rounded-md bg-gradient-to-br from-indigo-500 to-indigo-600 text-white hover:from-indigo-600 hover:to-indigo-700 transition-all active:scale-90 shadow-2xs cursor-pointer"
                                                        title="Increase quantity"
                                                    >
                                                        <Plus size={14} strokeWidth={3} />
                                                    </button>
                                                </div>

                                                {/* Add / Edit Note Button */}
                                                <button
                                                    type="button"
                                                    onClick={() => openNoteModal(item._originalIndex !== undefined ? item._originalIndex : idx, item.suggestion)}
                                                    className={`flex items-center gap-1 ${theme.surfaceBg} px-2.5 py-1.5 rounded-lg border ${theme.borderLight} text-[11px] font-bold ${theme.textMuted} hover:text-indigo-600 hover:border-indigo-300 transition-colors shadow-2xs`}
                                                >
                                                    <Edit3 size={11} />
                                                    <span>{item.suggestion ? "Edit Note" : "Add Note"}</span>
                                                </button>

                                                {/* Cleaner Per-item Discount Input: DISC [ 0 ] [ % ] */}
                                                <div className={`inline-flex items-center gap-1 rounded-lg border ${theme.borderLight} ${theme.inputBg} p-0.5`}>
                                                    <span className={`pl-1.5 text-[9px] font-black uppercase tracking-wider ${theme.textMuted}`}>Disc</span>
                                                    <input
                                                        type="number"
                                                        min="0"
                                                        onWheel={e => e.target.blur()}
                                                        max={(item.itemDiscountType || 'percent') === 'percent' ? "100" : undefined}
                                                        value={item.itemDiscount !== undefined && item.itemDiscount !== null ? item.itemDiscount : ""}
                                                        onChange={e => {
                                                            const raw = e.target.value;
                                                            let v = raw === "" ? "" : parseFloat(raw);
                                                            const type = item.itemDiscountType || 'percent';
                                                            if (typeof v === 'number' && !isNaN(v)) {
                                                                if (v < 0) v = 0;
                                                                if (type === 'percent' && v > 100) {
                                                                    v = 100;
                                                                    toast.error("Percentage discount cannot exceed 100%");
                                                                }
                                                            }
                                                            const targetIdx = item._originalIndex !== undefined ? item._originalIndex : idx;
                                                            if (updateItemDiscount) {
                                                                updateItemDiscount(targetIdx, v, type);
                                                            }
                                                        }}
                                                        placeholder="0"
                                                        className={`w-10 px-1 py-0.5 text-xs font-black text-center outline-none ${theme.surfaceBg} ${theme.textPrimary} rounded border ${theme.borderLight} focus:ring-1 focus:ring-indigo-500 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none`}
                                                    />
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            const nextType = (item.itemDiscountType || 'percent') === 'flat' ? 'percent' : 'flat';
                                                            let v = item.itemDiscount;
                                                            if (nextType === 'percent' && typeof v === 'number' && v > 100) {
                                                                v = 100;
                                                                toast.error("Percentage discount cannot exceed 100%");
                                                            }
                                                            const targetIdx = item._originalIndex !== undefined ? item._originalIndex : idx;
                                                            if (updateItemDiscount) {
                                                                updateItemDiscount(targetIdx, v, nextType);
                                                            }
                                                        }}
                                                        className={`px-2 py-0.5 text-[10px] font-black uppercase rounded ${theme.buttonBg} hover:opacity-90 transition-colors`}
                                                        title={`Toggle discount type (% or ${currencySymbol || '₹'})`}
                                                    >
                                                        {(item.itemDiscountType || 'percent') === 'flat' ? (currencySymbol || '₹') : '%'}
                                                    </button>
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>

                    <div className={`p-3 xl:p-6 ${theme.surfaceBg} border-t ${theme.borderLight} shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.05)] z-20 space-y-2 max-h-[50vh] xl:max-h-none overflow-y-auto`}>
                        {(() => {
                            return (
                                <>
                                    {/* Accordion Toggle Header for Bill Breakdown & Discount */}
                                    <button
                                        type="button"
                                        onClick={() => setIsCartBreakdownExpanded(prev => !prev)}
                                        className={`flex items-center justify-between w-full py-1 text-xs font-black ${theme.textMuted} hover:${theme.textPrimary} transition-colors cursor-pointer border-b ${theme.borderLight} pb-2 mb-1`}
                                    >
                                        <span className="uppercase tracking-wider text-[10px] font-black">
                                            Bill Breakdown & Discount
                                        </span>
                                        <ChevronDown size={16} className={`transition-transform duration-200 text-indigo-600 dark:text-indigo-400 ${isCartBreakdownExpanded ? 'rotate-180' : ''}`} />
                                    </button>

                                    {/* Collapsible Fields Section (Initially Expanded) */}
                                    {isCartBreakdownExpanded && (
                                        <div className="space-y-2 animate-in fade-in slide-in-from-top-1 duration-200">
                                            <div className={`flex justify-between items-center text-xs md:text-sm ${theme.textMuted}`}>
                                                <span>Subtotal</span>
                                                <span className={theme.textPrimary}>{formatCurrency(finalBillDetails.subtotal)}</span>
                                            </div>

                                            {/* Discount input */}
                                            <div className={`rounded-xl border ${theme.borderLight} ${theme.inputBg} overflow-hidden`}>
                                                <div className={`flex items-center border-b ${theme.borderLight}`}>
                                                    <span className={`px-3 text-[10px] font-black uppercase tracking-wider ${theme.textMuted}`}>Discount</span>
                                                    <div className="ml-auto flex">
                                                        <button
                                                            type="button"
                                                            onClick={() => applyDiscount('flat', discountInputValue)}
                                                            className={`px-3 py-1.5 text-[10px] font-black transition-all ${discountInputType === 'flat' ? 'bg-indigo-600 text-white' : `${theme.textMuted} hover:opacity-80`}`}
                                                        >
                                                            {currencySymbol || '₹'} Flat
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => applyDiscount('percent', discountInputValue)}
                                                            className={`px-3 py-1.5 text-[10px] font-black transition-all ${discountInputType === 'percent' ? 'bg-indigo-600 text-white' : `${theme.textMuted} hover:opacity-80`}`}
                                                        >
                                                            % Off
                                                        </button>
                                                    </div>
                                                </div>
                                                <input
                                                    type="number"
                                                    min="0"
                                                    max={discountInputType === 'percent' ? "100" : undefined}
                                                    value={discountInputValue}
                                                    onChange={e => applyDiscount(discountInputType, e.target.value)}
                                                    placeholder={discountInputType === 'percent' ? "Enter % (Max 100)" : "Enter amount"}
                                                    className={`w-full px-3 py-2 text-sm font-black outline-none bg-transparent ${theme.textPrimary}`}
                                                />
                                            </div>
            
                                            {/* Applied & Available Offers Section */}
                                            {((billDetails.appliedOffers && billDetails.appliedOffers.length > 0) || availableUnappliedOffers.length > 0) && (
                                                <div className="space-y-2 pt-1">
                                                    {billDetails.appliedOffers && billDetails.appliedOffers.length > 0 && (
                                                        <div className="space-y-1.5">
                                                            <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                                                                <TagIcon size={12} />
                                                                <span>Applied Offers ({billDetails.appliedOffers.length})</span>
                                                            </div>
                                                            {billDetails.appliedOffers.map((offer, oIdx) => {
                                                                if (!offer) return null;
                                                                const title = offer.offerName || offer.name || "Special Offer";
                                                                const amt = Number(offer.discountAmount ?? offer.discount ?? 0);
                                                                const typeLabel = (offer.offerType || "").replace(/_/g, " ");

                                                                return (
                                                                    <div
                                                                        key={offer.offerId || oIdx}
                                                                        className="flex justify-between items-center bg-emerald-50/90 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-800/40 px-3 py-2 rounded-2xl gap-2 shadow-sm transition-all hover:border-emerald-300"
                                                                    >
                                                                        <div className="flex items-center gap-2 min-w-0">
                                                                            <div className="p-1 rounded-lg bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 shrink-0">
                                                                                <TagIcon size={13} />
                                                                            </div>
                                                                            <div className="flex flex-col min-w-0">
                                                                                <span className="text-xs font-black text-emerald-900 dark:text-emerald-100 truncate tracking-tight">
                                                                                    {title}
                                                                                </span>
                                                                                {typeLabel && (
                                                                                    <span className="text-[9px] font-bold text-emerald-600 dark:text-emerald-400 uppercase tracking-widest">
                                                                                        {typeLabel}
                                                                                    </span>
                                                                                )}
                                                                            </div>
                                                                        </div>

                                                                        <div className="flex items-center gap-2 shrink-0">
                                                                            <span className="text-xs font-black text-emerald-600 dark:text-emerald-400">
                                                                                -{formatCurrency(amt)}
                                                                            </span>
                                                                            {offer.offerId && (
                                                                                <button
                                                                                    type="button"
                                                                                    onClick={() => dismissOffer(offer.offerId)}
                                                                                    className="p-1 rounded-full hover:bg-emerald-200/60 dark:hover:bg-emerald-800/60 text-emerald-700 dark:text-emerald-300 transition-colors cursor-pointer"
                                                                                    title="Remove offer"
                                                                                >
                                                                                    <X size={12} />
                                                                                </button>
                                                                            )}
                                                                        </div>
                                                                    </div>
                                                                );
                                                            })}
                                                        </div>
                                                    )}

                                                    {/* Other Available Offers Drawer */}
                                                    {availableUnappliedOffers.length > 0 && (
                                                        <div className="pt-1">
                                                            <button
                                                                type="button"
                                                                onClick={() => setShowAvailableOffers(prev => !prev)}
                                                                className="flex items-center justify-between w-full text-xs font-bold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-100 dark:border-indigo-900/40 px-3 py-1.5 rounded-xl hover:bg-indigo-100 dark:hover:bg-indigo-900/50 transition-all cursor-pointer"
                                                            >
                                                                <span className="flex items-center gap-1.5">
                                                                    <TagIcon size={12} />
                                                                    <span>Other Available Offers ({availableUnappliedOffers.length})</span>
                                                                </span>
                                                                <span className="text-[10px] uppercase font-black">{showAvailableOffers ? "Hide" : "View / Apply"}</span>
                                                            </button>

                                                            {showAvailableOffers && (
                                                                <div className="mt-2 space-y-1.5 animate-in fade-in slide-in-from-top-2 duration-200">
                                                                    {availableUnappliedOffers.map((off) => (
                                                                        <div
                                                                            key={off._id || off.id}
                                                                            className="flex items-center justify-between p-2 rounded-xl bg-white dark:bg-slate-800 border border-indigo-100 dark:border-slate-700 shadow-sm text-xs"
                                                                        >
                                                                            <div className="flex flex-col min-w-0 pr-2">
                                                                                <span className="font-bold text-gray-800 dark:text-gray-200 truncate">{off.name}</span>
                                                                                <span className="text-[10px] text-gray-500 font-medium truncate">
                                                                                    {off.description || (off.condition?.minBillAmount ? `Min bill ${formatCurrency(off.condition.minBillAmount)}` : "Special Offer")}
                                                                                </span>
                                                                            </div>
                                                                            <button
                                                                                type="button"
                                                                                onClick={() => {
                                                                                    restoreOffer(off._id || off.id);
                                                                                    toast.success(`Offer "${off.name}" applied!`, { icon: '🏷️' });
                                                                                }}
                                                                                className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-black text-[10px] uppercase tracking-wider shrink-0 transition-all shadow-sm cursor-pointer"
                                                                            >
                                                                                Apply
                                                                            </button>
                                                                        </div>
                                                                    ))}
                                                                </div>
                                                            )}
                                                        </div>
                                                    )}
                                                </div>
                                            )}
            
                                            <div className={`flex justify-between items-center text-xs md:text-sm ${theme.textMuted}`}>
                                                <span>Tax</span>
                                                <span className={theme.textPrimary}>{formatCurrency(finalBillDetails.taxAmount)}</span>
                                            </div>

                                            {billDiscount.value > 0 && (
                                                <div className={`flex justify-between items-center text-sm font-bold text-emerald-600 bg-emerald-50 px-3 py-2 rounded-xl border border-emerald-100`}>
                                                    <div className="flex flex-col">
                                                        <span>Customer Discount</span>
                                                        {billDiscount.type === 'percent' && <span className="text-[10px] opacity-70 uppercase tracking-wider">{billDiscount.value}% Off</span>}
                                                    </div>
                                                    <span>-{formatCurrency(actualBillDetails.discountAmount)}</span>
                                                </div>
                                            )}

                                            {loyaltyDiscount.amount > 0 && (
                                                <div className={`flex justify-between items-center text-sm font-bold text-amber-600 bg-amber-50 dark:bg-amber-900/20 px-3 py-2 rounded-xl border border-amber-200 dark:border-amber-800`}>
                                                    <div className="flex flex-col">
                                                        <div className="flex items-center gap-2">
                                                            <Gift size={14} />
                                                            <span>Loyalty Points Redeemed</span>
                                                        </div>
                                                        <span className="text-[10px] opacity-70 uppercase tracking-wider">{loyaltyDiscount.points} pts used</span>
                                                    </div>
                                                    <div className="flex items-center gap-2">
                                                        <span>-{formatCurrency(loyaltyDiscount.amount)}</span>
                                                        <button
                                                            onClick={() => {
                                                                setLoyaltyDiscount({ points: 0, amount: 0 });
                                                                toast.success('Loyalty discount removed');
                                                            }}
                                                            className="p-1 hover:bg-amber-100 dark:hover:bg-amber-900/40 rounded-full transition-colors"
                                                            title="Remove loyalty discount"
                                                        >
                                                            <X size={14} />
                                                        </button>
                                                    </div>
                                                </div>
                                            )}

                                            {isTakeaway && exchangeCredit > 0 && (
                                                <div className={`flex justify-between items-center text-sm font-bold text-orange-600 bg-orange-50 px-3 py-2 rounded-xl border border-orange-100`}>
                                                    <span>Exchange Credit</span>
                                                    <span>-{formatCurrency(exchangeCredit)}</span>
                                                </div>
                                            )}
                                        </div>
                                    )}
    
                                    <div className="bg-gradient-to-r from-indigo-600 via-indigo-600 to-indigo-700 text-white p-4 rounded-2xl shadow-lg shadow-indigo-600/20 border border-indigo-400/30 my-2 flex items-center justify-between">
                                        <div>
                                            <span className="text-[10px] font-black uppercase tracking-widest text-indigo-100 block">Grand Total</span>
                                            <span className="text-2xl xl:text-3xl font-black text-white tracking-tight">{formatCurrency(finalBillDetails.finalTotal)}</span>
                                        </div>
                                        <div className="text-right">
                                            <span className="text-[10px] font-extrabold text-indigo-900 bg-white/90 px-2.5 py-1 rounded-full uppercase tracking-wider shadow-2xs">
                                                {currentOrder.items.length} {currentOrder.items.length === 1 ? 'Item' : 'Items'}
                                            </span>
                                        </div>
                                    </div>
                                </>
                            );
                        })()}
                        <div className="grid grid-cols-2 gap-2 pt-1">
                            {(hasPermission("orders.ORDERS.KOS") || hasPermission("orders.kos")) && (
                                <button
                                    type="button"
                                    data-tour="pos-kot-btn"
                                    onClick={handleSendToKOT}
                                    disabled={currentOrder.items.length === 0 || !hasPendingKitchenItems || isSubmittingKOT}
                                    title={
                                        isSubmittingKOT
                                            ? "Sending KOT..."
                                            : isSentToKOT && !hasPendingKitchenItems
                                            ? "KOT has been sent. Add new items to cart to send an Addon KOT."
                                            : isSentToKOT
                                            ? "Send Addon KOT for newly added items"
                                            : "Send KOT to Kitchen"
                                    }
                                    className={`py-2.5 xl:py-4 rounded-lg xl:rounded-xl text-sm font-black transition-all shadow-md flex justify-center items-center gap-1.5 md:gap-2 cursor-pointer ${
                                        isSubmittingKOT
                                            ? "bg-gray-200 dark:bg-slate-800 text-gray-400 cursor-not-allowed"
                                            : isSentToKOT && hasPendingKitchenItems
                                            ? "bg-amber-500 hover:bg-amber-600 text-white shadow-amber-500/30 animate-pulse"
                                            : isSentToKOT && !hasPendingKitchenItems
                                            ? "bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800/60 opacity-90 cursor-not-allowed"
                                            : "bg-indigo-600 hover:bg-indigo-700 text-white shadow-indigo-500/20"
                                    } disabled:opacity-75 disabled:cursor-not-allowed`}
                                >
                                    {isSubmittingKOT ? (
                                        <>
                                            <Loader2 size={16} className="animate-spin" /> Sending...
                                        </>
                                    ) : isSentToKOT && hasPendingKitchenItems ? (
                                        <>
                                            <Flame size={16} className="text-amber-100" /> Send Addon KOT
                                        </>
                                    ) : isSentToKOT && !hasPendingKitchenItems ? (
                                        <>
                                            <Check size={16} /> KOT Sent
                                        </>
                                    ) : (
                                        <>
                                            <Printer size={16} /> Send KOT
                                        </>
                                    )}
                                </button>
                            )}
                            <button
                                data-tour="pos-pay-btn"
                                onClick={() => {
                                    const zeroPriceItem = deduplicatedOrderItems.find(item => {
                                        const lineTotal = calculateItemTotal(item);
                                        const baseUnitPrice = item.selectedVariant 
                                            ? item.selectedVariant.price 
                                            : (item.sellingType === "Weight" ? (item.pricePerUnit || item.sellingPrice || item.price || 0) : (item.sellingPrice || item.price || 0));
                                        return lineTotal <= 0 || baseUnitPrice <= 0;
                                    });
                                    if (zeroPriceItem) {
                                        toast.error(`Cannot checkout: "${zeroPriceItem.name}" has 0 price. Please set a price to proceed.`, {
                                            duration: 3000,
                                            icon: '⚠️'
                                        });
                                        return;
                                    }
                                    if (window.innerWidth >= 1024) {
                                        setIsInlineCheckout(true);
                                        setBillingStage("review");
                                    } else {
                                        setIsPaymentModalOpen(true);
                                        setBillingStage("review");
                                    }
                                }}
                                disabled={(
                                    !hasPermissionFor("pos", "order", "process_payment") &&
                                    !hasPermission("orders.ORDERS.PROCESSPAYMENT") &&
                                    !hasPermission("orders.processpayment")
                                ) || currentOrder.items.length === 0}
                                title={
                                    deduplicatedOrderItems.some(item => {
                                        const lineTotal = calculateItemTotal(item);
                                        const baseUnitPrice = item.selectedVariant 
                                            ? item.selectedVariant.price 
                                            : (item.sellingType === "Weight" ? (item.pricePerUnit || item.sellingPrice || item.price || 0) : (item.sellingPrice || item.price || 0));
                                        return lineTotal <= 0 || baseUnitPrice <= 0;
                                    })
                                        ? "Cannot checkout: Set price for zero-priced items first"
                                        : "Proceed to Checkout"
                                }
                                className={`py-2.5 xl:py-4 rounded-lg xl:rounded-xl text-sm font-bold text-white shadow-lg transition-all ${
                                    deduplicatedOrderItems.some(item => {
                                        const lineTotal = calculateItemTotal(item);
                                        const baseUnitPrice = item.selectedVariant 
                                            ? item.selectedVariant.price 
                                            : (item.sellingType === "Weight" ? (item.pricePerUnit || item.sellingPrice || item.price || 0) : (item.sellingPrice || item.price || 0));
                                        return lineTotal <= 0 || baseUnitPrice <= 0;
                                    })
                                        ? "bg-amber-600 hover:bg-amber-700 shadow-amber-200"
                                        : "bg-green-600 hover:bg-green-700 shadow-green-100"
                                } disabled:opacity-50 disabled:bg-gray-300 disabled:shadow-none ${(hasPermission("orders.ORDERS.KOS") || hasPermission("orders.kos")) ? "" : "col-span-2"}`}
                            >
                                {(
                                    hasPermissionFor("pos", "order", "process_payment") ||
                                    hasPermission("orders.ORDERS.PROCESSPAYMENT") ||
                                    hasPermission("orders.processpayment")
                                ) ? "Checkout" : "Checkout (Restricted)"}
                            </button>
                        </div>
                    </div>
                </div>
            </div>
            )}
            {/* Global Offer Tooltip (Fixed Position to avoid clipping) */}
            {activeOfferTip?.offer && (
                <div 
                    className="fixed z-[9999] animate-in fade-in slide-in-from-top-2 duration-200"
                    style={{ 
                        top: activeOfferTip.y + 10, 
                        left: Math.max(10, activeOfferTip.x - 230), // Ensure it doesn't go off-screen left
                        width: '220px'
                    }}
                >
                    <div className={`${themeName === 'dark' ? 'bg-gray-900 border-gray-700 text-white' : 'bg-white border-gray-200 text-gray-900'} shadow-2xl rounded-2xl border p-4`}>
                        <div className="flex justify-between items-start mb-3">
                            <h4 className="text-xs font-black uppercase tracking-tight truncate mr-2">{activeOfferTip.offer.name || 'Offer Details'}</h4>
                            <button onClick={() => setActiveOfferTip(null)} className="text-gray-400 hover:text-red-500 p-1 shrink-0"><X size={12} /></button>
                        </div>
                        
                        <div className="space-y-2">
                            <div className="flex justify-between items-center">
                                <span className="text-[10px] text-gray-500 font-bold uppercase tracking-wider">Offer Type</span>
                                <span className="text-[10px] font-black text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-full">{activeOfferTip.offer.condition?.applyOn || 'N/A'}</span>
                            </div>
                            <div className="flex justify-between items-center">
                                <span className="text-[10px] text-gray-500 font-bold uppercase tracking-wider">Reward Type</span>
                                <span className="text-[10px] font-black text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full">{activeOfferTip.offer.reward?.rewardType?.replace('_', ' ') || 'N/A'}</span>
                            </div>
                            {activeOfferTip.offer.description && (
                                <div className={`mt-3 pt-3 border-t border-dashed ${theme.borderLight}`}>
                                    <p className={`text-[11px] leading-relaxed italic ${theme.textMuted}`}>{activeOfferTip.offer.description}</p>
                                </div>
                            )}
                        </div>
                        
                        <div className={`mt-3 text-[9px] ${theme.textMuted} text-right font-mono`}>
                            Ref: {activeOfferTip.offer._id?.slice(-8).toUpperCase() || 'N/A'}
                        </div>
                    </div>
                    {/* Tiny arrow */}
                    <div className={`absolute top-[-6px] right-4 w-3 h-3 ${themeName === 'dark' ? 'bg-gray-900 border-l border-t border-gray-700' : 'bg-white border-l border-t border-gray-200'} rotate-45`}></div>
                </div>
            )}

            {/* Loyalty Points Redemption Modal */}
            {showLoyaltyModal && selectedCustomer && (
                <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-[70] flex items-center justify-center p-4">
                    <div className={`${theme.surfaceBg} rounded-[32px] shadow-2xl w-full max-w-md`}>
                        <div className={`p-6 border-b ${theme.borderLight} flex items-center justify-between`}>
                            <h3 className={`text-xl font-black ${theme.textHeading} flex items-center gap-2`}>
                                <Gift className="text-amber-500" size={24} />
                                Redeem Loyalty Points
                            </h3>
                            <button onClick={() => setShowLoyaltyModal(false)} className={`p-2 rounded-full hover:bg-gray-100 dark:hover:bg-gray-800 ${theme.textMuted}`}>
                                <X size={20} />
                            </button>
                        </div>

                        <div className="p-6 space-y-6">
                            {/* Available Points */}
                            <div className={`p-4 rounded-2xl bg-gradient-to-r from-amber-50 to-orange-50 dark:from-amber-900/20 dark:to-orange-900/20 border border-amber-200 dark:border-amber-800`}>
                                <p className={`text-xs font-bold ${theme.textMuted} mb-1`}>Available Points</p>
                                <p className={`text-3xl font-black ${theme.textPrimary}`}>{selectedCustomer.loyaltyPoints || 0} pts</p>
                                <p className={`text-xs ${theme.textMuted} mt-1`}>
                                    = {formatCurrency((selectedCustomer.loyaltyPoints || 0) * (loyaltySettings?.redemptionValue || 1))} value
                                </p>
                            </div>

                            {/* Points Input */}
                            <div className="space-y-2">
                                <label className={`text-xs font-black uppercase ${theme.textMuted}`}>
                                    Points to Redeem
                                </label>
                                <input
                                    type="number"
                                    min={loyaltySettings?.minPointsToRedeem || 10}
                                    max={getMaxRedeemablePoints()}
                                    value={loyaltyPointsToRedeem}
                                    onChange={(e) => setLoyaltyPointsToRedeem(e.target.value)}
                                    placeholder={`Min: ${loyaltySettings?.minPointsToRedeem || 10} pts`}
                                    className={`w-full p-4 border rounded-2xl outline-none font-bold text-lg ${theme.inputBg} ${theme.borderLight} ${theme.textPrimary}`}
                                />
                                <div className="flex items-center justify-between">
                                    <p className={`text-xs ${theme.textMuted}`}>
                                        Min: {loyaltySettings?.minPointsToRedeem || 10} pts
                                    </p>
                                    <p className={`text-xs ${theme.textMuted}`}>
                                        Max: {getMaxRedeemablePoints()} pts
                                    </p>
                                </div>
                            </div>

                            {/* Quick Select Buttons */}
                            <div className="grid grid-cols-3 gap-2">
                                {[25, 50, 100].map(pts => {
                                    const maxPts = getMaxRedeemablePoints();
                                    const availablePts = selectedCustomer.loyaltyPoints || 0;
                                    const canUse = pts <= maxPts && pts <= availablePts;
                                    
                                    return (
                                        <button
                                            key={pts}
                                            disabled={!canUse}
                                            onClick={() => setLoyaltyPointsToRedeem(pts.toString())}
                                            className={`py-2 px-3 rounded-xl font-bold text-sm transition-all ${
                                                canUse 
                                                    ? 'bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400 hover:bg-amber-200 dark:hover:bg-amber-900/50' 
                                                    : 'bg-gray-100 dark:bg-gray-800 text-gray-400 cursor-not-allowed'
                                            }`}
                                        >
                                            {pts} pts
                                        </button>
                                    );
                                })}
                            </div>

                            {/* Discount Preview */}
                            {loyaltyPointsToRedeem && parseInt(loyaltyPointsToRedeem) > 0 && (
                                <div className={`p-4 rounded-2xl ${theme.inputBg} border ${theme.borderLight}`}>
                                    <p className={`text-xs font-bold ${theme.textMuted} mb-1`}>You'll Save</p>
                                    <p className={`text-2xl font-black text-emerald-600`}>
                                        {formatCurrency(parseInt(loyaltyPointsToRedeem) * (loyaltySettings?.redemptionValue || 1))}
                                    </p>
                                    <p className={`text-xs ${theme.textMuted} mt-1`}>
                                        Remaining: {(selectedCustomer.loyaltyPoints || 0) - parseInt(loyaltyPointsToRedeem)} pts
                                    </p>
                                </div>
                            )}

                            {/* Action Buttons */}
                            <div className="flex gap-3">
                                <button
                                    onClick={() => setShowLoyaltyModal(false)}
                                    className={`flex-1 py-3 rounded-2xl font-bold ${theme.inputBg} ${theme.textSecondary} hover:opacity-80`}
                                >
                                    Cancel
                                </button>
                                <button
                                    onClick={handleUseLoyaltyPoints}
                                    disabled={!loyaltyPointsToRedeem || parseInt(loyaltyPointsToRedeem) < (loyaltySettings?.minPointsToRedeem || 10)}
                                    className="flex-1 py-3 rounded-2xl font-bold bg-gradient-to-r from-amber-500 to-orange-500 text-white hover:from-amber-600 hover:to-orange-600 shadow-lg disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                                >
                                    <Gift size={18} />
                                    Apply Discount
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}
            {/* Product Quick View Panel */}
            {quickViewItem && (
                <ProductQuickViewPanel
                    item={quickViewItem}
                    onClose={() => setQuickViewItem(null)}
                    onAddToCart={(item, variant, qty) => handleInitiateAddItem(item, qty, variant)}
                    formatCurrency={formatCurrency}
                />
            )}

            {/* Cart Item Edit Modal */}
            <CartItemEditModal
                isOpen={!!editingCartItem}
                onClose={() => {
                    setEditingCartItem(null);
                    setEditingCartIndex(null);
                }}
                item={editingCartItem}
                itemIndex={editingCartIndex}
                menuItem={sourceMenuItem}
                onSave={handleSaveItemEdit}
                onRemove={() => {
                    if (editingCartIndex !== null) {
                        handleRemoveItem(editingCartIndex);
                    }
                }}
                currency={currentOrder?.currency || 'INR'}
            />

            {/* Customer Menu QR Modal */}
            {isMenuQrOpen && (
                <div
                    className="fixed inset-0 z-[120] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
                    onClick={() => setIsMenuQrOpen(false)}
                >
                    <div
                        className={`${theme.surfaceBg} border ${theme.borderLight} rounded-3xl shadow-2xl w-full max-w-sm p-6 space-y-4`}
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="flex items-center justify-between">
                            <div>
                                <h3 className={`text-lg font-black ${theme.textHeading}`}>Customer Menu QR</h3>
                                <p className={`text-xs font-semibold ${theme.textMuted}`}>
                                    Read-only menu for customers
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setIsMenuQrOpen(false)}
                                className={`p-2 rounded-full ${theme.pageBg} ${theme.textMuted} hover:text-red-500`}
                            >
                                <X size={18} />
                            </button>
                        </div>

                        <div ref={menuQrRef} className="bg-white p-5 rounded-2xl border border-slate-200 flex flex-col items-center justify-center gap-2">
                            <QRCodeCanvas
                                value={menuQrUrl}
                                size={210}
                                level="H"
                                includeMargin={false}
                            />
                            <span className="text-[11px] font-bold text-slate-500 text-center break-all">
                                {activeSettings?.shopName || "Digital Menu"}
                            </span>
                        </div>

                        <div className="flex gap-2">
                            <button
                                type="button"
                                onClick={handleDownloadMenuQr}
                                className="flex-1 py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
                            >
                                <Download size={15} />
                                <span>Download QR</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    navigator.clipboard?.writeText(menuQrUrl);
                                    toast.success("Menu link copied");
                                }}
                                className={`py-2.5 px-4 rounded-xl border ${theme.borderLight} ${theme.textPrimary} text-xs font-black flex items-center justify-center gap-1.5 hover:border-indigo-400 cursor-pointer`}
                            >
                                <Copy size={14} />
                                <span>Copy Link</span>
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default TakeawayOrder;
