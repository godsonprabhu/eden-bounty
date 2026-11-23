"use client";

import React, { useState, useEffect } from "react";
import Image from "next/image";
import {
  Building2,
  Phone,
  FileCheck2,
  Users,
  Image as ImageIcon,
  Plus,
  Trash2,
  Edit2,
  Upload,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  ExternalLink,
  Globe,
  FileText,
  X,
  User,
} from "lucide-react";
import { useAdminAuth } from "@/context/AdminAuthContext";
import {
  CompanySetting,
  DirectorItem,
  DirectorPayload,
  fetchAdminCompanyProfile,
  updateAdminCompanyProfile,
  fetchAdminDirectors,
  createAdminDirector,
  updateAdminDirector,
  deleteAdminDirector,
  uploadAdminMediaFile,
  uploadAdminCompanyProfilePdf,
  detachAdminCompanyProfilePdf,
  getAdminCompanyProfilePdfDownloadUrl,
  uploadAdminDirectorPhoto,
  detachAdminDirectorPhoto,
  getAdminDirectorPhotoUrl,
} from "@/lib/cms-api";
import { cn } from "@/lib/utils";

type ActiveTab = "profile" | "contact" | "registration" | "directors" | "media";

export default function CompanyManagementPage() {
  const { csrfToken } = useAdminAuth();
  const [activeTab, setActiveTab] = useState<ActiveTab>("profile");

  const [company, setCompany] = useState<CompanySetting | null>(null);
  const [directors, setDirectors] = useState<DirectorItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [isUploading, setIsUploading] = useState<boolean>(false);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Profile / Contact / Reg form state
  const [profileData, setProfileData] = useState<Partial<CompanySetting>>({});

  // Director Modal / Edit State
  const [isDirectorModalOpen, setIsDirectorModalOpen] = useState<boolean>(false);
  const [editingDirector, setEditingDirector] = useState<DirectorItem | null>(null);
  const [deleteDirectorTarget, setDeleteDirectorTarget] = useState<DirectorItem | null>(null);
  const [isDeletingDirector, setIsDeletingDirector] = useState<boolean>(false);
  const [selectedPhotoFile, setSelectedPhotoFile] = useState<File | null>(null);

  const [directorForm, setDirectorForm] = useState<DirectorPayload>({
    full_name: "",
    designation: "",
    category: "Executive Leadership",
    photo_url: "",
    bio: "",
    experience: "",
    linkedin_url: "",
    display_order: 1,
    is_active: true,
  });


  useEffect(() => {
    let ignore = false;
    Promise.all([
      fetchAdminCompanyProfile(csrfToken),
      fetchAdminDirectors(csrfToken),
    ])
      .then(([compData, dirData]) => {
        if (!ignore) {
          setCompany(compData);
          setProfileData(compData);
          setDirectors(dirData);
        }
      })
      .catch((err: unknown) => {
        if (!ignore) {
          const msg = err instanceof Error ? err.message : "Failed to load company information";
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

  const handleSaveCompanySettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setErrorMsg(null);
    try {
      const updated = await updateAdminCompanyProfile(profileData, csrfToken);
      setCompany(updated);
      setProfileData(updated);
      setSuccessMsg("Company information saved successfully.");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Save failed";
      setErrorMsg(msg);
    } finally {
      setIsSaving(false);
    }
  };

  const handleOpenAddDirector = () => {
    setEditingDirector(null);
    setSelectedPhotoFile(null);
    setDirectorForm({
      full_name: "",
      designation: "",
      category: "Executive Leadership",
      photo_url: "",
      bio: "",
      experience: "",
      linkedin_url: "",
      display_order: directors.length + 1,
      is_active: true,
    });
    setIsDirectorModalOpen(true);
  };

  const handleOpenEditDirector = (d: DirectorItem) => {
    setEditingDirector(d);
    setSelectedPhotoFile(null);
    setDirectorForm({
      full_name: d.full_name,
      designation: d.designation,
      category: d.category,
      photo_url: d.photo_url || "",
      bio: d.bio || "",
      experience: d.experience || "",
      linkedin_url: d.linkedin_url || "",
      display_order: d.display_order,
      is_active: d.is_active,
    });
    setIsDirectorModalOpen(true);
  };

  const handleDirectorPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (editingDirector) {
      setIsUploading(true);
      setErrorMsg(null);
      try {
        const updated = await uploadAdminDirectorPhoto(editingDirector.id, file, csrfToken);
        setEditingDirector(updated);
        setDirectorForm((prev) => ({ ...prev, photo_url: updated.photo_url || "" }));
        setSuccessMsg(`Photo "${file.name}" uploaded securely to private storage.`);
        const dirs = await fetchAdminDirectors(csrfToken);
        setDirectors(dirs);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "Upload failed";
        setErrorMsg(msg);
      } finally {
        setIsUploading(false);
      }
    } else {
      setSelectedPhotoFile(file);
      const previewUrl = URL.createObjectURL(file);
      setDirectorForm((prev) => ({ ...prev, photo_url: previewUrl }));
      setSuccessMsg(`Photo "${file.name}" selected. Save director to finalize.`);
    }
  };

  const handleDetachDirectorPhoto = async () => {
    if (editingDirector) {
      setIsUploading(true);
      setErrorMsg(null);
      try {
        const updated = await detachAdminDirectorPhoto(editingDirector.id, csrfToken);
        setEditingDirector(updated);
        setDirectorForm((prev) => ({ ...prev, photo_url: "" }));
        setSuccessMsg("Photograph removed.");
        const dirs = await fetchAdminDirectors(csrfToken);
        setDirectors(dirs);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "Failed to remove photo";
        setErrorMsg(msg);
      } finally {
        setIsUploading(false);
      }
    } else {
      setSelectedPhotoFile(null);
      setDirectorForm((prev) => ({ ...prev, photo_url: "" }));
    }
  };

  const handleSaveDirector = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!directorForm.full_name.trim() || !directorForm.designation.trim()) {
      setErrorMsg("Full name and designation are required.");
      return;
    }

    setIsSaving(true);
    setErrorMsg(null);
    try {
      if (editingDirector) {
        await updateAdminDirector(editingDirector.id, directorForm, csrfToken);
        setSuccessMsg(`Updated director "${directorForm.full_name}".`);
      } else {
        const created = await createAdminDirector(directorForm, csrfToken);
        if (selectedPhotoFile) {
          try {
            await uploadAdminDirectorPhoto(created.id, selectedPhotoFile, csrfToken);
            setSelectedPhotoFile(null);
            setSuccessMsg(`Added new director "${directorForm.full_name}" with photo.`);
          } catch (uploadErr) {
            setEditingDirector(created);
            const msg = uploadErr instanceof Error ? uploadErr.message : "Upload failed";
            setErrorMsg(
              `Director "${created.full_name}" added, but photo upload failed: ${msg}. The record is saved; click "Upload Photo" to retry.`
            );
            const dirs = await fetchAdminDirectors(csrfToken);
            setDirectors(dirs);
            return;
          }
        } else {
          setSuccessMsg(`Added new director "${directorForm.full_name}".`);
        }
      }
      setIsDirectorModalOpen(false);
      const dirs = await fetchAdminDirectors(csrfToken);
      setDirectors(dirs);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to save director";
      setErrorMsg(msg);
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteDirector = async () => {
    if (!deleteDirectorTarget) return;
    setIsDeletingDirector(true);
    setErrorMsg(null);
    try {
      await deleteAdminDirector(deleteDirectorTarget.id, csrfToken);
      setSuccessMsg(`Deleted "${deleteDirectorTarget.full_name}".`);
      setDeleteDirectorTarget(null);
      const dirs = await fetchAdminDirectors(csrfToken);
      setDirectors(dirs);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to delete director";
      setErrorMsg(msg);
    } finally {
      setIsDeletingDirector(false);
    }
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploading(true);
    setErrorMsg(null);
    try {
      const res = await uploadAdminMediaFile(file, csrfToken);
      const currentMedia = profileData.media || {};
      const updatedMedia = { ...currentMedia, logo_url: res.url };
      const updated = await updateAdminCompanyProfile({ media: updatedMedia }, csrfToken);
      setCompany(updated);
      setProfileData(updated);
      setSuccessMsg(`Logo "${res.filename}" uploaded and saved successfully.`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Logo upload failed";
      setErrorMsg(msg);
    } finally {
      setIsUploading(false);
    }
  };

  const handleProfilePdfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploading(true);
    setErrorMsg(null);
    try {
      const updated = await uploadAdminCompanyProfilePdf(file, csrfToken);
      setCompany(updated);
      setProfileData(updated);
      setSuccessMsg(`Company profile PDF "${file.name}" uploaded securely to private storage.`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Profile PDF upload failed";
      setErrorMsg(msg);
    } finally {
      setIsUploading(false);
    }
  };

  const handleDetachProfilePdf = async () => {
    setIsUploading(true);
    setErrorMsg(null);
    try {
      const updated = await detachAdminCompanyProfilePdf(csrfToken);
      setCompany(updated);
      setProfileData(updated);
      setSuccessMsg("Company profile PDF detached and removed from private storage.");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to detach profile PDF";
      setErrorMsg(msg);
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Breadcrumb & Heading */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-ink-subtle">
            <span>Management &amp; CMS</span>
            <span>/</span>
            <span className="text-brand font-semibold">Company Management</span>
          </div>
          <h1 className="text-2xl font-heading font-bold text-ink mt-1 flex items-center gap-2.5">
            <Building2 className="h-6 w-6 text-brand" />
            <span>Corporate Identity &amp; Governance</span>
          </h1>
          <p className="text-xs text-ink-muted mt-1 max-w-2xl">
            Maintain institutional company profiles, statutory registration records, official contact
            desks, board leadership, and corporate media assets.
          </p>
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

      {/* 5 Tabs Header */}
      <div className="flex items-center gap-2 border-b border-line pb-2 overflow-x-auto">
        <button
          type="button"
          onClick={() => setActiveTab("profile")}
          className={cn(
            "flex items-center gap-2 px-3 py-2 rounded-[2px] text-xs font-heading whitespace-nowrap transition-all",
            activeTab === "profile"
              ? "bg-brand text-brand-contrast font-bold shadow-xs"
              : "text-ink-muted hover:text-ink hover:bg-panel-2"
          )}
        >
          <Building2 className="h-3.5 w-3.5" />
          <span>1. Company Profile</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("contact")}
          className={cn(
            "flex items-center gap-2 px-3 py-2 rounded-[2px] text-xs font-heading whitespace-nowrap transition-all",
            activeTab === "contact"
              ? "bg-brand text-brand-contrast font-bold shadow-xs"
              : "text-ink-muted hover:text-ink hover:bg-panel-2"
          )}
        >
          <Phone className="h-3.5 w-3.5" />
          <span>2. Contact Information</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("registration")}
          className={cn(
            "flex items-center gap-2 px-3 py-2 rounded-[2px] text-xs font-heading whitespace-nowrap transition-all",
            activeTab === "registration"
              ? "bg-brand text-brand-contrast font-bold shadow-xs"
              : "text-ink-muted hover:text-ink hover:bg-panel-2"
          )}
        >
          <FileCheck2 className="h-3.5 w-3.5" />
          <span>3. Registration (SSM)</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("directors")}
          className={cn(
            "flex items-center gap-2 px-3 py-2 rounded-[2px] text-xs font-heading whitespace-nowrap transition-all",
            activeTab === "directors"
              ? "bg-brand text-brand-contrast font-bold shadow-xs"
              : "text-ink-muted hover:text-ink hover:bg-panel-2"
          )}
        >
          <Users className="h-3.5 w-3.5" />
          <span>4. Directors &amp; Leadership</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("media")}
          className={cn(
            "flex items-center gap-2 px-3 py-2 rounded-[2px] text-xs font-heading whitespace-nowrap transition-all",
            activeTab === "media"
              ? "bg-brand text-brand-contrast font-bold shadow-xs"
              : "text-ink-muted hover:text-ink hover:bg-panel-2"
          )}
        >
          <ImageIcon className="h-3.5 w-3.5" />
          <span>5. Company Media</span>
        </button>
      </div>

      {isLoading ? (
        <div className="p-12 eb-glass rounded-[2px] flex flex-col items-center justify-center gap-3 text-ink-subtle text-xs">
          <Loader2 className="h-6 w-6 animate-spin text-brand" />
          <span>Loading company records...</span>
        </div>
      ) : (
        <>
          {/* TAB 1: COMPANY PROFILE */}
          {activeTab === "profile" && (
            <form onSubmit={handleSaveCompanySettings} className="eb-glass rounded-[2px] p-6 space-y-4 text-xs border border-line">
              <div className="flex items-center justify-between border-b border-line pb-3">
                <div>
                  <h3 className="text-sm font-heading font-bold text-ink">Company Profile</h3>
                  <p className="text-[11px] text-ink-subtle">
                    Core institutional identity, mission, vision, and corporate narrative.
                  </p>
                </div>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="flex items-center gap-2 px-4 py-2 rounded-[2px] bg-brand text-brand-contrast font-heading font-semibold hover:bg-brand-hover shadow-xs disabled:opacity-50"
                >
                  {isSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>Save Profile</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-mono uppercase text-ink-muted mb-1">
                    Legal Company Name
                  </label>
                  <input
                    type="text"
                    value={profileData.legal_name || ""}
                    onChange={(e) => setProfileData({ ...profileData, legal_name: e.target.value })}
                    className="w-full px-3 py-2 bg-panel-1 border border-line rounded-[2px] text-ink focus:outline-hidden focus:border-brand font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-mono uppercase text-ink-muted mb-1">
                    Website URL
                  </label>
                  <input
                    type="text"
                    value={profileData.website || ""}
                    onChange={(e) => setProfileData({ ...profileData, website: e.target.value })}
                    className="w-full px-3 py-2 bg-panel-1 border border-line rounded-[2px] text-ink focus:outline-hidden focus:border-brand font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-mono uppercase text-ink-muted mb-1">
                  Company Description
                </label>
                <textarea
                  rows={2}
                  value={profileData.description || ""}
                  onChange={(e) => setProfileData({ ...profileData, description: e.target.value })}
                  className="w-full px-3 py-2 bg-panel-1 border border-line rounded-[2px] text-ink focus:outline-hidden focus:border-brand"
                />
              </div>

              <div>
                <label className="block text-[11px] font-mono uppercase text-ink-muted mb-1">
                  About Company
                </label>
                <textarea
                  rows={3}
                  value={profileData.about || ""}
                  onChange={(e) => setProfileData({ ...profileData, about: e.target.value })}
                  className="w-full px-3 py-2 bg-panel-1 border border-line rounded-[2px] text-ink focus:outline-hidden focus:border-brand"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-mono uppercase text-ink-muted mb-1">
                    Mission Statement
                  </label>
                  <textarea
                    rows={3}
                    value={profileData.mission || ""}
                    onChange={(e) => setProfileData({ ...profileData, mission: e.target.value })}
                    className="w-full px-3 py-2 bg-panel-1 border border-line rounded-[2px] text-ink focus:outline-hidden focus:border-brand"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-mono uppercase text-ink-muted mb-1">
                    Vision Statement
                  </label>
                  <textarea
                    rows={3}
                    value={profileData.vision || ""}
                    onChange={(e) => setProfileData({ ...profileData, vision: e.target.value })}
                    className="w-full px-3 py-2 bg-panel-1 border border-line rounded-[2px] text-ink focus:outline-hidden focus:border-brand"
                  />
                </div>
              </div>
            </form>
          )}

          {/* TAB 2: CONTACT INFORMATION */}
          {activeTab === "contact" && (
            <form onSubmit={handleSaveCompanySettings} className="eb-glass rounded-[2px] p-6 space-y-4 text-xs border border-line">
              <div className="flex items-center justify-between border-b border-line pb-3">
                <div>
                  <h3 className="text-sm font-heading font-bold text-ink">Contact Information</h3>
                  <p className="text-[11px] text-ink-subtle">
                    Registered office, physical operations desk, corporate email, and telephone.
                  </p>
                </div>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="flex items-center gap-2 px-4 py-2 rounded-[2px] bg-brand text-brand-contrast font-heading font-semibold hover:bg-brand-hover shadow-xs disabled:opacity-50"
                >
                  {isSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>Save Contacts</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-mono uppercase text-ink-muted mb-1">
                    Corporate Email
                  </label>
                  <input
                    type="email"
                    value={profileData.corporate_email || ""}
                    onChange={(e) => setProfileData({ ...profileData, corporate_email: e.target.value })}
                    className="w-full px-3 py-2 bg-panel-1 border border-line rounded-[2px] text-ink focus:outline-hidden focus:border-brand font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-mono uppercase text-ink-muted mb-1">
                    Telephone Number
                  </label>
                  <input
                    type="text"
                    value={profileData.telephone || ""}
                    onChange={(e) => setProfileData({ ...profileData, telephone: e.target.value })}
                    className="w-full px-3 py-2 bg-panel-1 border border-line rounded-[2px] text-ink focus:outline-hidden focus:border-brand font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-mono uppercase text-ink-muted mb-1">
                    Registered Address
                  </label>
                  <textarea
                    rows={3}
                    value={profileData.registered_address || ""}
                    onChange={(e) => setProfileData({ ...profileData, registered_address: e.target.value })}
                    className="w-full px-3 py-2 bg-panel-1 border border-line rounded-[2px] text-ink focus:outline-hidden focus:border-brand"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-mono uppercase text-ink-muted mb-1">
                    Office / Operational Address
                  </label>
                  <textarea
                    rows={3}
                    value={profileData.office_address || ""}
                    onChange={(e) => setProfileData({ ...profileData, office_address: e.target.value })}
                    className="w-full px-3 py-2 bg-panel-1 border border-line rounded-[2px] text-ink focus:outline-hidden focus:border-brand"
                  />
                </div>
              </div>
            </form>
          )}

          {/* TAB 3: REGISTRATION */}
          {activeTab === "registration" && (
            <form onSubmit={handleSaveCompanySettings} className="eb-glass rounded-[2px] p-6 space-y-4 text-xs border border-line">
              <div className="flex items-center justify-between border-b border-line pb-3">
                <div>
                  <h3 className="text-sm font-heading font-bold text-ink">Statutory Registration</h3>
                  <p className="text-[11px] text-ink-subtle">
                    Suruhanjaya Syarikat Malaysia (SSM) registration details and Companies Act 2016 disclosures.
                  </p>
                </div>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="flex items-center gap-2 px-4 py-2 rounded-[2px] bg-brand text-brand-contrast font-heading font-semibold hover:bg-brand-hover shadow-xs disabled:opacity-50"
                >
                  {isSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>Save Registration</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-mono uppercase text-ink-muted mb-1">
                    Legal Business Name
                  </label>
                  <input
                    type="text"
                    value={profileData.legal_name || ""}
                    onChange={(e) => setProfileData({ ...profileData, legal_name: e.target.value })}
                    className="w-full px-3 py-2 bg-panel-1 border border-line rounded-[2px] text-ink focus:outline-hidden focus:border-brand font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-mono uppercase text-ink-muted mb-1">
                    SSM Registration Number
                  </label>
                  <input
                    type="text"
                    value={profileData.registration_number || ""}
                    onChange={(e) => setProfileData({ ...profileData, registration_number: e.target.value })}
                    className="w-full px-3 py-2 bg-panel-1 border border-line rounded-[2px] text-ink focus:outline-hidden focus:border-brand font-mono font-bold"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-mono uppercase text-ink-muted mb-1">
                  Incorporation &amp; Statutory Details
                </label>
                <textarea
                  rows={4}
                  value={profileData.incorporation_details || ""}
                  onChange={(e) => setProfileData({ ...profileData, incorporation_details: e.target.value })}
                  className="w-full px-3 py-2 bg-panel-1 border border-line rounded-[2px] text-ink focus:outline-hidden focus:border-brand"
                />
              </div>
            </form>
          )}

          {/* TAB 4: DIRECTORS & LEADERSHIP */}
          {activeTab === "directors" && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-heading font-bold text-ink">Directors &amp; Leadership</h3>
                  <p className="text-[11px] text-ink-subtle">
                    Board of Directors and executive leaders with photographs, designations, and biographies.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleOpenAddDirector}
                  className="flex items-center gap-2 px-4 py-2 rounded-[2px] bg-brand text-brand-contrast text-xs font-heading font-semibold hover:bg-brand-hover shadow-xs"
                >
                  <Plus className="h-4 w-4" />
                  <span>Add Director</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {directors.map((dir) => (
                  <div
                    key={dir.id}
                    className="eb-glass rounded-[2px] p-4 border border-line flex gap-4 items-start relative hover:border-brand/40 transition-colors"
                  >
                    <div className="relative h-20 w-20 shrink-0 rounded-[2px] overflow-hidden border border-line bg-panel-1">
                      {(dir.photo_url || (dir.id && dir.photo_storage_key)) ? (
                        <Image
                          unoptimized
                          src={dir.photo_url || getAdminDirectorPhotoUrl(dir.id)}
                          alt={dir.full_name}
                          fill
                          className="object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-ink-subtle">
                          <User className="h-8 w-8" />
                        </div>
                      )}
                    </div>

                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-heading font-bold text-ink text-sm truncate">
                            {dir.full_name}
                          </div>
                          <div className="text-xs text-brand font-medium">
                            {dir.designation}
                          </div>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleOpenEditDirector(dir)}
                            className="p-1 text-ink-subtle hover:text-brand"
                            title="Edit Director"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteDirectorTarget(dir)}
                            className="p-1 text-ink-subtle hover:text-red-400"
                            title="Delete Director"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="inline-block px-1.5 py-0.5 rounded-[2px] text-[10px] font-mono bg-panel-2 border border-line text-ink-subtle">
                        {dir.category}
                      </div>

                      {dir.bio && (
                        <p className="text-[11px] text-ink-muted line-clamp-2 pt-1">{dir.bio}</p>
                      )}

                      <div className="flex items-center gap-3 pt-2 text-[10px] font-mono text-ink-subtle">
                        <span>Order #{dir.display_order}</span>
                        {dir.linkedin_url && (
                          <a
                            href={dir.linkedin_url}
                            target="_blank"
                            rel="noreferrer"
                            className="text-brand hover:underline flex items-center gap-1"
                          >
                            <Globe className="h-3 w-3" />
                            <span>LinkedIn</span>
                          </a>
                        )}
                        <span
                          className={cn(
                            "px-1.5 py-0.2 rounded-[2px]",
                            dir.is_active ? "text-emerald-400 bg-emerald-500/10" : "text-amber-400 bg-amber-500/10"
                          )}
                        >
                          {dir.is_active ? "ACTIVE" : "INACTIVE"}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 5: COMPANY MEDIA */}
          {activeTab === "media" && (
            <div className="eb-glass rounded-[2px] p-6 space-y-6 text-xs border border-line">
              <div>
                <h3 className="text-sm font-heading font-bold text-ink">Company Media Assets</h3>
                <p className="text-[11px] text-ink-subtle">
                  Official corporate brand logos, company profile brochures, and promotional PDFs.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* Logo Card */}
                <div className="p-4 bg-panel-1 border border-line rounded-[2px] space-y-3">
                  <div className="font-heading font-bold text-ink flex items-center justify-between">
                    <span>Corporate Logo</span>
                    {profileData.media?.logo_url && (
                      <span className="text-[10px] font-mono text-brand">Current: Active</span>
                    )}
                  </div>
                  <div className="h-20 bg-panel-2 border border-line rounded-[2px] flex items-center justify-center p-2 relative">
                    {profileData.media?.logo_url ? (
                      <div className="relative h-12 w-36">
                        <Image
                          src={profileData.media.logo_url}
                          alt="Logo Preview"
                          fill
                          className="object-contain"
                        />
                      </div>
                    ) : (
                      <span className="text-ink-subtle text-[11px] font-mono">No logo uploaded</span>
                    )}
                  </div>

                  <div className="flex items-center gap-3">
                    <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[2px] bg-brand/10 text-brand text-xs font-heading font-semibold hover:bg-brand/20">
                      <Upload className="h-3.5 w-3.5" />
                      <span>{profileData.media?.logo_url ? "Replace Logo" : "Upload Logo"}</span>
                      <input
                        type="file"
                        accept=".png,.webp,.jpg,.jpeg"
                        onChange={handleLogoUpload}
                        className="hidden"
                      />
                    </label>
                    <span className="text-[11px] font-mono text-ink-subtle truncate flex-1">
                      {profileData.media?.logo_url || "No logo uploaded"}
                    </span>
                  </div>
                </div>

                {/* Corporate Profile PDF Card */}
                <div className="p-4 bg-panel-1 border border-line rounded-[2px] space-y-3">
                  <div className="font-heading font-bold text-ink flex items-center justify-between">
                    <span>Corporate Profile PDF</span>
                    {profileData.media?.profile_pdf_key && (
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                        Private Storage (Secured)
                      </span>
                    )}
                  </div>
                  <div className="h-20 bg-panel-2 border border-line rounded-[2px] flex items-center justify-between p-3 text-ink-subtle">
                    <div className="flex items-center gap-2 truncate">
                      <FileText className="h-8 w-8 text-brand shrink-0" />
                      <div className="truncate">
                        <div className="font-mono text-xs text-ink truncate">
                          {profileData.media?.profile_pdf_filename || (profileData.media?.profile_pdf_key ? "company_profile.pdf" : "No PDF uploaded")}
                        </div>
                        {profileData.media?.profile_pdf_size && (
                          <div className="font-mono text-[10px] text-ink-subtle">
                            {Math.round(Number(profileData.media.profile_pdf_size) / 1024)} KB
                          </div>
                        )}
                      </div>
                    </div>
                    {profileData.media?.profile_pdf_key && (
                      <a
                        href={getAdminCompanyProfilePdfDownloadUrl()}
                        target="_blank"
                        rel="noreferrer"
                        className="text-xs font-mono text-brand hover:underline flex items-center gap-1 shrink-0 ml-2"
                      >
                        <ExternalLink className="h-3.5 w-3.5" /> View / Download
                      </a>
                    )}
                  </div>

                  <div className="flex items-center gap-3">
                    <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[2px] bg-brand/10 text-brand text-xs font-heading font-semibold hover:bg-brand/20">
                      <Upload className="h-3.5 w-3.5" />
                      <span>{profileData.media?.profile_pdf_key ? "Replace Profile PDF" : "Upload Profile PDF"}</span>
                      <input
                        type="file"
                        accept=".pdf"
                        onChange={handleProfilePdfUpload}
                        className="hidden"
                      />
                    </label>
                    {profileData.media?.profile_pdf_key && (
                      <button
                        type="button"
                        onClick={handleDetachProfilePdf}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[2px] bg-red-500/10 text-red-400 text-xs font-heading font-semibold hover:bg-red-500/20 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Detach PDF</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* Director Add/Edit Modal */}
      {isDirectorModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#000000]/70 backdrop-blur-xs">
          <div className="eb-glass-strong w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-[2px] border border-line shadow-2xl p-6">
            <div className="flex items-center justify-between border-b border-line pb-4 mb-4">
              <h2 className="text-base font-heading font-bold text-ink flex items-center gap-2">
                <Users className="h-4 w-4 text-brand" />
                <span>{editingDirector ? `Edit Director: ${editingDirector.full_name}` : "Add Director"}</span>
              </h2>
              <button
                type="button"
                onClick={() => setIsDirectorModalOpen(false)}
                className="text-ink-subtle hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveDirector} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-mono uppercase text-ink-muted mb-1">
                    Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Godson Prabhu"
                    value={directorForm.full_name}
                    onChange={(e) => setDirectorForm({ ...directorForm, full_name: e.target.value })}
                    className="w-full px-3 py-2 bg-panel-1 border border-line rounded-[2px] text-ink focus:outline-hidden focus:border-brand"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-mono uppercase text-ink-muted mb-1">
                    Designation / Title *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Managing Director & CEO"
                    value={directorForm.designation}
                    onChange={(e) => setDirectorForm({ ...directorForm, designation: e.target.value })}
                    className="w-full px-3 py-2 bg-panel-1 border border-line rounded-[2px] text-ink focus:outline-hidden focus:border-brand"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-mono uppercase text-ink-muted mb-1">
                    Category
                  </label>
                  <select
                    value={directorForm.category}
                    onChange={(e) => setDirectorForm({ ...directorForm, category: e.target.value })}
                    className="w-full px-3 py-2 bg-panel-1 border border-line rounded-[2px] text-ink focus:outline-hidden focus:border-brand"
                  >
                    <option value="Board of Directors">Board of Directors</option>
                    <option value="Executive Leadership">Executive Leadership</option>
                    <option value="Advisory Board">Advisory Board</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-mono uppercase text-ink-muted mb-1">
                    LinkedIn Profile URL
                  </label>
                  <input
                    type="text"
                    placeholder="https://www.linkedin.com/in/..."
                    value={directorForm.linkedin_url || ""}
                    onChange={(e) => setDirectorForm({ ...directorForm, linkedin_url: e.target.value })}
                    className="w-full px-3 py-2 bg-panel-1 border border-line rounded-[2px] text-ink focus:outline-hidden focus:border-brand font-mono"
                  />
                </div>
              </div>

              {/* Photo Upload & Preview */}
              <div className="p-3 bg-panel-1 border border-line rounded-[2px] space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-mono uppercase text-ink font-semibold">
                    Photograph
                  </span>
                  {isUploading && (
                    <span className="text-xs text-brand flex items-center gap-1 font-mono">
                      <Loader2 className="h-3 w-3 animate-spin" /> Uploading photo...
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-3">
                  <div className="relative h-14 w-14 shrink-0 rounded-[2px] overflow-hidden border border-line bg-panel-2">
                    {(directorForm.photo_url || (editingDirector?.id && editingDirector.photo_storage_key)) ? (
                      <Image
                        unoptimized
                        src={directorForm.photo_url || (editingDirector ? getAdminDirectorPhotoUrl(editingDirector.id) : "")}
                        alt="Photo Preview"
                        fill
                        className="object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-ink-subtle">
                        <User className="h-6 w-6" />
                      </div>
                    )}
                  </div>
                  <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[2px] bg-brand/10 text-brand text-xs font-heading font-semibold hover:bg-brand/20">
                    <Upload className="h-3.5 w-3.5" />
                    <span>{directorForm.photo_url ? "Replace Photo" : "Upload Photo"}</span>
                    <input
                      type="file"
                      accept=".png,.jpg,.jpeg,.webp"
                      onChange={handleDirectorPhotoUpload}
                      className="hidden"
                    />
                  </label>
                  {directorForm.photo_url ? (
                    <div className="flex items-center gap-2 flex-1">
                      <span className="text-[11px] font-mono text-emerald-400 truncate flex-1">
                        {editingDirector?.photo_storage_key ? "Photo attached (Secured)" : "Photo selected"}
                      </span>
                      <button
                        type="button"
                        onClick={handleDetachDirectorPhoto}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[2px] bg-red-500/10 text-red-400 text-xs font-heading hover:bg-red-500/20 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Remove</span>
                      </button>
                    </div>
                  ) : (
                    <span className="text-[11px] font-mono text-ink-subtle">No photo attached</span>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-mono uppercase text-ink-muted mb-1">
                  Biography / Profile Text
                </label>
                <textarea
                  rows={2}
                  placeholder="Professional executive bio..."
                  value={directorForm.bio || ""}
                  onChange={(e) => setDirectorForm({ ...directorForm, bio: e.target.value })}
                  className="w-full px-3 py-2 bg-panel-1 border border-line rounded-[2px] text-ink focus:outline-hidden focus:border-brand"
                />
              </div>

              <div>
                <label className="block text-[11px] font-mono uppercase text-ink-muted mb-1">
                  Experience &amp; Background
                </label>
                <textarea
                  rows={2}
                  placeholder="Prior background, trade execution experience, credentials..."
                  value={directorForm.experience || ""}
                  onChange={(e) => setDirectorForm({ ...directorForm, experience: e.target.value })}
                  className="w-full px-3 py-2 bg-panel-1 border border-line rounded-[2px] text-ink focus:outline-hidden focus:border-brand"
                />
              </div>

              <div className="flex items-center justify-between p-3 bg-panel-2 border border-line rounded-[2px]">
                <div>
                  <label className="block text-[10px] font-mono uppercase text-ink-subtle mb-0.5">
                    Display Order
                  </label>
                  <input
                    type="number"
                    value={directorForm.display_order || 1}
                    onChange={(e) =>
                      setDirectorForm({
                        ...directorForm,
                        display_order: parseInt(e.target.value) || 1,
                      })
                    }
                    className="w-20 px-2 py-1 text-xs bg-panel-1 border border-line rounded-[2px] text-ink font-mono"
                  />
                </div>

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={directorForm.is_active}
                    onChange={(e) => setDirectorForm({ ...directorForm, is_active: e.target.checked })}
                    className="rounded-[2px] text-brand focus:ring-brand h-4 w-4"
                  />
                  <span className="text-xs font-mono font-bold text-ink">
                    {directorForm.is_active ? "ACTIVE" : "INACTIVE"}
                  </span>
                </label>
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-line">
                <button
                  type="button"
                  onClick={() => setIsDirectorModalOpen(false)}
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
                  <span>{editingDirector ? "Save Director" : "Add Director"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Director Confirmation */}
      {deleteDirectorTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#000000]/70 backdrop-blur-xs">
          <div className="eb-glass-strong w-full max-w-md rounded-[2px] border border-red-500/30 shadow-2xl p-6 text-xs space-y-4">
            <div className="flex items-center gap-3 text-red-400">
              <AlertTriangle className="h-6 w-6" />
              <h3 className="text-sm font-heading font-bold text-ink">Confirm Director Removal</h3>
            </div>
            <p className="text-ink-muted">
              Are you sure you want to remove{" "}
              <strong className="text-ink">&quot;{deleteDirectorTarget.full_name}&quot;</strong> from company leadership?
            </p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setDeleteDirectorTarget(null)}
                className="px-4 py-2 rounded-[2px] border border-line text-xs hover:bg-panel-2"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeletingDirector}
                onClick={handleDeleteDirector}
                className="flex items-center gap-2 px-4 py-2 rounded-[2px] bg-red-600 text-white text-xs font-heading font-semibold hover:bg-red-700 disabled:opacity-50"
              >
                {isDeletingDirector && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>Remove Director</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
