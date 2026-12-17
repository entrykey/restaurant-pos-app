import React, { useEffect, useMemo, useState } from 'react';
import { X, Printer, Wifi, Usb, Network, Loader2 } from 'lucide-react';
import CommonSelect from '../../components/ui/CommonSelect';

const CONNECTION_OPTIONS = [
    { key: 'lan', label: 'LAN (Ethernet)', icon: Network },
    { key: 'wifi', label: 'Wi-Fi', icon: Wifi },
    { key: 'usb', label: 'USB', icon: Usb },
];

const DEFAULT_FORM = {
    name: '',
    connectionType: 'lan',
    printerIp: '192.168.1.101',
    printerName: '',
    printerPort: 9100,
    paperWidthMm: 80,
    categoryIds: [],
    isDefault: false,
    copies: 1,
    autoCut: true,
    beepBuzzer: false,
    isActive: true,
};

const PrintStationModal = ({
    isOpen,
    onClose,
    theme,
    station = null,
    categories = [],
    onSave,
    isSaving = false,
}) => {
    const [form, setForm] = useState(DEFAULT_FORM);

    useEffect(() => {
        if (!isOpen) return;
        if (station) {
            setForm({
                name: station.name || '',
                connectionType: station.connectionType || 'lan',
                printerIp: station.printerIp || '',
                printerName: station.printerName || '',
                printerPort: station.printerPort || 9100,
                paperWidthMm: Number(station.paperWidthMm) === 58 ? 58 : 80,
                categoryIds: Array.isArray(station.categoryIds)
                    ? station.categoryIds.map((c) => String(c?._id || c))
                    : [],
                isDefault: Boolean(station.isDefault),
                copies: Number(station.copies) || 1,
                autoCut: station.autoCut !== false,
                beepBuzzer: Boolean(station.beepBuzzer),
                isActive: station.isActive !== false,
            });
        } else {
            setForm(DEFAULT_FORM);
        }
    }, [isOpen, station]);

    const categoryOptions = useMemo(
        () => (categories || []).map((cat) => ({
            label: cat.name,
            value: String(cat._id || cat.id),
        })),
        [categories]
    );

    if (!isOpen) return null;

    const toggleCategory = (catId) => {
        const idStr = String(catId);
        setForm((prev) => ({
            ...prev,
            categoryIds: prev.categoryIds.includes(idStr)
                ? prev.categoryIds.filter((id) => id !== idStr)
                : [...prev.categoryIds, idStr],
        }));
    };

    const handleSubmit = (e) => {
        e.preventDefault();
        if (!form.name.trim()) return;
        onSave?.({
            ...form,
            name: form.name.trim(),
            printerIp: form.printerIp.trim(),
            printerName: (form.printerName || form.name).trim(),
            printerPort: parseInt(form.printerPort, 10) || 9100,
            paperWidthMm: Number(form.paperWidthMm) === 58 ? 58 : 80,
            copies: Math.min(5, Math.max(1, parseInt(form.copies, 10) || 1)),
        });
    };

    return (
        <div
            className="fixed inset-0 z-[130] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
            onClick={() => !isSaving && onClose?.()}
        >
            <div
                className={`${theme.surfaceBg} border ${theme.borderLight} rounded-3xl shadow-2xl w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden`}
                onClick={(e) => e.stopPropagation()}
            >
                <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-2xl bg-indigo-500/10 text-indigo-600 flex items-center justify-center">
                            <Printer size={20} />
                        </div>
                        <div>
                            <h3 className={`text-base font-black ${theme.textHeading}`}>
                                {station ? `Edit ${station.name}` : 'Add Print Station'}
                            </h3>
                            <p className={`text-xs ${theme.textMuted}`}>
                                Map item categories to a kitchen or counter printer
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={() => !isSaving && onClose?.()}
                        className={`p-2 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 ${theme.textMuted} cursor-pointer`}
                    >
                        <X size={18} />
                    </button>
                </div>

                <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                            <label className={`text-[10px] font-black uppercase tracking-widest ${theme.textMuted} block mb-1.5`}>
                                Station Name *
                            </label>
                            <input
                                type="text"
                                required
                                value={form.name}
                                onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                                placeholder="e.g. Main Kitchen, Juice Counter"
                                className={`w-full px-3.5 py-2.5 rounded-xl border ${theme.borderLight} ${theme.inputBg} ${theme.inputText} text-xs font-bold outline-none focus:border-indigo-500`}
                            />
                        </div>

                        <div>
                            <label className={`text-[10px] font-black uppercase tracking-widest ${theme.textMuted} block mb-1.5`}>
                                Paper Width
                            </label>
                            <div className="grid grid-cols-2 gap-2">
                                {[58, 80].map((w) => (
                                    <button
                                        key={w}
                                        type="button"
                                        onClick={() => setForm((p) => ({ ...p, paperWidthMm: w }))}
                                        className={`py-2.5 rounded-xl text-xs font-black border cursor-pointer transition-all ${
                                            form.paperWidthMm === w
                                                ? 'bg-indigo-600 text-white border-indigo-600'
                                                : `${theme.borderLight} ${theme.textSecondary}`
                                        }`}
                                    >
                                        {w} mm
                                    </button>
                                ))}
                            </div>
                        </div>
                    </div>

                    <div>
                        <label className={`text-[10px] font-black uppercase tracking-widest ${theme.textMuted} block mb-1.5`}>
                            Connection Type
                        </label>
                        <div className="grid grid-cols-3 gap-2">
                            {CONNECTION_OPTIONS.map(({ key, label, icon: Icon }) => (
                                <button
                                    key={key}
                                    type="button"
                                    onClick={() => setForm((p) => ({ ...p, connectionType: key }))}
                                    className={`p-2.5 rounded-xl text-xs font-bold border flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                                        form.connectionType === key
                                            ? 'bg-indigo-50 dark:bg-indigo-950/40 border-indigo-600 text-indigo-700 dark:text-indigo-300'
                                            : `${theme.borderLight} ${theme.textSecondary}`
                                    }`}
                                >
                                    <Icon size={14} />
                                    <span>{label}</span>
                                </button>
                            ))}
                        </div>
                    </div>

                    {form.connectionType !== 'usb' ? (
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div className="sm:col-span-2">
                                <label className={`text-[10px] font-black uppercase tracking-widest ${theme.textMuted} block mb-1.5`}>
                                    Printer IP Address
                                </label>
                                <input
                                    type="text"
                                    value={form.printerIp}
                                    onChange={(e) => setForm((p) => ({ ...p, printerIp: e.target.value }))}
                                    placeholder="192.168.1.101"
                                    className={`w-full px-3.5 py-2.5 rounded-xl border ${theme.borderLight} ${theme.inputBg} ${theme.inputText} text-xs font-bold outline-none focus:border-indigo-500`}
                                />
                            </div>
                            <div>
                                <label className={`text-[10px] font-black uppercase tracking-widest ${theme.textMuted} block mb-1.5`}>
                                    Port
                                </label>
                                <input
                                    type="number"
                                    value={form.printerPort}
                                    onChange={(e) => setForm((p) => ({ ...p, printerPort: e.target.value }))}
                                    placeholder="9100"
                                    className={`w-full px-3.5 py-2.5 rounded-xl border ${theme.borderLight} ${theme.inputBg} ${theme.inputText} text-xs font-bold outline-none focus:border-indigo-500`}
                                />
                            </div>
                        </div>
                    ) : (
                        <div>
                            <label className={`text-[10px] font-black uppercase tracking-widest ${theme.textMuted} block mb-1.5`}>
                                System USB Printer Name
                            </label>
                            <input
                                type="text"
                                value={form.printerName}
                                onChange={(e) => setForm((p) => ({ ...p, printerName: e.target.value }))}
                                placeholder="e.g. POS-80C"
                                className={`w-full px-3.5 py-2.5 rounded-xl border ${theme.borderLight} ${theme.inputBg} ${theme.inputText} text-xs font-bold outline-none focus:border-indigo-500`}
                            />
                        </div>
                    )}

                    {/* Assigned Categories (Common Multi-Select Searchable Dropdown) */}
                    <div>
                        <div className="flex items-center justify-between mb-1.5">
                            <label className={`text-[10px] font-black uppercase tracking-widest ${theme.textMuted}`}>
                                Assigned Item Categories ({form.categoryIds.length} selected)
                            </label>
                            {form.categoryIds.length > 0 && (
                                <button
                                    type="button"
                                    onClick={() => setForm((p) => ({ ...p, categoryIds: [] }))}
                                    className="text-[11px] font-bold text-indigo-600 hover:underline cursor-pointer"
                                >
                                    Clear all
                                </button>
                            )}
                        </div>
                        <CommonSelect
                            multiple
                            searchable
                            size="sm"
                            options={categoryOptions}
                            value={form.categoryIds}
                            onChange={(nextIds) => setForm((p) => ({ ...p, categoryIds: nextIds }))}
                            placeholder={categories.length === 0 ? 'No item categories found' : 'Select item categories...'}
                            searchPlaceholder="Search categories..."
                            disabled={categories.length === 0}
                        />
                        {form.categoryIds.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 mt-2">
                                {form.categoryIds.map((cid) => {
                                    const matched = categoryOptions.find((o) => o.value === String(cid));
                                    return (
                                        <span
                                            key={cid}
                                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 text-[11px] font-bold border border-indigo-200 dark:border-indigo-800"
                                        >
                                            <span>{matched?.label || 'Category'}</span>
                                            <button
                                                type="button"
                                                onClick={() => toggleCategory(cid)}
                                                className="hover:text-red-500 cursor-pointer"
                                                aria-label="Remove category"
                                            >
                                                <X size={11} />
                                            </button>
                                        </span>
                                    );
                                })}
                            </div>
                        )}
                    </div>

                    {/* Copies & Flags */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                        <div>
                            <label className={`text-[10px] font-black uppercase tracking-widest ${theme.textMuted} block mb-1.5`}>
                                Copies per KOT
                            </label>
                            <input
                                type="number"
                                min={1}
                                max={5}
                                value={form.copies}
                                onChange={(e) => setForm((p) => ({ ...p, copies: e.target.value }))}
                                className={`w-full px-3.5 py-2 rounded-xl border ${theme.borderLight} ${theme.inputBg} ${theme.inputText} text-xs font-bold outline-none focus:border-indigo-500`}
                            />
                        </div>
                        <div className="flex flex-col justify-center gap-2 pt-3 sm:pt-4">
                            <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
                                <input
                                    type="checkbox"
                                    checked={form.isDefault}
                                    onChange={(e) => setForm((p) => ({ ...p, isDefault: e.target.checked }))}
                                    className="rounded border-slate-300 text-indigo-600"
                                />
                                <span className={theme.textPrimary}>Default KOT Station (fallback for unassigned categories)</span>
                            </label>
                        </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2 pt-1">
                        <label className={`p-2.5 rounded-xl border ${theme.borderLight} flex items-center gap-2 text-xs font-bold cursor-pointer`}>
                            <input
                                type="checkbox"
                                checked={form.autoCut}
                                onChange={(e) => setForm((p) => ({ ...p, autoCut: e.target.checked }))}
                            />
                            <span className={theme.textPrimary}>Auto Cut</span>
                        </label>
                        <label className={`p-2.5 rounded-xl border ${theme.borderLight} flex items-center gap-2 text-xs font-bold cursor-pointer`}>
                            <input
                                type="checkbox"
                                checked={form.beepBuzzer}
                                onChange={(e) => setForm((p) => ({ ...p, beepBuzzer: e.target.checked }))}
                            />
                            <span className={theme.textPrimary}>Buzzer</span>
                        </label>
                        <label className={`p-2.5 rounded-xl border ${theme.borderLight} flex items-center gap-2 text-xs font-bold cursor-pointer`}>
                            <input
                                type="checkbox"
                                checked={form.isActive}
                                onChange={(e) => setForm((p) => ({ ...p, isActive: e.target.checked }))}
                            />
                            <span className={theme.textPrimary}>Enabled</span>
                        </label>
                    </div>

                    <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
                        <button
                            type="button"
                            disabled={isSaving}
                            onClick={onClose}
                            className={`px-4 py-2.5 rounded-xl border ${theme.borderLight} ${theme.textPrimary} text-xs font-bold cursor-pointer`}
                        >
                            Cancel
                        </button>
                        <button
                            type="submit"
                            disabled={isSaving || !form.name.trim()}
                            className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                            {isSaving && <Loader2 size={14} className="animate-spin" />}
                            <span>{station ? 'Save Changes' : 'Create Station'}</span>
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
};

export default PrintStationModal;
