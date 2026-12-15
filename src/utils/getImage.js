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

const FOOD_BUSINESS_RE = /restaurant|cafe|bakery|hotel|catering|sweet|juice|kitchen|dining|food|tea|coffee/i;
const HOT_DRINK_RE = /\b(tea|chai|coffee|espresso|latte|cappuccino|americano|mocha|horlicks|boost)\b/i;
const COLD_DRINK_RE = /\b(juice|shake|milkshake|smoothie|lassi|mojito|mocktail|cocktail|falooda|sarbath|sharbat|lime|lemonade|soda)\b/i;
const PACKAGED_DRINK_RE = /\b(cola|pepsi|sprite|fanta|7up|mirinda|thums\s*up|maaza|slice|frooti|red\s*bull|water|mineral\s*water)\b/i;
const BEVERAGE_RE = new RegExp(
  `${HOT_DRINK_RE.source}|${COLD_DRINK_RE.source}|${PACKAGED_DRINK_RE.source}|\\b(drink|beverage|beer|wine)\\b`,
  "i"
);

const FOOD_SPELLING_FIXES = [
  [/\bpack+ora\b/gi, "pakora"],
  [/\bpak+oda\b/gi, "pakora"],
  [/\b(perota|porotta|parota|parotha)\b/gi, "parotta"],
  [/\b(chapathi|chappathi|chappati)\b/gi, "chapati"],
  [/\bbiriyani\b/gi, "biryani"],
  [/\bchiken\b/gi, "chicken"],
  [/\bfride\b/gi, "fried"],
  [/\bnoodels\b/gi, "noodles"],
  [/\bsandwitch\b/gi, "sandwich"],
  [/\bburgur\b/gi, "burger"],
  [/\bpiza\b/gi, "pizza"],
  [/\b(shavarma|shawrma)\b/gi, "shawarma"],
  [/\b(manchuriyan|manchoorian)\b/gi, "manchurian"],
  [/\b(kuzhimanthi|mandhi)\b/gi, "mandi"],
  [/\b(alfam|alfaham)\b/gi, "al faham"],
  [/\b(sulimani|sulaimani)\b/gi, "sulaimani tea"],
  [/\b(paneer\s*butter\s*masla)\b/gi, "paneer butter masala"],
];

const cleanItemNameForSearch = (rawName) => {
  if (!rawName) return "";
  let cleaned = String(rawName)
    .replace(/\[[^\]]*\]/g, " ") // remove bracketed tags like [Veg], [Hot]
    .replace(/\([^)]*\)/g, " ")  // remove parentheticals like (Half), (500g), (Vizhinjam)
    .replace(/\b\d+(\.\d+)?\s*(kg|g|gm|gms|ml|l|ltr|pcs|pc|pack|pkt)\b/gi, " ")
    .replace(/[_|/\\]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  for (const [pattern, replacement] of FOOD_SPELLING_FIXES) {
    cleaned = cleaned.replace(pattern, replacement);
  }
  return cleaned.trim();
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

  const cleanName = cleanItemNameForSearch(name) || String(name || "").trim();
  const cleanCat = cleanLabelTerm(category);
  const upperType = String(itemType || "").trim().toUpperCase();
  const isFoodContext =
    upperType === "MANUFACTURED" ||
    FOOD_BUSINESS_RE.test(businessType) ||
    FOOD_BUSINESS_RE.test(subType);

  // Build a focused search query:
  // Avoid appending "png", businessType, subType, or broad category labels alongside a clear product name.
  // For cooked food dishes, appending "recipe" biases Bing thumbnails toward plated food photography
  // rather than packaging boxes or brand logos.
  const queryParts = [];
  if (cleanName) {
    queryParts.push(cleanName);
    if (HOT_DRINK_RE.test(cleanName)) {
      if (!/\b(cup|mug|glass|drink)\b/i.test(cleanName)) {
        queryParts.push("cup");
      }
    } else if (COLD_DRINK_RE.test(cleanName)) {
      if (!/\b(glass|cup|drink|bottle)\b/i.test(cleanName)) {
        queryParts.push("glass");
      }
    } else if (isFoodContext && !BEVERAGE_RE.test(cleanName) && !/\b(recipe|dish|food|meal)\b/i.test(cleanName)) {
      queryParts.push("recipe");
    }
  } else if (cleanCat && !IGNORED_CATEGORIES.has(cleanCat.toLowerCase())) {
    queryParts.push(cleanCat);
    if (isFoodContext) queryParts.push("dish");
  }

  const queryStr = queryParts.join(" ").trim() || "food dish";
  const query = encodeURIComponent(queryStr);
  const w = opts.w || 120;
  const h = opts.h || 120;
  return `https://tse1.mm.bing.net/th?q=${query}&w=${w}&h=${h}&c=7&o=5&pid=1.7&rs=1&mkt=en-IN`;
};

export const DEFAULT_ITEM_IMAGE =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='120' height='120'%3E%3Crect width='100%25' height='100%25' fill='%23f3f4f6'/%3E%3Ctext x='50%25' y='50%25' dominant-baseline='middle' text-anchor='middle' fill='%239ca3af' font-family='Arial' font-size='12'%3ENo%20Image%3C/text%3E%3C/svg%3E";
