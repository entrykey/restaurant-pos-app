import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Upload, Package, Search, Plus, Edit3, Trash2, Globe, Layers, Boxes, X, History, PackagePlus, PackageOpen, ShoppingBag, AlertTriangle, TrendingUp, Filter } from 'lucide-react';
import ThemeLoader from '../../components/ui/ThemeLoader';
import { BUSINESS_FEATURES } from '../../config/businessTypes';
import CommonTable from '../../components/CommonTable';
import { getCommonFieldKeys } from '../../config/itemFields';
import { ROUTE_ACCESS } from '../../config/permissionStructure';
import { useAuth } from '../../context/AuthContext';
import { useApp } from '../../context/AppContext';
import { useTheme } from '../../context/ThemeContext';
import { useText } from '../../context/TextContext';
import { itemService, inventoryService } from '../../services/api';
import { useNavigate, useLocation, useSearchParams } from 'react-router-dom';
import { toast } from 'react-hot-toast';
import ProductPage from './ProductPage';
import Modal from '../../components/ui/Modal';
import CommonSelect from '../../components/ui/CommonSelect';
import BulkUploadModal from '../../components/modals/BulkUploadModal';
import StockAdjustmentModal from '../../components/modals/StockAdjustmentModal';
import RepackModal from '../../components/modals/RepackModal';

// Define field sets for each mode
const MENU_FIELD_KEYS = [
    "barcode", "item_code", "name", "description", "category_id",
    "unit_id", "selling_price", "tax_id", "hsn_sac_code", "status"
];

const RAW_FIELD_KEYS = [
    "barcode", "item_code", "name", "description", "category_id",
    "unit_id", "purchase_price", "selling_price", "opening_stock",
    "weight_based", "status"
];

const TRADE_FIELD_KEYS = [
    "barcode", "item_code", "name", "description", "category_id",
    "unit_id", "purchase_price", "selling_price", "opening_stock", "tax_percent",
    "status"
];

const formatStockQty = (val) => {
    if (val === undefined || val === null || val === "" || isNaN(val)) return '0';
    const num = Number(val);
    if (Number.isInteger(num)) return String(num);
    return parseFloat(num.toFixed(3)).toString();
};

