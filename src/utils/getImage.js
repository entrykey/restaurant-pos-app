export const resolveItemTypeKeyword = (rawType) => {
  if (!rawType) return "";
  const t = String(rawType).trim();
  const upper = t.toUpperCase();
  if (upper === "MANUFACTURED") return "dish";
  if (upper === "STOCK") return "item";
  if (upper === "TRADE") return "product";
  if (upper === "RAW") return "ingredient";
  if (upper === "SERVICE") return "service";
  return t;
};

const IGNORED_CATEGORIES = new Set(["others", "general", "all", "none", "uncategorized", "default"]);

const cleanLabelTerm = (val) => {
  if (!val) return "";
  const raw = typeof val === "object" ? (val.displayString || val.name || val.title || "") : String(val);
  const trimmed = raw.trim();
  if (!trimmed || /^[a-f0-9]{24}$/i.test(trimmed)) return "";
  return trimmed.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
};

const getStoredBusinessContext = () => {
  if (typeof window === "undefined" || !window.localStorage) return { businessType: "", subType: "" };
  try {
    return {
      businessType: cleanLabelTerm(window.localStorage.getItem("pos_businessTypeName") || window.localStorage.getItem("pos_businessType")),
      subType: cleanLabelTerm(window.localStorage.getItem("pos_businessSubtypeName") || window.localStorage.getItem("pos_businessSubtype")),
    };
  } catch {
    return { businessType: "", subType: "" };
  }
};

export const getBingImage = (nameOrItem, categoryOrOptions = {}, itemTypeOrOptions = {}, extraOptions = {}) => {
  let name = "";
  let category = "";
  let itemType = "";
  let businessType = "";
  let subType = "";
  let opts = {};

  if (typeof nameOrItem === "object" && nameOrItem !== null) {
    const itm = nameOrItem;
    name = itm.name || itm.title || "";
    category = itm.categoryName || itm.category || (typeof itm.categoryId === "object" ? itm.categoryId?.name : "") || "";
    itemType = itm.itemType || itm.type || itm.productType || "";
    businessType = cleanLabelTerm(itm.businessTypeName || itm.businessType);
    subType = cleanLabelTerm(itm.subTypeName || itm.businessSubtype || itm.subType);
    opts = typeof categoryOrOptions === "object" && categoryOrOptions !== null ? categoryOrOptions : {};
  } else {
    name = String(nameOrItem || "").trim();
    if (typeof categoryOrOptions === "object" && categoryOrOptions !== null) {
      opts = categoryOrOptions;
      category = opts.category || opts.categoryName || "";
      itemType = opts.itemType || opts.type || "";
    } else {
      category = String(categoryOrOptions || "").trim();
      if (typeof itemTypeOrOptions === "object" && itemTypeOrOptions !== null) {
        opts = itemTypeOrOptions;
        itemType = opts.itemType || opts.type || "";
      } else {
        itemType = String(itemTypeOrOptions || "").trim();
        opts = typeof extraOptions === "object" && extraOptions !== null ? extraOptions : {};
      }
    }
  }

  // Allow options to supply or override category / itemType / businessType / subType
  if (opts.category && !category) category = opts.category;
  if (opts.itemType && !itemType) itemType = opts.itemType;
  if (opts.businessType) businessType = cleanLabelTerm(opts.businessType);
  if (opts.subType || opts.businessSubtype) subType = cleanLabelTerm(opts.subType || opts.businessSubtype);

  if (!businessType || !subType) {
    const stored = getStoredBusinessContext();
    if (!businessType) businessType = stored.businessType;
    if (!subType) subType = stored.subType;
  }

  const cleanName = String(name || "").trim();
  const cleanCat = cleanLabelTerm(category);
  const cleanType = opts.literalItemType ? String(itemType || "").trim() : resolveItemTypeKeyword(itemType);

  // Build search query: name, category, subType, businessType, item type, and png
  const queryParts = [];
  const hasToken = (term) =>
    queryParts.some((p) => p.toLowerCase().includes(term.toLowerCase()));

  if (cleanName) {
    queryParts.push(cleanName);
  }

  if (
    cleanCat &&
    !IGNORED_CATEGORIES.has(cleanCat.toLowerCase()) &&
    !hasToken(cleanCat)
  ) {
    queryParts.push(cleanCat);
  }

  if (subType && !hasToken(subType)) {
    queryParts.push(subType);
  }

  if (businessType && !hasToken(businessType)) {
    queryParts.push(businessType);
  }

  if (cleanType && !hasToken(cleanType)) {
    queryParts.push(cleanType);
  }

  // Always append 'png' for clean isolated/transparent visuals
  queryParts.push("png");

  const queryStr = queryParts.join(" ").trim() || "food dish png";
  const query = encodeURIComponent(queryStr);
  const w = opts.w || 120;
  const h = opts.h || 120;
  return `https://tse1.mm.bing.net/th?q=${query}&w=${w}&h=${h}&c=7&o=5&pid=1.7`;
};

export const DEFAULT_ITEM_IMAGE =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='120' height='120'%3E%3Crect width='100%25' height='100%25' fill='%23f3f4f6'/%3E%3Ctext x='50%25' y='50%25' dominant-baseline='middle' text-anchor='middle' fill='%239ca3af' font-family='Arial' font-size='12'%3ENo%20Image%3C/text%3E%3C/svg%3E";
