/**
 * Subscription display logic shared by AppContent, Sidebar, Navbar.
 * Prefer organization payload (same source as Organization page) over JWT snapshot.
 */
export const LIVE_SUBSCRIPTION_STATUSES = ["active", "trial", "grace", "base", "free", "paid"];

export function computeUserHasActiveSubscription(user, organization) {
    if (user?.isSuperAdmin || user?.role === 'superadmin' || user?.role?.name === 'superadmin') return true;
    if (organization?.canWrite === true) return true;
    
    const trialStatus = String(organization?.trialRunStatus || user?.subscription?.trialRunStatus || "").toLowerCase();
    if (trialStatus === "approved") return true;
    if (organization?.isTrialRunApproved === true || user?.subscription?.isTrialRunApproved === true) return true;
    if (user?.subscription?.plan === "Trial Run") return true;

    const orgId = organization?.id ?? organization?._id;
    if (orgId != null && orgId !== "") {
        const st = String(organization.subscriptionStatus || "inactive").toLowerCase();
        if (LIVE_SUBSCRIPTION_STATUSES.includes(st)) {
            const endRaw = organization.subscriptionEndDate;
            if (endRaw) {
                const end = new Date(endRaw);
                if (!Number.isNaN(end.getTime()) && end < new Date()) return false;
            }
            return true;
        }
        return false;
    }
    return user?.subscription?.active === true;
}

export function isSubscriptionPaymentPending(organization) {
    const st = String(organization?.subscriptionStatus || "").toLowerCase();
    return st === "pending_payment" || st === "pending";
}

export function isSubscriptionTrial(user, organization) {
    if (isSubscriptionPaymentPending(organization)) return false;
    const orgStatus = String(organization?.subscriptionStatus || "").toLowerCase();
    if (orgStatus === "trial") return true;
    const userStatus = String(user?.subscription?.status || "").toLowerCase();
    if (userStatus === "trial") return true;
    return user?.subscription?.isTrial === true && orgStatus !== "active" && orgStatus !== "paid";
}

/** Plan name for sidebar badge (not including " PLAN " suffix). */
export function getSubscriptionPlanLabel(user, organization) {
    const raw =
        (user?.subscription?.active && user?.subscription?.plan) ||
        (organization?.planName && organization.planName !== "Waiting for payment confirmation" && organization.planName !== "No Active Plan"
            ? organization.planName
            : null) ||
        user?.subscription?.plan ||
        "Active";
    return String(raw).replace(/\s+plan$/i, "").trim() || "Active";
}
