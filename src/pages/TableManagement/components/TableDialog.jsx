import React, { useState, useEffect } from 'react';
import { useTheme } from '../../../context/ThemeContext';
import { tableService } from '../../../services/api';
import { toast } from 'react-hot-toast';
import { X } from 'lucide-react';
import CommonSelect from '../../../components/ui/CommonSelect';
import TableVisualPreview from './TableVisualPreview';

const DINING_EXPERIENCES = [
    'Standard', 'Couple', 'Family', 'VIP', 'Private', 'Group',
    'Outdoor', 'Rooftop', 'Counter', 'Lounge', 'Communal',
    'Majlis / Floor', 'Solo', 'Window-side', 'Business'
];
const TABLE_SHAPES = ['Rectangle', 'Square', 'Round', 'Oval', 'Semicircular', 'Hexagonal', 'L-Shaped', 'U-Shaped', 'Custom'];
const SEATING_TYPES = ['Chair', 'Bench', 'Sofa', 'Booth', 'Stool', 'Floor Cushion', 'Desk', 'Picnic Table', 'Mixed'];
const ENVIRONMENTS = ['Indoor', 'Outdoor', 'Rooftop', 'Garden', 'Balcony'];
const CLIMATE_CONTROLS = ['Non-AC', 'AC', 'Open Air'];
const PRIVACY_LEVELS = ['Open', 'Semi-Private', 'Private Cabin'];
const SERVICE_TYPES = ['Regular', 'Buffet', 'Self-Service', 'Fine Dining'];
const POSITIONS = ['Centre', 'Window-side', 'Corner', 'Poolside', 'Seaside'];
const BOOKING_TYPES = ['Entire Table', 'Individual Seat', 'Both'];
const SHARING_POLICIES = ['Exclusive', 'Shared', 'Splittable'];
const PRICING_CATEGORIES = ['Regular', 'Premium', 'Luxury'];

const INITIAL_FORM = {
    tableNumber: 'Table 01',
    capacity: 4,
    minGuests: 1,
    diningCategoryId: '',
    diningExperience: 'Standard',
    shape: 'Rectangle',
    seatingType: 'Chair',
    environment: 'Indoor',
    climateControl: 'Non-AC',
    privacy: 'Open',
    serviceType: 'Regular',
    position: 'Centre',
    bookingType: 'Entire Table',
    sharingPolicy: 'Exclusive',
    pricingCategory: 'Regular',
    allowSplit: true,
    allowMerge: true,
    wheelchairAccessible: false,
    seatPositions: [],
};

