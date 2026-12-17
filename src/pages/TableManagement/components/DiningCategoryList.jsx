import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useTheme } from '../../../context/ThemeContext';
import { diningCategoryService, tableService, reservationService } from '../../../services/api';
import DiningCategoryDialog from './DiningCategoryDialog';
import TableDialog from './TableDialog';
import { useAuth } from '../../../context/AuthContext';
import { useApp } from '../../../context/AppContext';
import { usePermission } from '../../../auth/usePermission';
import { MODULES } from '../../../constants/modules';
import { Edit2, Trash2, ChevronDown, Plus, Users, LayoutDashboard, Monitor, MonitorOff, TableProperties, CheckCircle2, QrCode, Download, Copy, X } from 'lucide-react';
import { QRCodeCanvas } from 'qrcode.react';
import { toast } from 'react-hot-toast';
import ExportSelectToolbar from '../../../components/ExportSelectToolbar';

const DiningCategoryList = ({ triggerCreate, onResetCreate }) => {
    const { theme } = useTheme();
    const { user } = useAuth();
    const { activeBranchId, currentShopId, organization } = useApp();
    const branchId = activeBranchId;
    const shopId = currentShopId || user?.shop_id;
    const reservationsService = reservationService;
    const { can } = usePermission();
    const hasQrPermission = !user?.isSuperAdmin && can(MODULES.POS, 'pos.dining');
    const [qrTable, setQrTable] = useState(null);
    const tableQrRef = useRef(null);

    const tableQrUrl = qrTable && shopId && typeof window !== 'undefined'
        ? (() => {
            const params = new URLSearchParams();
            const bId = qrTable.branchId || branchId;
            if (bId) params.set('branchId', String(bId));
            params.set('tableId', String(qrTable._id));
            if (qrTable.tableNumber) params.set('tableNumber', String(qrTable.tableNumber));
            return `${window.location.origin}/menu/${shopId}?${params.toString()}`;
        })()
        : '';

    const handleDownloadTableQr = () => {
        const qrCanvas = tableQrRef.current?.querySelector('canvas');
        if (!qrCanvas || !qrTable) return;
        const padding = 32;
        const headerHeight = 76;
        const footerHeight = 40;
        const size = qrCanvas.width;
        const outCanvas = document.createElement('canvas');
        outCanvas.width = size + padding * 2;
        outCanvas.height = size + padding * 2 + headerHeight + footerHeight;
        const ctx = outCanvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, outCanvas.width, outCanvas.height);

        const shopTitle = organization?.businessName || organization?.name || 'Digital Menu';
        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 20px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(shopTitle, outCanvas.width / 2, padding + 22);

        ctx.fillStyle = '#4f46e5';
        ctx.font = 'bold 14px sans-serif';
        ctx.fillText(`TABLE: ${qrTable.tableNumber}`, outCanvas.width / 2, padding + 46);
        ctx.fillStyle = '#475569';
        ctx.font = 'bold 11px sans-serif';
        ctx.fillText('SCAN TO ORDER', outCanvas.width / 2, padding + 64);

        ctx.drawImage(qrCanvas, padding, padding + headerHeight);

        ctx.fillStyle = '#64748b';
        ctx.font = '11px sans-serif';
        ctx.fillText('Point your phone camera at the QR code', outCanvas.width / 2, padding + headerHeight + size + 24);

        const link = document.createElement('a');
        const safeShop = String(shopTitle).trim().toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'shop';
        const safeTable = String(qrTable.tableNumber || 'table').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-');
        link.download = `${safeShop}-${safeTable}-qr.png`;
        link.href = outCanvas.toDataURL('image/png');
        link.click();
    };
    
    const [categories, setCategories] = useState([]);
    const [tables, setTables] = useState([]);
    const [isLoading, setIsLoading] = useState(true);
    const [expandedCategories, setExpandedCategories] = useState({});
    const [currentPage, setCurrentPage] = useState(1);
    const [totalPages, setTotalPages] = useState(1);
    const [totalCount, setTotalCount] = useState(0);
    const [pageSize, setPageSize] = useState(10);
    const [pageSizeOpen, setPageSizeOpen] = useState(false);
    const pageSizeRef = useRef(null);
    const PAGE_SIZE_OPTIONS = [10, 25, 50, 75, 100];

    // Close page size dropdown on outside click
    useEffect(() => {
        if (!pageSizeOpen) return;
        const handler = (e) => {
            if (pageSizeRef.current && !pageSizeRef.current.contains(e.target)) setPageSizeOpen(false);
        };
        document.addEventListener('mousedown', handler);
        return () => document.removeEventListener('mousedown', handler);
    }, [pageSizeOpen]);
    
    const [isCategoryDialogOpen, setIsCategoryDialogOpen] = useState(false);
    const [editingCategory, setEditingCategory] = useState(null);
    
    const [isTableDialogOpen, setIsTableDialogOpen] = useState(false);
    const [editingTable, setEditingTable] = useState(null);
    const [activeCategoryIdForTable, setActiveCategoryIdForTable] = useState(null);

    // Permissions
    const hasCategoryEdit = can(MODULES.TABLE_MANAGEMENT, 'DININGCATEGORY.EDITING') || user?.role?.name === 'SuperAdmin';
    const hasTableEdit = can(MODULES.TABLE_MANAGEMENT, 'TABLE.EDITING') || user?.role?.name === 'SuperAdmin';

    const fetchData = useCallback(async (page = currentPage) => {
        if (!branchId) {
            setCategories([]);
            setTables([]);
            setIsLoading(false);
            return;
        }

        setIsLoading(true);
        try {
            const params = { all: true, branchId, page, limit: pageSize };

            const [catRes, tableRes, ordersRes, reservationsRes] = await Promise.allSettled([
                diningCategoryService.getCategories(params),
                tableService.getTables({ all: true, branchId }),
                tableService.getActiveTableOrders({ branchId }),
                reservationsService.getReservations({
                    branchId,
                    date: new Date().toISOString().split("T")[0]
                })
            ]);

            const catData = catRes.status === 'fulfilled' ? (catRes.value?.data || catRes.value || []) : [];
            const rawTables = tableRes.status === 'fulfilled' ? (tableRes.value || []) : [];
            const activeOrders = ordersRes.status === 'fulfilled' ? (ordersRes.value?.data || ordersRes.value || []) : [];
            const rawReservations = reservationsRes.status === 'fulfilled' ? (reservationsRes.value?.data || reservationsRes.value || []) : [];

            const ordersMap = new Map();
            (Array.isArray(activeOrders) ? activeOrders : []).forEach(order => {
                const tId = String(order.tableId?._id || order.tableId);
                if (tId) ordersMap.set(tId, order);
            });

            const resMap = new Map();
            const nowMs = Date.now();
            (Array.isArray(rawReservations) ? rawReservations : []).forEach(res => {
                if (res.status === 'CANCELLED' || res.status === 'COMPLETED') return;

                // Automatically vacate table once reserved time + duration has passed
                const resTime = new Date(res.reservationTime).getTime();
                const durationMs = (res.durationMinutes || 120) * 60 * 1000;
                if (!isNaN(resTime) && (resTime + durationMs) <= nowMs) {
                    return;
                }

                const tId = String(res.tableId?._id || res.tableId);
                if (tId) resMap.set(tId, res);
            });

            const enrichedTables = rawTables.map(t => {
                const tableId = String(t._id);
                const hasOrder = ordersMap.has(tableId);
                const reservation = resMap.get(tableId);

                let status = t.status || 'AVAILABLE';
                if (hasOrder || (reservation && reservation.status === 'SEATED')) {
                    status = 'OCCUPIED';
                } else if (reservation && reservation.status === 'CONFIRMED') {
                    status = 'RESERVED';
                }

                return {
                    ...t,
                    status,
                    hasActiveOrder: hasOrder,
                    reservation
                };
            });

            setCategories(catData);
            setTotalPages(catRes.status === 'fulfilled' ? (catRes.value?.pagination?.totalPages || 1) : 1);
            setTotalCount(catRes.status === 'fulfilled' ? (catRes.value?.pagination?.total || 0) : 0);
            setCurrentPage(catRes.status === 'fulfilled' ? (catRes.value?.pagination?.page || page) : page);
            setTables(enrichedTables);
        } catch (error) {
            console.error('Error fetching data:', error);
            if (!error.message?.includes("not enabled")) {
                toast.error('Failed to load data');
            }
        } finally {
            setIsLoading(false);
        }
    }, [branchId, pageSize, currentPage]);

    const handlePageChange = (page) => {
        setCurrentPage(page);
        fetchData(page);
    };

    const handlePageSizeChange = (size) => {
        setPageSize(Number(size));
        setCurrentPage(1);
        setPageSizeOpen(false);
    };

    // Summary stats from loaded tables
    const summary = useMemo(() => {
        const totalTables = tables.length;
        const configuredActive = tables.filter(t => t.isActive !== false).length;
        const occupiedTables = tables.filter(t => t.isActive !== false && t.status === 'OCCUPIED').length;
        const reservedTables = tables.filter(t => t.isActive !== false && t.status === 'RESERVED').length;
        const availableTables = tables.filter(t => t.isActive !== false && (t.status === 'AVAILABLE' || !t.status)).length;
        const totalCapacity = tables.reduce((sum, t) => sum + (t.capacity || 0), 0);
        return { totalTables, configuredActive, availableTables, occupiedTables, reservedTables, totalCapacity };
    }, [tables]);

    // ── Row selection ─────────────────────────────────────────────────────────
    const [selectedKeys, setSelectedKeys] = useState(new Set());
    const allRowKeys = categories.map(c => c._id);
    const allSelected = allRowKeys.length > 0 && allRowKeys.every(k => selectedKeys.has(k));
    const someSelected = !allSelected && allRowKeys.some(k => selectedKeys.has(k));
    const toggleRow = (key) => setSelectedKeys(prev => { const n = new Set(prev); n.has(key) ? n.delete(key) : n.add(key); return n; });
    const toggleAll = () => setSelectedKeys(allSelected ? new Set() : new Set(allRowKeys));
    useEffect(() => { setSelectedKeys(new Set()); }, [categories]);

    const exportColumns = [
        { header: 'Category', exportValue: r => r.name },
        { header: 'Environment', exportValue: r => r.environment === 'AC' ? 'AC Room' : 'Non-AC Area' },
        { header: 'Active', exportValue: r => r.isActive ? 'Yes' : 'No' },
        { header: 'Tables', exportValue: r => (groupedTables[r._id] || []).length },
    ];
    const getExportRows = () => {
        const rows = selectedKeys.size > 0 ? categories.filter(c => selectedKeys.has(c._id)) : categories;
        return rows.map(r => { const obj = {}; exportColumns.forEach(col => { obj[col.header] = col.exportValue(r); }); return obj; });
    };

    useEffect(() => {
        fetchData();
    }, [fetchData]);

    useEffect(() => {
        if (triggerCreate) {
            setEditingCategory(null);
            setIsCategoryDialogOpen(true);
            onResetCreate();
        }
    }, [triggerCreate, onResetCreate]);

    const toggleCategory = (categoryId) => {
        setExpandedCategories(prev => ({
            ...prev,
            [categoryId]: !prev[categoryId]
        }));
    };

    const handleEditCategory = (e, category) => {
        e.stopPropagation();
        setEditingCategory(category);
        setIsCategoryDialogOpen(true);
    };

    const handleDeleteCategory = async (e, category) => {
        e.stopPropagation();
        if (!window.confirm(`Are you sure you want to delete category "${category.name}"?`)) return;

        try {
            await diningCategoryService.deleteCategory(category._id);
            toast.success('Category deleted successfully');
            fetchData();
        } catch (error) {
            toast.error(error.message || 'Failed to delete category');
        }
    };

    const handleToggleCategoryStatus = async (e, category) => {
        e.stopPropagation();
        if (!hasCategoryEdit) {
            toast.error("You don't have permission to edit categories");
            return;
        }

        try {
            await diningCategoryService.updateCategory(category._id, { isActive: !category.isActive });
            toast.success(`Category ${!category.isActive ? 'activated' : 'deactivated'} successfully`);
            fetchData();
        } catch (error) {
            toast.error('Failed to change status');
        }
    };

    // Table Actions
    const handleAddTable = (categoryId) => {
        setActiveCategoryIdForTable(categoryId);
        setEditingTable(null);
        setIsTableDialogOpen(true);
    };

    const handleEditTable = (table) => {
        setEditingTable(table);
        setActiveCategoryIdForTable(table.diningCategoryId?._id || table.diningCategoryId);
        setIsTableDialogOpen(true);
    };

    const handleDeleteTable = async (table) => {
        if (!window.confirm(`Delete table ${table.tableNumber}?`)) return;
        try {
            await tableService.deleteTable(table._id);
            toast.success('Table deleted');
            fetchData();
        } catch (error) {
            toast.error('Failed to delete table');
        }
    };

    const handleToggleTableStatus = async (table) => {
        try {
            await tableService.updateTable(table._id, { isActive: !table.isActive });
            toast.success('Status updated');
            fetchData();
        } catch (error) {
            toast.error('Failed to update status');
        }
    };

    const groupedTables = useMemo(() => {
        const grouped = {};
        tables.forEach(table => {
            const catId = table.diningCategoryId?._id || table.diningCategoryId;
            if (!grouped[catId]) grouped[catId] = [];
            grouped[catId].push(table);
        });
        return grouped;
    }, [tables]);

    if (isLoading) {
        return (
            <div className="flex flex-col items-center justify-center p-20 gap-4">
                <div className="w-12 h-12 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin" />
                <p className="text-sm font-black uppercase tracking-widest text-gray-400">Loading Management Data...</p>
            </div>
        );
    }

    return (
        <div className="space-y-4">
            {/* Summary Widgets */}
            {!isLoading && tables.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 md:gap-4">
                    {/* Total Tables */}
                    <div className={`rounded-2xl p-4 border ${theme.borderLight} ${theme.surfaceBg} flex items-center gap-4`}>
                        <div className="w-11 h-11 rounded-2xl bg-indigo-500/10 flex items-center justify-center flex-shrink-0">
                            <LayoutDashboard size={20} className="text-indigo-500" />
                        </div>
                        <div>
                            <p className={`text-[10px] font-black uppercase tracking-widest ${theme.textSecondary} mb-0.5`}>Total Tables</p>
                            <p className={`text-xl font-black ${theme.textHeading}`}>{summary.totalTables}</p>
                            <p className={`text-[11px] font-bold ${theme.textMuted}`}>across {totalCount} area{totalCount !== 1 ? 's' : ''}</p>
                        </div>
                    </div>
                    {/* Active / Available Tables */}
                    <div className={`rounded-2xl p-4 border ${theme.borderLight} ${theme.surfaceBg} flex items-center gap-4`}>
                        <div className="w-11 h-11 rounded-2xl bg-emerald-500/10 flex items-center justify-center flex-shrink-0">
                            <CheckCircle2 size={20} className="text-emerald-500" />
                        </div>
                        <div>
                            <p className={`text-[10px] font-black uppercase tracking-widest ${theme.textSecondary} mb-0.5`}>Table Availability</p>
                            <p className={`text-xl font-black text-emerald-500`}>{summary.availableTables} <span className="text-xs font-bold text-gray-400">Available</span></p>
                            <p className={`text-[11px] font-bold ${theme.textMuted}`}>
                                {summary.occupiedTables > 0 ? `${summary.occupiedTables} occupied` : ''}
                                {summary.occupiedTables > 0 && summary.reservedTables > 0 ? ', ' : ''}
                                {summary.reservedTables > 0 ? `${summary.reservedTables} reserved` : ''}
                                {summary.occupiedTables === 0 && summary.reservedTables === 0 ? 'All active tables available' : ''}
                            </p>
                        </div>
                    </div>
                    {/* Total Capacity */}
                    <div className={`rounded-2xl p-4 border ${theme.borderLight} ${theme.surfaceBg} flex items-center gap-4`}>
                        <div className="w-11 h-11 rounded-2xl bg-amber-500/10 flex items-center justify-center flex-shrink-0">
                            <Users size={20} className="text-amber-500" />
                        </div>
                        <div>
                            <p className={`text-[10px] font-black uppercase tracking-widest ${theme.textSecondary} mb-0.5`}>Total Capacity</p>
                            <p className={`text-xl font-black ${theme.textHeading}`}>{summary.totalCapacity}</p>
                            <p className={`text-[11px] font-bold ${theme.textMuted}`}>
                                {summary.activeTables > 0 ? `${Math.round(summary.totalCapacity / summary.activeTables)} avg/table` : '—'}
                            </p>
                        </div>
                    </div>
                </div>
            )}

            {/* Table card */}
            <div className={`rounded-[32px] border ${theme.borderLight} ${theme.surfaceBg} shadow-sm`}>
                <div className="sm:hidden divide-y divide-inherit">
                    {categories.length > 0 ? categories.map((category) => {
                        const isExpanded = expandedCategories[category._id];
                        const categoryTables = groupedTables[category._id] || [];
                        return (
                            <React.Fragment key={category._id}>
                                <div
                                    onClick={() => toggleCategory(category._id)}
                                    className={`p-4 cursor-pointer transition-all ${isExpanded ? theme.pageBg : ''} border-b ${theme.borderLight} last:border-0`}
                                >
                                    {/* Row 1: icon + name + chevron */}
                                    <div className="flex items-center gap-3 mb-3">
                                        <div className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 transition-colors ${isExpanded ? 'bg-indigo-600 text-white' : `${theme.pageBg} ${theme.textMuted}`}`}>
                                            <LayoutDashboard size={22} />
                                        </div>
                                        <div className="flex-1 min-w-0">
                                            <p className={`text-base font-black tracking-tight ${theme.textHeading}`}>{category.name}</p>
                                            <p className={`text-xs font-bold ${theme.textMuted}`}>{categoryTables.length} Tables Registered</p>
                                        </div>
                                        <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition-all ${isExpanded ? 'bg-indigo-600 text-white rotate-180' : `${theme.pageBg} ${theme.textMuted}`}`}>
                                            <ChevronDown size={16} />
                                        </div>
                                    </div>
                                    {/* Row 2: environment + toggle + edit */}
                                    <div className={`flex items-center justify-between pt-3 border-t ${theme.borderLight}`}>
                                        <span className={`px-3 py-1 rounded-xl text-[10px] font-black uppercase tracking-widest border ${category.environment === 'AC' ? 'bg-indigo-100 text-indigo-700 border-indigo-200 dark:bg-indigo-900/30 dark:text-indigo-300 dark:border-indigo-800' : 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800/50 dark:text-slate-300 dark:border-slate-700'}`}>
                                            {category.environment === 'AC' ? 'AC Room' : 'Non-AC Area'}
                                        </span>
                                        <div className="flex items-center gap-3">
                                            <button onClick={(e) => handleToggleCategoryStatus(e, category)} className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${category.isActive ? 'bg-indigo-600' : 'bg-gray-300 dark:bg-gray-600'}`}>
                                                <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${category.isActive ? 'translate-x-6' : 'translate-x-1'}`} />
                                            </button>
                                            {hasCategoryEdit && (
                                                <button onClick={(e) => handleEditCategory(e, category)} className={`p-2 rounded-lg ${theme.sectionBg} ${theme.textSecondary} transition-colors`}>
                                                    <Edit2 size={15} />
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                </div>
                                {/* Expanded tables on mobile */}
                                {isExpanded && (
                                    <div className={`${theme.mode === 'dark' ? 'bg-slate-900/50' : 'bg-gray-50/50'} border-b ${theme.borderLight} p-4 animate-in slide-in-from-top-2 duration-300`}>
                                        <div className="flex justify-between items-center mb-4">
                                            <h4 className={`text-xs font-black uppercase tracking-widest ${theme.textPrimary} flex items-center gap-2`}>
                                                <Monitor size={14} className="text-indigo-500" /> Tables in {category.name}
                                            </h4>
                                            <button onClick={() => handleAddTable(category._id)} className="flex items-center gap-1.5 px-3 py-2 bg-indigo-600 text-white rounded-xl text-xs font-black hover:bg-indigo-700 transition-all">
                                                <Plus size={12} /> Add Table
                                            </button>
                                        </div>
                                        {categoryTables.length > 0 ? (
                                            <div className="grid grid-cols-2 gap-3">
                                                {categoryTables.map((table) => (
                                                    <div key={table._id} className={`p-4 rounded-2xl border transition-all ${theme.surfaceBg} ${!table.isActive ? 'border-dashed opacity-60 grayscale' : table.status === 'OCCUPIED' ? 'border-red-300 dark:border-red-900/50 bg-red-50/20 dark:bg-red-950/10 shadow-sm' : table.status === 'RESERVED' ? 'border-amber-300 dark:border-amber-900/50 bg-amber-50/20 dark:bg-amber-950/10 shadow-sm' : 'border-indigo-100 dark:border-indigo-900/40 shadow-sm'}`}>
                                                        <div className="flex justify-between items-start mb-3">
                                                            <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${table.isActive ? 'bg-indigo-50 text-indigo-600 dark:bg-indigo-900/30' : 'bg-gray-100 text-gray-400'}`}>
                                                                <LayoutDashboard size={16} />
                                                            </div>
                                                            <button onClick={() => handleToggleTableStatus(table)} className={`p-1.5 rounded-lg transition-colors ${table.isActive ? 'text-indigo-600' : 'text-gray-400'}`} title={table.isActive ? "Active in system (Click to deactivate)" : "Inactive in system (Click to activate)"}>
                                                                {table.isActive ? <Monitor size={14} /> : <MonitorOff size={14} />}
                                                            </button>
                                                        </div>
                                                        <p className={`font-black text-sm ${theme.textPrimary}`}>{table.tableNumber}</p>
                                                        <p className={`text-[10px] font-bold ${theme.textMuted} flex items-center gap-1 mt-0.5`}><Users size={9} /> {table.capacity} seats</p>
                                                        <div className={`flex items-center justify-between mt-3 pt-2 border-t ${theme.borderLight}`}>
                                                            <span className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-lg border ${table.status === 'OCCUPIED' ? 'bg-red-50 text-red-600 border-red-200 dark:bg-red-900/30 dark:text-red-300 dark:border-red-800' : table.status === 'RESERVED' ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-900/30 dark:text-amber-300 dark:border-amber-800' : 'bg-emerald-50 text-emerald-600 border-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-300 dark:border-emerald-800'}`}>
                                                                {table.status || 'AVAILABLE'}
                                                            </span>
                                                            {hasQrPermission && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setQrTable(table)}
                                                                    className={`p-1.5 rounded-lg ${theme.textMuted} hover:text-indigo-600 transition-colors cursor-pointer`}
                                                                    title={`Download QR for ${table.tableNumber}`}
                                                                >
                                                                    <QrCode size={13} />
                                                                </button>
                                                            )}
                                                            {hasTableEdit && (
                                                                <button onClick={() => handleEditTable(table)} className={`p-1.5 rounded-lg ${theme.textMuted} hover:text-indigo-600 transition-colors`}>
                                                                    <Edit2 size={12} />
                                                                </button>
                                                            )}
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        ) : (
                                            <div className="p-8 text-center border-2 border-dashed border-gray-200 dark:border-white/5 rounded-2xl">
                                                <p className={`text-xs font-bold italic ${theme.textMuted}`}>No tables yet.</p>
                                            </div>
                                        )}
                                    </div>
                                )}
                            </React.Fragment>
                        );
                    }) : (
                        <div className="p-12 text-center">
                            <p className={`text-xs font-bold uppercase tracking-widest ${theme.textMuted}`}>{!branchId ? "Select a branch to view categories." : "No categories found. Create one to begin."}</p>
                        </div>
                    )}
                </div>

                {/* ── Desktop table layout (sm+) ── */}
                <div className="hidden sm:block">
                    <ExportSelectToolbar
                        rows={categories}
                        selected={selectedKeys}
                        allSelected={allSelected}
                        someSelected={someSelected}
                        onToggleAll={toggleAll}
                        getExportRows={getExportRows}
                        exportFilename="dining-categories"
                        exportTitle="Dining Categories"
                        columns={exportColumns}
                    />
                    <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                        <thead>
                            <tr className={`${theme.pageBg} ${theme.textMuted} text-[10px] uppercase font-black border-b ${theme.borderLight} tracking-widest`}>
                                <th className="p-3 w-10"></th>
                                <th className="p-6 w-12">#</th>
                                <th className="p-6">Dining Category</th>
                                <th className="p-6">Environment</th>
                                <th className="p-6 text-center">Active</th>
                                <th className="p-6 text-center">Actions</th>
                                <th className="p-6 text-center w-20">Tables</th>
                            </tr>
                        </thead>
                        <tbody className={`divide-y ${theme.borderLight}`}>
                            {categories.length > 0 ? categories.map((category, catIdx) => {
                                const isExpanded = expandedCategories[category._id];
                                const categoryTables = groupedTables[category._id] || [];
                                
                                return (
                                    <React.Fragment key={category._id}>
                                        <tr
                                            onClick={() => toggleCategory(category._id)}
                                            className={`group hover:${theme.pageBg} transition-all cursor-pointer ${isExpanded ? theme.pageBg : ''} ${selectedKeys.has(category._id) ? 'bg-indigo-50/40 dark:bg-indigo-900/10' : ''}`}
                                        >
                                            <td className="p-3 w-10" onClick={e => { e.stopPropagation(); toggleRow(category._id); }}>
                                                <input type="checkbox" checked={selectedKeys.has(category._id)} onChange={() => {}}
                                                    className="w-4 h-4 rounded accent-indigo-600 cursor-pointer" />
                                            </td>
                                            <td className={`p-6 text-xs font-black ${theme.textMuted}`}>{(currentPage - 1) * pageSize + catIdx + 1}</td>
                                            <td className="p-6">
                                                <div className="flex items-center gap-4">
                                                    <div className={`w-12 h-12 rounded-2xl flex items-center justify-center transition-colors ${isExpanded ? 'bg-indigo-600 text-white' : `${theme.pageBg} ${theme.textMuted} group-hover:bg-indigo-600 group-hover:text-white`}`}>
                                                        <LayoutDashboard size={24} />
                                                    </div>
                                                    <div>
                                                        <p className={`text-lg font-black tracking-tight ${theme.textHeading}`}>
                                                            {category.name}
                                                        </p>
                                                        <p className={`text-xs font-bold ${theme.textMuted}`}>
                                                            {categoryTables.length} Tables Registered
                                                        </p>
                                                    </div>
                                                </div>
                                            </td>
                                            <td className="p-6">
                                                <span className={`px-3 py-1 rounded-xl text-[10px] font-black uppercase tracking-widest shadow-sm border ${
                                                    category.environment === 'AC' 
                                                    ? 'bg-indigo-100 text-indigo-700 border-indigo-200 dark:bg-indigo-900/30 dark:text-indigo-300 dark:border-indigo-800' 
                                                    : 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800/50 dark:text-slate-300 dark:border-slate-700'
                                                }`}>
                                                    {category.environment === 'AC' ? 'AC Room' : 'Non-AC Area'}
                                                </span>
                                            </td>
                                            <td className="p-6 text-center">
                                                <button
                                                    onClick={(e) => handleToggleCategoryStatus(e, category)}
                                                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${category.isActive ? 'bg-indigo-600' : 'bg-gray-300 dark:bg-gray-600'}`}
                                                >
                                                    <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${category.isActive ? 'translate-x-6' : 'translate-x-1'}`} />
                                                </button>
                                            </td>
                                            <td className="p-6">
                                                <div className="flex items-center justify-center gap-2">
                                                    {hasCategoryEdit && (
                                                        <button
                                                            onClick={(e) => handleEditCategory(e, category)}
                                                            className={`p-2 rounded-lg ${theme.buttonHoverBg} ${theme.textSecondary} hover:${theme.textPrimary} transition-colors`}
                                                        >
                                                            <Edit2 size={16} />
                                                        </button>
                                                    )}
                                                </div>
                                            </td>
                                            <td className="p-6 text-center">
                                                <div className={`mx-auto w-10 h-10 rounded-full flex items-center justify-center transition-all ${isExpanded ? 'bg-indigo-600 text-white rotate-180 shadow-lg shadow-indigo-200' : `${theme.pageBg} ${theme.textMuted} hover:bg-indigo-600 hover:text-white`}`}>
                                                    <ChevronDown size={20} />
                                                </div>
                                            </td>
                                        </tr>

                                        {/* Expandable Table Row */}
                                        {isExpanded && (
                                            <tr>
                                                <td colSpan={7} className="p-0 border-none bg-transparent">
                                                    <div className={`${theme.mode === 'dark' ? 'bg-slate-900/50' : 'bg-gray-50/50'} border-t ${theme.borderLight} p-8 animate-in slide-in-from-top-2 duration-300 overflow-hidden`}>
                                                        <div className="flex justify-between items-center mb-6">
                                                            <h4 className={`text-sm font-black uppercase tracking-widest ${theme.textPrimary} flex items-center gap-2`}>
                                                                <Monitor size={18} className="text-indigo-500" /> Tables in {category.name}
                                                            </h4>
                                                            <button
                                                                onClick={() => handleAddTable(category._id)}
                                                                className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-xl text-xs font-black hover:bg-indigo-700 transition-all shadow-lg shadow-indigo-100 dark:shadow-none"
                                                            >
                                                                <Plus size={14} /> Add Table
                                                            </button>
                                                        </div>

                                                        {categoryTables.length > 0 ? (
                                                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                                                                {categoryTables.map((table) => (
                                                                    <div 
                                                                        key={table._id}
                                                                        className={`p-6 rounded-[2rem] border transition-all ${theme.surfaceBg} ${!table.isActive ? 'border-dashed opacity-60 grayscale' : table.status === 'OCCUPIED' ? 'border-red-300 dark:border-red-900/50 bg-red-50/20 dark:bg-red-950/10 shadow-sm' : table.status === 'RESERVED' ? 'border-amber-300 dark:border-amber-900/50 bg-amber-50/20 dark:bg-amber-950/10 shadow-sm' : 'border-indigo-100 hover:border-indigo-300 shadow-sm'}`}
                                                                    >
                                                                        <div className="flex justify-between items-start mb-4">
                                                                            <div className="flex items-center gap-3">
                                                                                <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${table.isActive ? 'bg-indigo-50 text-indigo-600' : 'bg-gray-100 text-gray-400'}`}>
                                                                                    <LayoutDashboard size={20} />
                                                                                </div>
                                                                                <div>
                                                                                    <p className={`font-black ${theme.textPrimary}`}>{table.tableNumber}</p>
                                                                                    <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest flex items-center gap-1">
                                                                                        <Users size={10} /> {table.capacity} Capacity
                                                                                    </p>
                                                                                </div>
                                                                            </div>
                                                                            
                                                                            <button
                                                                                onClick={() => handleToggleTableStatus(table)}
                                                                                className={`p-2 rounded-lg transition-colors ${table.isActive ? 'text-indigo-600 hover:bg-indigo-50' : 'text-gray-400 hover:bg-gray-100'}`}
                                                                                title={table.isActive ? "Active in system (Click to deactivate)" : "Inactive in system (Click to activate)"}
                                                                            >
                                                                                {table.isActive ? <Monitor size={18} /> : <MonitorOff size={18} />}
                                                                            </button>
                                                                        </div>

                                                                        <div className="flex items-center justify-between pt-4 border-t border-gray-50 dark:border-white/5">
                                                                            <span className={`text-[9px] font-black uppercase px-2 py-1 rounded-lg border ${
                                                                                table.status === 'OCCUPIED' ? 'bg-red-50 text-red-600 border-red-200 dark:bg-red-900/30 dark:text-red-300 dark:border-red-800' : 
                                                                                table.status === 'RESERVED' ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-900/30 dark:text-amber-300 dark:border-amber-800' : 
                                                                                'bg-emerald-50 text-emerald-600 border-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-300 dark:border-emerald-800'
                                                                            }`}>
                                                                                {table.status || 'AVAILABLE'}
                                                                            </span>
                                                                            
                                                                            <div className="flex items-center gap-1">
                                                                                {hasQrPermission && (
                                                                                    <button
                                                                                        type="button"
                                                                                        onClick={() => setQrTable(table)}
                                                                                        className="p-2 rounded-lg hover:bg-indigo-50 text-gray-400 hover:text-indigo-600 transition-colors cursor-pointer"
                                                                                        title={`Download QR for ${table.tableNumber}`}
                                                                                    >
                                                                                        <QrCode size={15} />
                                                                                    </button>
                                                                                )}
                                                                                {hasTableEdit && (
                                                                                    <button
                                                                                        onClick={() => handleEditTable(table)}
                                                                                        className={`p-2 rounded-lg hover:bg-indigo-50 text-gray-400 hover:text-indigo-600 transition-colors`}
                                                                                    >
                                                                                        <Edit2 size={14} />
                                                                                    </button>
                                                                                )}
                                                                            </div>
                                                                        </div>
                                                                    </div>
                                                                ))}
                                                            </div>
                                                        ) : (
                                                            <div className="p-12 text-center border-2 border-dashed border-gray-200 dark:border-white/5 rounded-[2rem]">
                                                                <p className="text-gray-400 font-bold italic text-sm">No tables added to this category yet.</p>
                                                            </div>
                                                        )}
                                                    </div>
                                                </td>
                                            </tr>
                                        )}
                                    </React.Fragment>
                                );
                            }) : (
                                <tr>
                                    <td colSpan={6} className="p-20 text-center text-gray-400 font-bold uppercase tracking-widest text-xs">
                                        {!branchId
                                            ? "Select a branch from the top bar to view dining categories."
                                            : "No categories found for this branch. Create one to begin."}
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                    </div>{/* end overflow-x-auto */}
                </div>{/* end desktop table */}

                {/* Pagination */}
                {totalCount > 0 && (
                    <div className={`flex flex-col sm:flex-row items-center justify-between gap-3 p-4 border-t ${theme.borderLight}`}>
                        <div className="flex items-center gap-3">
                            <span className={`text-[11px] font-black uppercase tracking-widest ${theme.textSecondary}`}>Show</span>
                            {/* Custom page size dropdown */}
                            <div ref={pageSizeRef} className="relative">
                                <button
                                    onClick={() => setPageSizeOpen(o => !o)}
                                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-black border transition-all ${theme.inputBg} ${theme.textPrimary} ${theme.borderLight} hover:opacity-80`}
                                >
                                    {pageSize}
                                    <ChevronDown size={12} className={`transition-transform duration-200 ${pageSizeOpen ? 'rotate-180' : ''}`} />
                                </button>
                                {pageSizeOpen && (
                                    <div className={`absolute bottom-full mb-1 left-0 z-50 rounded-2xl shadow-xl border overflow-hidden min-w-[70px] ${theme.surfaceBg} ${theme.borderLight}`}>
                                        {PAGE_SIZE_OPTIONS.map(size => (
                                            <button
                                                key={size}
                                                onClick={() => handlePageSizeChange(size)}
                                                className={`w-full px-4 py-2 text-[12px] font-black text-left transition-all ${size === pageSize ? 'bg-indigo-500 text-white' : `${theme.textPrimary} hover:bg-indigo-500/10`}`}
                                            >
                                                {size}
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>
                            <span className={`text-[11px] font-black uppercase tracking-widest ${theme.textSecondary}`}>of {totalCount}</span>
                            <span className={`text-[11px] font-black uppercase tracking-widest ${theme.textSecondary}`}>· Page {currentPage} of {totalPages}</span>
                        </div>
                        {totalPages > 1 && (
                            <div className="flex gap-2">
                                <button
                                    disabled={currentPage === 1 || isLoading}
                                    onClick={() => handlePageChange(currentPage - 1)}
                                    className={`px-4 py-2 font-black text-[11px] uppercase tracking-widest rounded-xl disabled:opacity-30 transition-all ${theme.textPrimary} ${theme.pageBg} hover:opacity-80 active:scale-95 shadow-sm border ${theme.borderLight}`}
                                >Previous</button>
                                <button
                                    disabled={currentPage === totalPages || isLoading}
                                    onClick={() => handlePageChange(currentPage + 1)}
                                    className={`px-4 py-2 font-black text-[11px] uppercase tracking-widest rounded-xl disabled:opacity-30 transition-all ${theme.textPrimary} ${theme.pageBg} hover:opacity-80 active:scale-95 shadow-sm border ${theme.borderLight}`}
                                >Next</button>
                            </div>
                        )}
                    </div>
                )}
            </div>

            <DiningCategoryDialog
                isOpen={isCategoryDialogOpen}
                onClose={() => setIsCategoryDialogOpen(false)}
                onSuccess={fetchData}
                category={editingCategory}
                shopId={shopId}
                branchId={branchId}
            />

            <TableDialog
                isOpen={isTableDialogOpen}
                onClose={() => setIsTableDialogOpen(false)}
                onSuccess={fetchData}
                table={editingTable}
                categories={categories}
                shopId={shopId}
                branchId={branchId}
                initialCategoryId={activeCategoryIdForTable}
            />

            {/* Per-Table QR Modal (gated by Dining Hall permission) */}
            {qrTable && Boolean(tableQrUrl) && (
                <div
                    className="fixed inset-0 z-[120] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
                    onClick={() => setQrTable(null)}
                >
                    <div
                        className={`${theme.surfaceBg} border ${theme.borderLight} rounded-3xl shadow-2xl w-full max-w-sm p-6 space-y-4`}
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="flex items-center justify-between">
                            <div>
                                <h3 className={`text-lg font-black ${theme.textHeading}`}>Table {qrTable.tableNumber} QR</h3>
                                <p className={`text-xs font-semibold ${theme.textMuted}`}>
                                    Customers scan to order directly for this table
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setQrTable(null)}
                                className={`p-2 rounded-full ${theme.pageBg} ${theme.textMuted} hover:text-red-500 cursor-pointer`}
                            >
                                <X size={18} />
                            </button>
                        </div>

                        <div ref={tableQrRef} className="bg-white p-5 rounded-2xl border border-slate-200 flex flex-col items-center justify-center gap-2">
                            <QRCodeCanvas
                                value={tableQrUrl}
                                size={210}
                                level="H"
                                includeMargin={false}
                            />
                            <span className="px-3 py-0.5 rounded-full bg-indigo-50 text-indigo-700 text-xs font-black">
                                Table: {qrTable.tableNumber}
                            </span>
                            <span className="text-[11px] font-bold text-slate-500 text-center break-all">
                                {organization?.businessName || organization?.name || 'Digital Menu'}
                            </span>
                        </div>

                        <div className="flex gap-2">
                            <button
                                type="button"
                                onClick={handleDownloadTableQr}
                                className="flex-1 py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
                            >
                                <Download size={15} />
                                <span>Download QR</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    navigator.clipboard?.writeText(tableQrUrl);
                                    toast.success(`Table ${qrTable.tableNumber} link copied`);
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

export default DiningCategoryList;
