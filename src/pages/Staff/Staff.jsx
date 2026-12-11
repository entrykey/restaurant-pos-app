import React, { useState, useEffect, useMemo } from "react";
import { useParams } from "react-router-dom";
import { ShieldCheck, Plus, X, ChevronDown, ChevronUp, Clock, AlertCircle, Calendar, RefreshCw, Wallet, Sliders, Code, MapPin, Check, Eye, EyeOff, KeyRound, Copy } from "lucide-react";
import ThemeLoader from "../../components/ui/ThemeLoader";
import toast from "react-hot-toast";
import { hasRequiredDashboardPermission } from "../../utils/roleValidation";
import CommonTable from "../../components/CommonTable";
import { PERMISSIONS } from "./StaffService";
import PayrollManagement from "./PayrollManagement";
import { ROUTE_ACCESS } from "../../config/permissionStructure";
import CommonSelect from "../../components/ui/CommonSelect";
import { useAuth } from "../../context/AuthContext";
import { roleService, shopService, branchService, subscriptionService, employeeService, attendanceService } from "../../services/api";
import DatePicker from "../../components/ui/DatePicker";
import { useTheme } from "../../context/ThemeContext";
import SubscriptionNoticeModal from "../../components/modals/SubscriptionNoticeModal";
import AttendanceCorrectionModal from "../../components/modals/AttendanceCorrectionModal";
import LeaveReviewModal from "../../components/modals/LeaveReviewModal";
import { leaveService } from "../../services/api";
import { useApp } from "../../context/AppContext";
import { validateEmail, sanitizeEmailInput } from "../../utils/validation";

const isBranchDisabled = (branch) => {
    if (!branch) return true;
    if (branch.status && branch.status !== "ACTIVE") return true;
    if (branch.isActive === false) return true;
    if (branch.disabled === true) return true;
    return false;
};

