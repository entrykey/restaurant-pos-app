import React, { useState, useEffect, useRef } from "react";
import { useLocation, useNavigate, Routes, Route, Navigate } from "react-router-dom";
import { ROUTE_KEY_TO_PATH, ROUTE_ACCESS, ROUTE_KEYS_ORDER } from "../constants/routeAccess";
import { usePermission } from "../auth/usePermission";
import toast from "react-hot-toast";
import Layout from "./Layout";
import AppRoutes from "../routes/AppRoutes";
import Login from "../pages/Login";
import RegisterShop from "../pages/RegisterShop";
import ForgotPassword from "../pages/ForgotPassword";
import LandingPage from "../pages/LandingPage";
import LandingPage2 from "../pages/LandingPage2";
import PublicMenu from "../pages/PublicMenu";
import { useApp } from "../context/AppContext";
import { useOrder } from "../context/OrderContext";
import { useDining } from "../pages/DiningHall/DiningContext";
import { useTakeaway } from "../pages/Takeaway/TakeawayContext";
import { useOnlineOrders } from "../pages/OnlineOrders/OnlineOrderContext";
import { useAuth } from "../context/AuthContext";
import { hasPermission as checkPermission, hasPermissionFor as checkPermissionFor } from "../utils/permissions";
import { formatCurrency } from "../utils/format";
import { buildTakeawayDraftSignature, buildTableDraftSignature } from "../utils/saleDraftSignature";
import { printBill, printBillA4, printKot } from "../utils/print";
import { getOrderPaymentDetails } from "../utils/paymentUtils";
import { loadBillPrintSettings, buildBillExtraInfo, printSaleOrder } from "../utils/printSettingsUtils";
import { HARDWARE_PRINTER_SETTINGS_KEY, mergeHardwarePrinterSettings } from "../config/billPrintSettings";
import { isItemTypeAllowedOnSale } from "../utils/cartStockUtils";
import { syncItemBogoQuantity } from "../utils/posOfferHelpers";
import { findTaxForItem, resolveIsExclusiveTax } from "../utils/taxUtils";
import api, { itemService, orderService, settingService, tableService, employeeService, shopService, taxService, roleService, loyaltyService, customerService } from "../services/api";
import { fetchOrganizationData } from "../pages/Organization/OrganizationService";
import { announceItemAdded, playCoinDropSound } from "../utils/soundService";
import { TextProvider } from "../context/TextContext";
import { TutorialProvider } from "../context/TutorialContext";
import { TutorialOverlay } from "./tutorial/TutorialOverlay";
import { useTheme } from "../context/ThemeContext";
import { BUSINESS_TYPES, BUSINESS_FEATURES } from "../config/businessTypes";
import { AlertTriangle, X } from "lucide-react";
import ThemeLoader from "./ui/ThemeLoader";

// Modals
import NoteModal from "./modals/NoteModal";
import CustomizationModal from "./modals/CustomizationModal";
import ExpenseModal from "./modals/ExpenseModal";
import PaymentModal from "./modals/PaymentModal";
import FullOrderSummaryModal from "./modals/FullOrderSummaryModal";
import MultipleShopsModal from "./modals/MultipleShopsModal";
import SubscriptionNoticeModal from "./modals/SubscriptionNoticeModal";
import { sendBrowserNotification } from "../utils/notifications";
import { computeUserHasActiveSubscription } from "../utils/subscriptionStatus";

/** Set only when user dismisses SubscriptionNoticeModal — never on open (avoids React Strict Mode + false "already notified"). */
const POS_SUBSCRIPTION_MODAL_DISMISSED_KEY = "pos_subscription_modal_dismissed";
const SHOW_MULTI_SHOP_MODAL = false;

const ROOT_PATH_SEGMENTS = new Set([
    "dashboard",
    "dininghall",
    "takeaway",
    "wholesale",
    "online-orders",
    "delivery-management",
    "delivery-settlement",
    "reservations",
    "kds",
    "inventory",
    "reports",
    "settings",
    "staff",
    "organization",
    "suppliers",
    "parties",
    "service",
    "purchases",
    "business-types",
    "shop-management",
    "client-management",
    "plan-management",
    "subscription-management",
    "table-management",
    "offers",
    "owner-dashboard",
    "my-attendance",
    "my-leaves",
    "my-salary",
    "staff-dashboard",
    "sale-marking",
    "sales-history",
    "operating-expenses",
    "pay-in",
    "pay-out",
    "salesreturn",
    "purchasereturn",
    "login",
    "profile",
]);

