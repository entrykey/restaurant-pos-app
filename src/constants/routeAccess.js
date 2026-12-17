/**
 * Maps sidebar/route keys to (moduleId, permissionId?) for permission checks.
 * If action is omitted, access is granted when user has any permission in that module.
 */
import { MODULES } from "./modules";
import { ACTIONS } from "./actions";

export const ROUTE_ACCESS = Object.freeze({
  DASHBOARD: { module: MODULES.DASHBOARD },
  DINING: { module: MODULES.POS, action: 'pos.dining' },
  DINING_ORDERS: { module: MODULES.DINING_ORDERS, action: ACTIONS.DINING_ORDERS_VIEW },
  TAKEAWAY: { module: MODULES.POS, action: 'POS.DINING.TAKEAWAY' },
  DIRECT_SALE: { module: MODULES.POS, action: 'pos.direct_sale' },
  WHOLESALE: { module: MODULES.POS, action: 'pos.wholesale' },
  ONLINE_ORDERS: { module: 'ONLINE.ORDERS', action: 'MANAGE.ONLINE.ORDERS' },
  KDS: { module: MODULES.KDS },
  RESERVATIONS: { module: MODULES.RESERVATIONS, action: ACTIONS.RESERVATION_VIEWING },
  MYATTENDANCE: { module: MODULES.MYATTENDANCE },
  MYLEAVES: { module: MODULES.MYLEAVES },
  MYSALARY: { module: MODULES.MYSALARY },
  INVENTORY: { module: MODULES.INVENTORY },
  REPORTS: { module: MODULES.REPORTS },
  SETTINGS: { module: MODULES.SETTINGS },
  STAFF: { module: MODULES.STAFF, action: ACTIONS.STAFF_VIEW },
  STAFF_DASHBOARD: { module: MODULES.DASHBOARD, action: ACTIONS.STAFF_DASHBOARD },
  ORGANIZATION: { module: MODULES.ORGANIZATION, action: ACTIONS.ORGANIZATION_VIEW },
  SUPPLIERS: { module: MODULES.PARTIES, action: ACTIONS.SUPPLIER_VIEW },
  PARTIES: { module: MODULES.PARTIES }, // Access if user has any PARTIES permission (supplier/customer)
  SERVICE: { module: MODULES.SERVICE },
  PURCHASES: { module: MODULES.PURCHASE, action: ACTIONS.PURCHASE_VIEW },
  BUSINESS_TYPES: { module: MODULES.BUSINESS_TYPES },
  SHOP_MANAGEMENT: { module: MODULES.SHOP_MANAGEMENT },
  PLAN_MANAGEMENT: { module: MODULES.PLAN_MANAGEMENT },
  SUBSCRIPTION_MANAGEMENT: { module: MODULES.SUBSCRIPTION_MANAGEMENT },
  TABLE_MANAGEMENT: { module: MODULES.TABLE_MANAGEMENT, action: ACTIONS.TABLE_VIEWING },
  OFFERS: { module: MODULES.OFFER_MANAGEMENT, action: ACTIONS.OFFER_MANAGE },
  CLIENT_MANAGEMENT: { module: MODULES.CLIENT_MANAGEMENT },
  SALE_MARKING: { module: MODULES.SALE_MARKING, action: "MANAGE.SALEMARKING" },
  SALES_HISTORY: { module: MODULES.SALES_HISTORY, action: "MANAGE.SALES" },
  SALES_RETURN: { module: MODULES.SALES_RETURN, action: "VIEW.SALESRETURN" },
  PAY_IN: { module: MODULES.PAY_IN, action: "VIEW PAYIN" },
  PAY_OUT: { module: MODULES.PAY_OUT, action: "VIEW PAYOUT" },
  PURCHASE_RETURN: { module: MODULES.PURCHASE_RETURN, action: "VIEW.PURCHASERETURN" },
  DELIVERY_SETTINGS: { module: 'settings', action: 'DELIVERY.SETTINGS' },
  DELIVERY_MANAGEMENT: { module: MODULES.DELIVERY_MANAGEMENT, action: ACTIONS.MANAGE_DELIVERY_REQUESTS },
  DELIVERY_SETTLEMENT: { module: MODULES.DELIVERY_SETTLEMENT, action: ACTIONS.DELIVERY_COLLECTION },
  OPERATING_EXPENSES: { module: MODULES.EXPENSE_LEDGER, action: ACTIONS.MANAGE_EXPENSE },
});

