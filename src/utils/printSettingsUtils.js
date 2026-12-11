import { settingService } from '../services/api';
import { api } from '../services/api';
import { printBill, printBillA4 } from './print';
import { BARCODE_PRINT_SETTINGS_KEY, mergeBarcodePrintSettings } from '../config/barcodePrintSettings';
import {
    BILL_PRINT_SETTINGS_KEY,
    PURCHASE_INVOICE_SETTINGS_KEY,
    HARDWARE_PRINTER_SETTINGS_KEY,
    mergeBillPrintSettings,
    mergePurchaseInvoiceSettings,
    mergeHardwarePrinterSettings,
} from '../config/billPrintSettings';
import { getOrderPaymentDetails } from './paymentUtils';

export const loadBarcodePrintSettings = async (shopId, branchId) => {
    try {
        const response = await settingService.getSettingByKey(BARCODE_PRINT_SETTINGS_KEY, shopId, branchId);
        return mergeBarcodePrintSettings({}, response?.value);
    } catch {
        return mergeBarcodePrintSettings({}, null);
    }
};

export const loadBillPrintSettings = async (shopId, branchId) => {
    try {
        const response = await settingService.getSettingByKey(BILL_PRINT_SETTINGS_KEY, shopId, branchId);
        return mergeBillPrintSettings(response?.value);
    } catch {
        return mergeBillPrintSettings(null);
    }
};

export const loadPurchaseInvoiceSettings = async (shopId, branchId) => {
    try {
        const response = await settingService.getSettingByKey(PURCHASE_INVOICE_SETTINGS_KEY, shopId, branchId);
        return mergePurchaseInvoiceSettings(response?.value);
    } catch {
        return mergePurchaseInvoiceSettings(null);
    }
};

export const loadHardwarePrinterSettings = async (shopId, branchId) => {
    try {
        const response = await settingService.getSettingByKey(HARDWARE_PRINTER_SETTINGS_KEY, shopId, branchId);
        const merged = mergeHardwarePrinterSettings(response?.value);
        if (branchId) {
            try {
                localStorage.setItem(`pos_hardware_printer_${branchId}`, JSON.stringify(merged));
            } catch (e) {}
        }
        return merged;
    } catch {
        return mergeHardwarePrinterSettings(null);
    }
};

export const getHardwarePrinterSettingsCached = (branchId) => {
    try {
        const resolvedBranchId = branchId || localStorage.getItem('pos_activeBranchId') || localStorage.getItem('pos_branchId') || null;
        if (resolvedBranchId && resolvedBranchId !== 'null' && resolvedBranchId !== 'undefined') {
            const raw = localStorage.getItem(`pos_hardware_printer_${resolvedBranchId}`);
            if (raw) return mergeHardwarePrinterSettings(JSON.parse(raw));
        }
        const fallback = localStorage.getItem('pos_hardware_printer_default');
        if (fallback) return mergeHardwarePrinterSettings(JSON.parse(fallback));
    } catch (e) {}
    return mergeHardwarePrinterSettings(null);
};

export const buildBillExtraInfo = (branch, organization) => ({
    gstNumber:
        branch?.taxProfile?.registrationNumber ||
        branch?.taxConfig?.gstin ||
        branch?.gstNumber ||
        branch?.gstin ||
        organization?.gstNumber ||
        organization?.gstin ||
        organization?.taxProfile?.registrationNumber ||
        '',
    taxSystem: branch?.taxProfile?.taxSystem || branch?.taxConfig?.taxSystem || organization?.defaultTaxSystem || 'GST',
    fssai:
        branch?.fssai ||
        branch?.fssaiNumber ||
        branch?.taxProfile?.fssai ||
        organization?.fssai ||
        organization?.fssaiNumber ||
        '',
    upiId: branch?.upiId || organization?.defaultUpiId || organization?.upiId || '',
    payeeName: organization?.businessName || organization?.name || branch?.name || 'Shop',
});

