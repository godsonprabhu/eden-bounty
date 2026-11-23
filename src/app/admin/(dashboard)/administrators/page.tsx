"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  Users,
  UserPlus,
  ShieldAlert,
  ShieldCheck,
  CheckCircle2,
  XCircle,
  Edit2,
  Lock,
  RefreshCw,
  Loader2,
  Search,
  AlertTriangle,
  Copy,
  Check,
  X,
  Power,
  Clock,
} from "lucide-react";
import { useAdminAuth } from "@/context/AdminAuthContext";
import {
  apiListAllAdministrators,
  apiCreateAdministrator,
  apiUpdateAdministrator,
} from "@/lib/admin-api";
import { AdminAssigneeSummary } from "@/types/admin";
import { cn } from "@/lib/utils";

export default function AdministratorsManagementPage() {
  const { user, hasRole, csrfToken } = useAdminAuth();
  const isSuperAdmin = hasRole("SUPER_ADMIN");

  const [admins, setAdmins] = useState<AdminAssigneeSummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Add Modal State
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [addForm, setAddForm] = useState({
    email: "",
    first_name: "",
    last_name: "",
    job_title: "",
    role: "OPERATIONS_ADMIN",
    custom_password: "",
    auto_generate: true,
  });
  const [isCreating, setIsCreating] = useState(false);
  const [createdAdminResult, setCreatedAdminResult] = useState<{
    email: string;
    name: string;
    temporary_password: string;
  } | null>(null);
  const [copiedPassword, setCopiedPassword] = useState(false);

  // Edit Modal State
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editingAdmin, setEditingAdmin] = useState<AdminAssigneeSummary | null>(null);
  const [editForm, setEditForm] = useState({
    first_name: "",
    last_name: "",
    job_title: "",
    role: "OPERATIONS_ADMIN",
    is_active: true,
  });
  const [isUpdating, setIsUpdating] = useState(false);

  // Load Administrators
  const loadAdministrators = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await apiListAllAdministrators(true);
      setAdmins(data);
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to load administrators");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let ignore = false;
    if (isSuperAdmin) {
      apiListAllAdministrators(true)
        .then((data) => {
          if (!ignore) setAdmins(data);
        })
        .catch((err: unknown) => {
          if (!ignore) {
            setErrorMessage(err instanceof Error ? err.message : "Failed to load administrators");
          }
        })
        .finally(() => {
          if (!ignore) setIsLoading(false);
        });
    }
    return () => {
      ignore = true;
    };
  }, [isSuperAdmin]);

  // Count active Super Admins for last-admin safety
  const activeSuperAdminCount = admins.filter(
    (a) => a.is_active !== false && a.roles.includes("SUPER_ADMIN")
  ).length;

  // Filtered directory
  const filteredAdmins = admins.filter((a) => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return true;
    return (
      a.first_name.toLowerCase().includes(q) ||
      a.last_name.toLowerCase().includes(q) ||
      a.email.toLowerCase().includes(q) ||
      (a.job_title && a.job_title.toLowerCase().includes(q))
    );
  });

  // Handle Add Administrator Submission
  const handleCreateAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!csrfToken || isCreating) return;

    setIsCreating(true);
    setErrorMessage(null);

    try {
      const payload = {
        email: addForm.email.trim(),
        first_name: addForm.first_name.trim(),
        last_name: addForm.last_name.trim(),
        job_title: addForm.job_title.trim() || undefined,
        role: addForm.role,
        temporary_password: addForm.auto_generate ? undefined : addForm.custom_password.trim(),
        is_active: true,
      };

      const result = await apiCreateAdministrator(payload, csrfToken);
      setSuccessMessage(`Administrator ${result.admin.email} created successfully.`);
      setIsAddModalOpen(false);
      setCreatedAdminResult({
        email: result.admin.email,
        name: `${result.admin.first_name} ${result.admin.last_name}`,
        temporary_password: result.temporary_password,
      });

      // Reset form
      setAddForm({
        email: "",
        first_name: "",
        last_name: "",
        job_title: "",
        role: "OPERATIONS_ADMIN",
        custom_password: "",
        auto_generate: true,
      });

      await loadAdministrators();
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to create administrator");
    } finally {
      setIsCreating(false);
    }
  };

  // Open Edit Modal
  const handleOpenEdit = (admin: AdminAssigneeSummary) => {
    setEditingAdmin(admin);
    setEditForm({
      first_name: admin.first_name,
      last_name: admin.last_name,
      job_title: admin.job_title || "",
      role: admin.roles.includes("SUPER_ADMIN") ? "SUPER_ADMIN" : "OPERATIONS_ADMIN",
      is_active: admin.is_active !== false,
    });
    setIsEditModalOpen(true);
  };

  // Handle Edit Submission
  const handleUpdateAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAdmin || !csrfToken || isUpdating) return;

    setIsUpdating(true);
    setErrorMessage(null);

    try {
      await apiUpdateAdministrator(
        editingAdmin.id,
        {
          first_name: editForm.first_name.trim(),
          last_name: editForm.last_name.trim(),
          job_title: editForm.job_title.trim() || undefined,
          role: editForm.role,
          is_active: editForm.is_active,
        },
        csrfToken
      );

      setSuccessMessage(`Administrator ${editingAdmin.email} updated successfully.`);
      setIsEditModalOpen(false);
      setEditingAdmin(null);
      await loadAdministrators();
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to update administrator");
    } finally {
      setIsUpdating(false);
    }
  };

  // Handle Quick Toggle Activation
  const handleToggleActive = async (admin: AdminAssigneeSummary) => {
    if (!csrfToken) return;

    const willDeactivate = admin.is_active !== false;
    if (willDeactivate && admin.roles.includes("SUPER_ADMIN") && activeSuperAdminCount <= 1) {
      alert("Action Prohibited: You cannot deactivate the only remaining active Super Administrator.");
      return;
    }

    const confirmed = confirm(
      `Are you sure you want to ${willDeactivate ? "deactivate" : "activate"} ${admin.email}?`
    );
    if (!confirmed) return;

    try {
      await apiUpdateAdministrator(admin.id, { is_active: !willDeactivate }, csrfToken);
      setSuccessMessage(`Administrator ${admin.email} status updated.`);
      await loadAdministrators();
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : "Status update failed");
    }
  };

  // Copy password helper
  const handleCopyPassword = (pwd: string) => {
    navigator.clipboard.writeText(pwd);
    setCopiedPassword(true);
    setTimeout(() => setCopiedPassword(false), 2000);
  };

  // Access Control: Only SUPER_ADMIN allowed
  if (!isSuperAdmin) {
    return (
      <div className="max-w-xl mx-auto py-12 text-center space-y-4">
        <ShieldAlert className="h-10 w-10 text-amber-400 mx-auto" />
        <h1 className="text-base font-heading font-bold text-ink">Access Restricted</h1>
        <p className="text-xs text-ink-muted">
          Administrator management is strictly restricted to authorized Super Administrators.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Banner & Action Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-heading font-bold text-ink flex items-center gap-2.5">
            <Users className="h-5 w-5 text-brand" />
            <span>Administrator Management</span>
          </h1>
          <p className="text-xs text-ink-muted mt-1">
            Provision administrative accounts, assign operational roles, and enforce security policies.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsAddModalOpen(true)}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-[2px] bg-brand text-brand-contrast text-xs font-heading font-semibold hover:bg-brand-hover transition-colors shadow-xs cursor-pointer self-start sm:self-auto"
        >
          <UserPlus className="h-4 w-4" />
          <span>Add Administrator</span>
        </button>
      </div>

      {/* Notifications */}
      {errorMessage && (
        <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-[2px] flex items-center justify-between text-xs text-red-400 font-mono">
          <div className="flex items-center gap-2">
            <XCircle className="h-4 w-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
          <button onClick={() => setErrorMessage(null)} className="hover:text-red-300">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {successMessage && (
        <div className="p-3 bg-emerald-500/10 border border-emerald-500/30 rounded-[2px] flex items-center justify-between text-xs text-emerald-400 font-mono">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{successMessage}</span>
          </div>
          <button onClick={() => setSuccessMessage(null)} className="hover:text-emerald-300">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Temporary Password Credentials Display Banner (After Account Creation) */}
      {createdAdminResult && (
        <div className="p-4 bg-emerald-500/15 border border-emerald-500/40 rounded-[2px] space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-emerald-400 font-heading font-bold text-xs">
              <CheckCircle2 className="h-4 w-4" />
              <span>Administrator Account Successfully Provisioned</span>
            </div>
            <button
              onClick={() => setCreatedAdminResult(null)}
              className="text-ink-subtle hover:text-ink text-xs font-mono"
            >
              Dismiss
            </button>
          </div>

          <div className="p-3 bg-panel-2 rounded-[2px] border border-line text-xs font-mono space-y-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <span className="text-ink-subtle block text-[10px] uppercase">Account:</span>
                <span className="text-ink font-semibold">{createdAdminResult.name}</span>
                <span className="text-ink-muted block text-[11px]">({createdAdminResult.email})</span>
              </div>
              <div>
                <span className="text-ink-subtle block text-[10px] uppercase">Temporary Password:</span>
                <div className="flex items-center gap-2 mt-0.5">
                  <span className="text-brand font-bold bg-panel px-2 py-0.5 rounded border border-line select-all">
                    {createdAdminResult.temporary_password}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopyPassword(createdAdminResult.temporary_password)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-brand/10 text-brand border border-brand/20 hover:bg-brand/20 transition-colors text-[10px] cursor-pointer"
                  >
                    {copiedPassword ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                    <span>{copiedPassword ? "Copied!" : "Copy"}</span>
                  </button>
                </div>
              </div>
            </div>
            <p className="text-[11px] text-amber-400/90 pt-1 border-t border-line/60">
              * Notice: For security compliance, the administrator will be required to change this temporary password upon first login.
            </p>
          </div>
        </div>
      )}

      {/* Search & Stats Bar */}
      <div className="eb-glass p-3 rounded-[2px] border border-line flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-ink-subtle" />
          <input
            type="text"
            placeholder="Search administrators by name, email, or role..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-8 pr-3 py-1.5 text-xs bg-panel border border-line rounded-[2px] text-ink font-mono focus:outline-hidden focus:border-brand"
          />
        </div>

        <div className="flex items-center gap-3">
          <span className="text-xs font-mono text-ink-muted">
            Total: <strong className="text-ink">{admins.length}</strong> · Active:{" "}
            <strong className="text-emerald-400">{admins.filter((a) => a.is_active !== false).length}</strong>
          </span>
          <button
            type="button"
            onClick={loadAdministrators}
            disabled={isLoading}
            title="Refresh list"
            className="p-1.5 rounded-[2px] bg-panel border border-line text-ink-muted hover:text-ink transition-colors cursor-pointer"
          >
            <RefreshCw className={cn("h-3.5 w-3.5", isLoading && "animate-spin")} />
          </button>
        </div>
      </div>

      {/* Administrators Directory Table */}
      <div className="eb-glass rounded-[2px] overflow-hidden border border-line">
        {isLoading ? (
          <div className="p-12 flex flex-col items-center justify-center gap-3 text-ink-subtle text-xs font-mono">
            <Loader2 className="h-6 w-6 animate-spin text-brand" />
            <span>Loading administrative directory...</span>
          </div>
        ) : filteredAdmins.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <Users className="h-8 w-8 text-ink-subtle mx-auto opacity-50" />
            <p className="text-xs text-ink-muted">No administrators found matching criteria.</p>
          </div>
        ) : (
          <div className="overflow-x-auto [scrollbar-width:thin]">
            <table className="w-full text-left text-xs">
              <thead className="bg-panel-2 text-[10px] font-mono uppercase tracking-wider text-ink-subtle border-b border-line">
                <tr>
                  <th className="px-4 py-3">Administrator</th>
                  <th className="px-4 py-3">Designation / Role</th>
                  <th className="px-4 py-3">Security &amp; Status</th>
                  <th className="px-4 py-3">Last Sign-in</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filteredAdmins.map((admin) => {
                  const isSelf = admin.email === user?.email;
                  const isSuper = admin.roles.includes("SUPER_ADMIN");
                  const isActive = admin.is_active !== false;

                  return (
                    <tr key={admin.id} className="hover:bg-panel-2/50 transition-colors">
                      {/* Name & Email */}
                      <td className="px-4 py-3 align-top">
                        <div className="font-heading font-semibold text-ink text-sm flex items-center gap-2">
                          <span>
                            {admin.first_name} {admin.last_name}
                          </span>
                          {isSelf && (
                            <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-brand/10 text-brand border border-brand/20">
                              You
                            </span>
                          )}
                        </div>
                        <span className="font-mono text-xs text-ink-muted block mt-0.5">{admin.email}</span>
                      </td>

                      {/* Designation & Role */}
                      <td className="px-4 py-3 align-top">
                        <div className="text-xs text-ink-subtle font-mono">{admin.job_title || "Operations Officer"}</div>
                        <div className="mt-1">
                          {isSuper ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[2px] bg-purple-500/10 text-purple-400 border border-purple-500/20 text-[10px] font-mono font-bold">
                              <ShieldCheck className="h-3 w-3" /> SUPER_ADMIN
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[2px] bg-blue-500/10 text-blue-400 border border-blue-500/20 text-[10px] font-mono font-bold">
                              OPERATIONS_ADMIN
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Security Status */}
                      <td className="px-4 py-3 align-top space-y-1">
                        <div>
                          {isActive ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[2px] bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 text-[10px] font-mono font-semibold">
                              ACTIVE
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[2px] bg-red-500/10 text-red-400 border border-red-500/20 text-[10px] font-mono font-semibold">
                              DEACTIVATED
                            </span>
                          )}
                        </div>
                        {admin.must_change_password && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-mono text-amber-400 block">
                            <Clock className="h-3 w-3" /> Password Setup Pending
                          </span>
                        )}
                      </td>

                      {/* Last Sign-in */}
                      <td className="px-4 py-3 align-top font-mono text-[11px] text-ink-subtle">
                        {admin.last_login_at
                          ? new Date(admin.last_login_at).toLocaleString("en-GB", {
                              day: "2-digit",
                              month: "short",
                              year: "numeric",
                              hour: "2-digit",
                              minute: "2-digit",
                            })
                          : "Never signed in"}
                      </td>

                      {/* Actions */}
                      <td className="px-4 py-3 align-top text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(admin)}
                            className="p-1.5 text-ink-subtle hover:text-ink hover:bg-panel-1 rounded-[2px] transition-colors cursor-pointer"
                            title="Edit Administrator"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => handleToggleActive(admin)}
                            disabled={isSuper && activeSuperAdminCount <= 1 && isActive}
                            className={cn(
                              "p-1.5 rounded-[2px] transition-colors cursor-pointer",
                              isActive
                                ? "text-ink-subtle hover:text-red-400 hover:bg-panel-1 disabled:opacity-30 disabled:cursor-not-allowed"
                                : "text-emerald-400 hover:text-emerald-300 hover:bg-panel-1"
                            )}
                            title={
                              isSuper && activeSuperAdminCount <= 1 && isActive
                                ? "Cannot deactivate last active Super Admin"
                                : isActive
                                ? "Deactivate account"
                                : "Activate account"
                            }
                          >
                            <Power className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* =========================================================================
          ADD ADMINISTRATOR MODAL
          ========================================================================= */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#000000]/70 backdrop-blur-xs">
          <div className="eb-glass-strong w-full max-w-lg rounded-[2px] border border-line shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-line pb-3">
              <h2 className="text-sm font-heading font-bold text-ink flex items-center gap-2">
                <UserPlus className="h-4 w-4 text-brand" />
                <span>Add Administrator Account</span>
              </h2>
              <button
                type="button"
                onClick={() => setIsAddModalOpen(false)}
                className="text-ink-subtle hover:text-ink cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateAdmin} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-mono text-ink font-semibold">First Name *</label>
                  <input
                    type="text"
                    required
                    value={addForm.first_name}
                    onChange={(e) => setAddForm({ ...addForm, first_name: e.target.value })}
                    placeholder="e.g. Sarah"
                    className="w-full px-3 py-1.5 bg-panel-2 border border-line rounded-[2px] text-ink font-mono focus:outline-hidden focus:border-brand"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-mono text-ink font-semibold">Last Name *</label>
                  <input
                    type="text"
                    required
                    value={addForm.last_name}
                    onChange={(e) => setAddForm({ ...addForm, last_name: e.target.value })}
                    placeholder="e.g. Chen"
                    className="w-full px-3 py-1.5 bg-panel-2 border border-line rounded-[2px] text-ink font-mono focus:outline-hidden focus:border-brand"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-mono text-ink font-semibold">Corporate Email Address *</label>
                <input
                  type="email"
                  required
                  value={addForm.email}
                  onChange={(e) => setAddForm({ ...addForm, email: e.target.value })}
                  placeholder="e.g. sarah.chen@edenbounty.org"
                  className="w-full px-3 py-1.5 bg-panel-2 border border-line rounded-[2px] text-ink font-mono focus:outline-hidden focus:border-brand"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-mono text-ink font-semibold">Job Title / Designation</label>
                  <input
                    type="text"
                    value={addForm.job_title}
                    onChange={(e) => setAddForm({ ...addForm, job_title: e.target.value })}
                    placeholder="e.g. Trading Operations Manager"
                    className="w-full px-3 py-1.5 bg-panel-2 border border-line rounded-[2px] text-ink font-mono focus:outline-hidden focus:border-brand"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-mono text-ink font-semibold">Administrative Role *</label>
                  <select
                    value={addForm.role}
                    onChange={(e) => setAddForm({ ...addForm, role: e.target.value })}
                    className="w-full px-3 py-1.5 bg-panel-2 border border-line rounded-[2px] text-ink font-mono focus:outline-hidden focus:border-brand cursor-pointer"
                  >
                    <option value="OPERATIONS_ADMIN">OPERATIONS_ADMIN (Operational Desk)</option>
                    <option value="SUPER_ADMIN">SUPER_ADMIN (Full System Authority)</option>
                  </select>
                </div>
              </div>

              {/* Password Configuration */}
              <div className="p-3 bg-panel-1 border border-line rounded-[2px] space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-mono text-ink font-semibold flex items-center gap-1.5">
                    <Lock className="h-3.5 w-3.5 text-brand" />
                    <span>Temporary Password Setup</span>
                  </label>
                  <label className="flex items-center gap-1.5 text-[11px] font-mono text-ink-subtle cursor-pointer">
                    <input
                      type="checkbox"
                      checked={addForm.auto_generate}
                      onChange={(e) => setAddForm({ ...addForm, auto_generate: e.target.checked })}
                      className="rounded border-line text-brand focus:ring-brand"
                    />
                    <span>Auto-generate secure password</span>
                  </label>
                </div>

                {!addForm.auto_generate && (
                  <input
                    type="password"
                    required
                    value={addForm.custom_password}
                    onChange={(e) => setAddForm({ ...addForm, custom_password: e.target.value })}
                    placeholder="Enter custom temporary password (min 12 chars)"
                    className="w-full px-3 py-1.5 bg-panel-2 border border-line rounded-[2px] text-ink font-mono text-xs focus:outline-hidden focus:border-brand"
                  />
                )}
                <p className="text-[10px] font-mono text-ink-subtle">
                  The account holder will be strictly required to change this temporary password before accessing the administrative console.
                </p>
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-line">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-4 py-2 rounded-[2px] bg-panel-1 text-ink hover:bg-panel-2 border border-line transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isCreating}
                  className="flex items-center gap-2 px-5 py-2 rounded-[2px] bg-brand text-brand-contrast font-heading font-semibold hover:bg-brand-hover transition-colors shadow-xs disabled:opacity-50 cursor-pointer"
                >
                  {isCreating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <UserPlus className="h-3.5 w-3.5" />}
                  <span>{isCreating ? "Creating..." : "Provision Administrator"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =========================================================================
          EDIT ADMINISTRATOR MODAL
          ========================================================================= */}
      {isEditModalOpen && editingAdmin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#000000]/70 backdrop-blur-xs">
          <div className="eb-glass-strong w-full max-w-lg rounded-[2px] border border-line shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-line pb-3">
              <h2 className="text-sm font-heading font-bold text-ink flex items-center gap-2">
                <Edit2 className="h-4 w-4 text-brand" />
                <span>Edit Administrator: {editingAdmin.email}</span>
              </h2>
              <button
                type="button"
                onClick={() => setIsEditModalOpen(false)}
                className="text-ink-subtle hover:text-ink cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleUpdateAdmin} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-mono text-ink font-semibold">First Name *</label>
                  <input
                    type="text"
                    required
                    value={editForm.first_name}
                    onChange={(e) => setEditForm({ ...editForm, first_name: e.target.value })}
                    className="w-full px-3 py-1.5 bg-panel-2 border border-line rounded-[2px] text-ink font-mono focus:outline-hidden focus:border-brand"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-mono text-ink font-semibold">Last Name *</label>
                  <input
                    type="text"
                    required
                    value={editForm.last_name}
                    onChange={(e) => setEditForm({ ...editForm, last_name: e.target.value })}
                    className="w-full px-3 py-1.5 bg-panel-2 border border-line rounded-[2px] text-ink font-mono focus:outline-hidden focus:border-brand"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-mono text-ink font-semibold">Job Title</label>
                  <input
                    type="text"
                    value={editForm.job_title}
                    onChange={(e) => setEditForm({ ...editForm, job_title: e.target.value })}
                    className="w-full px-3 py-1.5 bg-panel-2 border border-line rounded-[2px] text-ink font-mono focus:outline-hidden focus:border-brand"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-mono text-ink font-semibold">Role</label>
                  <select
                    value={editForm.role}
                    onChange={(e) => setEditForm({ ...editForm, role: e.target.value })}
                    className="w-full px-3 py-1.5 bg-panel-2 border border-line rounded-[2px] text-ink font-mono focus:outline-hidden focus:border-brand cursor-pointer"
                  >
                    <option value="OPERATIONS_ADMIN">OPERATIONS_ADMIN</option>
                    <option value="SUPER_ADMIN">SUPER_ADMIN</option>
                  </select>
                </div>
              </div>

              {/* Status Toggle */}
              <div className="p-3 bg-panel-1 border border-line rounded-[2px] flex items-center justify-between">
                <div>
                  <span className="block font-heading font-semibold text-ink text-xs">Active Status</span>
                  <span className="text-[11px] text-ink-subtle">
                    Inactive administrators cannot authenticate or access operational consoles.
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={editForm.is_active}
                  onChange={(e) => setEditForm({ ...editForm, is_active: e.target.checked })}
                  className="h-4 w-4 rounded border-line text-brand focus:ring-brand cursor-pointer"
                />
              </div>

              {/* Safeguard Alert */}
              {editingAdmin.roles.includes("SUPER_ADMIN") && activeSuperAdminCount <= 1 && (
                <div className="p-2.5 bg-amber-500/10 border border-amber-500/30 rounded-[2px] flex items-center gap-2 text-[11px] text-amber-400 font-mono">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  <span>This is the only active Super Administrator. It cannot be deactivated or demoted.</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-line">
                <button
                  type="button"
                  onClick={() => setIsEditModalOpen(false)}
                  className="px-4 py-2 rounded-[2px] bg-panel-1 text-ink hover:bg-panel-2 border border-line transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isUpdating}
                  className="flex items-center gap-2 px-5 py-2 rounded-[2px] bg-brand text-brand-contrast font-heading font-semibold hover:bg-brand-hover transition-colors shadow-xs disabled:opacity-50 cursor-pointer"
                >
                  {isUpdating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Edit2 className="h-3.5 w-3.5" />}
                  <span>{isUpdating ? "Saving..." : "Save Changes"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