const Inventory = ({
    menu,
    setMenu,
    inventoryItems,
    setInventoryItems,
    formatCurrency,
    settings,
    hasPermissionFor,
}) => {
    const { user } = useAuth();
    const { activeBranchId, currentShopId, businessTypeData, businessType } = useApp();
    const { theme } = useTheme();
    const { t } = useText();
    const isAdmin = user?.role === 'Admin';

    const features = businessTypeData?.features || BUSINESS_FEATURES[businessType] || { 
        sellManufacturedItems: true, 
        sellStockItems: true, 
        sellTradeItems: true 
    };

    const canViewItems = hasPermissionFor?.("inventory", "inventory", "view");
    const canManageItems = (hasPermissionFor?.("inventory", "inventory", "edit") || hasPermissionFor?.("inventory", "inventory", "create"));
    const canDeleteItems = hasPermissionFor?.("inventory", "inventory", "delete");

    const canViewTradeItems = hasPermissionFor?.("inventory", "tradeitem", "view");
    const canManageTradeItems = (hasPermissionFor?.("inventory", "tradeitem", "edit") || hasPermissionFor?.("inventory", "tradeitem", "create"));
    const canDeleteTradeItems = hasPermissionFor?.("inventory", "tradeitem", "delete");

    const canViewMenu = hasPermissionFor?.("inventory", "menu", "view");
    const canManageMenu = (hasPermissionFor?.("inventory", "menu", "edit") || hasPermissionFor?.("inventory", "menu", "create"));
    const canDeleteMenu = hasPermissionFor?.("inventory", "menu", "delete");

    const location = useLocation();
    const [searchParams, setSearchParams] = useSearchParams();

    // Default to preferred or first allowed tab
    const [activeTab, setActiveTab] = useState(() => {
        const fromState = location.state?.activeTab;
        const fromUrl = searchParams.get('tab');
        const preferred = fromState || fromUrl;

        if (preferred === "raw" && canViewItems) return "raw";
        if (preferred === "menu" && canViewMenu) return "menu";
        if (preferred === "trade" && canViewTradeItems) return "trade";

        if (canViewItems) return "raw";
        if (canViewMenu) return "menu";
        if (canViewTradeItems) return "trade";
        return "raw"; // Fallback
    });

    const handleTabChange = (tabKey) => {
        setActiveTab(tabKey);
        setSearchParams({ tab: tabKey }, { replace: true });
    };

    const [inventorySearch, setInventorySearch] = useState("");
    const [loadingItemId, setLoadingItemId] = useState(null); // while fetching item by id for edit
    const [visibleFields, setVisibleFields] = useState([]);
    const navigate = useNavigate();

    // --- Pagination & Data State ---
    const [localItems, setLocalItems] = useState([]);
    const [currentPage, setCurrentPage] = useState(1);
    const [totalPages, setTotalPages] = useState(1);
    const [totalItems, setTotalItems] = useState(0);
    const [pageSize, setPageSize] = useState(10);
    const [loadingItems, setLoadingItems] = useState(false);
    const [refreshTrigger, setRefreshTrigger] = useState(0);

    const [isProductModalOpen, setIsProductModalOpen] = useState(false);
    const [editingProductId, setEditingProductId] = useState(null);
    const [usedCategories, setUsedCategories] = useState([]);
    const [selectedCategory, setSelectedCategory] = useState("ALL");
    const [selectedTaxFilter, setSelectedTaxFilter] = useState("ALL");
    const [selectedSort, setSelectedSort] = useState("DEFAULT");
    const [isBulkModalOpen, setIsBulkModalOpen] = useState(false);

    const branchId = activeBranchId || (user?.branchIds?.length ? user.branchIds[0] : null);

    const normalizeCategoryValue = (val) => {
        if (val == null || val === "" || val === "ALL") return "ALL";
        return String(val);
    };

    const categoryOptions = useMemo(
        () => [
            { _id: "ALL", name: "All Categories" },
            ...usedCategories.map((c) => ({
                ...c,
                _id: normalizeCategoryValue(c._id ?? c.id),
            })),
        ],
        [usedCategories]
    );

    const taxOptions = useMemo(
        () => [
            { _id: "ALL", name: "All Tax Rates" },
            { _id: "EXEMPT", name: "0% (Exempt)" },
            { _id: "5", name: "5% Tax" },
            { _id: "12", name: "12% Tax" },
            { _id: "18", name: "18% Tax" },
            { _id: "28", name: "28% Tax" },
        ],
        []
    );

    const sortOptions = useMemo(
        () => [
            { _id: "DEFAULT", name: "Sort: Default" },
            { _id: "NAME_ASC", name: "Sort: Name (A - Z)" },
            { _id: "NAME_DESC", name: "Sort: Name (Z - A)" },
            { _id: "PRICE_ASC", name: "Sort: Price (Low → High)" },
            { _id: "PRICE_DESC", name: "Sort: Price (High → Low)" },
            { _id: "STOCK_DESC", name: "Sort: Stock (High → Low)" },
            { _id: "STOCK_ASC", name: "Sort: Stock (Low → High)" },
            { _id: "TAX_DESC", name: "Sort: Tax (High → Low)" },
            { _id: "TAX_ASC", name: "Sort: Tax (Low → High)" },
        ],
        []
    );

    // Stock Adjustment State
    const [isAdjustmentModalOpen, setIsAdjustmentModalOpen] = useState(false);
    const [selectedAdjustmentItem, setSelectedAdjustmentItem] = useState(null);
    const [selectedAdjustmentVariant, setSelectedAdjustmentVariant] = useState(null);

    // Repack State
    const [isRepackModalOpen, setIsRepackModalOpen] = useState(false);
    const [selectedRepackItem, setSelectedRepackItem] = useState(null);

    // Item History State
    const [isHistoryModalOpen, setIsHistoryModalOpen] = useState(false);
    const [selectedHistoryItem, setSelectedHistoryItem] = useState(null);
    const [historyData, setHistoryData] = useState([]);
    const [loadingHistory, setLoadingHistory] = useState(false);
    const [showLowStockOnly, setShowLowStockOnly] = useState(false);

    // Item Delete Impact & Confirmation State
    const [deleteModalOpen, setDeleteModalOpen] = useState(false);
    const [deleteTargetItem, setDeleteTargetItem] = useState(null);
    const [deleteImpact, setDeleteImpact] = useState(null);
    const [loadingDeleteImpact, setLoadingDeleteImpact] = useState(false);
    const [isDeletingItem, setIsDeletingItem] = useState(false);

    // Reset page, category, tax, sort, local items, and stock alert filter on tab change
    useEffect(() => {
        setLocalItems([]);
        setCurrentPage(1);
        setSelectedCategory("ALL");
        setSelectedTaxFilter("ALL");
        setSelectedSort("DEFAULT");
        setShowLowStockOnly(false);
    }, [activeTab]);

    // Reset page on search change
    useEffect(() => {
        setCurrentPage(1);
    }, [inventorySearch]);

    // Ensure activeTab is valid if features change
    useEffect(() => {
        if (activeTab === "raw" && !canViewItems) {
            if (canViewMenu) setActiveTab("menu");
            else if (canViewTradeItems) setActiveTab("trade");
        } else if (activeTab === "menu" && !canViewMenu) {
            if (canViewItems) setActiveTab("raw");
            else if (canViewTradeItems) setActiveTab("trade");
        } else if (activeTab === "trade" && !canViewTradeItems) {
            if (canViewItems) setActiveTab("raw");
            else if (canViewMenu) setActiveTab("menu");
        }
    }, [canViewMenu, canViewItems, canViewTradeItems, activeTab]);

    // Fetch Used Categories for the current tab
    useEffect(() => {
        const fetchCategories = async () => {
            if (!currentShopId) return;
            try {
                const params = {
                    shopId: currentShopId,
                    branchId,
                    itemType: activeTab === "menu" ? "MANUFACTURED" : (activeTab === "raw" ? "STOCK" : "TRADE"),
                };
                const categories = await itemService.getUsedCategories(params);
                setUsedCategories(categories || []);
            } catch (err) {
                console.error("Failed to fetch used categories:", err);
            }
        };
        fetchCategories();
    }, [activeTab, branchId, currentShopId]);

    const fetchPaginatedItems = useCallback(async () => {
        if (!currentShopId) return;
        setLoadingItems(true);
        try {
            let sortBy = undefined;
            let sortOrder = undefined;
            if (selectedSort === "NAME_ASC") { sortBy = "name"; sortOrder = "asc"; }
            else if (selectedSort === "NAME_DESC") { sortBy = "name"; sortOrder = "desc"; }
            else if (selectedSort === "PRICE_ASC") { sortBy = "pricing.sellingPrice"; sortOrder = "asc"; }
            else if (selectedSort === "PRICE_DESC") { sortBy = "pricing.sellingPrice"; sortOrder = "desc"; }
            else if (selectedSort === "STOCK_ASC") { sortBy = "quantityOnHand"; sortOrder = "asc"; }
            else if (selectedSort === "STOCK_DESC") { sortBy = "quantityOnHand"; sortOrder = "desc"; }
            else if (selectedSort === "TAX_ASC") { sortBy = "taxPercent"; sortOrder = "asc"; }
            else if (selectedSort === "TAX_DESC") { sortBy = "taxPercent"; sortOrder = "desc"; }

            const payload = {
                page: currentPage,
                limit: pageSize,
                search: inventorySearch,
                sortBy,
                sortOrder,
                filters: {
                    shopId: currentShopId,
                    branchId,
                    itemType: activeTab === "menu" ? "MANUFACTURED" : (activeTab === "raw" ? "STOCK" : "TRADE"),
                    categoryId: selectedCategory === "ALL" ? undefined : selectedCategory,
                    taxPercent: selectedTaxFilter === "ALL" ? undefined : (selectedTaxFilter === "EXEMPT" ? 0 : Number(selectedTaxFilter)),
                },
            };

            const response = await itemService.getItems(payload);
            if (response && response.data) {
                setLocalItems(response.data.map((item) => ({ ...item, id: item._id })));
                if (response.pagination) {
                    setTotalPages(response.pagination.totalPages || 1);
                    setTotalItems(response.pagination.total || 0);
                }
            }
        } catch (error) {
            console.error("Failed to fetch paginated items:", error);
        } finally {
            setLoadingItems(false);
        }
    }, [
        activeTab,
        branchId,
        currentPage,
        pageSize,
        currentShopId,
        inventorySearch,
        selectedCategory,
        selectedTaxFilter,
        selectedSort,
    ]);

    // Fetch items when filters, page, or refresh change
    useEffect(() => {
        fetchPaginatedItems();
    }, [fetchPaginatedItems, refreshTrigger]);

    const handleCategoryChange = (val) => {
        const category = normalizeCategoryValue(val);
        setSelectedCategory(category);
        setCurrentPage(1);
    };

    const handlePageSizeChange = (newSize) => {
        setPageSize(Number(newSize));
        setCurrentPage(1);
    };

    useEffect(() => {
        if (activeTab === "menu") {
            setVisibleFields(MENU_FIELD_KEYS);
        } else if (activeTab === "raw") {
            setVisibleFields(RAW_FIELD_KEYS);
        } else {
            setVisibleFields(TRADE_FIELD_KEYS);
        }
    }, [activeTab]);

    // Listener for settings updates (optional, keeping for compatibility if Settings page updates fields)
    useEffect(() => {
        const handleUpdates = () => {
            // If settings update "visibleInventoryFields", we might want to respect that *within* the context of the tab
            // For now, ignoring to ensure the strict split user requested.
        };
        window.addEventListener('inventoryFieldsUpdated', handleUpdates);
        return () => window.removeEventListener('inventoryFieldsUpdated', handleUpdates);
    }, []);

    const getItemTaxInfo = useCallback((item) => {
        if (!item) return { percent: 0, isExclusive: false, typeLabel: 'Inclusive', typeShort: 'Incl.', hasTax: false, displayText: '0% (Exempt)' };
        let percent = item.taxPercent;
        if (percent === undefined || percent === null) {
            if (item.taxId && typeof item.taxId === 'object' && item.taxId.percentage !== undefined) {
                percent = item.taxId.percentage;
            }
        }
        const numPercent = Number(percent) || 0;

        let isExclusive = false;
        if (item.isExclusiveTax !== undefined && item.isExclusiveTax !== null) {
            isExclusive = Boolean(item.isExclusiveTax);
        } else if (item.taxId && typeof item.taxId === 'object' && item.taxId.taxType) {
            isExclusive = String(item.taxId.taxType).toUpperCase() === 'EXCLUSIVE';
        }

        const typeLabel = isExclusive ? 'Exclusive' : 'Inclusive';
        const typeShort = isExclusive ? 'Excl.' : 'Incl.';

        return {
            percent: numPercent,
            isExclusive,
            typeLabel,
            typeShort,
            hasTax: numPercent > 0,
            displayText: `${numPercent}% (${typeShort})`
        };
    }, []);

    // Helper to check if an item exceeds its stock alert limit
    const checkItemIsLowStock = useCallback((item) => {
        if (!item) return false;
        const minAlert = item.stockSettings?.minStockAlert ?? item.minStockAlert ?? 0;
        const qty = item.quantityOnHand ?? 0;

        const portions = (Array.isArray(item.portionPricing) && item.portionPricing.length > 0)
            ? item.portionPricing
            : (Array.isArray(item.pricing?.portionPricing) && item.pricing.portionPricing.length > 0)
                ? item.pricing.portionPricing
                : (Array.isArray(item.variants) && item.variants.length > 0)
                    ? item.variants
                    : null;

        if (portions && portions.length > 0 && item.inventoryMode === 'separate') {
            return portions.some((p) => {
                const pQty = Number(p.quantityOnHand ?? p.openingStock ?? p.quantity ?? p.currentStock ?? p.stock ?? p.qty) || 0;
                return minAlert > 0 ? pQty <= minAlert : (item.minStockAlert != null || item.stockSettings?.minStockAlert != null ? pQty <= minAlert : false);
            });
        } else {
            return minAlert > 0 ? qty <= minAlert : (item.minStockAlert != null || item.stockSettings?.minStockAlert != null ? qty <= minAlert : false);
        }
    }, []);

    // Calculate summary statistics for active tab
    const tabStats = useMemo(() => {
        let lowStockCount = 0;
        let totalStockProfit = 0;

        localItems.forEach((item) => {
            const qty = item.quantityOnHand ?? 0;

            const portions = (Array.isArray(item.portionPricing) && item.portionPricing.length > 0)
                ? item.portionPricing
                : (Array.isArray(item.pricing?.portionPricing) && item.pricing.portionPricing.length > 0)
                    ? item.pricing.portionPricing
                    : (Array.isArray(item.variants) && item.variants.length > 0)
                        ? item.variants
                        : null;

            if (checkItemIsLowStock(item)) {
                lowStockCount++;
            }

            if (portions && portions.length > 0 && item.inventoryMode === 'separate') {
                portions.forEach((p) => {
                    const pQty = Number(p.quantityOnHand ?? p.openingStock ?? p.quantity ?? p.currentStock ?? p.stock ?? p.qty) || 0;
                    const pSalePrice = Number(p.price || item.pricing?.sellingPrice || item.sellingPrice) || 0;
                    const pPurchasePrice = Number(p.costPrice || item.pricing?.purchasePrice || item.purchasePrice || item.costPerUnit) || 0;
                    const margin = pSalePrice - pPurchasePrice;
                    if (margin > 0) {
                        totalStockProfit += margin * (pQty > 0 ? pQty : 1);
                    }
                });
            } else {
                const defaultPortion = portions && portions.length > 0 ? (portions.find(p => p.isDefault) || portions[0]) : null;
                const salePrice = Number(item.pricing?.sellingPrice ?? item.sellingPrice ?? defaultPortion?.price) || 0;
                const purchasePrice = Number(item.pricing?.purchasePrice ?? item.purchasePrice ?? item.costPerUnit) || 0;
                const margin = salePrice - purchasePrice;
                if (margin > 0) {
                    totalStockProfit += margin * (qty > 0 ? qty : 1);
                }
            }
        });

        return {
            totalItemsCount: totalItems || localItems.length,
            lowStockCount,
            totalStockProfit,
        };
    }, [localItems, totalItems, checkItemIsLowStock]);

    const targetItemType = activeTab === "menu" ? "MANUFACTURED" : (activeTab === "raw" ? "STOCK" : "TRADE");
    const tabFilteredItems = useMemo(() => {
        return localItems.filter(item => (item.itemType || 'STOCK').toUpperCase() === targetItemType);
    }, [localItems, targetItemType]);

    // Filter items by Tax Filter if set
    const taxFilteredItems = useMemo(() => {
        if (selectedTaxFilter === "ALL") return tabFilteredItems;
        return tabFilteredItems.filter((item) => {
            const info = getItemTaxInfo(item);
            if (selectedTaxFilter === "EXEMPT") {
                return info.percent === 0 || !info.hasTax;
            }
            const targetTax = Number(selectedTaxFilter);
            return Math.abs(info.percent - targetTax) < 0.1;
        });
    }, [tabFilteredItems, selectedTaxFilter]);

    // Filter items by stock alert if showLowStockOnly is active
    const lowStockFilteredItems = useMemo(() => {
        if (!showLowStockOnly) return taxFilteredItems;
        return taxFilteredItems.filter(item => checkItemIsLowStock(item));
    }, [taxFilteredItems, showLowStockOnly, checkItemIsLowStock]);

    // Sort items based on selectedSort option
    const filteredData = useMemo(() => {
        const items = [...lowStockFilteredItems];

        if (selectedSort === "NAME_ASC") {
            return items.sort((a, b) => (a.name || "").localeCompare(b.name || ""));
        }
        if (selectedSort === "NAME_DESC") {
            return items.sort((a, b) => (b.name || "").localeCompare(a.name || ""));
        }
        if (selectedSort === "PRICE_ASC") {
            return items.sort((a, b) => {
                const pA = a.pricing?.sellingPrice ?? a.sellingPrice ?? 0;
                const pB = b.pricing?.sellingPrice ?? b.sellingPrice ?? 0;
                return pA - pB;
            });
        }
        if (selectedSort === "PRICE_DESC") {
            return items.sort((a, b) => {
                const pA = a.pricing?.sellingPrice ?? a.sellingPrice ?? 0;
                const pB = b.pricing?.sellingPrice ?? b.sellingPrice ?? 0;
                return pB - pA;
            });
        }
        if (selectedSort === "STOCK_ASC") {
            return items.sort((a, b) => (a.quantityOnHand ?? 0) - (b.quantityOnHand ?? 0));
        }
        if (selectedSort === "STOCK_DESC") {
            return items.sort((a, b) => (b.quantityOnHand ?? 0) - (a.quantityOnHand ?? 0));
        }
        if (selectedSort === "TAX_ASC") {
            return items.sort((a, b) => getItemTaxInfo(a).percent - getItemTaxInfo(b).percent);
        }
        if (selectedSort === "TAX_DESC") {
            return items.sort((a, b) => getItemTaxInfo(b).percent - getItemTaxInfo(a).percent);
        }

        // Default sorting: Stock alert items / in-stock first
        return items.sort((a, b) => {
            const qtyA = a.quantityOnHand ?? 0;
            const qtyB = b.quantityOnHand ?? 0;

            const aHasStock = qtyA > 0;
            const bHasStock = qtyB > 0;

            if (aHasStock && !bHasStock) return -1;
            if (!aHasStock && bHasStock) return 1;
            return 0;
        });
    }, [lowStockFilteredItems, selectedSort]);



    const canView = activeTab === "menu" ? canViewMenu : (activeTab === "raw" ? canViewItems : canViewTradeItems);
    const canManage = activeTab === "menu" ? canManageMenu : (activeTab === "raw" ? canManageItems : canManageTradeItems);
    const canDelete = activeTab === "menu" ? canDeleteMenu : (activeTab === "raw" ? canDeleteItems : canDeleteTradeItems);

    const menuHeading = t('INVENTORY', 'menu_heading', 'Manufactured Items');
    const itemsHeading = t('INVENTORY', 'items_heading', 'Stock Items');
    const tradeHeading = t('INVENTORY', 'trade_items_heading', 'Trade Items');



    const handleOpenAddModal = () => {
        setEditingProductId(null);
        setIsProductModalOpen(true);
    };

    const closeDeleteModal = () => {
        if (isDeletingItem) return;
        setDeleteModalOpen(false);
        setDeleteTargetItem(null);
        setDeleteImpact(null);
    };

    const handleRequestDeleteItem = async (item) => {
        const itemId = item?._id || item?.id || item?.itemId;
        if (!itemId) return;
        setDeleteTargetItem(item);
        setDeleteImpact(null);
        setDeleteModalOpen(true);
        setLoadingDeleteImpact(true);
        try {
            const impact = await itemService.getItemDeleteImpact(itemId);
            setDeleteImpact(impact);
        } catch (error) {
            console.error("Failed to fetch item delete impact:", error);
            toast.error(error?.message || "Failed to load related records for this item");
        } finally {
            setLoadingDeleteImpact(false);
        }
    };

    const handleConfirmDeleteItem = async () => {
        const itemId = deleteTargetItem?._id || deleteTargetItem?.id || deleteTargetItem?.itemId;
        if (!itemId || isDeletingItem) return;
        setIsDeletingItem(true);
        try {
            await itemService.deleteItem(itemId);
            toast.success(`${deleteTargetItem?.name || "Item"} and related records deleted`);
            setDeleteModalOpen(false);
            setDeleteTargetItem(null);
            setDeleteImpact(null);
            setRefreshTrigger(prev => prev + 1);
        } catch (error) {
            console.error("Failed to delete item:", error);
            toast.error(error?.message || "Failed to delete item");
        } finally {
            setIsDeletingItem(false);
        }
    };

    const toggleItemStatus = async (item) => {
        const itemId = item._id || item.id;
        const newStatus = item.status === "ACTIVE" ? "INACTIVE" : "ACTIVE";

        try {
            setLoadingItemId(itemId);
            await itemService.updateItem(itemId, { status: newStatus });
            setRefreshTrigger(prev => prev + 1);
        } catch (error) {
            console.error("Failed to toggle item status:", error);
        } finally {
            setLoadingItemId(null);
        }
    };

    const toggleSellableStatus = async (item) => {
        const itemId = item._id || item.id;
        const newSellable = item.isSellable === false ? true : false;
        const itemType = item.itemType || 'STOCK';

        if (newSellable) {
            if (itemType === 'STOCK' && settings?.ENABLE_STOCK_ITEMS === false) {
                toast.success("Item enabled for POS sales (overriding disabled Stock Items setting).");
            } else if (itemType === 'MANUFACTURED' && settings?.ENABLE_MANUFACTURED_ITEMS === false) {
                toast.success("Item enabled for POS sales (overriding disabled Manufactured Items setting).");
            } else if (itemType === 'TRADE' && settings?.ENABLE_TRADE_ITEMS === false) {
                toast.success("Item enabled for POS sales (overriding disabled Trade Items setting).");
            } else {
                toast.success("Item enabled for POS sales.");
            }
        }

        try {
            setLoadingItemId(itemId);
            await itemService.updateItem(itemId, { isSellable: newSellable });
            setRefreshTrigger(prev => prev + 1);
        } catch (error) {
            console.error("Failed to toggle sellable status:", error);
        } finally {
            setLoadingItemId(null);
        }
    };

    const handleEditItem = async (item) => {
        const itemId = item._id || item.id || item.itemId;
        if (!itemId) {
            console.error("Edit clicked for row without a valid id");
            return;
        }
        setEditingProductId(itemId);
        setIsProductModalOpen(true);
    };

    const handleProductModalClose = (savedItem, keepOpen = false) => {
        if (savedItem) {
            setRefreshTrigger(prev => prev + 1);
            if (savedItem.itemType === 'MANUFACTURED' && canViewMenu) {
                handleTabChange('menu');
            } else if (savedItem.itemType === 'STOCK' && canViewItems) {
                handleTabChange('raw');
            } else if (savedItem.itemType === 'TRADE' && canViewTradeItems) {
                handleTabChange('trade');
            }
        }
        
        if (!keepOpen) {
            setIsProductModalOpen(false);
            setEditingProductId(null);
        }
    };

    const handleViewHistory = async (item) => {
        const itemId = item._id || item.id;
        setSelectedHistoryItem(item);
        setIsHistoryModalOpen(true);
        setLoadingHistory(true);
        try {
            const history = await inventoryService.getItemHistory(itemId, activeBranchId);
            setHistoryData(history || []);
        } catch (error) {
            console.error("Failed to fetch item history:", error);
            setHistoryData([]);
        } finally {
            setLoadingHistory(false);
        }
    };

    const taxColumn = {
        header: "Tax",
        key: "taxPercent",
        headerClassName: "text-center",
        className: "text-center",
        exportValue: (_, item) => {
            const info = getItemTaxInfo(item);
            return info.hasTax ? `${info.percent}% (${info.typeLabel})` : "0% (Exempt)";
        },
        render: (_, item) => {
            const info = getItemTaxInfo(item);
            if (!info.hasTax) {
                return (
                    <div className="flex flex-col items-center gap-0.5">
                        <span className={`text-xs font-bold opacity-40 ${theme.textSecondary}`}>0%</span>
                        <span className={`text-[9px] font-semibold uppercase tracking-wider opacity-30 ${theme.textSecondary}`}>Exempt</span>
                    </div>
                );
            }
            return (
                <div className="flex flex-col items-center gap-0.5">
                    <span className={`text-sm font-extrabold ${theme.textHeading}`}>
                        {info.percent}%
                    </span>
                    <span className={`text-[10px] font-black uppercase tracking-wider ${
                        info.isExclusive 
                            ? "text-amber-600 dark:text-amber-400" 
                            : "text-emerald-600 dark:text-emerald-400"
                    }`}>
                        {info.typeLabel}
                    </span>
                </div>
            );
        }
    };

    // --- Helpers for Portion/Variant Stock & Price ---
    const getItemPortions = (item) => {
        if (!item) return null;
        const portions = (Array.isArray(item.portionPricing) && item.portionPricing.length > 0)
            ? item.portionPricing
            : (Array.isArray(item.pricing?.portionPricing) && item.pricing.portionPricing.length > 0)
                ? item.pricing.portionPricing
                : (Array.isArray(item.variants) && item.variants.length > 0)
                    ? item.variants
                    : null;
        return portions;
    };

    const getPortionStockQty = (p) => {
        if (!p) return 0;
        const val = p.quantityOnHand ?? p.openingStock ?? p.quantity ?? p.currentStock ?? p.stock ?? p.qty;
        return Number(val) || 0;
    };

    const getPortionAvailableFromShared = (totalQty, p) => {
        const factor = Number(p?.quantityFactor) || 1;
        const qty = Number(totalQty) || 0;
        if (factor <= 0) return qty;
        return Math.round((qty / factor) * 100) / 100;
    };

    const stockColumn = {
        header: "Stock",
        key: "_id",
        headerClassName: "text-center",
        className: "text-center",
        exportValue: (_, item) => {
            const portions = getItemPortions(item);
            if (portions && portions.length > 0 && item.inventoryMode === 'separate') {
                return portions.map(p => {
                    const pQty = getPortionStockQty(p);
                    return `${p.name || 'Variant'}: ${pQty}`;
                }).join(' | ');
            }
            if (portions && portions.length > 0) {
                const totalQty = item.quantityOnHand ?? 0;
                const breakdown = portions.map(p => {
                    const factor = Number(p.quantityFactor) || 1;
                    const avail = getPortionAvailableFromShared(totalQty, p);
                    return `${p.name || 'Portion'} (×${factor}): ${avail}`;
                }).join(' | ');
                return `Total: ${totalQty} (${breakdown})`;
            }
            return item.quantityOnHand ?? 0;
        },
        render: (id, item) => {
            const portions = getItemPortions(item);
            const isSeparate = item.inventoryMode === 'separate';
            const damaged = item.damagedQuantity ?? 0;
            const min = item.stockSettings?.minStockAlert ?? item.minStockAlert ?? 0;
            const unitName = item.unitId?.name || "";

            const handleStockClick = (e, targetVariant = null) => {
                e.stopPropagation();
                if (!canManage) return;
                setSelectedAdjustmentItem(item);
                setSelectedAdjustmentVariant(targetVariant || (isSeparate && portions && portions.length > 0 ? portions[0] : null));
                setIsAdjustmentModalOpen(true);
            };

            if (portions && portions.length > 0 && isSeparate) {
                return (
                    <div 
                        className="flex flex-col items-center gap-1.5 cursor-pointer group/stock"
                        onClick={(e) => handleStockClick(e)}
                        title={canManage ? "Click to adjust stock" : ""}
                    >
                        <div className="flex flex-col items-center justify-center gap-1.5 min-w-[200px]">
                            {portions.map((p, idx) => {
                                const pQty = getPortionStockQty(p);
                                const isLow = pQty <= min && min > 0;
                                return (
                                    <div key={idx} className="flex items-center gap-1.5">
                                        <div className={`inline-flex items-center gap-1 px-3 py-1 rounded-xl text-xs font-black border transition-all ${isLow
                                            ? "bg-red-50 text-red-600 border-red-200 group-hover/stock:bg-red-100"
                                            : "bg-emerald-50 text-emerald-700 border-emerald-200 group-hover/stock:bg-emerald-100"
                                            }`}>
                                            {isLow && <AlertTriangle size={12} className="text-amber-500 flex-shrink-0 inline-block mr-0.5" title="Low stock alert" />}
                                            <span className={`opacity-70 font-bold ${theme.textSecondary}`}>{p.name || `Var ${idx + 1}`}:</span>
                                            <span className="font-extrabold">{formatStockQty(pQty)}</span>
                                            {unitName && <span className="font-medium text-[10px] opacity-60">{unitName}</span>}
                                        </div>
                                        {canManage && (
                                            <button
                                                onClick={(e) => handleStockClick(e, p)}
                                                className="w-6 h-6 rounded-full flex items-center justify-center transition-all bg-indigo-50 text-indigo-600 border border-indigo-100 hover:bg-indigo-600 hover:text-white shadow-sm active:scale-90"
                                                title={`Adjust ${p.name || 'Variant'} Stock`}
                                            >
                                                <Plus size={12} />
                                            </button>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                        {damaged > 0 && (
                            <div className="px-2 py-0.5 rounded-lg bg-orange-50 text-orange-600 border border-orange-100 text-[10px] font-black">
                                {damaged} Damaged
                            </div>
                        )}
                    </div>
                );
            }

            const qty = item.quantityOnHand ?? null;
            const low = qty !== null && qty <= min && min > 0;

            if (portions && portions.length > 0 && !isSeparate) {
                const totalQty = qty ?? 0;
                return (
                    <div
                        className="flex flex-col items-center gap-1.5 cursor-pointer group/stock"
                        onClick={(e) => handleStockClick(e, null)}
                        title={canManage ? "Click to adjust shared stock" : ""}
                    >
                        <div className="flex items-center gap-2">
                            <div className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-black border transition-all ${low
                                ? "bg-red-50 text-red-600 border-red-200 group-hover/stock:bg-red-100"
                                : "bg-emerald-50 text-emerald-700 border-emerald-200 group-hover/stock:bg-emerald-100"
                                }`}>
                                {low && <AlertTriangle size={12} className="text-amber-500 flex-shrink-0 inline-block mr-0.5" title="Low stock alert" />}
                                <span>Total: {formatStockQty(totalQty)}</span>
                                {unitName && <span className="font-medium text-[10px] opacity-60">{unitName}</span>}
                            </div>
                            {canManage && (
                                <button
                                    onClick={(e) => handleStockClick(e, null)}
                                    className="w-7 h-7 rounded-full flex items-center justify-center transition-all bg-indigo-50 text-indigo-600 border border-indigo-100 hover:bg-indigo-600 hover:text-white shadow-sm active:scale-90"
                                    title="Adjust Shared Stock"
                                >
                                    <Plus size={14} />
                                </button>
                            )}
                        </div>
                        <div className="flex flex-wrap items-center justify-center gap-1 max-w-[240px]">
                            {portions.map((p, idx) => {
                                const factor = Number(p.quantityFactor) || 1;
                                const avail = getPortionAvailableFromShared(totalQty, p);
                                return (
                                    <span
                                        key={idx}
                                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border ${theme.borderLight} text-[10px] font-bold ${theme.textSecondary}`}
                                        title={`Portion factor: ${factor}`}
                                    >
                                        <span className="font-extrabold">{p.name || `P${idx + 1}`}</span>
                                        <span className="opacity-60">(×{factor}):</span>
                                        <span className="font-black text-indigo-600 dark:text-indigo-400">{formatStockQty(avail)}</span>
                                    </span>
                                );
                            })}
                        </div>
                        {damaged > 0 && (
                            <div className="px-2 py-0.5 rounded-lg bg-orange-50 text-orange-600 border border-orange-100 text-[10px] font-black">
                                {damaged} Damaged
                            </div>
                        )}
                    </div>
                );
            }

            if (qty === null && damaged === 0) {
                return <span className="text-[11px] text-gray-300 font-bold">-</span>;
            }

            return (
                <div 
                    className="flex flex-col items-center gap-1 cursor-pointer group/stock"
                    onClick={(e) => handleStockClick(e)}
                    title={canManage ? "Click to adjust stock" : ""}
                >
                    <div className="flex items-center gap-2">
                        <div className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-black border transition-all ${low
                            ? "bg-red-50 text-red-600 border-red-200 group-hover/stock:bg-red-100"
                            : "bg-emerald-50 text-emerald-700 border-emerald-200 group-hover/stock:bg-emerald-100"
                            }`}>
                            {low && <AlertTriangle size={12} className="text-amber-500 flex-shrink-0 inline-block mr-0.5" title="Low stock alert" />}
                            {formatStockQty(qty)}
                            <span className="font-medium text-[10px] opacity-60">{unitName}</span>
                        </div>
                        {canManage && (
                            <button
                                onClick={(e) => handleStockClick(e)}
                                className="w-7 h-7 rounded-full flex items-center justify-center transition-all bg-indigo-50 text-indigo-600 border border-indigo-100 hover:bg-indigo-600 hover:text-white shadow-sm active:scale-90"
                                title="Adjust Stock"
                            >
                                <Plus size={14} />
                            </button>
                        )}
                    </div>
                    {damaged > 0 && (
                        <div className="px-2 py-0.5 rounded-lg bg-orange-50 text-orange-600 border border-orange-100 text-[10px] font-black">
                            {damaged} Damaged
                        </div>
                    )}
                </div>
            );
        }
    };

    // --- Columns Definition ---

    // 1. Menu Columns (Existing)
    const menuColumns = [
        {
            header: "Item Details",
            key: "name",
            required: true,
            render: (value, item) => (
                <>
                    <div className={`font-black text-lg ${theme.textHeading}`}>{value}</div>
                    <div className={`text-xs font-bold ${theme.textSecondary}`}>Code: {item.itemCode || item.id}</div>
                    {item.secondaryUnitId && item.conversionFactor > 1 && (
                        <div className="mt-1 flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-100 text-[10px] font-black w-fit">
                            1 {item.unitId?.name || item.unitId?.code} = {item.conversionFactor} {item.secondaryUnitId.name || item.secondaryUnitId.code}
                        </div>
                    )}
                    {item.ingredients && item.ingredients.length > 0 && (
                        <div className="flex gap-1 mt-1 flex-wrap">
                            {item.ingredients.map((ing, i) => (
                                <span key={i} className="text-[9px] bg-orange-50 text-orange-600 px-1.5 py-0.5 rounded border border-orange-100">
                                    {ing.name}
                                </span>
                            ))}
                        </div>
                    )}
                </>
            )
        },
        {
            header: "Category",
            key: "categoryId",
            exportValue: (_, item) => item.categoryId?.name || item.categoryId?.id || "Other",
            render: (value, item) => (
                <span className="bg-indigo-50 text-indigo-700 px-4 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wide">
                    {item.categoryId?.name || value?.name || "Other Category"}
                </span>
            )
        },
        stockColumn,
        {
            header: "Price",
            key: "sellingPrice",
            headerClassName: "text-center",
            className: "text-center",
            exportValue: (_, item) => {
                const portions = (Array.isArray(item.portionPricing) && item.portionPricing.length > 0)
                    ? item.portionPricing
                    : (Array.isArray(item.pricing?.portionPricing) && item.pricing.portionPricing.length > 0)
                        ? item.pricing.portionPricing
                        : null;
                if (portions && portions.length > 0) {
                    return portions.map(p => `${p.name || 'Variant'}: ${p.price || 0}`).join(' | ');
                }
                const sp = item.pricing?.sellingPrice ?? item.sellingPrice;
                const mrp = item.pricing?.mrp ?? item.mrp;
                const pp = item.pricing?.purchasePrice ?? item.purchasePrice;
                const parts = [];
                if (sp) parts.push(`Sale: ${sp}`);
                if (mrp) parts.push(`MRP: ${mrp}`);
                if (pp) parts.push(`Purchase: ${pp}`);
                return parts.join(' | ') || '-';
            },
            render: (_, item) => {
                const portions = (Array.isArray(item.portionPricing) && item.portionPricing.length > 0)
                    ? item.portionPricing
                    : (Array.isArray(item.pricing?.portionPricing) && item.pricing.portionPricing.length > 0)
                        ? item.pricing.portionPricing
                        : null;
                if (portions && portions.length > 0) {
                    return (
                        <div className="flex flex-col items-center gap-1">
                            <div className="flex flex-wrap items-center justify-center gap-1.5 max-w-[220px]">
                                {portions.map((p, idx) => (
                                    <span key={idx} className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border ${theme.borderLight} ${theme.textHeading} text-[11px] font-bold`}>
                                        <span className={`opacity-60 font-medium ${theme.textSecondary}`}>{p.name || `Var ${idx + 1}`}:</span>
                                        <span className="font-extrabold text-indigo-600 dark:text-indigo-400">{formatCurrency(p.price || 0)}</span>
                                    </span>
                                ))}
                            </div>
                        </div>
                    );
                }

                const sp = item.pricing?.sellingPrice ?? item.sellingPrice;
                const mrp = item.pricing?.mrp ?? item.mrp;
                const pp = item.pricing?.purchasePrice ?? item.purchasePrice;
                const hasAnyPrice = (sp != null && sp !== 0) || (mrp != null && mrp !== 0) || (pp != null && pp !== 0);

                if (!hasAnyPrice) {
                    return <span className={`text-xs opacity-40 ${theme.textSecondary}`}>-</span>;
                }

                return (
                    <div className="flex flex-col items-center gap-0.5">
                        {sp != null && sp !== 0 && (
                            <div className="flex items-center gap-1.5">
                                <span className={`text-[9px] font-black uppercase tracking-wider opacity-50 ${theme.textSecondary}`}>Sale</span>
                                <span className={`font-black text-sm ${theme.textHeading}`}>{formatCurrency(sp)}</span>
                            </div>
                        )}
                        {mrp != null && mrp !== 0 && (
                            <div className="flex items-center gap-1.5">
                                <span className={`text-[9px] font-black uppercase tracking-wider opacity-50 ${theme.textSecondary}`}>MRP</span>
                                <span className={`font-bold text-xs opacity-70 ${theme.textHeading}`}>{formatCurrency(mrp)}</span>
                            </div>
                        )}
                        {pp != null && pp !== 0 && (
                            <div className="flex items-center gap-1.5">
                                <span className={`text-[9px] font-black uppercase tracking-wider opacity-50 ${theme.textSecondary}`}>Purchase</span>
                                <span className={`font-bold text-xs opacity-70 ${theme.textHeading}`}>{formatCurrency(pp)}</span>
                            </div>
                        )}
                    </div>
                );
            }
        },
        taxColumn,
        {
            header: "Show on Sale",
            key: "isSellable",
            exportValue: (value) => (value !== false) ? "Yes" : "No",
            headerClassName: "text-center",
            className: "text-center",
            render: (value, item) => {
                const isSellable = value !== false;
                const isToggling = loadingItemId === (item._id || item.id);
                return (
                    <button
                        onClick={(e) => {
                            e.stopPropagation();
                            toggleSellableStatus(item);
                        }}
                        disabled={isToggling}
                        className={`group relative p-3 rounded-2xl transition-all ${isSellable
                            ? "bg-indigo-100 text-indigo-600 hover:bg-indigo-200"
                            : "bg-gray-100 text-gray-400 hover:bg-gray-200"
                            } ${isToggling ? "opacity-50 cursor-wait" : ""}`}
                        title={isSellable ? "Hide from Sale Page" : "Show on Sale Page"}
                    >
                        {isToggling ? <ThemeLoader size="xs" /> : <ShoppingBag size={20} />}
                        {isSellable && !isToggling && (
                            <div className="absolute -top-1 -right-1 w-3 h-3 bg-indigo-500 border-2 border-white rounded-full"></div>
                        )}
                    </button>
                );
            }
        },
        {
            header: "Status",
            key: "status",
            exportValue: (value) => value || "INACTIVE",
            headerClassName: "text-center",
            className: "text-center",
            render: (value, item) => {
                const isActive = value === "ACTIVE";
                const isToggling = loadingItemId === (item._id || item.id);
                return (
                    <button
                        onClick={(e) => {
                            e.stopPropagation();
                            toggleItemStatus(item);
                        }}
                        disabled={isToggling}
                        className={`group relative p-3 rounded-2xl transition-all ${isActive
                            ? "bg-green-100 text-green-600 hover:bg-green-200"
                            : "bg-gray-100 text-gray-400 hover:bg-gray-200"
                            } ${isToggling ? "opacity-50 cursor-wait" : ""}`}
                        title={isActive ? "Deactivate Item" : "Activate Item"}
                    >
                        {isToggling ? <ThemeLoader size="xs" /> : <Globe size={20} />}
                        {isActive && !isToggling && (
                            <div className="absolute -top-1 -right-1 w-3 h-3 bg-green-500 border-2 border-white rounded-full"></div>
                        )}
                    </button>
                );
            }
        }
    ];

    // 2. Items Columns (Formerly Raw Items)
    const rawColumns = [
        {
            header: "Item Name",
            key: "name",
            required: true,
            render: (value, item) => (
                <>
                    <div className={`font-black text-lg ${theme.textHeading}`}>{value}</div>
                    <div className={`text-xs font-bold ${theme.textSecondary}`}>Code: {item.itemCode || item.id}</div>
                    {item.secondaryUnitId && item.conversionFactor > 1 && (
                        <div className="mt-1 flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-orange-50 text-orange-600 border border-orange-100 text-[10px] font-black w-fit">
                            1 {item.unitId?.name || item.unitId?.code} = {item.conversionFactor} {item.secondaryUnitId.name || item.secondaryUnitId.code}
                        </div>
                    )}
                </>
            )
        },
        {
            header: "Category",
            key: "categoryId",
            exportValue: (_, item) => item.categoryId?.name || "Other",
            render: (value, item) => (
                <span className="bg-orange-50 text-orange-700 px-4 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wide">
                    {item.categoryId?.name || value?.name || "Other Category"}
                </span>
            )
        },
        stockColumn,
        {
            header: "Price",
            key: "costPerUnit",
            headerClassName: "text-right",
            className: "text-right",
            exportValue: (_, item) => {
                const portions = (Array.isArray(item.portionPricing) && item.portionPricing.length > 0)
                    ? item.portionPricing
                    : (Array.isArray(item.pricing?.portionPricing) && item.pricing.portionPricing.length > 0)
                        ? item.pricing.portionPricing
                        : null;
                if (portions && portions.length > 0) {
                    return portions.map(p => `${p.name || 'Variant'}: ${p.price || 0}`).join(' | ');
                }
                const pp = item.pricing?.purchasePrice ?? item.purchasePrice ?? item.costPerUnit;
                const mrp = item.pricing?.mrp ?? item.mrp;
                const sp = item.pricing?.sellingPrice ?? item.sellingPrice;
                const unit = item.unitId?.name || "";
                const parts = [];
                if (pp) parts.push(`Purchase: ${pp}${unit ? ' /' + unit : ''}`);
                if (mrp) parts.push(`MRP: ${mrp}`);
                if (sp) parts.push(`Sale: ${sp}`);
                return parts.join(' | ') || '-';
            },
            render: (_, item) => {
                const portions = (Array.isArray(item.portionPricing) && item.portionPricing.length > 0)
                    ? item.portionPricing
                    : (Array.isArray(item.pricing?.portionPricing) && item.pricing.portionPricing.length > 0)
                        ? item.pricing.portionPricing
                        : null;
                if (portions && portions.length > 0) {
                    return (
                        <div className="flex flex-col items-end gap-1">
                            <div className="flex flex-wrap items-center justify-end gap-1.5 max-w-[220px]">
                                {portions.map((p, idx) => (
                                    <span key={idx} className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border ${theme.borderLight} ${theme.textHeading} text-[11px] font-bold`}>
                                        <span className={`opacity-60 font-medium ${theme.textSecondary}`}>{p.name || `Var ${idx + 1}`}:</span>
                                        <span className="font-extrabold text-orange-600 dark:text-orange-400">{formatCurrency(p.price || 0)}</span>
                                    </span>
                                ))}
                            </div>
                        </div>
                    );
                }

                const pp = item.pricing?.purchasePrice ?? item.purchasePrice ?? item.costPerUnit;
                const mrp = item.pricing?.mrp ?? item.mrp;
                const sp = item.pricing?.sellingPrice ?? item.sellingPrice;
                const unit = item.unitId?.name || "";
                const hasAnyPrice = (pp != null && pp !== 0) || (mrp != null && mrp !== 0) || (sp != null && sp !== 0);

                if (!hasAnyPrice) {
                    return <span className={`text-xs opacity-40 ${theme.textSecondary}`}>-</span>;
                }

                return (
                    <div className="flex flex-col items-end gap-0.5">
                        {pp != null && pp !== 0 && (
                            <div className="flex items-center gap-1.5">
                                <span className={`text-[9px] font-black uppercase tracking-wider opacity-50 ${theme.textSecondary}`}>Purchase</span>
                                <span className={`font-black text-sm ${theme.textHeading}`}>
                                    {formatCurrency(pp)}
                                    {unit && <span className="text-[10px] ml-1 opacity-40 font-black uppercase tracking-tighter">/ {unit}</span>}
                                </span>
                            </div>
                        )}
                        {mrp != null && mrp !== 0 && (
                            <div className="flex items-center gap-1.5">
                                <span className={`text-[9px] font-black uppercase tracking-wider opacity-50 ${theme.textSecondary}`}>MRP</span>
                                <span className={`font-bold text-xs opacity-70 ${theme.textHeading}`}>
                                    {formatCurrency(mrp)}
                                    {unit && <span className="text-[10px] ml-1 opacity-40 font-black uppercase tracking-tighter">/ {unit}</span>}
                                </span>
                            </div>
                        )}
                        {sp != null && sp !== 0 && (
                            <div className="flex items-center gap-1.5">
                                <span className={`text-[9px] font-black uppercase tracking-wider opacity-50 ${theme.textSecondary}`}>Sale</span>
                                <span className={`font-bold text-xs opacity-70 ${theme.textHeading}`}>
                                    {formatCurrency(sp)}
                                    {unit && <span className="text-[10px] ml-1 opacity-40 font-black uppercase tracking-tighter">/ {unit}</span>}
                                </span>
                            </div>
                        )}
                    </div>
                );
            }
        },
        taxColumn,
        {
            header: "Show on Sale",
            key: "isSellable",
            exportValue: (value) => (value !== false) ? "Yes" : "No",
            headerClassName: "text-center",
            className: "text-center",
            render: (value, item) => {
                const isSellable = value !== false;
                const isToggling = loadingItemId === (item._id || item.id);
                return (
                    <button
                        onClick={(e) => {
                            e.stopPropagation();
                            toggleSellableStatus(item);
                        }}
                        disabled={isToggling}
                        className={`group relative p-3 rounded-2xl transition-all ${isSellable
                            ? "bg-orange-100 text-orange-600 hover:bg-orange-200"
                            : "bg-gray-100 text-gray-400 hover:bg-gray-200"
                            } ${isToggling ? "opacity-50 cursor-wait" : ""}`}
                        title={isSellable ? "Hide from Sale Page" : "Show on Sale Page"}
                    >
                        {isToggling ? <ThemeLoader size="xs" /> : <ShoppingBag size={20} />}
                        {isSellable && !isToggling && (
                            <div className="absolute -top-1 -right-1 w-3 h-3 bg-orange-500 border-2 border-white rounded-full"></div>
                        )}
                    </button>
                );
            }
        },
        {
            header: "Status",
            key: "status",
            exportValue: (value) => value || "INACTIVE",
            headerClassName: "text-center",
            className: "text-center",
            render: (value, item) => {
                const isActive = value === "ACTIVE";
                const isToggling = loadingItemId === (item._id || item.id);
                return (
                    <button
                        onClick={(e) => {
                            e.stopPropagation();
                            toggleItemStatus(item);
                        }}
                        disabled={isToggling}
                        className={`group relative p-3 rounded-2xl transition-all ${isActive
                            ? "bg-green-100 text-green-600 hover:bg-green-200"
                            : "bg-gray-100 text-gray-400 hover:bg-gray-200"
                            } ${isToggling ? "opacity-50 cursor-wait" : ""}`}
                        title={isActive ? "Deactivate Item" : "Activate Item"}
                    >
                        {isToggling ? <ThemeLoader size="xs" /> : <Globe size={20} />}
                        {isActive && !isToggling && (
                            <div className="absolute -top-1 -right-1 w-3 h-3 bg-green-500 border-2 border-white rounded-full"></div>
                        )}
                    </button>
                );
            }
        }
    ];

    const baseColumns = activeTab === "menu" ? menuColumns : rawColumns;

    const currentColumns = useMemo(() => [
        ...baseColumns,
        // Optional / Adjustable Columns (hidden by default, can be toggled via Adjust button)
        {
            header: "HSN / SAC",
            key: "hsnSacCode",
            defaultVisible: false,
            exportValue: (_, item) => item.hsnSacCode || item.hsn_sac_code || item.hsnCode || "",
            render: (_, item) => {
                const code = item.hsnSacCode || item.hsn_sac_code || item.hsnCode;
                return code ? (
                    <span className="inline-flex items-center px-2.5 py-1 rounded-xl text-xs font-mono font-black bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800">
                        {code}
                    </span>
                ) : (
                    <span className={`text-xs opacity-40 ${theme.textSecondary}`}>—</span>
                );
            }
        },
        {
            header: "Barcode",
            key: "barcode",
            defaultVisible: false,
            exportValue: (_, item) => item.barcode || "",
            render: (_, item) => item.barcode ? (
                <span className={`font-mono text-xs font-bold ${theme.textPrimary}`}>{item.barcode}</span>
            ) : (
                <span className={`text-xs opacity-40 ${theme.textSecondary}`}>—</span>
            )
        },
        {
            header: "Brand",
            key: "brandId",
            defaultVisible: false,
            exportValue: (_, item) => item.brandId?.name || item.brand?.name || item.brandName || "",
            render: (_, item) => {
                const brand = item.brandId?.name || item.brand?.name || item.brandName;
                return brand ? (
                    <span className="bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 px-3 py-1 rounded-xl text-xs font-bold">
                        {brand}
                    </span>
                ) : (
                    <span className={`text-xs opacity-40 ${theme.textSecondary}`}>—</span>
                );
            }
        },
        {
            header: "Cost Price",
            key: "purchasePrice",
            defaultVisible: false,
            headerClassName: "text-right",
            className: "text-right",
            exportValue: (_, item) => {
                const pp = item.pricing?.purchasePrice ?? item.purchasePrice ?? item.costPerUnit;
                return pp != null ? String(pp) : "";
            },
            render: (_, item) => {
                const pp = item.pricing?.purchasePrice ?? item.purchasePrice ?? item.costPerUnit;
                return pp != null ? (
                    <span className={`text-xs font-bold ${theme.textHeading}`}>
                        {formatCurrency ? formatCurrency(pp) : `₹${pp}`}
                    </span>
                ) : (
                    <span className={`text-xs opacity-40 ${theme.textSecondary}`}>—</span>
                );
            }
        },
        {
            header: "MRP",
            key: "mrp",
            defaultVisible: false,
            headerClassName: "text-right",
            className: "text-right",
            exportValue: (_, item) => {
                const mrp = item.pricing?.mrp ?? item.mrp;
                return mrp != null ? String(mrp) : "";
            },
            render: (_, item) => {
                const mrp = item.pricing?.mrp ?? item.mrp;
                return mrp != null ? (
                    <span className={`text-xs font-bold ${theme.textHeading}`}>
                        {formatCurrency ? formatCurrency(mrp) : `₹${mrp}`}
                    </span>
                ) : (
                    <span className={`text-xs opacity-40 ${theme.textSecondary}`}>—</span>
                );
            }
        },
        {
            header: "Sale Price",
            key: "sellingPriceDirect",
            defaultVisible: false,
            headerClassName: "text-right",
            className: "text-right",
            exportValue: (_, item) => {
                const sp = item.pricing?.sellingPrice ?? item.sellingPrice;
                return sp != null ? String(sp) : "";
            },
            render: (_, item) => {
                const sp = item.pricing?.sellingPrice ?? item.sellingPrice;
                return sp != null ? (
                    <span className="text-xs font-black text-emerald-600 dark:text-emerald-400">
                        {formatCurrency ? formatCurrency(sp) : `₹${sp}`}
                    </span>
                ) : (
                    <span className={`text-xs opacity-40 ${theme.textSecondary}`}>—</span>
                );
            }
        },
        {
            header: "Min Stock Alert",
            key: "minStockAlert",
            defaultVisible: false,
            headerClassName: "text-center",
            className: "text-center",
            exportValue: (_, item) => {
                const min = item.stockSettings?.minStockAlert ?? item.minStockAlert;
                return min != null ? String(min) : "";
            },
            render: (_, item) => {
                const min = item.stockSettings?.minStockAlert ?? item.minStockAlert;
                return min != null && min > 0 ? (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-lg text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-300">
                        {min}
                    </span>
                ) : (
                    <span className={`text-xs opacity-40 ${theme.textSecondary}`}>—</span>
                );
            }
        },
        {
            header: "Unit",
            key: "unitId",
            defaultVisible: false,
            exportValue: (_, item) => item.unitId?.name || item.unitId?.code || item.unit?.name || "",
            render: (_, item) => {
                const u = item.unitId?.name || item.unitId?.code || item.unit?.name;
                return u ? (
                    <span className="text-xs font-bold uppercase tracking-wider text-gray-600 dark:text-gray-400">
                        {u}
                    </span>
                ) : (
                    <span className={`text-xs opacity-40 ${theme.textSecondary}`}>—</span>
                );
            }
        },
        {
            header: "Secondary Unit",
            key: "secondaryUnitId",
            defaultVisible: false,
            exportValue: (_, item) => item.secondaryUnitId?.name || item.secondaryUnitId?.code || "",
            render: (_, item) => {
                const su = item.secondaryUnitId?.name || item.secondaryUnitId?.code;
                return su ? (
                    <span className="text-xs font-bold text-gray-600 dark:text-gray-400">
                        {su} {item.conversionFactor > 1 ? `(1 = ${item.conversionFactor})` : ''}
                    </span>
                ) : (
                    <span className={`text-xs opacity-40 ${theme.textSecondary}`}>—</span>
                );
            }
        },
        {
            header: "Item Type",
            key: "itemType",
            defaultVisible: false,
            exportValue: (_, item) => item.itemType || "",
            render: (_, item) => {
                const t = item.itemType;
                return t ? (
                    <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-lg bg-gray-100 dark:bg-slate-800 text-gray-700 dark:text-gray-300 border border-gray-200 dark:border-slate-700">
                        {t}
                    </span>
                ) : (
                    <span className={`text-xs opacity-40 ${theme.textSecondary}`}>—</span>
                );
            }
        },
        {
            header: "Description",
            key: "description",
            defaultVisible: false,
            exportValue: (_, item) => item.description || "",
            render: (_, item) => item.description ? (
                <span className={`text-xs ${theme.textSecondary} line-clamp-1 max-w-[200px]`} title={item.description}>
                    {item.description}
                </span>
            ) : (
                <span className={`text-xs opacity-40 ${theme.textSecondary}`}>—</span>
            )
        },
        {
            header: "Actions",
            key: "actions",
            required: true,
            defaultVisible: true,
            headerClassName: "text-right",
            className: "text-right",
            render: (_, item) => (
                <div className="flex justify-end gap-3">
                    <button
                        onClick={(e) => { e.stopPropagation(); handleViewHistory(item); }}
                        className={`p-3 ${theme.inputBg} text-amber-500 hover:bg-amber-500 hover:text-white rounded-2xl transition-all shadow-sm active:scale-95`}
                        title="View Transaction History"
                    >
                        <History size={18} />
                    </button>
                    {canManage && activeTab === "raw" && (
                        <button
                            onClick={(e) => { 
                                e.stopPropagation(); 
                                setSelectedRepackItem(item);
                                setIsRepackModalOpen(true);
                            }}
                            className={`p-3 ${theme.inputBg} text-blue-500 hover:bg-blue-500 hover:text-white rounded-2xl transition-all shadow-sm active:scale-95`}
                            title="Repack Item"
                        >
                            <PackageOpen size={18} />
                        </button>
                    )}
                    {canManage && (
                        <button
                            onClick={(e) => { e.stopPropagation(); handleEditItem(item); }}
                            disabled={loadingItemId === (item._id || item.id)}
                            className={`p-3 ${theme.inputBg} ${theme.primaryIconText} hover:bg-indigo-600 hover:text-white rounded-2xl transition-all shadow-sm active:scale-95 disabled:opacity-60 disabled:cursor-wait`}
                        >
                            {loadingItemId === (item._id || item.id) ? (
                                <span className="inline-block w-[18px] h-[18px] border-2 border-indigo-600 border-t-transparent rounded-full animate-spin" />
                            ) : (
                                <Edit3 size={18} />
                            )}
                        </button>
                    )}
                    {canDelete && (
                        <button
                            onClick={(e) => { e.stopPropagation(); handleRequestDeleteItem(item); }}
                            className={`p-3 ${theme.inputBg} text-red-500 hover:bg-red-500 hover:text-white rounded-2xl transition-all shadow-sm active:scale-95`}
                            title="Delete Item"
                        >
                            <Trash2 size={18} />
                        </button>
                    )}
                </div>
            )
        }
    ], [baseColumns, canManage, canDelete, activeTab, loadingItemId, theme, formatCurrency]);

    // -- Mobile card renderer --------------------------------------------------
    const mobileCardRender = (item) => {
        const id = item._id || item.id;
        const rawName = item.name || "";
        const shortName = rawName.length > 7 ? rawName.slice(0, 7) + "..." : rawName;
        const code = item.itemCode || id;
        const categoryName = item.categoryId?.name || "Other";

        const qty = item.quantityOnHand ?? null;
        const damaged = item.damagedQuantity ?? 0;
        const min = item.stockSettings?.minStockAlert ?? item.minStockAlert ?? 0;
        const low = qty !== null && qty <= min && min > 0;

        const isSellable = item.isSellable !== false;
        const isActive = item.status === "ACTIVE";
        const isToggling = loadingItemId === id;

        const accentColor = activeTab === "menu" ? "indigo" : (activeTab === "raw" ? "orange" : "emerald");
        const categoryBg = activeTab === "menu"
            ? "bg-indigo-50 text-indigo-700"
            : (activeTab === "raw" ? "bg-orange-50 text-orange-700" : "bg-emerald-50 text-emerald-700");

        const portions = (Array.isArray(item.portionPricing) && item.portionPricing.length > 0)
            ? item.portionPricing
            : (Array.isArray(item.pricing?.portionPricing) && item.pricing.portionPricing.length > 0)
                ? item.pricing.portionPricing
                : null;

        return (
            <div className={`p-3 ${theme.surfaceBg}`}>
                {/* Row 1: Name/Code/Category (left) + Stock & Price (right) */}
                <div className="flex items-start justify-between gap-2 mb-2">
                    <div className="min-w-0">
                        <div className={`font-black text-base leading-tight ${theme.textHeading}`} title={rawName}>
                            {shortName}
                        </div>
                        <div className={`text-[10px] font-bold mt-0.5 ${theme.textSecondary}`}>{code}</div>
                        <span className={`inline-block mt-1 px-2 py-0.5 rounded-lg text-[10px] font-black uppercase tracking-wide ${categoryBg}`}>
                            {categoryName}
                        </span>
                        {getItemTaxInfo(item).hasTax && (
                            <span className={`inline-block mt-1 ml-1 text-[10px] font-bold ${theme.textSecondary}`}>
                                Tax: <span className="font-extrabold text-purple-600 dark:text-purple-400">{getItemTaxInfo(item).displayText}</span>
                            </span>
                        )}
                    </div>

                    {/* Right column: Stock badge + Price */}
                    <div className="flex flex-col items-end gap-1.5 flex-shrink-0">
                        {/* Stock row */}
                        {portions && portions.length > 0 && item.inventoryMode === 'separate' ? (
                            <div className="flex flex-wrap items-center justify-end gap-1 max-w-[220px]">
                                {portions.map((p, idx) => {
                                    const pQty = getPortionStockQty(p);
                                    const isLow = pQty <= min && min > 0;
                                    return (
                                        <div key={idx} className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-black border ${isLow
                                            ? "bg-red-50 text-red-600 border-red-200"
                                            : "bg-emerald-50 text-emerald-700 border-emerald-200"
                                            }`}>
                                            <span className="opacity-70 font-bold">{p.name || `V${idx + 1}`}:</span>
                                            <span className="font-extrabold">{formatStockQty(pQty)}</span>
                                        </div>
                                    );
                                })}
                            </div>
                        ) : portions && portions.length > 0 ? (
                            <div className="flex flex-col items-end gap-1 max-w-[240px]">
                                <div className="flex items-center gap-1.5">
                                    <button
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            if (!canManage) return;
                                            setSelectedAdjustmentItem(item);
                                            setSelectedAdjustmentVariant(null);
                                            setIsAdjustmentModalOpen(true);
                                        }}
                                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-xl text-xs font-black border ${low
                                            ? "bg-red-50 text-red-600 border-red-200"
                                            : "bg-emerald-50 text-emerald-700 border-emerald-200"
                                            }`}
                                    >
                                        {low && <AlertTriangle size={11} className="text-amber-500 flex-shrink-0" />}
                                        <span>Total: {formatStockQty(qty ?? 0)}</span>
                                        {item.unitId?.name && <span className="text-[10px] opacity-60 font-medium">{item.unitId.name}</span>}
                                    </button>
                                </div>
                                <div className="flex flex-wrap items-center justify-end gap-1">
                                    {portions.map((p, idx) => {
                                        const factor = Number(p.quantityFactor) || 1;
                                        const avail = getPortionAvailableFromShared(qty ?? 0, p);
                                        return (
                                            <span key={idx} className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-lg border ${theme.borderLight} text-[10px] font-bold ${theme.textSecondary}`}>
                                                <span>{p.name || `P${idx + 1}`} (×{factor}):</span>
                                                <span className="font-black text-indigo-600 dark:text-indigo-400">{formatStockQty(avail)}</span>
                                            </span>
                                        );
                                    })}
                                </div>
                            </div>
                        ) : qty !== null ? (
                            <div className="flex items-center gap-1.5">
                                <button
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        if (!canManage) return;
                                        setSelectedAdjustmentItem(item);
                                        setIsAdjustmentModalOpen(true);
                                    }}
                                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-xl text-xs font-black border ${low
                                        ? "bg-red-50 text-red-600 border-red-200"
                                        : "bg-emerald-50 text-emerald-700 border-emerald-200"
                                    }`}
                                >
                                    {low && <AlertTriangle size={12} className="text-amber-500 flex-shrink-0 inline-block mr-0.5" title="Low stock alert" />}
                                    {formatStockQty(qty)}
                                    <span className="font-medium text-[10px] opacity-60">{item.unitId?.name || ""}</span>
                                </button>
                                {canManage && (
                                    <button
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            setSelectedAdjustmentItem(item);
                                            setIsAdjustmentModalOpen(true);
                                        }}
                                        className="w-6 h-6 rounded-full flex items-center justify-center bg-indigo-50 text-indigo-600 border border-indigo-100 hover:bg-indigo-600 hover:text-white transition-all active:scale-90 shadow-sm"
                                        title="Adjust Stock"
                                    >
                                        <Plus size={12} />
                                    </button>
                                )}
                            </div>
                        ) : canManage ? (
                            <button
                                onClick={(e) => {
                                    e.stopPropagation();
                                    setSelectedAdjustmentItem(item);
                                    setIsAdjustmentModalOpen(true);
                                }}
                                className="w-6 h-6 rounded-full flex items-center justify-center bg-indigo-50 text-indigo-600 border border-indigo-100 hover:bg-indigo-600 hover:text-white transition-all active:scale-90 shadow-sm"
                                title="Adjust Stock"
                            >
                                <Plus size={12} />
                            </button>
                        ) : null}

                        {damaged > 0 && (
                            <span className="px-2 py-0.5 rounded-lg bg-orange-50 text-orange-600 border border-orange-100 text-[10px] font-black">
                                {damaged} Dmg
                            </span>
                        )}

                        {/* Price */}
                        <div className={`text-sm font-black text-right ${theme.textHeading}`}>
                            {portions && portions.length > 0 ? (
                                <div className="flex flex-wrap items-center justify-end gap-1 max-w-[180px]">
                                    {portions.map((p, idx) => (
                                        <span key={idx} className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border ${theme.borderLight} text-[10px] font-bold ${theme.textHeading}`}>
                                            <span className={`opacity-60 ${theme.textSecondary}`}>{p.name || `V${idx + 1}`}:</span>
                                            <span className="font-extrabold text-indigo-600 dark:text-indigo-400">{formatCurrency(p.price || 0)}</span>
                                        </span>
                                    ))}
                                </div>
                            ) : activeTab === "raw" ? (() => {
                                const pp = item.pricing?.purchasePrice ?? item.purchasePrice ?? item.costPerUnit;
                                const mrp = item.pricing?.mrp ?? item.mrp;
                                const sp = item.pricing?.sellingPrice ?? item.sellingPrice;
                                const primary = pp || mrp || sp;
                                const label = pp ? "Purchase" : mrp ? "MRP" : "Sale";
                                return primary ? (
                                    <div className="flex flex-col items-end gap-0.5">
                                        <div className="flex items-center gap-1">
                                            <span className="text-[9px] opacity-40 font-bold uppercase">{label}</span>
                                            <span>{formatCurrency(primary)}</span>
                                        </div>
                                        {pp && mrp ? <div className="text-[10px] opacity-40 font-bold">MRP {formatCurrency(mrp)}</div> : null}
                                    </div>
                                ) : <span className="opacity-40">-</span>;
                            })() : (() => {
                                const sp = item.pricing?.sellingPrice ?? item.sellingPrice;
                                const mrp = item.pricing?.mrp ?? item.mrp;
                                const pp = item.pricing?.purchasePrice ?? item.purchasePrice;
                                const primary = sp || mrp || pp;
                                const label = sp ? "Sale" : mrp ? "MRP" : "Purchase";
                                return primary ? (
                                    <div className="flex flex-col items-end gap-0.5">
                                        <div className="flex items-center gap-1">
                                            <span className="text-[9px] opacity-40 font-bold uppercase">{label}</span>
                                            <span>{formatCurrency(primary)}</span>
                                        </div>
                                        {sp && mrp ? <div className="text-[10px] opacity-40 font-bold">MRP {formatCurrency(mrp)}</div> : null}
                                    </div>
                                ) : <span className="opacity-40">-</span>;
                            })()}
                        </div>
                    </div>
                </div>

                {/* Row 2: Actions */}
                <div className="flex items-center gap-2 flex-wrap">
                    {/* Show on Sale toggle */}
                    <button
                        onClick={(e) => { e.stopPropagation(); toggleSellableStatus(item); }}
                        disabled={isToggling}
                        className={`relative flex flex-col items-center gap-0.5 px-2 py-1.5 rounded-xl transition-all ${isSellable
                            ? `bg-${accentColor}-100 text-${accentColor}-600`
                            : "bg-gray-100 text-gray-400"
                        } ${isToggling ? "opacity-50 cursor-wait" : ""}`}
                    >
                        {isToggling
                            ? <span className="inline-block w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
                            : <ShoppingBag size={15} />
                        }
                        <span className="text-[9px] font-black leading-none">
                            {isSellable ? "On Sale" : "Off Sale"}
                        </span>
                        {isSellable && !isToggling && (
                            <div className={`absolute -top-0.5 -right-0.5 w-2.5 h-2.5 bg-${accentColor}-500 border-2 border-white rounded-full`} />
                        )}
                    </button>

                    {/* Status toggle */}
                    <button
                        onClick={(e) => { e.stopPropagation(); toggleItemStatus(item); }}
                        disabled={isToggling}
                        className={`relative flex flex-col items-center gap-0.5 px-2 py-1.5 rounded-xl transition-all ${isActive
                            ? "bg-green-100 text-green-600"
                            : "bg-gray-100 text-gray-400"
                        } ${isToggling ? "opacity-50 cursor-wait" : ""}`}
                    >
                        {isToggling
                            ? <span className="inline-block w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
                            : <Globe size={15} />
                        }
                        <span className="text-[9px] font-black leading-none">
                            {isActive ? "Active" : "Inactive"}
                        </span>
                        {isActive && !isToggling && (
                            <div className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 bg-green-500 border-2 border-white rounded-full" />
                        )}
                    </button>

                    {/* History */}
                    <button
                        onClick={(e) => { e.stopPropagation(); handleViewHistory(item); }}
                        className={`flex flex-col items-center gap-0.5 px-2 py-1.5 ${theme.inputBg} text-amber-500 rounded-xl transition-all shadow-sm active:scale-95`}
                    >
                        <History size={15} />
                        <span className="text-[9px] font-black leading-none">History</span>
                    </button>

                    {/* Repack (raw only) */}
                    {canManage && activeTab === "raw" && (
                        <button
                            onClick={(e) => {
                                e.stopPropagation();
                                setSelectedRepackItem(item);
                                setIsRepackModalOpen(true);
                            }}
                            className={`flex flex-col items-center gap-0.5 px-2 py-1.5 ${theme.inputBg} text-blue-500 rounded-xl transition-all shadow-sm active:scale-95`}
                        >
                            <PackageOpen size={15} />
                            <span className="text-[9px] font-black leading-none">Repack</span>
                        </button>
                    )}

                    {/* Edit */}
                    {canManage && (
                        <button
                            onClick={(e) => { e.stopPropagation(); handleEditItem(item); }}
                            disabled={loadingItemId === id}
                            className={`flex flex-col items-center gap-0.5 px-2 py-1.5 ${theme.inputBg} ${theme.primaryIconText} rounded-xl transition-all shadow-sm active:scale-95 disabled:opacity-60 disabled:cursor-wait`}
                        >
                            {loadingItemId === id
                                ? <span className="inline-block w-4 h-4 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin" />
                                : <Edit3 size={15} />
                            }
                            <span className="text-[9px] font-black leading-none">Edit</span>
                        </button>
                    )}

                    {/* Delete */}
                    {canDelete && (
                        <button
                            onClick={(e) => { e.stopPropagation(); handleRequestDeleteItem(item); }}
                            className={`flex flex-col items-center gap-0.5 px-2 py-1.5 ${theme.inputBg} text-red-500 rounded-xl transition-all shadow-sm active:scale-95`}
                        >
                            <Trash2 size={15} />
                            <span className="text-[9px] font-black leading-none">Delete</span>
                        </button>
                    )}
                </div>
            </div>
        );
    };

    if (!canView) {
        return (
            <div className={`h-full flex items-center justify-center ${theme.pageBg}`}>
                <div className={`text-center p-12 rounded-[40px] shadow-xl border max-w-md ${theme.surfaceBg} ${theme.borderLight}`}>
                    <div className="w-20 h-20 bg-red-50 text-red-500 rounded-full flex items-center justify-center mx-auto mb-6">
                        <Package size={40} />
                    </div>
                    <h2 className={`text-2xl font-black mb-2 ${theme.textHeading}`}>Access Restricted</h2>
                    <p className={`font-medium ${theme.textMuted}`}>You don&apos;t have permission to view Inventory.</p>
                </div>
            </div>
        );
    }

    return (
        <div className={`flex flex-col min-h-full overflow-x-hidden ${theme.pageBg}`}>
            {/* Header section */}
            <div className="p-4 md:p-6 flex-shrink-0">
                <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 mb-6">
                    {/* Title block */}
                    <div className="flex-shrink-0">
                        <div className="flex items-center gap-3 mb-1">
                            <div className={`p-2.5 text-white rounded-2xl ${activeTab === "menu" ? "bg-indigo-600" : "bg-orange-500"}`}>
                                {activeTab === "menu" ? <Package size={22} /> : <Boxes size={22} />}
                            </div>
                            <h2 className={`text-xl md:text-2xl lg:text-3xl font-black tracking-tight ${theme.textHeading}`}>
                                {activeTab === "menu" ? menuHeading : (activeTab === "raw" ? itemsHeading : tradeHeading)}
                            </h2>
                        </div>
                        <p className={`font-bold ml-1 text-sm ${theme.textMuted}`}>
                            {activeTab === "menu" ? t('INVENTORY', 'menu_subtitle', `Manage ${menuHeading.toLowerCase()} & bill of materials`) : (activeTab === "raw" ? t('INVENTORY', 'items_subtitle', `Manage ${itemsHeading.toLowerCase()} & levels`) : t('INVENTORY', 'trade_items_subtitle', `Manage ${tradeHeading.toLowerCase()} for buy & sell`))}
                        </p>
                    </div>

                    {/* Search + Buttons row */}
                    <div className="flex flex-row flex-wrap gap-3 w-full lg:w-auto items-center">
                        <div className="relative flex-1 min-w-[140px]">
                            <Search className={`absolute left-3 top-3.5 ${theme.textSecondary}`} size={18} />
                            <input
                                value={inventorySearch}
                                onChange={(e) => setInventorySearch(e.target.value)}
                                placeholder={activeTab === "menu" ? "Search menu..." : "Search items..."}
                                className={`w-full pl-10 pr-4 py-3 border-2 border-transparent rounded-2xl shadow-sm outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 transition-all font-medium text-sm ${theme.surfaceBg} ${theme.textPrimary}`}
                            />
                        </div>

                        {canManage && (
                            <div className="flex flex-row gap-2 flex-shrink-0">
                                <button
                                    onClick={() => setIsBulkModalOpen(true)}
                                    className={`px-3 md:px-4 py-3 rounded-xl font-black text-sm shadow-md transition-all flex items-center justify-center gap-2
                                    ${theme.mode === 'dark' ? 'bg-slate-800 text-indigo-400 hover:bg-slate-700' : 'bg-indigo-50 text-indigo-700 hover:bg-indigo-100'}
                                `}
                                >
                                    <Upload size={18} />
                                    <span className="hidden sm:inline">Bulk Import</span>
                                </button>
                                <button
                                    onClick={handleOpenAddModal}
                                    data-tour="inventory-add-btn"
                                    className={`px-3 md:px-5 py-3 rounded-xl font-black text-sm shadow-lg text-white transition-all flex items-center justify-center gap-2
                                    ${activeTab === "menu" ? "bg-indigo-600 hover:bg-indigo-700" : (activeTab === "raw" ? "bg-orange-500 hover:bg-orange-600" : "bg-emerald-600 hover:bg-emerald-700")}
                                `}
                                >
                                    <Plus size={18} />
                                    <span className="hidden xs:inline sm:inline">
                                        {activeTab === "menu" ? t('INVENTORY', 'add_menu_item', `Add ${menuHeading.replace(/s$/, '')}`) : (activeTab === "raw" ? t('INVENTORY', 'add_stock_item', `Add ${itemsHeading.replace(/s$/, '')}`) : t('INVENTORY', 'add_trade_item', `Add ${tradeHeading.replace(/s$/, '')}`))}
                                    </span>
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            </div>

            {/* Top Summary Cards for Active Tab */}
            <div className="px-4 md:px-6 mb-6">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    {/* 1. Total Items */}
                    <div className={`p-4 rounded-2xl border transition-all shadow-sm flex items-center justify-between ${theme.surfaceBg} ${theme.borderLight}`}>
                        <div className="flex items-center gap-3">
                            <div className={`p-3 rounded-xl ${activeTab === 'menu' ? 'bg-indigo-100 text-indigo-600 dark:bg-indigo-900/50 dark:text-indigo-300' : activeTab === 'raw' ? 'bg-orange-100 text-orange-600 dark:bg-orange-900/50 dark:text-orange-300' : 'bg-emerald-100 text-emerald-600 dark:bg-emerald-900/50 dark:text-emerald-300'}`}>
                                <Package size={22} />
                            </div>
                            <div>
                                <span className={`text-xs font-bold uppercase tracking-wider block ${theme.textMuted}`}>Total Items</span>
                                <span className={`text-xl md:text-2xl font-black ${theme.textHeading}`}>{tabStats.totalItemsCount}</span>
                            </div>
                        </div>
                    </div>

                    {/* 2. Stock Alert Card */}
                    <div
                        onClick={() => {
                            setShowLowStockOnly(prev => !prev);
                            setCurrentPage(1);
                        }}
                        className={`p-4 rounded-2xl border transition-all shadow-sm flex items-center justify-between cursor-pointer group select-none ${
                            showLowStockOnly
                                ? 'bg-amber-50/90 dark:bg-amber-950/40 border-amber-500 dark:border-amber-500 ring-2 ring-amber-400/40 shadow-md'
                                : `${theme.surfaceBg} ${theme.borderLight} hover:border-amber-400/70 hover:shadow-md`
                        }`}
                        title={showLowStockOnly ? "Click to clear stock alert filter" : "Click to view alert items"}
                    >
                        <div className="flex items-center gap-3">
                            <div className={`p-3 rounded-xl transition-all ${
                                showLowStockOnly
                                    ? 'bg-amber-500 text-white shadow-sm'
                                    : tabStats.lowStockCount > 0
                                        ? 'bg-amber-100 text-amber-600 dark:bg-amber-900/50 dark:text-amber-300 group-hover:bg-amber-200 dark:group-hover:bg-amber-900/80'
                                        : 'bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400'
                            }`}>
                                <AlertTriangle size={22} />
                            </div>
                            <div>
                                <div className="flex items-center gap-2">
                                    <span className={`text-xs font-bold uppercase tracking-wider block ${theme.textMuted}`}>
                                        Stock Alert
                                    </span>
                                    {showLowStockOnly && (
                                        <span className="px-1.5 py-0.5 rounded text-[9px] font-black uppercase bg-amber-500 text-white animate-pulse">
                                            Filter Active
                                        </span>
                                    )}
                                </div>
                                <div className="flex items-center gap-1.5 mt-0.5">
                                    <span className={`text-xl md:text-2xl font-black ${tabStats.lowStockCount > 0 ? 'text-amber-600 dark:text-amber-400' : theme.textHeading}`}>
                                        {tabStats.lowStockCount}
                                    </span>
                                    <span className="text-xs font-bold text-gray-400 uppercase">Alerts</span>
                                </div>
                                <p className="text-[11px] font-semibold text-amber-600/90 dark:text-amber-400/90 mt-1 flex items-center gap-1">
                                    {showLowStockOnly ? (
                                        <>
                                            <span className="underline font-bold">Filtering alert items</span>
                                            <span className="text-gray-400 font-normal">• Click to clear</span>
                                        </>
                                    ) : (
                                        <>
                                            <span>Click to view alert items</span>
                                        </>
                                    )}
                                </p>
                            </div>
                        </div>
                        <div className="flex items-center ml-2">
                            <button
                                type="button"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    setShowLowStockOnly(prev => !prev);
                                    setCurrentPage(1);
                                }}
                                className={`px-3 py-1.5 rounded-xl text-xs font-extrabold transition-all flex items-center gap-1.5 shadow-sm ${
                                    showLowStockOnly
                                        ? 'bg-amber-500 text-white hover:bg-amber-600'
                                        : 'bg-amber-100/90 text-amber-800 hover:bg-amber-200 dark:bg-amber-900/50 dark:text-amber-300 dark:hover:bg-amber-900/80'
                                }`}
                            >
                                {showLowStockOnly ? (
                                    <>Clear Filter <X size={14} /></>
                                ) : (
                                    <>View Alerts <Filter size={13} /></>
                                )}
                            </button>
                        </div>
                    </div>

                    {/* 3. Profit */}
                    <div className={`p-4 rounded-2xl border transition-all shadow-sm flex items-center justify-between ${theme.surfaceBg} ${theme.borderLight}`}>
                        <div className="flex items-center gap-3">
                            <div className="p-3 rounded-xl bg-emerald-100 text-emerald-600 dark:bg-emerald-900/50 dark:text-emerald-300">
                                <TrendingUp size={22} />
                            </div>
                            <div>
                                <span className={`text-xs font-bold uppercase tracking-wider block ${theme.textMuted}`}>Stock Profit</span>
                                <span className={`text-xl md:text-2xl font-black ${theme.textHeading}`}>
                                    {formatCurrency(tabStats.totalStockProfit)}
                                </span>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* Active Alert Filter Banner Notice */}
            {showLowStockOnly && (
                <div className="px-4 md:px-6 mb-4">
                    <div className="flex items-center justify-between bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/80 rounded-2xl px-4 py-2.5 shadow-sm">
                        <div className="flex items-center gap-2 text-xs font-bold text-amber-800 dark:text-amber-200">
                            <AlertTriangle size={16} className="text-amber-600 shrink-0" />
                            <span>
                                Showing <strong>{filteredData.length}</strong> stock alert items (limit reached or low stock) for <strong>{activeTab === 'menu' ? menuHeading : activeTab === 'raw' ? itemsHeading : tradeHeading}</strong>.
                            </span>
                        </div>
                        <button
                            onClick={() => {
                                setShowLowStockOnly(false);
                                setCurrentPage(1);
                            }}
                            className="text-xs font-extrabold text-amber-700 dark:text-amber-300 hover:text-amber-900 dark:hover:text-amber-100 underline flex items-center gap-1 ml-3 shrink-0"
                        >
                            Show All Items <X size={14} />
                        </button>
                    </div>
                </div>
            )}

            {/* Tabs + Category Filter */}
            <div className="px-4 md:px-6 mb-6 flex-shrink-0 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
                <div className={`flex flex-row flex-wrap gap-1 p-1.5 rounded-2xl shadow-sm w-full lg:w-fit ${theme.surfaceBg}`}>
                    {canViewItems && (
                        <button
                            onClick={() => handleTabChange("raw")}
                            className={`flex-1 lg:flex-none px-3 md:px-5 py-2.5 rounded-xl font-black text-xs md:text-sm transition-all flex items-center justify-center gap-1.5 ${activeTab === "raw"
                                ? "bg-orange-100 text-orange-700 dark:bg-orange-900/50 dark:text-orange-300"
                                : `${theme.textSecondary} hover:opacity-80`
                                }`}
                        >
                            <Boxes size={16} /> {t('INVENTORY', 'items_tab', 'Stock Items')}
                        </button>
                    )}
                    {canViewMenu && (
                        <button
                            onClick={() => handleTabChange("menu")}
                            className={`flex-1 lg:flex-none px-3 md:px-5 py-2.5 rounded-xl font-black text-xs md:text-sm transition-all flex items-center justify-center gap-1.5 ${activeTab === "menu"
                                ? `${theme.primaryIconBg} ${theme.primaryIconText}`
                                : `${theme.textSecondary} hover:opacity-80`
                                }`}
                        >
                            <Layers size={16} /> {t('INVENTORY', 'menu_items_tab', 'Manufactured Items')}
                        </button>
                    )}
                    {canViewTradeItems && (
                        <button
                            onClick={() => handleTabChange("trade")}
                            className={`flex-1 lg:flex-none px-3 md:px-5 py-2.5 rounded-xl font-black text-xs md:text-sm transition-all flex items-center justify-center gap-1.5 ${activeTab === "trade"
                                ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300"
                                : `${theme.textSecondary} hover:opacity-80`
                                }`}
                        >
                            <Package size={16} /> {t('INVENTORY', 'trade_items_tab', 'Trade Items')}
                        </button>
                    )}
                </div>

                {/* Filters Bar: Category, Tax, Sort */}
                <div className="flex flex-col sm:flex-row flex-wrap items-center gap-3 w-full lg:w-auto">
                    {/* Category Filter */}
                    <div className="w-full sm:w-44 lg:w-48">
                        <CommonSelect
                            options={categoryOptions}
                            value={selectedCategory}
                            onChange={handleCategoryChange}
                            labelKey="name"
                            valueKey="_id"
                            placeholder="All Categories"
                            searchPlaceholder="Search categories..."
                        />
                    </div>

                    {/* Tax Value Filter */}
                    <div className="w-full sm:w-40 lg:w-44">
                        <CommonSelect
                            options={taxOptions}
                            value={selectedTaxFilter}
                            onChange={(val) => {
                                setSelectedTaxFilter(val || "ALL");
                                setCurrentPage(1);
                            }}
                            labelKey="name"
                            valueKey="_id"
                            placeholder="All Tax Rates"
                        />
                    </div>

                    {/* Sort By Filter */}
                    <div className="w-full sm:w-48 lg:w-52">
                        <CommonSelect
                            options={sortOptions}
                            value={selectedSort}
                            onChange={(val) => {
                                setSelectedSort(val || "DEFAULT");
                                setCurrentPage(1);
                            }}
                            labelKey="name"
                            valueKey="_id"
                            placeholder="Sort Items"
                        />
                    </div>
                </div>
            </div>

            {/* Table section */}
            <div className="px-2 md:px-4 pb-10">
                <CommonTable
                    tableId={`inventory-items-${activeTab}`}
                    columns={currentColumns}
                    data={filteredData}
                    isLoading={loadingItems}
                    currentPage={currentPage}
                    totalPages={showLowStockOnly ? Math.max(1, Math.ceil(filteredData.length / pageSize)) : totalPages}
                    totalItems={showLowStockOnly ? filteredData.length : totalItems}
                    pageSize={pageSize}
                    onPageSizeChange={handlePageSizeChange}
                    onPageChange={setCurrentPage}
                    className="max-h-full flex flex-col"
                    mobileCardRender={mobileCardRender}
                    exportFilename={`items-${activeTab}-${new Date().toISOString().split('T')[0]}`}
                    exportTitle={`${activeTab === 'menu' ? 'Menu' : activeTab === 'raw' ? 'Stock' : 'Trade'} Items Export`}
                    onFetchAll={async () => {
                        let sortBy = undefined;
                        let sortOrder = undefined;
                        if (selectedSort === "NAME_ASC") { sortBy = "name"; sortOrder = "asc"; }
                        else if (selectedSort === "NAME_DESC") { sortBy = "name"; sortOrder = "desc"; }
                        else if (selectedSort === "PRICE_ASC") { sortBy = "pricing.sellingPrice"; sortOrder = "asc"; }
                        else if (selectedSort === "PRICE_DESC") { sortBy = "pricing.sellingPrice"; sortOrder = "desc"; }
                        else if (selectedSort === "STOCK_ASC") { sortBy = "quantityOnHand"; sortOrder = "asc"; }
                        else if (selectedSort === "STOCK_DESC") { sortBy = "quantityOnHand"; sortOrder = "desc"; }
                        else if (selectedSort === "TAX_ASC") { sortBy = "taxPercent"; sortOrder = "asc"; }
                        else if (selectedSort === "TAX_DESC") { sortBy = "taxPercent"; sortOrder = "desc"; }

                        const response = await itemService.getItems({
                            page: 1,
                            limit: 9999,
                            search: inventorySearch || undefined,
                            sortBy,
                            sortOrder,
                            filters: {
                                shopId: currentShopId,
                                branchId,
                                itemType: activeTab === "menu" ? "MANUFACTURED" : activeTab === "raw" ? "STOCK" : "TRADE",
                                categoryId: selectedCategory === "ALL" ? undefined : selectedCategory,
                                taxPercent: selectedTaxFilter === "ALL" ? undefined : (selectedTaxFilter === "EXEMPT" ? 0 : Number(selectedTaxFilter)),
                            },
                        });
                        return (response?.data || []).map(item => ({ ...item, id: item._id }));
                    }}
                />
            </div>

            {/* Product Create/Edit Modal */}
            {isProductModalOpen && (
                <div className="fixed inset-0 z-[100] flex items-end md:items-center justify-center bg-black/40 backdrop-blur-sm md:p-8 animate-in fade-in duration-200">
                    <div className={`${theme.surfaceBg} w-full max-w-6xl h-full md:h-auto md:max-h-[90vh] md:rounded-[40px] shadow-2xl relative overflow-hidden flex flex-col border-0 md:border ${theme.borderLight} animate-in slide-in-from-bottom md:zoom-in-95 duration-200`}>
                         <button 
                            onClick={() => handleProductModalClose()}
                            className="absolute top-8 right-8 p-3 hover:bg-red-50 hover:text-red-500 rounded-full transition-all z-10"
                        >
                            <X size={24} />
                        </button>
                        
                        <div className="flex-1 overflow-hidden flex flex-col">
                             <ProductPage 
                                id={editingProductId}
                                activeTabOverride={activeTab}
                                asDialog={true} 
                                onClose={handleProductModalClose}
                                menu={menu}
                                setMenu={setMenu}
                                inventoryItems={inventoryItems}
                                setInventoryItems={setInventoryItems}
                                canViewMenu={canViewMenu}
                                canViewItems={canViewItems}
                                canViewTradeItems={canViewTradeItems}
                            />
                        </div>
                    </div>
                </div>
            )}

            {/* Bulk Upload Modal */}
            <BulkUploadModal 
                isOpen={isBulkModalOpen}
                onClose={() => setIsBulkModalOpen(false)}
                onSuccess={() => setRefreshTrigger(prev => prev + 1)}
                activeTab={activeTab}
            />

            {/* Stock Adjustment Modal */}
            <StockAdjustmentModal 
                isOpen={isAdjustmentModalOpen}
                onClose={() => {
                    setIsAdjustmentModalOpen(false);
                    setSelectedAdjustmentItem(null);
                    setSelectedAdjustmentVariant(null);
                }}
                item={selectedAdjustmentItem}
                initialVariant={selectedAdjustmentVariant}
                branchId={branchId}
                onAdjustmentSuccess={() => setRefreshTrigger(prev => prev + 1)}
                formatCurrency={formatCurrency}
            />

            {/* Item History Modal */}
            {isHistoryModalOpen && (
                <div className="fixed inset-0 z-[110] flex items-end sm:items-center justify-center bg-black/40 backdrop-blur-sm sm:p-4 animate-in fade-in duration-200">
                    <div className={`${theme.surfaceBg} w-full h-full sm:h-auto sm:max-w-4xl sm:max-h-[85vh] sm:rounded-[40px] shadow-2xl relative overflow-hidden flex flex-col border ${theme.borderLight} animate-in slide-in-from-bottom sm:zoom-in-95 duration-200`}>
                        <div className={`p-4 sm:p-8 border-b ${theme.borderLight} flex justify-between items-center`}>
                            <div>
                                <h3 className={`text-lg sm:text-2xl font-black ${theme.textHeading}`}>Transaction History</h3>
                                <p className={`text-sm font-bold ${theme.textSecondary}`}>
                                    {selectedHistoryItem?.name} ({selectedHistoryItem?.itemCode || selectedHistoryItem?.id})
                                </p>
                            </div>
                            <button 
                                onClick={() => {
                                    setIsHistoryModalOpen(false);
                                    setSelectedHistoryItem(null);
                                    setHistoryData([]);
                                }}
                                className={`p-3 hover:bg-red-500/10 hover:text-red-500 ${theme.textMuted} rounded-full transition-all`}
                            >
                                <X size={24} />
                            </button>
                        </div>
                        
                        <div className="flex-1 overflow-y-auto p-4 sm:p-8">
                            {loadingHistory ? (
                                <div className="flex flex-col items-center justify-center py-20">
                                    <ThemeLoader size="lg" />
                                    <p className={`mt-4 font-bold ${theme.textMuted}`}>Fetching transaction history...</p>
                                </div>
                            ) : historyData.length === 0 ? (
                                <div className={`text-center py-20 ${theme.sectionBg} rounded-[30px] border-2 border-dashed ${theme.borderLight}`}>
                                    <div className={`w-16 h-16 ${theme.surfaceBg} rounded-full flex items-center justify-center mx-auto mb-4 shadow-sm`}>
                                        <History size={32} className={theme.textMuted} />
                                    </div>
                                    <p className={`font-black text-xl ${theme.textHeading}`}>No Transactions Found</p>
                                    <p className={`font-medium ${theme.textMuted}`}>This item has no recorded sales or purchases yet.</p>
                                </div>
                            ) : (
                                <div className={`overflow-hidden rounded-2xl border ${theme.tableBorder}`}>
                                    {/* Mobile card layout */}
                                    <div className="sm:hidden divide-y divide-inherit">
                                        {historyData.map((movement, idx) => {
                                            const isSale = movement.type === 'SALE';
                                            const isPurchase = movement.type === 'PURCHASE';
                                            const isReturn = movement.type === 'RETURN';

                                            let badgeClass = `${theme.sectionBg} ${theme.textSecondary} ${theme.borderLight}`;
                                            if (isSale) badgeClass = `${theme.infoBg} ${theme.infoText} ${theme.infoBorder}`;
                                            if (isPurchase) badgeClass = `${theme.successBg} ${theme.successText} border-emerald-500/20`;
                                            if (isReturn) badgeClass = `${theme.warningBg} ${theme.warningText} ${theme.warningBorder}`;

                                            return (
                                                <div key={idx} className={`p-4 ${theme.tableRowHover} transition-colors border-b ${theme.tableBorder} last:border-0`}>
                                                    {/* Row 1: Date + Type badge */}
                                                    <div className="flex items-center justify-between mb-3">
                                                        <div>
                                                            <div className={`text-sm font-bold ${theme.textSecondary}`}>
                                                                {new Date(movement.createdAt).toLocaleDateString()}
                                                            </div>
                                                            <div className={`text-[11px] ${theme.textMuted}`}>
                                                                {new Date(movement.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                                            </div>
                                                        </div>
                                                        <span className={`px-3 py-1 rounded-lg text-[10px] font-black border tracking-wider ${badgeClass}`}>
                                                            {movement.type}
                                                        </span>
                                                    </div>
                                                    {/* Row 2: Invoice number if available */}
                                                    {(movement.invoiceNumber || movement.orderNumber || movement.purchaseNumber) && (
                                                        <div className="mb-3">
                                                            <p className={`text-[10px] font-black uppercase tracking-wider ${theme.tableHeaderText}`}>Invoice</p>
                                                            <p className={`text-sm font-bold ${theme.textPrimary}`}>
                                                                #{movement.invoiceNumber || movement.orderNumber || movement.purchaseNumber}
                                                            </p>
                                                        </div>
                                                    )}
                                                    {/* Row 3: Qty In / Qty Out / Balance */}
                                                    <div className={`grid grid-cols-3 gap-2 pt-3 border-t ${theme.tableBorder}`}>
                                                        <div className="text-center">
                                                            <div className={`text-[10px] font-black uppercase tracking-wider ${theme.tableHeaderText} mb-1`}>Qty In</div>
                                                            <div className={`text-sm font-black ${theme.successText}`}>
                                                                {movement.quantityIn > 0 ? `+${movement.quantityIn}` : "-"}
                                                            </div>
                                                        </div>
                                                        <div className="text-center">
                                                            <div className={`text-[10px] font-black uppercase tracking-wider ${theme.tableHeaderText} mb-1`}>Qty Out</div>
                                                            <div className="text-sm font-black text-red-500">
                                                                {movement.quantityOut > 0 ? `-${movement.quantityOut}` : "-"}
                                                            </div>
                                                        </div>
                                                        <div className="text-center">
                                                            <div className={`text-[10px] font-black uppercase tracking-wider ${theme.tableHeaderText} mb-1`}>Balance</div>
                                                            <div className={`text-sm font-black ${theme.textHeading}`}>
                                                                {movement.balanceAfter}
                                                            </div>
                                                        </div>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>

                                    {/* Desktop table layout */}
                                    <table className="hidden sm:table w-full text-left">
                                        <thead>
                                            <tr className={theme.tableHeaderBg}>
                                                <th className={`px-6 py-4 text-xs font-black uppercase ${theme.tableHeaderText} tracking-wider`}>Date</th>
                                                <th className={`px-6 py-4 text-xs font-black uppercase ${theme.tableHeaderText} tracking-wider`}>Type</th>
                                                <th className={`px-6 py-4 text-xs font-black uppercase ${theme.tableHeaderText} tracking-wider`}>Invoice</th>
                                                <th className={`px-6 py-4 text-xs font-black uppercase ${theme.tableHeaderText} tracking-wider text-right`}>Qty In</th>
                                                <th className={`px-6 py-4 text-xs font-black uppercase ${theme.tableHeaderText} tracking-wider text-right`}>Qty Out</th>
                                                <th className={`px-6 py-4 text-xs font-black uppercase ${theme.tableHeaderText} tracking-wider text-right`}>Balance</th>
                                            </tr>
                                        </thead>
                                        <tbody className={`divide-y ${theme.tableBorder}`}>
                                            {historyData.map((movement, idx) => {
                                                const isSale = movement.type === 'SALE';
                                                const isPurchase = movement.type === 'PURCHASE';
                                                const isReturn = movement.type === 'RETURN';

                                                let badgeClass = `${theme.sectionBg} ${theme.textSecondary} ${theme.borderLight}`;
                                                if (isSale) badgeClass = `${theme.infoBg} ${theme.infoText} ${theme.infoBorder}`;
                                                if (isPurchase) badgeClass = `${theme.successBg} ${theme.successText} border-emerald-500/20`;
                                                if (isReturn) badgeClass = `${theme.warningBg} ${theme.warningText} ${theme.warningBorder}`;

                                                return (
                                                    <tr key={idx} className={`${theme.tableRowHover} transition-colors`}>
                                                        <td className={`px-6 py-4 text-sm font-medium ${theme.textSecondary}`}>
                                                            {new Date(movement.createdAt).toLocaleDateString()}
                                                            <div className={`text-[10px] ${theme.textMuted}`}>{new Date(movement.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>
                                                        </td>
                                                        <td className="px-6 py-4">
                                                            <span className={`px-3 py-1 rounded-lg text-[10px] font-black border tracking-wider ${badgeClass}`}>
                                                                {movement.type}
                                                            </span>
                                                            {movement.notes && (
                                                                <div className={`text-[11px] font-semibold mt-1 max-w-xs ${theme.textMuted}`}>
                                                                    {movement.notes}
                                                                </div>
                                                            )}
                                                        </td>
                                                        <td className={`px-6 py-4 text-sm font-bold ${theme.textPrimary}`}>
                                                            {movement.invoiceNumber || movement.orderNumber || movement.purchaseNumber ? `#${movement.invoiceNumber || movement.orderNumber || movement.purchaseNumber}` : "—"}
                                                        </td>
                                                        <td className={`px-6 py-4 text-sm font-black text-right ${theme.successText}`}>
                                                            {movement.quantityIn > 0 ? `+${movement.quantityIn}` : "-"}
                                                        </td>
                                                        <td className="px-6 py-4 text-sm font-black text-right text-red-500">
                                                            {movement.quantityOut > 0 ? `-${movement.quantityOut}` : "-"}
                                                        </td>
                                                        <td className={`px-6 py-4 text-sm font-black text-right ${theme.textHeading}`}>
                                                            {movement.balanceAfter}
                                                        </td>
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* Repack Modal */}
            <RepackModal
                isOpen={isRepackModalOpen}
                onClose={() => {
                    setIsRepackModalOpen(false);
                    setSelectedRepackItem(null);
                }}
                sourceItem={selectedRepackItem}
                sourceStock={selectedRepackItem ? (selectedRepackItem.quantityOnHand ?? 0) : 0}
                onRepackComplete={() => {
                    // Refresh data
                    setRefreshTrigger(prev => prev + 1);
                }}
            />

            {/* Delete Item Confirmation Modal with Related Sales/Purchases/Records */}
            {deleteModalOpen && (
                <div className="fixed inset-0 z-[130] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm sm:p-4 animate-in fade-in duration-200">
                    <div className={`${theme.surfaceBg} w-full h-full sm:h-auto sm:max-w-3xl sm:max-h-[88vh] sm:rounded-[32px] shadow-2xl relative overflow-hidden flex flex-col border ${theme.borderLight} animate-in slide-in-from-bottom sm:zoom-in-95 duration-200`}>
                        <div className={`p-5 sm:p-6 border-b ${theme.borderLight} flex items-start justify-between gap-4`}>
                            <div className="flex items-start gap-3">
                                <div className="w-11 h-11 rounded-2xl bg-red-500/10 text-red-500 flex items-center justify-center shrink-0">
                                    <AlertTriangle size={22} />
                                </div>
                                <div>
                                    <h3 className={`text-lg sm:text-xl font-black ${theme.textHeading}`}>
                                        Delete {deleteTargetItem?.name || "Item"}?
                                    </h3>
                                    <p className={`text-xs sm:text-sm font-bold ${theme.textSecondary} mt-0.5`}>
                                        {deleteTargetItem?.itemCode ? `${deleteTargetItem.itemCode} • ` : ""}
                                        {deleteTargetItem?.itemType || (activeTab === "menu" ? "MANUFACTURED" : activeTab === "raw" ? "STOCK" : "TRADE")}
                                    </p>
                                </div>
                            </div>
                            <button
                                onClick={closeDeleteModal}
                                disabled={isDeletingItem}
                                className={`p-2 rounded-full hover:bg-red-500/10 hover:text-red-500 ${theme.textMuted} transition-all disabled:opacity-50`}
                            >
                                <X size={20} />
                            </button>
                        </div>

                        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-4">
                            {loadingDeleteImpact ? (
                                <div className="flex flex-col items-center justify-center py-12">
                                    <ThemeLoader size="md" />
                                    <p className={`mt-3 text-sm font-bold ${theme.textMuted}`}>
                                        Checking related sales, purchases, and stock records...
                                    </p>
                                </div>
                            ) : (
                                <>
                                    <div className="p-4 rounded-2xl bg-red-500/10 border border-red-500/20 text-red-600 dark:text-red-400 text-xs sm:text-sm font-bold">
                                        {deleteImpact?.hasDependencies
                                            ? "This item is linked to existing records. Confirming delete will also permanently delete all related sales, purchases, returns, KOTs, and stock records listed below."
                                            : "No linked sales, purchases, or transactions were found. Confirming will delete this item."}
                                    </div>

                                    {deleteImpact?.summary && (
                                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                                            {[
                                                { label: "Sales / Orders", count: deleteImpact.summary.salesCount },
                                                { label: "Sales Returns", count: deleteImpact.summary.salesReturnsCount },
                                                { label: "Purchases", count: deleteImpact.summary.purchasesCount },
                                                { label: "Purchase Returns", count: deleteImpact.summary.purchaseReturnsCount },
                                                { label: "KOTs", count: deleteImpact.summary.kotsCount },
                                                { label: "Stock Movements", count: deleteImpact.summary.stockMovementsCount },
                                                { label: "Branch Stock", count: deleteImpact.summary.inventoryRecordsCount },
                                                { label: "Production / Recipes", count: (deleteImpact.summary.productionRunsCount || 0) + (deleteImpact.summary.recipesCount || 0) },
                                                { label: "Used In Menu Items", count: deleteImpact.summary.usedInManufacturedItemsCount },
                                                { label: "Sale Markings", count: deleteImpact.summary.saleMarkingsCount },
                                                { label: "Barcodes / Batches / Serials", count: (deleteImpact.summary.barcodesCount || 0) + (deleteImpact.summary.batchesCount || 0) + (deleteImpact.summary.serialsCount || 0) },
                                                { label: "Offers", count: deleteImpact.summary.offersCount },
                                            ].filter(s => s.count > 0).map((stat) => (
                                                <div key={stat.label} className={`p-3 rounded-xl border ${theme.borderLight} ${theme.sectionBg} flex items-center justify-between`}>
                                                    <span className={`text-xs font-bold ${theme.textSecondary}`}>{stat.label}</span>
                                                    <span className="text-sm font-black text-red-500">{stat.count}</span>
                                                </div>
                                            ))}
                                        </div>
                                    )}

                                    {deleteImpact?.sales?.length > 0 && (
                                        <div className={`rounded-2xl border ${theme.borderLight} overflow-hidden`}>
                                            <div className={`px-4 py-2.5 ${theme.tableHeaderBg} text-xs font-black uppercase tracking-wider ${theme.tableHeaderText}`}>
                                                Sales That Will Also Be Deleted ({deleteImpact.sales.length})
                                            </div>
                                            <div className={`max-h-44 overflow-y-auto divide-y ${theme.tableBorder}`}>
                                                {deleteImpact.sales.map((s) => (
                                                    <div key={s._id} className="px-4 py-2.5 flex items-center justify-between gap-2 text-xs">
                                                        <div>
                                                            <span className={`font-black ${theme.textHeading}`}>
                                                                {s.invoiceNumber || `#${s.orderNumber}`}
                                                            </span>
                                                            <span className={`ml-2 font-semibold ${theme.textMuted}`}>
                                                                {s.customerName} • {s.orderType || "SALE"}
                                                            </span>
                                                        </div>
                                                        <div className="text-right">
                                                            <div className={`font-black ${theme.textPrimary}`}>{formatCurrency(s.grandTotal || 0)}</div>
                                                            <div className={`text-[10px] ${theme.textMuted}`}>
                                                                {s.createdAt ? new Date(s.createdAt).toLocaleDateString() : ""}
                                                            </div>
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    )}

                                    {deleteImpact?.purchases?.length > 0 && (
                                        <div className={`rounded-2xl border ${theme.borderLight} overflow-hidden`}>
                                            <div className={`px-4 py-2.5 ${theme.tableHeaderBg} text-xs font-black uppercase tracking-wider ${theme.tableHeaderText}`}>
                                                Purchases That Will Also Be Deleted ({deleteImpact.purchases.length})
                                            </div>
                                            <div className={`max-h-44 overflow-y-auto divide-y ${theme.tableBorder}`}>
                                                {deleteImpact.purchases.map((p) => (
                                                    <div key={p._id} className="px-4 py-2.5 flex items-center justify-between gap-2 text-xs">
                                                        <div>
                                                            <span className={`font-black ${theme.textHeading}`}>
                                                                {p.invoiceNumber || p.purchaseNumber}
                                                            </span>
                                                            <span className={`ml-2 font-semibold ${theme.textMuted}`}>
                                                                {p.supplierName}
                                                            </span>
                                                        </div>
                                                        <div className="text-right">
                                                            <div className={`font-black ${theme.textPrimary}`}>{formatCurrency(p.grandTotal || 0)}</div>
                                                            <div className={`text-[10px] ${theme.textMuted}`}>
                                                                {p.purchaseDate ? new Date(p.purchaseDate).toLocaleDateString() : ""}
                                                            </div>
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    )}

                                    {(deleteImpact?.salesReturns?.length > 0 || deleteImpact?.purchaseReturns?.length > 0) && (
                                        <div className={`rounded-2xl border ${theme.borderLight} overflow-hidden`}>
                                            <div className={`px-4 py-2.5 ${theme.tableHeaderBg} text-xs font-black uppercase tracking-wider ${theme.tableHeaderText}`}>
                                                Returns That Will Also Be Deleted ({(deleteImpact.salesReturns?.length || 0) + (deleteImpact.purchaseReturns?.length || 0)})
                                            </div>
                                            <div className={`max-h-36 overflow-y-auto divide-y ${theme.tableBorder}`}>
                                                {(deleteImpact.salesReturns || []).map((r) => (
                                                    <div key={r._id} className="px-4 py-2 flex items-center justify-between text-xs">
                                                        <span className={`font-bold ${theme.textPrimary}`}>Sales Return #{r.returnNumber || r._id}</span>
                                                        <span className={`font-black ${theme.textHeading}`}>{formatCurrency(r.totalReturnAmount || 0)}</span>
                                                    </div>
                                                ))}
                                                {(deleteImpact.purchaseReturns || []).map((r) => (
                                                    <div key={r._id} className="px-4 py-2 flex items-center justify-between text-xs">
                                                        <span className={`font-bold ${theme.textPrimary}`}>Purchase Return #{r.returnNumber || r._id}</span>
                                                        <span className={`font-black ${theme.textHeading}`}>{formatCurrency(r.totalReturnAmount || 0)}</span>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    )}

                                    {deleteImpact?.usedInManufacturedItems?.length > 0 && (
                                        <div className={`rounded-2xl border ${theme.borderLight} overflow-hidden`}>
                                            <div className={`px-4 py-2.5 ${theme.tableHeaderBg} text-xs font-black uppercase tracking-wider ${theme.tableHeaderText}`}>
                                                Manufactured Items Using This Item (Raw Material Link Will Be Removed)
                                            </div>
                                            <div className="p-3 flex flex-wrap gap-2">
                                                {deleteImpact.usedInManufacturedItems.map((m) => (
                                                    <span key={m._id} className={`px-2.5 py-1 rounded-lg text-xs font-bold border ${theme.borderLight} ${theme.sectionBg} ${theme.textPrimary}`}>
                                                        {m.name} {m.itemCode ? `(${m.itemCode})` : ""}
                                                    </span>
                                                ))}
                                            </div>
                                        </div>
                                    )}
                                </>
                            )}
                        </div>

                        <div className={`p-4 sm:p-6 border-t ${theme.borderLight} flex items-center justify-end gap-3`}>
                            <button
                                type="button"
                                onClick={closeDeleteModal}
                                disabled={isDeletingItem}
                                className={`px-5 py-2.5 rounded-xl font-bold text-sm border ${theme.borderLight} ${theme.textSecondary} hover:opacity-80 disabled:opacity-50`}
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                onClick={handleConfirmDeleteItem}
                                disabled={loadingDeleteImpact || isDeletingItem}
                                className="px-5 py-2.5 rounded-xl font-black text-sm bg-red-600 hover:bg-red-700 text-white shadow-lg flex items-center gap-2 disabled:opacity-50"
                            >
                                <Trash2 size={16} />
                                {isDeletingItem ? "Deleting..." : "Delete Item & Related Records"}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default Inventory;