export const buildPrintHeader = ({ organization, branch, orderFromBackend, settings, currentUser }) => {
    const backendShop = orderFromBackend?.shopId || null;
    const backendBranch = orderFromBackend?.branchId || null;
    const activeBranch = backendBranch || branch || null;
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
        [city, state].filter(Boolean).join(', '),
        [country, pincode].filter(Boolean).join(' - '),
    ].filter(Boolean);

    const toAbsoluteLogoUrl = (logoUrl) => {
        if (!logoUrl) return null;
        if (/^https?:\/\//i.test(logoUrl)) return logoUrl;
        const base = (api?.defaults?.baseURL || '').replace(/\/api\/?$/, '');
        if (!base) return logoUrl;
        return `${base}${logoUrl.startsWith('/') ? '' : '/'}${logoUrl}`;
    };

    return {
        logoUrl: toAbsoluteLogoUrl(backendShop?.logoUrl || organization?.logoUrl || null),
        shopName: backendShop?.name || organization?.businessName || settings?.shopName || 'Shop',
        branchName: backendBranch?.name || activeBranch?.name || 'Branch',
        contact:
            activeBranch?.phone ||
            activeBranch?.contact ||
            activeBranch?.mobile ||
            backendShop?.ownerContact ||
            organization?.ownerContact ||
            settings?.shopPhone ||
            settings?.phone ||
            currentUser?.phone ||
            '',
        addressLines,
    };
};

export const printSaleOrder = async ({
    order,
    format,
    billSettings,
    header,
    extraInfo,
    formatCurrency,
    staffName,
    paymentMethod,
    paymentStatus,
}) => {
    const mergedSettings = mergeBillPrintSettings(billSettings);
    const printFormat = format || mergedSettings.defaultFormat || 'thermal';

    const backendItems = order?.items || [];
    const itemsForPrint = backendItems.map((it) => ({
        name: it?.itemId?.name || it?.itemName || it?.name || 'Item',
        qty: it?.quantity ?? 0,
        variant: it?.portionName || it?.variantName || it?.selectedVariant?.name || it?.variant || '',
        lineTotal: it?.totalAmount ?? (Number(it?.price || 0) * Number(it?.quantity || 0)),
    }));

    const payDetails = getOrderPaymentDetails(order);

    const totals = {
        subtotal: order?.subtotal ?? 0,
        discountAmount: order?.discountTotal ?? 0,
        taxAmount: order?.taxTotal ?? 0,
        taxBreakdown: order?.taxBreakdown ?? null,
        roundOff: 0,
        finalTotal: order?.grandTotal ?? 0,
        paidAmount: payDetails.paidAmount,
        remainingBalance: payDetails.balanceAmount,
        paymentStatus: payDetails.paymentStatus,
    };

    const orderType = order?.orderType;
    const isDirectOrWholesale = orderType === 'DIRECT_SALE' || orderType === 'WHOLESALE';
    const tableLabelName = (!isDirectOrWholesale && order?.tableId?.name)
        ? order.tableId.name
        : (!isDirectOrWholesale && orderType === 'TAKEAWAY' ? 'Takeaway' : '');

    const effectivePaymentMethod = payDetails.paidAmount > 0
        ? payDetails.paymentMethod
        : (payDetails.paymentStatus === 'PAID' ? (payDetails.paymentMethod || paymentMethod || 'CASH') : null);

    const printer = printFormat === 'a4' ? printBillA4 : printBill;
    printer({
        header,
        meta: {
            invoiceLabel: order?.invoiceNumber || '',
            orderLabel: order?.orderNumber || '',
            tableLabel: tableLabelName ? `Table: ${tableLabelName}` : '',
            customerLabel: order?.customerId?.name
                ? `${order.customerId.name}${order.customerId.phone ? ` (${order.customerId.phone})` : ''}`
                : (order?.customerName || ''),
            customer: order?.customerId || order?.customer,
            printedAt: new Date().toLocaleString(),
        },
        customer: order?.customerId || order?.customer,
        items: itemsForPrint,
        totals,
        offers: (order?.appliedOffers || []).map((o) => ({
            name: o.offerName || o.name,
            discount: o.discountAmount || o.discount || 0,
        })),
        staffName: order?.createdBy?.name || staffName || '',
        formatCurrency,
        billSettings: mergedSettings,
        extraInfo,
        paymentMethod: effectivePaymentMethod,
        paymentStatus: payDetails.paymentStatus,
        branchId: order?.branchId || null,
    });
};
