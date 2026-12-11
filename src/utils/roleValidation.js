/**
 * Validate that at least one Dashboard permission is selected whenever a Dashboard module
 * is available in the role's permission list.
 */
export function hasRequiredDashboardPermission(availableModules = [], permissionsPayload = []) {
    const dashboardModules = (availableModules || []).filter((am) => {
        const modObj = am?.module && typeof am.module === "object" ? am.module : am;
        const label = String(
            modObj?.moduleName ||
            modObj?.name ||
            modObj?.moduleCode ||
            modObj?.code ||
            modObj?.key ||
            ""
        )
            .trim()
            .toUpperCase();
        return label === "DASHBOARD" || label.includes("DASHBOARD");
    });

    if (dashboardModules.length === 0) return true;

    const dashboardModuleIds = new Set(
        dashboardModules
            .map((am) => {
                const modObj = am?.module && typeof am.module === "object" ? am.module : am;
                return String(am?.moduleId?._id || am?.moduleId || modObj?._id || am?.module || "");
            })
            .filter(Boolean)
    );

    return (permissionsPayload || []).some(
        (entry) =>
            dashboardModuleIds.has(String(entry.moduleId)) &&
            Array.isArray(entry.actions) &&
            entry.actions.length > 0
    );
}
