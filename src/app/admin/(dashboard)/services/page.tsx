"use client";

import React, { useState, useEffect, useCallback } from "react";
import Image from "next/image";
import {
  Layers,
  Plus,
  Search,
  Upload,
  Trash2,
  Edit2,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  AlertTriangle,
  Loader2,
  ShieldAlert,
  ArrowUpDown,
  ExternalLink,
  X,
  FileText,
} from "lucide-react";
import { useAdminAuth } from "@/context/AdminAuthContext";
import {
  ServiceItem,
  ServicePayload,
  fetchAdminServices,
  createAdminService,
  updateAdminService,
  deleteAdminService,
  togglePublishService,
  uploadAdminMediaFile,
} from "@/lib/cms-api";
import { cn } from "@/lib/utils";

const CORE_DIVISION_IDS = new Set([
  "mineral-water",
  "scrap-trading",
  "construction",
  "petroleum-products",
  "furnace-oil",
  "agricultural-drones",
]);

export default function ServicesManagementPage() {
  const { csrfToken } = useAdminAuth();
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Modal / Form state
  const [isEditorOpen, setIsEditorOpen] = useState<boolean>(false);
  const [editingService, setEditingService] = useState<ServiceItem | null>(null);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [deleteTarget, setDeleteTarget] = useState<ServiceItem | null>(null);
  const [isDeleting, setIsDeleting] = useState<boolean>(false);
  const [isUploading, setIsUploading] = useState<boolean>(false);

  // Form State
  const [formData, setFormData] = useState<ServicePayload>({
    id: "",
    name: "",
    code: "",
    sector: "Commercial Service",
    accent_color: "#0284C7",
    image: "/images/divisions/mineral-water.jpg",
    description: "",
    scope_focus: "",
    highlights: [],
    capabilities: [],
    specifications: [],
    display_order: 1,
    is_active: true,
  });

  // Specification inputs for form
  const [specLabel, setSpecLabel] = useState<string>("");
  const [specValue, setSpecValue] = useState<string>("");
  const [highlightInput, setHighlightInput] = useState<string>("");
  const [capabilityInput, setCapabilityInput] = useState<string>("");

  const loadServices = useCallback(async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const data = await fetchAdminServices(csrfToken);
      setServices(data);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to load services";
      setErrorMsg(msg);
    } finally {
      setIsLoading(false);
    }
  }, [csrfToken]);

  useEffect(() => {
    let ignore = false;
    fetchAdminServices(csrfToken)
      .then((data) => {
        if (!ignore) {
          setServices(data);
        }
      })
      .catch((err: unknown) => {
        if (!ignore) {
          const msg = err instanceof Error ? err.message : "Failed to load services";
          setErrorMsg(msg);
        }
      })
      .finally(() => {
        if (!ignore) {
          setIsLoading(false);
        }
      });

    return () => {
      ignore = true;
    };
  }, [csrfToken]);

  const handleOpenAdd = () => {
    setEditingService(null);
    setFormData({
      id: "",
      name: "",
      code: `EB-DIV-0${services.length + 1}`,
      sector: "Commercial Service",
      accent_color: "#0284C7",
      image: "/images/divisions/mineral-water.jpg",
      description: "",
      scope_focus: "",
      highlights: [],
      capabilities: [],
      specifications: [],
      display_order: services.length + 1,
      is_active: true,
    });
    setSpecLabel("");
    setSpecValue("");
    setHighlightInput("");
    setCapabilityInput("");
    setIsEditorOpen(true);
  };

  const handleOpenEdit = (item: ServiceItem) => {
    setEditingService(item);
    setFormData({
      id: item.id,
      name: item.name,
      code: item.code || "",
      sector: item.sector || "Commercial Service",
      accent_color: item.accent_color || "#0284C7",
      image: item.image,
      description: item.description,
      scope_focus: item.scope_focus || "",
      highlights: item.highlights || [],
      capabilities: item.capabilities || [],
      specifications: item.specifications || [],
      display_order: item.display_order,
      is_active: item.is_active,
    });
    setSpecLabel("");
    setSpecValue("");
    setHighlightInput("");
    setCapabilityInput("");
    setIsEditorOpen(true);
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploading(true);
    setErrorMsg(null);
    try {
      const res = await uploadAdminMediaFile(file, csrfToken);
      setFormData((prev) => ({
        ...prev,
        image: res.url,
      }));
      setSuccessMsg(`Image "${res.filename}" uploaded successfully.`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Upload failed";
      setErrorMsg(msg);
    } finally {
      setIsUploading(false);
    }
  };

  const addSpecification = () => {
    if (!specLabel.trim() || !specValue.trim()) return;
    setFormData((prev) => ({
      ...prev,
      specifications: [...(prev.specifications || []), { label: specLabel.trim(), value: specValue.trim() }],
    }));
    setSpecLabel("");
    setSpecValue("");
  };

  const removeSpecification = (index: number) => {
    setFormData((prev) => ({
      ...prev,
      specifications: (prev.specifications || []).filter((_, i) => i !== index),
    }));
  };

  const addHighlight = () => {
    if (!highlightInput.trim()) return;
    setFormData((prev) => ({
      ...prev,
      highlights: [...(prev.highlights || []), highlightInput.trim()],
    }));
    setHighlightInput("");
  };

  const removeHighlight = (index: number) => {
    setFormData((prev) => ({
      ...prev,
      highlights: (prev.highlights || []).filter((_, i) => i !== index),
    }));
  };

  const addCapability = () => {
    if (!capabilityInput.trim()) return;
    setFormData((prev) => ({
      ...prev,
      capabilities: [...(prev.capabilities || []), capabilityInput.trim()],
    }));
    setCapabilityInput("");
  };

  const removeCapability = (index: number) => {
    setFormData((prev) => ({
      ...prev,
      capabilities: (prev.capabilities || []).filter((_, i) => i !== index),
    }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim()) {
      setErrorMsg("Service Name is required.");
      return;
    }

    setIsSaving(true);
    setErrorMsg(null);
    try {
      if (editingService) {
        await updateAdminService(editingService.id, formData, csrfToken);
        setSuccessMsg(`Service "${formData.name}" updated successfully.`);
      } else {
        const generatedId =
          formData.id?.trim() ||
          formData.name
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-|-$/g, "");
        await createAdminService({ ...formData, id: generatedId }, csrfToken);
        setSuccessMsg(`New service "${formData.name}" created successfully.`);
      }
      setIsEditorOpen(false);
      await loadServices();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Save failed";
      setErrorMsg(msg);
    } finally {
      setIsSaving(false);
    }
  };

  const handleTogglePublish = async (service: ServiceItem) => {
    setErrorMsg(null);
    try {
      const nextActive = !service.is_active;
      await togglePublishService(service.id, nextActive, csrfToken);
      setSuccessMsg(
        `Service "${service.name}" is now ${nextActive ? "PUBLISHED (Active)" : "UNPUBLISHED (Draft)"}.`
      );
      await loadServices();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Toggle status failed";
      setErrorMsg(msg);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    if (CORE_DIVISION_IDS.has(deleteTarget.id)) {
      setErrorMsg("Core commercial divisions are protected and cannot be deleted.");
      setDeleteTarget(null);
      return;
    }

    setIsDeleting(true);
    setErrorMsg(null);
    try {
      await deleteAdminService(deleteTarget.id, csrfToken);
      setSuccessMsg(`Deleted "${deleteTarget.name}" successfully.`);
      setDeleteTarget(null);
      await loadServices();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Delete failed";
      setErrorMsg(msg);
    } finally {
      setIsDeleting(false);
    }
  };

  const filteredServices = services.filter((s) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      s.name.toLowerCase().includes(q) ||
      (s.code && s.code.toLowerCase().includes(q)) ||
      (s.sector && s.sector.toLowerCase().includes(q)) ||
      s.description.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      {/* Top Breadcrumb & Heading */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-ink-subtle">
            <span>Management &amp; CMS</span>
            <span>/</span>
            <span className="text-brand font-semibold">Services Management</span>
          </div>
          <h1 className="text-2xl font-heading font-bold text-ink mt-1 flex items-center gap-2.5">
            <Layers className="h-6 w-6 text-brand" />
            <span>Commercial Services &amp; Divisions</span>
          </h1>
          <p className="text-xs text-ink-muted mt-1 max-w-2xl">
            Manage public wholesale services, technical specifications, capabilities, and media assets.
            Core commercial divisions are protected from accidental permanent removal.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleOpenAdd}
            className="flex items-center gap-2 px-4 py-2.5 rounded-[2px] bg-brand text-brand-contrast text-xs font-heading font-semibold hover:bg-brand-hover transition-colors shadow-xs"
          >
            <Plus className="h-4 w-4" />
            <span>Add Commercial Service</span>
          </button>
        </div>
      </div>

      {/* Notifications */}
      {errorMsg && (
        <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-[2px] flex items-center justify-between text-xs text-red-400">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button type="button" onClick={() => setErrorMsg(null)}>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
      {successMsg && (
        <div className="p-3 bg-emerald-500/10 border border-emerald-500/30 rounded-[2px] flex items-center justify-between text-xs text-emerald-400">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{successMsg}</span>
          </div>
          <button type="button" onClick={() => setSuccessMsg(null)}>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Search & Stats Bar */}
      <div className="flex items-center justify-between gap-4 p-3 eb-glass rounded-[2px]">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-ink-subtle" />
          <input
            type="text"
            placeholder="Search divisions by title, code, or description..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-3 py-1.5 text-xs bg-panel-1 border border-line rounded-[2px] text-ink focus:outline-hidden focus:border-brand"
          />
        </div>
        <div className="text-xs font-mono text-ink-subtle">
          Total Divisions: <span className="text-brand font-semibold">{services.length}</span>
        </div>
      </div>

      {/* Services Grid / Table */}
      <div className="eb-glass rounded-[2px] overflow-hidden border border-line">
        {isLoading ? (
          <div className="p-12 flex flex-col items-center justify-center gap-3 text-ink-subtle text-xs">
            <Loader2 className="h-6 w-6 animate-spin text-brand" />
            <span>Loading commercial services...</span>
          </div>
        ) : filteredServices.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <Layers className="h-8 w-8 text-ink-subtle mx-auto opacity-50" />
            <p className="text-xs text-ink-muted">No commercial services matched your search.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-panel-2 text-[10px] font-mono uppercase tracking-wider text-ink-subtle border-b border-line">
                <tr>
                  <th className="px-4 py-3">Service / Division</th>
                  <th className="px-4 py-3">Code / Sector</th>
                  <th className="px-4 py-3">Specifications</th>
                  <th className="px-4 py-3">Order</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filteredServices.map((service) => {
                  const isCore = CORE_DIVISION_IDS.has(service.id);
                  return (
                    <tr key={service.id} className="hover:bg-panel-2/50 transition-colors">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <div className="relative h-10 w-14 shrink-0 rounded-[2px] overflow-hidden border border-line bg-panel-1">
                            {service.image ? (
                              <Image
                                src={service.image}
                                alt={service.name}
                                fill
                                className="object-cover"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-ink-subtle">
                                <Layers className="h-4 w-4" />
                              </div>
                            )}
                          </div>
                          <div>
                            <div className="font-heading font-semibold text-ink flex items-center gap-2">
                              <span>{service.name}</span>
                              {isCore && (
                                <span className="inline-flex items-center px-1.5 py-0.5 rounded-[2px] text-[9px] font-mono font-medium bg-brand-soft text-brand border border-brand/30">
                                  CORE
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-ink-subtle line-clamp-1 max-w-sm">
                              {service.description}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-mono text-[11px] text-ink">{service.code || "—"}</div>
                        <div className="text-[10px] text-ink-subtle font-mono">
                          {service.sector || "Commercial"}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-mono text-[11px] text-ink-muted">
                          {service.specifications?.length || 0} specs •{" "}
                          {service.capabilities?.length || 0} capabilities
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] text-ink-muted">
                        #{service.display_order}
                      </td>
                      <td className="px-4 py-3">
                        {service.is_active ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[2px] text-[10px] font-mono bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                            <CheckCircle2 className="h-3 w-3" />
                            <span>PUBLISHED</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[2px] text-[10px] font-mono bg-amber-500/10 text-amber-400 border border-amber-500/30">
                            <Clock className="h-3 w-3" />
                            <span>DRAFT</span>
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => handleTogglePublish(service)}
                            title={service.is_active ? "Unpublish Service" : "Publish Service"}
                            className="p-1.5 text-ink-subtle hover:text-ink hover:bg-panel-1 rounded-[2px] transition-colors"
                          >
                            {service.is_active ? (
                              <EyeOff className="h-3.5 w-3.5" />
                            ) : (
                              <Eye className="h-3.5 w-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(service)}
                            title="Edit Service"
                            className="p-1.5 text-ink-subtle hover:text-brand hover:bg-panel-1 rounded-[2px] transition-colors"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                          </button>
                          {isCore ? (
                            <span
                              title="Core divisions cannot be permanently deleted"
                              className="p-1.5 text-ink-subtle/40 cursor-not-allowed"
                            >
                              <ShieldAlert className="h-3.5 w-3.5" />
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(service)}
                              title="Delete Service"
                              className="p-1.5 text-ink-subtle hover:text-red-400 hover:bg-panel-1 rounded-[2px] transition-colors"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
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

      {/* Editor Modal (Add / Edit Service) */}
      {isEditorOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#000000]/70 backdrop-blur-xs">
          <div className="eb-glass-strong w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-[2px] border border-line shadow-2xl p-6">
            <div className="flex items-center justify-between border-b border-line pb-4 mb-4">
              <h2 className="text-base font-heading font-bold text-ink flex items-center gap-2">
                <Layers className="h-4 w-4 text-brand" />
                <span>{editingService ? `Edit Service: ${editingService.name}` : "Add Commercial Service"}</span>
              </h2>
              <button
                type="button"
                onClick={() => setIsEditorOpen(false)}
                className="text-ink-subtle hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-mono uppercase text-ink-muted mb-1">
                    Service Name *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Industrial Lubricants"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    className="w-full px-3 py-2 bg-panel-1 border border-line rounded-[2px] text-ink focus:outline-hidden focus:border-brand"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-mono uppercase text-ink-muted mb-1">
                    Division Code
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. EB-DIV-07"
                    value={formData.code || ""}
                    onChange={(e) => setFormData({ ...formData, code: e.target.value })}
                    className="w-full px-3 py-2 bg-panel-1 border border-line rounded-[2px] text-ink focus:outline-hidden focus:border-brand font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-mono uppercase text-ink-muted mb-1">
                    Sector / Category
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Commercial Service or Energy"
                    value={formData.sector || ""}
                    onChange={(e) => setFormData({ ...formData, sector: e.target.value })}
                    className="w-full px-3 py-2 bg-panel-1 border border-line rounded-[2px] text-ink focus:outline-hidden focus:border-brand"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-mono uppercase text-ink-muted mb-1">
                    Accent Color Hex
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={formData.accent_color || "#0284C7"}
                      onChange={(e) => setFormData({ ...formData, accent_color: e.target.value })}
                      className="h-9 w-10 p-0 border border-line rounded-[2px] bg-transparent cursor-pointer"
                    />
                    <input
                      type="text"
                      value={formData.accent_color || "#0284C7"}
                      onChange={(e) => setFormData({ ...formData, accent_color: e.target.value })}
                      className="flex-1 px-3 py-2 bg-panel-1 border border-line rounded-[2px] text-ink focus:outline-hidden focus:border-brand font-mono"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-mono uppercase text-ink-muted mb-1">
                  Primary Overview Description *
                </label>
                <textarea
                  rows={2}
                  required
                  placeholder="Comprehensive summary of wholesale commercial capabilities..."
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  className="w-full px-3 py-2 bg-panel-1 border border-line rounded-[2px] text-ink focus:outline-hidden focus:border-brand"
                />
              </div>

              <div>
                <label className="block text-[11px] font-mono uppercase text-ink-muted mb-1">
                  Scope Focus
                </label>
                <input
                  type="text"
                  placeholder="Detailed trade execution scope and packaging dispatch focus..."
                  value={formData.scope_focus || ""}
                  onChange={(e) => setFormData({ ...formData, scope_focus: e.target.value })}
                  className="w-full px-3 py-2 bg-panel-1 border border-line rounded-[2px] text-ink focus:outline-hidden focus:border-brand"
                />
              </div>

              {/* Image Upload & Management */}
              <div className="p-3 bg-panel-1 border border-line rounded-[2px] space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-mono uppercase text-ink font-semibold">
                    Service Hero Image
                  </span>
                  {isUploading && (
                    <span className="text-xs text-brand flex items-center gap-1 font-mono">
                      <Loader2 className="h-3 w-3 animate-spin" /> Uploading image...
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-3">
                  {formData.image && (
                    <div className="relative h-12 w-16 shrink-0 rounded-[2px] overflow-hidden border border-line">
                      <Image
                        src={formData.image}
                        alt="Preview"
                        fill
                        className="object-cover"
                      />
                    </div>
                  )}
                  <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[2px] bg-brand/10 text-brand text-xs font-heading font-semibold hover:bg-brand/20 transition-colors">
                    <Upload className="h-3.5 w-3.5" />
                    <span>Upload Image</span>
                    <input
                      type="file"
                      accept=".png,.jpg,.jpeg,.webp,.svg"
                      onChange={handleImageUpload}
                      className="hidden"
                    />
                  </label>
                  <input
                    type="text"
                    placeholder="Or enter image URL (e.g. /images/...)"
                    value={formData.image}
                    onChange={(e) => setFormData({ ...formData, image: e.target.value })}
                    className="flex-1 px-3 py-1.5 text-xs bg-panel-2 border border-line rounded-[2px] text-ink focus:outline-hidden focus:border-brand font-mono"
                  />
                </div>
              </div>

              {/* Technical Specifications Builder */}
              <div className="p-3 bg-panel-1 border border-line rounded-[2px] space-y-2">
                <div className="text-[11px] font-mono uppercase text-ink font-semibold">
                  Technical Specifications
                </div>
                <div className="space-y-1.5 max-h-36 overflow-y-auto">
                  {formData.specifications?.map((spec, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between px-2.5 py-1.5 bg-panel-2 rounded-[2px] border border-line"
                    >
                      <div className="font-mono text-[11px]">
                        <span className="font-bold text-ink">{spec.label}:</span>{" "}
                        <span className="text-ink-muted">{spec.value}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeSpecification(idx)}
                        className="text-ink-subtle hover:text-red-400"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="text"
                    placeholder="Spec label (e.g. Purity standard)"
                    value={specLabel}
                    onChange={(e) => setSpecLabel(e.target.value)}
                    className="flex-1 px-2.5 py-1.5 text-xs bg-panel-2 border border-line rounded-[2px] text-ink"
                  />
                  <input
                    type="text"
                    placeholder="Value (e.g. 99.8% ASTM D4052)"
                    value={specValue}
                    onChange={(e) => setSpecValue(e.target.value)}
                    className="flex-1 px-2.5 py-1.5 text-xs bg-panel-2 border border-line rounded-[2px] text-ink"
                  />
                  <button
                    type="button"
                    onClick={addSpecification}
                    className="px-3 py-1.5 rounded-[2px] bg-brand/10 text-brand text-xs font-heading font-semibold hover:bg-brand/20"
                  >
                    Add
                  </button>
                </div>
              </div>

              {/* Status and Display Order */}
              <div className="flex items-center justify-between p-3 bg-panel-2 border border-line rounded-[2px]">
                <div className="flex items-center gap-4">
                  <div>
                    <label className="block text-[10px] font-mono uppercase text-ink-subtle mb-0.5">
                      Display Order
                    </label>
                    <input
                      type="number"
                      value={formData.display_order || 1}
                      onChange={(e) =>
                        setFormData({ ...formData, display_order: parseInt(e.target.value) || 1 })
                      }
                      className="w-20 px-2 py-1 text-xs bg-panel-1 border border-line rounded-[2px] text-ink font-mono"
                    />
                  </div>
                </div>

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formData.is_active}
                    onChange={(e) => setFormData({ ...formData, is_active: e.target.checked })}
                    className="rounded-[2px] text-brand focus:ring-brand h-4 w-4"
                  />
                  <span className="text-xs font-mono font-bold text-ink">
                    {formData.is_active ? "PUBLISHED (Active)" : "DRAFT (Hidden)"}
                  </span>
                </label>
              </div>

              {/* Actions */}
              <div className="flex items-center justify-end gap-3 pt-3 border-t border-line">
                <button
                  type="button"
                  onClick={() => setIsEditorOpen(false)}
                  className="px-4 py-2 rounded-[2px] border border-line text-xs font-heading hover:bg-panel-2"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="flex items-center gap-2 px-5 py-2 rounded-[2px] bg-brand text-brand-contrast text-xs font-heading font-semibold hover:bg-brand-hover disabled:opacity-50"
                >
                  {isSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>{editingService ? "Save Service" : "Create Service"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#000000]/70 backdrop-blur-xs">
          <div className="eb-glass-strong w-full max-w-md rounded-[2px] border border-red-500/30 shadow-2xl p-6 text-xs space-y-4">
            <div className="flex items-center gap-3 text-red-400">
              <AlertTriangle className="h-6 w-6" />
              <h3 className="text-sm font-heading font-bold text-ink">Confirm Service Deletion</h3>
            </div>
            <p className="text-ink-muted">
              Are you sure you want to permanently delete{" "}
              <strong className="text-ink">&quot;{deleteTarget.name}&quot;</strong>?
            </p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-[2px] border border-line text-xs hover:bg-panel-2"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleDelete}
                className="flex items-center gap-2 px-4 py-2 rounded-[2px] bg-red-600 text-white text-xs font-heading font-semibold hover:bg-red-700 disabled:opacity-50"
              >
                {isDeleting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>Delete Permanently</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