const AppContent = () => {
    const { theme } = useTheme();
    const auth = useAuth();
    const isAuthenticated = auth.isAuthenticated;
    const currentUser = auth.user;
    const getStaffRef = () => {
        if (!currentUser) return null;
        return {
            _id: currentUser._id || currentUser.id,
            name: currentUser.name || currentUser.username || "Staff",
        };
    };
    const withStaffTracking = (order) => {
        const staff = getStaffRef();
        if (!staff) return order;
        return {
            ...order,
            createdBy: order?.createdBy || staff,
            managedBy: order?.managedBy || staff,
        };
    };
    const sessionInfo = auth.sessionInfo;
    const authLogs = auth.authLogs;

    // Context Hooks
    const {
        currentTime, menu, setMenu, addExpense, settings, setSettings,
        salesHistory, setSalesHistory, rolesList, staffList, setRolesList, setStaffList,
        organization, setOrganization, branches, setBranches,
        businessType, setBusinessType, businessTypeData, businessSubtype, setBusinessSubtype,
        activeBranchId, setActiveBranchId, currentShopId,
        enabledModules, setEnabledModules, setInventoryItems,
        inventoryItems, globalLoading, loadingMessage
    } = useApp();

    const {
        billingStage, setBillingStage, billDiscount,
        setCouponCode, setCouponStatus, resetBillingState,
        calculateItemTotal, calculateTotal, calculateBillDetails,
        fetchActiveOffers, offers,
        // New global exchange states
        isExchange, setIsExchange, exchangeCredit, setExchangeCredit,
        originalOrderId, setOriginalOrderId, returnedItems, setReturnedItems,
        resetExchange
    } = useOrder();

    const {
        tables, setTables, categories, loading: diningLoading,
        activeTableId, setActiveTableId,
        reservations, setReservations, getTableDuration,
        handleCheckInReservation, handleCompleteKOT, joinTables,
        refreshData
    } = useDining();

    const {
        isTakeaway, setIsTakeaway, takeawayOrder, setTakeawayOrder,
        takeawayCustName, setTakeawayCustName, takeawayCustPhone, setTakeawayCustPhone,
        resetTakeaway, tableId, activeTabId, selectedCustomer,
        tabs, closeTab, loyaltyDiscount, billDiscount: takeawayBillDiscount
    } = useTakeaway();

    const {
        onlineOrders, setOnlineOrders, isOnlineOrderingEnabled, setIsOnlineOrderingEnabled,
        onlineOrderTab, setOnlineOrderTab, pendingOnlineOrdersCount,
        handleAcceptOnlineOrder, handleRejectOnlineOrder, handleCompleteOnlineKOT
    } = useOnlineOrders();

    const [isSubmittingKOT, setIsSubmittingKOT] = useState(false);

    useEffect(() => {
        const fetchSettings = async () => {
            if (isAuthenticated && currentShopId) {
                try {
                    const data = await settingService.getSettings(currentShopId);
                    if (data && Array.isArray(data)) {
                        const settingsMap = {};
                        data.forEach(s => {
                            settingsMap[s.key] = s.value;
                        });
                        console.log("Fetched Backend Settings:", settingsMap);
                        setSettings(prev => ({ ...prev, ...settingsMap }));

                        // Auto-cache hardware printer settings so mobile phones have printer IP & configs immediately
                        if (settingsMap[HARDWARE_PRINTER_SETTINGS_KEY]) {
                            try {
                                const hwSettings = mergeHardwarePrinterSettings(settingsMap[HARDWARE_PRINTER_SETTINGS_KEY]);
                                localStorage.setItem('pos_hardware_printer_default', JSON.stringify(hwSettings));
                                const activeBranchId = getResolvedBranchId();
                                if (activeBranchId) {
                                    localStorage.setItem(`pos_hardware_printer_${activeBranchId}`, JSON.stringify(hwSettings));
                                }
                            } catch (e) {
                                console.warn('Could not cache hardware printer settings:', e);
                            }
                        }
                    }
                } catch (error) {
                    console.error("Failed to fetch shop settings:", error);
                }
            }
        };
        fetchSettings();
    }, [isAuthenticated, currentShopId]);

    useEffect(() => {
        const fetchItems = async () => {
            if (isAuthenticated && currentShopId) {
                try {
                    const branchId = getResolvedBranchId();
                    const [response, taxesRes] = await Promise.all([
                        itemService.getItems({
                            limit: 500,
                            filters: {
                                shopId: currentShopId,
                                branchId: branchId,
                                isActive: true
                            }
                        }),
                        taxService.getTaxes({ branchId })
                    ]);
                    
                    const items = response.data || [];
                    const allTaxes = Array.isArray(taxesRes) ? taxesRes : [];
                    const activeTaxes = allTaxes.filter(t => t.isActive !== false);

                    // Filter only items that are sellable for the POS menu and allowed by Sale Settings
                    const menuData = items.filter(item => isItemTypeAllowedOnSale(item, settings));

                    const rawData = items.filter(item => 
                        (item.itemType === "STOCK" || item.itemType === "SERVICE" || item.itemType === "RAW" || item.itemType === "TRADE") && 
                        item.status === "ACTIVE"
                    );

                    // Map backend ID to `id` for frontend consistency and normalize fields for POS logic
                    const mapItems = (arr) => arr.map(item => {
                        const taxPercent = Number(item.taxPercent || item.tax_percent || 0);
                        // Use full tax list so linked taxId still resolves if marked inactive
                        const taxObj = findTaxForItem(item, allTaxes.length ? allTaxes : activeTaxes);
                        const isExclusiveTax = resolveIsExclusiveTax(item, taxObj);

                        const qH = Number(item.quantityOnHand);
                        const qO = Number(item.openingStock);
                        const effectiveStock = (!isNaN(qH) && qH > 0) ? qH : ((!isNaN(qO) && qO > 0) ? qO : Math.max(0, qH || qO || 0));

                        return {
                            ...item,
                            id: item._id,
                            price: item.pricing?.sellingPrice || 0,
                            pricePerUnit: item.pricing?.sellingPrice || 0,
                            sellingPrice: item.pricing?.sellingPrice || 0,
                            category: item.categoryId?.name || "Others",
                            unitName: item.unitId?.name || "Unit",
                            sellingType: item.weightBased ? "Weight" : "Standard",
                            unitId: item.unitId, // Ensure this is preserved for React State
                            quantityOnHand: effectiveStock,
                            openingStock: !isNaN(qO) ? qO : effectiveStock,
                            taxPercent,
                            isExclusiveTax
                        };
                    });

                    setMenu(mapItems(menuData));
                    setInventoryItems(mapItems(rawData));

                    // Fetch Active Offers as well
                    fetchActiveOffers(currentShopId, branchId);
                } catch (error) {
                    console.error("Failed to fetch shop items:", error);
                }
            }
        };
        fetchItems();
    }, [isAuthenticated, currentShopId, activeBranchId, businessTypeData]);

    useEffect(() => {
        const fetchStaff = async () => {
            if (isAuthenticated && currentShopId) {
                try {
                    const branchId = getResolvedBranchId();
                    // Fetch employees for this branch
                    const data = await employeeService.getEmployeesByShopId(currentShopId);
                    
                    // Filter by branch if branchId is available
                    const filteredStaff = data.filter(emp => {
                        if (!branchId) return true;
                        if (!emp.allowedBranches || emp.allowedBranches.length === 0) return true;
                        return emp.allowedBranches.includes(branchId);
                    });

                    const mappedStaff = filteredStaff.map(emp => ({
                        ...emp,
                        id: emp._id,
                        name: emp.userId?.name || "N/A",
                        role: emp.roleId?.name || "N/A",
                        phone: emp.userId?.phone || "",
                        active: emp.status === "ACTIVE"
                    }));

                    console.log("Fetched and mapped staff:", mappedStaff);
                    setStaffList(mappedStaff);
                } catch (error) {
                    console.error("Failed to fetch employees:", error);
                }
            }
        };
        fetchStaff();
    }, [isAuthenticated, currentShopId, activeBranchId]);

    useEffect(() => {
        const fetchRoles = async () => {
            if (isAuthenticated && currentShopId) {
                try {
                    const roles = await roleService.getRolesByShopId(currentShopId);
                    setRolesList(roles || []);
                } catch (error) {
                    console.error("Failed to fetch roles:", error);
                }
            }
        };
        fetchRoles();
    }, [isAuthenticated, currentShopId]);

    useEffect(() => {
        const fetchOrg = async () => {
            if (isAuthenticated && (currentUser?._id || currentUser?.id)) {
                try {
                    const { organization: org, branches: brs } = await fetchOrganizationData(currentUser._id || currentUser.id, currentShopId);
                    console.log("AppContent: Fetched dynamic organization & branches:", { org, brs });
                    setOrganization(org);
                    setBranches(brs);
                    if (org?.id || org?._id) {
                        localStorage.setItem('pos_shopId', org.id || org._id);
                        localStorage.setItem('pos_organizationId', org.id || org._id);
                    }
                } catch (error) {
                    console.error("Failed to fetch organization data:", error);
                }
            }
        };
        fetchOrg();
    }, [isAuthenticated, currentShopId, currentUser?._id, currentUser?.id, currentUser?.shopId, currentUser?.shop_id]);

    useEffect(() => {
        if (!isAuthenticated || !(currentUser?._id || currentUser?.id)) return;

        const refetchOnVisible = async () => {
            if (document.visibilityState !== 'visible') return;
            try {
                const { organization: org, branches: brs } = await fetchOrganizationData(
                    currentUser._id || currentUser.id,
                    currentShopId
                );
                if (org) setOrganization(org);
                if (brs) setBranches(brs);
            } catch {
                /* ignore */
            }
        };

        document.addEventListener('visibilitychange', refetchOnVisible);
        return () => document.removeEventListener('visibilitychange', refetchOnVisible);
    }, [isAuthenticated, currentShopId, currentUser?._id, currentUser?.id, setOrganization, setBranches]);

    // Local UI State
    const [view, setView] = useState("dashboard");
    
    // Draggable Logic for Profile Completion Dialog (supports mouse & touch)
    const [profileOffset, setProfileOffset] = useState({ x: 0, y: 0 });
    const [isDraggingProfile, setIsDraggingProfile] = useState(false);
    const dragStartProfile = useRef({ x: 0, y: 0 });
    const initialProfileOffset = useRef({ x: 0, y: 0 });
    const hasDraggedProfile = useRef(false);

    const startDragProfile = (clientX, clientY) => {
        setIsDraggingProfile(true);
        dragStartProfile.current = { x: clientX, y: clientY };
        initialProfileOffset.current = { ...profileOffset };
        hasDraggedProfile.current = false;
    };

    const handleMouseDownProfile = (e) => {
        // Only drag with left mouse button
        if (e.button !== 0) return;
        // Don't start dragging if interacting with the popover content (e.g., buttons, inputs, links)
        if (e.target.closest('.popover-content')) return;

        startDragProfile(e.clientX, e.clientY);
    };

    const handleTouchStartProfile = (e) => {
        // Don't start dragging if interacting with the popover content
        if (e.target.closest('.popover-content')) return;

        const touch = e.touches[0];
        startDragProfile(touch.clientX, touch.clientY);
    };

    const handleProfileCircleClick = (e) => {
        if (hasDraggedProfile.current) {
            e.preventDefault();
            e.stopPropagation();
            return;
        }
        setIsProfileHintExpanded((prev) => !prev);
    };

    useEffect(() => {
        const handleMove = (clientX, clientY) => {
            if (isDraggingProfile) {
                const dx = clientX - dragStartProfile.current.x;
                const dy = clientY - dragStartProfile.current.y;
                
                if (Math.sqrt(dx * dx + dy * dy) > 5) {
                    hasDraggedProfile.current = true;
                }

                let nextX = initialProfileOffset.current.x + dx;
                let nextY = initialProfileOffset.current.y + dy;

                // Screen boundary constraints (keeps button within viewport)
                const elementSize = 56;
                const padding = 16;
                const minX = -(window.innerWidth - padding - elementSize);
                const maxX = padding;
                const minY = -(window.innerHeight - padding - elementSize);
                const maxY = padding;

                nextX = Math.max(minX, Math.min(maxX, nextX));
                nextY = Math.max(minY, Math.min(maxY, nextY));

                setProfileOffset({ x: nextX, y: nextY });
            }
        };

        const handleMouseMove = (e) => {
            handleMove(e.clientX, e.clientY);
        };

        const handleTouchMove = (e) => {
            if (e.touches && e.touches.length > 0) {
                // Prevent background scrolling when dragging the button on mobile
                if (e.cancelable) e.preventDefault();
                handleMove(e.touches[0].clientX, e.touches[0].clientY);
            }
        };

        const handleDragEnd = () => {
            setIsDraggingProfile(false);
        };

        if (isDraggingProfile) {
            window.addEventListener('mousemove', handleMouseMove);
            window.addEventListener('mouseup', handleDragEnd);
            window.addEventListener('touchmove', handleTouchMove, { passive: false });
            window.addEventListener('touchend', handleDragEnd);
            window.addEventListener('touchcancel', handleDragEnd);
        }

        return () => {
            window.removeEventListener('mousemove', handleMouseMove);
            window.removeEventListener('mouseup', handleDragEnd);
            window.removeEventListener('touchmove', handleTouchMove);
            window.removeEventListener('touchend', handleDragEnd);
            window.removeEventListener('touchcancel', handleDragEnd);
        };
    }, [isDraggingProfile]);

    const location = useLocation();
    const navigate = useNavigate();

    const toShopSegment = (rawName) => {
        const raw = String(rawName || "").trim().toLowerCase();
        if (!raw) return "";
        return raw
            .replace(/&/g, "and")
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-+|-+$/g, "")
            .slice(0, 60);
    };

    const getCurrentShopSegment = () => {
        const currentShopId = currentUser?.shop_id || currentUser?.shopId;
        const shops = Array.isArray(currentUser?.shops) ? currentUser.shops : [];
        const matched = shops.find((s) =>
            String(s?._id || s?.id || s?.shopId || "") === String(currentShopId || "")
        );
        const fromUserShops = toShopSegment(matched?.name || matched?.shopName);
        if (fromUserShops) return fromUserShops;

        const fromOrg = toShopSegment(organization?.businessName);
        if (fromOrg) return fromOrg;

        return toShopSegment(settings?.shopName);
    };

    const { can, canModule } = usePermission();

    const getFirstAllowedPath = () => {
        for (const key of ROUTE_KEYS_ORDER) {
            const r = ROUTE_ACCESS[key];
            if (!r) continue;

            const hasAccess = r.action
                ? can(r.module, r.action)
                : canModule(r.module);

            if (hasAccess) {
                return ROUTE_KEY_TO_PATH[key] || "/profile";
            }
        }
        return "/profile";
    };

    // If authenticated user lands on /login or root shop path, move them into app's first allowed page.
    useEffect(() => {
        if (!isAuthenticated) return;

        const rawPath = String(location.pathname || "/");
        const segs = rawPath.split("/").filter(Boolean);

        const isBareShopPath = segs.length === 1 && !ROOT_PATH_SEGMENTS.has(segs[0]);
        const isLoginScopedPath =
            rawPath === "/" ||
            rawPath === "/login" ||
            rawPath.startsWith("/login/") ||
            rawPath.endsWith("/login") ||
            rawPath.includes("/login/") ||
            isBareShopPath;

        if (!isLoginScopedPath) return;

        const isSuperAdmin =
            currentUser?.isSuperAdmin ||
            currentUser?.role === "superadmin" ||
            currentUser?.role?.name === "superadmin";

        if (isSuperAdmin) {
            navigate("/dashboard", { replace: true });
            return;
        }

        if (currentUser?.isOwner && !isBareShopPath) {
            const shops = Array.isArray(currentUser?.shops) ? currentUser.shops : [];
            if (shops.length === 1) {
                const shop = shops[0];
                const shopSegment = toShopSegment(shop.name || shop.shopName || shop.businessName);
                const firstPath = getFirstAllowedPath();
                navigate(`/${shopSegment}${firstPath}`, { replace: true });
                return;
            }
            navigate("/owner-dashboard", { replace: true });
            return;
        }

        const shopSegment = getCurrentShopSegment();
        const firstPath = getFirstAllowedPath();
        navigate(shopSegment ? `/${shopSegment}${firstPath}` : firstPath, { replace: true });
    }, [isAuthenticated, currentUser, location.pathname, navigate, organization?.businessName, settings?.shopName]);

    // Normalize unauthenticated login URL to plain /login (avoid stale scoped login paths).
    useEffect(() => {
        if (isAuthenticated) return;
        const rawPath = String(location.pathname || "/");
        const isScopedLogin =
            rawPath !== "/login" &&
            (rawPath.endsWith("/login") || rawPath.includes("/login/"));
        if (isScopedLogin) {
            navigate("/login", { replace: true });
        }
    }, [isAuthenticated, location.pathname, navigate]);

    // Keep shop slug as a common base URL for all normal app routes.
    useEffect(() => {
        if (!isAuthenticated) return;

        const isSuperAdmin =
            currentUser?.isSuperAdmin ||
            currentUser?.role === "superadmin" ||
            currentUser?.role?.name === "superadmin";
        if (isSuperAdmin) return;

        const rawPath = String(location.pathname || "/");
        if (rawPath === "/owner-dashboard" || rawPath === "/login" || rawPath.startsWith("/login/") || rawPath.startsWith("/menu/")) return;

        const segs = rawPath.split("/").filter(Boolean);
        if (segs.length === 0) return;

        const first = segs[0];
        // Already scoped if first segment is not a known root route.
        if (!ROOT_PATH_SEGMENTS.has(first)) return;

        const shopSegment = getCurrentShopSegment();
        if (!shopSegment) return;

        navigate(`/${shopSegment}${rawPath}`, { replace: true });
    }, [isAuthenticated, currentUser, location.pathname, navigate, organization?.businessName, settings?.shopName]);

    // Sync view with URL path
    // Maps ROUTE_KEY_TO_PATH keys → the lowercase view strings used by Sidebar / wildcard route
    const ROUTE_KEY_TO_VIEW = {
        DASHBOARD: "dashboard",
        STAFF_DASHBOARD: "staff-dashboard",
        MYATTENDANCE: "my-attendance",
        MYLEAVES: "my-leaves",
        MYSALARY: "my-salary",
        DINING: "tables",
        TAKEAWAY: "order",
        DIRECT_SALE: "order",
        WHOLESALE: "order",
        ONLINE_ORDERS: "online-orders",
        DELIVERY_MANAGEMENT: "delivery-management",
        DELIVERY_SETTLEMENT: "delivery-settlement",
        KDS: "kds",
        RESERVATIONS: "reservations",
        INVENTORY: "inventory",
        OPERATING_EXPENSES: "operating-expenses",
        REPORTS: "reports",
        SETTINGS: "settings",
        STAFF: "staff",
        ORGANIZATION: "organization",
        SUPPLIERS: "suppliers",
        PARTIES: "parties",
        SERVICE: "service",
        PURCHASES: "purchases",
        BUSINESS_TYPES: "business-types",
        SHOP_MANAGEMENT: "shop-management",
        PLAN_MANAGEMENT: "plan-management",
        SUBSCRIPTION_MANAGEMENT: "subscription-management",
        TABLE_MANAGEMENT: "table-management",
        OFFERS: "offers",
        CLIENT_MANAGEMENT: "client-management",
        SALE_MARKING: "sale-marking",
        SALES_HISTORY: "sales-history",
        SALES_RETURN: "salesreturn",
        PAY_IN: "pay-in",
        PAY_OUT: "pay-out",
        PURCHASE_RETURN: "purchasereturn",
    };

    useEffect(() => {
        const rawPath = location.pathname;
        const segs = String(rawPath || "/").split("/").filter(Boolean);
        const first = segs[0];

        const path = (first && !ROOT_PATH_SEGMENTS.has(first))
            ? `/${segs.slice(1).join("/")}`
            : rawPath;

        const entry = Object.entries(ROUTE_KEY_TO_PATH)
            .sort((a, b) => String(b[1]).length - String(a[1]).length)
            .find(([, routePath]) => path === routePath || path.startsWith(`${routePath}/`));
        if (entry) {
            const viewStr = ROUTE_KEY_TO_VIEW[entry[0]] || entry[0].toLowerCase().replace(/_/g, '-');
            setView(viewStr);
        } else if (!canModule('dashboard')) {
            const firstAllowed = getFirstAllowedPath();
            const matchingEntry = Object.entries(ROUTE_KEY_TO_PATH).find(([_, routePath]) => routePath === firstAllowed);
            if (matchingEntry) {
                const viewStr = ROUTE_KEY_TO_VIEW[matchingEntry[0]] || matchingEntry[0].toLowerCase().replace(/_/g, '-');
                setView(viewStr);
            }
        }
    }, [location.pathname, setView, canModule]);

    // Sync tableId from TakeawayContext to DiningContext when tab changes
    useEffect(() => {
        if (tableId !== activeTableId) {
            setActiveTableId(tableId);
        }
    }, [tableId, activeTableId, setActiveTableId]);
    const [orderSearch, setOrderSearch] = useState("");
    const [isCustomizationModalOpen, setIsCustomizationModalOpen] = useState(false);
    const [isExpenseModalOpen, setIsExpenseModalOpen] = useState(false);
    const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
    const [isFullOrderSummaryOpen, setIsFullOrderSummaryOpen] = useState(false);
    const [isMultipleShopsModalOpen, setIsMultipleShopsModalOpen] = useState(false);
    const [isSubscriptionModalOpen, setIsSubscriptionModalOpen] = useState(false);
    const [subscriptionRequiredMessage, setSubscriptionRequiredMessage] = useState(null);
    const [isProfileHintExpanded, setIsProfileHintExpanded] = useState(false);
    const [previewOrder, setPreviewOrder] = useState(null); // For KDS/Online
    const draftSyncTimeoutRef = useRef(null);
    const draftSyncInFlightRef = useRef(false);
    const draftSyncQueuedRef = useRef(false);
    const lastDraftSignatureRef = useRef("");
    const tableDraftSyncTimeoutRef = useRef(null);
    const tableDraftSyncInFlightRef = useRef(false);
    const tableDraftSyncQueuedRef = useRef(false);
    const lastTableDraftSignaturesRef = useRef(new Map());
    const tableDraftOrderIdsRef = useRef(new Map());
    const [draftRetryTick, setDraftRetryTick] = useState(0);

    useEffect(() => {
        const handleOnline = () => {
            setDraftRetryTick((t) => t + 1);
        };
        window.addEventListener("online", handleOnline);
        return () => window.removeEventListener("online", handleOnline);
    }, []);

    // Customization State
    const [customizingItem, setCustomizingItem] = useState(null);
    const [customVariant, setCustomVariant] = useState(null);
    const [customWeightInput, setCustomWeightInput] = useState(1);
    const [customWeightUnit, setCustomWeightUnit] = useState("kg");
    const [customExtras, setCustomExtras] = useState({});

    // Note Modal State
    const [noteModal, setNoteModal] = useState({
        isOpen: false,
        idx: null,
        text: "",
    });

    // Override window.alert project-wide for better UX
    useEffect(() => {
        const originalAlert = window.alert;
        window.alert = (message) => {
            if (!message) return;
            const msg = String(message);
            const lowerMsg = msg.toLowerCase();

            // Heuristic to distinguish success from error alerts
            const negativeTerms = [
                'fail', 'failed', 'failure', 'error', 'unable', 'cannot', 'could not',
                'invalid', 'forbidden', 'denied', 'unauthorized', 'wrong', 'required',
                'missing', 'blocked', 'not approved', 'not valid', 'not found', 'rejected'
            ];

            const isError = negativeTerms.some(term => lowerMsg.includes(term));

            if (isError) {
                toast.error(msg);
            } else {
                toast.success(msg);
            }
            
            // Log for debugging
            console.log("Intercepted alert:", msg);
        };

        return () => {
            window.alert = originalAlert;
        };
    }, []);

    // Multiple shops picker + subscription nag (toast uses org data when loaded so it matches "No Active Plan" UI)
    useEffect(() => {
        if (!isAuthenticated || !currentUser) return;

        const hasIgnoredShops = sessionStorage.getItem("multiple_shops_ignored");
        if (SHOW_MULTI_SHOP_MODAL && currentUser.isOwner && currentUser.shops && currentUser.shops.length > 1 && !hasIgnoredShops) {
            setIsMultipleShopsModalOpen(true);
        }

        const isSuperAdmin =
            currentUser.isSuperAdmin ||
            currentUser.role === "superadmin" ||
            currentUser.role?.name === "superadmin";

        if (isSuperAdmin) {
            setIsSubscriptionModalOpen(false);
            setSubscriptionRequiredMessage(null);
            return;
        }

        const isSubscribed = computeUserHasActiveSubscription(currentUser, organization);

        if (isSubscribed) {
            setIsSubscriptionModalOpen(false);
            setSubscriptionRequiredMessage(null);
            return;
        }

        // Prevent premature popup flash on login while org data is being fetched
        if ((!organization?.id && !organization?._id) && currentUser?.subscription?.active) {
            return;
        }

        const subMethod = String(organization?.subscriptionMethod || currentUser?.subscription?.subscriptionMethod || '').toLowerCase();
        const trialStatus = String(organization?.trialRunStatus || currentUser?.subscription?.trialRunStatus || '').toLowerCase();

        // Normal mode: lists work without a plan; only block writes (handled via API dialog).
        if (subMethod === 'normal') {
            setIsSubscriptionModalOpen(false);
            return;
        }

        const dismissedSubscriptionModal =
            localStorage.getItem(POS_SUBSCRIPTION_MODAL_DISMISSED_KEY) === "1";
        if (dismissedSubscriptionModal) return;

        const isOwner = currentUser.isOwner;

        if (subMethod === 'trial_run') {
            // If trial run is approved, don't show any alerts
            if (trialStatus === 'approved' || organization?.isTrialRunApproved || currentUser?.subscription?.isTrialRunApproved) {
                setIsSubscriptionModalOpen(false);
                return;
            }
            
            // Only show alert if trial run is NOT approved
            const ownerBody =
                trialStatus === 'pending'
                    ? "Your trial run request is pending super admin approval."
                    : "Trial run access is not approved yet. Request trial run from Organization page.";
            const staffBody =
                trialStatus === 'pending'
                    ? "Shop trial run is pending super admin approval."
                    : "Shop trial run is not approved yet. Contact the owner.";
            sendBrowserNotification("Trial Run Status", {
                body: isOwner ? ownerBody : staffBody,
                icon: "/logo192.png",
            });
            setIsSubscriptionModalOpen(true);
            return;
        }

        if (isOwner) {
            sendBrowserNotification("Subscription Alert", {
                body: "Your shop is not subscribed. Subscribe and wait for super admin payment confirmation.",
                icon: "/logo192.png",
            });
            setIsSubscriptionModalOpen(true);
        } else {
            sendBrowserNotification("Subscription Required", {
                body: "This shop has no active subscription. Ask the owner to subscribe.",
                icon: "/logo192.png",
            });
            setIsSubscriptionModalOpen(true);
        }
    }, [
        isAuthenticated,
        currentUser,
        organization?.id,
        organization?._id,
        organization?.subscriptionStatus,
        organization?.subscriptionEndDate,
        organization?.subscriptionMethod,
    ]);

    useEffect(() => {
        const onSubscriptionRequired = (event) => {
            const isSuperAdmin =
                currentUser?.isSuperAdmin ||
                currentUser?.role === "superadmin" ||
                currentUser?.role?.name === "superadmin";

            if (isSuperAdmin) return;

            setSubscriptionRequiredMessage(
                event?.detail?.message ||
                    "You haven't subscribed. Please subscribe to a plan to perform this action."
            );
        };
        window.addEventListener('pos-subscription-required', onSubscriptionRequired);
        return () => window.removeEventListener('pos-subscription-required', onSubscriptionRequired);
    }, [currentUser]);

    const hasPermission = (permissionKey) => {
        return checkPermission(currentUser, permissionKey);
    };

    /** Check by module.resource.action (e.g. organization, branch, create) */
    const hasPermissionFor = (module, resource, action) => {
        return checkPermissionFor(currentUser, module, resource, action);
    };

    const handleLogout = () => {
        auth.logout();
        setView("dashboard");
        navigate("/login", { replace: true });
    };

    const handleIgnoreShopsAlert = () => {
        sessionStorage.setItem('multiple_shops_ignored', 'true');
        setIsMultipleShopsModalOpen(false);
    };

    const handleCloseSubscriptionNotice = () => {
        localStorage.setItem(POS_SUBSCRIPTION_MODAL_DISMISSED_KEY, "1");
        localStorage.removeItem("subscription_notified");
        setIsSubscriptionModalOpen(false);
    };

    const handleSwitchShopAction = async (shopId) => {
        setIsMultipleShopsModalOpen(false);
        if (!shopId) return;
        try {
            setMenu([]);
            setInventoryItems([]);

            // Clear shop-scoped storage to prevent permissions / modules bleed from previous shop
            localStorage.removeItem("pos_activeBranchId");
            localStorage.removeItem("permissions");
            localStorage.removeItem("pos_enabledModules");
            localStorage.removeItem("pos_businessType");
            localStorage.removeItem("pos_businessSubtype");
            localStorage.removeItem("pos_active_tabs");
            localStorage.removeItem("pos_active_tab_id");
            localStorage.removeItem("pos_active_tabs_shop");
            localStorage.removeItem("subscription_notified");
            localStorage.setItem("pos_shopId", shopId);
            localStorage.setItem("pos_organizationId", shopId);
            setActiveBranchId(null);

            const data = await shopService.switchShop(shopId);
            if (data && data.user) {
                const newAccessToken = data.accessToken || localStorage.getItem('accessToken');
                if (data.accessToken) {
                    localStorage.setItem('accessToken', data.accessToken);
                }

                auth.login({ ...data.user, accessToken: newAccessToken });

                const newIsSubscribed = data.user.subscription?.active;
                if (!newIsSubscribed) {
                    setView('organization');
                    toast.success("Switching shop. Access is limited until you subscribe.");
                } else {
                    const shopSlug = data.user.shopSlug || data.user.shopName || data.user.shop?.name || "";
                    const shopSegment = String(shopSlug)
                        .trim()
                        .toLowerCase()
                        .replace(/&/g, "and")
                        .replace(/[^a-z0-9]+/g, "-")
                        .replace(/^-+|-+$/g, "") || "shop";
                    window.location.href = `/${shopSegment}/dashboard`;
                }
            }
        } catch (error) {
            console.error("Failed to switch shop:", error);
            toast.error("Error switching shop. Please try again.");
        }
    };

    const profileFields = [
        organization?.businessName,
        organization?.ownerName,
        organization?.ownerEmail,
        organization?.defaultCountry,
        organization?.defaultCurrency,
        organization?.defaultTaxSystem,
        branches?.find((b) => b.isMainBranch)?.address?.line1 || branches?.[0]?.address?.line1,
        branches?.find((b) => b.isMainBranch)?.address?.city || branches?.[0]?.address?.city,
        branches?.find((b) => b.isMainBranch)?.address?.state || branches?.[0]?.address?.state,
        branches?.find((b) => b.isMainBranch)?.address?.pincode || branches?.[0]?.address?.pincode,
        (() => {
            const b = branches?.find((b) => b.isMainBranch) || branches?.[0];
            return b?.taxConfig?.gstin || (organization?.defaultTaxSystem && (b?._id || b?.id));
        })()
    ];
    const uiProfileCompletion = Math.round((profileFields.filter(Boolean).length / profileFields.length) * 100);

    const isSuperAdmin =
        currentUser?.isSuperAdmin ||
        currentUser?.role === "superadmin" ||
        currentUser?.role?.name === "superadmin";

    const isSubscribed = computeUserHasActiveSubscription(currentUser, organization);
    const isOwnerSelectionPage = location.pathname === "/owner-dashboard";

    const showProfileCompletionOverlay = isAuthenticated &&
        currentUser?.isOwner &&
        !isSuperAdmin &&
        !isOwnerSelectionPage &&
        uiProfileCompletion < 100;


    const handleCompleteSetupNavigation = () => {
        setView("organization");
        navigate(ROUTE_KEY_TO_PATH.organization || "/organization");
    };

    const getResolvedBranchId = () => {
        if (activeBranchId && branches && branches.length > 0) {
            const isValid = branches.some(b => String(b._id || b.id) === String(activeBranchId));
            if (isValid) return activeBranchId;
        }

        const userBranch = currentUser?.branch_id || currentUser?.branchId || (currentUser?.branchIds && currentUser.branchIds[0]);
        if (userBranch && branches && branches.length > 0) {
            const isValidUserBranch = branches.some(b => String(b._id || b.id) === String(userBranch));
            if (isValidUserBranch) return userBranch;
        }

        return branches?.[0]?._id || branches?.[0]?.id || null;
    };

    const getActiveBranchForPrint = () => {
        const branchId = getResolvedBranchId();
        if (!branchId) return null;
        return (branches || []).find((b) => String(b._id || b.id) === String(branchId)) || null;
    };

    const activeBranch = getActiveBranchForPrint();
    const branchStateCode = activeBranch?.address?.state?.code;

    const toAbsoluteLogoUrl = (logoUrl) => {
        if (!logoUrl) return null;
        if (/^https?:\/\//i.test(logoUrl)) return logoUrl;
        const base = (api?.defaults?.baseURL || "").replace(/\/api\/?$/, "");
        if (!base) return logoUrl;
        return `${base}${logoUrl.startsWith("/") ? "" : "/"}${logoUrl}`;
    };

    const getPrintHeader = (orderFromBackend = null) => {
        const backendShop = orderFromBackend?.shopId || null;
        const backendBranch = orderFromBackend?.branchId || null;
        const activeBranch = backendBranch || getActiveBranchForPrint();
        const address = activeBranch?.address || {};

        const getAddrStr = (val) => {
            if (!val) return "";
            if (typeof val === "string") return val;
            if (typeof val === "object") return val.name || val.label || val.title || "";
            return String(val);
        };

        const city = getAddrStr(address?.city);
        const state = getAddrStr(address?.state);
        const country = getAddrStr(address?.country);
        const pincode = getAddrStr(address?.pincode);

        const addressLines = [
            getAddrStr(address?.line1),
            getAddrStr(address?.line2),
            [city, state].filter(Boolean).join(", "),
            [country, pincode].filter(Boolean).join(" - "),
        ].filter(Boolean);

        return {
            logoUrl: toAbsoluteLogoUrl(backendShop?.logoUrl || organization?.logoUrl || null),
            shopName: backendShop?.name || organization?.businessName || settings?.shopName || "Shop",
            branchName: backendBranch?.name || activeBranch?.name || "Branch",
            contact:
                activeBranch?.phone ||
                activeBranch?.contact ||
                activeBranch?.mobile ||
                backendShop?.ownerContact ||
                organization?.ownerContact ||
                settings?.shopPhone ||
                settings?.phone ||
                currentUser?.phone ||
                "",
            addressLines,
        };
    };

    const handlePrintReceipt = async (format = "thermal", specificOrderId = null, overridePaymentDetails = null) => {
        try {
            let orderId = specificOrderId;
            let orderFromBackend = null;

            if (orderId) {
                try {
                    orderFromBackend = await orderService.getOrderById(orderId);
                } catch (fetchErr) {
                    console.warn("Could not fetch order by specificOrderId:", fetchErr);
                }
            }

            if (!orderFromBackend) {
                const table = !isTakeaway
                    ? tables.find((t) => String(t.id) === String(activeTableId) || String(t._id) === String(activeTableId))
                    : null;
                const currentOrder = isTakeaway ? takeawayOrder : (table?.order || { items: [] });
                const orderItems = currentOrder.items || activeOrderItems || [];
                if (orderItems.length === 0 && !specificOrderId) return;

                orderId = currentOrder.orderId;
                if (!orderId) {
                    const activeDiscount = (isTakeaway ? takeawayBillDiscount : billDiscount) || { type: 'flat', value: 0 };
                    const billDetails = calculateBillDetails(
                        orderItems,
                        activeDiscount,
                        settings?.defaultTaxPercent || 0,
                        true, // autoRound
                        isTakeaway ? exchangeCredit : 0,
                        branchStateCode,
                        null,
                        loyaltyDiscount?.amount || 0
                    );

                    const created = await orderService.createOrder({
                        shopId: currentShopId,
                        branchId: getResolvedBranchId(),
                        businessType: businessType || "RESTAURANT",
                        orderType: activeOrderType,
                        customerId: selectedCustomer?._id || null,
                        tableId: !isTakeaway ? table?._id || table?.id : null,
                        items: buildOrderPayloadItems(orderItems),
                        ...buildOrderTotalsFromBill(billDetails),
                        createdBy: currentUser._id,
                        customerName: takeawayCustName || "",
                        customerPhone: takeawayCustPhone || ""
                    });

                    orderId = created?._id;
                }

                if (!orderId) return;
                orderFromBackend = await orderService.getOrderById(orderId);
            }

            if (!orderFromBackend) return;

            const backendItems = orderFromBackend?.items || [];
            const itemsForPrint = backendItems.map((it) => ({
                name: it?.itemId?.name || it?.itemName || it?.name || "Item",
                qty: it?.quantity ?? 0,
                variant: it?.portionName || it?.variantName || it?.selectedVariant?.name || it?.variant || "",
                lineTotal: it?.totalAmount ?? (Number(it?.price || 0) * Number(it?.quantity || 0)),
            }));

            const payDetails = getOrderPaymentDetails(orderFromBackend);
            const backendGrand = Number(orderFromBackend?.grandTotal || 0);

            // Prioritize overridePaymentDetails if provided (e.g. fresh from checkout)
            const finalPayStatus = overridePaymentDetails?.paymentStatus || payDetails.paymentStatus;
            const finalPaidAmt = overridePaymentDetails?.paidAmount !== undefined ? overridePaymentDetails.paidAmount : payDetails.paidAmount;
            const finalBalAmt = overridePaymentDetails?.balanceAmount !== undefined ? overridePaymentDetails.balanceAmount : payDetails.balanceAmount;
            const finalPayMethod = overridePaymentDetails?.paymentMethod || payDetails.paymentMethod;

            const totals = {
                subtotal: orderFromBackend?.subtotal ?? 0,
                discountAmount: orderFromBackend?.discountTotal ?? 0,
                taxAmount: orderFromBackend?.taxTotal ?? 0,
                taxBreakdown: orderFromBackend?.taxBreakdown ?? null,
                roundOff: 0,
                finalTotal: backendGrand,
                paidAmount: finalPaidAmt,
                remainingBalance: finalBalAmt,
                paymentStatus: finalPayStatus,
            };

            const orderType = orderFromBackend?.orderType || activeOrderType;
            const isDirectOrWholesale = orderType === "DIRECT_SALE" || orderType === "WHOLESALE";
            const orderTableId = orderFromBackend?.tableId?._id || orderFromBackend?.tableId || activeTableId;
            const matchedTable = orderTableId ? tables.find(t => String(t._id || t.id) === String(orderTableId)) : null;
            const tableLabelName = !isDirectOrWholesale
                ? (matchedTable?.name || orderFromBackend?.tableName || (orderType === "TAKEAWAY" ? "Takeaway" : ""))
                : "";

            const tableLabel = tableLabelName ? `Table: ${tableLabelName}` : "";

            let customerObj = orderFromBackend?.customerId || orderFromBackend?.customer;
            const custPhone = customerObj?.phone || orderFromBackend?.customerPhone || takeawayCustPhone;
            const custId = typeof customerObj === 'string' ? customerObj : (customerObj?._id || customerObj?.id || selectedCustomer?._id);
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
                    console.warn("Failed to enrich customer for receipt print:", cErr);
                }
            }

            const customerLabel = customerObj?.name
                ? `Customer: ${customerObj.name}${customerObj.phone ? ` (${customerObj.phone})` : ""}`
                : (orderFromBackend?.customerId?.name
                    ? `Customer: ${orderFromBackend.customerId.name}${orderFromBackend.customerId.phone ? ` (${orderFromBackend.customerId.phone})` : ""}`
                    : "");

            const billSettings = await loadBillPrintSettings(currentShopId, getResolvedBranchId());
            const extraInfo = buildBillExtraInfo(activeBranch, organization);

            const effectivePaymentMethod = finalPaidAmt > 0
                ? finalPayMethod
                : (finalPayStatus === 'PAID' ? (finalPayMethod || 'CASH') : null);

            const printer = format === "a4" ? printBillA4 : printBill;
            printer({
                header: getPrintHeader(orderFromBackend),
                meta: {
                    invoiceLabel: orderFromBackend?.invoiceNumber || "",
                    orderLabel: orderFromBackend?.orderNumber || "",
                    tableLabel,
                    customerLabel,
                    customer: customerObj,
                    printedAt: new Date().toLocaleString(),
                },
                customer: customerObj,
                items: itemsForPrint,
                totals,
                offers: (orderFromBackend?.appliedOffers || []).map(o => ({
                    name: o.offerName || o.name,
                    discount: o.discountAmount || o.discount || 0,
                })),
                staffName: orderFromBackend?.createdBy?.name || currentUser?.name || "",
                formatCurrency,
                billSettings,
                extraInfo,
                paymentMethod: effectivePaymentMethod,
                paymentStatus: finalPayStatus,
                branchId: getResolvedBranchId(),
            });
        } catch (e) {
            console.error("Print bill failed:", e);
            toast.error("Failed to print bill. Please try again.");
        }
    };

    // --- Order Logic ---

    // Derived State
    const activeOrderItems = isTakeaway
        ? takeawayOrder.items
        : tables.find((t) => String(t.id) === String(activeTableId) || String(t._id) === String(activeTableId))?.order?.items || [];

    const activeOrderType = isTakeaway
        ? (takeawayOrder.orderType || "DIRECT_SALE")
        : "DINE_IN";

    const activeTable = tables.find(t => String(t.id) === String(activeTableId) || String(t._id) === String(activeTableId));
    const activeOrderCustomerId = activeTable?.order?.customerId || null;

    const mapAppliedOffersForApi = (appliedOffers = []) =>
        (appliedOffers || []).map((o) => ({
            offerId: o.offerId || o._id || o.id,
            offerName: o.name || o.offerName,
            discountAmount: o.discount || o.discountAmount || 0,
        }));

    const buildOrderTotalsFromBill = (billDetails) => ({
        subtotal: billDetails.subtotal,
        discountTotal: (billDetails.discountAmount || 0) + (billDetails.loyaltyDiscountAmount || 0),
        offerDiscountTotal: billDetails.offerDiscountTotal || 0,
        appliedOffers: mapAppliedOffersForApi(billDetails.appliedOffers),
        taxTotal: billDetails.taxAmount || 0,
        roundOff: billDetails.roundOff || 0,
        grandTotal: billDetails.finalTotal ?? billDetails.total ?? 0,
        taxBreakdown: billDetails.taxBreakdown,
    });

    const buildOrderPayloadItems = (orderItems = []) => {
        return orderItems.map((item) => {
            const itemTaxPercent = (item.taxPercent !== undefined && item.taxPercent !== null)
                ? Number(item.taxPercent)
                : (settings?.defaultTaxPercent || 0);
            
            const basePrice = item.selectedVariant 
                ? item.selectedVariant.price 
                : (item.sellingType === "Weight" ? (item.pricePerUnit || item.price || item.sellingPrice || 0) : (item.price || item.sellingPrice || 0));
            const rawQty = Number(item.quantity);
            const qty = !isNaN(rawQty) && rawQty > 0 ? rawQty : 1;
            const lineBaseCost = basePrice * qty;
            let discVal = Number(item.itemDiscount !== undefined && item.itemDiscount !== null && item.itemDiscount !== "" ? item.itemDiscount : 0);
            discVal = Math.max(0, discVal);
            const discType = item.itemDiscountType || 'percent';

            let itemDiscAmount = 0;
            let itemDiscPercent = 0;
            if (discVal > 0) {
                if (discType === 'percent') {
                    const clampedDisc = Math.min(100, Math.max(0, discVal));
                    itemDiscPercent = clampedDisc;
                    itemDiscAmount = (lineBaseCost * clampedDisc) / 100;
                } else {
                    itemDiscAmount = Math.min(lineBaseCost, Math.max(0, discVal));
                    itemDiscPercent = lineBaseCost > 0 ? (itemDiscAmount / lineBaseCost) * 100 : 0;
                }
            }

            const lineTotal = calculateItemTotal(item);

            return {
                itemId: item.id || item._id,
                itemName: item.name,
                price: basePrice,
                quantity: qty,
                itemDiscount: discVal,
                itemDiscountType: discType,
                discountPercent: parseFloat(itemDiscPercent.toFixed(2)),
                discountAmount: parseFloat(itemDiscAmount.toFixed(4)),
                totalAmount: lineTotal,
                variantId: item.selectedVariant ? (item.selectedVariant._id || item.selectedVariant.id) : null,
                portionName: item.selectedVariant ? item.selectedVariant.name : null,
                quantityFactor: item.selectedVariant ? (item.selectedVariant.quantityFactor || 1) : 1,
                notes: item.suggestion,
                taxPercent: itemTaxPercent,
                isExclusiveTax: resolveIsExclusiveTax(item),
                taxAmount: parseFloat(((lineTotal * itemTaxPercent) / 100).toFixed(4)),
                selectedUnit: item.selectedUnit || "PRIMARY",
                conversionFactor: item.conversionFactor || 1
            };
        });
    };

    useEffect(() => {
        const shouldSyncTakeawayDraft = Boolean(
            isTakeaway &&
            !tableId &&
            (activeOrderType === "TAKEAWAY" || activeOrderType === "DIRECT_SALE" || activeOrderType === "WHOLESALE") &&
            currentShopId &&
            getResolvedBranchId()
        );

        if (!shouldSyncTakeawayDraft) return;

        const signature = buildTakeawayDraftSignature({
            activeTabId,
            takeawayOrder,
            activeOrderType,
            takeawayCustName,
            takeawayCustPhone,
        });

        if (takeawayOrder?.isHistoryEdit && takeawayOrder?.historyEditBaseline) {
            if (signature === takeawayOrder.historyEditBaseline) return;
        }

        if (signature === lastDraftSignatureRef.current) return;

        if (draftSyncTimeoutRef.current) {
            clearTimeout(draftSyncTimeoutRef.current);
        }

        draftSyncTimeoutRef.current = setTimeout(async () => {
            if (draftSyncInFlightRef.current) {
                draftSyncQueuedRef.current = true;
                return;
            }
            draftSyncInFlightRef.current = true;
            try {
                const orderItems = takeawayOrder?.items || [];

                if (orderItems.length === 0) {
                    if (takeawayOrder?.isHistoryEdit) {
                        lastDraftSignatureRef.current = signature;
                        return;
                    }
                    if (takeawayOrder?.orderId) {
                        const draftIdToDelete = takeawayOrder.orderId;
                        setTakeawayOrder((prev) => {
                            if (!prev?.orderId || (prev.items || []).length > 0) return prev;
                            return { ...prev, orderId: null };
                        });
                        await orderService.deleteOrder(draftIdToDelete).catch(err => console.error("Failed to delete draft order on zero items:", err));
                    }
                    lastDraftSignatureRef.current = signature;
                    return;
                }

                const activeDiscount = (isTakeaway ? takeawayBillDiscount : billDiscount) || { type: "flat", value: 0 };
                const billDetails = calculateBillDetails(
                    orderItems,
                    activeDiscount,
                    settings?.defaultTaxPercent || 0,
                    true,
                    exchangeCredit,
                    branchStateCode,
                    null,
                    loyaltyDiscount?.amount || 0
                );
                const payloadItems = buildOrderPayloadItems(orderItems);
                const payload = {
                    shopId: currentShopId,
                    branchId: getResolvedBranchId(),
                    businessType: businessType || "RESTAURANT",
                    orderType: activeOrderType,
                    customerId: selectedCustomer?._id || null,
                    customerName: takeawayCustName || "",
                    customerPhone: takeawayCustPhone || "",
                    tableId: null,
                    items: payloadItems,
                    ...buildOrderTotalsFromBill(billDetails),
                    isDraftSync: !takeawayOrder?.isHistoryEdit,
                    draftSync: !takeawayOrder?.isHistoryEdit,
                    orderStatus: takeawayOrder?.isHistoryEdit ? "COMPLETED" : "OPEN",
                    createdBy: currentUser?._id,
                    notes: takeawayOrder?.isHistoryEdit
                        ? `POS sale update: ${takeawayOrder.orderNumber || takeawayOrder.orderId || "history"}`
                        : `Live tab draft: Tab ${activeTabId || 1}`
                };

                let nextOrderId = takeawayOrder?.orderId;
                if (nextOrderId) {
                    await orderService.updateOrder(nextOrderId, payload);
                } else {
                    const created = await orderService.createOrder(payload);
                    nextOrderId = created?._id || created?.id || null;
                if (nextOrderId) {
                    const createdOrderNumber = created?.orderNumber || created?.orderNo || null;
                    setTakeawayOrder((prev) => {
                        if (prev?.orderId || (prev.items || []).length === 0) return prev;
                        return { 
                            ...prev, 
                            orderId: nextOrderId,
                            orderNumber: prev.orderNumber || createdOrderNumber || prev.orderId || null
                        };
                    });
                }
                }

                lastDraftSignatureRef.current = signature;
            } catch (error) {
                console.error("Live takeaway draft sync failed:", error);
            } finally {
                draftSyncInFlightRef.current = false;
                if (draftSyncQueuedRef.current) {
                    draftSyncQueuedRef.current = false;
                    setDraftRetryTick((t) => t + 1);
                }
            }
        }, 250);

        return () => {
            if (draftSyncTimeoutRef.current) {
                clearTimeout(draftSyncTimeoutRef.current);
            }
        };
    }, [
        isTakeaway,
        tableId,
        takeawayOrder,
        activeOrderType,
        activeTabId,
        takeawayCustName,
        takeawayCustPhone,
        selectedCustomer?._id,
        currentShopId,
        activeBranchId,
        settings?.defaultTaxPercent,
        billDiscount,
        exchangeCredit,
        branchStateCode,
        businessType,
        currentUser?._id,
        draftRetryTick
    ]);

    // Keep per-table draft order id in sync when opening an occupied table
    useEffect(() => {
        if (!tableId) return;
        const syncTableId = String(tableId);
        const table = tables.find(
            (t) => String(t.id) === syncTableId || String(t._id) === syncTableId
        );
        if (table?.order?.orderId) {
            tableDraftOrderIdsRef.current.set(syncTableId, table.order.orderId);
        }
    }, [tableId, tables]);

    // Live sync dine-in table cart to backend so other staff see occupied tables + items
    useEffect(() => {
        const shouldSyncTableDraft = Boolean(
            !isTakeaway &&
            tableId &&
            activeOrderType === "DINE_IN" &&
            currentShopId &&
            getResolvedBranchId()
        );

        if (!shouldSyncTableDraft) return;

        const syncTableId = String(tableId);
        const table = tables.find(
            (t) => String(t.id) === syncTableId || String(t._id) === syncTableId
        );
        const tableOrder = table?.order || { items: [] };

        const signature = buildTableDraftSignature({ tableId: syncTableId, tableOrder });
        if (signature === lastTableDraftSignaturesRef.current.get(syncTableId)) return;

        if (tableDraftSyncTimeoutRef.current) {
            clearTimeout(tableDraftSyncTimeoutRef.current);
        }

        tableDraftSyncTimeoutRef.current = setTimeout(async () => {
            if (tableDraftSyncInFlightRef.current) {
                tableDraftSyncQueuedRef.current = true;
                return;
            }
            tableDraftSyncInFlightRef.current = true;
            try {
                const orderItems = tableOrder?.items || [];
                const existingTableDraftId = tableOrder?.orderId || tableDraftOrderIdsRef.current.get(syncTableId) || null;

                if (orderItems.length === 0) {
                    if (existingTableDraftId) {
                        await orderService.updateStatus(existingTableDraftId, { status: "CANCELLED" });
                        tableDraftOrderIdsRef.current.delete(syncTableId);
                        setTables((prev) =>
                            prev.map((t) => {
                                const match = String(t.id) === syncTableId || String(t._id) === syncTableId;
                                if (!match) return t;
                                return { ...t, status: "available", order: null, startTime: null };
                            })
                        );
                    }
                    lastTableDraftSignaturesRef.current.set(syncTableId, signature);
                    return;
                }

                const activeDiscount = (isTakeaway ? takeawayBillDiscount : billDiscount) || { type: "flat", value: 0 };
                const billDetails = calculateBillDetails(
                    orderItems,
                    activeDiscount,
                    settings?.defaultTaxPercent || 0,
                    true,
                    exchangeCredit,
                    branchStateCode,
                    null,
                    loyaltyDiscount?.amount || 0
                );
                const payloadItems = buildOrderPayloadItems(orderItems);
                const tableLabel = table?.name || table?.tableNumber || tableId;
                const payload = {
                    shopId: currentShopId,
                    branchId: getResolvedBranchId(),
                    businessType: businessType || "RESTAURANT",
                    orderType: "DINE_IN",
                    customerId: null,
                    customerName: "",
                    customerPhone: "",
                    tableId: table?._id || table?.id || tableId,
                    items: payloadItems,
                    ...buildOrderTotalsFromBill(billDetails),
                    orderStatus: "OPEN",
                    createdBy: currentUser?._id,
                    notes: `Live table draft: ${tableLabel}`,
                    draftSync: true,
                };

                if (!tableOrder?.orderId) {
                    payload.managedBy = currentUser?._id;
                }

                let nextOrderId = tableOrder?.orderId || tableDraftOrderIdsRef.current.get(syncTableId) || null;
                let createdOrderNumber = tableOrder?.orderNumber || null;
                let savedOrder = null;
                if (nextOrderId) {
                    savedOrder = await orderService.updateOrder(nextOrderId, payload);
                } else {
                    savedOrder = await orderService.createOrder({
                        ...payload,
                        managedBy: currentUser?._id,
                    });
                    nextOrderId = savedOrder?._id || savedOrder?.id || null;
                    createdOrderNumber = savedOrder?.orderNumber || savedOrder?.orderNo || null;
                }

                if (nextOrderId) {
                    tableDraftOrderIdsRef.current.set(syncTableId, nextOrderId);
                    setTables((prev) =>
                        prev.map((t) => {
                            const match = String(t.id) === syncTableId || String(t._id) === syncTableId;
                            if (!match) return t;
                            return {
                                ...t,
                                status: "occupied",
                                startTime: t.startTime || Date.now(),
                                order: {
                                    ...(t.order || {}),
                                    orderId: nextOrderId,
                                    orderNumber: createdOrderNumber || t.order?.orderNumber || savedOrder?.orderNumber || null,
                                    items: orderItems,
                                    managedBy: savedOrder?.managedBy ?? t.order?.managedBy,
                                    createdBy: savedOrder?.createdBy ?? t.order?.createdBy,
                                    actedBy: savedOrder?.actedBy ?? t.order?.actedBy ?? [],
                                    grandTotal: savedOrder?.grandTotal ?? billDetails?.finalTotal,
                                    _localDraftPending: false,
                                    _localUpdatedAt: Date.now(),
                                },
                            };
                        })
                    );
                }

                lastTableDraftSignaturesRef.current.set(syncTableId, signature);
            } catch (error) {
                console.error("Live table draft sync failed:", error);
            } finally {
                tableDraftSyncInFlightRef.current = false;
                if (tableDraftSyncQueuedRef.current) {
                    tableDraftSyncQueuedRef.current = false;
                    setDraftRetryTick((t) => t + 1);
                }
            }
        }, 250);

        return () => {
            if (tableDraftSyncTimeoutRef.current) {
                clearTimeout(tableDraftSyncTimeoutRef.current);
            }
        };
    }, [
        isTakeaway,
        tableId,
        tables,
        activeOrderType,
        currentShopId,
        activeBranchId,
        settings?.defaultTaxPercent,
        billDiscount,
        exchangeCredit,
        branchStateCode,
        businessType,
        currentUser?._id,
        setTables,
        refreshData,
        draftRetryTick,
    ]);

    useEffect(() => {
        if (takeawayOrder?.isHistoryEdit && takeawayOrder?.historyEditBaseline) {
            lastDraftSignatureRef.current = takeawayOrder.historyEditBaseline;
            return;
        }
        if (!takeawayOrder?.isHistoryEdit) {
            lastDraftSignatureRef.current = "";
        }
    }, [activeTabId, takeawayOrder?.isHistoryEdit, takeawayOrder?.historyEditBaseline, takeawayOrder?.orderId]);

    const addToCart = (item, quantity, variant, extras, enteredUnit = null) => {
        // Normalize item identifier so offers and grouping survive refresh/hydration.
        const stableId = item?._id || item?.id;
        if (!stableId) return;

        const normalizedItem = {
            ...item,
            id: stableId,
            _id: stableId,
        };

        const parsedQty = parseFloat(quantity);
        const basePaidQty = !isNaN(parsedQty) && parsedQty > 0 ? parsedQty : 1;
        announceItemAdded(normalizedItem.name, basePaidQty);

        // --- Advanced Offer Logic (Cross-item auto-add) ---
        const triggeredOffers = (offers || []).filter(o => 
            o.isActive !== false && 
            o.condition?.applyOn === "ITEM" && 
            (o.condition?.itemIds || []).map(String).includes(String(normalizedItem.id || normalizedItem._id)) &&
            o.reward?.rewardType === "FREE_ITEM"
        );

        triggeredOffers.forEach(offer => {
            const buyQty = offer.condition?.minQuantity || 1;
            const freeQty = offer.reward?.rewardQuantity || 1;
            const rewardItemIds = (offer.reward?.itemIds || (offer.reward?.specificItemId ? [offer.reward.specificItemId] : [])).map(String);
            const isSameItem = rewardItemIds.length === 0 || rewardItemIds.includes(String(normalizedItem.id || normalizedItem._id));

            if (!isSameItem && basePaidQty >= buyQty) {
                const freeItemId = rewardItemIds[0];
                const freeItem = menu.find(m => String(m.id || m._id) === String(freeItemId));
                if (freeItem) {
                    const numSets = Math.floor(basePaidQty / buyQty);
                    const totalFreeToAdd = numSets * freeQty;
                    setTimeout(() => {
                        addToCart(freeItem, totalFreeToAdd, null, []);
                        toast.success(`${offer.name} Applied: ${totalFreeToAdd} ${freeItem.name} added as a gift!`, { 
                            icon: '🎁',
                            duration: 3000
                        });
                    }, 100);
                }
            }
        });

        const extrasKey = extras
            .map((e) => `${e.name}-${e.quantity}`)
            .sort()
            .join("|");
        const variantKey = variant ? variant.name : "std";

        const updateOrderItems = (currentItems) => {
            let existingIndex = -1;
            for (let i = 0; i < currentItems.length; i++) {
                const item = currentItems[i];
                const itemId = String(item._id || item.id);
                const normalizedId = String(normalizedItem.id);
                
                if (itemId !== normalizedId) continue;
                
                const iExtraKey = (item.selectedExtras || [])
                    .map((e) => `${e.name}-${e.quantity}`)
                    .sort()
                    .join("|");
                const iVariantKey = item.selectedVariant ? item.selectedVariant.name : "std";
                
                if (iVariantKey === variantKey && iExtraKey === extrasKey) {
                    existingIndex = i;
                    break;
                }
            }

            const newItems = [...currentItems];
            if (existingIndex >= 0) {
                const existingItem = newItems[existingIndex];
                const currentPaidQty = existingItem.paidQuantity !== undefined ? existingItem.paidQuantity : existingItem.quantity;
                const newPaidQty = currentPaidQty + basePaidQty;
                
                const synced = syncItemBogoQuantity({
                    ...existingItem,
                    paidQuantity: parseFloat(newPaidQty.toFixed(3)),
                }, offers);

                if (synced.freeQuantity > (existingItem.freeQuantity || 0)) {
                    toast.success(`${synced.bogoOfferName || 'Offer'} Applied: ${synced.freeQuantity} free ${normalizedItem.name} in total`, { 
                        icon: '🎁',
                        duration: 3000
                    });
                }

                newItems[existingIndex] = synced;
            } else {
                const initialItem = {
                    ...normalizedItem,
                    paidQuantity: basePaidQty,
                    quantity: basePaidQty,
                    selectedVariant: variant,
                    selectedExtras: extras,
                    suggestion: "",
                    enteredUnit: enteredUnit,
                };
                const synced = syncItemBogoQuantity(initialItem, offers);
                if (synced.freeQuantity > 0) {
                    toast.success(`${synced.bogoOfferName || 'Offer'} Applied: Added ${synced.freeQuantity} extra free ${normalizedItem.name}`, { 
                        icon: '🎁',
                        duration: 3000
                    });
                }
                newItems.push(synced);
            }
            return newItems;
        };

        if (isTakeaway || !activeTableId) {
            // Fallback to takeaway if no table is selected in dining mode
            if (!isTakeaway && !activeTableId) {
                console.warn("No table selected in dining mode. Falling back to takeaway.");
                setIsTakeaway(true);
            }
            setTakeawayOrder((prev) => ({
                ...prev,
                items: updateOrderItems(prev.items),
                isSentToKOT: prev.isSentToKOT || false,
            }));
        } else {
            setTables((prev) =>
                prev.map((t) => {
                    const tableIdMatch = String(t.id) === String(activeTableId) || String(t._id) === String(activeTableId);
                    if (tableIdMatch) {
                        const currentOrder = t.order || { items: [], isSentToKOT: false };
                        return {
                            ...t,
                            status: "occupied",
                            order: withStaffTracking({
                                ...currentOrder,
                                items: updateOrderItems(currentOrder.items),
                                isSentToKOT: currentOrder.isSentToKOT || false,
                                _localDraftPending: true,
                                _localUpdatedAt: Date.now(),
                            }),
                        };
                    }
                    return t;
                })
            );
        }
    };

    const initiateAddItem = (menuItem, quantity = 1, preselectedVariant = null) => {
        const hasNewPortions = Array.isArray(menuItem.portionPricing) && menuItem.portionPricing.length > 0;
        const hasLegacyVariants = Array.isArray(menuItem.variants) && menuItem.variants.length > 0;
        const isWeightItem = menuItem.sellingType === "Weight";
        const hasExtras = Array.isArray(menuItem.availableExtras) && menuItem.availableExtras.length > 0;

        if (preselectedVariant && !hasExtras && !isWeightItem) {
            addToCart(menuItem, quantity, preselectedVariant, []);
            return;
        }

        if (hasNewPortions || hasLegacyVariants || isWeightItem || hasExtras) {
            setCustomizingItem(menuItem);
            if (preselectedVariant) {
                setCustomVariant(preselectedVariant);
                setCustomWeightInput(quantity);
            } else if (hasNewPortions) {
                const defPortion = menuItem.portionPricing.find(p => p.isDefault) || menuItem.portionPricing[0];
                setCustomVariant(defPortion);
                setCustomWeightInput(quantity);
            } else if (hasLegacyVariants) {
                const defVariant = menuItem.variants.find(v => v.isDefault) || menuItem.variants[0];
                setCustomVariant(defVariant);
                setCustomWeightInput(quantity);
            } else if (isWeightItem) {
                setCustomWeightInput(quantity > 0 ? String(quantity) : "1");
                setCustomWeightUnit("kg");
                setCustomVariant(null);
            } else {
                setCustomVariant(null);
                setCustomWeightInput(quantity);
            }
            setCustomExtras({});
            setIsCustomizationModalOpen(true);
        } else {
            addToCart(menuItem, quantity, null, []);
        }
    };

    const handleConfirmCustomization = () => {
        const extrasList = Object.keys(customExtras)
            .filter((name) => customExtras[name] > 0)
            .map((name) => {
                const extraDef = customizingItem.availableExtras.find((e) => e.name === name);
                return { ...extraDef, quantity: customExtras[name] };
            });

        let finalQuantity = typeof customWeightInput === "number" ? customWeightInput : parseFloat(customWeightInput);
        if (isNaN(finalQuantity) || finalQuantity <= 0) {
            toast.error("Please enter a valid weight greater than 0");
            return;
        }

        if (customizingItem.sellingType === "Weight" && customWeightUnit === "g") {
            finalQuantity = parseFloat((finalQuantity / 1000).toFixed(4));
        }

        addToCart(customizingItem, finalQuantity, customVariant, extrasList, customWeightUnit);
        setIsCustomizationModalOpen(false);
    };

    const updateItemQuantity = (itemIndex, delta, isExact = false) => {
        const updateList = (items) => {
            const item = items[itemIndex];
            if (!item) return items;
            const currentPaidQty = item.paidQuantity !== undefined ? item.paidQuantity : item.quantity;
            let step = delta;
            if (item.sellingType === "Weight" && !isExact && (delta === 1 || delta === -1)) {
                step = delta * 0.1;
            }
            let newPaidQty = isExact ? delta : currentPaidQty + step;
            if (newPaidQty <= 0.001) {
                return items.filter((_, idx) => idx !== itemIndex);
            }
            const newItems = [...items];
            const synced = syncItemBogoQuantity({
                ...item,
                paidQuantity: parseFloat(newPaidQty.toFixed(3)),
            }, offers);
            newItems[itemIndex] = synced;
            return newItems;
        };

        if (isTakeaway) {
            setTakeawayOrder((prev) => ({
                ...prev,
                items: updateList(prev.items),
                isSentToKOT: prev.isSentToKOT || false,
            }));
        } else {
            setTables((prev) =>
                prev.map((t) => {
                    if ((String(t.id) === String(activeTableId) || String(t._id) === String(activeTableId)) && t.order) {
                        const newItems = updateList(t.order.items);
                        return {
                            ...t,
                            status: newItems.length > 0 ? "occupied" : "available",
                            order: newItems.length > 0
                                ? withStaffTracking({ ...t.order, items: newItems, isSentToKOT: t.order?.isSentToKOT || false, _localDraftPending: true, _localUpdatedAt: Date.now() })
                                : (t.order?.orderId ? { orderId: t.order.orderId, items: [], _localDraftPending: true, _localUpdatedAt: Date.now() } : null),
                        };
                    }
                    return t;
                })
            );
        }
    };

    const handleUpdateOrderItem = (itemIndex, updatedData, originalIndices = null) => {
        const updateList = (items = []) => {
            const list = [...items];
            if (itemIndex < 0 || itemIndex >= list.length) return list;
            const target = list[itemIndex];
            if (!target) return list;

            const basePrice = Number(updatedData.price) >= 0 ? Number(updatedData.price) : (target.price || 0);
            const qty = Number(updatedData.quantity) > 0 ? Number(updatedData.quantity) : (target.quantity || 1);

            const updated = {
                ...target,
                quantity: qty,
                paidQuantity: qty,
                price: basePrice,
                sellingPrice: basePrice,
                pricePerUnit: basePrice,
                pricing: target.pricing ? { ...target.pricing, sellingPrice: basePrice } : { sellingPrice: basePrice },
                selectedVariant: updatedData.selectedVariant !== undefined ? updatedData.selectedVariant : target.selectedVariant,
                itemDiscount: updatedData.itemDiscount !== undefined ? updatedData.itemDiscount : target.itemDiscount,
                itemDiscountType: updatedData.itemDiscountType || target.itemDiscountType || 'percent',
                suggestion: updatedData.suggestion !== undefined ? updatedData.suggestion : (target.suggestion || ''),
                selectedUnit: updatedData.selectedUnit || target.selectedUnit,
                enteredUnit: updatedData.enteredUnit !== undefined ? updatedData.enteredUnit : target.enteredUnit,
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

            if (Array.isArray(originalIndices) && originalIndices.length > 1) {
                const indicesToRemove = new Set(originalIndices.filter(i => i !== itemIndex));
                const filtered = list.filter((_, idx) => !indicesToRemove.has(idx));
                const newTargetIdx = filtered.findIndex((item, idx) => idx === itemIndex || (item.id === target.id && item._id === target._id));
                if (newTargetIdx !== -1) {
                    filtered[newTargetIdx] = synced;
                } else {
                    filtered[itemIndex] = synced;
                }
                return filtered;
            }

            list[itemIndex] = synced;
            return list;
        };

        if (isTakeaway || !activeTableId) {
            setTakeawayOrder((prev) => ({
                ...prev,
                items: updateList(prev?.items || []),
                isSentToKOT: prev?.isSentToKOT || false,
            }));
        } else {
            setTables((prev) =>
                prev.map((t) => {
                    if ((String(t.id) === String(activeTableId) || String(t._id) === String(activeTableId)) && t.order) {
                        const newItems = updateList(t.order.items || []);
                        return {
                            ...t,
                            status: newItems.length > 0 ? "occupied" : "available",
                            order: withStaffTracking({
                                ...t.order,
                                items: newItems,
                                isSentToKOT: t.order?.isSentToKOT || false,
                                _localDraftPending: true,
                            }),
                        };
                    }
                    return t;
                })
            );
        }
    };

    const removeItemFromCart = (itemIndex) => {
        const removeList = (items) => items.filter((_, idx) => idx !== itemIndex);

        if (isTakeaway) {
            setTakeawayOrder((prev) => ({
                ...prev,
                items: removeList(prev.items),
                isSentToKOT: prev.isSentToKOT || false,
            }));
        } else {
            setTables((prev) =>
                prev.map((t) => {
                    if ((String(t.id) === String(activeTableId) || String(t._id) === String(activeTableId)) && t.order) {
                        const newItems = removeList(t.order.items);
                        return {
                            ...t,
                            status: newItems.length > 0 ? "occupied" : "available",
                            order: newItems.length > 0
                                ? withStaffTracking({ ...t.order, items: newItems, isSentToKOT: t.order?.isSentToKOT || false, _localDraftPending: true, _localUpdatedAt: Date.now() })
                                : (t.order?.orderId ? { orderId: t.order.orderId, items: [], _localDraftPending: true, _localUpdatedAt: Date.now() } : null),
                        };
                    }
                    return t;
                })
            );
        }
    };

    const updateItemUnit = (itemIndex, selectedUnit) => {
        const updateList = (items) => {
            const item = items[itemIndex];
            if (!item) return items;
            const newItems = [...items];
            newItems[itemIndex] = {
                ...item,
                selectedUnit,
            };
            return newItems;
        };

        if (isTakeaway) {
            setTakeawayOrder((prev) => ({
                ...prev,
                items: updateList(prev.items),
                isSentToKOT: prev.isSentToKOT || false,
            }));
        } else {
            setTables((prev) =>
                prev.map((t) => {
                    if ((String(t.id) === String(activeTableId) || String(t._id) === String(activeTableId)) && t.order) {
                        const newItems = updateList(t.order.items);
                        return {
                            ...t,
                            order: withStaffTracking({ ...t.order, items: newItems, isSentToKOT: t.order?.isSentToKOT || false, _localDraftPending: true }),
                        };
                    }
                    return t;
                })
            );
        }
    };

    const updateItemDiscount = (itemIndex, itemDiscount, itemDiscountType) => {
        let val = itemDiscount;
        if (itemDiscount !== "" && itemDiscount !== null && itemDiscount !== undefined) {
            const parsed = parseFloat(itemDiscount);
            if (!isNaN(parsed)) {
                val = Math.max(0, parsed);
                const type = itemDiscountType !== undefined ? itemDiscountType : 'percent';
                if (type === 'percent' && val > 100) {
                    val = 100;
                }
            }
        }
        const updateList = (items) => {
            const item = items[itemIndex];
            if (!item) return items;
            const targetType = itemDiscountType !== undefined ? itemDiscountType : (item.itemDiscountType || 'percent');
            let finalVal = val;
            if (typeof finalVal === 'number' && targetType === 'percent' && finalVal > 100) {
                finalVal = 100;
            }
            const newItems = [...items];
            newItems[itemIndex] = {
                ...item,
                itemDiscount: finalVal,
                itemDiscountType: targetType,
            };
            return newItems;
        };

        if (isTakeaway) {
            setTakeawayOrder((prev) => ({
                ...prev,
                items: updateList(prev.items),
                isSentToKOT: prev.isSentToKOT || false,
            }));
        } else {
            setTables((prev) =>
                prev.map((t) => {
                    if ((String(t.id) === String(activeTableId) || String(t._id) === String(activeTableId)) && t.order) {
                        const newItems = updateList(t.order.items);
                        return {
                            ...t,
                            order: withStaffTracking({ ...t.order, items: newItems, isSentToKOT: t.order?.isSentToKOT || false, _localDraftPending: true }),
                        };
                    }
                    return t;
                })
            );
        }
    };

    const updateItemPrice = (itemIndex, newPrice) => {
        let val = parseFloat(newPrice);
        if (isNaN(val) || val < 0) val = 0;
        
        const updateList = (items) => {
            const item = items[itemIndex];
            if (!item) return items;
            const newItems = [...items];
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
            newItems[itemIndex] = updatedItem;
            return newItems;
        };

        if (isTakeaway) {
            setTakeawayOrder((prev) => ({
                ...prev,
                items: updateList(prev.items),
                isSentToKOT: prev.isSentToKOT || false,
            }));
        } else {
            setTables((prev) =>
                prev.map((t) => {
                    if ((String(t.id) === String(activeTableId) || String(t._id) === String(activeTableId)) && t.order) {
                        const newItems = updateList(t.order.items);
                        return {
                            ...t,
                            order: withStaffTracking({ ...t.order, items: newItems, isSentToKOT: t.order?.isSentToKOT || false, _localDraftPending: true }),
                        };
                    }
                    return t;
                })
            );
        }
    };

    const isSubmittingKOTRef = useRef(false);
    const lastKOTTimestampRef = useRef(0);

    const handleSendToKOT = async () => {
        if (isSubmittingKOT || isSubmittingKOTRef.current) return;
        const nowTs = Date.now();
        if (nowTs - lastKOTTimestampRef.current < 600) return;
        isSubmittingKOTRef.current = true;
        lastKOTTimestampRef.current = nowTs;
        const table = !isTakeaway
            ? tables.find((t) => String(t.id) === String(activeTableId) || String(t._id) === String(activeTableId))
            : null;
        const currentOrder = isTakeaway
            ? takeawayOrder
            : table?.order || { items: [] };
        const orderItems = currentOrder.items || [];

        if (orderItems.length === 0) {
            isSubmittingKOTRef.current = false;
            return;
        }

        setIsSubmittingKOT(true);
        try {
            const activeDiscount = (isTakeaway ? takeawayBillDiscount : billDiscount) || { type: 'flat', value: 0 };
            const billDetails = calculateBillDetails(
                orderItems,
                activeDiscount,
                settings?.defaultTaxPercent || 0,
                true, // autoRound
                isTakeaway ? exchangeCredit : 0,
                branchStateCode,
                null,
                loyaltyDiscount?.amount || 0
            );

            const payloadItems = orderItems.map(item => {
                const itemTaxPercent = (item.taxPercent !== undefined && item.taxPercent !== null) 
                    ? Number(item.taxPercent) 
                    : (settings?.defaultTaxPercent || 0);
                return {
                    itemId: item.id || item._id,
                    itemName: item.name,
                    price: item.selectedVariant ? item.selectedVariant.price : (item.price || item.sellingPrice),
                    quantity: item.quantity,
                    totalAmount: calculateItemTotal(item),
                    variantId: item.selectedVariant ? (item.selectedVariant._id || item.selectedVariant.id) : null,
                    portionName: item.selectedVariant ? item.selectedVariant.name : null,
                    quantityFactor: item.selectedVariant ? (item.selectedVariant.quantityFactor || 1) : 1,
                    notes: item.suggestion,
                    taxPercent: itemTaxPercent,
                    isExclusiveTax: resolveIsExclusiveTax(item),
                    taxAmount: ((calculateItemTotal(item) * itemTaxPercent) / 100),
                    selectedUnit: item.selectedUnit || "PRIMARY",
                    conversionFactor: item.conversionFactor || 1
                };
            });

            // 1) Create or Update backend Order
            let existingOrderId = currentOrder.orderId || (!isTakeaway && activeTableId ? tableDraftOrderIdsRef.current.get(String(activeTableId)) : null);
            const orderPayload = {
                shopId: currentShopId,
                branchId: getResolvedBranchId(),
                businessType: businessType || "RESTAURANT",
                orderType: activeOrderType,
                customerId: null,
                tableId: !isTakeaway ? table?._id || table?.id : null,
                items: payloadItems,
                ...buildOrderTotalsFromBill(billDetails),
                exchangeCredit: exchangeCredit,
                originalOrderId: originalOrderId,
                isExchange: isExchange,
                returnedItems: returnedItems,
                createdBy: currentUser._id,
                managedBy: currentUser._id || currentUser.id,
                notes: "Additional items added via KOT"
            };

            if (existingOrderId) {
                await orderService.updateOrder(existingOrderId, orderPayload);
            } else {
                const order = await orderService.createOrder(orderPayload);
                existingOrderId = order._id;
            }
            if (existingOrderId && !isTakeaway && activeTableId) {
                tableDraftOrderIdsRef.current.set(String(activeTableId), existingOrderId);
            }

            // 2) Create KOT only for new items or increased quantities
            const kitchenItems = orderItems
                .map(item => {
                    const previouslySent = item.sentQuantity || 0;
                    const diff = item.quantity - previouslySent;
                    if (diff > 0) {
                        return {
                            itemId: item.id || item._id,
                            itemName: item.name,
                            quantity: diff,
                            notes: item.suggestion || "",
                            variant: item.selectedVariant?.name || ""
                        };
                    }
                    return null;
                })
                .filter(Boolean);

            if (kitchenItems.length > 0) {
                await api.post('/kitchen/kots', {
                    shopId: currentShopId,
                    branchId: getResolvedBranchId(),
                    orderId: existingOrderId,
                    tableId: !isTakeaway ? table?._id || table?.id : null,
                    items: kitchenItems.map(k => ({
                        itemId: k.itemId,
                        itemName: k.itemName,
                        quantity: k.quantity,
                        notes: k.notes,
                        variant: k.variant,
                    })),
                    isAddon: Boolean(currentOrder.isSentToKOT),
                });
                window.dispatchEvent(new Event("kds-updated"));
            }

            // 3) Update local state with sentQuantity and orderId
            const updatedItems = orderItems.map(item => ({
                ...item,
                sentQuantity: item.quantity
            }));

            if (isTakeaway) {
                setTakeawayOrder({
                    ...takeawayOrder,
                    items: updatedItems,
                    orderId: existingOrderId,
                    isSentToKOT: true,
                    kotSentAt: nowTs,
                    kotStatus: "preparing",
                });
            } else {
                setTables((prev) =>
                    prev.map((t) => {
                        if (String(t._id || t.id) === String(activeTableId)) {
                            return {
                                ...t,
                                startTime: t.startTime ? t.startTime : nowTs,
                                order: withStaffTracking({
                                    ...(t.order || {}),
                                    orderId: existingOrderId,
                                    isSentToKOT: true,
                                    kotSentAt: nowTs,
                                    kotStatus: "preparing",
                                    items: updatedItems,
                                }),
                            };
                        }
                        return t;
                    })
                );
                if (typeof refreshData === 'function') {
                    refreshData();
                }
            }

            // Print KOT (only the newly sent/incremental items)
            if (kitchenItems.length > 0) {
                const catName = table?.diningCategoryId?.name || (typeof table?.diningCategoryId === 'string' && categories?.find(c => String(c._id || c.id) === String(table.diningCategoryId))?.name);
                const tableLabel = isTakeaway ? "Takeaway" : `${table?.name || "Table"}${catName ? ` (${catName})` : ""}`;
                const orderLabel = table?.order?.orderNumber ? `Order #${table.order.orderNumber}` : "";

                printKot({
                    meta: {
                        orderLabel,
                        tableLabel: tableLabel ? `Table: ${tableLabel}` : "",
                        printedAt: new Date().toLocaleString(),
                    },
                    items: kitchenItems.map((k) => ({
                        itemId: k.itemId,
                        name: k.itemName,
                        qty: k.quantity,
                        notes: k.notes,
                        variant: k.variant,
                    })),
                    staffName: currentUser?.name || "",
                    branchId: getResolvedBranchId(),
                });
            }
        } catch (error) {
            console.error("Failed to send KOT / create order:", error);
            toast.error("Failed to send KOT. Please try again.");
        } finally {
            setIsSubmittingKOT(false);
            isSubmittingKOTRef.current = false;
        }
    };

    const handleFinalizePayment = async (method, billDetails, paidAmount = null, directCustName = "", directCustPhone = "", payments = []) => {
        if (draftSyncTimeoutRef.current) {
            clearTimeout(draftSyncTimeoutRef.current);
            draftSyncTimeoutRef.current = null;
        }
        if (tableDraftSyncTimeoutRef.current) {
            clearTimeout(tableDraftSyncTimeoutRef.current);
            tableDraftSyncTimeoutRef.current = null;
        }
        const now = Date.now();
        const table = !isTakeaway ? tables.find(t => String(t.id) === String(activeTableId) || String(t._id) === String(activeTableId)) : null;
        const orderItems = isTakeaway ? takeawayOrder.items : table?.order?.items || [];
        
        // Use total from payments array if available, otherwise fallback to paidAmount or finalTotal
        const finalPaidAmount = payments.length > 0 
            ? payments.reduce((acc, p) => acc + Number(p.amount || 0), 0)
            : (paidAmount !== null ? paidAmount : billDetails.finalTotal);
            
        const finalCustName = directCustName || takeawayCustName || "";
        const finalCustPhone = directCustPhone || takeawayCustPhone || "";

        const saleRecord = {
            id: now,
            amount: billDetails.finalTotal,
            paidAmount: finalPaidAmount,
            ...billDetails,
            taxAmount: billDetails.taxAmount || orderItems.reduce((sum, item) => {
                const itemTaxPercent = (item.taxPercent !== undefined && item.taxPercent !== null) 
                    ? Number(item.taxPercent) 
                    : (settings?.defaultTaxPercent || 0);
                return sum + ((calculateItemTotal(item) * itemTaxPercent) / 100);
            }, 0),
            couponUsed: billDiscount.type !== "flat" || billDiscount.value > 0 ? "COUPON" : null,
            date: new Date().toISOString().split("T")[0],
            method: payments.length > 1 ? "COMBINED" : method,
            timestamp: now,
            tableName: !isTakeaway ? table?.name : "Takeaway",
            waiterName: currentUser?.name || "Staff",
            itemCount: orderItems.length,
            items: orderItems.map(item => {
                const itemTaxPercent = (item.taxPercent !== undefined && item.taxPercent !== null) 
                    ? Number(item.taxPercent) 
                    : (settings?.defaultTaxPercent || 0);
                return {
                    ...item,
                    taxPercent: itemTaxPercent,
                    taxAmount: ((calculateItemTotal(item) * itemTaxPercent) / 100),
                    selectedUnit: item.selectedUnit || "PRIMARY",
                    conversionFactor: item.conversionFactor || 1
                };
            }),
            payments: payments // Store payment breakdown in history too
        };

        try {
            const currentOrder = isTakeaway ? takeawayOrder : table?.order || { items: [] };
            let paymentStatus = 'PAID';
            if (finalPaidAmount === 0) paymentStatus = 'PENDING';
            else if (finalPaidAmount < billDetails.finalTotal) paymentStatus = 'PARTIAL';

            let currentOrderId = currentOrder.orderId || (!isTakeaway && activeTableId ? tableDraftOrderIdsRef.current.get(String(activeTableId)) : null);

            const orderPayload = {
                shopId: currentShopId,
                branchId: getResolvedBranchId(),
                businessType: businessType || "RESTAURANT",
                orderType: activeOrderType,
                customerId: billDetails.customerId || selectedCustomer?._id || activeOrderCustomerId || null,
                customerName: finalCustName,
                customerPhone: finalCustPhone,
                tableId: !isTakeaway ? table?._id || table?.id : null,
                items: buildOrderPayloadItems(orderItems),
                ...buildOrderTotalsFromBill(billDetails),
                exchangeCredit: exchangeCredit,
                originalOrderId: originalOrderId,
                isExchange: isExchange,
                returnedItems: returnedItems,
                totalPaid: finalPaidAmount,
                paymentStatus: paymentStatus,
                orderStatus: 'COMPLETED',
                createdBy: currentUser._id,
                servedBy: currentUser._id,
                managedBy: currentUser._id,
                notes: `Checkout completed via POS (${activeOrderType})`,
            };

            if (!currentOrderId) {
                const createdOrder = await orderService.createOrder(orderPayload);
                currentOrderId = createdOrder._id;
            } else {
                try {
                    await orderService.updateOrder(currentOrderId, orderPayload);
                } catch (updateErr) {
                    if (updateErr?.response?.status === 404 || /not found/i.test(updateErr?.message || '')) {
                        const createdOrder = await orderService.createOrder(orderPayload);
                        currentOrderId = createdOrder._id;
                    } else {
                        throw updateErr;
                    }
                }
            }

            // Always register the payment if the paid amount is greater than 0
            if (currentOrderId && finalPaidAmount >= 0) {
                await orderService.addPayment(currentOrderId, {
                    payments: payments.length > 0 ? payments : undefined, // Explicit array support
                    paymentMethod: method.toUpperCase(),
                    amount: finalPaidAmount,
                    customerName: finalCustName,
                    customerPhone: finalCustPhone
                });

                // createOrder already sets it to COMPLETED, but we update status just in case to ensure synchronization
                await orderService.updateStatus(currentOrderId, { status: 'COMPLETED' });
                playCoinDropSound();

                // Award / Redeem loyalty points if customer is linked
                const targetCustomerId = billDetails.customerId || selectedCustomer?._id || selectedCustomer?.id || activeOrderCustomerId || null;
                if (targetCustomerId && billDetails.finalTotal > 0) {
                    try {
                        const loyaltySettings = await loyaltyService.getSettings(currentShopId);
                        
                        if (loyaltySettings && loyaltySettings.isActive) {
                            // Check if loyalty points were used (discount applied)
                            const loyaltyDiscountAmount = billDetails.appliedLoyaltyDiscount?.amount || (billDiscount?.type === 'flat' ? billDiscount?.value : 0);
                            const pointsRedeemed = billDetails.appliedLoyaltyDiscount?.points || Math.round(loyaltyDiscountAmount / (loyaltySettings.redemptionValue || 1));
                            
                            if (pointsRedeemed > 0 && loyaltyDiscountAmount > 0) {
                                // Redeem the points
                                await loyaltyService.redeemPoints({
                                    customerId: targetCustomerId,
                                    shopId: currentShopId,
                                    orderId: currentOrderId,
                                    points: pointsRedeemed,
                                    amountRedeemed: loyaltyDiscountAmount
                                });
                            }
                            
                            // Calculate points earned (on amount after discount)
                            const pointsEarned = Math.floor(
                                (billDetails.finalTotal / loyaltySettings.conversionRate) * 
                                (loyaltySettings.pointsPerCurrency || 1)
                            );
                            
                            if (pointsEarned > 0) {
                                await loyaltyService.addPoints({
                                    customerId: targetCustomerId,
                                    shopId: currentShopId,
                                    orderId: currentOrderId,
                                    points: pointsEarned,
                                    amountSpent: billDetails.finalTotal,
                                    description: `Earned ${pointsEarned} points from purchase of ${formatCurrency(billDetails.finalTotal)}`
                                });
                                
                                // Show success message with points earned
                                toast.success(`Order completed! 🎉 Earned ${pointsEarned} loyalty points!`, {
                                    duration: 3000,
                                    icon: '🎁'
                                });
                            }
                        }
                    } catch (loyaltyErr) {
                        console.warn('Failed to process loyalty points:', loyaltyErr);
                        // Non-fatal - order still completes
                    }
                }

                // Mark all linked KOTs as COMPLETED on Dine-In checkout (table released) or when PREPAID_AUTO_SERVE_ON_PAYMENT is enabled
                if (!isTakeaway || settings?.PREPAID_AUTO_SERVE_ON_PAYMENT === true) {
                    try {
                        await api.post('/kitchen/kots/complete-by-order', {
                            orderId: currentOrderId,
                            servedBy: currentUser._id
                        });
                    } catch (kotErr) {
                        // Non-fatal — KOTs will still be cleaned up by the KDS or next fetch
                        console.warn('Failed to auto-complete KOTs on checkout:', kotErr.message);
                    }
                }
            }

            try {
                if (!isTakeaway && table) {
                    await tableService.updateTable(table._id || table.id, { status: "AVAILABLE" });
                }
            } catch (tErr) {
                console.warn("Table release call failed (might be already released by backend):", tErr);
            }

            setSalesHistory((prev) => [...prev, saleRecord]);
            if (isTakeaway) {
                // Close the completed tab and prune any other empty tabs (collapses to Tab 1 if none have items)
                closeTab(activeTabId, null, true, true);
            } else {
                if (activeTableId) {
                    tableDraftOrderIdsRef.current.delete(String(activeTableId));
                }
                setTables((prev) =>
                    prev.map((t) => {
                        const tid = t._id || t.id;
                        const aid = activeTableId;
                        if (String(tid) === String(aid)) {
                            return { ...t, status: "available", order: null, startTime: null, isParent: false, childTables: [] };
                        }
                        if (String(t.parentTableId) === String(aid)) {
                            return { ...t, status: "available", parentTableId: null, startTime: null };
                        }
                        return t;
                    })
                );
            }
            setIsPaymentModalOpen(false);
            resetBillingState();
            resetExchange();
            setTakeawayCustName("");
            setTakeawayCustPhone("");
            setOrderSearch("");
            
            if (!isTakeaway) {
                setView("tables");
                setActiveTableId(null);
            } else {
                setView("order");
            }
            
            // Show success toast only if loyalty points weren't awarded (no customer selected)
            if (!selectedCustomer?._id) {
                toast.success("Order completed successfully!");
            }

            return {
                success: true,
                orderId: currentOrderId,
                _id: currentOrderId,
                paymentStatus,
                paidAmount: finalPaidAmount,
                totalAmount: billDetails.finalTotal,
                paymentMethod: method,
                payments
            };
        } catch (err) {
            console.error("Failed to finalize order / payment:", err);
            setSalesHistory((prev) => [...prev, saleRecord]);
            throw err;
        }
    };

    const openNoteModal = (index, currentText) => {
        setNoteModal({ isOpen: true, idx: index, text: currentText || "" });
    };

    const handleSaveNote = () => {
        if (noteModal.idx !== null) {
            const updateList = (items) => {
                const newItems = [...items];
                newItems[noteModal.idx] = { ...newItems[noteModal.idx], suggestion: noteModal.text };
                return newItems;
            };
            if (isTakeaway) {
                setTakeawayOrder((prev) => ({ ...prev, items: updateList(prev.items) }));
            } else {
                setTables((prev) =>
                    prev.map((t) =>
                        (String(t.id) === String(activeTableId) || String(t._id) === String(activeTableId)) && t.order
                            ? { ...t, order: { ...t.order, items: updateList(t.order.items) } }
                            : t
                    )
                );
            }
        }
        setNoteModal({ isOpen: false, idx: null, text: "" });
    };

    if (location.pathname.startsWith("/menu/")) {
        return (
            <Routes>
                <Route path="/menu/:shopId" element={<PublicMenu />} />
                <Route path="*" element={<Navigate to="/menu/invalid" replace />} />
            </Routes>
        );
    }

    if (!isAuthenticated) {
        return (
            <Routes>
                <Route path="/" element={<LandingPage />} />
                <Route path="/landing2" element={<LandingPage2 />} />
                <Route path="/login" element={
                    <Login
                        shopName={settings.shopName}
                        rolesList={rolesList}
                        staffList={staffList}
                        onSetBusinessType={setBusinessType}
                        onSetBusinessSubtype={setBusinessSubtype}
                        onSetEnabledModules={setEnabledModules}
                    />
                } />
                <Route path="/register" element={
                    <RegisterShop
                        onBack={() => navigate('/login')}
                        onRegisterSuccess={() => {
                            navigate('/login');
                            alert('Shop Registered Successfully! Please login.');
                        }}
                    />
                } />
                <Route path="/forgot-password" element={<ForgotPassword />} />
                <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
        );
    }

    return (
        <div className={`w-full h-screen ${theme.pageBg} overflow-hidden font-sans`}>
            {/* Receipt Print Area */}
            <style>{`
                @media print {
                  @page { size: 80mm auto; margin: 0mm; }
                  body * { visibility: hidden; }
                  #receipt-print-area, #receipt-print-area * { visibility: visible; }
                  #receipt-print-area { position: absolute; left: 0; top: 0; width: 100%; }
                }
            `}</style>
            <div
                id="receipt-print-area"
                className="hidden print:block p-4 font-mono text-xs w-[80mm] mx-auto bg-white"
            >
                <div className="text-center mb-4">
                    <h1 className="text-lg font-bold">{settings.shopName}</h1>
                    <p>Ph: {currentUser?.phone}</p>
                    <p>{new Date().toLocaleString()}</p>
                </div>
                <div className="text-center">Receipt Printing Enabled</div>
            </div>

            <TextProvider>
                <TutorialProvider>
                    <TutorialOverlay />
                    <Layout
                        view={view}
                    setView={setView}
                    currentUser={currentUser}
                    handleLogout={handleLogout}
                    businessType={businessType}
                    businessSubtype={businessSubtype}
                    enabledModules={enabledModules}
                    onBusinessTypeChange={(type, subtype, modules) => {
                        setBusinessType(type);
                        setBusinessSubtype(subtype);
                        const newModules = {};
                        Object.keys(modules).forEach(key => {
                            newModules[key] = modules[key] === true;
                        });
                        setEnabledModules({ ...newModules });
                    }}
                    isTakeaway={isTakeaway}
                    takeawayOrder={takeawayOrder}
                    setIsTakeaway={setIsTakeaway}
                    setTakeawayOrder={setTakeawayOrder}
                    setOrderSearch={setOrderSearch}
                    pendingOnlineOrdersCount={pendingOnlineOrdersCount}
                    sessionInfo={sessionInfo}
                    isOnlineOrderingEnabled={isOnlineOrderingEnabled}
                    setIsOnlineOrderingEnabled={setIsOnlineOrderingEnabled}
                    shopName={settings.shopName}
                    onSwitchShop={handleSwitchShopAction}
                >
                    <AppRoutes
                        view={view}
                        isTakeaway={isTakeaway}
                        activeTableId={activeTableId}
                        tables={tables}
                        categories={categories}
                        diningLoading={diningLoading}
                        takeawayOrder={takeawayOrder}
                        reservations={reservations}
                        currentUser={currentUser}
                        getTableDuration={getTableDuration}
                        formatCurrency={formatCurrency}
                        calculateTotal={calculateTotal}
                        calculateItemTotal={calculateItemTotal}
                        calculateBillDetails={calculateBillDetails}
                        offers={offers}
                        handlePrintReceipt={handlePrintReceipt}
                        handleSendToKOT={handleSendToKOT}
                        isSubmittingKOT={isSubmittingKOT}
                        businessTypeData={businessTypeData}
                        handleFinalizePayment={handleFinalizePayment}
                        setIsPaymentModalOpen={setIsPaymentModalOpen}
                        setBillingStage={setBillingStage}
                        initiateAddItem={initiateAddItem}
                        updateItemQuantity={updateItemQuantity}
                        removeItemFromCart={removeItemFromCart}
                        updateItemUnit={updateItemUnit}
                        updateItemDiscount={updateItemDiscount}
                        updateItemPrice={updateItemPrice}
                        onUpdateOrderItem={handleUpdateOrderItem}
                        setTables={setTables}
                        openNoteModal={openNoteModal}
                        takeawayCustName={takeawayCustName}
                        setTakeawayCustName={setTakeawayCustName}
                        takeawayCustPhone={takeawayCustPhone}
                        setTakeawayCustPhone={setTakeawayCustPhone}
                        orderSearch={orderSearch}
                        setOrderSearch={setOrderSearch}
                        setIsTakeaway={setIsTakeaway}
                        setTakeawayOrder={setTakeawayOrder}
                        setView={setView}
                        settings={settings}
                        hasPermission={hasPermission}
                        hasPermissionFor={hasPermissionFor}
                        setActiveTableId={setActiveTableId}
                        setReservations={setReservations}
                        handleCheckInReservation={handleCheckInReservation}
                        onlineOrders={onlineOrders}
                        setOnlineOrders={setOnlineOrders}
                        onlineOrderTab={onlineOrderTab}
                        setOnlineOrderTab={setOnlineOrderTab}
                        pendingOnlineOrdersCount={pendingOnlineOrdersCount}
                        handleAcceptOnlineOrder={handleAcceptOnlineOrder}
                        handleRejectOnlineOrder={handleRejectOnlineOrder}
                        handleCompleteOnlineKOT={handleCompleteOnlineKOT}
                        setPreviewOrder={setPreviewOrder}
                        handleCompleteKOT={handleCompleteKOT}
                        currentTime={currentTime}
                        menu={menu}
                        setMenu={setMenu}
                        inventoryItems={inventoryItems}
                        setInventoryItems={setInventoryItems}
                        salesHistory={salesHistory}
                        staffList={staffList}
                        authLogs={authLogs}
                        rolesList={rolesList}
                        setRolesList={setRolesList}
                        setStaffList={setStaffList}
                        setSettings={setSettings}
                        organization={organization}
                        setOrganization={setOrganization}
                        branches={branches}
                        setBranches={setBranches}
                        joinTables={joinTables}
                        refreshData={refreshData}
                    />
                </Layout>
            </TutorialProvider>
        </TextProvider>

            {/* Modals */}
            <CustomizationModal
                isOpen={isCustomizationModalOpen}
                onClose={() => setIsCustomizationModalOpen(false)}
                item={customizingItem}
                onConfirm={handleConfirmCustomization}
                customVariant={customVariant}
                setCustomVariant={setCustomVariant}
                customWeightInput={customWeightInput}
                setCustomWeightInput={setCustomWeightInput}
                customWeightUnit={customWeightUnit}
                setCustomWeightUnit={setCustomWeightUnit}
                customExtras={customExtras}
                setCustomExtras={setCustomExtras}
            />

            <NoteModal
                isOpen={noteModal.isOpen}
                onClose={() => setNoteModal({ isOpen: false, idx: null, text: "" })}
                noteData={noteModal}
                onSave={handleSaveNote}
                onDataChange={(text) => setNoteModal({ ...noteModal, text })}
            />

            <PaymentModal
                isOpen={isPaymentModalOpen}
                onClose={() => setIsPaymentModalOpen(false)}
                isTakeaway={isTakeaway}
                activeTableId={activeTableId}
                tableName={activeTable ? activeTable.name : ""}
                orderItems={activeOrderItems}
                settings={settings}
                onFinalizePayment={handleFinalizePayment}
                onPrintBill={handlePrintReceipt}
                hasPermission={hasPermission}
                hasPermissionFor={hasPermissionFor}
                custName={takeawayCustName}
                setCustName={setTakeawayCustName}
                custPhone={takeawayCustPhone}
                setCustPhone={setTakeawayCustPhone}
                existingCustomerId={activeOrderCustomerId}
                exchangeCredit={exchangeCredit}
                originalOrderId={originalOrderId}
                loyaltyDiscount={loyaltyDiscount}
                billDiscount={isTakeaway ? takeawayBillDiscount : billDiscount}
                selectedCustomer={selectedCustomer}
                updateItemQuantity={updateItemQuantity}
                removeItemFromCart={removeItemFromCart}
                calculateItemTotal={calculateItemTotal}
                calculateBillDetails={calculateBillDetails}
                formatCurrency={formatCurrency}
            />

            <ExpenseModal
                isOpen={isExpenseModalOpen}
                onClose={() => setIsExpenseModalOpen(false)}
                onSave={(title, amount) => {
                    addExpense({
                        id: Date.now(),
                        title,
                        amount: parseFloat(amount),
                        date: new Date().toISOString().split("T")[0],
                        category: "General",
                    });
                }}
            />

            <FullOrderSummaryModal
                isOpen={isFullOrderSummaryOpen}
                onClose={() => setIsFullOrderSummaryOpen(false)}
                isTakeaway={isTakeaway}
                activeTableId={activeTableId}
                tableName={activeTable ? activeTable.name : ""}
                orderItems={activeOrderItems}
                calculateItemTotal={calculateItemTotal}
                calculateBillDetails={calculateBillDetails}
                settings={settings}
                calculateTotal={calculateTotal}
                onPrint={handlePrintReceipt}
            />

            {SHOW_MULTI_SHOP_MODAL && (
                <MultipleShopsModal 
                    isOpen={isMultipleShopsModalOpen}
                    onClose={handleIgnoreShopsAlert}
                    onSwitch={handleSwitchShopAction}
                    shops={currentUser?.shops || []}
                    currentShopName={organization?.businessName}
                />
            )}

            <SubscriptionNoticeModal
                isOpen={isSubscriptionModalOpen}
                onClose={handleCloseSubscriptionNotice}
                user={currentUser}
                isOwner={currentUser?.isOwner}
                title={
                    organization?.subscriptionMethod === 'trial_run'
                        ? 'Trial run access required'
                        : (organization?.subscriptionStatus === 'pending_payment' || organization?.subscriptionStatus === 'pending')
                            ? 'Subscription Request Pending Approval'
                            : undefined
                }
                message={
                    organization?.subscriptionMethod === 'trial_run'
                        ? (
                            organization?.trialRunStatus === 'pending'
                                ? 'Your trial run request is pending super admin approval. You can continue viewing lists, but write actions stay blocked.'
                                : 'Trial run is not approved yet. Request trial run access from Organization.'
                        )
                        : (organization?.subscriptionStatus === 'pending_payment' || organization?.subscriptionStatus === 'pending')
                            ? 'Your plan subscription request is pending super admin approval. Once accepted by super admin, full access will be enabled.'
                            : undefined
                }
                showSubscribeButton={
                    organization?.subscriptionMethod !== 'trial_run' &&
                    organization?.subscriptionStatus !== 'pending_payment' &&
                    organization?.subscriptionStatus !== 'pending'
                }
                elevateForProfile={showProfileCompletionOverlay}
                onSubscribe={() => {
                    setIsSubscriptionModalOpen(false);
                    setView('organization');
                }}
            />
            <SubscriptionNoticeModal
                isOpen={!isSuperAdmin && !isSubscribed && !!subscriptionRequiredMessage}
                onClose={() => setSubscriptionRequiredMessage(null)}
                user={currentUser}
                isOwner={currentUser?.isOwner}
                title="Subscription required"
                message={subscriptionRequiredMessage}
                elevateForProfile={showProfileCompletionOverlay}
                onSubscribe={() => {
                    setSubscriptionRequiredMessage(null);
                    setView('organization');
                    navigate(ROUTE_KEY_TO_PATH.ORGANIZATION || '/organization');
                }}
            />
            {showProfileCompletionOverlay && (
                <div
                    className="fixed right-4 bottom-4 z-[70] select-none cursor-grab active:cursor-grabbing"
                    style={{
                        transform: `translate(${profileOffset.x}px, ${profileOffset.y}px)`,
                        transition: isDraggingProfile ? 'none' : 'transform 0.1s ease-out'
                    }}
                    onMouseDown={handleMouseDownProfile}
                    onTouchStart={handleTouchStartProfile}
                >
                    <button
                        type="button"
                        onClick={handleProfileCircleClick}
                        className={`w-14 h-14 rounded-full shadow-2xl border flex items-center justify-center transition-all hover:scale-105 ${theme.cardBg} ${theme.inputBorder}`}
                        title="Profile/Subscription Alert"
                    >
                        <AlertTriangle size={20} className="text-amber-500" />
                        <span className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-red-500 text-white text-[11px] font-black flex items-center justify-center">
                            !
                        </span>
                    </button>

                    {isProfileHintExpanded && (
                        <div
                            className="popover-content absolute right-0 bottom-16 w-[320px] sm:w-[360px]"
                        >
                            <div className={`relative rounded-2xl shadow-2xl border p-4 ${theme.cardBg} ${theme.inputBorder}`}>
                                <div className="flex items-start gap-3">
                                    <div className="p-2 rounded-xl bg-amber-100 text-amber-700">
                                        <AlertTriangle size={18} />
                                    </div>
                                    <div className="flex-1">
                                        <p className={`text-sm font-bold leading-5 ${theme.textPrimary}`}>Profile not completed</p>
                                        <p className={`text-xs mt-1 leading-5 ${theme.textSecondary}`}>
                                            Setup completion is {uiProfileCompletion || 0}%. Finish profile details to unlock full onboarding.
                                        </p>
                                        <button
                                            onClick={handleCompleteSetupNavigation}
                                            className={`mt-3 px-3 py-2 rounded-lg text-xs font-bold whitespace-nowrap ${theme.buttonBg} ${theme.buttonText}`}
                                        >
                                            Complete Setup
                                        </button>
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setIsProfileHintExpanded(false)}
                                    className={`absolute top-4 right-4 p-1 rounded-lg ${theme.textMuted} hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors`}
                                >
                                    <X size={16} />
                                </button>
                            </div>
                        </div>
                    )}
                </div>
            )}

            {globalLoading && (
                <ThemeLoader 
                    fullScreen={true} 
                    message={loadingMessage} 
                />
            )}
        </div>
    );
};

export default AppContent;