// Define order in sidebar
export const ROUTE_KEYS_ORDER = [
  'DASHBOARD',
  'DINING',
  'DINING_ORDERS',
  'TAKEAWAY',
  'DIRECT_SALE',
  'WHOLESALE',
  'ONLINE_ORDERS',
  'DELIVERY_MANAGEMENT',
  'DELIVERY_SETTLEMENT',
  'RESERVATIONS',
  'KDS',
  'TABLE_MANAGEMENT',
  'SALE_MARKING',
  'SALES_HISTORY',
  'SALES_RETURN',
  'PAY_IN',
  'INVENTORY',
  'OPERATING_EXPENSES',
  'PURCHASES',
  'PURCHASE_RETURN',
  'PAY_OUT',
  'PARTIES',
  'SUPPLIERS',
  'SERVICE',
  'STAFF',
  'REPORTS',
  'OFFERS',
  'ORGANIZATION',
  'BUSINESS_TYPES',
  'CLIENT_MANAGEMENT',
  'SHOP_MANAGEMENT',
  'PLAN_MANAGEMENT',
  'SUBSCRIPTION_MANAGEMENT',
  'MYATTENDANCE',
  'MYLEAVES',
  'MYSALARY',
  'SETTINGS'
];

/** Map route key to path for redirects */
export const ROUTE_KEY_TO_PATH = Object.freeze({
  DASHBOARD: "/dashboard",
  STAFF_DASHBOARD: "/staff-dashboard",
  MYATTENDANCE: "/my-attendance",
  MYLEAVES: "/my-leaves",
  MYSALARY: "/my-salary",
  DINING: "/dininghall",
  DINING_ORDERS: "/dining-orders",
  TAKEAWAY: "/takeaway",
  DIRECT_SALE: "/takeaway",
  WHOLESALE: "/wholesale",
  ONLINE_ORDERS: "/online-orders",
  DELIVERY_MANAGEMENT: "/delivery-management",
  DELIVERY_SETTLEMENT: "/delivery-settlement",
  KDS: "/kds",
  RESERVATIONS: "/reservations",
  INVENTORY: "/inventory",
  OPERATING_EXPENSES: "/dashboard/operating-expenses",
  REPORTS: "/reports",
  SETTINGS: "/settings",
  STAFF: "/staff",
  ORGANIZATION: "/organization",
  SUPPLIERS: "/suppliers",
  PARTIES: "/parties",
  SERVICE: "/service",
  PURCHASES: "/purchases",
  BUSINESS_TYPES: "/business-types",
  SHOP_MANAGEMENT: "/shop-management",
  PLAN_MANAGEMENT: "/plan-management",
  SUBSCRIPTION_MANAGEMENT: "/subscription-management",
  TABLE_MANAGEMENT: "/table-management",
  OFFERS: "/offers",
  CLIENT_MANAGEMENT: "/client-management",
  SALE_MARKING: "/sale-marking",
  SALES_HISTORY: "/sales-history",
  SALES_RETURN: "/salesreturn",
  PAY_IN: "/dashboard/pay-in",
  PAY_OUT: "/dashboard/pay-out",
  PURCHASE_RETURN: "/purchasereturn",
});

/** Resolve first path the user is allowed to access (for redirect when denying a route) */
export function getFirstAllowedPath(can, canModule) {
  if (typeof can === 'function' && typeof canModule === 'function') {
    for (const key of ROUTE_KEYS_ORDER) {
      const r = ROUTE_ACCESS[key];
      if (!r) continue;
      const allowed = r.action != null && r.action !== undefined ? can(r.module, r.action) : canModule(r.module);
      if (allowed) return ROUTE_KEY_TO_PATH[key] || "/profile";
    }
  }
  return "/profile";
}