const Staff = ({
    setStaffList,
    setRolesList,
    hasPermissionFor,
}) => {
    const { theme } = useTheme();
    const { activeBranchId } = useApp();
    const [activeStaffTab, setActiveStaffTab] = useState("staff");

    // Employee State
    const [employees, setEmployees] = useState([]);
    const [isEmployeesLoading, setIsEmployeesLoading] = useState(false);
    const [isSubmittingEmployee, setIsSubmittingEmployee] = useState(false);

    // Roles State
    const [roles, setRoles] = useState([]);
    const [isRolesLoading, setIsRolesLoading] = useState(false);

    const { user } = useAuth();


    // Attendance State (inside Staff page)
    const [attendancePolicies, setAttendancePolicies] = useState([]);
    const [attendanceAssignments, setAttendanceAssignments] = useState([]);
    const [attendanceLogs, setAttendanceLogs] = useState([]);
    const [isAttendanceLoading, setIsAttendanceLoading] = useState(false);
    const [attendanceError, setAttendanceError] = useState("");

    const [attendanceBranchId, setAttendanceBranchId] = useState("");
    const [attendanceEmployeeId, setAttendanceEmployeeId] = useState("");
    const [attendanceStartDate, setAttendanceStartDate] = useState("");
    const [attendanceEndDate, setAttendanceEndDate] = useState("");

    const [allLeaves, setAllLeaves] = useState([]);
    const [isLeavesLoading, setIsLeavesLoading] = useState(false);
    const [selectedLeave, setSelectedLeave] = useState(null);
    const [isLeaveModalOpen, setIsLeaveModalOpen] = useState(false);
    const [pendingLeavesCount, setPendingLeavesCount] = useState(0);

    const DEFAULT_POLICY_RULES = {
        shiftStartLocal: "09:00",
        shiftEndLocal: "18:00",
        graceMinutes: 10,
        halfDayMinutes: 240,
        fullDayMinutes: 480,
        weeklyOffDays: [0], // 0 = Sunday
        overtimeAfterMinutes: 480,
        overtimeRequiresApproval: false,
        gpsRequired: false,
        geoFenceMeters: 100,
        minVisits: 0,
        minTasks: 0,
    };

    const parseRulesToStructured = (rawRules = {}) => {
        return {
            shiftStartLocal: rawRules.shiftStartLocal || rawRules.shiftStartTime || "09:00",
            shiftEndLocal: rawRules.shiftEndLocal || rawRules.shiftEndTime || "18:00",
            graceMinutes: rawRules.graceMinutes !== undefined ? Number(rawRules.graceMinutes) : 10,
            halfDayMinutes: rawRules.halfDayMinutes !== undefined ? Number(rawRules.halfDayMinutes) : (rawRules.halfDayHours ? Number(rawRules.halfDayHours) * 60 : 240),
            fullDayMinutes: rawRules.fullDayMinutes !== undefined ? Number(rawRules.fullDayMinutes) : (rawRules.fullDayHours ? Number(rawRules.fullDayHours) * 60 : 480),
            weeklyOffDays: Array.isArray(rawRules.weeklyOffDays) ? rawRules.weeklyOffDays : [0],
            overtimeAfterMinutes: rawRules.overtimeAfterMinutes !== undefined ? Number(rawRules.overtimeAfterMinutes) : (rawRules.overtimeAfterHours ? Number(rawRules.overtimeAfterHours) * 60 : 480),
            overtimeRequiresApproval: Boolean(rawRules.overtimeRequiresApproval),
            gpsRequired: Boolean(rawRules.gpsRequired),
            geoFenceMeters: rawRules.geoFenceMeters !== undefined ? Number(rawRules.geoFenceMeters) : 100,
            minVisits: rawRules.minVisits !== undefined ? Number(rawRules.minVisits) : 0,
            minTasks: rawRules.minTasks !== undefined ? Number(rawRules.minTasks) : 0,
        };
    };

    const convertStructuredToRules = (struct) => {
        return {
            shiftStartLocal: struct.shiftStartLocal || "09:00",
            shiftEndLocal: struct.shiftEndLocal || "18:00",
            graceMinutes: Number(struct.graceMinutes) || 0,
            halfDayMinutes: Number(struct.halfDayMinutes) || 240,
            fullDayMinutes: Number(struct.fullDayMinutes) || 480,
            weeklyOffDays: Array.isArray(struct.weeklyOffDays) ? struct.weeklyOffDays : [0],
            overtimeAfterMinutes: Number(struct.overtimeAfterMinutes) || 480,
            overtimeRequiresApproval: Boolean(struct.overtimeRequiresApproval),
            gpsRequired: Boolean(struct.gpsRequired),
            geoFenceMeters: Number(struct.geoFenceMeters) || 100,
            minVisits: Number(struct.minVisits) || 0,
            minTasks: Number(struct.minTasks) || 0,
        };
    };

    const [isCreatePolicyOpen, setIsCreatePolicyOpen] = useState(false);
    const [editingPolicy, setEditingPolicy] = useState(null);
    const [ruleEditorMode, setRuleEditorMode] = useState("FORM"); // "FORM" or "JSON"
    const [structuredRules, setStructuredRules] = useState(DEFAULT_POLICY_RULES);
    const [policyForm, setPolicyForm] = useState({
        branchId: "",
        name: "",
        description: "",
        status: "ACTIVE",
        isDefault: false,
        policyType: "SHIFT"
    });
    const [rulesJsonText, setRulesJsonText] = useState("");

    const updateStructuredRule = (key, value) => {
        setStructuredRules((prev) => {
            const next = { ...prev, [key]: value };
            setRulesJsonText(JSON.stringify(convertStructuredToRules(next), null, 2));
            return next;
        });
    };

    const toggleWeeklyOffDay = (dayId) => {
        setStructuredRules((prev) => {
            const current = Array.isArray(prev.weeklyOffDays) ? prev.weeklyOffDays : [];
            const nextDays = current.includes(dayId)
                ? current.filter((d) => d !== dayId)
                : [...current, dayId].sort((a, b) => a - b);
            const next = { ...prev, weeklyOffDays: nextDays };
            setRulesJsonText(JSON.stringify(convertStructuredToRules(next), null, 2));
            return next;
        });
    };

    const openCreatePolicy = () => {
        setEditingPolicy(null);
        setPolicyForm({
            branchId: attendanceBranchId || "",
            name: "",
            description: "",
            status: "ACTIVE",
            isDefault: false,
            policyType: "SHIFT"
        });
        const defaultStruct = { ...DEFAULT_POLICY_RULES };
        setStructuredRules(defaultStruct);
        setRulesJsonText(JSON.stringify(convertStructuredToRules(defaultStruct), null, 2));
        setRuleEditorMode("FORM");
        setIsCreatePolicyOpen(true);
    };

    const openEditPolicy = (policy) => {
        setEditingPolicy(policy);
        setPolicyForm({
            branchId: policy.branchId?._id || policy.branchId || "",
            name: policy.name || "",
            description: policy.description || "",
            status: policy.status || "ACTIVE",
            isDefault: !!policy.isDefault,
            policyType: policy.policyType || "SHIFT"
        });
        const parsedStruct = parseRulesToStructured(policy.rules || {});
        setStructuredRules(parsedStruct);
        setRulesJsonText(JSON.stringify(policy.rules || convertStructuredToRules(parsedStruct), null, 2));
        setRuleEditorMode("FORM");
        setIsCreatePolicyOpen(true);
    };

    const handleSavePolicy = async () => {
        if (!policyForm.name?.trim()) {
            toast.error("Policy name is required");
            return;
        }

        let finalRules = {};
        if (ruleEditorMode === "JSON") {
            try {
                finalRules = rulesJsonText ? JSON.parse(rulesJsonText) : {};
            } catch (e) {
                toast.error("Invalid Rules JSON syntax. Please check syntax or switch to Form view.");
                return;
            }
        } else {
            finalRules = convertStructuredToRules(structuredRules);
        }

        const payload = {
            branchId: policyForm.branchId || null,
            name: policyForm.name.trim(),
            description: policyForm.description,
            status: policyForm.status,
            isDefault: policyForm.isDefault,
            policyType: policyForm.policyType,
            rules: finalRules
        };

        try {
            if (editingPolicy) {
                const policyId = editingPolicy._id || editingPolicy.id;
                await attendanceService.updatePolicy(policyId, payload);
                toast.success("Attendance Policy updated successfully!");
            } else {
                await attendanceService.createPolicy(payload);
                toast.success("Attendance Policy created successfully!");
            }
            setIsCreatePolicyOpen(false);
            setEditingPolicy(null);
            await refreshAttendanceData();
        } catch (err) {
            console.error("Failed to save attendance policy:", err);
            const errMsg = typeof err === "string" ? err : (err.message || err.response?.data?.message || "Failed to save attendance policy");
            toast.error(errMsg);
        }
    };

    const [isAssignPolicyOpen, setIsAssignPolicyOpen] = useState(false);
    const [assignForm, setAssignForm] = useState({
        employeeId: "",
        policyId: "",
        branchId: "",
        effectiveFrom: new Date().toISOString().split("T")[0],
        priority: 0
    });

    const [availablePolicies, setAvailablePolicies] = useState([]);

    // Create Role Dialog State
    const [isCreateRoleOpen, setIsCreateRoleOpen] = useState(false);
    const [newRoleName, setNewRoleName] = useState("");
    const [newRoleCode, setNewRoleCode] = useState("");
    const [newRoleScope, setNewRoleScope] = useState("SHOP");
    const [newRoleDescription, setNewRoleDescription] = useState("");
    const [branches, setBranches] = useState([]);
    const [availablePermissions, setAvailablePermissions] = useState([]);
    const [selectedPermissions, setSelectedPermissions] = useState({});
    const [expandedModules, setExpandedModules] = useState({});
    const [isLoadingData, setIsLoadingData] = useState(false);

    // Safely check if the user has STAFF.VIEW.ALL or is an owner/superadmin
    const hasViewAllStaff = user?.isSuperAdmin || user?.isOwner || (Array.isArray(user?.permissions)
        ? user.permissions.includes("STAFF.VIEW.ALL")
        : Object.values(user?.permissions || {}).flat().includes("STAFF.VIEW.ALL"));

    const canManageLeaves = user?.isSuperAdmin || user?.isOwner || (Array.isArray(user?.permissions)
        ? user.permissions.includes("MANAGE.EMPLOYEELEAVES")
        : Object.values(user?.permissions || {}).flat().includes("MANAGE.EMPLOYEELEAVES"));

    const canManageSalary = user?.isSuperAdmin || user?.isOwner || (Array.isArray(user?.permissions)
        ? user.permissions.includes("MANAGE.EMPLOYEESALARY")
        : Object.values(user?.permissions || {}).flat().includes("MANAGE.EMPLOYEESALARY"));

    // Shop fetching logic removed - now handled globally in AppContext/Navbar

    // Edit Role Dialog State
    const [isEditRoleOpen, setIsEditRoleOpen] = useState(false);
    const [editingRole, setEditingRole] = useState(null);
    const [editRoleName, setEditRoleName] = useState("");
    const [editRoleCode, setEditRoleCode] = useState("");
    const [editRoleScope, setEditRoleScope] = useState("SHOP");
    const [editRoleDescription, setEditRoleDescription] = useState("");
    const [editSelectedPermissions, setEditSelectedPermissions] = useState({});
    const [editExpandedModules, setEditExpandedModules] = useState({});

    // Reset Employee Password Modal State
    const [resetPasswordEmployee, setResetPasswordEmployee] = useState(null);
    const [resetPasswordInput, setResetPasswordInput] = useState("");
    const [resetPasswordResult, setResetPasswordResult] = useState("");
    const [isResettingPassword, setIsResettingPassword] = useState(false);
    const [isPasswordCopied, setIsPasswordCopied] = useState(false);

    const generateTempPassword = () => {
        const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789@#";
        let out = "";
        for (let i = 0; i < 8; i++) {
            out += chars.charAt(Math.floor(Math.random() * chars.length));
        }
        return out;
    };

    const openResetPasswordModal = (employee) => {
        setResetPasswordEmployee(employee);
        setResetPasswordInput(generateTempPassword());
        setResetPasswordResult("");
        setIsPasswordCopied(false);
    };

    const handleResetPasswordSubmit = async (e) => {
        if (e) e.preventDefault();
        if (!resetPasswordEmployee) return;
        const empId = resetPasswordEmployee._id || resetPasswordEmployee.id;
        const pwd = resetPasswordInput.trim();
        if (pwd.length < 4) {
            toast.error("Password must be at least 4 characters");
            return;
        }
        setIsResettingPassword(true);
        try {
            const res = await employeeService.resetPassword(empId, pwd);
            const finalPwd = res?.password || pwd;
            setResetPasswordResult(finalPwd);
            setIsPasswordCopied(false);
            toast.success(`Password reset for ${resetPasswordEmployee.userId?.name || "staff member"}`);
        } catch (err) {
            toast.error(err?.message || "Failed to reset password");
        } finally {
            setIsResettingPassword(false);
        }
    };

    const handleCopyResetPassword = async () => {
        const text = resetPasswordResult || resetPasswordInput;
        if (!text) return;
        try {
            await navigator.clipboard.writeText(text);
            setIsPasswordCopied(true);
            toast.success("Password copied to clipboard");
            setTimeout(() => setIsPasswordCopied(false), 2000);
        } catch {
            toast.error("Could not copy password");
        }
    };

    // Create Employee Dialog State
    const [isCreateEmployeeOpen, setIsCreateEmployeeOpen] = useState(false);
    const [showCreatePassword, setShowCreatePassword] = useState(false);
    const [createValidationErrors, setCreateValidationErrors] = useState({});
    const [newEmpData, setNewEmpData] = useState({
        name: "",
        email: "",
        phone: "",
        password: "",
        roleId: "",
        designation: "",
        reportingTo: "",
        attendancePolicyId: "",
        salary: { amount: "", period: "monthly" },
        address: { line1: "", city: "", state: "", pincode: "" }
    });
    const [userSelectedBranchIds, setUserSelectedBranchIds] = useState([]);
    const [userAllBranches, setUserAllBranches] = useState(true);

    // Edit Employee Dialog State
    const [isEditEmployeeOpen, setIsEditEmployeeOpen] = useState(false);
    const [editValidationErrors, setEditValidationErrors] = useState({});
    const [editingEmployee, setEditingEmployee] = useState(null);
    const [editEmpData, setEditEmpData] = useState({
        name: "",
        email: "",
        phone: "",
        roleId: "",
        designation: "",
        reportingTo: "",
        attendancePolicyId: "",
        address: { line1: "", city: "", state: "", pincode: "" },
        salary: { amount: "", period: "monthly" },
        status: "ACTIVE"
    });
    const [editUserSelectedBranchIds, setEditUserSelectedBranchIds] = useState([]);
    const [editUserAllBranches, setEditUserAllBranches] = useState(false);
    const [isSubscriptionNoticeOpen, setIsSubscriptionNoticeOpen] = useState(false);
    const [potentialManagers, setPotentialManagers] = useState([]);
    const [isManagersLoading, setIsManagersLoading] = useState(false);

    const checkSubscriptionAndOpen = (openModalFn) => {
        // Only block staff members. Let owners pass as they might need to manage other subscribed shops
        // or take action to restore their subscription.
        const isOwnerByRole = user?.roles?.some(r => {
            const roleName = (r?.name || "").toLowerCase();
            return roleName === 'owner' || roleName === 'admin';
        });
        const isOwner = user?.isOwner || isOwnerByRole || user?.isSuperAdmin;

        if (!user?.isSuperAdmin && !isOwner && !user?.subscription?.active) {
            setIsSubscriptionNoticeOpen(true);
            return;
        }
        openModalFn();
    };

    const { shopName } = useParams();
    const { currentShopId: appShopId, branches: appBranches, organization } = useApp();

    const activeShopId = useMemo(() => {
        // 1. If URL has shopName matching a user shop, use that shop
        if (shopName) {
            const cleanSlug = shopName.toLowerCase().trim();
            const matchedShop = (user?.shops || []).find(s => {
                const sName = s.name || s.shopName || s.businessName || "";
                const slug = sName.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "");
                return slug === cleanSlug;
            });
            if (matchedShop?._id || matchedShop?.id) {
                return String(matchedShop._id || matchedShop.id);
            }
        }
        // 2. If active branch is selected, resolve shop from branch
        if (activeBranchId && Array.isArray(appBranches)) {
            const activeBranch = appBranches.find(b => String(b._id || b.id) === String(activeBranchId));
            if (activeBranch?.organizationId || activeBranch?.shopId) {
                return String(activeBranch.organizationId || activeBranch.shopId);
            }
        }
        // 3. Stored shop or organization
        const storedShop = localStorage.getItem("pos_shopId");
        if (storedShop && storedShop !== "null" && storedShop !== "undefined") {
            return String(storedShop);
        }
        if (organization?.id || organization?._id) {
            return String(organization.id || organization._id);
        }
        return String(appShopId || user?.shop_id || user?.shopId || "");
    }, [shopName, user?.shops, activeBranchId, appBranches, organization, appShopId, user?.shop_id, user?.shopId]);

    const shopId = activeShopId;

    // Fetch Employees
    useEffect(() => {
        const fetchEmployees = async () => {
            const needsEmployees =
                activeStaffTab === "staff" ||
                activeStaffTab === "attendance_policies" ||
                activeStaffTab === "attendance_logs";

            if (needsEmployees && shopId) {
                setIsEmployeesLoading(true);
                try {
                    const userId = user?.id || user?._id;
                    const data = await employeeService.getEmployeesByShopId(shopId, hasViewAllStaff, userId, shopId);
                    
                    // Filter by branch if activeBranchId is available
                    const filteredStaff = data.filter(emp => {
                        if (!activeBranchId) return true;
                        // Handle both object and ID forms of branch mapping
                        const branchIds = (emp.mapping?.branchIds || emp.allowedBranches || []).map(b => b?._id || b);
                        if (branchIds.length === 0 || emp.mapping?.allBranches) return true;
                        return branchIds.includes(activeBranchId);
                    });

                    const uniqueStaff = filteredStaff.filter((emp, index, self) =>
                        index === self.findIndex(e => (e._id || e.id) === (emp._id || emp.id))
                    );

                    setEmployees(uniqueStaff);
                    // Also update global staff list if setter is provided
                    if (setStaffList) {
                        const mappedStaff = filteredStaff.map(emp => ({
                            ...emp,
                            id: emp._id,
                            name: emp.userId?.name || "N/A",
                            role: emp.roleId?.name || "N/A",
                            phone: emp.userId?.phone || "",
                            active: emp.status === "ACTIVE"
                        }));
                        setStaffList(mappedStaff);
                    }
                } catch (error) {
                    console.error("Failed to fetch employees:", error);
                } finally {
                    setIsEmployeesLoading(false);
                }
            }
        };
        fetchEmployees();
    }, [activeStaffTab, shopId, hasViewAllStaff, isCreateEmployeeOpen, activeBranchId]);

    // Fetch Roles
    useEffect(() => {
        const fetchRoles = async () => {
            if ((activeStaffTab === "roles" || isCreateEmployeeOpen || isEditEmployeeOpen) && shopId) {
                setIsRolesLoading(true);
                try {
                    const userId = user?.id || user?._id;
                    const fetchedRoles = await roleService.getRolesByShopId(shopId, hasViewAllStaff, userId, shopId);
                    setRoles(fetchedRoles);
                    if (setRolesList) setRolesList(fetchedRoles);
                } catch (error) {
                    console.error("Failed to fetch roles:", error);
                } finally {
                    setIsRolesLoading(false);
                }
            }
        };
        fetchRoles();
    }, [activeStaffTab, isCreateEmployeeOpen, isEditEmployeeOpen, shopId, setRolesList, hasViewAllStaff, activeBranchId]);

    // Fetch Branches (Shared for both dialogs)
    useEffect(() => {
        const targetShop = shopId;
        if ((isCreateRoleOpen || isEditRoleOpen || isCreateEmployeeOpen || isCreatePolicyOpen || isAssignPolicyOpen || activeStaffTab === "attendance_logs" || activeStaffTab === "attendance_policies") && targetShop) {
            const fetchBranches = async () => {
                try {
                    const data = await branchService.getAllowedBranches();
                    setBranches(data || []);
                } catch (error) {
                    console.error("Error fetching branches:", error);
                }
            };
            fetchBranches();
        }
    }, [isCreateRoleOpen, isEditRoleOpen, isCreateEmployeeOpen, isCreatePolicyOpen, isAssignPolicyOpen, activeStaffTab, shopId]);

    // Fetch Potential Managers for Reporting To
    useEffect(() => {
        const targetShop = shopId;
        if ((isCreateEmployeeOpen || isEditEmployeeOpen) && targetShop) {
            const fetchManagers = async () => {
                setIsManagersLoading(true);
                try {
                    const data = await employeeService.getPotentialManagers(targetShop);
                    setPotentialManagers(data);

                    // Auto-select the owner as default "Reporting To" when creating a new employee
                    if (isCreateEmployeeOpen) {
                        const owner = data.find(m => m.isOwner === true);
                        if (owner) {
                            setNewEmpData(prev => ({
                                ...prev,
                                reportingTo: owner._id || owner.id || ""
                            }));
                        }
                    }
                } catch (error) {
                    console.error("Error fetching potential managers:", error);
                } finally {
                    setIsManagersLoading(false);
                }
            };
            fetchManagers();
        }
    }, [isCreateEmployeeOpen, isEditEmployeeOpen, shopId]);

    // Fetch Attendance Policies for Employee Dialogs
    useEffect(() => {
        const targetShop = shopId;
        if ((isCreateEmployeeOpen || isEditEmployeeOpen) && targetShop) {
            const fetchPolicies = async () => {
                try {
                    const data = await attendanceService.getPolicies({ shopId: targetShop });
                    setAvailablePolicies(data || []);
                } catch (error) {
                    console.error("Error fetching available policies:", error);
                }
            };
            fetchPolicies();
        }
    }, [isCreateEmployeeOpen, isEditEmployeeOpen, shopId]);


    const [pendingRequestsCount, setPendingRequestsCount] = useState(0);

    const refreshAttendanceData = React.useCallback(async () => {
        if (!shopId) return;
        setIsAttendanceLoading(true);
        setAttendanceError("");
        try {
            const [policies, assignments] = await Promise.all([
                attendanceService.getPolicies({ branchId: attendanceBranchId || undefined }),
                attendanceService.getAssignments({
                    employeeId: attendanceEmployeeId || undefined,
                    branchId: attendanceBranchId || undefined
                })
            ]);
            setAttendancePolicies(policies || []);
            setAttendanceAssignments(assignments || []);
        } catch (err) {
            console.error("Failed to refresh attendance data:", err);
            setAttendanceError(err?.message || "Failed to load attendance data");
        } finally {
            setIsAttendanceLoading(false);
        }
    }, [shopId, attendanceBranchId, attendanceEmployeeId]);

    const refreshAttendanceLogs = React.useCallback(async () => {
        setIsAttendanceLoading(true);
        setAttendanceError("");
        try {
            const logs = await attendanceService.getLogs({
                branchId: attendanceBranchId || undefined,
                employeeId: attendanceEmployeeId || undefined,
                startDate: attendanceStartDate || undefined,
                endDate: attendanceEndDate || undefined
            });
            setAttendanceLogs(logs || []);
            const pending = (logs || []).filter(l => l.correctionRequest?.status === 'PENDING').length;
            setPendingRequestsCount(pending);
        } catch (err) {
            console.error("Failed to fetch attendance logs:", err);
            setAttendanceError(err?.message || "Failed to load attendance logs");
        } finally {
            setIsAttendanceLoading(false);
        }
    }, [attendanceBranchId, attendanceEmployeeId, attendanceStartDate, attendanceEndDate]);

    const fetchAllLeaves = React.useCallback(async () => {
        if (!shopId) return;
        setIsLeavesLoading(true);
        try {
            const data = await leaveService.getAllLeaves();
            setAllLeaves(data || []);
            setPendingLeavesCount((data || []).filter(l => l.status === 'PENDING').length);
        } catch (err) {
            console.error("Failed to fetch all leaves:", err);
            toast.error("Failed to load leaves");
        } finally {
            setIsLeavesLoading(false);
        }
    }, [shopId]);

    const handleApproveLeave = async (id, response) => {
        try {
            await leaveService.reviewLeave(id, { status: 'APPROVED', managerResponse: response });
            toast.success("Leave approved");
            fetchAllLeaves();
        } catch (err) {
            toast.error(err?.message || "Failed to approve leave");
            throw err;
        }
    };

    const handleRejectLeave = async (id, response) => {
        try {
            await leaveService.reviewLeave(id, { status: 'REJECTED', managerResponse: response });
            toast.success("Leave rejected");
            fetchAllLeaves();
        } catch (err) {
            toast.error(err?.message || "Failed to reject leave");
            throw err;
        }
    };

    useEffect(() => {
        if (activeStaffTab === "employee_leaves") {
            fetchAllLeaves();
        }
    }, [activeStaffTab, fetchAllLeaves]);


    const [isCorrectionModalOpen, setIsCorrectionModalOpen] = useState(false);
    const [selectedLogForCorrection, setSelectedLogForCorrection] = useState(null);

    const handleCorrectionAction = async (logId, status, rejectionReason = "") => {
        try {
            await attendanceService.approveCorrection(logId, { status, rejectionReason });
            await refreshAttendanceLogs();
            toast.success(`Correction ${status.toLowerCase()} successful`);
        } catch (err) {
            console.error("Failed to process correction:", err);
            toast.error(err?.message || "Failed to process correction");
        }
    };

    useEffect(() => {
        if (activeStaffTab === "attendance_policies") {
            refreshAttendanceData();
        }
        if (activeStaffTab === "attendance_logs") {
            refreshAttendanceLogs();
        }
    }, [activeStaffTab, refreshAttendanceData, refreshAttendanceLogs]);



    // Fetch Permissions only for Role Dialog
    useEffect(() => {
        const targetShop = (isEditRoleOpen && (editingRole?.shopId?._id || editingRole?.shopId))
            ? String(editingRole.shopId?._id || editingRole.shopId)
            : activeShopId;

        if ((isCreateRoleOpen || isEditRoleOpen) && targetShop) {
            const fetchPermissions = async () => {
                setIsLoadingData(true);
                // Clear existing permissions to avoid showing stale data from another shop
                setAvailablePermissions([]);

                try {
                    const permissionsData = await subscriptionService.getShopPermissions(targetShop);
                    let allowedMods = permissionsData.allowedModules || [];

                    // Identify target shop business type if available
                    const matchedShop = (user?.shops || []).find(s => String(s.id || s._id) === String(targetShop));
                    const isRestaurantType = matchedShop?.businessType?.toString() === "6aa789fbc34b05001c8b63ad" ||
                        (matchedShop?.name || "").toLowerCase().includes("resto") ||
                        (matchedShop?.name || "").toLowerCase().includes("restaurant");

                    // If target shop is definitely non-restaurant (e.g. Retail, salon), double-check exclude restaurant-exclusive modules
                    if (matchedShop && !isRestaurantType) {
                        const restaurantExclusiveModules = new Set(['kds', 'table management', 'reservation', 'dining']);
                        allowedMods = allowedMods.filter(m => !restaurantExclusiveModules.has((m.moduleName || '').toLowerCase().trim()));
                    }

                    setAvailablePermissions(allowedMods);
                } catch (error) {
                    console.error("Error fetching permissions:", error);
                    setAvailablePermissions([]);
                } finally {
                    setIsLoadingData(false);
                }
            };
            fetchPermissions();
        } else {
            // Clear if modals are closed
            if (!isCreateRoleOpen && !isEditRoleOpen) {
                setAvailablePermissions([]);
                setExpandedModules({});
                // Don't clear selectedPermissions here if they are needed for something else, 
                // but usually they should be reset when closing.
            }
        }
    }, [isCreateRoleOpen, isEditRoleOpen, activeShopId, editingRole, user?.shops]);


    // --- Role Creation Handlers ---
    const toggleModuleExpand = (moduleId) => {
        setExpandedModules(prev => ({ ...prev, [moduleId]: !prev[moduleId] }));
    };

    const handlePermissionToggle = (moduleId, permissionId) => {
        setSelectedPermissions(prev => {
            const modulePerms = prev[moduleId] || [];
            if (modulePerms.includes(permissionId)) {
                return { ...prev, [moduleId]: modulePerms.filter(id => id !== permissionId) };
            } else {
                return { ...prev, [moduleId]: [...modulePerms, permissionId] };
            }
        });
    };

    const handleSelectAllModulePermissions = (moduleId, allPermissionIds, isChecked) => {
        setSelectedPermissions(prev => ({ ...prev, [moduleId]: isChecked ? allPermissionIds : [] }));
    };

    const validateDashboardPermissionSelected = (permissionsPayload) => {
        if (!hasRequiredDashboardPermission(availablePermissions, permissionsPayload)) {
            toast.error("Please select at least one Dashboard permission for this role");
            return false;
        }
        return true;
    };

    const handleCreateRole = async () => {
        if (!newRoleName.trim()) { toast.error("Please enter a role name"); return; }

        // Filter selected permissions against available permissions
        const allowedModuleIds = new Set(availablePermissions.map(am => String(am.moduleId)));

        const permissionsPayload = Object.entries(selectedPermissions)
            .filter(([module, perms]) => allowedModuleIds.has(String(module)) && perms.length > 0)
            .map(([module, perms]) => {
                const allowedPermIds = new Set(availablePermissions.find(am => String(am.moduleId) === String(module))?.permissions.map(p => String(p.permissionId)) || []);
                return {
                    moduleId: module,
                    actions: perms.filter(p => allowedPermIds.has(String(p)))
                };
            })
            .filter(entry => entry.actions.length > 0);

        if (!validateDashboardPermissionSelected(permissionsPayload)) return;

        const targetShop = shopId;
        const generatedCode = newRoleName.trim().toUpperCase().replace(/\s+/g, '_');
        const payload = {
            name: newRoleName,
            code: generatedCode,
            shopId: targetShop,
            scope: newRoleScope,
            description: newRoleDescription,
            permissions: permissionsPayload,
            isSystemRole: false
        };

        try {
            const createdRole = await roleService.createRole(payload);
            setIsCreateRoleOpen(false);
            setNewRoleName(""); setNewRoleCode(""); setNewRoleScope("SHOP"); setNewRoleDescription(""); setSelectedPermissions({});
            const userId = user?.id || user?._id;
            const fetchedRoles = await roleService.getRolesByShopId(shopId, hasViewAllStaff, userId, shopId);
            setRoles(fetchedRoles);
            if (setRolesList) setRolesList(fetchedRoles);

            // Auto-select newly created role in active employee modal
            const newRoleId = createdRole?._id || createdRole?.id;
            if (newRoleId) {
                if (isEditEmployeeOpen) {
                    setEditEmpData(prev => ({
                        ...prev,
                        roleId: String(newRoleId),
                        designation: createdRole?.name || prev.designation
                    }));
                }
                if (isCreateEmployeeOpen) {
                    setNewEmpData(prev => ({
                        ...prev,
                        roleId: String(newRoleId),
                        designation: createdRole?.name || prev.designation
                    }));
                }
            }
            toast.success("Role created successfully!");
        } catch (error) {
            console.error("Error creating role:", error);
            toast.error("Failed to create role: " + (error.message || "Unknown error"));
        }
    };

    // --- Role Edit Handlers ---
    const openEditRole = (role) => {
        if (!role) return;
        setEditingRole(role);
        setEditRoleName(role.name || "");
        setEditRoleCode(role.code || "");
        setEditRoleScope(role.scope || "SHOP");
        setEditRoleDescription(role.description || "");

        // role.permissions is array of { moduleId, actions: [...] }
        const permsMap = (role.permissions || []).reduce((acc, entry) => {
            const moduleId = entry?.moduleId?._id || entry?.moduleId;
            if (!moduleId) return acc;
            const actionIds = (entry.actions || []).map(p => p?._id || p).filter(Boolean);
            acc[String(moduleId)] = actionIds.map(String);
            return acc;
        }, {});
        setEditSelectedPermissions(permsMap);
        setEditExpandedModules({});
        setAvailablePermissions([]);
        setIsEditRoleOpen(true);
    };

    const toggleEditModuleExpand = (moduleId) => {
        setEditExpandedModules(prev => ({ ...prev, [moduleId]: !prev[moduleId] }));
    };

    const handleEditPermissionToggle = (moduleId, permissionId) => {
        setEditSelectedPermissions(prev => {
            const modulePerms = prev[moduleId] || [];
            if (modulePerms.includes(permissionId)) {
                return { ...prev, [moduleId]: modulePerms.filter(id => id !== permissionId) };
            } else {
                return { ...prev, [moduleId]: [...modulePerms, permissionId] };
            }
        });
    };

    const handleEditSelectAllModulePermissions = (moduleId, allPermissionIds, isChecked) => {
        setEditSelectedPermissions(prev => ({ ...prev, [moduleId]: isChecked ? allPermissionIds : [] }));
    };

    const handleUpdateRole = async () => {
        if (!editingRole) return;
        if (!editRoleName.trim()) { toast.error("Please enter a role name"); return; }

        // Filter selected permissions against available permissions (if available permissions are loaded)
        const allowedModuleIds = new Set(availablePermissions.map(am => String(am.moduleId)));

        const permissionsPayload = Object.entries(editSelectedPermissions)
            .filter(([module, perms]) => (allowedModuleIds.size === 0 || allowedModuleIds.has(String(module))) && Array.isArray(perms) && perms.length > 0)
            .map(([module, perms]) => {
                const allowedModule = availablePermissions.find(am => String(am.moduleId) === String(module));
                const allowedPermIds = allowedModule ? new Set(allowedModule.permissions.map(p => String(p.permissionId))) : null;
                return {
                    moduleId: module,
                    actions: allowedPermIds ? perms.filter(p => allowedPermIds.has(String(p))) : perms
                };
            })
            .filter(entry => entry.actions.length > 0);

        if (!validateDashboardPermissionSelected(permissionsPayload)) return;

        const generatedCode = editRoleName.trim().toUpperCase().replace(/\s+/g, '_');
        const payload = {
            name: editRoleName,
            code: generatedCode,
            shopId: editingRole.shopId?._id || editingRole.shopId,
            scope: editRoleScope,
            description: editRoleDescription,
            permissions: permissionsPayload,
        };

        try {
            const roleId = editingRole._id || editingRole.id;
            await roleService.updateRole(roleId, payload);
            setIsEditRoleOpen(false);
            setEditingRole(null);
            // Refresh roles list
            const userId = user?.id || user?._id;
            const fetchedRoles = await roleService.getRolesByShopId(shopId, hasViewAllStaff, userId, shopId);
            setRoles(fetchedRoles);
            if (setRolesList) setRolesList(fetchedRoles);
            toast.success("Role updated successfully!");
        } catch (error) {
            console.error("Error updating role:", error);
            toast.error("Failed to update role: " + (error.message || "Unknown error"));
        }
    };


    // --- Employee Creation Handlers ---
    const handleEmpDataChange = (field, value) => {
        setCreateValidationErrors(prev => ({
            ...prev,
            [field]: "",
            ...(field === "phone" || field === "email" ? { phone: "", email: "" } : {})
        }));
        setNewEmpData(prev => {
            let updatedValue = value;
            if (field === "name") {
                updatedValue = value.replace(/[^a-zA-Z\s.'-]/g, "");
            } else if (field === "phone") {
                updatedValue = value.replace(/\D/g, "").slice(0, 10);
            } else if (field === "salary") {
                if (value && value.amount !== undefined) {
                    const cleanAmount = String(value.amount).replace(/-/g, "");
                    updatedValue = { ...value, amount: cleanAmount };
                }
            }
            const updated = { ...prev, [field]: updatedValue };
            if (field === "roleId") {
                const selectedRole = roles.find(r => (r._id || r.id) === value);
                if (selectedRole) {
                    updated.designation = selectedRole.name;
                }
            }
            return updated;
        });
    };

    const handleUserBranchSelection = (branchId) => {
        const targetBranch = branches.find(b => (b._id || b.id) === branchId);
        if (targetBranch && isBranchDisabled(targetBranch)) {
            toast.error(`Branch "${targetBranch.name}" is disabled. Staff cannot be assigned to a disabled branch.`);
            return;
        }
        setUserSelectedBranchIds(prev =>
            prev.includes(branchId) ? prev.filter(id => id !== branchId) : [...prev, branchId]
        );
    };

    const validateCreateEmployeeForm = () => {
        const errors = {};
        const trimmedName = (newEmpData.name || "").trim();
        const trimmedEmail = (newEmpData.email || "").trim();
        const trimmedPhone = (newEmpData.phone || "").trim();
        const nameRegex = /^[a-zA-Z\s.'-]+$/;

        if (!trimmedName) {
            errors.name = "Full name is required";
        } else if (trimmedName.length < 2 || !/[a-zA-Z]/.test(trimmedName) || !nameRegex.test(trimmedName)) {
            errors.name = "Full name must be at least 2 valid letters";
        }

        if (!trimmedPhone && !trimmedEmail) {
            errors.phone = "Either mobile number or email address is required";
            errors.email = "Either mobile number or email address is required";
        }

        if (trimmedPhone) {
            const cleanPhone = trimmedPhone.replace(/\D/g, "");
            if (cleanPhone.length !== 10) {
                errors.phone = "Please enter a valid 10-digit mobile number";
            }
        }

        if (trimmedEmail) {
            if (!validateEmail(trimmedEmail)) {
                errors.email = "Please enter a valid email address (e.g. name@domain.com)";
            }
        }

        if (!newEmpData.roleId) {
            errors.roleId = "Please select a role";
        }

        if (newEmpData.salary?.amount !== undefined && newEmpData.salary?.amount !== "") {
            const salaryStr = String(newEmpData.salary.amount).trim();
            const salaryNum = Number(salaryStr);
            if (salaryStr !== "" && (isNaN(salaryNum) || salaryNum < 0 || /[^0-9.]/.test(salaryStr))) {
                errors.salary = "Please enter a valid non-negative salary amount";
            }
        }

        if (newEmpData.password && newEmpData.password.length < 6) {
            errors.password = "Password must be at least 6 characters";
        }

        setCreateValidationErrors(errors);
        return Object.keys(errors).length === 0;
    };

    const handleCreateEmployee = async () => {
        if (isSubmittingEmployee) return;

        if (!validateCreateEmployeeForm()) {
            return;
        }

        const trimmedName = (newEmpData.name || "").trim();
        const trimmedEmail = (newEmpData.email || "").trim();
        const trimmedPhone = (newEmpData.phone || "").trim();

        // Check for duplicate employee locally before API call
        if (trimmedEmail) {
            const cleanEmailLower = trimmedEmail.toLowerCase();
            const existingByEmail = employees.find(e => e.userId?.email && e.userId.email.toLowerCase() === cleanEmailLower);
            if (existingByEmail) {
                setCreateValidationErrors(prev => ({ ...prev, email: `A staff member with email "${trimmedEmail}" already exists` }));
                return;
            }
        }

        if (trimmedPhone) {
            const cleanPhoneDigits = trimmedPhone.replace(/\D/g, "");
            const existingByPhone = employees.find(e => e.userId?.phone && e.userId.phone.replace(/\D/g, "") === cleanPhoneDigits);
            if (existingByPhone) {
                setCreateValidationErrors(prev => ({ ...prev, phone: `A staff member with phone number "${trimmedPhone}" already exists` }));
                return;
            }
        }

        // 5. Disabled branch validation
        if (activeBranchId) {
            const currentBranchObj = branches.find(b => (b._id || b.id) === activeBranchId);
            if (currentBranchObj && isBranchDisabled(currentBranchObj)) {
                toast.error(`Cannot create staff for disabled branch "${currentBranchObj.name}".`);
                return;
            }
        }

        const selectedDisabledBranches = branches.filter(
            b => userSelectedBranchIds.includes(b._id || b.id) && isBranchDisabled(b)
        );
        if (selectedDisabledBranches.length > 0) {
            toast.error(`Cannot create staff for disabled branch: ${selectedDisabledBranches.map(b => b.name).join(", ")}`);
            return;
        }

        if (userAllBranches) {
            const activeBranches = branches.filter(b => !isBranchDisabled(b));
            if (activeBranches.length === 0 && branches.length > 0) {
                toast.error("Cannot create staff when all branches are disabled.");
                return;
            }
        } else {
            const activeSelectedBranchIds = userSelectedBranchIds.filter(id => {
                const b = branches.find(br => (br._id || br.id) === id);
                return b && !isBranchDisabled(b);
            });
            if (activeSelectedBranchIds.length === 0) {
                toast.error("Please select at least one active branch or enable 'Full Shop Access'.");
                return;
            }
        }

        setIsSubmittingEmployee(true);
        const targetShop = shopId;
        const payload = {
            ...newEmpData,
            name: trimmedName,
            email: trimmedEmail,
            phone: trimmedPhone,
            shopId: targetShop,
            branchIds: userSelectedBranchIds,
            allBranches: userAllBranches
        };

        try {
            const res = await employeeService.create(payload);
            const createdEmployee = res.data?.employee || res.employee || res;
            const newEmployeeId = createdEmployee._id || createdEmployee.id;

            // Handle Attendance Policy Assignment
            if (newEmpData.attendancePolicyId && newEmployeeId) {
                try {
                    await attendanceService.createAssignment({
                        employeeId: newEmployeeId,
                        policyId: newEmpData.attendancePolicyId,
                        effectiveFrom: new Date().toISOString().split("T")[0],
                        priority: 0
                    });
                } catch (assignError) {
                    console.error("Failed to assign policy to new employee:", assignError);
                }
            }

            setIsCreateEmployeeOpen(false);
            setNewEmpData({ name: "", email: "", phone: "", password: "", roleId: "", designation: "", reportingTo: "", attendancePolicyId: "", salary: { amount: "", period: "monthly" }, address: { line1: "", city: "", state: "", pincode: "" } });
            setUserSelectedBranchIds([]);
            // Refresh employees
            const userId = user?.id || user?._id;
            const data = await employeeService.getEmployeesByShopId(shopId, hasViewAllStaff, userId, shopId);
            const uniqueData = (data || []).filter((emp, index, self) =>
                index === self.findIndex(e => (e._id || e.id) === (emp._id || emp.id))
            );
            setEmployees(uniqueData);
            toast.success("Employee created successfully!");
        } catch (error) {
            console.error("Error creating employee:", error);
            const errMsg = typeof error === "string" ? error : (error.message || error.response?.data?.message || "Unknown error");
            toast.error("Failed to create employee: " + errMsg);
        } finally {
            setIsSubmittingEmployee(false);
        }
    };

    // --- Employee Edit Handlers ---
    const openEditEmployee = (employee) => {
        if (!employee) return;
        setEditValidationErrors({});
        setEditingEmployee(employee);
        const u = employee.userId || {};
        const rawRole = employee.mapping?.roleId || employee.roleId;
        const extractedRoleId = typeof rawRole === 'object' ? (rawRole?._id || rawRole?.id || "") : String(rawRole || "");

        setEditEmpData({
            name: u.name || "",
            email: u.email || "",
            phone: u.phone || "",
            roleId: extractedRoleId,
            designation: employee.designation || "",
            reportingTo: (employee.reportingTo?._id || employee.reportingTo || ""),
            address: employee.address || { line1: "", city: "", state: "", pincode: "" },
            status: u.status || employee.status || "ACTIVE",
            attendancePolicyId: "", // Default to empty, will fetch below
            salary: { 
                amount: employee.salary?.amount || "", 
                period: employee.salary?.period || "monthly" 
            }
        });

        // Try to fetch existing assignment
        const fetchCurrentAssignment = async () => {
            try {
                const employeeId = employee._id || employee.id;
                const assignments = await attendanceService.getAssignments({ employeeId });
                if (assignments && assignments.length > 0) {
                    const latest = assignments[0];
                    setEditEmpData(prev => ({ ...prev, attendancePolicyId: latest.policyId?._id || latest.policyId || "" }));
                }
            } catch (error) {
                console.error("Error fetching assignment for employee:", error);
            }
        };
        fetchCurrentAssignment();


        const branchIds = (employee.mapping?.branchIds || employee.allowedBranches || []).map(b => b?._id || b);
        setEditUserSelectedBranchIds(branchIds);
        setEditUserAllBranches(!!employee.mapping?.allBranches);
        setIsEditEmployeeOpen(true);
    };

    const handleEditEmpDataChange = (field, value) => {
        if (editValidationErrors[field]) {
            setEditValidationErrors(prev => ({ ...prev, [field]: null }));
        }
        setEditEmpData(prev => {
            let updatedValue = value;
            if (field === "name") {
                // Prevent special characters and numbers in name
                updatedValue = value.replace(/[^a-zA-Z\s.'-]/g, "");
            } else if (field === "phone") {
                // Allow only digits and limit to 10 digits
                updatedValue = value.replace(/\D/g, "").slice(0, 10);
            } else if (field === "salary") {
                if (value && value.amount !== undefined) {
                    const cleanAmount = String(value.amount).replace(/-/g, "");
                    updatedValue = { ...value, amount: cleanAmount };
                }
            }
            const updated = { ...prev, [field]: updatedValue };
            if (field === "roleId") {
                const selectedRole = roles.find(r => (r._id || r.id) === value);
                if (selectedRole) {
                    updated.designation = selectedRole.name;
                }
            }
            return updated;
        });
    };

    const handleEditUserBranchSelection = (branchId) => {
        const targetBranch = branches.find(b => (b._id || b.id) === branchId);
        if (targetBranch && isBranchDisabled(targetBranch)) {
            toast.error(`Branch "${targetBranch.name}" is disabled. Staff cannot be assigned to a disabled branch.`);
            return;
        }
        setEditUserSelectedBranchIds(prev =>
            prev.includes(branchId) ? prev.filter(id => id !== branchId) : [...prev, branchId]
        );
    };

    const validateEditEmployeeForm = () => {
        const errors = {};
        const trimmedName = (editEmpData.name || "").trim();
        const trimmedEmail = (editEmpData.email || "").trim();
        const trimmedPhone = (editEmpData.phone || "").trim();
        const nameRegex = /^[a-zA-Z\s.'-]+$/;

        if (!trimmedName) {
            errors.name = "Full name is required";
        } else if (trimmedName.length < 2 || !/[a-zA-Z]/.test(trimmedName) || !nameRegex.test(trimmedName)) {
            errors.name = "Full name must be at least 2 valid letters";
        }

        if (!trimmedPhone && !trimmedEmail) {
            errors.phone = "Either mobile number or email address is required";
            errors.email = "Either mobile number or email address is required";
        }

        if (trimmedPhone) {
            const cleanPhone = trimmedPhone.replace(/\D/g, "");
            if (cleanPhone.length !== 10) {
                errors.phone = "Please enter a valid 10-digit mobile number";
            }
        }

        if (trimmedEmail) {
            if (!validateEmail(trimmedEmail)) {
                errors.email = "Please enter a valid email address (e.g. name@domain.com)";
            }
        }

        if (!editEmpData.roleId) {
            errors.roleId = "Please select a role";
        }

        if (editEmpData.salary?.amount !== undefined && editEmpData.salary?.amount !== "") {
            const salaryStr = String(editEmpData.salary.amount).trim();
            const salaryNum = Number(salaryStr);
            if (salaryStr !== "" && (isNaN(salaryNum) || salaryNum < 0 || /[^0-9.]/.test(salaryStr))) {
                errors.salary = "Please enter a valid non-negative salary amount";
            }
        }

        setEditValidationErrors(errors);
        return Object.keys(errors).length === 0;
    };

    const handleUpdateEmployee = async () => {
        if (!editingEmployee) return;
        if (isSubmittingEmployee) return;

        if (!validateEditEmployeeForm()) {
            return;
        }

        const trimmedName = (editEmpData.name || "").trim();
        const trimmedEmail = (editEmpData.email || "").trim();
        const trimmedPhone = (editEmpData.phone || "").trim();

        const currentEmpId = editingEmployee._id || editingEmployee.id;
        if (trimmedEmail) {
            const cleanEmailLower = trimmedEmail.toLowerCase();
            const existingByEmail = employees.find(e => (e._id || e.id) !== currentEmpId && e.userId?.email && e.userId.email.toLowerCase() === cleanEmailLower);
            if (existingByEmail) {
                toast.error(`Another staff member with email "${trimmedEmail}" already exists.`);
                return;
            }
        }

        if (trimmedPhone) {
            const cleanPhoneDigits = trimmedPhone.replace(/\D/g, "");
            const existingByPhone = employees.find(e => (e._id || e.id) !== currentEmpId && e.userId?.phone && e.userId.phone.replace(/\D/g, "") === cleanPhoneDigits);
            if (existingByPhone) {
                toast.error(`Another staff member with phone number "${trimmedPhone}" already exists.`);
                return;
            }
        }

        // 1. Name validation (must be at least 2 characters, contain letters)
        const nameRegex = /^[a-zA-Z\s.'-]+$/;
        if (!trimmedName || trimmedName.length < 2 || !/[a-zA-Z]/.test(trimmedName) || !nameRegex.test(trimmedName)) {
            toast.error("Name must be at least 2 characters long and contain letters (e.g. Rahul Sharma)");
            return;
        }

        // 2. Mobile number validation (must be 10 digits if provided)
        if (trimmedPhone) {
            const cleanPhone = trimmedPhone.replace(/\D/g, "");
            if (cleanPhone.length !== 10) {
                toast.error("Mobile number must be a valid 10-digit number");
                return;
            }
        }

        // 3. Email validation (must be valid format if provided)
        if (trimmedEmail) {
            if (!validateEmail(trimmedEmail)) {
                toast.error("Please enter a valid email address (e.g. user@domain.com)");
                return;
            }
        }

        // 4. Salary amount validation (must be valid non-negative number, no symbols)
        if (editEmpData.salary?.amount !== undefined && editEmpData.salary?.amount !== "") {
            const salaryStr = String(editEmpData.salary.amount).trim();
            const salaryNum = Number(salaryStr);
            if (salaryStr !== "" && (isNaN(salaryNum) || salaryNum < 0 || /[^0-9.]/.test(salaryStr))) {
                toast.error("Please enter a valid non-negative numeric salary amount (e.g. 15000)");
                return;
            }
        }

        // 5. Disabled branch validation
        if (activeBranchId) {
            const currentBranchObj = branches.find(b => (b._id || b.id) === activeBranchId);
            if (currentBranchObj && isBranchDisabled(currentBranchObj)) {
                toast.error(`Cannot update staff because the selected branch "${currentBranchObj.name}" is disabled.`);
                return;
            }
        }

        const editSelectedDisabledBranches = branches.filter(
            b => editUserSelectedBranchIds.includes(b._id || b.id) && isBranchDisabled(b)
        );
        if (editSelectedDisabledBranches.length > 0) {
            toast.error(`Cannot assign staff to disabled branch(es): ${editSelectedDisabledBranches.map(b => b.name).join(", ")}`);
            return;
        }

        if (editUserAllBranches) {
            const activeBranches = branches.filter(b => !isBranchDisabled(b));
            if (activeBranches.length === 0 && branches.length > 0) {
                toast.error("Cannot assign staff when all branches are disabled.");
                return;
            }
        } else {
            const activeEditSelectedBranchIds = editUserSelectedBranchIds.filter(id => {
                const b = branches.find(br => (br._id || br.id) === id);
                return b && !isBranchDisabled(b);
            });
            if (activeEditSelectedBranchIds.length === 0) {
                toast.error("Please select at least one active branch or enable 'Full Shop Access'.");
                return;
            }
        }

        setIsSubmittingEmployee(true);
        const payload = {
            ...editEmpData,
            name: trimmedName,
            email: trimmedEmail,
            phone: trimmedPhone,
            shopId: shopId || editingEmployee.shopId?._id || editingEmployee.shopId,
            branchIds: editUserSelectedBranchIds,
            allBranches: editUserAllBranches
        };

        try {
            const employeeId = editingEmployee._id || editingEmployee.id;
            await employeeService.update(employeeId, payload);

            // Handle Attendance Policy Assignment (Update or Create)
            if (editEmpData.attendancePolicyId) {
                try {
                    const existing = await attendanceService.getAssignments({ employeeId });
                    if (existing && existing.length > 0) {
                        const latest = existing[0];
                        if (latest.policyId?._id !== editEmpData.attendancePolicyId && latest.policyId !== editEmpData.attendancePolicyId) {
                            await attendanceService.deleteAssignment(latest._id);
                            await attendanceService.createAssignment({
                                employeeId,
                                policyId: editEmpData.attendancePolicyId,
                                effectiveFrom: new Date().toISOString().split("T")[0],
                                priority: 0
                            });
                        }
                    } else {
                        await attendanceService.createAssignment({
                            employeeId,
                            policyId: editEmpData.attendancePolicyId,
                            effectiveFrom: new Date().toISOString().split("T")[0],
                            priority: 0
                        });
                    }
                } catch (assignError) {
                    console.error("Failed to update policy assignment:", assignError);
                }
            }

            setIsEditEmployeeOpen(false);
            setEditingEmployee(null);
            // Refresh employees
            const userId = user?.id || user?._id;
            const data = await employeeService.getEmployeesByShopId(shopId, hasViewAllStaff, userId, shopId);
            const uniqueData = (data || []).filter((emp, index, self) =>
                index === self.findIndex(e => (e._id || e.id) === (emp._id || emp.id))
            );
            setEmployees(uniqueData);
            if (setStaffList) {
                const mappedStaff = uniqueData.map(emp => ({
                    ...emp,
                    id: emp._id,
                    name: emp.userId?.name || "N/A",
                    role: emp.mapping?.roleId?.name || emp.roleId?.name || "N/A",
                    phone: emp.userId?.phone || "",
                    active: emp.status === "ACTIVE"
                }));
                setStaffList(mappedStaff);
            }
            toast.success("Employee updated successfully!");
        } catch (error) {
            console.error("Error updating employee:", error);
            const errMsg = typeof error === "string" ? error : (error.message || error.response?.data?.message || "Unknown error");
            toast.error("Failed to update employee: " + errMsg);
        } finally {
            setIsSubmittingEmployee(false);
        }
    };


    const staffAccess = ROUTE_ACCESS.STAFF;
    const canView = hasPermissionFor?.(staffAccess.module, staffAccess.resource, staffAccess.action);

    const attendancePoliciesAccess = ROUTE_ACCESS.ATTENDANCE_POLICIES;
    const canViewPolicies = hasPermissionFor?.(attendancePoliciesAccess.module, attendancePoliciesAccess.resource, attendancePoliciesAccess.action);

    const attendanceLogsAccess = ROUTE_ACCESS.ATTENDANCE_LOGS;
    const canViewLogs = hasPermissionFor?.(attendanceLogsAccess.module, attendanceLogsAccess.resource, attendanceLogsAccess.action);

    useEffect(() => {
        if (activeStaffTab === "attendance_policies" && !canViewPolicies) {
            setActiveStaffTab("staff");
        }
        if (activeStaffTab === "attendance_logs" && !canViewLogs) {
            setActiveStaffTab("staff");
        }
    }, [canViewPolicies, canViewLogs, activeStaffTab]);

    if (!canView) {
        return (
            <div className="p-8 text-center text-gray-500 font-bold">
                You do not have permission to access Staff Management.
            </div>
        );
    }

    return (
        <div className={`p-4 md:p-8 min-h-[calc(100vh-64px)] flex flex-col relative ${theme.pageBg}`}>
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-8 shrink-0">
                <h2 className={`text-2xl md:text-4xl font-black flex items-center ${theme.textHeading}`}>
                    <ShieldCheck className={`mr-3 ${theme.primaryIconText}`} /> Staff & Roles
                </h2>
                <div className="flex gap-3 w-full md:w-auto">
                    {activeStaffTab === "staff" ? (
                        <button
                            data-tour="staff-add-btn"
                            onClick={() => checkSubscriptionAndOpen(() => {
                                // Reset employee data safely so salary structure is preserved
                                setNewEmpData({ name: "", email: "", phone: "", password: "", roleId: "", designation: "", reportingTo: "", attendancePolicyId: "", salary: { amount: "", period: "monthly" }, address: { line1: "", city: "", state: "", pincode: "" } });
                                setIsCreateEmployeeOpen(true);
                            })}
                            className={`${theme.buttonBg} ${theme.buttonText} w-full md:w-auto justify-center px-6 py-3 rounded-2xl font-bold flex items-center gap-2 shadow-lg ${theme.buttonHoverBg} transition-all`}
                        >
                            <Plus size={20} /> Add Employee
                        </button>
                    ) : activeStaffTab === "roles" ? (
                        <div className="flex gap-2 w-full md:w-auto">
                            <button
                                onClick={async () => {
                                    if (!shopId) return;
                                    try {
                                        const result = await roleService.syncManagerRole(shopId);
                                        toast.success(`Shop Manager role ${result.action} (${result.permissionSource})`);
                                        const userId = user?.id || user?._id;
                                        const fetchedRoles = await roleService.getRolesByShopId(shopId, hasViewAllStaff, userId);
                                        setRoles(fetchedRoles);
                                        if (setRolesList) setRolesList(fetchedRoles);
                                    } catch (err) {
                                        toast.error(err?.message || 'Failed to sync manager role');
                                    }
                                }}
                                className={`${theme.sectionBg} border ${theme.borderLight} ${theme.textSecondary} flex-1 md:flex-none md:w-auto justify-center px-4 py-3 rounded-2xl font-bold flex items-center gap-2 hover:border-indigo-400 hover:text-indigo-500 transition-all text-sm whitespace-nowrap`}
                                title="Sync the auto Shop Manager role with current plan permissions"
                            >
                                <RefreshCw size={16} className="shrink-0" /> Sync Manager Role
                            </button>
                            <button
                                onClick={() => checkSubscriptionAndOpen(() => {
                                    setSelectedPermissions({});
                                    setExpandedModules({});
                                    setIsCreateRoleOpen(true);
                                })}
                                className={`${theme.buttonBg} ${theme.buttonText} flex-1 md:flex-none md:w-auto justify-center px-6 py-3 rounded-2xl font-bold flex items-center gap-2 shadow-lg ${theme.buttonHoverBg} transition-all whitespace-nowrap`}
                            >
                                <Plus size={20} className="shrink-0" /> Add Role
                            </button>
                        </div>
                    ) : activeStaffTab === "attendance_policies" ? (
                        <button
                            onClick={openCreatePolicy}
                            className={`${theme.buttonBg} ${theme.buttonText} w-full md:w-auto justify-center px-6 py-3 rounded-2xl font-bold flex items-center gap-2 shadow-lg ${theme.buttonHoverBg} transition-all`}
                        >
                            <Plus size={20} /> Add Policy
                        </button>
                    ) : null}
                </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
                <div className={`flex gap-2 sm:gap-4 p-2 rounded-2xl shadow-sm w-full max-w-full overflow-x-auto hide-scrollbar whitespace-nowrap ${theme.surfaceBg}`}>
                    <button
                        onClick={() => setActiveStaffTab("staff")}
                        data-tour="staff-tab-members"
                        className={`px-4 sm:px-6 py-3 rounded-xl font-black transition-all flex items-center gap-2 flex-shrink-0 ${activeStaffTab === "staff" ? `${theme.primaryIconBg} ${theme.primaryIconText}` : `${theme.textSecondary} hover:opacity-80`}`}
                    >
                        <ShieldCheck size={18} /> Staff Members
                    </button>
                    <button
                        onClick={() => setActiveStaffTab("roles")}
                        data-tour="staff-tab-roles"
                        className={`px-4 sm:px-6 py-3 rounded-xl font-black transition-all flex items-center gap-2 flex-shrink-0 ${activeStaffTab === "roles" ? `${theme.primaryIconBg} ${theme.primaryIconText}` : `${theme.textSecondary} hover:opacity-80`}`}
                    >
                        <ShieldCheck size={18} /> Roles
                    </button>
                    {canViewPolicies && (
                        <button
                            onClick={() => setActiveStaffTab("attendance_policies")}
                            data-tour="staff-tab-policies"
                            className={`px-4 sm:px-6 py-3 rounded-xl font-black transition-all flex items-center gap-2 flex-shrink-0 ${activeStaffTab === "attendance_policies" ? `${theme.primaryIconBg} ${theme.primaryIconText}` : `${theme.textSecondary} hover:opacity-80`}`}
                        >
                            <ShieldCheck size={18} /> Attendance Policies
                        </button>
                    )}
                    {canViewLogs && (
                        <button
                            onClick={() => setActiveStaffTab("attendance_logs")}
                            data-tour="staff-tab-logs"
                            className={`px-4 sm:px-6 py-3 rounded-xl font-black transition-all flex items-center gap-2 relative flex-shrink-0 ${activeStaffTab === "attendance_logs" ? `${theme.primaryIconBg} ${theme.primaryIconText}` : `${theme.textSecondary} hover:opacity-80`}`}
                        >
                            <ShieldCheck size={18} /> Attendance Logs
                            {pendingRequestsCount > 0 && (
                                <span className="absolute -top-1 -right-1 w-5 h-5 bg-red-500 text-white text-[10px] flex items-center justify-center rounded-full border-2 border-white dark:border-gray-800 animate-bounce">
                                    {pendingRequestsCount}
                                </span>
                            )}
                        </button>
                    )}
                    {canManageLeaves && (
                        <button
                            onClick={() => setActiveStaffTab("employee_leaves")}
                            data-tour="staff-tab-leaves"
                            className={`px-4 sm:px-6 py-3 rounded-xl font-black transition-all flex items-center gap-2 relative flex-shrink-0 ${activeStaffTab === "employee_leaves" ? `${theme.primaryIconBg} ${theme.primaryIconText}` : `${theme.textSecondary} hover:opacity-80`}`}
                        >
                            <Calendar size={18} /> Employee Leaves
                            {pendingLeavesCount > 0 && (
                                <span className="absolute -top-1 -right-1 w-5 h-5 bg-indigo-600 text-white text-[10px] flex items-center justify-center rounded-full border-2 border-white dark:border-gray-800 animate-pulse">
                                    {pendingLeavesCount}
                                </span>
                            )}
                        </button>
                    )}
                    {canManageSalary && (
                        <button
                            onClick={() => setActiveStaffTab("payroll")}
                            data-tour="staff-tab-payroll"
                            className={`px-4 sm:px-6 py-3 rounded-xl font-black transition-all flex items-center gap-2 relative flex-shrink-0 ${activeStaffTab === "payroll" ? `${theme.primaryIconBg} ${theme.primaryIconText}` : `${theme.textSecondary} hover:opacity-80`}`}
                        >
                            <Wallet size={18} /> Payroll
                        </button>
                    )}
                </div>


            </div>

            {activeStaffTab === "staff" ? (
                <>
                    {isEmployeesLoading ? (
                        <div className="p-8 flex justify-center"><ThemeLoader size="lg" /></div>
                    ) : (
                        <div className="w-full rounded-2xl">
                            <CommonTable
                            tableId="staff-employees-list"
                            rowKey="_id"
                            exportFilename="Staff_List"
                            exportTitle="Staff List"
                            columns={[
                                ...(hasViewAllStaff ? [{
                                    header: "Shop",
                                    key: "shopId.name",
                                    className: `font-bold text-xs ${theme.textSecondary}`,
                                    render: (_, item) => item.shopId?.name || "N/A",
                                    exportValue: (_, item) => item.shopId?.name || "N/A"
                                }] : []),
                                {
                                    header: "Emp Code",
                                    key: "employeeCode",
                                    className: `font-mono text-xs ${theme.textSecondary}`,
                                    exportValue: (val) => val || "N/A"
                                },
                                {
                                    header: "Name",
                                    key: "userId.name",
                                    className: `font-bold ${theme.textPrimary}`,
                                    render: (_, item) => item.userId?.name || "N/A",
                                    exportValue: (_, item) => item.userId?.name || "N/A"
                                },

                                {
                                    header: "Role",
                                    key: "roleId.name",
                                    render: (_, item) => (
                                        <span className={`${theme.buttonBg} ${theme.buttonText} px-3 py-1 rounded-full text-xs font-bold uppercase`}>
                                            {item.mapping?.roleId?.name || item.roleId?.name || "N/A"}
                                        </span>
                                    ),
                                    exportValue: (_, item) => item.mapping?.roleId?.name || item.roleId?.name || "N/A"
                                },
                                {
                                    header: "Reports To",
                                    key: "reportingTo.name",
                                    className: theme.textSecondary,
                                    render: (_, item) => item.reportingTo?.name || "None",
                                    exportValue: (_, item) => item.reportingTo?.name || "None"
                                },

                                {
                                    header: "Branch Access",
                                    key: "mapping.branchIds",
                                    render: (_, item) => (
                                        <span className={`text-xs font-bold ${theme.textSecondary}`}>
                                            {item.mapping?.allBranches ? "FULL SHOP" : `${item.mapping?.branchIds?.length || 0} BRANCHES`}
                                        </span>
                                    ),
                                    exportValue: (_, item) => item.mapping?.allBranches ? "FULL SHOP" : `${item.mapping?.branchIds?.length || 0} BRANCHES`
                                },
                                {
                                    header: "Phone",
                                    key: "userId.phone",
                                    className: theme.textSecondary,
                                    render: (_, item) => item.userId?.phone || "N/A",
                                    exportValue: (_, item) => item.userId?.phone || "N/A"
                                },
                                {
                                    header: "Email",
                                    key: "userId.email",
                                    className: `${theme.textSecondary} text-sm`,
                                    render: (_, item) => item.userId?.email || "N/A",
                                    exportValue: (_, item) => item.userId?.email || "N/A"
                                },
                                {
                                    header: "Status",
                                    key: "status",
                                    render: (value) => (
                                        <span className={`px-2 py-1 rounded text-xs font-bold ${value === 'ACTIVE' ? "text-green-600 bg-green-100 dark:bg-green-900/40 dark:text-green-400" : "text-red-600 bg-red-100 dark:bg-red-900/40 dark:text-red-400"}`}>
                                            {value}
                                        </span>
                                    ),
                                    exportValue: (value) => value || "N/A"
                                },
                                {
                                    header: "Action",
                                    key: "_id",
                                    className: "text-right",
                                    render: (_, employee) => (
                                        <div className="inline-flex items-center justify-end gap-3">
                                            <button
                                                type="button"
                                                className={`font-bold text-xs inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border ${theme.borderLight} hover:border-amber-500 text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40 transition-colors cursor-pointer`}
                                                onClick={() => openResetPasswordModal(employee)}
                                                title="Reset staff password"
                                            >
                                                <KeyRound size={13} />
                                                <span>Reset Password</span>
                                            </button>
                                            <button
                                                type="button"
                                                className={`font-bold text-sm hover:underline ${theme.primaryIconText.replace('text-', 'text-')}`}
                                                onClick={() => openEditEmployee(employee)}
                                                title="Edit employee"
                                            >
                                                Edit
                                            </button>
                                        </div>
                                    )
                                }
                            ]}
                            data={employees}
                            mobileCardRender={(employee) => (
                                <div className="p-4 space-y-3">
                                    {/* Header: name + status */}
                                    <div className="flex items-start justify-between gap-2">
                                        <div className="min-w-0">
                                            <div className={`font-black text-base ${theme.textHeading} truncate`}>{employee.userId?.name || "N/A"}</div>
                                            <div className={`text-[10px] font-mono font-bold mt-0.5 ${theme.textSecondary}`}>{employee.employeeCode}</div>
                                            {hasViewAllStaff && employee.shopId?.name && (
                                                <div className={`text-[10px] font-bold mt-0.5 ${theme.textMuted}`}>{employee.shopId.name}</div>
                                            )}
                                        </div>
                                        <span className={`shrink-0 px-2.5 py-1 rounded-lg text-[10px] font-black ${employee.status === 'ACTIVE' ? "text-green-600 bg-green-100 dark:bg-green-900/40" : "text-red-600 bg-red-100 dark:bg-red-900/40"}`}>
                                            {employee.status}
                                        </span>
                                    </div>

                                    {/* Role + branch */}
                                    <div className="flex items-center gap-2 flex-wrap">
                                        <span className={`${theme.buttonBg} ${theme.buttonText} px-3 py-1 rounded-full text-[10px] font-black uppercase`}>
                                            {employee.mapping?.roleId?.name || employee.roleId?.name || "N/A"}
                                        </span>
                                        <span className={`text-[10px] font-bold px-2.5 py-1 rounded-lg ${theme.inputBg} ${theme.textSecondary}`}>
                                            {employee.mapping?.allBranches ? "Full Shop" : `${employee.mapping?.branchIds?.length || 0} Branches`}
                                        </span>
                                    </div>

                                    {/* Contact */}
                                    <div className={`text-xs font-bold ${theme.textSecondary} space-y-0.5`}>
                                        {employee.userId?.phone && <div>📞 {employee.userId.phone}</div>}
                                        {employee.userId?.email && <div className="truncate">✉ {employee.userId.email}</div>}
                                        {employee.reportingTo?.name && <div>↑ Reports to: {employee.reportingTo.name}</div>}
                                    </div>

                                    {/* Action */}
                                    <div className="pt-1 border-t border-dashed border-white/10 flex gap-2">
                                        <button
                                            type="button"
                                            onClick={() => openResetPasswordModal(employee)}
                                            className={`flex-1 py-2.5 text-[11px] font-black uppercase tracking-widest rounded-xl border ${theme.borderLight} text-amber-600 dark:text-amber-400 flex items-center justify-center gap-1.5 transition-all active:scale-95`}
                                        >
                                            <KeyRound size={13} />
                                            Reset Password
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => openEditEmployee(employee)}
                                            className={`flex-1 py-2.5 text-[11px] font-black uppercase tracking-widest rounded-xl ${theme.buttonBg} ${theme.buttonText} transition-all active:scale-95`}
                                        >
                                            Edit Employee
                                        </button>
                                    </div>
                                </div>
                            )}
                        />
                        </div>
                    )}
                </>
            ) : activeStaffTab === "roles" ? (
                <>
                    {isRolesLoading ? (
                        <div className="p-8 flex justify-center"><ThemeLoader size="md" /></div>
                    ) : (
                        <div className="w-full rounded-2xl">
                            <CommonTable
                            tableId="staff-roles-list"
                            columns={[
                                ...(hasViewAllStaff ? [{ header: "Shop", key: "shopId.name", className: `font-bold text-xs ${theme.textSecondary}`, render: (_, item) => item.shopId?.name || "N/A" }] : []),
                                {
                                    header: "Role Name",
                                    key: "name",
                                    className: `font-bold ${theme.textPrimary}`,
                                    render: (val, item) => (
                                        <div className="flex flex-col gap-0.5">
                                            <div className="flex items-center gap-2">
                                                <span>{val}</span>
                                                {item.code === 'SHOP_MANAGER_AUTO' && !item.isCustomized && (
                                                    <span className="px-1.5 py-0.5 rounded text-[9px] font-black uppercase tracking-wider bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-800">
                                                        AUTO
                                                    </span>
                                                )}
                                                {item.code === 'SHOP_MANAGER_AUTO' && item.isCustomized && (
                                                    <span className="px-1.5 py-0.5 rounded text-[9px] font-black uppercase tracking-wider bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-400 border border-amber-200 dark:border-amber-800">
                                                        CUSTOMIZED
                                                    </span>
                                                )}
                                            </div>
                                            <span className="text-[10px] font-mono opacity-50">{item.code}</span>
                                            {item.code === 'SHOP_MANAGER_AUTO' && item.description && (
                                                <span className="text-[10px] opacity-60 italic">{item.description}</span>
                                            )}
                                        </div>
                                    )
                                },
                                {
                                    header: "Scope",
                                    key: "scope",
                                    render: (scope) => (
                                        <span className={`px-2 py-1 rounded text-[10px] font-black tracking-widest ${scope === 'GLOBAL' ? 'bg-amber-100 text-amber-700' :
                                                scope === 'SHOP' ? 'bg-emerald-100 text-emerald-700' :
                                                    'bg-sky-100 text-sky-700'
                                            }`}>
                                            {scope || 'SHOP'}
                                        </span>
                                    )
                                },
                                {
                                    header: "Type",
                                    key: "isSystemRole",
                                    render: (isSystem, item) => (
                                        item.code === 'SHOP_MANAGER_AUTO'
                                            ? item.isCustomized
                                                ? <span className="px-2 py-1 rounded text-xs font-bold bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-400">CUSTOMIZED</span>
                                                : <span className="px-2 py-1 rounded text-xs font-bold bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-400">AUTO</span>
                                            : <span className={`px-2 py-1 rounded text-xs font-bold ${isSystem ? "bg-purple-100 text-purple-600 dark:bg-purple-900/40 dark:text-purple-400" : "bg-blue-100 text-blue-600 dark:bg-blue-900/40 dark:text-blue-400"}`}>
                                                {isSystem ? "SYSTEM" : "CUSTOM"}
                                            </span>
                                    )
                                },
                                {
                                    header: "Permissions",
                                    key: "permissions",
                                    render: (perms) => (
                                        <span className={`${theme.textSecondary} font-medium`}>
                                            {perms?.length || 0} Access Points
                                        </span>
                                    )
                                },
                                {
                                    header: "Action",
                                    key: "id",
                                    className: "text-right",
                                    render: (_, role) => {
                                        const isAutoRole = role?.code === 'SHOP_MANAGER_AUTO';
                                        const isLocked = role?.isSystemRole;
                                        if (isAutoRole) {
                                            return (
                                                <div className="flex items-center justify-end gap-3">
                                                    <button
                                                        type="button"
                                                        className={`font-bold text-sm hover:underline ${theme.primaryIconText}`}
                                                        onClick={() => openEditRole(role)}
                                                        title="Edit this auto-generated role"
                                                    >
                                                        Edit
                                                    </button>
                                                    {role.isCustomized && (
                                                        <button
                                                            type="button"
                                                            className="font-bold text-xs text-amber-600 hover:underline"
                                                            title="Reset back to auto-managed permissions"
                                                            onClick={async () => {
                                                                try {
                                                                    const result = await roleService.resetManagerRole(shopId);
                                                                    toast.success(`Role reset to auto (${result.permissionSource})`);
                                                                    const userId = user?.id || user?._id;
                                                                    const fetchedRoles = await roleService.getRolesByShopId(shopId, hasViewAllStaff, userId);
                                                                    setRoles(fetchedRoles);
                                                                    if (setRolesList) setRolesList(fetchedRoles);
                                                                } catch (err) {
                                                                    toast.error(err?.message || 'Failed to reset role');
                                                                }
                                                            }}
                                                        >
                                                            Reset to Auto
                                                        </button>
                                                    )}
                                                </div>
                                            );
                                        }
                                        return (
                                            <button
                                                type="button"
                                                className={`font-bold text-sm hover:underline ${isLocked ? "text-gray-300 dark:text-gray-600 cursor-not-allowed" : theme.primaryIconText.replace('text-', 'text-')}`}
                                                onClick={() => { if (!isLocked) openEditRole(role); }}
                                                disabled={isLocked}
                                                title={role?.isSystemRole ? "System roles cannot be edited" : "Edit role"}
                                            >
                                                Edit
                                            </button>
                                        );
                                    }
                                }
                            ]}
                            data={roles}
                            mobileCardRender={(role) => {
                                const isAutoRole = role?.code === 'SHOP_MANAGER_AUTO';
                                const isLocked = role?.isSystemRole;
                                const scopeColors = {
                                    GLOBAL: 'bg-amber-100 text-amber-700',
                                    SHOP: 'bg-emerald-100 text-emerald-700',
                                };
                                return (
                                    <div className="p-4 space-y-3">
                                        {/* Name + type badges */}
                                        <div className="flex items-start justify-between gap-2">
                                            <div className="min-w-0">
                                                <div className={`font-black text-base ${theme.textHeading} truncate`}>{role.name}</div>
                                                <div className="text-[10px] font-mono opacity-50 mt-0.5">{role.code}</div>
                                            </div>
                                            <div className="flex flex-col items-end gap-1 shrink-0">
                                                <span className={`px-2 py-0.5 rounded text-[10px] font-black ${scopeColors[role.scope] || 'bg-sky-100 text-sky-700'}`}>
                                                    {role.scope || 'SHOP'}
                                                </span>
                                                <span className={`px-2 py-0.5 rounded text-[10px] font-black ${role.isSystemRole ? "bg-purple-100 text-purple-600" : "bg-blue-100 text-blue-600"}`}>
                                                    {isAutoRole ? (role.isCustomized ? 'CUSTOMIZED' : 'AUTO') : (role.isSystemRole ? 'SYSTEM' : 'CUSTOM')}
                                                </span>
                                            </div>
                                        </div>

                                        {/* Permissions count */}
                                        <div className={`text-xs font-bold ${theme.textSecondary}`}>
                                            {role.permissions?.length || 0} Access Points
                                        </div>

                                        {/* Action */}
                                        {!isLocked && (
                                            <div className="pt-1 border-t border-dashed border-white/10 flex gap-2">
                                                <button
                                                    type="button"
                                                    onClick={() => openEditRole(role)}
                                                    className={`flex-1 py-2.5 text-[11px] font-black uppercase tracking-widest rounded-xl ${theme.buttonBg} ${theme.buttonText} transition-all active:scale-95`}
                                                >
                                                    Edit Role
                                                </button>
                                                {isAutoRole && role.isCustomized && (
                                                    <button
                                                        type="button"
                                                        className="flex-1 py-2.5 text-[11px] font-black uppercase tracking-widest rounded-xl bg-amber-50 text-amber-600 transition-all active:scale-95"
                                                        onClick={async () => {
                                                            try {
                                                                const result = await roleService.resetManagerRole(shopId);
                                                                toast.success(`Role reset to auto (${result.permissionSource})`);
                                                                const userId = user?.id || user?._id;
                                                                const fetchedRoles = await roleService.getRolesByShopId(shopId, hasViewAllStaff, userId);
                                                                setRoles(fetchedRoles);
                                                                if (setRolesList) setRolesList(fetchedRoles);
                                                            } catch (err) {
                                                                toast.error(err?.message || 'Failed to reset role');
                                                            }
                                                        }}
                                                    >
                                                        Reset
                                                    </button>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                );
                            }}
                        />
                        </div>
                    )}
                </>
            ) : activeStaffTab === "attendance_policies" ? (
                <div className={`${theme.surfaceBg} rounded-2xl p-4 md:p-6 shadow-sm border ${theme.borderLight}`}>
                    <div className="flex flex-col md:flex-row gap-4 items-start md:items-end justify-between">
                        <div className="flex flex-col gap-2">
                            <label className={`text-sm font-bold ${theme.textSecondary}`}>Branch</label>
                            <CommonSelect
                                options={[{ _id: "", name: "All Branches" }, ...(branches || [])]}
                                value={attendanceBranchId}
                                onChange={(val) => setAttendanceBranchId(val)}
                                placeholder="All Branches"
                                labelKey="name"
                                valueKey="_id"
                                className="min-w-[220px]"
                            />
                        </div>
                        <div className="flex gap-3">
                            <button
                                type="button"
                                onClick={refreshAttendanceData}
                                className={`${theme.buttonBg} ${theme.buttonText} px-5 py-3 rounded-xl font-bold ${theme.buttonHoverBg}`}
                                disabled={isAttendanceLoading}
                            >
                                {isAttendanceLoading ? "Loading..." : "Refresh"}
                            </button>
                        </div>
                    </div>

                    {attendanceError && (
                        <div className="mt-4 p-3 rounded-xl bg-red-50 text-red-700 border border-red-200 font-bold text-sm">
                            {attendanceError}
                        </div>
                    )}

                    <div className="mt-6">
                        <CommonTable
                            tableId="staff-attendance-policies-list"
                            columns={[
                                { header: "Name", key: "name", className: `font-bold ${theme.textPrimary}` },
                                { header: "Type", key: "policyType", className: theme.textSecondary },
                                { header: "Status", key: "status", className: theme.textSecondary },
                                {
                                    header: "Default",
                                    key: "isDefault",
                                    render: (v) => (
                                        <span className={`px-2 py-1 rounded text-xs font-bold ${v ? "bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300" : "bg-gray-100 text-gray-600 dark:bg-gray-900/40 dark:text-gray-300"}`}>
                                            {v ? "YES" : "NO"}
                                        </span>
                                    )
                                },
                                {
                                    header: "Action",
                                    key: "_id",
                                    className: "text-right",
                                    render: (_, p) => (
                                        <div className="flex justify-end gap-3">
                                            <button
                                                type="button"
                                                onClick={() => openEditPolicy(p)}
                                                className={`font-bold text-sm text-indigo-600 dark:text-indigo-400 hover:underline`}
                                            >
                                                Edit
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setAssignForm((prev) => ({
                                                        ...prev,
                                                        policyId: p._id,
                                                        branchId: p.branchId || attendanceBranchId || "",
                                                        employeeId: ""
                                                    }));
                                                    setIsAssignPolicyOpen(true);
                                                }}
                                                className={`font-bold text-sm ${theme.primaryIconText} hover:underline`}
                                            >
                                                Assign
                                            </button>
                                            <button
                                                type="button"
                                                onClick={async () => {
                                                    try {
                                                        const nextStatus = p.status === "ACTIVE" ? "INACTIVE" : "ACTIVE";
                                                        await attendanceService.updatePolicyStatus(p._id, nextStatus);
                                                        await refreshAttendanceData();
                                                        toast.success(`Policy ${nextStatus === "ACTIVE" ? "enabled" : "disabled"}`);
                                                    } catch (err) {
                                                        toast.error("Failed to update status");
                                                    }
                                                }}
                                                className="font-bold text-sm text-gray-500 hover:underline"
                                            >
                                                {p.status === "ACTIVE" ? "Disable" : "Enable"}
                                            </button>
                                        </div>
                                    )
                                }
                            ]}
                            data={attendancePolicies}
                        />
                    </div>

                    <div className="mt-8">
                        <div className={`text-sm font-black ${theme.textHeading} mb-3`}>Assignments</div>
                        <CommonTable
                            tableId="staff-attendance-assignments-list"
                            exportFilename="Attendance_Assignments"
                            exportTitle="Attendance Assignments"
                            columns={[
                                {
                                    header: "Employee",
                                    key: "employeeId",
                                    render: (_, a) => {
                                        const emp = a.employeeId;
                                        if (typeof emp === 'object' && emp !== null) {
                                            return `${emp.userId?.name || "N/A"} (${emp.employeeCode || "N/A"})`;
                                        }
                                        const found = employees.find(e => e._id === emp || e.id === emp);
                                        if (found) {
                                            return `${found.userId?.name || "N/A"} (${found.employeeCode || "N/A"})`;
                                        }
                                        return emp || "N/A";
                                    },
                                    exportValue: (_, a) => {
                                        const emp = a.employeeId;
                                        if (typeof emp === 'object' && emp !== null) {
                                            return `${emp.userId?.name || "N/A"} (${emp.employeeCode || "N/A"})`;
                                        }
                                        const found = employees.find(e => e._id === emp || e.id === emp);
                                        if (found) {
                                            return `${found.userId?.name || "N/A"} (${found.employeeCode || "N/A"})`;
                                        }
                                        return String(emp || "N/A");
                                    }
                                },
                                {
                                    header: "Policy",
                                    key: "policyId.name",
                                    render: (_, a) => a.policyId?.name || "N/A",
                                    exportValue: (_, a) => a.policyId?.name || "N/A"
                                },
                                {
                                    header: "From",
                                    key: "effectiveFrom",
                                    className: theme.textSecondary,
                                    render: (v) => (v ? String(v).split("T")[0] : "N/A"),
                                    exportValue: (v) => (v ? String(v).split("T")[0] : "N/A")
                                },
                                {
                                    header: "Priority",
                                    key: "priority",
                                    className: theme.textSecondary,
                                    exportValue: (v) => (v !== undefined && v !== null ? String(v) : "0")
                                },
                                {
                                    header: "Action",
                                    key: "_id",
                                    className: "text-right",
                                    render: (_, a) => (
                                        <button
                                            type="button"
                                            className="font-bold text-sm text-red-500 hover:underline"
                                            onClick={async () => {
                                                if (!window.confirm("Remove assignment?")) return;
                                                try {
                                                    await attendanceService.deleteAssignment(a._id);
                                                    await refreshAttendanceData();
                                                } catch (err) {
                                                    alert("Failed to delete assignment");
                                                }
                                            }}
                                        >
                                            Remove
                                        </button>
                                    )
                                }
                            ]}
                            data={attendanceAssignments}
                        />
                    </div>
                </div>
            ) : activeStaffTab === "attendance_logs" ? (
                <div className={`${theme.surfaceBg} rounded-2xl p-4 md:p-6 shadow-sm border ${theme.borderLight}`}>
                    <div className="flex flex-col lg:flex-row gap-4 items-start lg:items-end justify-between">
                        <div className="flex flex-wrap gap-4">
                            <div className="flex flex-col gap-2">
                                <label className={`text-sm font-bold ${theme.textSecondary}`}>Branch</label>
                                <CommonSelect
                                    options={[{ _id: "", name: "All Branches" }, ...(branches || [])]}
                                    value={attendanceBranchId}
                                    onChange={(val) => setAttendanceBranchId(val)}
                                    placeholder="All Branches"
                                    labelKey="name"
                                    valueKey="_id"
                                    className="min-w-[220px]"
                                />
                            </div>
                            <div className="flex flex-col gap-2">
                                <label className={`text-sm font-bold ${theme.textSecondary}`}>Employee</label>
                                <CommonSelect
                                    options={[
                                        { _id: "", displayName: "All Employees" },
                                        ...(employees || []).map(e => ({ ...e, displayName: `${e.userId?.name || "Employee"} (${e.employeeCode || e._id})` }))
                                    ]}
                                    value={attendanceEmployeeId}
                                    onChange={(val) => setAttendanceEmployeeId(val)}
                                    placeholder="All Employees"
                                    labelKey="displayName"
                                    valueKey="_id"
                                    className="min-w-[260px]"
                                />
                            </div>
                            <div className="flex flex-col gap-2">
                                <label className={`text-sm font-bold ${theme.textSecondary}`}>Start</label>
                                <DatePicker
                                    value={attendanceStartDate}
                                    onChange={(val) => setAttendanceStartDate(val)}
                                />
                            </div>
                            <div className="flex flex-col gap-2">
                                <label className={`text-sm font-bold ${theme.textSecondary}`}>End</label>
                                <DatePicker
                                    value={attendanceEndDate}
                                    onChange={(val) => setAttendanceEndDate(val)}
                                />
                            </div>
                        </div>

                        <div className="flex gap-3 flex-wrap">
                            <button
                                type="button"
                                onClick={refreshAttendanceLogs}
                                className={`${theme.buttonBg} ${theme.buttonText} px-5 py-3 rounded-xl font-bold ${theme.buttonHoverBg}`}
                                disabled={isAttendanceLoading}
                            >
                                {isAttendanceLoading ? "Loading..." : "Refresh"}
                            </button>
                            <button
                                type="button"
                                onClick={async () => {
                                    await attendanceService.checkIn({ employeeId: attendanceEmployeeId, branchId: attendanceBranchId, source: "MANUAL" });
                                    await refreshAttendanceLogs();
                                }}
                                className="px-5 py-3 rounded-xl font-bold bg-green-600 text-white hover:bg-green-700"
                            >
                                Manual Punch-in
                            </button>
                            <button
                                type="button"
                                onClick={async () => {
                                    await attendanceService.checkOut({ employeeId: attendanceEmployeeId, branchId: attendanceBranchId, source: "MANUAL" });
                                    await refreshAttendanceLogs();
                                }}
                                className="px-5 py-3 rounded-xl font-bold bg-orange-600 text-white hover:bg-orange-700"
                            >
                                Manual Punch-out
                            </button>
                        </div>
                    </div>

                    {attendanceError && (
                        <div className="mt-4 p-3 rounded-xl bg-red-50 text-red-700 border border-red-200 font-bold text-sm">
                            {attendanceError}
                        </div>
                    )}

                    <div className="mt-6">
                        <CommonTable
                            tableId="staff-attendance-logs-list"
                            exportFilename="Attendance_Logs"
                            exportTitle="Attendance Logs"
                            columns={[
                                { header: "Date", key: "attendanceDate", className: `font-mono text-xs ${theme.textSecondary}`, exportValue: (v) => v || "N/A" },
                                {
                                    header: "Employee",
                                    key: "employeeId",
                                    render: (_, l) => {
                                        const emp = l.employeeId;
                                        if (typeof emp === 'object' && emp !== null) {
                                            return `${emp.userId?.name || "N/A"} (${emp.employeeCode || "N/A"})`;
                                        }
                                        const found = employees.find(e => e._id === emp || e.id === emp);
                                        if (found) {
                                            return `${found.userId?.name || "N/A"} (${found.employeeCode || "N/A"})`;
                                        }
                                        return emp || "N/A";
                                    },
                                    exportValue: (_, l) => {
                                        const emp = l.employeeId;
                                        if (typeof emp === 'object' && emp !== null) {
                                            return `${emp.userId?.name || "N/A"} (${emp.employeeCode || "N/A"})`;
                                        }
                                        const found = employees.find(e => e._id === emp || e.id === emp);
                                        if (found) {
                                            return `${found.userId?.name || "N/A"} (${found.employeeCode || "N/A"})`;
                                        }
                                        return String(emp || "N/A");
                                    }
                                },
                                {
                                    header: "Status",
                                    key: "status",
                                    render: (val) => (
                                        <span className={`px-2 py-1 rounded text-[10px] font-bold ${val === 'PRESENT' ? 'bg-green-100 text-green-700' :
                                            val === 'MISS_PUNCH' ? 'bg-red-100 text-red-700' :
                                                val === 'HALF_DAY' ? 'bg-yellow-100 text-yellow-700' :
                                                    'bg-gray-100 text-gray-700'
                                            }`}>
                                            {val}
                                        </span>
                                    ),
                                    exportValue: (val) => val || "N/A"
                                },
                                { header: "Work (min)", key: "workMinutes", className: theme.textSecondary, exportValue: (v) => (v !== undefined && v !== null ? String(v) : "0") },
                                { header: "Late (min)", key: "lateMinutes", className: theme.textSecondary, exportValue: (v) => (v !== undefined && v !== null ? String(v) : "0") },
                                { header: "OT (min)", key: "overtimeMinutes", className: theme.textSecondary, exportValue: (v) => (v !== undefined && v !== null ? String(v) : "0") },
                                { header: "Policy", key: "policyId.name", render: (_, l) => l.policyId?.name || "N/A", exportValue: (_, l) => l.policyId?.name || "N/A" },
                                {
                                    header: "Location",
                                    key: "location",
                                    render: (_, l) => (
                                        <div className="flex flex-col gap-1 text-[10px]">
                                            {l.checkInAddress && (
                                                <div className="flex items-start gap-1">
                                                    <span className="font-bold text-green-600">PUNCH-IN:</span>
                                                    <span className="line-clamp-1 italic">{l.checkInAddress}</span>
                                                </div>
                                            )}
                                            {l.checkOutAddress && (
                                                <div className="flex items-start gap-1">
                                                    <span className="font-bold text-orange-600">PUNCH-OUT:</span>
                                                    <span className="line-clamp-1 italic">{l.checkOutAddress}</span>
                                                </div>
                                            )}
                                            {!l.checkInAddress && !l.checkOutAddress && l.checkInGeo?.lat && (
                                                <div className="text-gray-400">
                                                    GPS: {l.checkInGeo.lat.toFixed(4)}, {l.checkInGeo.lng.toFixed(4)}
                                                </div>
                                            )}
                                        </div>
                                    ),
                                    exportValue: (_, l) => {
                                        const parts = [];
                                        if (l.checkInAddress) parts.push(`PUNCH-IN: ${l.checkInAddress}`);
                                        if (l.checkOutAddress) parts.push(`PUNCH-OUT: ${l.checkOutAddress}`);
                                        if (!l.checkInAddress && !l.checkOutAddress && l.checkInGeo?.lat) {
                                            parts.push(`GPS: ${l.checkInGeo.lat.toFixed(4)}, ${l.checkInGeo.lng.toFixed(4)}`);
                                        }
                                        return parts.join(" | ") || "N/A";
                                    }
                                },
                                {
                                    header: "Correction",
                                    key: "correctionRequest",
                                    render: (_, l) => {
                                        if (!l.correctionRequest || !l.correctionRequest.status) return null;
                                        const req = l.correctionRequest;
                                        return (
                                            <div className="flex flex-col gap-1.5 py-1">
                                                <div className="flex items-center gap-2">
                                                    <span className={`px-2 py-0.5 rounded-full text-[8px] font-black uppercase tracking-widest ${
                                                        req.status === 'PENDING' ? 'bg-indigo-100 text-indigo-700 border border-indigo-200 shadow-sm' :
                                                        req.status === 'APPROVED' ? 'bg-green-100 text-green-700 border border-green-200' :
                                                        'bg-red-100 text-red-700 border border-red-200'
                                                    }`}>
                                                        {req.status}
                                                    </span>
                                                    {req.status === 'PENDING' && (
                                                        <button 
                                                            onClick={() => {
                                                                setSelectedLogForCorrection(l);
                                                                setIsCorrectionModalOpen(true);
                                                            }}
                                                            className={`text-[9px] font-black ${theme.primaryIconText} hover:scale-105 transition-transform uppercase tracking-wider flex items-center gap-1 bg-white/50 dark:bg-black/20 px-2 py-0.5 rounded-lg border border-indigo-500/20`}
                                                        >
                                                            <Clock size={10} /> Review Fix
                                                        </button>
                                                    )}
                                                </div>
                                                <p className={`text-[10px] italic ${theme.textSecondary} max-w-[140px] line-clamp-2 leading-tight`} title={req.reason}>
                                                    &quot;{req.reason}&quot;
                                                </p>
                                            </div>
                                        );
                                    },
                                    exportValue: (_, l) => l.correctionRequest?.status ? `${l.correctionRequest.status}: ${l.correctionRequest.reason || ''}` : "N/A"
                                }
                            ]}
                            data={attendanceLogs}
                        />
                    </div>
                </div>
            ) : activeStaffTab === "employee_leaves" ? (
                <div className="flex flex-col gap-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
                    <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
                        <div>
                            <h2 className={`text-4xl font-black tracking-tight ${theme.textHeading} mb-2`}>Employee Leaves</h2>
                            <p className={`${theme.textSecondary} font-bold flex items-center gap-2 uppercase tracking-widest text-[10px]`}>
                                <div className="w-1.5 h-1.5 rounded-full bg-indigo-500" /> Review and manage time-off requests
                            </p>
                        </div>
                        <button 
                            onClick={fetchAllLeaves}
                            className={`p-4 rounded-[2rem] ${theme.surfaceBg} ${theme.textSecondary} border ${theme.borderLight} hover:shadow-xl transition-all active:scale-95 group`}
                        >
                            <RefreshCw size={22} className={isLeavesLoading ? "animate-spin" : "group-hover:rotate-180 transition-transform duration-500"} />
                        </button>
                    </div>

                    <div className={`${theme.surfaceBg} rounded-[3rem] shadow-2xl shadow-indigo-500/5 border ${theme.borderLight} overflow-hidden`}>
                        <CommonTable 
                            tableId="staff-employee-leaves-list"
                            exportFilename="Employee_Leaves"
                            exportTitle="Employee Leaves"
                            columns={[
                                { 
                                    header: "Employee", 
                                    key: "employeeId",
                                    render: (emp) => (
                                        <div className="flex flex-col">
                                            <span className={`font-bold ${theme.textPrimary}`}>{emp?.userId?.name || "N/A"}</span>
                                            <span className={`text-[10px] uppercase font-black text-gray-400`}>{emp?.employeeCode}</span>
                                        </div>
                                    ),
                                    exportValue: (emp) => `${emp?.userId?.name || "N/A"} (${emp?.employeeCode || "N/A"})`
                                },
                                { 
                                    header: "Duration", 
                                    key: "startDate",
                                    render: (_, l) => (
                                        <div className="flex flex-col gap-0.5">
                                            <span className={`text-xs font-black ${theme.textPrimary}`}>
                                                {new Date(l.startDate).toLocaleDateString()} to {new Date(l.endDate).toLocaleDateString()}
                                            </span>
                                            <span className={`text-[11px] font-bold text-indigo-500`}>
                                                {l.totalDays} {l.totalDays > 1 ? 'Days' : 'Day'}
                                            </span>
                                        </div>
                                    ),
                                    exportValue: (_, l) => `${new Date(l.startDate).toLocaleDateString()} to ${new Date(l.endDate).toLocaleDateString()} (${l.totalDays} ${l.totalDays > 1 ? 'Days' : 'Day'})`
                                },
                                { 
                                    header: "Type", 
                                    key: "leaveType",
                                    render: (val) => (
                                        <span className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider bg-indigo-100/50 text-indigo-700`}>
                                            {val}
                                        </span>
                                    ),
                                    exportValue: (val) => val || "N/A"
                                },
                                { 
                                    header: "Status", 
                                    key: "status",
                                    render: (val) => (
                                        <span className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-widest ${
                                            val === 'APPROVED' ? 'bg-green-100 text-green-700' :
                                            val === 'PENDING' ? 'bg-blue-100 text-blue-700' :
                                            'bg-red-100 text-red-700'
                                        }`}>
                                            {val}
                                        </span>
                                    ),
                                    exportValue: (val) => val || "N/A"
                                },
                                {
                                    header: "Action",
                                    key: "_id",
                                    render: (_, l) => (
                                        l.status === 'PENDING' ? (
                                            <button 
                                                onClick={() => {
                                                    setSelectedLeave(l);
                                                    setIsLeaveModalOpen(true);
                                                }}
                                                className={`px-4 py-2 rounded-xl text-[10px] font-black uppercase text-white bg-indigo-500 hover:bg-indigo-600 transition-all shadow-lg shadow-indigo-500/20`}
                                            >
                                                Review
                                            </button>
                                        ) : (
                                            <div className="text-[10px] italic text-gray-400 font-bold max-w-[150px] truncate" title={l.managerResponse}>
                                                {l.managerResponse || "Processed"}
                                            </div>
                                        )
                                    )
                                }
                            ]}
                            data={allLeaves}
                        />
                    </div>

                    <LeaveReviewModal 
                        isOpen={isLeaveModalOpen}
                        onClose={() => setIsLeaveModalOpen(false)}
                        leave={selectedLeave}
                        onApprove={handleApproveLeave}
                        onReject={handleRejectLeave}
                    />
                </div>
            ) : null}

            {activeStaffTab === "payroll" ? (
                <PayrollManagement 
                    theme={theme} 
                    shopId={shopId} 
                    canManageSalary={canManageSalary} 
                />
            ) : null}


            {/* Create / Edit Policy Modal */}
            {isCreatePolicyOpen && (
                <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
                    <div className={`${theme.surfaceBg} rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-hidden flex flex-col shadow-2xl border ${theme.borderLight}`}>
                        <div className={`p-4 border-b ${theme.borderLight} flex justify-between items-center ${theme.inputBg}`}>
                            <h3 className={`text-xl font-bold ${theme.textHeading}`}>
                                {editingPolicy ? "Edit Attendance Policy" : "Create Attendance Policy"}
                            </h3>
                            <button onClick={() => { setIsCreatePolicyOpen(false); setEditingPolicy(null); }} className={`${theme.textSecondary} hover:text-red-500`}>
                                <X size={24} />
                            </button>
                        </div>
                        <div className="p-6 overflow-y-auto flex-1 space-y-5">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div>
                                    <label className={`block text-sm font-bold ${theme.textSecondary} mb-1`}>Branch</label>
                                    <CommonSelect
                                        options={[{ _id: "", name: "Shop-wide" }, ...(branches || [])]}
                                        value={policyForm.branchId}
                                        onChange={(val) => setPolicyForm((p) => ({ ...p, branchId: val }))}
                                        placeholder="Shop-wide"
                                        labelKey="name"
                                        valueKey="_id"
                                    />
                                </div>
                                <div>
                                    <label className={`block text-sm font-bold ${theme.textSecondary} mb-1`}>Policy Type</label>
                                    <CommonSelect
                                        options={[
                                            { label: 'SHIFT', value: 'SHIFT' },
                                            { label: 'HOURLY', value: 'HOURLY' },
                                            { label: 'FLEXIBLE', value: 'FLEXIBLE' },
                                            { label: 'REMOTE', value: 'REMOTE' }
                                        ]}
                                        value={policyForm.policyType}
                                        onChange={(val) => setPolicyForm((p) => ({ ...p, policyType: val }))}
                                        placeholder="Select Type"
                                        labelKey="label"
                                        valueKey="value"
                                    />
                                </div>
                                <div className="md:col-span-2">
                                    <label className={`block text-sm font-bold ${theme.textSecondary} mb-1`}>Policy Name *</label>
                                    <input
                                        value={policyForm.name}
                                        onChange={(e) => setPolicyForm((p) => ({ ...p, name: e.target.value }))}
                                        className={`w-full p-3 border ${theme.inputBorder} ${theme.inputBg} ${theme.inputText} rounded-xl outline-none ${theme.inputFocus}`}
                                        placeholder="e.g. Office Shift 9-6"
                                    />
                                </div>
                                <div className="md:col-span-2">
                                    <label className={`block text-sm font-bold ${theme.textSecondary} mb-1`}>Description</label>
                                    <input
                                        value={policyForm.description}
                                        onChange={(e) => setPolicyForm((p) => ({ ...p, description: e.target.value }))}
                                        className={`w-full p-3 border ${theme.inputBorder} ${theme.inputBg} ${theme.inputText} rounded-xl outline-none ${theme.inputFocus}`}
                                        placeholder="Optional policy summary"
                                    />
                                </div>
                            </div>

                            <div className={`p-4 rounded-xl border ${theme.inputBorder} ${theme.inputBg}`}>
                                <div className="flex items-start gap-3">
                                    <input
                                        type="checkbox"
                                        id="makeDefaultToggle"
                                        checked={policyForm.isDefault}
                                        onChange={(e) => setPolicyForm((p) => ({ ...p, isDefault: e.target.checked }))}
                                        className={`w-5 h-5 mt-0.5 ${theme.primaryIconText.replace('text-', 'text-')} rounded ${theme.inputFocus}`}
                                    />
                                    <div>
                                        <label htmlFor="makeDefaultToggle" className={`font-bold ${theme.textPrimary} cursor-pointer`}>Make Default</label>
                                        <div className={`text-xs ${theme.textSecondary}`}>Default policy is used when no explicit assignment matches an employee.</div>
                                    </div>
                                </div>
                            </div>

                            {/* Rules Configuration Header & Mode Switch */}
                            <div className={`p-4 rounded-xl border ${theme.borderLight} ${theme.surfaceBg} space-y-4`}>
                                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 pb-3 border-b border-gray-200 dark:border-gray-700">
                                    <div>
                                        <h4 className={`text-base font-black ${theme.textHeading} flex items-center gap-2`}>
                                            <Sliders size={18} className={theme.primaryIconText} /> Policy Rules Configuration
                                        </h4>
                                        <p className={`text-xs ${theme.textSecondary}`}>
                                            Configure shift timings, work hours, overtime, and weekly off days.
                                        </p>
                                    </div>
                                    <div className="flex bg-black/5 dark:bg-white/10 p-1 rounded-xl gap-1 shrink-0">
                                        <button
                                            type="button"
                                            onClick={() => {
                                                if (ruleEditorMode === "JSON") {
                                                    try {
                                                        const parsed = rulesJsonText ? JSON.parse(rulesJsonText) : {};
                                                        setStructuredRules(parseRulesToStructured(parsed));
                                                    } catch (e) {
                                                        toast.error("Invalid JSON syntax. Fix syntax errors before switching to Visual Form.");
                                                        return;
                                                    }
                                                }
                                                setRuleEditorMode("FORM");
                                            }}
                                            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                                                ruleEditorMode === "FORM"
                                                    ? `${theme.buttonBg} ${theme.buttonText} shadow-sm`
                                                    : `${theme.textSecondary} hover:${theme.textPrimary}`
                                            }`}
                                        >
                                            <Sliders size={14} /> Visual Form
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                const currentStruct = { ...structuredRules };
                                                setRulesJsonText(JSON.stringify(convertStructuredToRules(currentStruct), null, 2));
                                                setRuleEditorMode("JSON");
                                            }}
                                            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                                                ruleEditorMode === "JSON"
                                                    ? `${theme.buttonBg} ${theme.buttonText} shadow-sm`
                                                    : `${theme.textSecondary} hover:${theme.textPrimary}`
                                            }`}
                                        >
                                            <Code size={14} /> JSON (Advanced)
                                        </button>
                                    </div>
                                </div>

                                {ruleEditorMode === "FORM" ? (
                                    <div className="space-y-5">
                                        {/* Shift Timings & Grace */}
                                        <div className="space-y-3">
                                            <div className="flex items-center gap-2">
                                                <Clock size={16} className={theme.primaryIconText} />
                                                <span className={`text-xs font-black uppercase tracking-wider ${theme.textHeading}`}>Shift Schedule & Grace</span>
                                            </div>
                                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                                <div>
                                                    <label className={`block text-xs font-bold ${theme.textSecondary} mb-1`}>Shift Start Time</label>
                                                    <input
                                                        type="time"
                                                        value={structuredRules.shiftStartLocal || "09:00"}
                                                        onChange={(e) => updateStructuredRule("shiftStartLocal", e.target.value)}
                                                        className={`w-full p-2.5 border ${theme.inputBorder} ${theme.inputBg} ${theme.inputText} rounded-xl text-sm font-semibold outline-none ${theme.inputFocus}`}
                                                    />
                                                </div>
                                                <div>
                                                    <label className={`block text-xs font-bold ${theme.textSecondary} mb-1`}>Shift End Time</label>
                                                    <input
                                                        type="time"
                                                        value={structuredRules.shiftEndLocal || "18:00"}
                                                        onChange={(e) => updateStructuredRule("shiftEndLocal", e.target.value)}
                                                        className={`w-full p-2.5 border ${theme.inputBorder} ${theme.inputBg} ${theme.inputText} rounded-xl text-sm font-semibold outline-none ${theme.inputFocus}`}
                                                    />
                                                </div>
                                                <div>
                                                    <label className={`block text-xs font-bold ${theme.textSecondary} mb-1`}>Grace Period (Mins)</label>
                                                    <input
                                                        type="number"
                                                        min="0"
                                                        value={structuredRules.graceMinutes}
                                                        onChange={(e) => updateStructuredRule("graceMinutes", Math.max(0, parseInt(e.target.value) || 0))}
                                                        className={`w-full p-2.5 border ${theme.inputBorder} ${theme.inputBg} ${theme.inputText} rounded-xl text-sm font-semibold outline-none ${theme.inputFocus}`}
                                                        placeholder="e.g. 10"
                                                    />
                                                </div>
                                            </div>
                                        </div>

                                        {/* Work Hours & Overtime */}
                                        <div className="space-y-3 pt-2 border-t border-gray-200 dark:border-gray-700/60">
                                            <div className="flex items-center gap-2">
                                                <Clock size={16} className={theme.primaryIconText} />
                                                <span className={`text-xs font-black uppercase tracking-wider ${theme.textHeading}`}>Work Hours & Overtime</span>
                                            </div>
                                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                                <div>
                                                    <label className={`block text-xs font-bold ${theme.textSecondary} mb-1`}>Full Day Duration (Hours)</label>
                                                    <input
                                                        type="number"
                                                        step="0.5"
                                                        min="0.5"
                                                        max="24"
                                                        value={(structuredRules.fullDayMinutes / 60) || 8}
                                                        onChange={(e) => {
                                                            const val = parseFloat(e.target.value) || 0;
                                                            updateStructuredRule("fullDayMinutes", Math.round(val * 60));
                                                        }}
                                                        className={`w-full p-2.5 border ${theme.inputBorder} ${theme.inputBg} ${theme.inputText} rounded-xl text-sm font-semibold outline-none ${theme.inputFocus}`}
                                                    />
                                                </div>
                                                <div>
                                                    <label className={`block text-xs font-bold ${theme.textSecondary} mb-1`}>Half Day Duration (Hours)</label>
                                                    <input
                                                        type="number"
                                                        step="0.5"
                                                        min="0.5"
                                                        max="24"
                                                        value={(structuredRules.halfDayMinutes / 60) || 4}
                                                        onChange={(e) => {
                                                            const val = parseFloat(e.target.value) || 0;
                                                            updateStructuredRule("halfDayMinutes", Math.round(val * 60));
                                                        }}
                                                        className={`w-full p-2.5 border ${theme.inputBorder} ${theme.inputBg} ${theme.inputText} rounded-xl text-sm font-semibold outline-none ${theme.inputFocus}`}
                                                    />
                                                </div>
                                                <div>
                                                    <label className={`block text-xs font-bold ${theme.textSecondary} mb-1`}>Overtime Threshold (Hours)</label>
                                                    <input
                                                        type="number"
                                                        step="0.5"
                                                        min="0"
                                                        max="24"
                                                        value={(structuredRules.overtimeAfterMinutes / 60) || 8}
                                                        onChange={(e) => {
                                                            const val = parseFloat(e.target.value) || 0;
                                                            updateStructuredRule("overtimeAfterMinutes", Math.round(val * 60));
                                                        }}
                                                        className={`w-full p-2.5 border ${theme.inputBorder} ${theme.inputBg} ${theme.inputText} rounded-xl text-sm font-semibold outline-none ${theme.inputFocus}`}
                                                    />
                                                </div>
                                            </div>
                                            <div className="flex items-center gap-2.5 pt-1">
                                                <input
                                                    type="checkbox"
                                                    id="overtimeRequiresApproval"
                                                    checked={structuredRules.overtimeRequiresApproval}
                                                    onChange={(e) => updateStructuredRule("overtimeRequiresApproval", e.target.checked)}
                                                    className={`w-4 h-4 ${theme.primaryIconText.replace('text-', 'text-')} rounded ${theme.inputFocus}`}
                                                />
                                                <label htmlFor="overtimeRequiresApproval" className={`text-xs font-bold ${theme.textPrimary} cursor-pointer`}>
                                                    Require Reporting Staff / Manager Approval for Overtime
                                                </label>
                                            </div>
                                        </div>

                                        {/* Weekly Off Days */}
                                        <div className="space-y-3 pt-2 border-t border-gray-200 dark:border-gray-700/60">
                                            <div className="flex items-center justify-between">
                                                <div className="flex items-center gap-2">
                                                    <Calendar size={16} className={theme.primaryIconText} />
                                                    <span className={`text-xs font-black uppercase tracking-wider ${theme.textHeading}`}>Weekly Off Days</span>
                                                </div>
                                                <span className={`text-[10px] font-bold ${theme.textSecondary}`}>
                                                    {structuredRules.weeklyOffDays.length === 0
                                                        ? "No Weekly Off"
                                                        : `${structuredRules.weeklyOffDays.length} Day(s) Selected`}
                                                </span>
                                            </div>
                                            <div className="flex flex-wrap gap-2">
                                                {[
                                                    { id: 0, name: "Sun" },
                                                    { id: 1, name: "Mon" },
                                                    { id: 2, name: "Tue" },
                                                    { id: 3, name: "Wed" },
                                                    { id: 4, name: "Thu" },
                                                    { id: 5, name: "Fri" },
                                                    { id: 6, name: "Sat" },
                                                ].map((day) => {
                                                    const isOff = structuredRules.weeklyOffDays.includes(day.id);
                                                    return (
                                                        <button
                                                            key={day.id}
                                                            type="button"
                                                            onClick={() => toggleWeeklyOffDay(day.id)}
                                                            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all ${
                                                                isOff
                                                                    ? "bg-indigo-600 text-white shadow-md scale-105"
                                                                    : `${theme.inputBg} ${theme.textSecondary} border ${theme.inputBorder} hover:border-indigo-400`
                                                            }`}
                                                        >
                                                            {day.name}
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                        </div>

                                        {/* Location & Security Settings */}
                                        <div className="space-y-3 pt-2 border-t border-gray-200 dark:border-gray-700/60">
                                            <div className="flex items-center gap-2">
                                                <MapPin size={16} className={theme.primaryIconText} />
                                                <span className={`text-xs font-black uppercase tracking-wider ${theme.textHeading}`}>Location & Security Settings</span>
                                            </div>
                                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                                <div className="sm:col-span-3 flex items-center gap-2.5">
                                                    <input
                                                        type="checkbox"
                                                        id="gpsRequired"
                                                        checked={structuredRules.gpsRequired}
                                                        onChange={(e) => updateStructuredRule("gpsRequired", e.target.checked)}
                                                        className={`w-4 h-4 ${theme.primaryIconText.replace('text-', 'text-')} rounded ${theme.inputFocus}`}
                                                    />
                                                    <label htmlFor="gpsRequired" className={`text-xs font-bold ${theme.textPrimary} cursor-pointer`}>
                                                        Require GPS / Location Verification on Punch
                                                    </label>
                                                </div>
                                                {structuredRules.gpsRequired && (
                                                    <div>
                                                        <label className={`block text-xs font-bold ${theme.textSecondary} mb-1`}>Geofence Radius (Meters)</label>
                                                        <input
                                                            type="number"
                                                            min="10"
                                                            value={structuredRules.geoFenceMeters}
                                                            onChange={(e) => updateStructuredRule("geoFenceMeters", parseInt(e.target.value) || 0)}
                                                            className={`w-full p-2.5 border ${theme.inputBorder} ${theme.inputBg} ${theme.inputText} rounded-xl text-sm font-semibold outline-none ${theme.inputFocus}`}
                                                            placeholder="100"
                                                        />
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                ) : (
                                    <div className="space-y-2">
                                        <textarea
                                            value={rulesJsonText}
                                            onChange={(e) => {
                                                setRulesJsonText(e.target.value);
                                                try {
                                                    const parsed = JSON.parse(e.target.value);
                                                    setStructuredRules(parseRulesToStructured(parsed));
                                                } catch (err) {
                                                    // ignore syntax errors while typing
                                                }
                                            }}
                                            className={`w-full p-3 border ${theme.inputBorder} ${theme.inputBg} ${theme.inputText} rounded-xl outline-none ${theme.inputFocus} font-mono text-xs`}
                                            rows={10}
                                        />
                                        <p className={`text-[11px] ${theme.textSecondary}`}>
                                            Advanced JSON editor mode for power users. Standard fields like <code>shiftStartLocal</code>, <code>weeklyOffDays</code>, <code>graceMinutes</code> are synced automatically with the form view.
                                        </p>
                                    </div>
                                )}
                            </div>
                        </div>
                        <div className={`p-4 border-t ${theme.borderLight} flex justify-end gap-3 ${theme.inputBg}`}>
                            <button onClick={() => { setIsCreatePolicyOpen(false); setEditingPolicy(null); }} className={`px-4 py-2 rounded-lg font-bold ${theme.textSecondary}`}>Cancel</button>
                            <button
                                onClick={handleSavePolicy}
                                className={`px-6 py-2 rounded-lg font-bold ${theme.buttonBg} ${theme.buttonText} ${theme.buttonHoverBg} shadow`}
                            >
                                {editingPolicy ? "Save Changes" : "Create Policy"}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Assign Policy Modal */}
            {isAssignPolicyOpen && (
                <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
                    <div className={`${theme.surfaceBg} rounded-2xl w-full max-w-xl max-h-[90vh] overflow-hidden flex flex-col shadow-2xl border ${theme.borderLight}`}>
                        <div className={`p-4 border-b ${theme.borderLight} flex justify-between items-center ${theme.inputBg}`}>
                            <h3 className={`text-xl font-bold ${theme.textHeading}`}>Assign Policy</h3>
                            <button onClick={() => setIsAssignPolicyOpen(false)} className={`${theme.textSecondary} hover:text-red-500`}>
                                <X size={24} />
                            </button>
                        </div>
                        <div className="p-6 overflow-y-auto flex-1 space-y-4">
                            <div>
                                <label className={`block text-sm font-bold ${theme.textSecondary} mb-1`}>Employee *</label>
                                <CommonSelect
                                    options={employees.map(e => ({ ...e, displayName: `${e.userId?.name || "Employee"} (${e.employeeCode || e._id})` }))}
                                    value={assignForm.employeeId}
                                    onChange={(val) => setAssignForm((p) => ({ ...p, employeeId: val }))}
                                    placeholder="Select Employee"
                                    labelKey="displayName"
                                    valueKey="_id"
                                    required={true}
                                />
                            </div>
                            <div>
                                <label className={`block text-sm font-bold ${theme.textSecondary} mb-1`}>Effective From *</label>
                                <DatePicker
                                    value={assignForm.effectiveFrom}
                                    onChange={(val) => setAssignForm((p) => ({ ...p, effectiveFrom: val }))}
                                />
                            </div>
                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label className={`block text-sm font-bold ${theme.textSecondary} mb-1`}>Branch (optional)</label>
                                    <CommonSelect
                                        options={[{ _id: "", name: "Any Branch" }, ...(branches || [])]}
                                        value={assignForm.branchId}
                                        onChange={(val) => setAssignForm((p) => ({ ...p, branchId: val }))}
                                        placeholder="Any Branch"
                                        labelKey="name"
                                        valueKey="_id"
                                    />

                                </div>
                                <div>
                                    <label className={`block text-sm font-bold ${theme.textSecondary} mb-1`}>Priority</label>
                                    <input
                                        type="number"
                                        value={assignForm.priority}
                                        onChange={(e) => setAssignForm((p) => ({ ...p, priority: Number(e.target.value) }))}
                                        className={`w-full p-3 border ${theme.inputBorder} ${theme.inputBg} ${theme.inputText} rounded-xl outline-none ${theme.inputFocus} font-bold`}
                                    />
                                </div>
                            </div>
                        </div>
                        <div className={`p-4 border-t ${theme.borderLight} flex justify-end gap-3 ${theme.inputBg}`}>
                            <button onClick={() => setIsAssignPolicyOpen(false)} className={`px-4 py-2 rounded-lg font-bold ${theme.textSecondary}`}>Cancel</button>
                            <button
                                onClick={async () => {
                                    if (!assignForm.employeeId || !assignForm.policyId || !assignForm.effectiveFrom) {
                                        alert("Employee and Effective From are required.");
                                        return;
                                    }
                                    try {
                                        await attendanceService.createAssignment({
                                            employeeId: assignForm.employeeId,
                                            policyId: assignForm.policyId,
                                            branchId: assignForm.branchId || null,
                                            effectiveFrom: assignForm.effectiveFrom,
                                            priority: assignForm.priority
                                        });
                                        setIsAssignPolicyOpen(false);
                                        await refreshAttendanceData();
                                    } catch (err) {
                                        alert(err.response?.data?.message || err.message || "Failed to assign policy");
                                    }
                                }}
                                className={`px-6 py-2 rounded-lg font-bold ${theme.buttonBg} ${theme.buttonText} ${theme.buttonHoverBg} shadow`}
                            >
                                Assign
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Edit Role Modal */}
            {isEditRoleOpen && (
                <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
                    <div className={`${theme.surfaceBg} rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-hidden flex flex-col shadow-2xl border ${theme.borderLight}`}>
                        <div className={`p-4 border-b ${theme.borderLight} flex justify-between items-center ${theme.inputBg}`}>
                            <h3 className={`text-xl font-bold ${theme.textHeading}`}>Edit Role</h3>
                            <button onClick={() => {
                                setIsEditRoleOpen(false);
                                setEditingRole(null);
                                setEditSelectedPermissions({});
                                setEditExpandedModules({});
                            }} className={`${theme.textSecondary} hover:text-red-500`}>
                                <X size={24} />
                            </button>
                        </div>
                        <div className="p-6 overflow-y-auto flex-1 space-y-6">
                            {isLoadingData ? (
                                <div className="flex justify-center p-10"><ThemeLoader size="lg" /></div>
                            ) : (
                                <>
                                    <div>
                                        <label className={`block text-sm font-bold ${theme.textSecondary} mb-1`}>Role Name</label>
                                        <input
                                            value={editRoleName}
                                            onChange={(e) => setEditRoleName(e.target.value)}
                                            className={`w-full p-3 border ${theme.inputBorder} ${theme.inputBg} ${theme.inputText} rounded-xl outline-none ${theme.inputFocus}`}
                                            placeholder="e.g. Senior Shift Manager"
                                        />
                                    </div>
                                    <div className="grid grid-cols-1 gap-4">
                                        <div>
                                            <label className={`block text-sm font-bold ${theme.textSecondary} mb-1`}>Scope</label>
                                            <CommonSelect
                                                options={[
                                                    { label: 'FULL SHOP', value: 'SHOP' },
                                                    { label: 'BRANCH LEVEL', value: 'BRANCH' }
                                                ]}
                                                value={editRoleScope}
                                                onChange={(val) => setEditRoleScope(val)}
                                                placeholder="Select Scope"
                                                labelKey="label"
                                                valueKey="value"
                                            />

                                        </div>
                                    </div>
                                    <div>
                                        <label className={`block text-sm font-bold ${theme.textSecondary} mb-1`}>Description</label>
                                        <input
                                            value={editRoleDescription}
                                            onChange={(e) => setEditRoleDescription(e.target.value)}
                                            className={`w-full p-3 border ${theme.inputBorder} ${theme.inputBg} ${theme.inputText} rounded-xl outline-none ${theme.inputFocus}`}
                                            placeholder="Optional description"
                                        />
                                    </div>
                                    <div>
                                        <label className={`block text-sm font-bold ${theme.textPrimary} mb-2`}>
                                            Assign Permissions <span className={`text-xs font-semibold ${theme.textMuted}`}>(at least one Dashboard permission required)</span>
                                        </label>
                                        <div className={`border ${theme.borderLight} rounded-xl divide-y ${theme.borderLight} overflow-hidden`}>
                                            {availablePermissions.map(moduleData => {
                                                const moduleId = String(moduleData.moduleId);
                                                const isExpanded = editExpandedModules[moduleId];
                                                const modulePermIds = moduleData.permissions.map(p => String(p.permissionId));
                                                const selectedModulePerms = editSelectedPermissions[moduleId] || [];
                                                const isAllSelected = modulePermIds.length > 0 && modulePermIds.every(id => selectedModulePerms.includes(id));
                                                const isDashboardMissing = String(moduleData.moduleName || '').toUpperCase().includes('DASHBOARD') && selectedModulePerms.length === 0;

                                                return (
                                                    <div key={moduleId} className={theme.surfaceBg}>
                                                        <div
                                                            className={`p-3 flex items-center justify-between transition-colors ${theme.sectionBg} hover:opacity-80 cursor-pointer select-none ${isDashboardMissing ? 'ring-1 ring-inset ring-rose-400/70' : ''}`}
                                                            onClick={() => toggleEditModuleExpand(moduleId)}
                                                        >
                                                            <div className="flex items-center gap-3">
                                                                <button type="button" className={`${theme.primaryIconText}`}>
                                                                    {isExpanded ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                                                                </button>
                                                                <span className={`font-bold uppercase tracking-tight text-sm ${theme.textHeading}`}>{moduleData.moduleName}</span>
                                                                {isDashboardMissing && (
                                                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                                                                        Select at least 1
                                                                    </span>
                                                                )}
                                                            </div>
                                                            <div className="flex items-center gap-2">
                                                                <input
                                                                    type="checkbox"
                                                                    checked={isAllSelected}
                                                                    onChange={(e) => handleEditSelectAllModulePermissions(moduleId, modulePermIds, e.target.checked)}
                                                                    className={`w-4 h-4 ${theme.primaryIconText.replace('text-', 'text-')} rounded ${theme.inputFocus}`}
                                                                    onClick={(e) => e.stopPropagation()}
                                                                />
                                                                <span className={`text-[10px] font-black uppercase tracking-wider ${theme.textMuted}`}>Select All</span>
                                                            </div>
                                                        </div>
                                                        {isExpanded && (
                                                            <div className={`p-4 pl-10 space-y-3 ${theme.surfaceBg} border-t ${theme.borderLight}`}>
                                                                {moduleData.permissions.map(perm => (
                                                                    <div key={perm.permissionId} className="flex items-start gap-3 p-2 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer" onClick={() => handleEditPermissionToggle(moduleId, String(perm.permissionId))}>
                                                                        <input
                                                                            type="checkbox"
                                                                            checked={(editSelectedPermissions[moduleId] || []).includes(String(perm.permissionId))}
                                                                            onChange={() => { }}
                                                                            className={`w-4 h-4 mt-1 ${theme.primaryIconText.replace('text-', 'text-')} rounded ${theme.inputFocus}`}
                                                                        />
                                                                        <div>
                                                                            <p className={`text-sm font-bold leading-tight ${theme.textPrimary}`}>{perm.permissionName}</p>
                                                                            <p className={`text-xs ${theme.textMuted}`}>{perm.description}</p>
                                                                        </div>
                                                                    </div>
                                                                ))}
                                                            </div>
                                                        )}
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </div>
                                </>
                            )}
                        </div>
                        <div className={`p-4 border-t ${theme.borderLight} flex justify-end gap-3 ${theme.inputBg}`}>
                            <button onClick={() => {
                                setIsEditRoleOpen(false);
                                setEditingRole(null);
                                setEditSelectedPermissions({});
                                setEditExpandedModules({});
                            }} className={`px-4 py-2 rounded-lg font-bold ${theme.textSecondary} hover:${theme.textPrimary} hover:${theme.inputBorder.replace('border-', 'bg-')}`}>Cancel</button>
                            <button onClick={handleUpdateRole} disabled={isLoadingData} className={`px-6 py-2 rounded-lg font-bold ${theme.buttonBg} ${theme.buttonText} ${theme.buttonHoverBg} shadow disabled:opacity-50`}>{isLoadingData ? "Loading..." : "Update Role"}</button>
                        </div>
                    </div>
                </div>
            )}

            {/* Create Role Modal */}
            {isCreateRoleOpen && (
                <div className="fixed inset-0 bg-black/50 z-[60] flex items-center justify-center p-4">
                    <div className={`${theme.surfaceBg} rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-hidden flex flex-col shadow-2xl border ${theme.borderLight}`}>
                        <div className={`p-4 border-b ${theme.borderLight} flex justify-between items-center ${theme.inputBg}`}>
                            <h3 className={`text-xl font-bold ${theme.textHeading}`}>Create New Role</h3>
                            <button onClick={() => {
                                setIsCreateRoleOpen(false);
                                setSelectedPermissions({});
                                setExpandedModules({});
                            }} className={`${theme.textSecondary} hover:text-red-500`}>
                                <X size={24} />
                            </button>
                        </div>
                        <div className="p-6 overflow-y-auto flex-1 space-y-6">


                            {isLoadingData ? (
                                <div className="flex justify-center p-10"><ThemeLoader size="lg" /></div>
                            ) : (
                                <>
                                    <div>
                                        <label className={`block text-sm font-bold ${theme.textSecondary} mb-1`}>Role Name</label>
                                        <input
                                            value={newRoleName}
                                            onChange={(e) => setNewRoleName(e.target.value)}
                                            className={`w-full p-3 border ${theme.inputBorder} ${theme.inputBg} ${theme.inputText} rounded-xl outline-none ${theme.inputFocus}`}
                                            placeholder="e.g. Senior Shift Manager"
                                        />
                                    </div>
                                    <div className="grid grid-cols-1 gap-4">
                                        <div>
                                            <label className={`block text-sm font-bold ${theme.textSecondary} mb-1`}>Scope</label>
                                            <CommonSelect
                                                options={[
                                                    { label: 'FULL SHOP', value: 'SHOP' },
                                                    { label: 'BRANCH LEVEL', value: 'BRANCH' }
                                                ]}
                                                value={newRoleScope}
                                                onChange={(val) => setNewRoleScope(val)}
                                                placeholder="Select Scope"
                                                labelKey="label"
                                                valueKey="value"
                                            />
                                        </div>
                                    </div>
                                    <div>
                                        <label className={`block text-sm font-bold ${theme.textSecondary} mb-1`}>Description</label>
                                        <input
                                            value={newRoleDescription}
                                            onChange={(e) => setNewRoleDescription(e.target.value)}
                                            className={`w-full p-3 border ${theme.inputBorder} ${theme.inputBg} ${theme.inputText} rounded-xl outline-none ${theme.inputFocus}`}
                                            placeholder="Optional description"
                                        />
                                    </div>
                                    <div>
                                        <label className={`block text-sm font-bold ${theme.textPrimary} mb-2`}>
                                            Assign Permissions <span className={`text-xs font-semibold ${theme.textMuted}`}>(at least one Dashboard permission required)</span>
                                        </label>
                                        <div className={`border ${theme.borderLight} rounded-xl divide-y ${theme.borderLight} overflow-hidden`}>
                                            {availablePermissions.map(moduleData => {
                                                const moduleId = moduleData.moduleId;
                                                const isExpanded = expandedModules[moduleId];
                                                const modulePermIds = moduleData.permissions.map(p => p.permissionId);
                                                const selectedModulePerms = selectedPermissions[moduleId] || [];
                                                const isAllSelected = modulePermIds.length > 0 && modulePermIds.every(id => selectedModulePerms.includes(id));

                                                return (
                                                    <div key={moduleId} className={theme.surfaceBg}>
                                                        <div
                                                            className={`p-3 flex items-center justify-between transition-colors ${theme.sectionBg} hover:opacity-80 cursor-pointer select-none`}
                                                            onClick={() => toggleModuleExpand(moduleId)}
                                                        >
                                                            <div className="flex items-center gap-3">
                                                                <button className={`${theme.primaryIconText}`}>
                                                                    {isExpanded ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                                                                </button>
                                                                <span className={`font-bold uppercase tracking-tight text-sm ${theme.textHeading}`}>{moduleData.moduleName}</span>
                                                            </div>
                                                            <div className="flex items-center gap-2">
                                                                <input
                                                                    type="checkbox"
                                                                    checked={isAllSelected}
                                                                    onChange={(e) => handleSelectAllModulePermissions(moduleId, modulePermIds, e.target.checked)}
                                                                    className={`w-4 h-4 ${theme.primaryIconText.replace('text-', 'text-')} rounded ${theme.inputFocus}`}
                                                                    onClick={(e) => e.stopPropagation()}
                                                                />
                                                                <span className={`text-[10px] font-black uppercase tracking-wider ${theme.textMuted}`}>Select All</span>
                                                            </div>
                                                        </div>
                                                        {isExpanded && (
                                                            <div className={`p-4 pl-10 space-y-3 ${theme.surfaceBg} border-t ${theme.borderLight}`}>
                                                                {moduleData.permissions.map(perm => (
                                                                    <div key={perm.permissionId} className="flex items-start gap-3 p-2 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer" onClick={() => handlePermissionToggle(moduleId, perm.permissionId)}>
                                                                        <input
                                                                            type="checkbox"
                                                                            checked={(selectedPermissions[moduleId] || []).includes(perm.permissionId)}
                                                                            onChange={() => { }}
                                                                            className={`w-4 h-4 mt-1 ${theme.primaryIconText.replace('text-', 'text-')} rounded ${theme.inputFocus}`}
                                                                        />
                                                                        <div>
                                                                            <p className={`text-sm font-bold leading-tight ${theme.textPrimary}`}>{perm.permissionName}</p>
                                                                            <p className={`text-xs ${theme.textMuted}`}>{perm.description}</p>
                                                                        </div>
                                                                    </div>
                                                                ))}
                                                            </div>
                                                        )}
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </div>
                                </>
                            )}
                        </div>
                        <div className={`p-4 border-t ${theme.borderLight} flex justify-end gap-3 ${theme.inputBg}`}>
                            <button onClick={() => {
                                setIsCreateRoleOpen(false);
                                setSelectedPermissions({});
                                setExpandedModules({});
                            }} className={`px-4 py-2 rounded-lg font-bold ${theme.textSecondary} hover:${theme.textPrimary} hover:${theme.inputBorder.replace('border-', 'bg-')}`}>Cancel</button>
                            <button onClick={handleCreateRole} disabled={isLoadingData} className={`px-6 py-2 rounded-lg font-bold ${theme.buttonBg} ${theme.buttonText} ${theme.buttonHoverBg} shadow disabled:opacity-50`}>{isLoadingData ? "Loading..." : "Create Role"}</button>
                        </div>
                    </div>
                </div>
            )}

            {/* Create Employee Modal */}
            {isCreateEmployeeOpen && (
                <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
                    <div className={`${theme.surfaceBg} rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-hidden flex flex-col shadow-2xl border ${theme.borderLight}`}>
                        <div className={`p-4 border-b ${theme.borderLight} flex justify-between items-center ${theme.inputBg}`}>
                            <h3 className={`text-xl font-bold ${theme.textHeading}`}>Add New Employee</h3>
                            <button onClick={() => setIsCreateEmployeeOpen(false)} className={`${theme.textSecondary} hover:text-red-500`}>
                                <X size={24} />
                            </button>
                        </div>
                        <div className="p-6 overflow-y-auto flex-1 space-y-4">


                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div>
                                    <label className={`block text-sm font-bold ${theme.textSecondary} mb-1`}>Full Name *</label>
                                    <input
                                        value={newEmpData.name}
                                        onChange={(e) => handleEmpDataChange("name", e.target.value.replace(/[^a-zA-Z\s.'-]/g, ''))}
                                        className={`w-full p-3 border ${theme.inputBg} ${theme.inputText} rounded-xl outline-none transition-all ${
                                            createValidationErrors.name ? 'border-rose-500 focus:border-rose-500' : `${theme.inputBorder} ${theme.inputFocus}`
                                        }`}
                                        placeholder="Enter full name"
                                    />
                                    {createValidationErrors.name && (
                                        <p className="text-rose-500 text-xs font-bold mt-1.5">{createValidationErrors.name}</p>
                                    )}
                                </div>
                                <div>
                                    <label className={`block text-sm font-bold ${theme.textSecondary} mb-1`}>Mobile Number (Either Phone or Email Required)</label>
                                    <input
                                        type="tel"
                                        inputMode="numeric"
                                        maxLength={10}
                                        value={newEmpData.phone}
                                        onChange={(e) => handleEmpDataChange("phone", e.target.value.replace(/[^0-9]/g, ''))}
                                        className={`w-full p-3 border ${theme.inputBg} ${theme.inputText} rounded-xl outline-none transition-all ${
                                            createValidationErrors.phone ? 'border-rose-500 focus:border-rose-500' : `${theme.inputBorder} ${theme.inputFocus}`
                                        }`}
                                        placeholder="Enter 10-digit mobile number"
                                    />
                                    {createValidationErrors.phone && (
                                        <p className="text-rose-500 text-xs font-bold mt-1.5">{createValidationErrors.phone}</p>
                                    )}
                                </div>
                                <div>
                                    <label className={`block text-sm font-bold ${theme.textSecondary} mb-1`}>Email Address</label>
                                    <input
                                        type="email"
                                        value={newEmpData.email}
                                        onChange={(e) => handleEmpDataChange("email", sanitizeEmailInput(e.target.value))}
                                        className={`w-full p-3 border ${theme.inputBg} ${theme.inputText} rounded-xl outline-none transition-all ${
                                            createValidationErrors.email ? 'border-rose-500 focus:border-rose-500' : `${theme.inputBorder} ${theme.inputFocus}`
                                        }`}
                                        placeholder="name@domain.com"
                                    />
                                    {createValidationErrors.email && (
                                        <p className="text-rose-500 text-xs font-bold mt-1.5">{createValidationErrors.email}</p>
                                    )}
                                </div>

                                <div>
                                    <label className={`block text-sm font-bold ${theme.textSecondary} mb-1`}>Role *</label>
                                    <div className={createValidationErrors.roleId ? 'rounded-xl border border-rose-500' : ''}>
                                        <CommonSelect
                                            options={[...roles, { _id: "CREATE_NEW", name: "+ Create New Role" }]}
                                            value={newEmpData.roleId}
                                            onChange={(val) => {
                                                if (val === "CREATE_NEW") {
                                                    setIsCreateRoleOpen(true);
                                                } else {
                                                    handleEmpDataChange("roleId", val);
                                                }
                                            }}
                                            placeholder="Select Role"
                                            labelKey="name"
                                            valueKey="_id"
                                            required={true}
                                        />
                                    </div>
                                    {createValidationErrors.roleId && (
                                        <p className="text-rose-500 text-xs font-bold mt-1.5">{createValidationErrors.roleId}</p>
                                    )}
                                </div>
                                <div>
                                    <label className={`block text-sm font-bold ${theme.textSecondary} mb-1`}>Reporting To</label>
                                    <CommonSelect
                                        options={potentialManagers}
                                        value={newEmpData.reportingTo}
                                        onChange={(val) => handleEmpDataChange("reportingTo", val)}
                                        placeholder="Select Manager"
                                        labelKey="name"
                                        valueKey="_id"
                                        renderOption={(opt) => (
                                            <div className="flex flex-col">
                                                <div className={`font-black ${theme.textPrimary}`}>{opt.name}</div>
                                                <div className={`text-[10px] font-bold ${theme.textSecondary} uppercase tracking-widest`}>
                                                    {opt.isOwner ? 'Owner' : (opt.roleName || 'Staff')}
                                                </div>
                                            </div>
                                        )}
                                    />
                                </div>
                                <div className="md:col-span-2">
                                    <label className={`block text-sm font-bold ${theme.textSecondary} mb-1`}>Salary Info</label>
                                    <div className="flex gap-2">
                                        <div className="flex-1 relative">
                                            <input
                                                type="text"
                                                inputMode="decimal"
                                                value={newEmpData.salary?.amount || ""}
                                                onChange={(e) => {
                                                    let val = e.target.value.replace(/[^0-9.]/g, '');
                                                    const parts = val.split('.');
                                                    if (parts.length > 2) val = parts[0] + '.' + parts.slice(1).join('');
                                                    handleEmpDataChange("salary", { ...(newEmpData.salary || { amount: "", period: "monthly" }), amount: val });
                                                }}
                                                className={`w-full p-3 border ${theme.inputBg} ${theme.inputText} rounded-xl outline-none transition-all ${
                                                    createValidationErrors.salary ? 'border-rose-500 focus:border-rose-500' : `${theme.inputBorder} ${theme.inputFocus}`
                                                }`}
                                                placeholder="Enter salary amount"
                                            />
                                        </div>
                                        <div className="w-1/3">
                                            <CommonSelect
                                                options={[
                                                    { label: 'Monthly', value: 'monthly' },
                                                    { label: 'Daily', value: 'daily' },
                                                    { label: 'Weekly', value: 'weekly' },
                                                    { label: 'Hourly', value: 'hourly' }
                                                ]}
                                                value={newEmpData.salary?.period || "monthly"}
                                                onChange={(val) => handleEmpDataChange("salary", { ...(newEmpData.salary || { amount: "", period: "monthly" }), period: val })}
                                                labelKey="label"
                                                valueKey="value"
                                            />
                                        </div>
                                    </div>
                                    {createValidationErrors.salary && (
                                        <p className="text-rose-500 text-xs font-bold mt-1.5">{createValidationErrors.salary}</p>
                                    )}
                                </div>
                                <div className="md:col-span-2">
                                    <label className={`block text-sm font-bold ${theme.textSecondary} mb-1`}>Attendance Policy</label>
                                    <CommonSelect
                                        options={availablePolicies}
                                        value={newEmpData.attendancePolicyId}
                                        onChange={(val) => handleEmpDataChange("attendancePolicyId", val)}
                                        placeholder="Assign Policy"
                                        labelKey="name"
                                        valueKey="_id"
                                    />
                                </div>
                                <div>
                                    <label className={`block text-sm font-bold ${theme.textSecondary} mb-1`}>Password</label>
                                    <div className="relative">
                                        <input
                                            type={showCreatePassword ? "text" : "password"}
                                            value={newEmpData.password}
                                            onChange={(e) => handleEmpDataChange("password", e.target.value)}
                                            className={`w-full p-3 pr-10 border ${theme.inputBg} ${theme.inputText} rounded-xl outline-none transition-all ${
                                                createValidationErrors.password ? 'border-rose-500 focus:border-rose-500' : `${theme.inputBorder} ${theme.inputFocus}`
                                            }`}
                                            placeholder="Enter password (min 6 characters)"
                                        />
                                        <button
                                            type="button"
                                            onClick={() => setShowCreatePassword(!showCreatePassword)}
                                            className={`absolute right-3 top-1/2 -translate-y-1/2 ${theme.textSecondary} hover:${theme.textPrimary} transition-colors p-1 focus:outline-none`}
                                            tabIndex={-1}
                                            title={showCreatePassword ? "Hide password" : "Show password"}
                                        >
                                            {showCreatePassword ? <EyeOff size={18} /> : <Eye size={18} />}
                                        </button>
                                    </div>
                                    {createValidationErrors.password && (
                                        <p className="text-rose-500 text-xs font-bold mt-1.5">{createValidationErrors.password}</p>
                                    )}
                                </div>
                            </div>


                            <div className={`space-y-4 p-4 rounded-xl border ${theme.inputBorder} ${theme.inputBg}`}>
                                <h4 className={`text-sm font-black uppercase tracking-wider ${theme.textHeading} flex items-center gap-2`}>
                                    <ShieldCheck size={16} className={theme.primaryIconText} /> Branch Access
                                </h4>

                                <div className="flex items-center gap-3">
                                    <input
                                        type="checkbox"
                                        id="allBranchesToggle"
                                        checked={userAllBranches}
                                        onChange={(e) => {
                                            setUserAllBranches(e.target.checked);
                                            if (e.target.checked) setUserSelectedBranchIds([]);
                                        }}
                                        className={`w-5 h-5 ${theme.primaryIconText.replace('text-', 'text-')} rounded ${theme.inputFocus}`}
                                    />
                                    <label htmlFor="allBranchesToggle" className={`text-sm font-bold ${theme.textPrimary} cursor-pointer`}>
                                        Full Shop Access (All Branches)
                                    </label>
                                </div>

                                {!userAllBranches && (
                                    <div className="animate-fadeIn space-y-2">
                                        <label className={`block text-xs font-bold ${theme.textSecondary}`}>Select Accessible Branches</label>
                                        <div className={`border ${theme.inputBorder} rounded-xl p-3 max-h-40 overflow-y-auto space-y-2 ${theme.surfaceBg}`}>
                                            {branches.length > 0 ? branches.map(branch => {
                                                const disabled = isBranchDisabled(branch);
                                                const branchIdVal = branch._id || branch.id;
                                                return (
                                                    <div key={branchIdVal} className={`flex items-center gap-2 ${disabled ? 'opacity-60' : ''}`}>
                                                        <input
                                                            type="checkbox"
                                                            disabled={disabled}
                                                            checked={!disabled && userSelectedBranchIds.includes(branchIdVal)}
                                                            onChange={() => handleUserBranchSelection(branchIdVal)}
                                                            className={`w-4 h-4 ${theme.primaryIconText.replace('text-', 'text-')} rounded ${theme.inputFocus} ${disabled ? 'cursor-not-allowed' : ''}`}
                                                        />
                                                        <span className={`text-sm ${disabled ? 'text-gray-400 line-through cursor-not-allowed' : theme.textPrimary}`}>
                                                            {branch.name} {branch.isMainBranch ? '(Main Branch)' : ''} {disabled ? '(Disabled)' : ''}
                                                        </span>
                                                    </div>
                                                );
                                            }) : <p className={`text-sm ${theme.textSecondary}`}>No branches found.</p>}
                                        </div>
                                    </div>
                                )}
                            </div>

                            <div>
                                <label className={`block text-sm font-bold ${theme.textSecondary} mb-1`}>Address</label>
                                <input
                                    value={newEmpData.address?.line1 || ""}
                                    onChange={(e) => setNewEmpData(prev => ({ ...prev, address: { ...(prev.address || {}), line1: e.target.value } }))}
                                    className={`w-full p-3 border ${theme.inputBorder} ${theme.inputBg} ${theme.inputText} rounded-xl outline-none ${theme.inputFocus}`}
                                    placeholder="Address Line 1"
                                />
                                <div className="grid grid-cols-2 gap-4 mt-2">
                                    <input
                                        value={newEmpData.address?.city || ""}
                                        onChange={(e) => setNewEmpData(prev => ({ ...prev, address: { ...(prev.address || {}), city: e.target.value } }))}
                                        className={`w-full p-3 border ${theme.inputBorder} ${theme.inputBg} ${theme.inputText} rounded-xl outline-none ${theme.inputFocus}`}
                                        placeholder="City"
                                    />
                                    <input
                                        value={newEmpData.address?.state || ""}
                                        onChange={(e) => setNewEmpData(prev => ({ ...prev, address: { ...(prev.address || {}), state: e.target.value } }))}
                                        className={`w-full p-3 border ${theme.inputBorder} ${theme.inputBg} ${theme.inputText} rounded-xl outline-none ${theme.inputFocus}`}
                                        placeholder="State"
                                    />
                                </div>
                            </div>
                        </div>
                        <div className={`p-4 border-t ${theme.borderLight} flex justify-end gap-3 ${theme.inputBg}`}>
                            <button onClick={() => setIsCreateEmployeeOpen(false)} className={`px-4 py-2 rounded-lg font-bold ${theme.textSecondary} hover:${theme.textPrimary} hover:${theme.inputBorder.replace('border-', 'bg-')}`}>Cancel</button>
                            <button
                                disabled={isSubmittingEmployee}
                                onClick={handleCreateEmployee}
                                className={`px-6 py-2 rounded-lg font-bold ${theme.buttonBg} ${theme.buttonText} ${theme.buttonHoverBg} shadow ${isSubmittingEmployee ? 'opacity-50 cursor-not-allowed' : ''}`}
                            >
                                {isSubmittingEmployee ? "Creating..." : "Create Employee"}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Edit Employee Modal */}
            {isEditEmployeeOpen && (
                <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
                    <div className={`${theme.surfaceBg} rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-hidden flex flex-col shadow-2xl border ${theme.borderLight}`}>
                        <div className={`p-4 border-b ${theme.borderLight} flex justify-between items-center ${theme.inputBg}`}>
                            <h3 className={`text-xl font-bold ${theme.textHeading}`}>Edit Employee</h3>
                            <button onClick={() => { setIsEditEmployeeOpen(false); setEditingEmployee(null); }} className={`${theme.textSecondary} hover:text-red-500`}>
                                <X size={24} />
                            </button>
                        </div>
                        <div className="p-6 overflow-y-auto flex-1 space-y-4">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div>
                                    <label className={`block text-sm font-bold ${theme.textSecondary} mb-1`}>Full Name *</label>
                                    <input
                                        value={editEmpData.name}
                                        onChange={(e) => handleEditEmpDataChange("name", e.target.value.replace(/[^a-zA-Z\s.'-]/g, ''))}
                                        className={`w-full p-3 border ${editValidationErrors.name ? '!border-rose-500' : theme.inputBorder} ${theme.inputBg} ${theme.inputText} rounded-xl outline-none ${theme.inputFocus}`}
                                        placeholder="Enter full name"
                                    />
                                    {editValidationErrors.name && (
                                        <p className="text-rose-500 text-xs font-bold mt-1.5">{editValidationErrors.name}</p>
                                    )}
                                </div>
                                <div>
                                    <label className={`block text-sm font-bold ${theme.textSecondary} mb-1`}>Mobile Number (Either Phone or Email Required)</label>
                                    <input
                                        type="tel"
                                        inputMode="numeric"
                                        maxLength={10}
                                        value={editEmpData.phone}
                                        onChange={(e) => handleEditEmpDataChange("phone", e.target.value.replace(/[^0-9]/g, ''))}
                                        className={`w-full p-3 border ${editValidationErrors.phone ? '!border-rose-500' : theme.inputBorder} ${theme.inputBg} ${theme.inputText} rounded-xl outline-none ${theme.inputFocus}`}
                                        placeholder="Enter 10-digit mobile number"
                                    />
                                    {editValidationErrors.phone && (
                                        <p className="text-rose-500 text-xs font-bold mt-1.5">{editValidationErrors.phone}</p>
                                    )}
                                </div>
                                <div className="opacity-70 pointer-events-none">
                                    <label className={`block text-sm font-bold ${theme.textSecondary} mb-1`}>Email Address (Read Only)</label>
                                    <input
                                        value={editEmpData.email}
                                        readOnly
                                        className={`w-full p-3 border ${editValidationErrors.email ? '!border-rose-500' : theme.inputBorder} bg-gray-100 dark:bg-gray-800 ${theme.inputText} rounded-xl outline-none cursor-not-allowed`}
                                        placeholder="name@domain.com"
                                    />
                                    {editValidationErrors.email && (
                                        <p className="text-rose-500 text-xs font-bold mt-1.5">{editValidationErrors.email}</p>
                                    )}
                                </div>

                                <div>
                                    <label className={`block text-sm font-bold ${theme.textSecondary} mb-1`}>Role *</label>
                                    <CommonSelect
                                        options={[...roles, { _id: "CREATE_NEW", name: "+ Create New Role" }]}
                                        value={editEmpData.roleId}
                                        onChange={(val) => {
                                            if (val === "CREATE_NEW") {
                                                setIsCreateRoleOpen(true);
                                            } else {
                                                handleEditEmpDataChange("roleId", val);
                                            }
                                        }}
                                        placeholder="Select Role"
                                        labelKey="name"
                                        valueKey="_id"
                                        required={true}
                                    />
                                    {editValidationErrors.roleId && (
                                        <p className="text-rose-500 text-xs font-bold mt-1.5">{editValidationErrors.roleId}</p>
                                    )}
                                </div>
                                <div>
                                    <label className={`block text-sm font-bold ${theme.textSecondary} mb-1`}>Reporting To</label>
                                    <CommonSelect
                                        options={potentialManagers}
                                        value={editEmpData.reportingTo}
                                        onChange={(val) => handleEditEmpDataChange("reportingTo", val)}
                                        placeholder="Select Manager"
                                        labelKey="name"
                                        valueKey="_id"
                                        renderOption={(opt) => (
                                            <div className="flex flex-col">
                                                <div className={`font-black ${theme.textPrimary}`}>{opt.name}</div>
                                                <div className={`text-[10px] font-bold ${theme.textSecondary} uppercase tracking-widest`}>
                                                    {opt.isOwner ? 'Owner' : (opt.roleName || 'Staff')}
                                                </div>
                                            </div>
                                        )}
                                    />
                                </div>
                                <div>
                                    <label className={`block text-sm font-bold ${theme.textSecondary} mb-1`}>Status</label>
                                    <CommonSelect
                                        options={[
                                            { label: 'Active', value: 'ACTIVE' },
                                            { label: 'Inactive', value: 'INACTIVE' },
                                            { label: 'On Leave', value: 'ON_LEAVE' }
                                        ]}
                                        value={editEmpData.status}
                                        onChange={(val) => handleEditEmpDataChange("status", val)}
                                        placeholder="Select Status"
                                        labelKey="label"
                                        valueKey="value"
                                    />
                                </div>
                                <div className="md:col-span-2">
                                    <label className={`block text-sm font-bold ${theme.textSecondary} mb-1`}>Salary Info</label>
                                    <div className="flex gap-2">
                                        <div className="flex-1 relative">
                                            <input
                                                type="text"
                                                inputMode="decimal"
                                                value={editEmpData.salary?.amount || ""}
                                                onChange={(e) => {
                                                    let val = e.target.value.replace(/[^0-9.]/g, '');
                                                    const parts = val.split('.');
                                                    if (parts.length > 2) val = parts[0] + '.' + parts.slice(1).join('');
                                                    handleEditEmpDataChange("salary", { ...(editEmpData.salary || { amount: "", period: "monthly" }), amount: val });
                                                }}
                                                className={`w-full p-3 border ${editValidationErrors.salary ? '!border-rose-500' : theme.inputBorder} ${theme.inputBg} ${theme.inputText} rounded-xl outline-none ${theme.inputFocus}`}
                                                placeholder="Enter salary amount"
                                            />
                                        </div>
                                        <div className="w-1/3">
                                            <CommonSelect
                                                options={[
                                                    { label: 'Monthly', value: 'monthly' },
                                                    { label: 'Daily', value: 'daily' },
                                                    { label: 'Weekly', value: 'weekly' },
                                                    { label: 'Hourly', value: 'hourly' }
                                                ]}
                                                value={editEmpData.salary?.period || "monthly"}
                                                onChange={(val) => handleEditEmpDataChange("salary", { ...(editEmpData.salary || { amount: "", period: "monthly" }), period: val })}
                                                labelKey="label"
                                                valueKey="value"
                                            />
                                        </div>
                                    </div>
                                    {editValidationErrors.salary && (
                                        <p className="text-rose-500 text-xs font-bold mt-1.5">{editValidationErrors.salary}</p>
                                    )}
                                </div>
                                <div>
                                    <label className={`block text-sm font-bold ${theme.textSecondary} mb-1`}>Attendance Policy</label>
                                    <CommonSelect
                                        options={availablePolicies}
                                        value={editEmpData.attendancePolicyId}
                                        onChange={(val) => handleEditEmpDataChange("attendancePolicyId", val)}
                                        placeholder="Assign Policy"
                                        labelKey="name"
                                        valueKey="_id"
                                    />
                                </div>
                            </div>


                            <div className={`space-y-4 p-4 rounded-xl border ${theme.inputBorder} ${theme.inputBg}`}>
                                <h4 className={`text-sm font-black uppercase tracking-wider ${theme.textHeading} flex items-center gap-2`}>
                                    <ShieldCheck size={16} className={theme.primaryIconText} /> Branch Access
                                </h4>

                                <div className="flex items-center gap-3">
                                    <input
                                        type="checkbox"
                                        id="editAllBranchesToggle"
                                        checked={editUserAllBranches}
                                        onChange={(e) => {
                                            setEditUserAllBranches(e.target.checked);
                                            if (e.target.checked) setEditUserSelectedBranchIds([]);
                                        }}
                                        className={`w-5 h-5 ${theme.primaryIconText.replace('text-', 'text-')} rounded ${theme.inputFocus}`}
                                    />
                                    <label htmlFor="editAllBranchesToggle" className={`text-sm font-bold ${theme.textPrimary} cursor-pointer`}>
                                        Full Shop Access (All Branches)
                                    </label>
                                </div>

                                {!editUserAllBranches && (
                                    <div className="animate-fadeIn space-y-2">
                                        <label className={`block text-xs font-bold ${theme.textSecondary}`}>Select Accessible Branches</label>
                                        <div className={`border ${theme.inputBorder} rounded-xl p-3 max-h-40 overflow-y-auto space-y-2 ${theme.surfaceBg}`}>
                                            {branches.length > 0 ? branches.map(branch => {
                                                const disabled = isBranchDisabled(branch);
                                                const branchIdVal = branch._id || branch.id;
                                                return (
                                                    <div key={branchIdVal} className={`flex items-center gap-2 ${disabled ? 'opacity-60' : ''}`}>
                                                        <input
                                                            type="checkbox"
                                                            disabled={disabled}
                                                            checked={!disabled && editUserSelectedBranchIds.includes(branchIdVal)}
                                                            onChange={() => handleEditUserBranchSelection(branchIdVal)}
                                                            className={`w-4 h-4 ${theme.primaryIconText.replace('text-', 'text-')} rounded ${theme.inputFocus} ${disabled ? 'cursor-not-allowed' : ''}`}
                                                        />
                                                        <span className={`text-sm ${disabled ? 'text-gray-400 line-through cursor-not-allowed' : theme.textPrimary}`}>
                                                            {branch.name} {branch.isMainBranch ? '(Main Branch)' : ''} {disabled ? '(Disabled)' : ''}
                                                        </span>
                                                    </div>
                                                );
                                            }) : <p className={`text-sm ${theme.textSecondary}`}>No branches found.</p>}
                                        </div>
                                    </div>
                                )}
                            </div>

                            <div>
                                <label className={`block text-sm font-bold ${theme.textSecondary} mb-1`}>Address</label>
                                <input
                                    value={editEmpData.address?.line1 || ""}
                                    onChange={(e) => setEditEmpData(prev => ({ ...prev, address: { ...(prev.address || {}), line1: e.target.value } }))}
                                    className={`w-full p-3 border ${theme.inputBorder} ${theme.inputBg} ${theme.inputText} rounded-xl outline-none ${theme.inputFocus}`}
                                    placeholder="Address Line 1"
                                />
                                <div className="grid grid-cols-2 gap-4 mt-2">
                                    <input
                                        value={editEmpData.address?.city || ""}
                                        onChange={(e) => setEditEmpData(prev => ({ ...prev, address: { ...(prev.address || {}), city: e.target.value } }))}
                                        className={`w-full p-3 border ${theme.inputBorder} ${theme.inputBg} ${theme.inputText} rounded-xl outline-none ${theme.inputFocus}`}
                                        placeholder="City"
                                    />
                                    <input
                                        value={editEmpData.address?.state || ""}
                                        onChange={(e) => setEditEmpData(prev => ({ ...prev, address: { ...(prev.address || {}), state: e.target.value } }))}
                                        className={`w-full p-3 border ${theme.inputBorder} ${theme.inputBg} ${theme.inputText} rounded-xl outline-none ${theme.inputFocus}`}
                                        placeholder="State"
                                    />
                                </div>
                            </div>
                        </div>
                        <div className={`p-4 border-t ${theme.borderLight} flex justify-end gap-3 ${theme.inputBg}`}>
                            <button onClick={() => { setIsEditEmployeeOpen(false); setEditingEmployee(null); }} className={`px-4 py-2 rounded-lg font-bold ${theme.textSecondary}`}>Cancel</button>
                            <button
                                disabled={isSubmittingEmployee}
                                onClick={handleUpdateEmployee}
                                className={`px-6 py-2 rounded-lg font-bold ${theme.buttonBg} ${theme.buttonText} ${theme.buttonHoverBg} shadow ${isSubmittingEmployee ? 'opacity-50 cursor-not-allowed' : ''}`}
                            >
                                {isSubmittingEmployee ? "Saving..." : "Save Changes"}
                            </button>
                        </div>
                    </div>
                </div>
            )}
            {/* Reset Staff Password Modal */}
            {resetPasswordEmployee && (
                <div className="fixed inset-0 bg-black/50 z-[70] flex items-center justify-center p-4">
                    <div className={`${theme.surfaceBg} rounded-2xl w-full max-w-md overflow-hidden shadow-2xl border ${theme.borderLight}`}>
                        <div className={`p-4 border-b ${theme.borderLight} flex justify-between items-center ${theme.inputBg}`}>
                            <div className="flex items-center gap-2.5">
                                <KeyRound size={18} className="text-amber-500" />
                                <h3 className={`text-lg font-bold ${theme.textHeading}`}>Reset Staff Password</h3>
                            </div>
                            <button
                                type="button"
                                onClick={() => setResetPasswordEmployee(null)}
                                className={`${theme.textSecondary} hover:text-red-500`}
                            >
                                <X size={20} />
                            </button>
                        </div>

                        <form onSubmit={handleResetPasswordSubmit} className="p-5 space-y-4">
                            <div className={`p-3 rounded-xl border ${theme.borderLight} ${theme.inputBg}`}>
                                <div className={`text-sm font-black ${theme.textHeading}`}>
                                    {resetPasswordEmployee.userId?.name || "Staff Member"}
                                    {resetPasswordEmployee.employeeCode ? ` (${resetPasswordEmployee.employeeCode})` : ""}
                                </div>
                                <div className={`text-xs font-semibold ${theme.textMuted} mt-0.5`}>
                                    {resetPasswordEmployee.userId?.phone || resetPasswordEmployee.userId?.email || "No contact info"}
                                </div>
                            </div>

                            {!resetPasswordResult ? (
                                <div className="space-y-2">
                                    <label className={`text-[11px] font-black uppercase tracking-wider block ${theme.textSecondary}`}>
                                        New Password
                                    </label>
                                    <div className="flex gap-2">
                                        <input
                                            type="text"
                                            value={resetPasswordInput}
                                            onChange={(e) => setResetPasswordInput(e.target.value)}
                                            placeholder="Enter or generate password"
                                            className={`flex-1 px-3.5 py-2.5 rounded-xl border ${theme.inputBorder} ${theme.inputBg} ${theme.textPrimary} font-mono font-bold text-sm outline-none focus:border-indigo-500`}
                                            required
                                            minLength={4}
                                        />
                                        <button
                                            type="button"
                                            onClick={() => setResetPasswordInput(generateTempPassword())}
                                            className={`px-3 py-2 rounded-xl border ${theme.borderLight} ${theme.surfaceBg} ${theme.textPrimary} hover:border-indigo-500 flex items-center gap-1.5 text-xs font-bold cursor-pointer`}
                                            title="Generate random password"
                                        >
                                            <RefreshCw size={14} />
                                            <span>Generate</span>
                                        </button>
                                    </div>
                                    <p className={`text-[11px] ${theme.textMuted}`}>
                                        Click Reset Password to apply this password, then copy and share it with the staff member.
                                    </p>
                                </div>
                            ) : (
                                <div className="space-y-2">
                                    <label className={`text-[11px] font-black uppercase tracking-wider block text-emerald-600 dark:text-emerald-400`}>
                                        Password Updated — Ready to Share
                                    </label>
                                    <div className={`flex items-center justify-between gap-2 p-3 rounded-xl border-2 border-emerald-500/40 bg-emerald-500/5`}>
                                        <span className={`font-mono font-black text-base tracking-wider select-all ${theme.textHeading}`}>
                                            {resetPasswordResult}
                                        </span>
                                        <button
                                            type="button"
                                            onClick={handleCopyResetPassword}
                                            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center gap-1.5 shadow-sm transition-all active:scale-95 cursor-pointer"
                                        >
                                            {isPasswordCopied ? <Check size={14} /> : <Copy size={14} />}
                                            <span>{isPasswordCopied ? "Copied!" : "Copy"}</span>
                                        </button>
                                    </div>
                                </div>
                            )}

                            <div className="flex justify-end gap-2 pt-2">
                                <button
                                    type="button"
                                    onClick={() => setResetPasswordEmployee(null)}
                                    className={`px-4 py-2 rounded-xl font-bold text-sm ${theme.textSecondary}`}
                                >
                                    {resetPasswordResult ? "Done" : "Cancel"}
                                </button>
                                {!resetPasswordResult && (
                                    <button
                                        type="submit"
                                        disabled={isResettingPassword}
                                        className={`px-5 py-2 rounded-xl font-bold text-sm ${theme.buttonBg} ${theme.buttonText} ${theme.buttonHoverBg} shadow disabled:opacity-50`}
                                    >
                                        {isResettingPassword ? "Resetting..." : "Reset Password"}
                                    </button>
                                )}
                            </div>
                        </form>
                    </div>
                </div>
            )}

            <SubscriptionNoticeModal
                isOpen={isSubscriptionNoticeOpen}
                onClose={() => setIsSubscriptionNoticeOpen(false)}
                user={user}
                isStaff={!(user?.isOwner || user?.isSuperAdmin || user?.roles?.some(r => ['owner', 'admin'].includes((r?.name || "").toLowerCase())))}
            />
            <AttendanceCorrectionModal 
                isOpen={isCorrectionModalOpen}
                onClose={() => setIsCorrectionModalOpen(false)}
                log={selectedLogForCorrection}
                onApprove={(id) => handleCorrectionAction(id, 'APPROVED')}
                onReject={(id, reason) => handleCorrectionAction(id, 'REJECTED', reason)}
            />
        </div>
    );
};

export default Staff;
