"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  Users,
  ShieldAlert,
  ShieldCheck,
  XCircle,
  RefreshCw,
  Loader2,
  Search,
  X,
  Clock,
  Terminal,
} from "lucide-react";
import { useAdminAuth } from "@/context/AdminAuthContext";
import { apiListAllAdministrators } from "@/lib/admin-api";
import { AdminAssigneeSummary } from "@/types/admin";
import { cn } from "@/lib/utils";

export default function AdministratorsDirectoryPage() {
  const { user, hasRole } = useAdminAuth();
  const isSuperAdmin = hasRole("SUPER_ADMIN");

  const [admins, setAdmins] = useState<AdminAssigneeSummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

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

  const filteredAdmins = admins.filter((a) => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return true;
    return (
      a.first_name.toLowerCase().includes(q) ||
      a.last_name.toLowerCase().includes(q) ||
      a.email.toLowerCase().includes(q) ||
      (a.job_title && a.job_title.toLowerCase().includes(q)) ||
      a.roles.some((r) => r.toLowerCase().includes(q))
    );
  });

  if (!isSuperAdmin) {
    return (
      <div className="max-w-xl mx-auto py-12 text-center space-y-4">
        <ShieldAlert className="h-10 w-10 text-amber-400 mx-auto" />
        <h1 className="text-base font-heading font-bold text-ink">Access Restricted</h1>
        <p className="text-xs text-ink-muted">
          The administrator directory is restricted to authorized Super Administrators.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-heading font-bold text-ink flex items-center gap-2.5">
            <Users className="h-5 w-5 text-brand" />
            <span>Administrator Directory</span>
          </h1>
          <p className="text-xs text-ink-muted mt-1">
            Read-only directory of central operations administrators, roles, and account status.
          </p>
        </div>

        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-[2px] bg-panel-2 border border-line text-[11px] font-mono text-ink-muted self-start sm:self-auto">
          <Terminal className="h-3.5 w-3.5 text-brand shrink-0" />
          <span>Provisioning &amp; role changes are CLI-only</span>
        </div>
      </div>

      {/* Error Notification */}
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

      {/* Read-Only Administrators Directory Table */}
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
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filteredAdmins.map((admin) => {
                  const isSelf = admin.email === user?.email;
                  const isSuper = (admin.roles ?? []).includes("SUPER_ADMIN");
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
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
