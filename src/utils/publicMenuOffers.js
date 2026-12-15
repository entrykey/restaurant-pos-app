const formatDateLabel = (dateVal) => {
  if (!dateVal) return "";
  const d = new Date(dateVal);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
};

export const formatOfferBadge = (offer, currencySymbol = "₹") => {
  const rew = offer?.reward;
  if (!rew) return "OFFER";
  if (rew.rewardType === "PERCENT_DISCOUNT" && rew.discountPercent) {
    return `${rew.discountPercent}% OFF`;
  }
  if (rew.rewardType === "FLAT_DISCOUNT" && rew.discountAmount) {
    return `${currencySymbol}${rew.discountAmount} OFF`;
  }
  if (rew.rewardType === "SET_PRICE" || offer?.offerType === "COMBO_PRICE") {
    return `COMBO ${currencySymbol}${rew.discountAmount || 0}`;
  }
  if (rew.rewardType === "FREE_ITEM") {
    const buyQty = offer?.condition?.minQuantity || 1;
    const freeQty = rew.rewardQuantity || 1;
    return `BUY ${buyQty} GET ${freeQty}`;
  }
  return "SPECIAL OFFER";
};

export const getOfferShortCondition = (offer, currencySymbol = "₹") => {
  const cond = offer?.condition;
  if (!cond) return "Limited time offer";
  if (cond.applyOn === "BILL") {
    return cond.minBillAmount > 0
      ? `Min. order ${currencySymbol}${cond.minBillAmount}`
      : "Valid on entire order";
  }
  if (cond.applyOn === "CATEGORY") {
    const cats = cond.categoryNames?.length ? cond.categoryNames.join(", ") : "selected categories";
    const qtyText = cond.minQuantity > 1 ? ` (Min. ${cond.minQuantity} items)` : "";
    return `On ${cats}${qtyText}`;
  }
  if (cond.applyOn === "ITEM") {
    const items = cond.itemNames?.length ? cond.itemNames.join(", ") : "selected items";
    const qtyText = cond.minQuantity > 1 ? ` (Min. qty ${cond.minQuantity})` : "";
    return `On ${items}${qtyText}`;
  }
  return "Valid on select items";
};

export const getOfferConditionsList = (offer, currencySymbol = "₹") => {
  if (!offer) return [];
  const cond = offer.condition;
  const rew = offer.reward;
  const lines = [];

  if (rew) {
    if (rew.rewardType === "PERCENT_DISCOUNT") {
      lines.push(`Get ${rew.discountPercent || 0}% instant discount.`);
    } else if (rew.rewardType === "FLAT_DISCOUNT") {
      lines.push(`Get flat ${currencySymbol}${rew.discountAmount || 0} off.`);
    } else if (rew.rewardType === "SET_PRICE" || offer.offerType === "COMBO_PRICE") {
      lines.push(`Special combo price of ${currencySymbol}${rew.discountAmount || 0}.`);
    } else if (rew.rewardType === "FREE_ITEM") {
      const buyQty = cond?.minQuantity || 1;
      const freeQty = rew.rewardQuantity || 1;
      const freeTarget = rew.specificItemName
        ? `${freeQty} × ${rew.specificItemName}`
        : `${freeQty} free item${freeQty > 1 ? "s" : ""}`;
      lines.push(`Buy ${buyQty} and get ${freeTarget} free.`);
    }
  }

  if (cond) {
    if (cond.applyOn === "BILL") {
      lines.push(
        cond.minBillAmount > 0
          ? `Minimum order value of ${currencySymbol}${cond.minBillAmount} required.`
          : "Applicable on any order value."
      );
    } else if (cond.applyOn === "CATEGORY") {
      const cats = cond.categoryNames?.length ? cond.categoryNames.join(", ") : "eligible categories";
      lines.push(`Applicable on categories: ${cats}.`);
      if (cond.minQuantity > 1) {
        lines.push(`Minimum ${cond.minQuantity} qualifying items required in cart.`);
      }
    } else if (cond.applyOn === "ITEM") {
      const items = cond.itemNames?.length ? cond.itemNames.join(", ") : "eligible items";
      lines.push(`Applicable on items: ${items}.`);
      if (cond.minQuantity > 1) {
        lines.push(`Minimum quantity of ${cond.minQuantity} required.`);
      }
    }
  }

  const startStr = formatDateLabel(offer.startDate);
  const endStr = formatDateLabel(offer.endDate);
  if (startStr && endStr) {
    lines.push(`Valid from ${startStr} to ${endStr}.`);
  } else if (endStr) {
    lines.push(`Valid until ${endStr}.`);
  }

  lines.push("Automatically applied at checkout when conditions are met.");
  return lines;
};

