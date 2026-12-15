import React, { useState, useEffect, useRef } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { DEFAULT_CARTOON_AVATAR } from "../constants/cartoonAvatars";
import { UserCheck, Clock, Wifi, WifiOff, Menu, Building2, MapPin, Bell, Info, AlertTriangle, ChevronRight, ChevronDown, X, SlidersHorizontal, Volume2, VolumeX, User, LogOut, HelpCircle, QrCode, Download, Copy } from "lucide-react";
import { QRCodeCanvas } from "qrcode.react";
import BusinessTypeModal from "./BusinessTypeModal";
import DraggableMobileNavWidget from "./DraggableMobileNavWidget";
import { useApp } from "../context/AppContext";
import { useTheme } from "../context/ThemeContext";
import { useTutorial } from "../context/TutorialContext";
import { usePermission } from "../auth/usePermission";
import { MODULES } from "../constants/modules";
import { ACTIONS } from "../constants/actions";
import { notificationService } from "../services/notificationService";
import { isSoundEnabled, toggleSoundEnabled } from "../utils/soundService";
import { computeUserHasActiveSubscription, isSubscriptionPaymentPending } from "../utils/subscriptionStatus";
import { toast } from "react-hot-toast";

const Navbar = ({
    currentUser,
    sessionInfo,
    isOnlineOrderingEnabled,
    setIsOnlineOrderingEnabled,
    shopName,
    onMobileSidebarOpen,
    businessType,
    businessSubtype,
    enabledModules,
    onBusinessTypeChange,
    onSwitchShop
}) => {
    const { activeBranchId, setActiveBranchId, branches, currentShopId, organization } = useApp();
    const { theme } = useTheme();
    const { can } = usePermission();
    const { logout } = useAuth();
    const { restartTour } = useTutorial();
    const subscriptionOk = computeUserHasActiveSubscription(currentUser, organization);
    const paymentPendingNav = isSubscriptionPaymentPending(organization);
    const showSubscriptionBadge =
        !currentUser?.isSuperAdmin && !subscriptionOk;
    const [isBusinessTypeModalOpen, setIsBusinessTypeModalOpen] = useState(false);
    const [notifications, setNotifications] = useState([]);
    const [isBranchDropdownOpen, setIsBranchDropdownOpen] = useState(false);
    const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
    const [isProfileDropdownOpen, setIsProfileDropdownOpen] = useState(false);
    const [isTrialPopoverOpen, setIsTrialPopoverOpen] = useState(false);
    const [soundOn, setSoundOn] = useState(() => isSoundEnabled());
    const navigate = useNavigate();
    const location = useLocation();
    const [isMenuQrOpen, setIsMenuQrOpen] = useState(false);
    const menuQrRef = useRef(null);
    const resolvedShopId =
        currentShopId ||
        currentUser?.shopId ||
        currentUser?.shop_id ||
        (typeof window !== "undefined"
            ? (localStorage.getItem("pos_shopId") || localStorage.getItem("pos_organizationId") || "")
            : "");
    const menuQrUrl =
        resolvedShopId && !currentUser?.isSuperAdmin && typeof window !== "undefined"
            ? `${window.location.origin}/menu/${resolvedShopId}${activeBranchId ? `?branchId=${encodeURIComponent(activeBranchId)}` : ""}`
            : "";

    useEffect(() => {
        const handleOpenMenuQr = () => {
            if (menuQrUrl) {
                setIsMenuQrOpen(true);
            }
        };
        window.addEventListener("open-menu-qr-modal", handleOpenMenuQr);
        return () => window.removeEventListener("open-menu-qr-modal", handleOpenMenuQr);
    }, [menuQrUrl]);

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

        const shopTitle = shopName || organization?.businessName || organization?.name || "Digital Menu";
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

    useEffect(() => {
        const handleSoundChange = (e) => {
            if (e?.detail) setSoundOn(e.detail.enabled);
        };
        window.addEventListener("pos_sound_changed", handleSoundChange);
        return () => window.removeEventListener("pos_sound_changed", handleSoundChange);
    }, []);

    const handleToggleSound = () => {
        const next = toggleSoundEnabled();
        setSoundOn(next);
        toast.success(next ? "Voice Announcements Enabled" : "Voice Announcements Muted", {
            icon: next ? "🔊" : "🔇",
            duration: 2000,
        });
    };

    // Close dropdowns when clicking outside
    useEffect(() => {
        const handleClickOutside = (e) => {
            if (!e.target.closest('.branch-dropdown-container') && !e.target.closest('.notification-dropdown-container') && !e.target.closest('.profile-dropdown-container')) {
                setIsBranchDropdownOpen(false);
                setIsNotificationsOpen(false);
                setIsProfileDropdownOpen(false);
            }
        };
        document.addEventListener('click', handleClickOutside);
        return () => document.removeEventListener('click', handleClickOutside);
    }, []);

    // Initial fetch of notifications
    useEffect(() => {
        if (currentShopId) {
            refreshNotifications();
            // Polling for new notifications every 5 minutes (or use websockets later)
            const interval = setInterval(refreshNotifications, 5 * 60 * 1000);
            return () => clearInterval(interval);
        }
    }, [currentShopId]); // Removed activeBranchId to keep polling for whole shop/organization

    // Monitor for NEW notifications to trigger browser alerts
    useEffect(() => {
        if (notifications.length > 0) {
            // Find unread notifications created in the last 10 minutes to avoid spamming old ones on login
            const tenMinutesAgo = new Date(Date.now() - 10 * 60 * 1000);
            const newUnread = notifications.filter(n => 
                !n.isRead && 
                new Date(n.createdAt) > tenMinutesAgo
            );

            if (newUnread.length > 0) {
                // Show notification for the most recent one
                const latest = newUnread[0];
                notificationService.notify(latest.title, {
                    body: latest.message,
                    tag: latest._id // Prevent duplicate alerts for the same ID
                });
            }
        }
    }, [notifications]);

    const refreshNotifications = async () => {
        const data = await notificationService.fetchNotifications(currentShopId, activeBranchId);
        setNotifications(data || []);
    };

    const handleMarkAllRead = async () => {
        const success = await notificationService.markAllRead(currentShopId, activeBranchId);
        if (success) {
            setNotifications(prev => prev.map(n => ({ ...n, isRead: true })));
        }
    };

    const handleNotificationClick = async (n) => {
        if (!n.isRead) {
            await notificationService.markAsRead(n._id);
            setNotifications(prev => prev.map(item => item._id === n._id ? { ...item, isRead: true } : item));
        }

        // Context switching if needed (for shop owners/staff, not superadmin)
        if (!currentUser?.isSuperAdmin && n.shopId && String(n.shopId) !== String(currentShopId)) {
            if (onSwitchShop) {
                await onSwitchShop(n.shopId);
                if (n.branchId) {
                    setActiveBranchId(n.branchId);
                }
                setTimeout(() => {
                    if (n.actionUrl) navigate(n.actionUrl);
                }, 100);
                return;
            }
        }
        
        if (!currentUser?.isSuperAdmin && n.branchId && String(n.branchId) !== String(activeBranchId)) {
            setActiveBranchId(n.branchId);
        }

        if (n.actionUrl) {
            navigate(n.actionUrl);
        } else if (currentUser?.isSuperAdmin && (n.data?.subscriptionId || /subscription|trial/i.test(n.title || ''))) {
            setIsNotificationsOpen(false);
            navigate('/subscription-management');
        }
    };

    // Handle Browser Notifications Permission
    const requestNotificationPermission = async () => {
        const granted = await notificationService.requestPermission();
        if (granted) {
            notificationService.notify("Notifications Enabled!", {
                body: "FilePe will now show you live order alerts and reminders."
            });
        }
    };

    const isOwner = currentUser?.isOwner || currentUser?.isSuperAdmin;
    const hasFullAccess = isOwner || currentUser?.allBranches;

    const showBranchSelector =
        !currentUser?.isSuperAdmin &&
        branches &&
        branches.length > 0 &&
        (hasFullAccess || branches.length > 1 || (currentUser?.branchIds && currentUser.branchIds.length > 0));

    const selectedBranchObj = branches.find((b) => String(b._id || b.id) === String(activeBranchId));
    const branchSelectorTitle = selectedBranchObj?.name || branches[0]?.name || "Select Branch";

    const isTrial = !currentUser?.isSuperAdmin && organization?.subscriptionStatus === 'trial';
    const trialDaysLeft = isTrial
        ? Math.max(0, Math.ceil((new Date(organization.subscriptionEndDate) - new Date()) / (1000 * 60 * 60 * 24)))
        : 0;

    return (
        <div className={`w-full ${theme.sidebarBg} border-b ${theme.borderLight} shrink-0 z-40 relative flex flex-col`}>
            {/* Top Bar Row */}
            <div className="h-16 px-3 md:px-6 flex items-center justify-between gap-2 sm:gap-3 w-full">
                {/* Left side: mobile menu toggle + Shop Name */}
                <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                    {/* Mobile sidebar toggle */}
                    <button
                        type="button"
                        className={`md:hidden inline-flex items-center justify-center w-9 h-9 rounded-xl hover:${theme.inputBg.replace('bg-', '')} active:opacity-70 ${theme.textHeading} shrink-0`}
                        onClick={onMobileSidebarOpen}
                        aria-label="Open menu"
                    >
                        <Menu size={20} />
                    </button>

                    {/* Shop Name / Logo */}
                    <div 
                        onClick={() => navigate("/dashboard")}
                        className="flex items-center cursor-pointer hover:opacity-90 transition-opacity shrink-0"
                    >
                        {typeof shopName === 'string' && (shopName.includes('Modern POS') || shopName.includes('FilePe') || shopName === 'Shop') ? (
                            <img
                                src="/assets/FILEPE_WHITE.svg"
                                alt="FilePe POS"
                                className="h-6 sm:h-7.5 w-auto object-contain"
                            />
                        ) : (
                            <div className={`${theme.textHeading} font-black tracking-tighter text-sm sm:text-lg truncate max-w-[100px] sm:max-w-[180px]`}>
                                {shopName}
                            </div>
                        )}
                    </div>

                    {/* Owner Back to Portfolio Button (Desktop md+) */}
                    {isOwner && (
                        <button
                            onClick={() => navigate("/owner-dashboard")}
                            className={`hidden md:flex items-center gap-2 px-3 py-1.5 rounded-xl border ${theme.inputBorder} ${theme.inputBg} hover:shadow-md transition-all active:scale-95 group shrink-0`}
                            title="Back to Shop Portfolio"
                        >
                            <Building2 size={15} className={theme.primaryIconText} />
                            <span className={`text-xs font-bold ${theme.textPrimary} uppercase tracking-tight`}>
                                My Shops
                            </span>
                        </button>
                    )}
                </div>

                {/* Middle Section: Desktop Free Trial Card (Visible lg+) */}
                {isTrial && (
                    <div 
                        onClick={() => {
                            if (can(MODULES.ORGANIZATION, ACTIONS.ORGANIZATION_VIEW)) {
                                navigate('/organization');
                            }
                        }}
                        className={`hidden lg:flex items-center gap-3 px-4 py-2 rounded-2xl border-2 border-dashed shadow-sm transition-all shrink-0
                            ${can(MODULES.ORGANIZATION, ACTIONS.ORGANIZATION_VIEW) ? 'cursor-pointer hover:scale-105 active:scale-95' : 'cursor-default'}
                            ${theme.mode === 'light' 
                                ? 'bg-amber-50 border-amber-200 text-amber-700 shadow-amber-100/50' 
                                : 'bg-amber-900/10 border-amber-800/50 text-amber-400'}
                        `}
                    >
                        <div className={`p-1.5 rounded-lg ${theme.mode === 'light' ? 'bg-amber-100' : 'bg-amber-900/30'}`}>
                            <Clock size={16} className="animate-pulse" />
                        </div>
                        <div>
                            <div className="text-[10px] font-black uppercase tracking-widest opacity-70">Free Trial</div>
                            <div className="text-xs font-black tracking-tight">
                                Ends in {trialDaysLeft} days
                            </div>
                        </div>
                        {can(MODULES.ORGANIZATION, ACTIONS.ORGANIZATION_VIEW) && (
                            <div className={`ml-1 p-1 rounded-full ${theme.mode === 'light' ? 'bg-amber-200/50' : 'bg-amber-800/30'}`}>
                                <ChevronRight size={12} />
                            </div>
                        )}
                    </div>
                )}

                {/* Right Section */}
                <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
                    {/* Branch Selector (Visible on Desktop/Tablet md+, on Mobile managed via Draggable Quick Controls) */}
                    {showBranchSelector && (
                        <div className="hidden md:block relative shrink-0 branch-dropdown-container">
                            <button 
                                type="button"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    setIsBranchDropdownOpen(prev => !prev);
                                    setIsNotificationsOpen(false);
                                }}
                                className={`flex items-center justify-center gap-1.5 ${theme.inputBg} px-3 py-2 rounded-xl border ${theme.inputBorder} cursor-pointer hover:opacity-80 active:scale-95 transition-all`}
                                title={`Switch Branch: ${branchSelectorTitle}`}
                                aria-label={`Switch Branch (${branchSelectorTitle})`}
                            >
                                <MapPin size={18} className={theme.primaryIconText} />
                                <span className={`text-xs font-black ${theme.textPrimary} uppercase tracking-tight truncate max-w-[130px] lg:max-w-[170px]`}>
                                    {branchSelectorTitle}
                                </span>
                                <ChevronDown size={14} className={`${theme.textMuted} transition-transform ${isBranchDropdownOpen ? 'rotate-180' : ''}`} />
                            </button>
                            
                            {/* Branch Dropdown Menu */}
                            {(isBranchDropdownOpen) && (
                                <div className={`absolute top-full right-0 mt-2 w-56 sm:w-64 ${theme.surfaceBg} rounded-2xl shadow-2xl border ${theme.borderLight} py-2 z-[150] animate-in fade-in-50 zoom-in-95 duration-150`}>
                                    <div className={`px-4 py-2 border-b ${theme.borderLight} mb-1 flex items-center justify-between`}>
                                        <h5 className={`text-[10px] font-black uppercase tracking-widest ${theme.textMuted}`}>Switch Branch</h5>
                                        {hasFullAccess && <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400">Full Access</span>}
                                    </div>
                                    <div className="max-h-60 overflow-y-auto no-scrollbar">
                                        {branches.map(branch => (
                                            <button
                                                key={branch._id || branch.id}
                                                onClick={() => {
                                                    setActiveBranchId(branch._id || branch.id);
                                                    setIsBranchDropdownOpen(false);
                                                }}
                                                className={`w-full text-left px-4 py-2.5 text-xs font-bold transition-colors flex items-center justify-between
                                                    ${String(activeBranchId) === String(branch._id || branch.id) 
                                                        ? `${theme.primaryIconBg} ${theme.primaryIconText}` 
                                                        : `${theme.textPrimary} ${theme.tableRowHover}`}`}
                                            >
                                                <span className="truncate pr-2">{branch.name}</span>
                                                {String(activeBranchId) === String(branch._id || branch.id) && (
                                                    <span className={`w-2 h-2 ${theme.mode === 'light' ? 'bg-indigo-600' : 'bg-indigo-400'} rounded-full shrink-0`}></span>
                                                )}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </div>
                    )}

                    {/* Inline Business Type & Online Toggle (Desktop lg+) */}
                    <div className="hidden lg:flex items-center gap-3">
                        {(currentUser.role === "Admin" || currentUser.role === "Manager") && (
                            <>
                                <button
                                    onClick={() => setIsBusinessTypeModalOpen(true)}
                                    className={`flex items-center gap-2 px-3 py-1.5 rounded-full ${theme.primaryIconBg} ${theme.primaryIconText} hover:opacity-80 transition-all`}
                                    title="Change Business Type"
                                >
                                    <Building2 size={16} />
                                    <span className="text-xs font-bold capitalize">
                                        {typeof businessType === 'object' ? businessType?.displayString : businessType}
                                    </span>
                                </button>
                                <div
                                    className={`flex items-center gap-2 px-3 py-1.5 rounded-full cursor-pointer transition-all ${isOnlineOrderingEnabled
                                        ? `${theme.successBg} ${theme.successText}`
                                        : "bg-red-100 text-red-700"
                                        }`}
                                    onClick={() => setIsOnlineOrderingEnabled(!isOnlineOrderingEnabled)}
                                    title="Toggle Online Orders"
                                >
                                    {isOnlineOrderingEnabled ? <Wifi size={16} /> : <WifiOff size={16} />}
                                    <span className="text-xs font-bold">
                                        {isOnlineOrderingEnabled ? "Online ON" : "Online OFF"}
                                    </span>
                                </div>
                            </>
                        )}
                    </div>

                    {/* Download Menu QR (shown for all users in their shop) */}
                    {Boolean(menuQrUrl) && (
                        <button
                            type="button"
                            onClick={() => setIsMenuQrOpen(true)}
                            className="flex items-center gap-1.5 px-2.5 sm:px-3 h-9 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black shadow-xs transition-all cursor-pointer active:scale-95 shrink-0"
                            title="Download customer menu QR code"
                        >
                            <QrCode size={15} />
                            <span className="hidden lg:inline">Menu QR</span>
                        </button>
                    )}

                    {/* Speaker Announcement Toggle (Desktop md+, on Mobile managed via Draggable Quick Controls) */}
                    <button
                        type="button"
                        onClick={handleToggleSound}
                        className={`hidden md:flex items-center justify-center w-9 h-9 rounded-xl border transition-all cursor-pointer relative active:scale-95 ${
                            soundOn 
                                ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs' 
                                : `${theme.sidebarItemHoverBg} ${theme.textMuted} ${theme.borderLight}`
                        }`}
                        title={soundOn ? "Voice Announcements Enabled (Click to Mute)" : "Voice Announcements Muted (Click to Enable)"}
                        aria-label="Toggle Voice Announcements"
                    >
                        {soundOn ? <Volume2 size={18} /> : <VolumeX size={18} />}
                    </button>

                    {/* Start Interactive Tour Button (Desktop md+, on Mobile managed via Draggable Quick Controls) */}
                    <button
                        type="button"
                        onClick={restartTour}
                        className={`hidden md:flex items-center justify-center w-9 h-9 rounded-xl border ${theme.sidebarItemHoverBg} ${theme.borderLight} transition-all cursor-pointer relative active:scale-95`}
                        title="Start Interactive Guided Tour"
                        aria-label="Start Tour"
                    >
                        <HelpCircle size={18} className="text-indigo-600 dark:text-indigo-400" />
                    </button>

                    {/* Notification Bell (Always Visible) */}
                    <div className="relative notification-dropdown-container shrink-0">
                        <button
                            type="button"
                            onClick={(e) => {
                                e.stopPropagation();
                                requestNotificationPermission();
                                setIsNotificationsOpen(prev => !prev);
                                setIsBranchDropdownOpen(false);
                            }}
                            className={`flex items-center justify-center w-9 h-9 rounded-xl ${theme.sidebarItemHoverBg} border ${theme.borderLight} transition-all cursor-pointer relative active:scale-95`}
                            aria-label="Notifications"
                        >
                            <Bell size={18} className={theme.textSecondary} />
                            {(notifications.filter(n => !n.isRead).length > 0 || showSubscriptionBadge) && (
                                <span className="absolute top-1.5 right-1.5 w-2.5 h-2.5 bg-red-500 rounded-full border-2 border-white dark:border-slate-900 animate-pulse"></span>
                            )}
                        </button>
                        
                        {/* Dropdown Menu */}
                        {isNotificationsOpen && (
                            <div className={`absolute top-full right-0 mt-2 w-72 sm:w-80 ${theme.surfaceBg} rounded-2xl shadow-2xl border ${theme.borderLight} p-4 z-[150] animate-in fade-in-50 zoom-in-95 duration-150`}>
                                <div className="flex items-center justify-between mb-4">
                                    <h4 className={`text-sm font-black ${theme.textHeading} uppercase tracking-tight`}>Notifications</h4>
                                    {notifications.some(n => !n.isRead) ? (
                                        <button onClick={handleMarkAllRead} className={`text-[10px] font-black uppercase tracking-widest ${theme.linkText} hover:${theme.linkHover}`}>Mark All Read</button>
                                    ) : (
                                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${theme.primaryIconBg} ${theme.primaryIconText}`}>Clear</span>
                                    )}
                                </div>
                                <div className="space-y-3 max-h-96 overflow-y-auto no-scrollbar">
                                    {notifications.length === 0 && (
                                        <div className={`group/item flex gap-3 items-start p-3 rounded-2xl ${theme.infoBg} border ${theme.infoBorder} hover:scale-[1.02] transition-all cursor-default`}>
                                            <div className={`p-1.5 rounded-lg ${theme.infoBg} text-blue-500`}>
                                                <Info size={14} />
                                            </div>
                                            <div className="flex-1">
                                                <p className={`text-[11px] font-bold ${theme.textPrimary} leading-relaxed`}>
                                                    Welcome to FilePe! Enable browser notifications for live alerts.
                                                </p>
                                                <span className={`text-[9px] font-medium ${theme.textMuted} mt-1 block`}>System</span>
                                            </div>
                                        </div>
                                    )}

                                    {notifications.map((n, idx) => (
                                        <div 
                                            key={n._id || idx} 
                                            onClick={() => handleNotificationClick(n)}
                                            className={`group/item flex gap-3 items-start p-3 rounded-2xl ${n.isRead ? theme.cardBg : theme.infoBg} border ${n.isRead ? theme.borderLight : theme.infoBorder} hover:scale-[1.02] transition-all cursor-pointer block text-left`}
                                        >
                                            <div className={`p-1.5 rounded-lg ${n.type === 'LOW_STOCK' || n.priority === 'HIGH' || n.priority === 'URGENT' ? 'bg-red-500/10 text-red-500' : 'bg-blue-500/10 text-blue-500'}`}>
                                                {n.type === 'LOW_STOCK' ? <AlertTriangle size={14} /> : <Info size={14} />}
                                            </div>
                                            <div className="flex-1">
                                                <div className="flex items-center justify-between gap-2 mb-0.5">
                                                    <h5 className={`text-[11px] font-black ${theme.textHeading}`}>{n.title}</h5>
                                                    {!currentUser?.isSuperAdmin && currentShopId && n.shopId && String(n.shopId) !== String(currentShopId) && (
                                                        <span className="text-[7px] font-black uppercase bg-indigo-500/10 text-indigo-500 px-1 py-0.5 rounded italic">Cross-Shop</span>
                                                    )}
                                                </div>
                                                <p className={`text-[10px] font-bold ${theme.textSecondary} leading-relaxed`}>{n.message}</p>
                                                <span className={`text-[9px] font-medium ${theme.textMuted} mt-1 block flex items-center gap-2`}>
                                                   {new Date(n.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                                   {!n.isRead && <span className="w-1.5 h-1.5 bg-blue-500 rounded-full animate-pulse"></span>}
                                                </span>
                                            </div>
                                        </div>
                                    ))}

                                    {paymentPendingNav ? (
                                        <div className="flex gap-3 items-start p-3 rounded-2xl bg-amber-500/10 border border-amber-500/20 hover:scale-[1.02] transition-all">
                                            <div className="p-1.5 rounded-lg bg-amber-500/20 text-amber-600">
                                                <AlertTriangle size={14} />
                                            </div>
                                            <div className="flex-1">
                                                <p className={`text-[11px] font-bold ${theme.textPrimary} leading-relaxed`}>
                                                    Payment submitted. Waiting for super admin confirmation.
                                                </p>
                                                <span className="text-[9px] font-medium text-amber-500 mt-1 block font-black uppercase tracking-tighter">Pending</span>
                                            </div>
                                        </div>
                                    ) : null}

                                    {!subscriptionOk && !paymentPendingNav && currentUser && !currentUser?.isSuperAdmin ? (
                                        <div className="flex gap-3 items-start p-3 rounded-2xl bg-red-500/10 border border-red-500/20 hover:scale-[1.02] transition-all">
                                            <div className="p-1.5 rounded-lg bg-red-500/20 text-red-500">
                                                <AlertTriangle size={14} />
                                            </div>
                                            <div className="flex-1">
                                                <p className={`text-[11px] font-bold ${theme.textPrimary} leading-relaxed`}>
                                                    {currentUser?.isOwner ? "Action Required: Your shop plan is inactive. Please subscribe." : "Shop plan inactive. Some features may be restricted."}
                                                </p>
                                                <span className="text-[9px] font-medium text-red-400 mt-1 block font-black uppercase tracking-tighter">Urgent</span>
                                            </div>
                                        </div>
                                    ) : null}
                                </div>
                                
                                <div className={`mt-4 pt-3 border-t ${theme.borderLight} flex justify-center`}>
                                    <button className={`w-full py-2 text-[10px] font-black uppercase tracking-widest ${theme.textMuted} hover:${theme.textPrimary} transition-colors`}>
                                        View Activity History
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>

                    {/* User Profile Avatar & Dropdown Menu */}
                    <div className="relative profile-dropdown-container shrink-0">
                        <button
                            type="button"
                            onClick={(e) => {
                                e.stopPropagation();
                                setIsProfileDropdownOpen(prev => !prev);
                                setIsNotificationsOpen(false);
                                setIsBranchDropdownOpen(false);
                            }}
                            className={`flex items-center gap-1.5 p-1 md:pr-2.5 rounded-full ${theme.sidebarItemHoverBg} border ${theme.borderLight} transition-all cursor-pointer relative active:scale-95 group`}
                            aria-label="User Profile"
                        >
                            <div className="relative">
                                <img
                                    src={currentUser?.avatar || DEFAULT_CARTOON_AVATAR}
                                    alt={currentUser?.name || "User Avatar"}
                                    className="w-8 h-8 rounded-full object-cover border-2 border-indigo-500/40 shadow-xs"
                                />
                                <span className="absolute bottom-0 right-0 w-2.5 h-2.5 bg-emerald-500 rounded-full border-2 border-white dark:border-slate-900"></span>
                            </div>
                            <span className="hidden md:inline text-xs font-black text-white max-w-[100px] truncate">
                                {currentUser?.name || currentUser?.username || 'Profile'}
                            </span>
                            <ChevronDown size={14} className={`hidden md:inline text-white/80 group-hover:text-white transition-transform ${isProfileDropdownOpen ? 'rotate-180' : ''}`} />
                        </button>

                        {/* Profile Dropdown Popup Menu */}
                        {isProfileDropdownOpen && (
                            <div className={`absolute top-full right-0 mt-2 w-64 ${theme.surfaceBg} rounded-3xl shadow-2xl border ${theme.borderLight} p-2 z-[150] animate-in fade-in-50 zoom-in-95 duration-150`}>
                                {/* Header */}
                                <div className={`p-3 rounded-2xl ${theme.mode === 'light' ? 'bg-indigo-50/70' : 'bg-white/5'} border ${theme.borderLight} mb-2 flex items-center gap-3`}>
                                    <img
                                        src={currentUser?.avatar || DEFAULT_CARTOON_AVATAR}
                                        alt="Avatar"
                                        className="w-11 h-11 rounded-2xl object-cover border-2 border-indigo-500/40 shadow-sm shrink-0"
                                    />
                                    <div className="min-w-0 flex-1">
                                        <h4 className={`text-xs font-black ${theme.textHeading} truncate`}>{currentUser?.name || currentUser?.username || 'User Account'}</h4>
                                        <p className={`text-[10px] font-bold ${theme.textMuted} truncate`}>{currentUser?.email || 'admin@filepe.com'}</p>
                                        <span className="inline-block mt-1 text-[8px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded bg-indigo-500/10 text-indigo-500">
                                            {currentUser?.isSuperAdmin ? 'Super Admin' : currentUser?.isOwner ? 'Shop Owner' : 'User'}
                                        </span>
                                    </div>
                                </div>

                                {/* Menu Items */}
                                <div className="space-y-1">
                                    <button
                                        onClick={() => {
                                            setIsProfileDropdownOpen(false);
                                            navigate('/profile');
                                        }}
                                        className={`w-full flex items-center gap-3 px-4 py-3 rounded-2xl text-xs font-bold transition-all ${theme.textPrimary} hover:bg-indigo-50 dark:hover:bg-white/5 hover:text-indigo-600 dark:hover:text-indigo-400`}
                                    >
                                        <User className="w-4 h-4 text-indigo-500" />
                                        <span>Profile Settings</span>
                                    </button>

                                    <button
                                        onClick={() => {
                                            setIsProfileDropdownOpen(false);
                                            logout();
                                        }}
                                        className="w-full flex items-center gap-3 px-4 py-3 rounded-2xl text-xs font-bold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-all"
                                    >
                                        <LogOut className="w-4 h-4 text-red-500" />
                                        <span>Logout</span>
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>

                </div>
            </div>

            {/* Draggable Floating Action Widget for Mobile / Small Screens */}
            <DraggableMobileNavWidget
                theme={theme}
                branches={branches}
                activeBranchId={activeBranchId}
                setActiveBranchId={setActiveBranchId}
                showBranchSelector={showBranchSelector}
                branchSelectorTitle={branchSelectorTitle}
                hasFullAccess={hasFullAccess}
                soundOn={soundOn}
                handleToggleSound={handleToggleSound}
                restartTour={restartTour}
                currentUser={currentUser}
                isOwner={isOwner}
                businessType={businessType}
                isOnlineOrderingEnabled={isOnlineOrderingEnabled}
                setIsOnlineOrderingEnabled={setIsOnlineOrderingEnabled}
                setIsBusinessTypeModalOpen={setIsBusinessTypeModalOpen}
                isTrial={isTrial}
                trialDaysLeft={trialDaysLeft}
                can={can}
                navigate={navigate}
            />

            {/* Business Type Modal */}
            <BusinessTypeModal
                isOpen={isBusinessTypeModalOpen}
                onClose={() => setIsBusinessTypeModalOpen(false)}
                businessType={businessType}
                businessSubtype={businessSubtype}
                enabledModules={enabledModules}
                onSave={onBusinessTypeChange}
            />

            {/* Customer Menu QR Modal */}
            {isMenuQrOpen && Boolean(menuQrUrl) && (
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
                                className={`p-2 rounded-full ${theme.pageBg} ${theme.textMuted} hover:text-red-500 cursor-pointer`}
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
                                {shopName || organization?.businessName || organization?.name || "Digital Menu"}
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

export default Navbar;
