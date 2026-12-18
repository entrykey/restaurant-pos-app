import { buildUpiQrPrintHtml } from './upiQr';
import toast from 'react-hot-toast';
import { getHardwarePrinterSettingsCached } from './printSettingsUtils';
import { api } from '../services/api';

export function escapeHtml(input) {
  return String(input ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function getPrintDocumentHtml({ title = "", html, paperWidthMm = 80, baseFontSize = 12 }) {
  const trimmed = String(html || "").trimStart().toLowerCase();
  if (trimmed.startsWith("<!doctype") || trimmed.startsWith("<html")) {
    return html;
  }
  const safeWidth = Math.max(40, Number(paperWidthMm) || 80);
  const safeFont = Math.max(8, Number(baseFontSize) || 12);
  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(title)}</title>
    <style>
      @media print {
        @page { size: ${safeWidth}mm auto; margin: 0; }
        body { margin: 0; padding: 0; }
      }
      html, body { padding: 0; margin: 0; }
      body { 
        font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace; 
        font-weight: 600;
        font-size: ${safeFont}px;
        color: #000;
      }
      .paper { width: ${safeWidth}mm; font-size: ${safeFont}px; padding: 0 8px 12px; box-sizing: border-box; }
      .center { text-align: center; }
      .muted { color: #333; }
      .bold { font-weight: 900; }
      .tiny { font-size: 0.8em; line-height: 1.25; }
      .sm { font-size: 1em; line-height: 1.25; }
      .md { font-size: 1.2em; line-height: 1.3; }
      .lg { font-size: 1.4em; line-height: 1.2; }
      .row { display: flex; justify-content: space-between; gap: 8px; }
      .hr { border-top: 1px dashed #000; margin: 8px 0; }
      table { width: 100%; border-collapse: collapse; }
      th, td { padding: 5px 0; vertical-align: top; }
      th { font-size: 0.9em; border-bottom: 2px dashed #000; text-align: left; font-weight: 900; }
      td { font-size: 1em; font-weight: 700; }
      .right { text-align: right; }
      .wrap { word-break: break-word; }
      img.logo { 
        max-height: 120px; 
        max-width: ${safeWidth}mm; 
        object-fit: contain; 
        display: block; 
        margin: -8px auto 6px; 
        padding: 0;
      }
    </style>
  </head>
  <body>
    ${html}
  </body>
</html>`;
}

function removeExistingPrintFrame() {
  const existing = document.getElementById("__pos_print_iframe__");
  if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
}

function printViaIframe({ title = "", html, paperWidthMm = 80, baseFontSize = 12 }) {
  removeExistingPrintFrame();

  const iframe = document.createElement("iframe");
  iframe.id = "__pos_print_iframe__";
  iframe.style.position = "fixed";
  iframe.style.left = "-9999px";
  iframe.style.top = "0";
  iframe.style.width = "210mm";
  iframe.style.height = "297mm";
  iframe.style.border = "0";
  iframe.style.visibility = "hidden";
  iframe.setAttribute("aria-hidden", "true");

  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc) {
    removeExistingPrintFrame();
    return false;
  }

  doc.open();
  doc.write(getPrintDocumentHtml({ title, html, paperWidthMm, baseFontSize }));
  doc.close();

  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    removeExistingPrintFrame();
  };

  const doPrint = () => {
    try {
      if (!iframe || !iframe.contentWindow) return;
      iframe.contentWindow.addEventListener('afterprint', cleanup, { once: true });
      iframe.contentWindow.focus();
      iframe.contentWindow.print();
    } catch (e) {
      console.warn('Print failed:', e);
    } finally {
      setTimeout(cleanup, 60000);
    }
  };

  const waitForImages = () => {
    const images = Array.from(doc.images || []);
    const pending = images.filter((img) => !img.complete);
    if (!pending.length) {
      setTimeout(doPrint, 50);
      return;
    }
    let loaded = 0;
    const onDone = () => {
      loaded += 1;
      if (loaded >= pending.length) setTimeout(doPrint, 50);
    };
    pending.forEach((img) => {
      img.addEventListener('load', onDone);
      img.addEventListener('error', onDone);
    });
    setTimeout(doPrint, 1500);
  };

  waitForImages();
  return true;
}

function openPrintWindow({ title = "", html, paperWidthMm = 80, baseFontSize = 12 }) {
  const w = window.open("", "_blank", "noopener,noreferrer,width=420,height=720");
  if (!w) return false;

  try {
    w.document.open();
    w.document.write(getPrintDocumentHtml({ title, html, paperWidthMm, baseFontSize }));
    w.document.close();
  } catch (e) {
    console.warn('Print window write failed:', e);
    return false;
  }

  // Trigger print from the opened window
  try {
    w.focus();
    setTimeout(() => {
      try {
        w.print();
      } finally {
        setTimeout(() => {
          try { w.close(); } catch (e) { }
        }, 200);
      }
    }, 50);
  } catch (e) {
    // ignore
  }
  return true;
}

export async function sendSilentPrintJob({ printer, html, title, type = 'bill', meta = null, items = [], header = null, totals = null, paymentMethod = null, footerText = null, branchId = null, shopId = null }) {
  try {
    const activeBranchId = branchId || localStorage.getItem('pos_activeBranchId') || localStorage.getItem('pos_branchId') || null;
    const resolvedShopId = shopId || localStorage.getItem('pos_shopId') || null;

    const payload = {
      shopId: resolvedShopId || undefined,
      branchId: activeBranchId || undefined,
      ip: (printer?.ip && printer.ip.trim()) || undefined,
      port: printer?.port || 9100,
      paperWidthMm: printer?.paperWidthMm || 80,
      printerName: printer?.name || (type === 'bill' ? 'Counter Bill Printer' : 'Kitchen KOT Printer'),
      type,
      title,
      html,
      header: header || undefined,
      meta: {
        ...(meta || {}),
        ...(paymentMethod ? { paymentMethod } : {}),
        ...(footerText ? { footerText } : {}),
      },
      items,
      totals: totals || undefined,
      paymentMethod: paymentMethod || undefined,
      footerText: footerText || undefined,
      autoCut: printer?.autoCut !== false,
      beepBuzzer: printer?.beepBuzzer !== false,
      openCashDrawer: Boolean(printer?.openCashDrawer),
      timestamp: new Date().toISOString(),
    };

    // Always route through hosted backend print gateway / relay queue
    await api.post('/print/network', payload);

    const targetDesc = payload.ip ? `${payload.printerName} (${payload.ip}:${payload.port})` : payload.printerName;
    toast.success(`🖨️ Sent to ${targetDesc}!`, {
      id: `print-silent-${type}`,
      duration: 3000,
    });
    return true;
  } catch (err) {
    const errMsg = err?.response?.data?.message || err?.message || 'Print error';
    console.warn('Silent print dispatch error:', errMsg);
    toast.error(`Print failed: ${errMsg}`, { id: `print-err-${type}`, duration: 4000 });
    return false;
  }
}

async function sendCategoryKotJob({ items = [], meta = {}, kotPrintingMode = 'category', branchId = null }) {
  try {
    const activeBranchId = branchId || localStorage.getItem('pos_branchId') || null;
    const res = await api.post('/print/kot', {
      branchId: activeBranchId || undefined,
      kotPrintingMode,
      meta,
      items: (items || []).map((it) => ({
        itemId: it.itemId || it._id || it.id || undefined,
        itemName: it.name || it.itemName || 'Item',
        quantity: Number(it.qty ?? it.quantity) || 1,
        notes: it.notes || '',
        variant: it.variant || '',
      })),
    });
    const data = res?.data || {};
    if (data.skipped) {
      toast.error(data.message || 'No print station configured for KOT');
      return false;
    }
    const stationNames = (data.stationsUsed || []).map((s) => s.stationName).filter(Boolean).join(', ');
    toast.success(`🖨️ KOT routed${stationNames ? ` to ${stationNames}` : ''}!`, {
      id: 'print-silent-kot',
      duration: 3000,
    });
    return true;
  } catch (err) {
    const errMsg = err?.response?.data?.message || err?.message || 'Category KOT print error';
    console.warn('Category KOT dispatch error:', errMsg);
    toast.error(`Print failed: ${errMsg}`, { id: 'print-err-kot', duration: 4000 });
    return false;
  }
}

export function isMobileDevice() {
  if (typeof window === 'undefined' || !window.navigator) return false;
  return /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent || '');
}

export function printHtml({ title = "", html, printerType = 'bill', branchId = null, forceBrowser = false, meta = null, items = [], header = null, totals = null, paymentMethod = null, footerText = null, paperWidthMm = null, baseFontSize = null }) {
  const isMobile = isMobileDevice();
  const hwSettings = getHardwarePrinterSettingsCached(branchId);

  // Resolve target printer: for KOT, if kitchen printer is disabled or unconfigured, fall back to cashier printer (single printer mode)
  let targetPrinter = printerType === 'kot' ? hwSettings?.kitchenPrinter : hwSettings?.cashierPrinter;
  if (printerType === 'kot' && (!targetPrinter || targetPrinter.enabled === false)) {
    targetPrinter = hwSettings?.cashierPrinter;
  }

  const effectiveWidthMm = paperWidthMm || targetPrinter?.paperWidthMm || 80;
  const effectiveFontSize = baseFontSize || 12;

  const isNetworkPrinter = targetPrinter?.connectionType === 'lan' || targetPrinter?.connectionType === 'wifi';
  const hasValidIp = Boolean(targetPrinter?.ip && targetPrinter.ip.trim().length > 0);
  const isBrowserPreviewMode = hwSettings?.printMode === 'browser';

  const kotMode = hwSettings?.kotPrintingMode || 'single';
  const isCategoryKotMode = printerType === 'kot' && (kotMode === 'category' || kotMode === 'category_master');

  if (!forceBrowser && !isBrowserPreviewMode && isCategoryKotMode) {
    sendCategoryKotJob({
      items,
      meta,
      kotPrintingMode: kotMode,
      branchId,
    }).catch((err) => {
      console.warn('Category KOT dispatch error:', err);
    });
    return true;
  }

  // Dispatch via cloud relay / LAN socket if:
  // 1) Print Preview Dialog mode is NOT explicitly selected (printMode !== 'browser'), AND
  // 2) User is on a mobile device, OR target printer is a network printer (LAN/Wi-Fi with IP), OR silent print mode is active with IP
  if (!forceBrowser && !isBrowserPreviewMode && (isMobile || (targetPrinter && targetPrinter.enabled !== false && hasValidIp && (isNetworkPrinter || hwSettings?.printMode === 'silent')))) {
    sendSilentPrintJob({
      printer: { ...targetPrinter, paperWidthMm: effectiveWidthMm, bridgeUrl: hwSettings?.bridgeUrl },
      html,
      title,
      type: printerType,
      meta,
      items,
      header,
      totals,
      paymentMethod,
      footerText,
      branchId,
    }).catch((err) => {
      console.warn('Silent network print dispatch error:', err);
    });
    return true;
  }

  // USB / System printer (e.g. POS-80C on USB002): Prints via Windows printer driver
  const ok = printViaIframe({ title, html, paperWidthMm: effectiveWidthMm, baseFontSize: effectiveFontSize });
  if (ok) return true;

  // Fallback: try popup printing (may be blocked).
  const popupOk = openPrintWindow({ title, html, paperWidthMm: effectiveWidthMm, baseFontSize: effectiveFontSize });
  if (!popupOk) {
    alert("Printing blocked by the browser. Please allow popups or enable printing permissions for this site.");
    return false;
  }
  return true;
}

function resolveGstBreakdown(totals, extraInfo) {
  const tb = totals?.taxBreakdown;
  if (tb && (Number(tb.cgst) > 0 || Number(tb.sgst) > 0 || Number(tb.igst) > 0)) {
    return {
      cgst: Number(tb.cgst) || 0,
      sgst: Number(tb.sgst) || 0,
      igst: Number(tb.igst) || 0,
    };
  }
  if (Number(totals?.cgst) > 0 || Number(totals?.sgst) > 0 || Number(totals?.igst) > 0) {
    return {
      cgst: Number(totals?.cgst) || 0,
      sgst: Number(totals?.sgst) || 0,
      igst: Number(totals?.igst) || 0,
    };
  }
  const taxAmt = Number(totals?.taxAmount) || 0;
  const taxSys = String(extraInfo?.taxSystem || 'GST').toUpperCase();
  if (taxAmt > 0 && taxSys === 'GST') {
    const cgst = Math.round((taxAmt / 2) * 100) / 100;
    const sgst = Math.round((taxAmt - cgst) * 100) / 100;
    return { cgst, sgst, igst: 0 };
  }
  return null;
}

function buildHeaderHtml({ logoUrl, shopName, branchName, contact, addressLines, extraInfo, formatSettings }) {
  const settings = formatSettings || {};
  const parts = [];

  const defaultHeaderOrder = ['logo', 'shopName', 'branchName', 'address', 'contact', 'gstNumber', 'fssai'];
  const baseOrder = Array.isArray(settings.elementsOrder) && settings.elementsOrder.length > 0
    ? settings.elementsOrder
    : defaultHeaderOrder;
  const order = [...baseOrder, ...defaultHeaderOrder.filter((k) => !baseOrder.includes(k))];
  order.forEach((key) => {
    if (key === 'logo' && settings.includeLogo !== false && logoUrl) {
      parts.push(`<img class="logo" src="${escapeHtml(logoUrl)}" alt="logo" />`);
    }
    if (key === 'shopName' && settings.includeShopName !== false && shopName) {
      parts.push(`<div class="lg bold">${escapeHtml(shopName)}</div>`);
    }
    if (key === 'branchName' && settings.includeBranchName !== false && branchName) {
      parts.push(`<div class="md bold">${escapeHtml(branchName)}</div>`);
    }
    if (key === 'address' && settings.includeAddress !== false) {
      const addr = (addressLines || []).filter(Boolean).map(escapeHtml).join("<br/>");
      if (addr) parts.push(`<div class="tiny muted">${addr}</div>`);
    }
    if (key === 'contact' && settings.includeContact !== false && contact) {
      parts.push(`<div class="sm bold">${escapeHtml(contact)}</div>`);
    }
    if (key === 'gstNumber' && settings.includeGstNumber && extraInfo?.gstNumber) {
      const taxLabel = extraInfo.taxSystem === 'VAT' ? 'TRN/VAT' : (extraInfo.taxSystem === 'SALES_TAX' ? 'TAX ID' : 'GSTIN');
      parts.push(`<div class="tiny muted">${taxLabel}: ${escapeHtml(extraInfo.gstNumber)}</div>`);
    }
    if (key === 'fssai' && settings.includeFssai && extraInfo?.fssai) {
      parts.push(`<div class="tiny muted">FSSAI: ${escapeHtml(extraInfo.fssai)}</div>`);
    }
  });

  // Fallback when no elementsOrder
  if (!settings.elementsOrder) {
    const addr = (addressLines || []).filter(Boolean).map(escapeHtml).join("<br/>");
    const taxLabel = extraInfo?.taxSystem === 'VAT' ? 'TRN/VAT' : (extraInfo?.taxSystem === 'SALES_TAX' ? 'TAX ID' : 'GSTIN');
    return `
    <div class="center">
      ${settings.includeLogo !== false && logoUrl ? `<img class="logo" src="${escapeHtml(logoUrl)}" alt="logo" />` : ""}
      ${settings.includeShopName !== false && shopName ? `<div class="lg bold">${escapeHtml(shopName)}</div>` : ""}
      ${settings.includeBranchName !== false && branchName ? `<div class="md bold">${escapeHtml(branchName)}</div>` : ""}
      ${settings.includeContact !== false && contact ? `<div class="sm bold">${escapeHtml(contact)}</div>` : ""}
      ${settings.includeAddress !== false && addr ? `<div class="tiny muted">${addr}</div>` : ""}
      ${settings.includeGstNumber && extraInfo?.gstNumber ? `<div class="tiny muted">${taxLabel}: ${escapeHtml(extraInfo.gstNumber)}</div>` : ""}
      ${settings.includeFssai && extraInfo?.fssai ? `<div class="tiny muted">FSSAI: ${escapeHtml(extraInfo.fssai)}</div>` : ""}
    </div>
  `;
  }

  return `<div class="center">${parts.join("")}</div>`;
}

function buildUpiHtml(extraInfo, formatSettings, amount, payeeName) {
  if (!formatSettings?.includeUpiCode || !extraInfo?.upiId) return "";
  return buildUpiQrPrintHtml({
    upiId: extraInfo.upiId,
    payeeName: extraInfo.payeeName || payeeName || 'Shop',
    amount: amount ?? extraInfo.billAmount,
    label: 'Scan to pay',
  });
}

export function printKot({
  meta,
  items,
  staffName,
  branchId = null,
  forceBrowser = false,
}) {
  const isAddon = meta?.isAddon || meta?.isAdditional || (meta?.kotTitle && String(meta.kotTitle).includes("ADDON"));
  const kotTitle = meta?.kotTitle || (isAddon ? "ADDON KOT" : "KOT");

  const metaLines = [
    meta?.orderLabel,
    meta?.tableLabel,
    meta?.printedAt,
  ].filter(Boolean);

  const rows = (items || []).map((it, idx) => {
    const rawNote = it?.notes ?? it?.note ?? it?.description ?? it?.suggestion ?? it?.specialInstructions ?? "";
    const trimmedNote = typeof rawNote === "string" ? rawNote.trim() : String(rawNote || "").trim();
    const notes = trimmedNote ? `<div class="tiny muted wrap">Note: ${escapeHtml(trimmedNote)}</div>` : "";
    return `
      <tr>
        <td style="width: 25px;">${idx + 1}</td>
        <td class="wrap">
          <div class="bold">${escapeHtml(it.name)}</div>
          ${it.variant ? `<div class="tiny muted">${escapeHtml(it.variant)}</div>` : ""}
          ${notes}
        </td>
        <td class="right bold">${escapeHtml(it.qty)}</td>
      </tr>
    `;
  }).join("");

  const html = `
    <div class="paper">
      <div class="center md bold" style="${isAddon ? 'font-size: 16px; font-weight: 900;' : ''}">${escapeHtml(kotTitle)}</div>
      ${metaLines.length ? `<div class="center tiny muted">${metaLines.map(escapeHtml).join(" • ")}</div>` : ""}
      ${staffName ? `<div class="center tiny muted">Billed by: ${escapeHtml(staffName)}</div>` : ""}
      <div class="hr"></div>
      <table>
        <thead>
          <tr>
            <th style="width: 25px;">#</th>
            <th>Item</th>
            <th class="right">Qty</th>
          </tr>
        </thead>
        <tbody>${rows || ""}</tbody>
      </table>
      <div class="hr"></div>
    </div>
  `;

  printHtml({
    title: "",
    html,
    printerType: 'kot',
    branchId,
    forceBrowser,
    meta: { ...(meta || {}), staffName, kotTitle },
    items,
  });
}

export const printKOT = printKot;

export function printBill({
  header,
  meta,
  items,
  totals,
  offers = [],
  staffName,
  formatCurrency = (n) => String(n ?? ""),
  billSettings,
  extraInfo,
  paymentMethod,
  branchId = null,
  forceBrowser = false,
}) {
  const formatSettings = billSettings?.thermal || billSettings || {};
  const paperWidth = formatSettings.paperWidthMm || 80;
  const baseFont = formatSettings.baseFontSize || 12;

  const headerHtml = buildHeaderHtml({ ...header, extraInfo, formatSettings });
  const metaLines = [
    formatSettings.includeInvoiceNumber !== false ? meta?.invoiceLabel : null,
    formatSettings.includeOrderNumber !== false ? meta?.orderLabel : null,
    formatSettings.includeTable !== false ? meta?.tableLabel : null,
    formatSettings.includeCustomer !== false ? meta?.customerLabel : null,
    meta?.printedAt,
    formatSettings.includePaymentMethod !== false && paymentMethod ? `Payment: ${paymentMethod}` : null,
  ].filter(Boolean);

  const rows = (items || []).map((it, idx) => {
    const lineTotal = it?.lineTotal ?? 0;
    return `
      <tr>
        <td style="width: 25px;">${idx + 1}</td>
        <td class="wrap">
          <div class="bold">${escapeHtml(it.name)}</div>
          ${it.variant ? `<div class="tiny muted">${escapeHtml(it.variant)}</div>` : ""}
        </td>
        <td class="right">${escapeHtml(it.qty)}</td>
        <td class="right">${escapeHtml(formatCurrency(lineTotal))}</td>
      </tr>
    `;
  }).join("");

  // Build offer rows
  const offerRows = formatSettings.includeOffers !== false
    ? (offers || []).filter(o => o && (o.discount || o.discountAmount) > 0).map(o =>
      `<div class="row" style="color:#16a34a;"><span>${escapeHtml(o.name || o.offerName || "Offer")}</span><span>- ${escapeHtml(formatCurrency(o.discount || o.discountAmount || 0))}</span></div>`
    ).join("")
    : "";

  const gstBreakdown = resolveGstBreakdown(totals, extraInfo);
  const taxBreakdownHtml = (formatSettings.includeTaxBreakdown !== false || Boolean(gstBreakdown)) && gstBreakdown ? `
        ${gstBreakdown.cgst > 0 ? `<div class="row tiny muted" style="padding-left: 10px;"><span>CGST</span><span>${escapeHtml(formatCurrency(gstBreakdown.cgst))}</span></div>` : ""}
        ${gstBreakdown.sgst > 0 ? `<div class="row tiny muted" style="padding-left: 10px;"><span>SGST</span><span>${escapeHtml(formatCurrency(gstBreakdown.sgst))}</span></div>` : ""}
        ${gstBreakdown.igst > 0 ? `<div class="row tiny muted" style="padding-left: 10px;"><span>IGST</span><span>${escapeHtml(formatCurrency(gstBreakdown.igst))}</span></div>` : ""}
  ` : "";

  const footerText = formatSettings.includeThankYou !== false
    ? (formatSettings.footerText || "Thank you! Visit Again")
    : "";

  const upiHtml = buildUpiHtml(extraInfo, formatSettings, totals?.finalTotal, header?.shopName);
  const staffHtml = formatSettings.includeStaff !== false && staffName
    ? `<div class="center tiny muted">Billed by: ${escapeHtml(staffName)}</div>`
    : "";

  const finalAmt = totals?.finalTotal ?? 0;
  const explicitStatus = (totals?.paymentStatus || totals?.status || "").toUpperCase();

  let paidAmt;
  let remainingBal;

  if (totals?.paidAmount !== undefined && totals?.paidAmount !== null) {
    paidAmt = Number(totals.paidAmount);
    remainingBal = totals?.remainingBalance !== undefined && totals?.remainingBalance !== null
      ? Number(totals.remainingBalance)
      : Math.max(0, finalAmt - paidAmt);
  } else if (totals?.remainingBalance !== undefined && totals?.remainingBalance !== null) {
    remainingBal = Number(totals.remainingBalance);
    paidAmt = Math.max(0, finalAmt - remainingBal);
  } else if (explicitStatus === "PENDING" || explicitStatus === "UNPAID") {
    paidAmt = 0;
    remainingBal = finalAmt;
  } else if (explicitStatus === "PARTIAL" || explicitStatus === "PARTIALLY PAID") {
    paidAmt = totals?.paidAmount ? Number(totals.paidAmount) : 0;
    remainingBal = Math.max(0, finalAmt - paidAmt);
  } else {
    paidAmt = finalAmt;
    remainingBal = 0;
  }

  let statusText = "FULLY PAID";
  let statusColor = "#16a34a";
  let isFullyPaid = false;

  if (explicitStatus === "PENDING" || explicitStatus === "UNPAID" || (paidAmt <= 0 && remainingBal > 0)) {
    statusText = explicitStatus === "UNPAID" ? "UNPAID" : "PENDING";
    statusColor = "#dc2626";
    isFullyPaid = false;
  } else if (explicitStatus === "PARTIAL" || explicitStatus === "PARTIALLY PAID" || (paidAmt > 0 && remainingBal > 0.01)) {
    statusText = "PARTIALLY PAID";
    statusColor = "#d97706";
    isFullyPaid = false;
  } else {
    statusText = "FULLY PAID";
    statusColor = "#16a34a";
    isFullyPaid = true;
  }

  const settlementHtml = isFullyPaid
    ? `<div class="row bold" style="margin-top:6px; color:#16a34a;"><span>Payment Status</span><span>FULLY PAID</span></div>
       ${formatSettings.includePaymentMethod !== false && paymentMethod ? `<div class="row" style="margin-top:2px;"><span class="muted">Payment Mode</span><span>${escapeHtml(paymentMethod)}</span></div>` : ""}`
    : `<div class="row bold" style="margin-top:6px; color:${statusColor};"><span>Payment Status</span><span>${escapeHtml(statusText)}</span></div>
       ${paidAmt > 0 ? `<div class="row" style="margin-top:2px;"><span class="muted">Amount Paid</span><span>${escapeHtml(formatCurrency(paidAmt))}</span></div>` : ""}
       <div class="row bold" style="color:#dc2626; margin-top:2px;"><span>Balance Due</span><span>${escapeHtml(formatCurrency(remainingBal))}</span></div>`;

  const html = `
    <div class="paper" style="width:${paperWidth}mm; font-size:${baseFont}px;">
      ${headerHtml}
      <div class="hr"></div>
      <div class="center md bold">BILL</div>
      ${metaLines.length ? `<div class="center tiny muted">${metaLines.map(escapeHtml).join(" • ")}</div>` : ""}
      ${staffHtml}
      <div class="hr"></div>

      <table>
        <thead>
          <tr>
            <th style="width: 25px;">#</th>
            <th>Item</th>
            <th class="right">Qty</th>
            <th class="right">Amt</th>
          </tr>
        </thead>
        <tbody>${rows || ""}</tbody>
      </table>

      <div class="hr"></div>

      <div class="sm">
        <div class="row"><span class="muted">Subtotal</span><span>${escapeHtml(formatCurrency(totals?.subtotal ?? 0))}</span></div>
        ${offerRows}
        ${totals?.discountAmount ? `<div class="row"><span class="muted">Discount</span><span>- ${escapeHtml(formatCurrency(totals.discountAmount))}</span></div>` : ""}
        <div class="row"><span class="muted text-xs">Tax</span><span>${escapeHtml(formatCurrency(totals?.taxAmount ?? 0))}</span></div>
        ${taxBreakdownHtml}
        ${totals?.roundOff ? `<div class="row"><span class="muted">Round off</span><span>${escapeHtml(formatCurrency(totals.roundOff))}</span></div>` : ""}
        <div class="row md bold"><span>Total</span><span>${escapeHtml(formatCurrency(totals?.finalTotal ?? 0))}</span></div>
        ${settlementHtml}
      </div>

      ${upiHtml}
      <div class="hr"></div>
      ${footerText ? `<div class="center sm muted" style="margin-top: 6px; font-style: italic;">${escapeHtml(footerText)}</div>` : ""}
    </div>
  `;

  printHtml({
    title: meta?.invoiceLabel || "BILL",
    html,
    printerType: 'bill',
    branchId,
    forceBrowser,
    paperWidthMm: paperWidth,
    baseFontSize: baseFont,
    header,
    meta: {
      ...(meta || {}),
      staffName: staffName || meta?.staffName || '',
      paymentMethod: paymentMethod || '',
      paymentStatus: statusText || '',
      paidAmount: paidAmt,
      remainingBalance: remainingBal,
      footerText,
    },
    items,
    totals,
    paymentMethod,
    footerText,
  });
}

export function getBillA4Html({
  header,
  meta,
  items,
  totals,
  offers = [],
  staffName,
  formatCurrency = (n) => String(n ?? ""),
  billSettings,
  extraInfo,
  paymentMethod,
  paymentStatus,
  customer,
}) {
  const formatSettings = billSettings?.a4 || billSettings || {};

  // Customer data resolution for Billed To box
  const custObj = customer || meta?.customer || (typeof meta?.customerData === 'object' ? meta.customerData : null) || {};
  let custAddrLines = [];
  if (custObj?.address) {
    if (typeof custObj.address === 'string' && custObj.address !== '[object Object]') {
      custAddrLines = [custObj.address];
    } else if (typeof custObj.address === 'object') {
      const parts = [
        custObj.address.street || custObj.address.line1,
        custObj.address.city,
        typeof custObj.address.state === 'object' ? (custObj.address.state?.name || custObj.address.state?.code) : custObj.address.state,
        custObj.address.postalCode || custObj.address.pincode
      ].filter(Boolean);
      if (parts.length > 0) custAddrLines = [parts.join(', ')];
    }
  }

  let custName = custObj?.name || '';
  let custPhone = custObj?.phone || '';
  const custGst = String(custObj?.taxNumber || custObj?.taxId || custObj?.gstNumber || custObj?.gstin || custObj?.tax_number || custObj?.gst || '').trim();

  if (!custName && meta?.customerLabel) {
    const cleaned = meta.customerLabel.replace(/^Customer:\s*/i, '').trim();
    const phoneMatch = cleaned.match(/\(([^)]+)\)/);
    if (phoneMatch) {
      custPhone = custPhone || phoneMatch[1].trim();
      custName = cleaned.replace(/\s*\([^)]+\)/, '').trim();
    } else {
      custName = cleaned;
    }
  }
  if (!custName || custName.toLowerCase() === 'undefined' || custName.toLowerCase() === 'null') {
    custName = 'Walk-in Customer';
  }
  const addr = (header?.addressLines || []).filter(Boolean);
  const showGst = formatSettings.includeGstNumber && extraInfo?.gstNumber;
  const showFssai = formatSettings.includeFssai && extraInfo?.fssai;
  const showUpi = formatSettings.includeUpiCode && extraInfo?.upiId;
  const upiQrHtml = showUpi ? buildUpiHtml(extraInfo, formatSettings, totals?.finalTotal, header?.shopName) : '';
  const footerText = formatSettings.includeThankYou !== false
    ? (formatSettings.footerText || "Thank you! Visit Again")
    : "";

  const finalAmtA4 = Number(totals?.finalTotal ?? 0);
  const explicitStatusA4 = (paymentStatus || totals?.paymentStatus || totals?.status || '').toUpperCase();

  let paidAmtA4;
  let remainingBalA4;

  if (totals?.paidAmount !== undefined && totals?.paidAmount !== null) {
    paidAmtA4 = Number(totals.paidAmount);
    remainingBalA4 = totals?.remainingBalance !== undefined && totals?.remainingBalance !== null
      ? Number(totals.remainingBalance)
      : Math.max(0, finalAmtA4 - paidAmtA4);
  } else if (totals?.remainingBalance !== undefined && totals?.remainingBalance !== null) {
    remainingBalA4 = Number(totals.remainingBalance);
    paidAmtA4 = Math.max(0, finalAmtA4 - remainingBalA4);
  } else if (explicitStatusA4 === 'PENDING' || explicitStatusA4 === 'UNPAID') {
    paidAmtA4 = 0;
    remainingBalA4 = finalAmtA4;
  } else if (explicitStatusA4 === 'PARTIAL' || explicitStatusA4 === 'PARTIALLY PAID') {
    paidAmtA4 = totals?.paidAmount ? Number(totals.paidAmount) : 0;
    remainingBalA4 = Math.max(0, finalAmtA4 - paidAmtA4);
  } else {
    paidAmtA4 = finalAmtA4;
    remainingBalA4 = 0;
  }

  let statusTextA4 = 'FULLY PAID';
  let statusColorA4 = '#16a34a';
  let isFullyPaidA4 = false;

  if (explicitStatusA4 === 'PENDING' || explicitStatusA4 === 'UNPAID' || (paidAmtA4 <= 0 && remainingBalA4 > 0)) {
    statusTextA4 = explicitStatusA4 === 'UNPAID' ? 'UNPAID' : 'PENDING';
    statusColorA4 = '#dc2626';
    isFullyPaidA4 = false;
  } else if (explicitStatusA4 === 'PARTIAL' || explicitStatusA4 === 'PARTIALLY PAID' || (paidAmtA4 > 0 && remainingBalA4 > 0.01)) {
    statusTextA4 = 'PARTIALLY PAID';
    statusColorA4 = '#d97706';
    isFullyPaidA4 = false;
  } else {
    statusTextA4 = 'FULLY PAID';
    statusColorA4 = '#16a34a';
    isFullyPaidA4 = true;
  }

  const paymentMethodLabel = (paidAmtA4 > 0 || isFullyPaidA4)
    ? (paymentMethod || 'CASH')
    : null;

  const settlementHtmlA4 = isFullyPaidA4
    ? `<div class="row bold" style="margin-top:8px; color:#16a34a; font-weight:900;"><span>Payment Status</span><span>FULLY PAID</span></div>
       ${formatSettings.includePaymentMethod !== false && paymentMethodLabel ? `<div class="row" style="margin-top:4px;"><span class="muted">Payment Mode</span><span>${escapeHtml(paymentMethodLabel)}</span></div>` : ""}`
    : `<div class="row bold" style="margin-top:8px; color:${statusColorA4}; font-weight:900;"><span>Payment Status</span><span>${escapeHtml(statusTextA4)}</span></div>
       ${paidAmtA4 > 0 ? `<div class="row" style="margin-top:4px;"><span class="muted">Amount Paid</span><span>${escapeHtml(formatCurrency(paidAmtA4))}</span></div>` : ''}
       <div class="row bold" style="color:#dc2626; font-weight:900; margin-top:4px;"><span>Balance Due</span><span>${escapeHtml(formatCurrency(remainingBalA4))}</span></div>`;

  return `<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Tax Invoice - ${escapeHtml(meta?.invoiceLabel || meta?.orderLabel || "Invoice")}</title>
    <style>
      @page { size: A4; margin: 15mm; }
      body { font-family: Inter, -apple-system, system-ui, sans-serif; color: #111; margin: 0; padding: 0; background: #fff; }
      .container { max-width: 800px; margin: 0 auto; padding: 20px; box-sizing: border-box; }
      .header { display:flex; justify-content:space-between; align-items:flex-start; border-bottom:2px solid #eee; padding-bottom:18px; margin-bottom:22px; }
      .title { font-size: 26px; font-weight: 900; margin: 0; letter-spacing: -0.5px; text-transform: uppercase; }
      .meta { font-size: 12px; color:#444; margin-top: 10px; line-height: 1.5; }
      .meta strong { color:#000; text-transform: uppercase; font-size: 10px; letter-spacing: 0.8px; }
      .brand { text-align:right; }
      .brand img { max-height: 60px; margin-bottom: 8px; object-fit: contain; }
      .brand .shop { font-size: 16px; font-weight: 900; }
      .grid { display:grid; grid-template-columns: 1fr 1fr; gap: 18px; margin: 16px 0 20px; }
      .box { border:1px solid #eee; border-radius: 12px; padding: 14px; }
      .box h3 { margin:0 0 10px; font-size: 10px; text-transform: uppercase; letter-spacing: 1.2px; color:#666; }
      .box .name { font-size: 14px; font-weight: 800; margin-bottom: 6px; }
      .box .line { font-size: 12px; color:#444; line-height: 1.4; }
      table { width:100%; border-collapse: collapse; }
      th { text-align:left; font-size: 10px; text-transform: uppercase; letter-spacing: 1px; color:#666; padding: 10px 8px; border-bottom: 2px solid #111; background:#fafafa; }
      td { padding: 10px 8px; border-bottom: 1px solid #f0f0f0; font-size: 12px; vertical-align: top; }
      td.right, th.right { text-align:right; }
      .item { font-weight: 700; color:#000; }
      .totals { display:flex; justify-content:flex-end; margin-top: 14px; }
      .totalsBox { width: 320px; border:1px solid #eee; border-radius: 12px; padding: 12px 14px; }
      .row { display:flex; justify-content: space-between; padding: 6px 0; font-size: 12px; color:#444; }
      .grand { border-top: 2px solid #111; margin-top: 10px; padding-top: 10px; font-weight: 900; font-size: 16px; color:#000; }
      .foot { margin-top: 40px; padding-top: 14px; border-top: 1px solid #eee; text-align:center; font-size: 10px; color:#999; letter-spacing: 1.5px; text-transform: uppercase; }
      @media print {
        body { padding: 0; background: #fff; }
      }
    </style>
  </head>
  <body>
    <div class="container">
      <div class="header">
        <div>
          <h1 class="title">Tax Invoice</h1>
          <div class="meta">
            ${formatSettings.includeInvoiceNumber !== false && meta?.invoiceLabel ? `<div><strong>Invoice:</strong> ${escapeHtml(meta.invoiceLabel)}</div>` : ""}
            ${formatSettings.includeOrderNumber !== false && meta?.orderLabel ? `<div><strong>Order:</strong> ${escapeHtml(meta.orderLabel)}</div>` : ""}
            ${formatSettings.includeTable !== false && meta?.tableLabel ? `<div><strong>Table:</strong> ${escapeHtml(meta.tableLabel)}</div>` : ""}
            ${formatSettings.includeCustomer !== false && meta?.customerLabel ? `<div><strong>Customer:</strong> ${escapeHtml(meta.customerLabel)}</div>` : ""}
            <div><strong>Date:</strong> ${escapeHtml(meta?.printedAt || "")}</div>
            ${formatSettings.includePaymentMethod !== false && paymentMethodLabel ? `<div><strong>Payment:</strong> ${escapeHtml(paymentMethodLabel)}</div>` : (!isFullyPaidA4 ? `<div><strong>Payment:</strong> <span style="color:${statusColorA4}; font-weight:bold;">${escapeHtml(statusTextA4)}</span></div>` : "")}
          </div>
        </div>
        <div class="brand">
          ${formatSettings.includeLogo !== false && header?.logoUrl ? `<img src="${escapeHtml(header.logoUrl)}" alt="logo" />` : ""}
          ${formatSettings.includeShopName !== false ? `<div class="shop">${escapeHtml(header?.shopName || "")}</div>` : ""}
          ${formatSettings.includeBranchName !== false ? `<div class="line" style="font-size:12px; font-weight:700; color:#555;">${escapeHtml(header?.branchName || "")}</div>` : ""}
        </div>
      </div>

      <div class="grid" style="${formatSettings.includeCustomer === false ? 'grid-template-columns: 1fr;' : ''}">
        <div class="box">
          <h3>Sold By</h3>
          ${formatSettings.includeShopName !== false ? `<div class="name">${escapeHtml(header?.shopName || "")}</div>` : ""}
          ${formatSettings.includeAddress !== false ? addr.map((l) => `<div class="line">${escapeHtml(l)}</div>`).join("") : ""}
          ${formatSettings.includeContact !== false && header?.contact ? `<div class="line">Ph: ${escapeHtml(header.contact)}</div>` : ""}
          ${showGst ? `<div class="line">GSTIN: ${escapeHtml(extraInfo.gstNumber)}</div>` : ""}
          ${showFssai ? `<div class="line">FSSAI: ${escapeHtml(extraInfo.fssai)}</div>` : ""}
        </div>
        ${formatSettings.includeCustomer !== false ? `
        <div class="box">
          <h3>Billed To</h3>
          <div class="name">${escapeHtml(custName)}</div>
          ${custAddrLines.length > 0 ? custAddrLines.map((l) => `<div class="line">${escapeHtml(l)}</div>`).join("") : ""}
          ${custPhone ? `<div class="line">Ph: ${escapeHtml(custPhone)}</div>` : ""}
          ${custGst ? `<div class="line"><strong>GSTIN:</strong> ${escapeHtml(custGst)}</div>` : `<div class="line" style="color:#64748b; font-size:11px;">GSTIN: Unregistered Person (URP)</div>`}
        </div>
        ` : ""}
      </div>

      <table>
        <thead>
          <tr>
            <th style="width:6%;">#</th>
            <th>Item</th>
            <th class="right" style="width:10%;">Qty</th>
            <th class="right" style="width:18%;">Amount</th>
          </tr>
        </thead>
        <tbody>
          ${(items || []).map((it, idx) => `
            <tr>
              <td style="color:#888;">${String(idx + 1).padStart(2, "0")}</td>
              <td>
                <div class="item">${escapeHtml(it?.name)}</div>
                ${it?.variant ? `<div style="font-size:10px; color:#666; margin-top:2px;">${escapeHtml(it.variant)}</div>` : ""}
              </td>
              <td class="right">${escapeHtml(it?.qty)}</td>
              <td class="right" style="font-weight:700;">${escapeHtml(formatCurrency(it?.lineTotal ?? 0))}</td>
            </tr>
          `).join("")}
        </tbody>
      </table>

      <div class="totals">
        <div class="totalsBox">
          <div class="row"><span>Subtotal</span><span>${escapeHtml(formatCurrency(totals?.subtotal ?? 0))}</span></div>
          ${formatSettings.includeOffers !== false ? (offers || []).filter(o => o && (o.discount || o.discountAmount) > 0).map(o =>
    `<div class="row" style="color:#16a34a;"><span>${escapeHtml(o.name || o.offerName || "Offer")}</span><span>- ${escapeHtml(formatCurrency(o.discount || o.discountAmount || 0))}</span></div>`
  ).join("") : ""}
          ${(totals?.discountAmount ?? 0) ? `<div class="row"><span>Discount</span><span>- ${escapeHtml(formatCurrency(totals.discountAmount))}</span></div>` : ""}
          <div class="row"><span>Tax</span><span>${escapeHtml(formatCurrency(totals?.taxAmount ?? 0))}</span></div>
          ${(() => {
            const gb = resolveGstBreakdown(totals, extraInfo);
            if (!gb || (formatSettings.includeTaxBreakdown === false && gb.cgst === 0 && gb.sgst === 0 && gb.igst === 0)) return '';
            return [
              gb.cgst > 0 ? `<div class="row" style="font-size: 10px; color: #888; padding-left: 12px;"><span>CGST</span><span>${escapeHtml(formatCurrency(gb.cgst))}</span></div>` : '',
              gb.sgst > 0 ? `<div class="row" style="font-size: 10px; color: #888; padding-left: 12px;"><span>SGST</span><span>${escapeHtml(formatCurrency(gb.sgst))}</span></div>` : '',
              gb.igst > 0 ? `<div class="row" style="font-size: 10px; color: #888; padding-left: 12px;"><span>IGST</span><span>${escapeHtml(formatCurrency(gb.igst))}</span></div>` : '',
            ].join('');
          })()}

          <div class="row grand"><span>Grand Total</span><span>${escapeHtml(formatCurrency(totals?.finalTotal ?? 0))}</span></div>
          ${settlementHtmlA4}
          ${upiQrHtml}
        </div>
      </div>

      <div class="foot">
        ${formatSettings.includeStaff !== false && staffName ? `Billed by: ${escapeHtml(staffName)} &nbsp;|&nbsp; ` : ""}
        ${footerText ? `${escapeHtml(footerText)} &nbsp;|&nbsp; ` : ""}
        Invoice generated by ${escapeHtml(header?.shopName || "POS")}
      </div>
    </div>
  </body>
</html>`;
}

export function printBillA4(params) {
  const html = getBillA4Html(params);
  printHtml({
    title: params?.meta?.invoiceLabel || "Tax Invoice",
    html,
    branchId: params?.branchId || null,
    forceBrowser: params?.forceBrowser !== undefined ? params.forceBrowser : true,
  });
}

export function downloadHtmlFile(htmlContent, fileName = "invoice.html") {
  const blob = new Blob([htmlContent], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function openPrintWindowA4({ title = "Invoice", html }) {
  const w = window.open("", "_blank");
  if (!w) {
    alert("Popup blocked. Please allow popups to save or print invoice as PDF.");
    return false;
  }
  w.document.open();
  w.document.write(html);
  w.document.close();
  w.focus();
  setTimeout(() => {
    try {
      w.print();
    } catch (e) {
      console.warn("Print error:", e);
    }
  }, 400);
  return true;
}

export function printCustomHtml({
  title = "",
  bodyHtml,
}) {
  printHtml({ title, html: bodyHtml });
}


