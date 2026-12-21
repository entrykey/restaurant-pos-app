import React, { useMemo, useState, useEffect } from "react";
import {
    Utensils,
    Globe,
    MonitorPlay,
    CalendarCheck,
    Package,
    TrendingUp,
    Settings,
    UserCog,
    LogOut,
    X,
    ShoppingBag,
    Building2,
    Truck,
    Wrench,
    ShoppingCart,
    Briefcase,
    ChevronRight,
    ChevronLeft,
    ChevronDown,
    Store,
    Tag,
    CreditCard,
    Grid3X3,
    LayoutDashboard,
    Users,
    UserCheck,
    UserPlus,
    Boxes,
    Zap,
    ClipboardList,
    Wallet,
    RotateCcw,
    Receipt,
    Coins,
    Calculator,
    QrCode,
} from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { ROUTE_ACCESS, ROUTE_KEYS_ORDER, getFirstAllowedPath } from "../constants/routeAccess";
import { getModuleList } from "../config/businessTypes";
import { usePermission } from "../auth/usePermission";
import { useTheme } from "../context/ThemeContext";
import { useAuth } from "../context/AuthContext";
import { useApp } from "../context/AppContext";
import { api, orderService } from "../services/api";
import {
    computeUserHasActiveSubscription,
    getSubscriptionPlanLabel,
    isSubscriptionPaymentPending,
    isSubscriptionTrial,
} from "../utils/subscriptionStatus";
import { useTakeaway } from "../pages/Takeaway/TakeawayContext";
import { useDining } from "../pages/DiningHall/DiningContext";
import { kdsService } from "../pages/KDS/KDSService";

const canAccessRoute = (can, canModule, routeKey) => {
    const r = ROUTE_ACCESS[routeKey];
    if (!r) return true; // No permission required (e.g. SUPPLIERS)
    if (r.action != null && r.action !== undefined) return can(r.module, r.action);
    return canModule(r.module);
};