export const evaluatePublicMenuOffers = (offers = [], cart = [], subtotal = 0) => {
  if (!Array.isArray(offers) || offers.length === 0 || !Array.isArray(cart) || cart.length === 0) {
    return { offerDiscountTotal: 0, appliedOffers: [], appliedOfferMap: {} };
  }

  const remainingByKey = {};
  cart.forEach((c) => {
    remainingByKey[c.key] = (Number(c.price) || 0) * (Number(c.quantity) || 0);
  });

  const deductFromRemaining = (targetLines, discountToDeduct) => {
    const totalAvail = targetLines.reduce((sum, c) => sum + (remainingByKey[c.key] || 0), 0);
    if (totalAvail <= 0 || discountToDeduct <= 0) return;
    const ratio = Math.min(1, discountToDeduct / totalAvail);
    targetLines.forEach((c) => {
      remainingByKey[c.key] = Math.max(0, (remainingByKey[c.key] || 0) * (1 - ratio));
    });
  };

  const sortedOffers = [...offers].sort((a, b) => (a.priority || 1) - (b.priority || 1));
  let offerDiscountTotal = 0;
  const appliedOffers = [];
  const appliedOfferMap = {};

  for (const offer of sortedOffers) {
    const cond = offer?.condition;
    const rew = offer?.reward;
    if (!cond || !rew) continue;

    let potentialDiscount = 0;
    let linesToDeductFrom = [];

    if (cond.applyOn === "ITEM") {
      const condItemIds = (cond.itemIds || []).map(String);
      const matching = cart.filter((c) => condItemIds.includes(String(c.itemId)));
      const totalQty = matching.reduce((sum, c) => sum + (Number(c.quantity) || 0), 0);
      const minQty = Number(cond.minQuantity) || 1;
      const remainingAmt = matching.reduce((sum, c) => sum + (remainingByKey[c.key] || 0), 0);

      if (totalQty >= minQty && remainingAmt > 0) {
        if (rew.rewardType === "PERCENT_DISCOUNT") {
          potentialDiscount = (remainingAmt * (Number(rew.discountPercent) || 0)) / 100;
          linesToDeductFrom = matching;
        } else if (rew.rewardType === "FLAT_DISCOUNT") {
          potentialDiscount = Math.min(Number(rew.discountAmount) || 0, remainingAmt);
          linesToDeductFrom = matching;
        } else if (rew.rewardType === "SET_PRICE" || offer.offerType === "COMBO_PRICE") {
          potentialDiscount = Math.max(0, remainingAmt - (Number(rew.discountAmount) || 0));
          linesToDeductFrom = matching;
        } else if (rew.rewardType === "FREE_ITEM") {
          const freeQty = Number(rew.rewardQuantity) || 1;
          const rewardIds = rew.specificItemId ? [String(rew.specificItemId)] : [];
          const isBogo =
            rewardIds.length === 0 ||
            rewardIds.includes(String(condItemIds[0])) ||
            rew.rewardSelectionStrategy === "SAME_ITEM" ||
            offer.offerType === "BUY_X_GET_Y";

          if (isBogo) {
            const setSize = minQty + freeQty;
            const numFree = Math.floor(totalQty / setSize) * freeQty;
            if (numFree > 0) {
              const grossAmt = matching.reduce((sum, c) => sum + (Number(c.price) || 0) * (Number(c.quantity) || 0), 0);
              potentialDiscount = Math.min((grossAmt / totalQty) * numFree, remainingAmt);
              linesToDeductFrom = matching;
            }
          } else {
            const totalFreeAllowed = Math.floor(totalQty / minQty) * freeQty;
            if (totalFreeAllowed > 0) {
              let remFree = totalFreeAllowed;
              cart
                .filter((c) => rewardIds.includes(String(c.itemId)))
                .forEach((c) => {
                  const discQty = Math.min(Number(c.quantity) || 0, remFree);
                  if (discQty > 0) {
                    const cap = remainingByKey[c.key] || 0;
                    const disc = Math.min((Number(c.price) || 0) * discQty, cap);
                    potentialDiscount += disc;
                    remFree -= discQty;
                    deductFromRemaining([c], disc);
                  }
                });
            }
          }
        }
      }
    } else if (cond.applyOn === "CATEGORY") {
      const condCatIds = (cond.categoryIds || []).map(String);
      const matching = cart.filter((c) => condCatIds.includes(String(c.categoryId || "")));
      const totalQty = matching.reduce((sum, c) => sum + (Number(c.quantity) || 0), 0);
      const minQty = Number(cond.minQuantity) || 1;
      const remainingAmt = matching.reduce((sum, c) => sum + (remainingByKey[c.key] || 0), 0);

      if (totalQty >= minQty && remainingAmt > 0) {
        if (rew.rewardType === "PERCENT_DISCOUNT") {
          potentialDiscount = (remainingAmt * (Number(rew.discountPercent) || 0)) / 100;
          linesToDeductFrom = matching;
        } else if (rew.rewardType === "FLAT_DISCOUNT") {
          potentialDiscount = Math.min(Number(rew.discountAmount) || 0, remainingAmt);
          linesToDeductFrom = matching;
        } else if (rew.rewardType === "SET_PRICE" || offer.offerType === "COMBO_PRICE") {
          potentialDiscount = Math.max(0, remainingAmt - (Number(rew.discountAmount) || 0));
          linesToDeductFrom = matching;
        } else if (rew.rewardType === "FREE_ITEM") {
          const freeQty = Number(rew.rewardQuantity) || 1;
          const setSize = minQty + freeQty;
          const numFree = Math.floor(totalQty / setSize) * freeQty;
          if (numFree > 0) {
            const grossAmt = matching.reduce((sum, c) => sum + (Number(c.price) || 0) * (Number(c.quantity) || 0), 0);
            potentialDiscount = Math.min((grossAmt / totalQty) * numFree, remainingAmt);
            linesToDeductFrom = matching;
          }
        }
      }
    } else if (cond.applyOn === "BILL") {
      const remainingBill = cart.reduce((sum, c) => sum + (remainingByKey[c.key] || 0), 0);
      const minBill = Number(cond.minBillAmount) || 0;
      if (subtotal >= minBill && remainingBill > 0) {
        if (rew.rewardType === "PERCENT_DISCOUNT") {
          potentialDiscount = (remainingBill * (Number(rew.discountPercent) || 0)) / 100;
          linesToDeductFrom = cart;
        } else if (rew.rewardType === "FLAT_DISCOUNT") {
          potentialDiscount = Math.min(Number(rew.discountAmount) || 0, remainingBill);
          linesToDeductFrom = cart;
        }
      }
    }

    potentialDiscount = parseFloat(Math.max(0, potentialDiscount).toFixed(2));
    if (potentialDiscount > 0) {
      offerDiscountTotal += potentialDiscount;
      if (linesToDeductFrom.length > 0) {
        deductFromRemaining(linesToDeductFrom, potentialDiscount);
      }
      appliedOffers.push({
        offerId: offer._id,
        offerName: offer.name,
        discountAmount: potentialDiscount,
      });
      appliedOfferMap[offer._id] = potentialDiscount;
    }
  }

  return {
    offerDiscountTotal: parseFloat(Math.min(subtotal, offerDiscountTotal).toFixed(2)),
    appliedOffers,
    appliedOfferMap,
  };
};