const TableDialog = ({ isOpen, onClose, onSuccess, table, categories, shopId, branchId, initialCategoryId }) => {
    const { theme } = useTheme();
    const [loading, setLoading] = useState(false);
    const [formData, setFormData] = useState(INITIAL_FORM);

    useEffect(() => {
        if (table) {
            setFormData({
                ...INITIAL_FORM,
                tableNumber: table.tableNumber || '',
                capacity: table.capacity || 4,
                minGuests: table.minGuests || 1,
                diningCategoryId: table.diningCategoryId?._id || table.diningCategoryId || '',
                diningExperience: table.diningExperience || 'Standard',
                shape: table.shape || 'Rectangle',
                seatingType: table.seatingType || 'Chair',
                environment: table.environment || 'Indoor',
                climateControl: table.climateControl || 'Non-AC',
                privacy: table.privacy || 'Open',
                serviceType: table.serviceType || 'Regular',
                position: table.position || 'Centre',
                bookingType: table.bookingType || 'Entire Table',
                sharingPolicy: table.sharingPolicy || 'Exclusive',
                pricingCategory: table.pricingCategory || 'Regular',
                allowSplit: table.allowSplit !== undefined ? Boolean(table.allowSplit) : true,
                allowMerge: table.allowMerge !== undefined ? Boolean(table.allowMerge) : true,
                wheelchairAccessible: Boolean(table.wheelchairAccessible),
                seatPositions: Array.isArray(table.seatPositions) ? table.seatPositions : [],
            });
        } else {
            const firstCatId = initialCategoryId || categories?.[0]?._id || '';
            const firstCat = (categories || []).find((c) => String(c._id) === String(firstCatId));
            setFormData({
                ...INITIAL_FORM,
                diningCategoryId: firstCatId,
                climateControl: firstCat?.environment === 'AC' ? 'AC' : 'Non-AC',
            });
        }
    }, [table, categories, isOpen, initialCategoryId]);

    const handleChange = (e) => {
        const { name, value, type, checked } = e.target;
        if (type === 'checkbox') {
            setFormData(prev => ({ ...prev, [name]: checked }));
            return;
        }
        if (name === 'capacity' || name === 'minGuests') {
            if (value === '') {
                setFormData(prev => ({ ...prev, [name]: '' }));
                return;
            }
            const parsed = parseInt(value, 10);
            if (isNaN(parsed) || parsed < 1) {
                setFormData(prev => ({ ...prev, [name]: 1 }));
                return;
            }
            if (parsed > 100) {
                setFormData(prev => ({ ...prev, [name]: 100 }));
                return;
            }
            setFormData(prev => ({ ...prev, [name]: parsed }));
            return;
        }
        setFormData(prev => ({ ...prev, [name]: value }));
    };

    const handleBlur = (e) => {
        const { name, value } = e.target;
        if (name === 'capacity' || name === 'minGuests') {
            if (!value || parseInt(value, 10) < 1) {
                setFormData(prev => ({ ...prev, [name]: 1 }));
            } else if (parseInt(value, 10) > 100) {
                setFormData(prev => ({ ...prev, [name]: 100 }));
            }
        }
    };

    const handleSubmit = async (e) => {
        e.preventDefault();

        if (!formData.tableNumber?.trim()) {
            toast.error('Table name / number is required');
            return;
        }
        if (!formData.diningCategoryId) {
            toast.error('Please select a dining category');
            return;
        }
        if (!formData.capacity || parseInt(formData.capacity, 10) < 1 || parseInt(formData.capacity, 10) > 100) {
            toast.error('Table capacity must be between 1 and 100');
            return;
        }

        setLoading(true);

        const payload = {
            ...formData,
            tableNumber: formData.tableNumber.trim(),
            capacity: Math.min(100, Math.max(1, parseInt(formData.capacity, 10) || 1)),
            minGuests: Math.min(100, Math.max(1, parseInt(formData.minGuests, 10) || 1)),
            accessibility: formData.wheelchairAccessible ? 'Wheelchair Accessible' : 'Standard',
            shopId,
            branchId,
        };

        try {
            if (table) {
                await tableService.updateTable(table._id, payload);
                toast.success('Table updated successfully');
            } else {
                await tableService.createTable(payload);
                toast.success('Table created successfully');
            }
            onSuccess();
            onClose();
        } catch (error) {
            toast.error(error.message || 'Failed to save table');
        } finally {
            setLoading(false);
        }
    };

    if (!isOpen) return null;

    const selectDropdown = (name, optionsList, searchable = false) => (
        <CommonSelect
            options={optionsList}
            value={formData[name]}
            onChange={(val) => setFormData(prev => ({ ...prev, [name]: val }))}
            searchable={searchable}
            size="sm"
            className="w-full"
        />
    );
    const selectClass = `w-full px-3 py-2 rounded-xl border ${theme.inputBorder} ${theme.inputBg} ${theme.inputText} ${theme.inputFocus} text-xs font-semibold outline-none transition-shadow`;
    const labelClass = `block text-[11px] font-bold uppercase tracking-wider mb-1.5 ${theme.textSecondary}`;

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-4">
            <div className={`w-full max-w-5xl rounded-2xl ${theme.cardBg} ${theme.borderLight} border shadow-xl flex flex-col max-h-[92vh]`}>
                {/* Header */}
                <div className={`p-4 border-b ${theme.borderLight} flex justify-between items-center bg-gray-50/50 dark:bg-white/5 rounded-t-2xl shrink-0`}>
                    <h2 className={`text-lg font-bold tracking-tight ${theme.textPrimary}`}>
                        {table ? 'Edit Table' : 'Create Table'}
                    </h2>
                    <button
                        type="button"
                        onClick={onClose}
                        className={`p-2 rounded-full hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors ${theme.textSecondary}`}
                    >
                        <X size={18} />
                    </button>
                </div>

                {/* Two-Column Body: Editable Form (Left) + Fixed Side Preview (Right) */}
                <div className="flex-1 overflow-hidden grid grid-cols-1 lg:grid-cols-12">
                    <form onSubmit={handleSubmit} className="lg:col-span-7 p-4 sm:p-5 overflow-y-auto space-y-4">
                    {/* 1. Basic Information */}
                    <div className="space-y-3">
                        <p className={`text-xs font-black uppercase tracking-widest ${theme.textHeading}`}>
                            Basic Information
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                            <div>
                                <label className={labelClass}>Table Name / Number</label>
                                <input
                                    type="text"
                                    name="tableNumber"
                                    value={formData.tableNumber}
                                    onChange={handleChange}
                                    required
                                    className={`w-full px-3.5 py-2 rounded-xl border ${theme.inputBorder} ${theme.inputBg} ${theme.inputText} ${theme.inputFocus} text-sm outline-none transition-shadow`}
                                    placeholder="e.g. Table 01, T1"
                                />
                            </div>
                            <div>
                                <label className={labelClass}>Dining Category (Area)</label>
                                <CommonSelect
                                    options={categories}
                                    value={formData.diningCategoryId}
                                    onChange={(selectedId) => setFormData(prev => ({ ...prev, diningCategoryId: selectedId }))}
                                    placeholder="Select category"
                                    searchPlaceholder="Search categories..."
                                    labelKey="name"
                                    valueKey="_id"
                                    required
                                    className="w-full"
                                    renderOption={(cat) => (
                                        <div className={`font-bold ${theme.textPrimary}`}>
                                            {cat.name} <span className="text-xs opacity-70">({cat.environment === "AC" ? "AC" : "Non-AC"})</span>
                                        </div>
                                    )}
                                />
                            </div>
                            <div>
                                <label className={labelClass}>Dining Experience</label>
                                {selectDropdown('diningExperience', DINING_EXPERIENCES, true)}
                            </div>
                            <div>
                                <label className={labelClass}>Table Shape</label>
                                {selectDropdown('shape', TABLE_SHAPES, true)}
                            </div>
                            <div>
                                <label className={labelClass}>Seating Type</label>
                                {selectDropdown('seatingType', SEATING_TYPES, true)}
                            </div>
                            <div className="grid grid-cols-2 gap-2.5">
                                <div>
                                    <label className={labelClass}>Max Capacity</label>
                                    <input
                                        type="number"
                                        name="capacity"
                                        value={formData.capacity}
                                        onChange={handleChange}
                                        onBlur={handleBlur}
                                        min="1"
                                        max="100"
                                        required
                                        className={selectClass}
                                    />
                                </div>
                                <div>
                                    <label className={labelClass}>Min Guests</label>
                                    <input
                                        type="number"
                                        name="minGuests"
                                        value={formData.minGuests}
                                        onChange={handleChange}
                                        onBlur={handleBlur}
                                        min="1"
                                        max="100"
                                        className={selectClass}
                                    />
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* 2. Dining Environment & Classifications */}
                    <div className={`space-y-3 pt-4 border-t ${theme.borderLight}`}>
                        <p className={`text-xs font-black uppercase tracking-widest ${theme.textHeading}`}>
                            Dining Environment &amp; Classifications
                        </p>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                            <div>
                                <label className={labelClass}>Environment</label>
                                {selectDropdown('environment', ENVIRONMENTS)}
                            </div>
                            <div>
                                <label className={labelClass}>Climate Control</label>
                                {selectDropdown('climateControl', CLIMATE_CONTROLS)}
                            </div>
                            <div>
                                <label className={labelClass}>Privacy</label>
                                {selectDropdown('privacy', PRIVACY_LEVELS)}
                            </div>
                            <div>
                                <label className={labelClass}>Service Type</label>
                                {selectDropdown('serviceType', SERVICE_TYPES)}
                            </div>
                            <div>
                                <label className={labelClass}>Position</label>
                                {selectDropdown('position', POSITIONS)}
                            </div>
                            <div>
                                <label className={labelClass}>Booking Type</label>
                                {selectDropdown('bookingType', BOOKING_TYPES)}
                            </div>
                            <div>
                                <label className={labelClass}>Sharing Policy</label>
                                {selectDropdown('sharingPolicy', SHARING_POLICIES)}
                            </div>
                            <div>
                                <label className={labelClass}>Pricing Tier</label>
                                {selectDropdown('pricingCategory', PRICING_CATEGORIES)}
                            </div>
                        </div>
                    </div>

                    {/* 3. Table Permissions */}
                    <div className={`space-y-2.5 pt-4 border-t ${theme.borderLight}`}>
                        <p className={`text-xs font-black uppercase tracking-widest ${theme.textHeading}`}>
                            Table Permissions
                        </p>
                        <div className="flex flex-wrap gap-4 text-xs font-semibold">
                            <label className={`inline-flex items-center gap-2 cursor-pointer ${theme.textPrimary}`}>
                                <input
                                    type="checkbox"
                                    name="allowSplit"
                                    checked={formData.allowSplit}
                                    onChange={handleChange}
                                    className="w-4 h-4 accent-indigo-600 rounded"
                                />
                                <span>Allow table splitting</span>
                            </label>
                            <label className={`inline-flex items-center gap-2 cursor-pointer ${theme.textPrimary}`}>
                                <input
                                    type="checkbox"
                                    name="allowMerge"
                                    checked={formData.allowMerge}
                                    onChange={handleChange}
                                    className="w-4 h-4 accent-indigo-600 rounded"
                                />
                                <span>Allow table merging</span>
                            </label>
                            <label className={`inline-flex items-center gap-2 cursor-pointer ${theme.textPrimary}`}>
                                <input
                                    type="checkbox"
                                    name="wheelchairAccessible"
                                    checked={formData.wheelchairAccessible}
                                    onChange={handleChange}
                                    className="w-4 h-4 accent-indigo-600 rounded"
                                />
                                <span>Wheelchair accessible</span>
                            </label>
                        </div>
                    </div>
                    </form>

                    {/* Side Preview Panel (always visible without scrolling on desktop) */}
                    <div className={`lg:col-span-5 p-4 sm:p-5 border-t lg:border-t-0 lg:border-l ${theme.borderLight} overflow-y-auto lg:overflow-hidden flex flex-col`}>
                        <TableVisualPreview
                            tableNumber={formData.tableNumber}
                            shape={formData.shape}
                            seatingType={formData.seatingType}
                            capacity={formData.capacity}
                            diningExperience={formData.diningExperience}
                            environment={formData.environment}
                            climateControl={formData.climateControl}
                            privacy={formData.privacy}
                            position={formData.position}
                            bookingType={formData.bookingType}
                            allowSplit={formData.allowSplit}
                            allowMerge={formData.allowMerge}
                            seatPositions={formData.seatPositions}
                            onSeatPositionsChange={(nextPositions) =>
                                setFormData(prev => ({ ...prev, seatPositions: nextPositions }))
                            }
                        />
                    </div>
                </div>

                {/* Footer */}
                <div className={`p-4 border-t ${theme.borderLight} bg-gray-50/50 dark:bg-white/5 rounded-b-2xl flex justify-end gap-3 shrink-0`}>
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={loading}
                        className={`px-5 py-2.5 rounded-xl font-medium ${theme.textSecondary} hover:${theme.textPrimary} hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors`}
                    >
                        Cancel
                    </button>
                    <button
                        type="button"
                        onClick={handleSubmit}
                        disabled={loading}
                        className={`px-5 py-2.5 rounded-xl font-medium ${theme.buttonBg} ${theme.buttonText} hover:opacity-90 transition-all flex items-center justify-center min-w-[100px]`}
                    >
                        {loading ? (
                            <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        ) : (
                            'Save Table'
                        )}
                    </button>
                </div>
            </div>
        </div>
    );
};

export default TableDialog;