const Sidebar = ({
    view,
    setView,
    handleLogout,
    isTakeaway,
    takeawayOrder,
    setIsTakeaway,
    setTakeawayOrder,
    setOrderSearch,
    pendingOnlineOrdersCount,
    mobileOpen = false,
    onMobileClose = () => { },
    enabledModules = {},
    businessType,
    businessSubtype,
    isExpanded,
    setIsExpanded,
}) => {
    const navigate = useNavigate();
    const location = useLocation();
    const { can, canModule } = usePermission();
    const { theme } = useTheme();
    const { user } = useAuth();
    const { organization, activeBranchId, branches } = useApp();
    const { setTableId, activateSaleTab } = useTakeaway();
    const diningCtx = useDining();
    const qrAlertTablesCount = diningCtx?.qrAlertTablesCount || 0;
    const [activeKotsCount, setActiveKotsCount] = useState(0);
    const [newQrOrdersCount, setNewQrOrdersCount] = useState(0);
    const [isSelfServiceExpanded, setIsSelfServiceExpanded] = useState(true);
    const [isSalesExpanded, setIsSalesExpanded] = useState(true);
    const [isPurchasesExpanded, setIsPurchasesExpanded] = useState(true);
    const closeMobile = () => onMobileClose?.();

    // Close all subitems when sidebar is collapsed
    useEffect(() => {
        if (!isExpanded) {
            setIsSelfServiceExpanded(false);
            setIsSalesExpanded(false);
            setIsPurchasesExpanded(false);
        }
    }, [isExpanded]);

    const isSuperAdminUser = Boolean(user?.isSuperAdmin || user?.role === "superadmin" || user?.role?.name === "superadmin");

    const effectiveBranchId = useMemo(() => {
        if (activeBranchId && Array.isArray(branches) && branches.length > 0) {
            const valid = branches.some((b) => String(b._id || b.id) === String(activeBranchId));
            if (valid) return activeBranchId;
        }
        return user?.branchId || branches?.[0]?._id || branches?.[0]?.id || "";
    }, [activeBranchId, branches, user?.branchId]);

    const canViewQrOrdersBadge = Boolean(
        user &&
        !isSuperAdminUser &&
        enabledModules?.DINING_ORDERS !== false &&
        canAccessRoute(can, canModule, "DINING_ORDERS")
    );

    useEffect(() => {
        if (!canViewQrOrdersBadge) {
            setNewQrOrdersCount(0);
            return;
        }
        let cancelled = false;
        const loadNewQrOrders = async () => {
            try {
                const res = await orderService.getOrders({
                    orderSource: "QR_MENU",
                    generalQrOnly: true,
                    orderStatus: "OPEN",
                    branchId: effectiveBranchId || undefined,
                    limit: 1,
                });
                if (cancelled) return;
                const count = res?.pagination?.total ?? (Array.isArray(res?.data) ? res.data.length : 0);
                setNewQrOrdersCount(Number(count) || 0);
            } catch {
                // Non-fatal: keep previous badge count on transient errors
            }
        };
        loadNewQrOrders();
        const interval = setInterval(loadNewQrOrders, 10000);
        const onQrOrdersUpdated = () => loadNewQrOrders();
        window.addEventListener("qr-orders-updated", onQrOrdersUpdated);
        return () => {
            cancelled = true;
            clearInterval(interval);
            window.removeEventListener("qr-orders-updated", onQrOrdersUpdated);
        };
    }, [canViewQrOrdersBadge, effectiveBranchId]);

    const canViewKdsBadge = Boolean(
        user &&
        !isSuperAdminUser &&
        enabledModules?.KDS !== false &&
        canAccessRoute(can, canModule, "KDS")
    );

    useEffect(() => {
        if (!canViewKdsBadge || !effectiveBranchId) {
            setActiveKotsCount(0);
            return;
        }
        let cancelled = false;
        const loadActiveKots = async () => {
            try {
                const kots = await kdsService.getKOTs(effectiveBranchId, "active");
                if (cancelled) return;
                const count = (Array.isArray(kots) ? kots : []).filter((k) => {
                    const kotStatus = String(k?.status || "").toUpperCase();
                    const orderStatus = String(k?.orderId?.orderStatus || "").toUpperCase();
                    return !["SERVED", "COMPLETED", "CANCELLED"].includes(kotStatus) &&
                        !["COMPLETED", "CANCELLED"].includes(orderStatus);
                }).length;
                setActiveKotsCount(count);
            } catch {
                // Non-fatal: keep previous badge count on transient errors
            }
        };
        loadActiveKots();
        const interval = setInterval(loadActiveKots, 10000);
        const onKdsUpdated = () => loadActiveKots();
        window.addEventListener("kds-updated", onKdsUpdated);
        return () => {
            cancelled = true;
            clearInterval(interval);
            window.removeEventListener("kds-updated", onKdsUpdated);
        };
    }, [canViewKdsBadge, effectiveBranchId]);

    const getLogoSrc = () => {
        if (isSuperAdminUser || !organization?.logoUrl) return null;
        if (organization.logoUrl.startsWith("http")) return organization.logoUrl;
        try {
            const baseURL = api.defaults.baseURL || "";
            const host = baseURL.replace(/\/api\/?$/, "");
            return `${host}${organization.logoUrl}`;
        } catch (e) {
            return organization.logoUrl;
        }
    };

    const sidebarTitle = isSuperAdminUser ? "FilePe Admin" : (organization?.businessName || "Shop");
    const shopInitial = isSuperAdminUser ? "F" : (organization?.businessName ? organization.businessName.charAt(0).toUpperCase() : "S");

    const hasActiveSubscription = computeUserHasActiveSubscription(user, organization);
    const paymentPending = isSubscriptionPaymentPending(organization);
    const isTrialSubscription = hasActiveSubscription && !paymentPending && isSubscriptionTrial(user, organization);
    const planBadgeLabel = getSubscriptionPlanLabel(user, organization);
    const subscriptionEndRaw = organization?.subscriptionEndDate || user?.subscription?.endDate;

    const getShopPrefix = () => {
        const segs = String(location.pathname || "/").split("/").filter(Boolean);
        const first = segs[0];
        const ROOTS = new Set([
            "dashboard",
            "dininghall",
            "dining-orders",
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
            "login",
            "profile",
            "salesreturn",
            "purchasereturn",
        ]);
        if (first && !ROOTS.has(first)) {
            return `/${first}`;
        }
        const isSuperAdmin = user?.isSuperAdmin || user?.role === "superadmin" || user?.role?.name === "superadmin";
        if (isSuperAdmin) return "";

        const currentShopId = user?.shop_id || user?.shopId;
        const shops = Array.isArray(user?.shops) ? user.shops : [];
        const matched = shops.find((s) => String(s?._id || s?.id || s?.shopId || "") === String(currentShopId || ""));
        const raw = matched?.name || matched?.shopName || organization?.businessName;
        if (raw) {
            const slug = String(raw).trim().toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
            if (slug && !ROOTS.has(slug)) return `/${slug}`;
        }
        return "";
    };

    const goDashboard = () => {
        const prefix = getShopPrefix();
        const hasDashboard = canModule('DASHBOARD');
        const targetPath = hasDashboard ? '/dashboard' : getFirstAllowedPath(can, canModule);
        navigate(`${prefix}${targetPath}`);
        closeMobile();
    };

    // Navigate with the shop prefix included (avoids the double-redirect race condition)
    const goTo = (path) => {
        const prefix = getShopPrefix();
        navigate(`${prefix}${path}`);
        closeMobile();
    };

    // Modules to show: from business type intersected with user permissions; if no business list, use allowed-by-permission only
    const moduleList = useMemo(() => {
        // 1. Determine baseline allowed modules
        let result = ROUTE_KEYS_ORDER.filter((key) => canAccessRoute(can, canModule, key));

        // 2. Consolidate TAKEAWAY and DIRECT_SALE: if both allowed, only show TAKEAWAY
        if (result.includes('TAKEAWAY') && result.includes('DIRECT_SALE')) {
            result = result.filter(k => k !== 'DIRECT_SALE');
        }

        // 3. Prefer Parties over Suppliers when user has PARTIES permission
        if (result.includes('SUPPLIERS') && result.includes('PARTIES')) {
            result = result.filter(k => k !== 'SUPPLIERS');
        }

        // --- NEW: Grouping Logic ---
        const selfServiceKeys = ['MYATTENDANCE', 'MYLEAVES', 'MYSALARY'];
        const activeSelfService = result.filter(k => selfServiceKeys.includes(k));

        if (result.length > 5 && activeSelfService.length > 1) {
            // Replace the first occurrence of any self-service item with 'SELF_SERVICE'
            // and remove the others.
            let grouped = false;
            const newResult = [];
            for (const key of result) {
                if (selfServiceKeys.includes(key)) {
                    if (!grouped) {
                        newResult.push('SELF_SERVICE');
                        grouped = true;
                    }
                } else {
                    newResult.push(key);
                }
            }
            result = newResult;
        }

        // --- NEW: Sales Grouping Logic ---
        const salesKeys = ['SALE_MARKING', 'SALES_HISTORY', 'SALES_RETURN', 'PAY_IN'];
        const activeSalesArr = result.filter(k => salesKeys.includes(k));

        if (result.length > 5 && activeSalesArr.length > 1) {
            let grouped = false;
            const newResult = [];
            for (const key of result) {
                if (salesKeys.includes(key)) {
                    if (!grouped) {
                        newResult.push('SALES');
                        grouped = true;
                    }
                } else {
                    newResult.push(key);
                }
            }
            result = newResult;
        }

        // --- NEW: Purchases Grouping Logic ---
        const purchasesKeys = ['PURCHASES', 'PURCHASE_RETURN', 'PAY_OUT'];
        const activePurchasesArr = result.filter(k => purchasesKeys.includes(k));

        if (activePurchasesArr.length > 1) {
            let grouped = false;
            const newResult = [];
            for (const key of result) {
                if (purchasesKeys.includes(key)) {
                    if (!grouped) {
                        newResult.push('PURCHASES_GROUP');
                        grouped = true;
                    }
                } else {
                    newResult.push(key);
                }
            }
            result = newResult;
        }

        return result;
    }, [businessType, businessSubtype, enabledModules, can, canModule, user]);

    const checkActive = (v, ...matches) => matches.some(m => String(v).toLowerCase() === String(m).toLowerCase());

    const MODULE_CONFIG = {
        DASHBOARD: {
            icon: LayoutDashboard, label: "Dashboard", shortLabel: "Dashboard",
            onClick: () => { setView("dashboard"); goDashboard(); },
            isActive: checkActive(view, "dashboard", "owner-dashboard")
        },
        DINING: {
            icon: Utensils, label: "Dining Hall", shortLabel: "Dining",
            onClick: () => { setView("tables"); setIsTakeaway(false); goTo("/dininghall"); },
            isActive: checkActive(view, "DINING", "tables") || (checkActive(view, "order") && !isTakeaway),
            badge: qrAlertTablesCount > 0 ? qrAlertTablesCount : undefined,
        },
        DINING_ORDERS: {
            icon: QrCode, label: "QR Orders", shortLabel: "QR Orders",
            onClick: () => { setView("dining-orders"); goTo("/dining-orders"); },
            isActive: checkActive(view, "dining-orders", "DINING_ORDERS"),
            badge: newQrOrdersCount > 0 ? newQrOrdersCount : undefined,
        },
        TAKEAWAY: {
            icon: ShoppingBag, label: "Takeaway", shortLabel: "Takeaway",
            onClick: () => {
                setTableId(null);
                activateSaleTab("TAKEAWAY");
                setView("order");
                setOrderSearch("");
                goTo("/takeaway");
            },
            isActive: checkActive(view, "TAKEAWAY", "order") && isTakeaway && takeawayOrder?.orderType === 'TAKEAWAY'
        },
        DIRECT_SALE: {
            icon: ShoppingCart, label: "Direct Sale", shortLabel: "Direct",
            onClick: () => {
                setTableId(null);
                activateSaleTab("DIRECT_SALE");
                setView("order");
                setOrderSearch("");
                goTo("/takeaway");
            },
            isActive: checkActive(view, "DIRECT_SALE", "TAKEAWAY", "order") && isTakeaway && takeawayOrder?.orderType === 'DIRECT_SALE'
        },
        WHOLESALE: {
            icon: Store, label: "Wholesale", shortLabel: "Wholesale",
            onClick: () => {
                setTableId(null);
                setView("order");
                setIsTakeaway(true);
                setTakeawayOrder((prev) => ({ ...prev, orderType: "WHOLESALE", items: prev?.items || [] }));
                setOrderSearch("");
                goTo("/wholesale");
            },
            isActive: checkActive(view, "WHOLESALE", "order") && isTakeaway && takeawayOrder?.orderType === 'WHOLESALE'
        },
        ONLINE_ORDERS: {
            icon: Globe, label: "Online Orders", shortLabel: "Online",
            badge: pendingOnlineOrdersCount,
            onClick: () => { setView("online-orders"); goTo("/online-orders"); },
            isActive: checkActive(view, "online-orders", "ONLINE_ORDERS")
        },
        DELIVERY_MANAGEMENT: {
            icon: Truck, label: "Delivery Management", shortLabel: "Delivery",
            onClick: () => { setView("delivery-management"); goTo("/delivery-management"); },
            isActive: checkActive(view, "delivery-management", "DELIVERY_MANAGEMENT") || location.pathname.includes("/delivery-management")
        },
        DELIVERY_SETTLEMENT: {
            icon: Wallet, label: "Delivery Settlement", shortLabel: "Settlement",
            onClick: () => { setView("delivery-settlement"); goTo("/delivery-settlement"); },
            isActive: checkActive(view, "delivery-settlement", "DELIVERY_SETTLEMENT") || location.pathname.includes("/delivery-settlement")
        },
        KDS: {
            icon: MonitorPlay, label: "Kitchen Display (KDS)", shortLabel: "Kitchen",
            onClick: () => { setView("kds"); goTo("/kds"); },
            isActive: checkActive(view, "kds", "KDS"),
            badge: activeKotsCount > 0 ? activeKotsCount : undefined,
        },
        RESERVATIONS: {
            icon: CalendarCheck, label: "Reservations", shortLabel: "Reservations",
            onClick: () => { setView("reservations"); goTo("/reservations"); },
            isActive: checkActive(view, "reservations", "RESERVATIONS")
        },
        INVENTORY: {
            icon: Boxes, label: "Stock Items", shortLabel: "Stock",
            onClick: () => { setView("inventory"); goTo("/inventory"); },
            isActive: checkActive(view, "inventory", "INVENTORY")
        },
        OPERATING_EXPENSES: {
            icon: Calculator, label: "Operating Expenses", shortLabel: "Expenses",
            onClick: () => { setView("operating-expenses"); goTo("/dashboard/operating-expenses"); },
            isActive: checkActive(view, "operating-expenses", "OPERATING_EXPENSES") || location.pathname.includes("/dashboard/operating-expenses") || location.pathname.includes("/operating-expenses")
        },
        SALE_MARKING: {
            icon: CalendarCheck, label: "Sale Marking", shortLabel: "Marking",
            onClick: () => { setView("sale-marking"); goTo("/sale-marking"); },
            isActive: checkActive(view, "sale-marking", "SALE_MARKING")
        },
        SALES_HISTORY: {
            icon: ShoppingBag, label: "Sales Invoice", shortLabel: "Sales Inv.",
            onClick: () => { setView("sales-history"); goTo("/sales-history"); },
            isActive: checkActive(view, "sales-history", "SALES_HISTORY")
        },
        SALES_RETURN: {
            icon: RotateCcw, label: "Sales Returns", shortLabel: "Returns",
            onClick: () => { setView("salesreturn"); goTo("/salesreturn"); },
            isActive: checkActive(view, "salesreturn", "SALES_RETURN") || location.pathname.includes("/salesreturn")
        },
        PAY_IN: {
            icon: Wallet, label: "Pay In", shortLabel: "Pay In",
            onClick: () => { setView("pay-in"); goTo("/dashboard/pay-in"); },
            isActive: checkActive(view, "pay-in", "PAY_IN") || location.pathname.includes("/dashboard/pay-in") || location.pathname.includes("/pay-in")
        },
        PAY_OUT: {
            icon: Truck, label: "Pay Out", shortLabel: "Pay Out",
            onClick: () => { setView("pay-out"); goTo("/dashboard/pay-out"); },
            isActive: checkActive(view, "pay-out", "PAY_OUT") || location.pathname.includes("/dashboard/pay-out") || location.pathname.includes("/pay-out")
        },
        REPORTS: {
            icon: TrendingUp, label: "Reports", shortLabel: "Reports",
            onClick: () => { setView("reports"); goTo("/reports"); },
            isActive: checkActive(view, "reports", "REPORTS")
        },
        OFFERS: {
            icon: Tag, label: "Offers", shortLabel: "Offers",
            onClick: () => { setView("offers"); goTo("/offers"); },
            isActive: checkActive(view, "offers", "OFFERS")
        },
        SETTINGS: {
            icon: Settings, label: "Settings", shortLabel: "Settings",
            onClick: () => { setView("settings"); goTo("/settings"); },
            isActive: checkActive(view, "settings", "SETTINGS")
        },
        STAFF: {
            icon: UserCog, label: "Staff", shortLabel: "Staff",
            onClick: () => { setView("staff"); goTo("/staff"); },
            isActive: checkActive(view, "staff", "STAFF")
        },
        MYATTENDANCE: {
            icon: CalendarCheck, label: "My Attendance", shortLabel: "Attendance",
            onClick: () => { setView("my-attendance"); goTo("/my-attendance"); },
            isActive: checkActive(view, "my-attendance", "MYATTENDANCE")
        },
        MYLEAVES: {
            icon: ClipboardList, label: "My Leaves", shortLabel: "Leaves",
            onClick: () => { setView("my-leaves"); goTo("/my-leaves"); },
            isActive: checkActive(view, "my-leaves", "MYLEAVES")
        },
        MYSALARY: {
            icon: Wallet, label: "My Salary", shortLabel: "Salary",
            onClick: () => { setView("my-salary"); goTo("/my-salary"); },
            isActive: checkActive(view, "my-salary", "MYSALARY")
        },
        ORGANIZATION: {
            icon: Building2, label: "Organization", shortLabel: "Org",
            onClick: () => { setView("organization"); goTo("/organization"); },
            isActive: checkActive(view, "organization", "ORGANIZATION")
        },
        SUPPLIERS: {
            icon: Truck, label: "Suppliers", shortLabel: "Suppliers",
            onClick: () => { setView("suppliers"); goTo("/suppliers"); },
            isActive: checkActive(view, "suppliers", "SUPPLIERS")
        },
        PARTIES: {
            icon: Users, label: "Parties", shortLabel: "Parties",
            onClick: () => { setView("parties"); goTo("/parties"); },
            isActive: checkActive(view, "parties", "PARTIES")
        },
        SERVICE: {
            icon: Wrench, label: "Service & Repairs", shortLabel: "Service",
            onClick: () => { setView("service"); goTo("/service"); },
            isActive: checkActive(view, "service", "SERVICE")
        },
        PURCHASES: {
            icon: ShoppingCart, label: "Purchase Invoice", shortLabel: "Pur. Inv.",
            onClick: () => { setView("purchases"); goTo("/purchases"); },
            isActive: checkActive(view, "purchases", "PURCHASES")
        },
        PURCHASE_RETURN: {
            icon: RotateCcw, label: "Purchase Returns", shortLabel: "Pur. Return",
            onClick: () => { setView("purchasereturn"); goTo("/purchasereturn"); },
            isActive: checkActive(view, "purchasereturn", "PURCHASE_RETURN") || location.pathname.includes("/purchasereturn")
        },
        BUSINESS_TYPES: {
            icon: Briefcase, label: "Business Types", shortLabel: "Biz Types",
            onClick: () => { setView("business-types"); goTo("/business-types"); },
            isActive: checkActive(view, "business-types", "BUSINESS_TYPES")
        },
        SHOP_MANAGEMENT: {
            icon: Store, label: "Shop Management", shortLabel: "Shops",
            onClick: () => { setView("shop-management"); goTo("/shop-management"); },
            isActive: checkActive(view, "shop-management", "SHOP_MANAGEMENT")
        },
        PLAN_MANAGEMENT: {
            icon: Zap, label: "Plan Management", shortLabel: "Plans",
            onClick: () => { setView("plan-management"); goTo("/plan-management"); },
            isActive: checkActive(view, "plan-management", "PLAN_MANAGEMENT")
        },
        CLIENT_MANAGEMENT: {
            icon: UserPlus, label: "Client Management", shortLabel: "Clients",
            onClick: () => { setView("client-management"); goTo("/client-management"); },
            isActive: checkActive(view, "client-management", "CLIENT_MANAGEMENT")
        },
        SUBSCRIPTION_MANAGEMENT: {
            icon: CreditCard, label: "Subscriptions", shortLabel: "Subscriptions",
            onClick: () => { setView("subscription-management"); goTo("/subscription-management"); },
            isActive: checkActive(view, "subscription-management", "SUBSCRIPTION_MANAGEMENT")
        },
        TABLE_MANAGEMENT: {
            icon: Grid3X3, label: "Table Management", shortLabel: "Tables",
            onClick: () => { setView("table-management"); goTo("/table-management"); },
            isActive: checkActive(view, "table-management", "TABLE_MANAGEMENT")
        },
        SELF_SERVICE: {
            icon: Briefcase, label: "Self Service", shortLabel: "Self Serv.",
            isGroup: true,
            children: ['MYATTENDANCE', 'MYLEAVES', 'MYSALARY'].filter(k => canAccessRoute(can, canModule, k))
        },
        SALES: {
            icon: Coins, label: "Sales", shortLabel: "Sales",
            isGroup: true,
            children: ['SALE_MARKING', 'SALES_HISTORY', 'SALES_RETURN', 'PAY_IN'].filter(k => canAccessRoute(can, canModule, k))
        },
        PURCHASES_GROUP: {
            icon: ShoppingCart, label: "Purchases", shortLabel: "Purchases",
            isGroup: true,
            children: ['PURCHASES', 'PURCHASE_RETURN', 'PAY_OUT'].filter(k => canAccessRoute(can, canModule, k))
        }
    };

    const renderNavButton = (config, key) => {
        if (!config) return null;
        if (config.isGroup) {
            const isAnyChildActive = config.children.some(childKey => MODULE_CONFIG[childKey]?.isActive);
            const isSelfService = key === 'SELF_SERVICE';
            const isSales = key === 'SALES';
            const isPurchases = key === 'PURCHASES_GROUP';
            const isOpen = isSelfService ? isSelfServiceExpanded : (isSales ? isSalesExpanded : (isPurchases ? isPurchasesExpanded : false));
            const toggle = () => {
                if (!isExpanded) {
                    setIsExpanded(true);
                }
                if (isSelfService) {
                    setIsSelfServiceExpanded(!isSelfServiceExpanded);
                } else if (isSales) {
                    setIsSalesExpanded(!isSalesExpanded);
                } else if (isPurchases) {
                    setIsPurchasesExpanded(!isPurchasesExpanded);
                }
            };

            return (
                <div key={key} className="w-full flex flex-col mb-2">
                    <div className={`relative flex w-full ${isExpanded ? 'px-4' : 'px-2 md:px-0 md:justify-center'}`}>
                        {isAnyChildActive && (
                            <span className="absolute left-1 top-1/2 -translate-y-1/2 w-1.5 h-7 bg-indigo-400 dark:bg-indigo-300 rounded-r-full shadow-[0_0_12px_rgba(129,140,248,0.9)] z-10" />
                        )}
                        <button
                            onClick={config.isGroup ? toggle : config.onClick}
                            data-tour={`sidebar-${key.toLowerCase()}`}
                            className={`transition-all duration-300 ease-out flex items-center w-full ${isExpanded
                                ? 'p-3 md:p-3.5 gap-3.5 justify-start rounded-xl md:rounded-2xl'
                                : 'py-2 px-1 justify-center gap-0.5 flex-col rounded-2xl w-16 h-16 md:w-16 md:h-16 mx-auto'
                                } ${isAnyChildActive
                                    ? `bg-indigo-600/25 dark:bg-indigo-500/20 text-indigo-300 dark:text-indigo-200 border border-indigo-500/30 shadow-lg shadow-indigo-500/10 font-bold`
                                    : `${theme.sidebarItemHoverBg} hover:scale-105 hover:shadow-md`
                                }`}
                            title={!isExpanded ? config.label : undefined}
                        >
                            <config.icon className={`shrink-0 transition-transform ${isExpanded ? 'w-6 h-6' : 'w-5.5 h-5.5'} ${isAnyChildActive ? 'scale-110 drop-shadow-md text-indigo-400 dark:text-indigo-300' : ''}`} />
                            {isExpanded ? (
                                <div className="flex-1 flex items-center justify-between overflow-hidden transition-all duration-300 min-w-0 opacity-100">
                                    <span className="font-bold text-sm whitespace-nowrap truncate">{config.label}</span>
                                    {config.isGroup && (isOpen ? <ChevronDown size={14} className="shrink-0 ml-1" /> : <ChevronRight size={14} className="shrink-0 ml-1" />)}
                                </div>
                            ) : (
                                <span className="font-bold text-[9.5px] leading-[11px] tracking-tight text-center max-w-[58px] truncate px-0.5">{config.shortLabel || config.label}</span>
                            )}
                        </button>
                    </div>
                    {isOpen && (
                        <div className="mt-1.5 flex flex-col items-stretch space-y-1">
                            {config.children.map(childKey => {
                                const childConfig = MODULE_CONFIG[childKey];
                                if (!childConfig) return null;
                                const { icon: ChildIcon, label, onClick, isActive } = childConfig;
                                return (
                                    <button
                                        key={childKey}
                                        onClick={onClick}
                                        data-tour={`sidebar-${childKey.toLowerCase()}`}
                                        className={`relative mx-4 md:mx-6 px-3.5 py-2.5 rounded-xl transition-all duration-200 flex items-center gap-3 ${isActive ? `${theme.sidebarItemActiveBg} shadow-md scale-[1.02]` : `${theme.sidebarItemHoverBg} opacity-80 hover:opacity-100`}`}
                                    >
                                        {isActive && (
                                            <span className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-5 bg-white rounded-r-full shadow-sm" />
                                        )}
                                        <ChildIcon size={16} className={`shrink-0 ${isActive ? 'drop-shadow-sm' : ''}`} />
                                        <span className="font-bold text-xs">{label}</span>
                                    </button>
                                );
                            })}
                        </div>
                    )}
                </div>
            );
        }

        const { icon: Icon, label, shortLabel, onClick, isActive, badge } = config;

        let customItemStyle = '';
        let indicatorColor = 'bg-orange-400 dark:bg-orange-300';

        if (key === 'DIRECT_SALE') {
            indicatorColor = 'bg-orange-400 dark:bg-orange-300';
            customItemStyle = isActive
                ? 'bg-gradient-to-r from-orange-500 via-orange-600 to-amber-600 text-white font-black border border-orange-300/60 shadow-xl shadow-orange-500/30 scale-[1.04]'
                : 'bg-orange-950/50 text-orange-200 border border-orange-500/35 hover:bg-orange-900/70 hover:border-orange-400 hover:text-white shadow-sm';
        } else if (key === 'TAKEAWAY') {
            indicatorColor = 'bg-amber-400 dark:bg-amber-300';
            customItemStyle = isActive
                ? 'bg-gradient-to-r from-amber-500 via-orange-500 to-orange-600 text-white font-black border border-amber-300/60 shadow-xl shadow-amber-500/30 scale-[1.04]'
                : 'bg-orange-950/40 text-amber-200 border border-amber-500/35 hover:bg-orange-900/60 hover:border-amber-400 hover:text-white shadow-sm';
        } else if (key === 'WHOLESALE') {
            indicatorColor = 'bg-orange-400 dark:bg-orange-300';
            customItemStyle = isActive
                ? 'bg-gradient-to-r from-orange-600 via-amber-600 to-orange-700 text-white font-black border border-orange-300/60 shadow-xl shadow-orange-600/30 scale-[1.04]'
                : 'bg-orange-950/45 text-orange-200 border border-orange-500/35 hover:bg-orange-900/60 hover:border-orange-400 hover:text-white shadow-sm';
        } else {
            customItemStyle = isActive
                ? `${theme.sidebarItemActiveBg} scale-[1.03] transition-all`
                : `${theme.sidebarItemHoverBg} hover:scale-105 hover:shadow-md`;
        }

        return (
            <div key={key} className={`relative flex w-full mb-2 ${isExpanded ? 'px-4' : 'px-2 md:px-0 md:justify-center'}`}>
                {isActive && (
                    <span className={`absolute left-1 top-1/2 -translate-y-1/2 w-1.5 h-7 ${indicatorColor} rounded-r-full shadow-[0_0_12px_rgba(249,115,22,0.9)] z-10`} />
                )}
                <button
                    onClick={onClick}
                    data-tour={`sidebar-${key.toLowerCase()}`}
                    className={`transition-all duration-300 ease-out flex items-center w-full ${isExpanded
                        ? 'p-3 md:p-3.5 gap-3.5 justify-start rounded-xl md:rounded-2xl'
                        : 'py-2 px-1 justify-center gap-0.5 flex-col rounded-2xl w-16 h-16 md:w-16 md:h-16 mx-auto'
                        } ${customItemStyle}`}
                    title={!isExpanded ? label : undefined}
                >
                    <Icon className={`shrink-0 transition-transform ${isExpanded ? 'w-6 h-6' : 'w-5.5 h-5.5'} ${isActive ? 'scale-110 drop-shadow-md text-white' : ''}`} />
                    <span className={`font-bold transition-all duration-300 ${isExpanded ? 'text-sm whitespace-nowrap overflow-hidden text-ellipsis flex-1 min-w-0 opacity-100' : 'text-[9.5px] leading-[11px] tracking-tight text-center max-w-[58px] truncate px-0.5'}`}>
                        {isExpanded ? label : (shortLabel || label)}
                    </span>
                </button>
                {badge > 0 && (
                    <span className={`absolute z-20 ${isExpanded ? 'top-3 right-5' : 'top-1 right-2.5 md:top-1 md:right-2.5'} min-w-[20px] h-5 px-1 bg-red-600 rounded-full text-white text-[10px] flex items-center justify-center font-black shadow-md border-2 ${theme.sidebarBg.replace('bg-', 'border-')}`}>
                        {badge}
                    </span>
                )}
            </div>
        );
    };


    return (
        <>
            {/* Mobile backdrop */}
            <div
                className={`md:hidden fixed inset-0 bg-black/40 z-40 transition-opacity ${mobileOpen ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
                    }`}
                onClick={closeMobile}
            />

            <div
                className={`
                    fixed top-0 left-0
                    h-screen h-[100dvh] max-h-[100dvh]
                    w-64
                    ${theme.sidebarBg} ${theme.sidebarText}
                    flex flex-col
                    py-4
                    shadow-2xl
                    z-50
                    transition-all duration-300
                    ${mobileOpen ? "translate-x-0" : "-translate-x-full"}
                    md:translate-x-0
                    ${isExpanded ? 'md:w-64 md:items-stretch' : 'md:w-24 md:items-center'}
                `}
            >
                {/* Desktop Toggle Button */}
                <button
                    onClick={() => setIsExpanded(!isExpanded)}
                    className={`hidden md:flex absolute -right-3 top-8 ${theme.sidebarLogoBg} ${theme.sidebarLogoText} rounded-full p-1 shadow-md z-50 hover:opacity-80 transition-colors border-2 border-white dark:border-gray-900`}
                >
                    {isExpanded ? <ChevronLeft size={16} /> : <ChevronRight size={16} />}
                </button>

                {/* Mobile header (close + logo) */}
                <div className="md:hidden w-full px-4 flex items-center justify-between mb-6 shrink-0">
                    <div className="flex items-center gap-3">
                        {getLogoSrc() ? (
                            <img
                                src={getLogoSrc()}
                                alt={organization?.businessName || "Logo"}
                                className="w-10 h-10 rounded-2xl object-cover shadow-md"
                            />
                        ) : (
                            <div className={`w-10 h-10 rounded-2xl flex items-center justify-center font-black text-2xl ${theme.sidebarLogoBg} ${theme.sidebarLogoText}`}>
                                {shopInitial}
                            </div>
                        )}
                        <span className={`font-black tracking-tight text-lg ${theme.sidebarText} truncate max-w-[140px]`}>
                            {sidebarTitle}
                        </span>
                    </div>
                    <button
                        type="button"
                        className={`inline-flex items-center justify-center w-10 h-10 rounded-xl ${theme.sidebarItemHoverBg}`}
                        onClick={closeMobile}
                        aria-label="Close menu"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {/* Desktop logo */}
                <div
                    onClick={() => { setView("dashboard"); goDashboard(); }}
                    className={`hidden md:flex items-center cursor-pointer hover:opacity-80 transition-all active:scale-95 shrink-0 ${isExpanded ? 'justify-start px-8 gap-4' : 'justify-center'} w-full mb-8`}
                >
                    {getLogoSrc() ? (
                        <img
                            src={getLogoSrc()}
                            alt={organization?.businessName || "Logo"}
                            className="shrink-0 w-12 h-12 rounded-2xl object-cover shadow-lg shadow-indigo-600/10"
                        />
                    ) : (
                        <div className={`shrink-0 w-12 h-12 rounded-2xl flex items-center justify-center font-black text-2xl ${theme.sidebarLogoBg} ${theme.sidebarLogoText} shadow-lg shadow-indigo-600/10`}>
                            {shopInitial}
                        </div>
                    )}
                    <span className={`font-black tracking-tight text-xl overflow-hidden transition-all duration-300 whitespace-nowrap ${isExpanded ? 'max-w-[150px] opacity-100' : 'max-w-0 opacity-0'}`}>
                        {sidebarTitle}
                    </span>
                </div>

                {/* Scrollable Container for Buttons, Subscription, and Logout */}
                <div className="flex-1 min-h-0 w-full overflow-y-auto overflow-x-hidden custom-scrollbar flex flex-col items-center pb-8">
                    <div className="w-full flex flex-col items-center shrink-0">
                        {moduleList.map(moduleKey => renderNavButton(MODULE_CONFIG[moduleKey], moduleKey))}
                    </div>

                    {/* Subscription Status Block */}
                    {!user?.isSuperAdmin && (user?.shopId || user?.shop_id) && (
                        <div className={`mt-4 w-full px-4 mb-4 transition-all duration-300 shrink-0 ${isExpanded ? 'opacity-100 h-auto' : 'block opacity-100 h-auto md:opacity-0 md:h-0 md:overflow-hidden'}`}>

                            <div className={`p-4 rounded-3xl border ${paymentPending
                                ? 'border-amber-500/30 bg-amber-500/5'
                                : isTrialSubscription
                                    ? 'border-amber-500/30 bg-amber-500/5'
                                    : hasActiveSubscription
                                        ? 'border-emerald-500/30 bg-emerald-500/5'
                                        : 'border-red-500/30 bg-red-500/5'
                                }`}>
                                <div className="flex items-center gap-2 mb-2">
                                    <CreditCard size={14} className={
                                        paymentPending || isTrialSubscription
                                            ? 'text-amber-500'
                                            : hasActiveSubscription
                                                ? 'text-emerald-500'
                                                : 'text-red-500'
                                    } />
                                    <span className={`text-[10px] font-black uppercase tracking-widest ${paymentPending || isTrialSubscription
                                        ? 'text-amber-500'
                                        : hasActiveSubscription
                                            ? 'text-emerald-600'
                                            : 'text-red-600'
                                        }`}>
                                        {paymentPending
                                            ? 'PAYMENT PENDING'
                                            : isTrialSubscription
                                                ? `FREE TRIAL`
                                                : hasActiveSubscription
                                                    ? `${planBadgeLabel} PLAN`
                                                    : 'NO ACTIVE PLAN'}
                                    </span>
                                </div>

                                {/* Subscription Actions */}
                                {!hasActiveSubscription && !paymentPending ? (
                                    user?.isOwner ? (
                                        <button
                                            onClick={() => { setView('organization'); goTo('/organization'); }}
                                            className="w-full py-2 bg-red-500 hover:bg-red-600 text-white rounded-xl text-[10px] font-black transition-all shadow-lg shadow-red-500/20"
                                        >
                                            SUBSCRIBE NOW
                                        </button>
                                    ) : (
                                        <div className="text-[9px] font-bold text-red-500/70 leading-tight">
                                            Please contact owner to renew the plan.
                                        </div>
                                    )
                                ) : paymentPending ? (
                                    <div className="text-[9px] font-bold text-amber-600/80 leading-tight">
                                        Waiting for super admin to confirm payment.
                                    </div>
                                ) : isTrialSubscription ? (
                                    <div className="space-y-2">
                                        <div className="text-[9px] font-bold text-amber-400/90">
                                            {planBadgeLabel} · Ends: {subscriptionEndRaw ? new Date(subscriptionEndRaw).toLocaleDateString() : '—'}
                                        </div>
                                        {user?.isOwner && (
                                            <button
                                                onClick={() => { setView('organization'); goTo('/organization'); }}
                                                className="w-full py-2 bg-amber-500 hover:bg-amber-600 text-white rounded-xl text-[10px] font-black transition-all shadow-lg shadow-amber-500/20"
                                            >
                                                SUBSCRIBE NOW
                                            </button>
                                        )}
                                    </div>
                                ) : (
                                    <div className="text-[9px] font-bold text-emerald-600/70">
                                        Ends: {subscriptionEndRaw ? new Date(subscriptionEndRaw).toLocaleDateString() : '—'}
                                    </div>
                                )}
                            </div>
                        </div>
                    )}

                    {/* Footer (Logout) */}
                    <div className={`mt-auto w-full flex flex-col pt-4 shrink-0 px-4 ${isExpanded ? 'md:px-4' : 'md:px-0 md:items-center'}`}>
                        <button
                            onClick={() => {
                                handleLogout();
                                closeMobile();
                            }}
                            className={`w-full p-3 md:p-4 rounded-xl md:rounded-2xl transition-all flex items-center gap-4 justify-start ${isExpanded ? 'md:justify-start md:gap-4' : 'md:justify-center md:gap-0'
                                } ${theme.sidebarLogoutText} ${theme.sidebarLogoutHoverBg} hover:scale-105 md:hover:scale-110`}
                            title={!isExpanded ? "Logout" : undefined}
                        >
                            <LogOut className="w-6 h-6 md:w-7 md:h-7 shrink-0" />
                            <span className={`font-bold text-sm whitespace-nowrap overflow-hidden transition-all duration-300 max-w-[150px] opacity-100 ${isExpanded ? 'md:max-w-[150px] md:opacity-100' : 'md:max-w-0 md:opacity-0'}`}>
                                Logout
                            </span>
                        </button>
                    </div>
                </div>
            </div>
        </>
    );
};

export default Sidebar;
