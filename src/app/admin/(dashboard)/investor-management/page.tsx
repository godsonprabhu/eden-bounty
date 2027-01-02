"use client";

import React, { useState, useEffect, useCallback, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import {
  TrendingUp,
  Plus,
  Search,
  FileText,
  Upload,
  Trash2,
  Edit2,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  AlertTriangle,
  Loader2,
  FileSpreadsheet,
  BookOpen,
  FolderArchive,
  Megaphone,
  Presentation,
  CalendarDays,
  Coins,
  Bell,
  ExternalLink,
  X,
  MessageSquare,
  MessageCircle,
  RefreshCw,
  Users,
  ShieldCheck,
  UserCheck,
  Download,
  Lock,
  Globe,
} from "lucide-react";
import { useAdminAuth } from "@/context/AdminAuthContext";
import {
  InvestorContentItem,
  InvestorContentPayload,
  fetchAdminInvestorContent,
  createAdminInvestorContent,
  updateAdminInvestorContent,
  deleteAdminInvestorContent,
  togglePublishInvestorContent,
  uploadAdminInvestorContentDocument,
  detachAdminInvestorContentDocument,
  changeAdminInvestorContentVisibility,
  getAdminInvestorContentDownloadUrl,
  AdminInvestorCommentItem,
  fetchAdminInvestorComments,
  updateAdminInvestorCommentStatus,
  InvestorOptionItem,
  InvestorKitDocumentItem,
  InvestorKitDocumentPayload,
  InvestorDividendItem,
  InvestorDividendPayload,
  fetchAdminInvestors,
  fetchAdminInvestorKitDocuments,
  createAdminInvestorKitDocument,
  updateAdminInvestorKitDocument,
  deleteAdminInvestorKitDocument,
  togglePublishInvestorKitDocument,
  fetchAdminInvestorDividends,
  createAdminInvestorDividend,
  updateAdminInvestorDividend,
  deleteAdminInvestorDividend,
  togglePublishInvestorDividend,
  uploadAdminInvestorKitDocumentFile,
  replaceAdminInvestorKitDocumentFile,
  uploadAdminInvestorDividendDocument,
  detachAdminInvestorDividendDocument,
  getAdminKitDocumentDownloadUrl,
  getAdminDividendDocumentDownloadUrl,
} from "@/lib/cms-api";
import { cn } from "@/lib/utils";

const SECTIONS_CONFIG: Record<
  string,
  { label: string; icon: React.ComponentType<{ className?: string }>; description: string }
> = {
  "financial-highlights": {
    label: "Financial Highlights",
    icon: TrendingUp,
    description: "Executive financial indicators, quarterly revenue milestones, and capital performance metrics.",
  },
  "financial-statements": {
    label: "Financial Statements",
    icon: FileSpreadsheet,
    description: "Audited balance sheets, cash flow positions, and statements of comprehensive income.",
  },
  "annual-reports": {
    label: "Annual Reports",
    icon: BookOpen,
    description: "Statutory annual disclosure packages, corporate governance reviews, and chairman statements.",
  },
  "investor-kit": {
    label: "Investor Kit",
    icon: FolderArchive,
    description: "Investor-specific confidential packs, corporate disclosures, and annual document bundles.",
  },
  announcements: {
    label: "Announcements",
    icon: Megaphone,
    description: "Formal corporate disclosures, statutory filings, and regional market press releases.",
  },
  presentations: {
    label: "Presentations",
    icon: Presentation,
    description: "Executive investor decks, operational briefings, and cross-border trade capabilities.",
  },
  "shareholder-meetings": {
    label: "Shareholder Meetings",
    icon: Users,
    description: "Shareholder assembly minutes, executive resolutions, and formal proceedings.",
  },
  "dividend-information": {
    label: "Dividend Information",
    icon: Coins,
    description: "Investor-specific distribution records, payment logs, and verified payout statements.",
  },
  "investor-calendar": {
    label: "Investor Calendar",
    icon: CalendarDays,
    description: "Corporate schedule of earnings disclosures, shareholder assemblies, and investor conferences.",
  },
  "investor-alerts": {
    label: "Investor Alerts",
    icon: Bell,
    description: "High-priority compliance notices, statutory trade advisories, and time-sensitive dispatches.",
  },
};

function InvestorManagementContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const activeSection = searchParams?.get("section") || "financial-highlights";

  const { csrfToken } = useAdminAuth();
  const [items, setItems] = useState<InvestorContentItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Common Section Modal states
  const [isEditorOpen, setIsEditorOpen] = useState<boolean>(false);
  const [editingItem, setEditingItem] = useState<InvestorContentItem | null>(null);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [deleteTarget, setDeleteTarget] = useState<InvestorContentItem | null>(null);
  const [isDeleting, setIsDeleting] = useState<boolean>(false);
  const [isUploading, setIsUploading] = useState<boolean>(false);

  // Registered Investors Selector State (for investor-kit & dividend-information)
  const [investorList, setInvestorList] = useState<InvestorOptionItem[]>([]);
  const [selectedInvestorId, setSelectedInvestorId] = useState<string>("");
  const [investorSearch, setInvestorSearch] = useState<string>("");
  const [isLoadingInvestors, setIsLoadingInvestors] = useState<boolean>(false);

  // Modal Investor Selection & Reassignment States (for Add/Edit Modals)
  const [modalInvestorId, setModalInvestorId] = useState<string>("");
  const [modalInvestorSearch, setModalInvestorSearch] = useState<string>("");
  const [reassignmentConfirmed, setReassignmentConfirmed] = useState<boolean>(false);

  // Investor Kit States
  const [kitDocs, setKitDocs] = useState<InvestorKitDocumentItem[]>([]);
  const [isLoadingKitDocs, setIsLoadingKitDocs] = useState<boolean>(false);
  const [isKitModalOpen, setIsKitModalOpen] = useState<boolean>(false);
  const [editingKitDoc, setEditingKitDoc] = useState<InvestorKitDocumentItem | null>(null);
  const [deleteKitTarget, setDeleteKitTarget] = useState<InvestorKitDocumentItem | null>(null);
  const [selectedKitFile, setSelectedKitFile] = useState<File | null>(null);
  const [kitFileAlreadyUploaded, setKitFileAlreadyUploaded] = useState<boolean>(false);
  const [kitFormData, setKitFormData] = useState<InvestorKitDocumentPayload>({
    title: "",
    description: "",
    category: "Investor Pack",
    financial_year: new Date().getFullYear(),
    document_url: "",
    document_filename: "",
    document_size: "",
    is_published: true,
    display_order: 0,
  });

  // Dividend Information States
  const [dividends, setDividends] = useState<InvestorDividendItem[]>([]);
  const [isLoadingDividends, setIsLoadingDividends] = useState<boolean>(false);
  const [isDividendModalOpen, setIsDividendModalOpen] = useState<boolean>(false);
  const [editingDividend, setEditingDividend] = useState<InvestorDividendItem | null>(null);
  const [deleteDividendTarget, setDeleteDividendTarget] = useState<InvestorDividendItem | null>(null);
  const [selectedDividendFile, setSelectedDividendFile] = useState<File | null>(null);
  const [isDetachingDividendDoc, setIsDetachingDividendDoc] = useState<boolean>(false);
  const [dividendFormData, setDividendFormData] = useState<InvestorDividendPayload>({
    financial_year: new Date().getFullYear(),
    period: "Interim",
    dividend_rate: "0.25 MYR per share",
    gross_amount: undefined,
    net_amount: undefined,
    currency: "MYR",
    payout_policy: "Payout: Based on actuals",
    status: "Announced",
    declaration_date: "",
    record_date: "",
    payment_date: "",
    description: "",
    document_url: "",
    document_filename: "",
    document_size: "",
    is_published: true,
    display_order: 0,
  });

  // Common Form State
  const [selectedDocFile, setSelectedDocFile] = useState<File | null>(null);
  const [formData, setFormData] = useState<InvestorContentPayload>({
    section: activeSection,
    title: "",
    subtitle: "",
    category: "",
    quarter: "",
    fiscal_year: new Date().getFullYear(),
    published_date: new Date().toISOString().split("T")[0],
    effective_date: "",
    document_url: "",
    document_filename: "",
    document_size: "",
    is_private: true,
    status: "PUBLISHED",
    is_published: true,
    priority: "NORMAL",
  });

  // Load registered investors when activeSection is investor-kit or dividend-information
  const isInvestorSpecificSection =
    activeSection === "investor-kit" || activeSection === "dividend-information";

  const loadInvestors = useCallback(async () => {
    setIsLoadingInvestors(true);
    try {
      const data = await fetchAdminInvestors(investorSearch, csrfToken);
      setInvestorList(data);
      if (data.length > 0 && !selectedInvestorId) {
        setSelectedInvestorId(data[0].id);
      }
    } catch (err: unknown) {
      console.error("Failed to load registered investors:", err);
    } finally {
      setIsLoadingInvestors(false);
    }
  }, [investorSearch, csrfToken, selectedInvestorId]);

  useEffect(() => {
    let ignore = false;
    if (isInvestorSpecificSection) {
      fetchAdminInvestors(investorSearch, csrfToken)
        .then((data) => {
          if (!ignore) {
            setInvestorList(data);
            if (data.length > 0 && !selectedInvestorId) {
              setSelectedInvestorId(data[0].id);
            }
          }
        })
        .catch((err: unknown) => {
          console.error("Failed to load registered investors:", err);
        })
        .finally(() => {
          if (!ignore) {
            setIsLoadingInvestors(false);
          }
        });
    }
    return () => {
      ignore = true;
    };
  }, [isInvestorSpecificSection, investorSearch, csrfToken, selectedInvestorId]);

  // Dynamic filter for modal investor search dropdown
  const filteredModalInvestors = investorList.filter((inv) => {
    if (!modalInvestorSearch.trim()) return true;
    const term = modalInvestorSearch.toLowerCase();
    return (
      inv.full_name.toLowerCase().includes(term) ||
      inv.email.toLowerCase().includes(term) ||
      (inv.company_name && inv.company_name.toLowerCase().includes(term))
    );
  });
  const selectedModalInvestor = investorList.find((inv) => inv.id === modalInvestorId);

  // Load investor-specific Kit Documents
  const loadKitDocs = useCallback(async () => {
    if (!selectedInvestorId) return;
    setIsLoadingKitDocs(true);
    setErrorMsg(null);
    try {
      const data = await fetchAdminInvestorKitDocuments(selectedInvestorId, csrfToken);
      setKitDocs(data);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to load investor kit documents.");
    } finally {
      setIsLoadingKitDocs(false);
    }
  }, [selectedInvestorId, csrfToken]);

  useEffect(() => {
    let ignore = false;
    if (activeSection === "investor-kit" && selectedInvestorId) {
      fetchAdminInvestorKitDocuments(selectedInvestorId, csrfToken)
        .then((data) => {
          if (!ignore) {
            setKitDocs(data);
          }
        })
        .catch((err: unknown) => {
          if (!ignore) {
            setErrorMsg(err instanceof Error ? err.message : "Failed to load investor kit documents.");
          }
        })
        .finally(() => {
          if (!ignore) {
            setIsLoadingKitDocs(false);
          }
        });
    }
    return () => {
      ignore = true;
    };
  }, [activeSection, selectedInvestorId, csrfToken]);

  // Load investor-specific Dividends
  const loadDividends = useCallback(async () => {
    if (!selectedInvestorId) return;
    setIsLoadingDividends(true);
    setErrorMsg(null);
    try {
      const data = await fetchAdminInvestorDividends(selectedInvestorId, csrfToken);
      setDividends(data);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to load dividend records.");
    } finally {
      setIsLoadingDividends(false);
    }
  }, [selectedInvestorId, csrfToken]);

  useEffect(() => {
    let ignore = false;
    if (activeSection === "dividend-information" && selectedInvestorId) {
      fetchAdminInvestorDividends(selectedInvestorId, csrfToken)
        .then((data) => {
          if (!ignore) {
            setDividends(data);
          }
        })
        .catch((err: unknown) => {
          if (!ignore) {
            setErrorMsg(err instanceof Error ? err.message : "Failed to load dividend records.");
          }
        })
        .finally(() => {
          if (!ignore) {
            setIsLoadingDividends(false);
          }
        });
    }
    return () => {
      ignore = true;
    };
  }, [activeSection, selectedInvestorId, csrfToken]);

  // Load common CMS items for other 8 sections
  const loadCommonItems = useCallback(async () => {
    if (isInvestorSpecificSection) return;
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const data = await fetchAdminInvestorContent(activeSection, csrfToken);
      setItems(data);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to load investor items";
      setErrorMsg(msg);
    } finally {
      setIsLoading(false);
    }
  }, [activeSection, csrfToken, isInvestorSpecificSection]);

  useEffect(() => {
    let ignore = false;
    if (!isInvestorSpecificSection) {
      fetchAdminInvestorContent(activeSection, csrfToken)
        .then((data) => {
          if (!ignore) {
            setItems(data);
          }
        })
        .catch((err: unknown) => {
          if (!ignore) {
            const msg = err instanceof Error ? err.message : "Failed to load investor items";
            setErrorMsg(msg);
          }
        })
        .finally(() => {
          if (!ignore) {
            setIsLoading(false);
          }
        });
    }
    return () => {
      ignore = true;
    };
  }, [activeSection, csrfToken, isInvestorSpecificSection]);

  // Investor Alerts sub-tab: "dispatches" | "comments"
  const [alertTab, setAlertTab] = useState<"dispatches" | "comments">("dispatches");

  // Investor Comments state
  const [comments, setComments] = useState<AdminInvestorCommentItem[]>([]);
  const [isLoadingComments, setIsLoadingComments] = useState<boolean>(false);
  const [commentSearch, setCommentSearch] = useState<string>("");
  const [commentStatusFilter, setCommentStatusFilter] = useState<"ALL" | "NEW" | "REVIEWED" | "REPLIED">("ALL");
  const [reviewingComment, setReviewingComment] = useState<AdminInvestorCommentItem | null>(null);
  const [reviewStatus, setReviewStatus] = useState<"NEW" | "REVIEWED" | "REPLIED">("NEW");
  const [reviewAdminNotes, setReviewAdminNotes] = useState<string>("");
  const [isUpdatingComment, setIsUpdatingComment] = useState<boolean>(false);

  const loadComments = useCallback(async () => {
    setIsLoadingComments(true);
    try {
      const data = await fetchAdminInvestorComments({
        status: commentStatusFilter,
        search: commentSearch,
      });
      setComments(data);
    } catch (err: unknown) {
      console.error("Failed to load investor comments:", err);
    } finally {
      setIsLoadingComments(false);
    }
  }, [commentStatusFilter, commentSearch]);

  useEffect(() => {
    if (activeSection === "investor-alerts") {
      let active = true;
      fetchAdminInvestorComments({
        status: commentStatusFilter,
        search: commentSearch,
      })
        .then((data) => {
          if (active) {
            setComments(data);
            setIsLoadingComments(false);
          }
        })
        .catch((err) => {
          if (active) {
            console.error("Failed to load investor comments:", err);
            setIsLoadingComments(false);
          }
        });
      return () => {
        active = false;
      };
    }
  }, [activeSection, commentStatusFilter, commentSearch]);

  const handleOpenReview = (comment: AdminInvestorCommentItem) => {
    setReviewingComment(comment);
    setReviewStatus(comment.status);
    setReviewAdminNotes(comment.admin_notes || "");
  };

  const handleUpdateCommentStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewingComment) return;

    setIsUpdatingComment(true);
    setErrorMsg(null);
    try {
      const updated = await updateAdminInvestorCommentStatus(
        reviewingComment.id,
        {
          status: reviewStatus,
          admin_notes: reviewAdminNotes.trim() ? reviewAdminNotes.trim() : null,
        },
        csrfToken
      );
      setSuccessMsg("Investor comment updated successfully.");
      setComments((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      setReviewingComment(null);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to update comment status";
      setErrorMsg(msg);
    } finally {
      setIsUpdatingComment(false);
    }
  };

  // --- Handlers for Investor Kit ---
  const handleOpenAddKit = () => {
    setEditingKitDoc(null);
    setModalInvestorId(selectedInvestorId || (investorList.length > 0 ? investorList[0].id : ""));
    setModalInvestorSearch("");
    setReassignmentConfirmed(false);
    setSelectedKitFile(null);
    setKitFileAlreadyUploaded(false);
    setKitFormData({
      title: "",
      description: "",
      category: "Investor Pack",
      financial_year: new Date().getFullYear(),
      document_url: "",
      document_filename: "",
      document_size: "",
      is_published: true,
      display_order: 0,
    });
    setIsKitModalOpen(true);
  };

  const handleOpenEditKit = (doc: InvestorKitDocumentItem) => {
    setEditingKitDoc(doc);
    setSelectedKitFile(null);
    setKitFileAlreadyUploaded(false);
    setModalInvestorId(doc.investor_id || selectedInvestorId);
    setModalInvestorSearch("");
    setReassignmentConfirmed(false);
    setKitFormData({
      title: doc.title,
      description: doc.description || "",
      category: doc.category,
      financial_year: doc.financial_year || new Date().getFullYear(),
      document_url: doc.document_url || "",
      document_filename: doc.document_filename || "",
      document_size: doc.document_size || "",
      is_published: doc.is_published,
      display_order: doc.display_order,
    });
    setIsKitModalOpen(true);
  };

  const handleKitFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const isPdf = file.name.toLowerCase().endsWith(".pdf") || file.type === "application/pdf";
    if (!isPdf) {
      setErrorMsg("Only PDF documents (.pdf) are permitted for Investor Kit packages.");
      e.target.value = "";
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setErrorMsg("File size exceeds 15 MB limit.");
      e.target.value = "";
      return;
    }

    setErrorMsg(null);
    setSelectedKitFile(file);
    setKitFileAlreadyUploaded(false);
    const formattedSize =
      file.size >= 1024 * 1024
        ? `${(file.size / (1024 * 1024)).toFixed(1)} MB`
        : `${Math.round(file.size / 1024)} KB`;
    setKitFormData((prev) => ({
      ...prev,
      document_filename: file.name,
      document_size: formattedSize,
    }));
  };

  const handleClearSelectedKitFile = () => {
    setSelectedKitFile(null);
    setKitFileAlreadyUploaded(false);
    setKitFormData((prev) => ({
      ...prev,
      document_filename: editingKitDoc?.document_filename || "",
      document_size: editingKitDoc?.document_size || "",
    }));
  };

  const handleSaveKitDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalInvestorId) {
      setErrorMsg("Please select a target investor account.");
      return;
    }
    const isReassigning = editingKitDoc && editingKitDoc.investor_id !== modalInvestorId;
    if (isReassigning && !reassignmentConfirmed) {
      setErrorMsg("Please confirm reassigning this document to the selected investor.");
      return;
    }
    setIsSaving(true);
    setErrorMsg(null);
    try {
      if (editingKitDoc) {
        let currentDoc = editingKitDoc;
        // Step 1: If a new file was staged and has not yet been uploaded, replace the file
        if (selectedKitFile && !kitFileAlreadyUploaded) {
          setIsUploading(true);
          try {
            currentDoc = await replaceAdminInvestorKitDocumentFile(
              editingKitDoc.id,
              selectedKitFile,
              csrfToken
            );
            setEditingKitDoc(currentDoc);
            setKitFormData((prev) => ({
              ...prev,
              document_filename: currentDoc.document_filename,
              document_size: currentDoc.document_size,
              document_url: currentDoc.document_url,
            }));
            setKitFileAlreadyUploaded(true);
          } catch (fileErr: unknown) {
            const fileErrMsg = fileErr instanceof Error ? fileErr.message : "File replacement failed";
            setErrorMsg(`Failed to replace document file: ${fileErrMsg}`);
            return;
          } finally {
            setIsUploading(false);
          }
        }

        // Step 2: Update metadata on the preserved record ID
        const payload: InvestorKitDocumentPayload = {
          title: kitFormData.title,
          description: kitFormData.description,
          category: kitFormData.category,
          financial_year: kitFormData.financial_year,
          is_published: kitFormData.is_published,
          display_order: kitFormData.display_order,
          investor_id: modalInvestorId,
        };
        try {
          const updated = await updateAdminInvestorKitDocument(
            currentDoc.id,
            payload,
            csrfToken
          );
          setEditingKitDoc(updated);
          setSuccessMsg(
            selectedKitFile
              ? `Updated Investor Kit document and replaced PDF for "${updated.title}".`
              : `Updated Investor Kit document "${updated.title}".`
          );
          if (isReassigning) {
            setSelectedInvestorId(modalInvestorId);
          }
          setSelectedKitFile(null);
          setKitFileAlreadyUploaded(false);
          setIsKitModalOpen(false);
          await loadKitDocs();
        } catch (metaErr: unknown) {
          const metaErrMsg = metaErr instanceof Error ? metaErr.message : "Metadata update failed";
          await loadKitDocs();
          if (selectedKitFile && kitFileAlreadyUploaded) {
            setErrorMsg(
              `PDF file replacement succeeded, but metadata update failed: ${metaErrMsg}. You can retry saving the metadata.`
            );
          } else {
            setErrorMsg(`Failed to update Investor Kit document: ${metaErrMsg}`);
          }
          return;
        }
      } else {
        // Initial creation workflow
        let createdDoc: InvestorKitDocumentItem | null = null;
        if (selectedKitFile) {
          setIsUploading(true);
          try {
            createdDoc = await uploadAdminInvestorKitDocumentFile(
              modalInvestorId,
              selectedKitFile,
              {
                title: kitFormData.title,
                category: kitFormData.category,
                financial_year: kitFormData.financial_year,
              },
              csrfToken
            );
            // Immediately retain the created record and mark file as uploaded
            setEditingKitDoc(createdDoc);
            setKitFormData((prev) => ({
              ...prev,
              document_filename: createdDoc!.document_filename,
              document_size: createdDoc!.document_size,
              document_url: createdDoc!.document_url,
            }));
            setKitFileAlreadyUploaded(true);
          } catch (uploadErr: unknown) {
            const uploadErrMsg = uploadErr instanceof Error ? uploadErr.message : "Upload failed";
            setErrorMsg(`Failed to upload document: ${uploadErrMsg}`);
            return;
          } finally {
            setIsUploading(false);
          }

          // If optional metadata needs updating:
          if (
            kitFormData.description ||
            kitFormData.is_published === false ||
            kitFormData.display_order
          ) {
            try {
              const updated = await updateAdminInvestorKitDocument(
                createdDoc.id,
                {
                  description: kitFormData.description,
                  is_published: kitFormData.is_published,
                  display_order: kitFormData.display_order,
                },
                csrfToken
              );
              setEditingKitDoc(updated);
            } catch (metaErr: unknown) {
              const metaErrMsg = metaErr instanceof Error ? metaErr.message : "Metadata update failed";
              await loadKitDocs();
              setErrorMsg(
                `PDF uploaded successfully, but saving additional metadata failed: ${metaErrMsg}. The document record has been created. You can retry updating the details.`
              );
              return;
            }
          }
          setSuccessMsg(`Assigned and uploaded Investor Kit document "${createdDoc.title}".`);
          setSelectedInvestorId(modalInvestorId);
        } else {
          // Creation without file
          const created = await createAdminInvestorKitDocument(
            modalInvestorId,
            kitFormData,
            csrfToken
          );
          setSuccessMsg(`Assigned Investor Kit document "${created.title}".`);
          setSelectedInvestorId(modalInvestorId);
        }
        setSelectedKitFile(null);
        setKitFileAlreadyUploaded(false);
        setIsKitModalOpen(false);
        await loadKitDocs();
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to save Investor Kit document");
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteKitDoc = async () => {
    if (!deleteKitTarget) return;
    setIsDeleting(true);
    setErrorMsg(null);
    try {
      await deleteAdminInvestorKitDocument(deleteKitTarget.id, csrfToken);
      setSuccessMsg(`Deleted "${deleteKitTarget.title}" successfully.`);
      setDeleteKitTarget(null);
      await loadKitDocs();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to delete document");
    } finally {
      setIsDeleting(false);
    }
  };

  const handleTogglePublishKitDoc = async (doc: InvestorKitDocumentItem) => {
    setErrorMsg(null);
    try {
      const updated = await togglePublishInvestorKitDocument(doc.id, csrfToken);
      setKitDocs((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
      setSuccessMsg(`Document is now ${updated.is_published ? "PUBLISHED" : "UNPUBLISHED"}.`);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Toggle publish failed");
    }
  };

  // --- Handlers for Dividend Information ---
  const handleOpenAddDividend = () => {
    setEditingDividend(null);
    setSelectedDividendFile(null);
    setModalInvestorId(selectedInvestorId || (investorList.length > 0 ? investorList[0].id : ""));
    setModalInvestorSearch("");
    setReassignmentConfirmed(false);
    setDividendFormData({
      financial_year: new Date().getFullYear(),
      period: "Interim",
      dividend_rate: "0.25 MYR per share",
      gross_amount: undefined,
      net_amount: undefined,
      currency: "MYR",
      payout_policy: "Payout: Based on actuals",
      status: "Announced",
      declaration_date: "",
      record_date: "",
      payment_date: "",
      description: "",
      document_url: "",
      document_filename: "",
      document_size: "",
      is_published: true,
      display_order: 0,
    });
    setIsDividendModalOpen(true);
  };

  const handleOpenEditDividend = (div: InvestorDividendItem) => {
    setEditingDividend(div);
    setSelectedDividendFile(null);
    setModalInvestorId(div.investor_id || selectedInvestorId);
    setModalInvestorSearch("");
    setReassignmentConfirmed(false);
    setDividendFormData({
      financial_year: div.financial_year,
      period: div.period,
      dividend_rate: div.dividend_rate || "",
      gross_amount: div.gross_amount || undefined,
      net_amount: div.net_amount || undefined,
      currency: div.currency,
      payout_policy: "Payout: Based on actuals",
      status: div.status,
      declaration_date: div.declaration_date ? div.declaration_date.split("T")[0] : "",
      record_date: div.record_date ? div.record_date.split("T")[0] : "",
      payment_date: div.payment_date ? div.payment_date.split("T")[0] : "",
      description: div.description || "",
      document_url: div.document_url || "",
      document_filename: div.document_filename || "",
      document_size: div.document_size || "",
      is_published: div.is_published,
      display_order: div.display_order,
    });
    setIsDividendModalOpen(true);
  };

  const handleDividendFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const isPdf = file.name.toLowerCase().endsWith(".pdf") || file.type === "application/pdf";
    if (!isPdf) {
      setErrorMsg("Only PDF documents (.pdf) are permitted for Dividend vouchers.");
      e.target.value = "";
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setErrorMsg("File size exceeds 15 MB limit.");
      e.target.value = "";
      return;
    }

    setErrorMsg(null);
    setSelectedDividendFile(file);
    const formattedSize =
      file.size >= 1024 * 1024
        ? `${(file.size / (1024 * 1024)).toFixed(1)} MB`
        : `${Math.round(file.size / 1024)} KB`;
    setDividendFormData((prev) => ({
      ...prev,
      document_filename: file.name,
      document_size: formattedSize,
    }));
  };

  const handleClearSelectedDividendFile = () => {
    setSelectedDividendFile(null);
    setDividendFormData((prev) => ({
      ...prev,
      document_filename: editingDividend?.document_filename || "",
      document_size: editingDividend?.document_size || "",
    }));
  };

  const handleDetachDividendDoc = async () => {
    if (!editingDividend) return;
    if (
      !confirm(
        "Are you sure you want to detach the supporting document from this dividend record? Financial fields will remain intact."
      )
    ) {
      return;
    }
    setIsDetachingDividendDoc(true);
    setErrorMsg(null);
    try {
      const updated = await detachAdminInvestorDividendDocument(editingDividend.id, csrfToken);
      setEditingDividend(updated);
      setSelectedDividendFile(null);
      setDividendFormData((prev) => ({
        ...prev,
        document_url: "",
        document_filename: "",
        document_size: "",
      }));
      setSuccessMsg(
        `Supporting document detached from FY ${updated.financial_year} record. Financial details preserved.`
      );
      await loadDividends();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to detach document");
    } finally {
      setIsDetachingDividendDoc(false);
    }
  };

  const handleRetryDividendUpload = async () => {
    if (!editingDividend || !selectedDividendFile) return;
    setIsUploading(true);
    setErrorMsg(null);
    try {
      const updated = await uploadAdminInvestorDividendDocument(
        editingDividend.id,
        selectedDividendFile,
        csrfToken
      );
      setSelectedDividendFile(null);
      setEditingDividend(updated);
      setDividendFormData((prev) => ({
        ...prev,
        document_url: updated.document_url,
        document_filename: updated.document_filename,
        document_size: updated.document_size,
      }));
      setSuccessMsg(`Document uploaded successfully for FY ${updated.financial_year}.`);
      setIsDividendModalOpen(false);
      await loadDividends();
    } catch (uploadErr: unknown) {
      const uploadErrMsg = uploadErr instanceof Error ? uploadErr.message : "Upload failed";
      setErrorMsg(`Document upload failed: ${uploadErrMsg}. Please retry.`);
    } finally {
      setIsUploading(false);
    }
  };

  const handleSaveDividend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalInvestorId) {
      setErrorMsg("Please select a target investor account.");
      return;
    }
    const isReassigning = editingDividend && editingDividend.investor_id !== modalInvestorId;
    if (isReassigning && !reassignmentConfirmed) {
      setErrorMsg("Please confirm ownership reassignment before saving.");
      return;
    }
    setIsSaving(true);
    setErrorMsg(null);
    try {
      const payload: InvestorDividendPayload = {
        ...dividendFormData,
        investor_id: modalInvestorId,
        payout_policy: "Payout: Based on actuals", // strictly enforce approved wording
        declaration_date: dividendFormData.declaration_date
          ? `${dividendFormData.declaration_date}T00:00:00Z`
          : undefined,
        record_date: dividendFormData.record_date
          ? `${dividendFormData.record_date}T00:00:00Z`
          : undefined,
        payment_date: dividendFormData.payment_date
          ? `${dividendFormData.payment_date}T00:00:00Z`
          : undefined,
      };

      // Step 1: Save financial record first
      let savedRecord: InvestorDividendItem;
      if (editingDividend) {
        savedRecord = await updateAdminInvestorDividend(editingDividend.id, payload, csrfToken);
        if (isReassigning) {
          setSelectedInvestorId(modalInvestorId);
        }
      } else {
        savedRecord = await createAdminInvestorDividend(modalInvestorId, payload, csrfToken);
        setSelectedInvestorId(modalInvestorId);
      }

      // Step 2: Upload staged PDF if present
      if (selectedDividendFile) {
        setIsUploading(true);
        try {
          savedRecord = await uploadAdminInvestorDividendDocument(
            savedRecord.id,
            selectedDividendFile,
            csrfToken
          );
          setSelectedDividendFile(null);
          setSuccessMsg(
            editingDividend
              ? `Updated dividend record and document for FY ${savedRecord.financial_year} (${savedRecord.period}).`
              : `Created dividend record and attached document for FY ${savedRecord.financial_year} (${savedRecord.period}).`
          );
          setIsDividendModalOpen(false);
        } catch (uploadErr: unknown) {
          const uploadErrMsg = uploadErr instanceof Error ? uploadErr.message : "Document upload failed";
          setErrorMsg(
            `Financial record saved, but document upload failed: ${uploadErrMsg}. You can retry uploading the document.`
          );
          // Retain the saved financial record in editingDividend for retry
          setEditingDividend(savedRecord);
          await loadDividends();
          return;
        } finally {
          setIsUploading(false);
        }
      } else {
        setSuccessMsg(
          editingDividend
            ? `Updated dividend record for FY ${savedRecord.financial_year} (${savedRecord.period}).`
            : `Created dividend record for FY ${savedRecord.financial_year} (${savedRecord.period}).`
        );
        setIsDividendModalOpen(false);
      }

      await loadDividends();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to save dividend record");
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteDividend = async () => {
    if (!deleteDividendTarget) return;
    setIsDeleting(true);
    setErrorMsg(null);
    try {
      await deleteAdminInvestorDividend(deleteDividendTarget.id, csrfToken);
      setSuccessMsg(`Deleted dividend record for FY ${deleteDividendTarget.financial_year}.`);
      setDeleteDividendTarget(null);
      await loadDividends();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to delete dividend record");
    } finally {
      setIsDeleting(false);
    }
  };

  const handleTogglePublishDividend = async (div: InvestorDividendItem) => {
    setErrorMsg(null);
    try {
      const updated = await togglePublishInvestorDividend(div.id, csrfToken);
      setDividends((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
      setSuccessMsg(`Record is now ${updated.is_published ? "PUBLISHED" : "UNPUBLISHED"}.`);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Toggle publish failed");
    }
  };

  // --- Handlers for Common Sections ---
  const handleOpenAdd = () => {
    if (activeSection === "investor-kit") {
      handleOpenAddKit();
      return;
    }
    if (activeSection === "dividend-information") {
      handleOpenAddDividend();
      return;
    }
    setEditingItem(null);
    setSelectedDocFile(null);
    setFormData({
      section: activeSection,
      title: "",
      subtitle: "",
      category: "",
      quarter: "",
      fiscal_year: new Date().getFullYear(),
      published_date: new Date().toISOString().split("T")[0],
      effective_date: "",
      document_url: "",
      document_filename: "",
      document_size: "",
      is_private: true,
      status: "PUBLISHED",
      is_published: true,
      priority: "NORMAL",
    });
    setIsEditorOpen(true);
  };

  const handleOpenEdit = (item: InvestorContentItem) => {
    setEditingItem(item);
    setSelectedDocFile(null);
    setFormData({
      section: item.section,
      title: item.title,
      subtitle: item.subtitle || "",
      category: item.category || "",
      quarter: item.quarter || "",
      fiscal_year: item.financial_year || new Date().getFullYear(),
      published_date: item.published_date || new Date().toISOString().split("T")[0],
      effective_date: item.effective_date || "",
      document_url: item.document_url || "",
      document_filename: item.document_filename || "",
      document_size: item.document_size || "",
      is_private: item.is_private ?? true,
      status: item.status,
      is_published: item.is_published,
      priority: item.priority || "NORMAL",
    });
    setIsEditorOpen(true);
  };

  const handleFileUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    _type: "common" | "kit" | "dividend" = "common"
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (editingItem) {
      setIsUploading(true);
      setErrorMsg(null);
      try {
        const updated = await uploadAdminInvestorContentDocument(editingItem.id, file, {
          csrfToken,
          isPrivate: formData.is_private ?? true,
        });
        setEditingItem(updated);
        setFormData((prev) => ({
          ...prev,
          document_url: updated.document_url,
          document_filename: updated.document_filename,
          document_size: updated.document_size,
          is_private: updated.is_private,
        }));
        setSuccessMsg(
          `Document "${file.name}" uploaded successfully (${updated.is_private ? "Private" : "Public"}).`
        );
        await loadCommonItems();
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "Upload failed";
        setErrorMsg(msg);
      } finally {
        setIsUploading(false);
      }
    } else {
      setSelectedDocFile(file);
      setFormData((prev) => ({
        ...prev,
        document_filename: file.name,
        document_size: `${Math.round(file.size / 1024)} KB`,
      }));
      setSuccessMsg(`File "${file.name}" selected. Save item to upload.`);
    }
  };

  const handleDetachDocument = async () => {
    if (editingItem) {
      setIsUploading(true);
      setErrorMsg(null);
      try {
        const updated = await detachAdminInvestorContentDocument(editingItem.id, csrfToken);
        setEditingItem(updated);
        setFormData((prev) => ({
          ...prev,
          document_url: null,
          document_filename: null,
          document_size: null,
        }));
        setSuccessMsg("Document detached successfully.");
        await loadCommonItems();
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "Failed to detach document";
        setErrorMsg(msg);
      } finally {
        setIsUploading(false);
      }
    } else {
      setSelectedDocFile(null);
      setFormData((prev) => ({
        ...prev,
        document_url: null,
        document_filename: null,
        document_size: null,
      }));
    }
  };

  const handleChangeVisibility = async () => {
    const targetIsPrivate = !(formData.is_private ?? true);
    if (editingItem && (editingItem.has_document || editingItem.document_filename || editingItem.document_url)) {
      setIsUploading(true);
      setErrorMsg(null);
      try {
        const updated = await changeAdminInvestorContentVisibility(editingItem.id, targetIsPrivate, csrfToken);
        setEditingItem(updated);
        setFormData((prev) => ({
          ...prev,
          is_private: updated.is_private,
          document_url: updated.document_url,
        }));
        setSuccessMsg(`Document visibility changed to ${updated.is_private ? "Private" : "Public"}.`);
        await loadCommonItems();
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "Failed to change visibility";
        setErrorMsg(msg);
      } finally {
        setIsUploading(false);
      }
    } else {
      setFormData((prev) => ({ ...prev, is_private: targetIsPrivate }));
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setErrorMsg(null);
    try {
      if (editingItem) {
        await updateAdminInvestorContent(editingItem.id, formData, csrfToken);
        setSuccessMsg(`Updated "${formData.title}" successfully.`);
        setIsEditorOpen(false);
        await loadCommonItems();
      } else {
        const created = await createAdminInvestorContent(formData, csrfToken);
        if (selectedDocFile) {
          try {
            await uploadAdminInvestorContentDocument(created.id, selectedDocFile, {
              csrfToken,
              isPrivate: formData.is_private ?? true,
            });
            setSelectedDocFile(null);
            setSuccessMsg(`Created "${formData.title}" with document successfully.`);
            setIsEditorOpen(false);
            await loadCommonItems();
          } catch (uploadErr) {
            setEditingItem(created);
            const msg = uploadErr instanceof Error ? uploadErr.message : "Upload failed";
            setErrorMsg(
              `Item "${created.title}" created successfully, but document upload failed: ${msg}. The record is saved; click "Choose File" to retry.`
            );
            await loadCommonItems();
            return;
          }
        } else {
          setSuccessMsg(`Created "${formData.title}" successfully.`);
          setIsEditorOpen(false);
          await loadCommonItems();
        }
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Save failed";
      setErrorMsg(msg);
    } finally {
      setIsSaving(false);
    }
  };

  const handleTogglePublish = async (item: InvestorContentItem) => {
    setErrorMsg(null);
    try {
      await togglePublishInvestorContent(item.id, !item.is_published, csrfToken);
      setSuccessMsg(`Updated publication state for "${item.title}".`);
      await loadCommonItems();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Toggle publish failed";
      setErrorMsg(msg);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    setErrorMsg(null);
    try {
      await deleteAdminInvestorContent(deleteTarget.id, csrfToken);
      setSuccessMsg(`Deleted "${deleteTarget.title}" successfully.`);
      setDeleteTarget(null);
      await loadCommonItems();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Delete failed";
      setErrorMsg(msg);
    } finally {
      setIsDeleting(false);
    }
  };

  const currentConfig = SECTIONS_CONFIG[activeSection] || SECTIONS_CONFIG["financial-highlights"];
  const SectionIcon = currentConfig.icon;

  const filteredItems = items.filter((item) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      item.title.toLowerCase().includes(q) ||
      (item.subtitle && item.subtitle.toLowerCase().includes(q)) ||
      (item.category && item.category.toLowerCase().includes(q))
    );
  });

  const filteredComments = comments.filter((c) => {
    if (commentStatusFilter !== "ALL" && c.status !== commentStatusFilter) return false;
    if (!commentSearch.trim()) return true;
    const term = commentSearch.toLowerCase();
    return (
      c.subject.toLowerCase().includes(term) ||
      c.comment.toLowerCase().includes(term) ||
      c.investor_email.toLowerCase().includes(term) ||
      c.investor_name.toLowerCase().includes(term)
    );
  });

  const selectedInvestor = investorList.find((inv) => inv.id === selectedInvestorId);

  return (
    <div className="space-y-6">
      {/* Top Breadcrumb & Heading */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-ink-subtle">
            <span>Management &amp; CMS</span>
            <span>/</span>
            <span className="text-brand font-semibold">Investor Management</span>
          </div>
          <h1 className="text-2xl font-heading font-bold text-ink mt-1 flex items-center gap-2.5">
            <SectionIcon className="h-6 w-6 text-brand" />
            <span>{currentConfig.label}</span>
          </h1>
          <p className="text-xs text-ink-muted mt-1 max-w-2xl">{currentConfig.description}</p>
        </div>

        <div className="flex items-center gap-3">
          {activeSection === "investor-alerts" && alertTab === "comments" ? (
            <button
              type="button"
              onClick={loadComments}
              disabled={isLoadingComments}
              className="flex items-center gap-2 px-4 py-2.5 rounded-[2px] bg-panel-2 border border-line text-ink text-xs font-heading font-semibold hover:bg-panel-1 transition-colors shadow-xs"
            >
              <RefreshCw className={cn("h-4 w-4", isLoadingComments && "animate-spin")} />
              <span>Refresh Comments</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleOpenAdd}
              className="flex items-center gap-2 px-4 py-2.5 rounded-[2px] bg-brand text-brand-contrast text-xs font-heading font-semibold hover:bg-brand-hover transition-colors shadow-xs cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>
                {activeSection === "investor-kit"
                  ? "Add Kit Document"
                  : activeSection === "dividend-information"
                  ? "Add Dividend Record"
                  : "Add New Content"}
              </span>
            </button>
          )}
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

      {/* Horizontal Subsection Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-2 border-b border-line [scrollbar-width:thin]">
        {Object.entries(SECTIONS_CONFIG).map(([slug, cfg]) => {
          const isActive = activeSection === slug;
          const TabIcon = cfg.icon;
          return (
            <button
              key={slug}
              type="button"
              onClick={() => router.push(`/admin/investor-management?section=${slug}`)}
              className={cn(
                "flex items-center gap-2 px-3 py-2 rounded-[2px] text-xs font-heading whitespace-nowrap transition-all cursor-pointer",
                isActive
                  ? "bg-brand text-brand-contrast font-bold shadow-xs"
                  : "text-ink-muted hover:text-ink hover:bg-panel-2 border border-transparent"
              )}
            >
              <TabIcon className="h-3.5 w-3.5" />
              <span>{cfg.label}</span>
              {(slug === "investor-kit" || slug === "dividend-information") && (
                <span className="ml-1 px-1 py-0.2 rounded text-[9px] font-mono bg-amber-500/20 text-amber-300 font-semibold uppercase">
                  Per-Investor
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* =========================================================================
          SECTION SPECIFIC CONTENT:
          1. Investor Kit (Investor-Specific)
          2. Dividend Information (Investor-Specific)
          3. Investor Alerts (Common + Comments)
          4. Remaining 7 Common Categories
          ========================================================================= */}

      {isInvestorSpecificSection ? (
        <div className="space-y-6">
          {/* Prominent Investor Selector Bar */}
          <div className="p-4 eb-glass rounded-[2px] border border-line bg-panel-2/60 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded-[2px] bg-brand/10 text-brand">
                  <UserCheck className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-xs font-heading font-semibold text-ink uppercase tracking-wider">
                    Target Investor Assignment Selector
                  </h3>
                  <p className="text-[11px] text-ink-subtle">
                    {activeSection === "investor-kit"
                      ? "Select an investor to view and manage their private Investor Kit documents."
                      : "Select an investor to view and manage their authorized dividend distribution records."}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-[11px] font-mono text-ink-subtle">Registered Investors:</span>
                <span className="font-mono text-xs font-bold text-brand bg-brand/10 px-2 py-0.5 rounded-[2px]">
                  {investorList.length}
                </span>
              </div>
            </div>

            {/* Investor Dropdown & Search */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
              <div className="md:col-span-8">
                <select
                  value={selectedInvestorId}
                  onChange={(e) => setSelectedInvestorId(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-panel border border-line rounded-[2px] text-ink font-heading focus:outline-hidden focus:border-brand cursor-pointer"
                >
                  {investorList.length === 0 ? (
                    <option value="">No registered investors found</option>
                  ) : (
                    investorList.map((inv) => (
                      <option key={inv.id} value={inv.id}>
                        {inv.full_name} ({inv.email}) {inv.company_name ? `— ${inv.company_name}` : ""}
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div className="md:col-span-4 flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3 w-3 text-ink-subtle" />
                  <input
                    type="text"
                    placeholder="Search investors..."
                    value={investorSearch}
                    onChange={(e) => setInvestorSearch(e.target.value)}
                    className="w-full pl-8 pr-3 py-1.5 text-xs bg-panel border border-line rounded-[2px] text-ink focus:outline-hidden focus:border-brand"
                  />
                </div>
                <button
                  type="button"
                  onClick={loadInvestors}
                  disabled={isLoadingInvestors}
                  title="Refresh investor list"
                  className="p-2 rounded-[2px] bg-panel border border-line text-ink-muted hover:text-ink transition-colors cursor-pointer"
                >
                  <RefreshCw className={cn("h-3.5 w-3.5", isLoadingInvestors && "animate-spin")} />
                </button>
              </div>
            </div>

            {/* Active Investor Badge Indicator */}
            {selectedInvestor && (
              <div className="pt-2 border-t border-line/60 flex flex-wrap items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[11px] text-ink-subtle">Active Target:</span>
                  <span className="font-heading font-bold text-ink">{selectedInvestor.full_name}</span>
                  <span className="font-mono text-[11px] text-ink-muted">({selectedInvestor.email})</span>
                  {selectedInvestor.company_name && (
                    <span className="text-[11px] text-ink-subtle font-heading">
                      · {selectedInvestor.company_name}
                    </span>
                  )}
                </div>
                <div className="inline-flex items-center gap-1.5 font-mono text-[10px] text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded-[2px]">
                  <ShieldCheck className="h-3 w-3 text-emerald-400" />
                  <span>Isolated Stakeholder Account</span>
                </div>
              </div>
            )}
          </div>

          {/* 1. Investor Kit Content Table */}
          {activeSection === "investor-kit" && (
            <div className="eb-glass rounded-[2px] overflow-hidden border border-line">
              {isLoadingKitDocs ? (
                <div className="p-12 flex flex-col items-center justify-center gap-3 text-ink-subtle text-xs">
                  <Loader2 className="h-6 w-6 animate-spin text-brand" />
                  <span>Loading Investor Kit documents for {selectedInvestor?.full_name}...</span>
                </div>
              ) : kitDocs.length === 0 ? (
                <div className="p-12 text-center space-y-3">
                  <FolderArchive className="h-8 w-8 text-ink-subtle mx-auto opacity-50" />
                  <p className="text-xs text-ink-muted">
                    No Investor Kit documents assigned yet for {selectedInvestor?.full_name || "this investor"}.
                  </p>
                  <button
                    type="button"
                    onClick={handleOpenAddKit}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[2px] bg-brand text-brand-contrast text-xs font-heading font-semibold hover:bg-brand-hover transition-colors cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Upload First Document</span>
                  </button>
                </div>
              ) : (
                <div className="overflow-x-auto [scrollbar-width:thin]">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-panel-2 text-[10px] font-mono uppercase tracking-wider text-ink-subtle border-b border-line">
                      <tr>
                        <th className="px-4 py-3">Document Title &amp; Category</th>
                        <th className="px-4 py-3">Financial Year</th>
                        <th className="px-4 py-3">File Attachment</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {kitDocs.map((doc) => (
                        <tr key={doc.id} className="hover:bg-panel-2/50 transition-colors">
                          <td className="px-4 py-3 align-top max-w-sm">
                            <div className="font-heading font-semibold text-ink text-sm">{doc.title}</div>
                            {doc.description && (
                              <p className="text-[11px] text-ink-subtle line-clamp-2 mt-0.5">
                                {doc.description}
                              </p>
                            )}
                            <div className="mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[2px] bg-panel border border-line text-[10px] font-mono text-ink-muted">
                              <span>{doc.category}</span>
                            </div>
                          </td>
                          <td className="px-4 py-3 align-top font-mono text-ink font-semibold">
                            {doc.financial_year ? `FY ${doc.financial_year}` : "General"}
                          </td>
                          <td className="px-4 py-3 align-top">
                            {doc.document_url ? (
                              <a
                                href={getAdminKitDocumentDownloadUrl(doc.id)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 text-xs text-brand hover:underline font-heading font-medium"
                              >
                                <FileText className="h-3.5 w-3.5" />
                                <span className="truncate max-w-[180px]">
                                  {doc.document_filename || "View PDF"}
                                </span>
                                {doc.document_size && (
                                  <span className="text-[10px] font-mono text-ink-subtle">
                                    ({doc.document_size})
                                  </span>
                                )}
                              </a>
                            ) : (
                              <span className="text-ink-subtle italic text-[11px]">No file attached</span>
                            )}
                          </td>
                          <td className="px-4 py-3 align-top">
                            <button
                              type="button"
                              onClick={() => handleTogglePublishKitDoc(doc)}
                              className={cn(
                                "inline-flex items-center gap-1 px-2 py-0.5 rounded-[2px] text-[10px] font-mono font-bold uppercase tracking-wider transition-colors cursor-pointer",
                                doc.is_published
                                  ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 hover:bg-emerald-500/25"
                                  : "bg-panel-1 text-ink-subtle border border-line hover:text-ink"
                              )}
                            >
                              {doc.is_published ? (
                                <>
                                  <Eye className="h-3 w-3" />
                                  <span>PUBLISHED</span>
                                </>
                              ) : (
                                <>
                                  <EyeOff className="h-3 w-3" />
                                  <span>DRAFT</span>
                                </>
                              )}
                            </button>
                          </td>
                          <td className="px-4 py-3 align-top text-right whitespace-nowrap">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleOpenEditKit(doc)}
                                className="p-1.5 text-ink-subtle hover:text-ink hover:bg-panel-1 rounded-[2px] transition-colors cursor-pointer"
                                title="Edit document metadata"
                              >
                                <Edit2 className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteKitTarget(doc)}
                                className="p-1.5 text-ink-subtle hover:text-red-400 hover:bg-panel-1 rounded-[2px] transition-colors cursor-pointer"
                                title="Remove document"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* 2. Dividend Information Content Table */}
          {activeSection === "dividend-information" && (
            <div className="eb-glass rounded-[2px] overflow-hidden border border-line">
              {isLoadingDividends ? (
                <div className="p-12 flex flex-col items-center justify-center gap-3 text-ink-subtle text-xs">
                  <Loader2 className="h-6 w-6 animate-spin text-brand" />
                  <span>Loading dividend records for {selectedInvestor?.full_name}...</span>
                </div>
              ) : dividends.length === 0 ? (
                <div className="p-12 text-center space-y-3">
                  <Coins className="h-8 w-8 text-ink-subtle mx-auto opacity-50" />
                  <p className="text-xs text-ink-muted">
                    No dividend distribution records registered for {selectedInvestor?.full_name || "this investor"}.
                  </p>
                  <button
                    type="button"
                    onClick={handleOpenAddDividend}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[2px] bg-brand text-brand-contrast text-xs font-heading font-semibold hover:bg-brand-hover transition-colors cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add First Dividend Record</span>
                  </button>
                </div>
              ) : (
                <div className="overflow-x-auto [scrollbar-width:thin]">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-panel-2 text-[10px] font-mono uppercase tracking-wider text-ink-subtle border-b border-line">
                      <tr>
                        <th className="px-4 py-3">Financial Year &amp; Period</th>
                        <th className="px-4 py-3">Entitlement / Rate</th>
                        <th className="px-4 py-3">Payout Policy</th>
                        <th className="px-4 py-3">Payment Date</th>
                        <th className="px-4 py-3">Record Date</th>
                        <th className="px-4 py-3">Supporting Notice</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {dividends.map((div) => (
                        <tr key={div.id} className="hover:bg-panel-2/50 transition-colors">
                          <td className="px-4 py-3 align-top">
                            <div className="font-heading font-semibold text-ink text-sm">
                              FY {div.financial_year} · {div.period}
                            </div>
                            {div.description && (
                              <p className="text-[11px] text-ink-subtle line-clamp-1 mt-0.5">
                                {div.description}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3 align-top font-mono font-bold text-ink">
                            {div.dividend_rate ||
                              (div.gross_amount ? `${div.gross_amount} ${div.currency}` : "—")}
                          </td>
                          <td className="px-4 py-3 align-top">
                            <span className="font-semibold text-emerald-400 font-mono text-[11px]">
                              {div.payout_policy}
                            </span>
                          </td>
                          <td className="px-4 py-3 align-top font-mono text-ink">
                            {div.payment_date ? div.payment_date.split("T")[0] : "—"}
                          </td>
                          <td className="px-4 py-3 align-top font-mono text-ink-subtle">
                            {div.record_date ? div.record_date.split("T")[0] : "—"}
                          </td>
                          <td className="px-4 py-3 align-top">
                            {div.document_url ? (
                              <a
                                href={getAdminDividendDocumentDownloadUrl(div.id)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-xs text-brand hover:underline font-medium"
                              >
                                <FileText className="h-3.5 w-3.5" />
                                <span>{div.document_filename || "PDF Notice"}</span>
                                {div.document_size && (
                                  <span className="text-[10px] font-mono text-ink-subtle">
                                    ({div.document_size})
                                  </span>
                                )}
                              </a>
                            ) : (
                              <span className="text-ink-subtle italic text-[11px]">Direct Settlement</span>
                            )}
                          </td>
                          <td className="px-4 py-3 align-top">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-[2px] text-[10px] font-mono font-bold uppercase tracking-wider bg-sky-500/15 text-sky-400 border border-sky-500/30">
                              {div.status}
                            </span>
                          </td>
                          <td className="px-4 py-3 align-top text-right whitespace-nowrap">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleTogglePublishDividend(div)}
                                className={cn(
                                  "p-1.5 rounded-[2px] transition-colors cursor-pointer",
                                  div.is_published
                                    ? "text-emerald-400 hover:bg-emerald-500/10"
                                    : "text-ink-subtle hover:bg-panel-1"
                                )}
                                title={div.is_published ? "Unpublish" : "Publish"}
                              >
                                {div.is_published ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleOpenEditDividend(div)}
                                className="p-1.5 text-ink-subtle hover:text-ink hover:bg-panel-1 rounded-[2px] transition-colors cursor-pointer"
                                title="Edit dividend record"
                              >
                                <Edit2 className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteDividendTarget(div)}
                                className="p-1.5 text-ink-subtle hover:text-red-400 hover:bg-panel-1 rounded-[2px] transition-colors cursor-pointer"
                                title="Delete dividend record"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      ) : activeSection === "investor-alerts" && alertTab === "comments" ? (
        <>
          {/* Comments Filter / Search Bar */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 p-3 eb-glass rounded-[2px]">
            <div className="relative flex-1 max-w-md">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-ink-subtle" />
              <input
                type="text"
                placeholder="Search by subject, comment, or investor..."
                value={commentSearch}
                onChange={(e) => setCommentSearch(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 text-xs bg-panel-1 border border-line rounded-[2px] text-ink focus:outline-hidden focus:border-brand"
              />
            </div>

            <div className="flex items-center gap-2">
              <span className="text-[11px] font-mono uppercase text-ink-subtle">Status:</span>
              <div className="flex items-center gap-1">
                {(["ALL", "NEW", "REVIEWED", "REPLIED"] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setCommentStatusFilter(st)}
                    className={cn(
                      "px-2.5 py-1 rounded-[2px] text-[11px] font-mono transition-colors cursor-pointer",
                      commentStatusFilter === st
                        ? "bg-brand text-brand-contrast font-bold"
                        : "bg-panel-2 text-ink-muted hover:text-ink border border-line"
                    )}
                  >
                    {st}
                  </button>
                ))}
              </div>
              <div className="text-xs font-mono text-ink-subtle ml-2">
                Showing <span className="text-brand font-semibold">{filteredComments.length}</span>
              </div>
            </div>
          </div>

          {/* Comments Data Table */}
          <div className="eb-glass rounded-[2px] overflow-hidden border border-line">
            {isLoadingComments ? (
              <div className="p-12 flex flex-col items-center justify-center gap-3 text-ink-subtle text-xs">
                <Loader2 className="h-6 w-6 animate-spin text-brand" />
                <span>Loading investor comments...</span>
              </div>
            ) : filteredComments.length === 0 ? (
              <div className="p-12 text-center space-y-3">
                <MessageCircle className="h-8 w-8 text-ink-subtle mx-auto opacity-50" />
                <p className="text-xs text-ink-muted">No investor comments found matching criteria.</p>
              </div>
            ) : (
              <div className="overflow-x-auto [scrollbar-width:thin]">
                <table className="w-full text-left text-xs">
                  <thead className="bg-panel-2 text-[10px] font-mono uppercase tracking-wider text-ink-subtle border-b border-line">
                    <tr>
                      <th className="px-4 py-3">Investor</th>
                      <th className="px-4 py-3">Subject &amp; Comment Preview</th>
                      <th className="px-4 py-3">Submitted At</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {filteredComments.map((c) => (
                      <tr key={c.id} className="hover:bg-panel-2/50 transition-colors">
                        <td className="px-4 py-3 align-top">
                          <div className="font-heading font-semibold text-ink">{c.investor_name}</div>
                          <div className="text-[11px] font-mono text-ink-subtle">{c.investor_email}</div>
                        </td>
                        <td className="px-4 py-3 align-top max-w-md">
                          <div className="font-heading font-semibold text-ink">{c.subject}</div>
                          <p className="text-[11px] text-ink-muted line-clamp-2 mt-0.5 whitespace-pre-wrap">
                            {c.comment}
                          </p>
                          {c.admin_notes && (
                            <div className="mt-1 text-[10px] font-mono text-amber-500 bg-amber-500/10 border border-amber-500/20 px-2 py-0.5 rounded-[2px] inline-block">
                              Admin Note: {c.admin_notes}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 align-top font-mono text-[11px] text-ink-muted whitespace-nowrap">
                          {new Date(c.created_at).toLocaleString("en-MY", {
                            dateStyle: "medium",
                            timeStyle: "short",
                          })}
                        </td>
                        <td className="px-4 py-3 align-top">
                          <span
                            className={cn(
                              "inline-flex items-center px-2 py-0.5 rounded-[2px] text-[10px] font-mono font-bold uppercase tracking-wider",
                              c.status === "NEW" && "bg-amber-500/15 text-amber-500 border border-amber-500/30",
                              c.status === "REVIEWED" && "bg-sky-500/15 text-sky-500 border border-sky-500/30",
                              c.status === "REPLIED" && "bg-emerald-500/15 text-emerald-500 border border-emerald-500/30"
                            )}
                          >
                            {c.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 align-top text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => handleOpenReview(c)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[2px] bg-brand/10 text-brand text-xs font-heading font-semibold hover:bg-brand/20 transition-colors cursor-pointer"
                          >
                            <Edit2 className="h-3 w-3" />
                            <span>Review / Status</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      ) : (
        <>
          {/* Common Filter / Search Bar */}
          <div className="flex items-center justify-between gap-4 p-3 eb-glass rounded-[2px]">
            <div className="relative flex-1 max-w-md">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-ink-subtle" />
              <input
                type="text"
                placeholder={`Search ${currentConfig.label.toLowerCase()}...`}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 text-xs bg-panel-1 border border-line rounded-[2px] text-ink focus:outline-hidden focus:border-brand"
              />
            </div>
            <div className="text-xs font-mono text-ink-subtle">
              Showing <span className="text-brand font-semibold">{filteredItems.length}</span> items
            </div>
          </div>

          {/* Common Section Data Table */}
          <div className="eb-glass rounded-[2px] overflow-hidden border border-line">
            {isLoading ? (
              <div className="p-12 flex flex-col items-center justify-center gap-3 text-ink-subtle text-xs">
                <Loader2 className="h-6 w-6 animate-spin text-brand" />
                <span>Loading {currentConfig.label}...</span>
              </div>
            ) : filteredItems.length === 0 ? (
              <div className="p-12 text-center space-y-3">
                <SectionIcon className="h-8 w-8 text-ink-subtle mx-auto opacity-50" />
                <p className="text-xs text-ink-muted">No items found matching criteria.</p>
                <button
                  type="button"
                  onClick={handleOpenAdd}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[2px] bg-brand text-brand-contrast text-xs font-heading font-semibold hover:bg-brand-hover transition-colors cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Create Item</span>
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto [scrollbar-width:thin]">
                <table className="w-full text-left text-xs">
                  <thead className="bg-panel-2 text-[10px] font-mono uppercase tracking-wider text-ink-subtle border-b border-line">
                    <tr>
                      <th className="px-4 py-3">Title &amp; Excerpt</th>
                      <th className="px-4 py-3">Category / Period</th>
                      <th className="px-4 py-3">Fiscal Year</th>
                      <th className="px-4 py-3">Document</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {filteredItems.map((item) => (
                      <tr key={item.id} className="hover:bg-panel-2/50 transition-colors">
                        <td className="px-4 py-3 align-top max-w-sm">
                          <div className="font-heading font-semibold text-ink text-sm">{item.title}</div>
                          {item.subtitle && (
                            <p className="text-[11px] text-ink-subtle line-clamp-1 mt-0.5">
                              {item.subtitle}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3 align-top">
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[2px] bg-panel-2 border border-line text-[10px] font-mono text-ink-muted">
                            {item.category || item.quarter || "—"}
                          </span>
                        </td>
                        <td className="px-4 py-3 align-top font-mono text-ink">
                          {item.fiscal_year || "—"}
                        </td>
                        <td className="px-4 py-3 align-top">
                          {(item.has_document || item.document_filename || item.document_url) ? (
                            <div className="space-y-1">
                              {item.storage_status === "READY" ? (
                                <a
                                  href={getAdminInvestorContentDownloadUrl(item.id)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-xs text-brand hover:underline font-medium"
                                >
                                  <FileText className="h-3.5 w-3.5" />
                                  <span className="truncate max-w-[140px]">
                                    {item.document_filename || "Attachment"}
                                  </span>
                                </a>
                              ) : (
                                <span className="text-[11px] text-amber-300">
                                  {item.document_filename || "Legacy attachment"} — migration required
                                </span>
                              )}
                              <div className="flex items-center gap-1.5">
                                <span
                                  className={cn(
                                    "inline-flex items-center gap-1 px-1.5 py-0.2 rounded text-[9px] font-mono font-bold uppercase",
                                    item.is_private
                                      ? "bg-amber-500/15 text-amber-300 border border-amber-500/30"
                                      : "bg-sky-500/15 text-sky-400 border border-sky-500/30"
                                  )}
                                >
                                  {item.is_private ? <Lock className="h-2.5 w-2.5" /> : <Globe className="h-2.5 w-2.5" />}
                                  <span>{item.is_private ? "PRIVATE" : "PUBLIC"}</span>
                                </span>
                                {item.document_size && (
                                  <span className="text-[10px] font-mono text-ink-subtle">
                                    {item.document_size}
                                  </span>
                                )}
                              </div>
                            </div>
                          ) : (
                            <span className="text-ink-subtle italic text-[11px]">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3 align-top">
                          <button
                            type="button"
                            onClick={() => handleTogglePublish(item)}
                            className={cn(
                              "inline-flex items-center gap-1 px-2 py-0.5 rounded-[2px] text-[10px] font-mono font-bold uppercase tracking-wider transition-colors cursor-pointer",
                              item.is_published
                                ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 hover:bg-emerald-500/25"
                                : "bg-panel-1 text-ink-subtle border border-line hover:text-ink"
                            )}
                          >
                            {item.is_published ? (
                              <>
                                <Eye className="h-3 w-3" />
                                <span>PUBLISHED</span>
                              </>
                            ) : (
                              <>
                                <EyeOff className="h-3 w-3" />
                                <span>DRAFT</span>
                              </>
                            )}
                          </button>
                        </td>
                        <td className="px-4 py-3 align-top text-right whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleOpenEdit(item)}
                              className="p-1.5 text-ink-subtle hover:text-ink hover:bg-panel-1 rounded-[2px] transition-colors cursor-pointer"
                              title="Edit item"
                            >
                              <Edit2 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(item)}
                              className="p-1.5 text-ink-subtle hover:text-red-400 hover:bg-panel-1 rounded-[2px] transition-colors cursor-pointer"
                              title="Delete item"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {/* =========================================================================
          MODALS SECTION:
          1. Investor Kit Add/Edit Modal
          2. Dividend Record Add/Edit Modal
          3. Investor Comment Review Modal
          4. Common Content Add/Edit Modal
          5. Delete Confirmations
          ========================================================================= */}

      {/* 1. Investor Kit Add/Edit Modal */}
      {isKitModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#000000]/70 backdrop-blur-xs">
          <div className="eb-glass-strong w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-[2px] border border-line shadow-2xl p-6">
            <div className="flex items-center justify-between border-b border-line pb-4 mb-4">
              <h2 className="text-base font-heading font-bold text-ink flex items-center gap-2">
                <FolderArchive className="h-4 w-4 text-brand" />
                <span>{editingKitDoc ? "Edit Investor Kit Document" : "Assign Investor Kit Document"}</span>
              </h2>
              <button
                type="button"
                onClick={() => setIsKitModalOpen(false)}
                className="text-ink-subtle hover:text-ink cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveKitDoc} className="space-y-4 text-xs">
              {/* Current Document Owner Display (When Editing) */}
              {editingKitDoc && (
                <div className="p-3 bg-panel-2 border border-line rounded-[2px] flex items-center justify-between">
                  <div>
                    <span className="text-[10px] font-mono uppercase text-ink-subtle block">Current Document Owner:</span>
                    <div className="font-heading font-semibold text-ink text-xs mt-0.5 flex items-center gap-1.5">
                      <UserCheck className="h-3.5 w-3.5 text-brand" />
                      <span>
                        {investorList.find((i) => i.id === editingKitDoc.investor_id)?.full_name || "Assigned Investor"} (
                        {investorList.find((i) => i.id === editingKitDoc.investor_id)?.email || editingKitDoc.investor_id})
                      </span>
                    </div>
                  </div>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-panel-1 border border-line text-ink-subtle">
                    Current Owner
                  </span>
                </div>
              )}

              {/* Dynamic Searchable Investor Selection */}
              <div className="p-3 bg-panel-1 border border-line rounded-[2px] space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-mono uppercase text-ink font-semibold flex items-center gap-1.5">
                    <Users className="h-3.5 w-3.5 text-brand" />
                    <span>Select Target Investor *</span>
                  </label>
                  {selectedModalInvestor && (
                    <span className="text-[10px] font-mono text-emerald-400 flex items-center gap-1">
                      <CheckCircle2 className="h-3 w-3" /> Selected
                    </span>
                  )}
                </div>

                {/* Instant search filter */}
                <div className="relative">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-ink-subtle" />
                  <input
                    type="text"
                    placeholder="Type to filter investors by name, email, or company..."
                    value={modalInvestorSearch}
                    onChange={(e) => setModalInvestorSearch(e.target.value)}
                    className="w-full pl-8 pr-3 py-1.5 bg-panel-2 border border-line rounded-[2px] text-ink font-mono text-xs focus:outline-hidden focus:border-brand placeholder:text-ink-subtle"
                  />
                </div>

                {/* Dropdown populated from registered investor accounts */}
                <select
                  required
                  value={modalInvestorId}
                  onChange={(e) => {
                    setModalInvestorId(e.target.value);
                    setReassignmentConfirmed(false);
                  }}
                  className="w-full px-3 py-2 bg-panel-2 border border-line rounded-[2px] text-ink font-mono text-xs focus:outline-hidden focus:border-brand cursor-pointer"
                >
                  <option value="">-- Choose Registered Investor (Required) --</option>
                  {filteredModalInvestors.map((inv) => (
                    <option key={inv.id} value={inv.id}>
                      {inv.full_name} ({inv.email}){inv.company_name ? ` — ${inv.company_name}` : ""}
                    </option>
                  ))}
                </select>

                {/* Selected Investor Preview Card */}
                {selectedModalInvestor ? (
                  <div className="p-2.5 bg-panel-2/70 border border-brand/30 rounded-[2px] flex items-center justify-between">
                    <div className="space-y-0.5">
                      <div className="text-xs font-heading font-bold text-ink">
                        {selectedModalInvestor.full_name}
                      </div>
                      <div className="text-[11px] text-ink-subtle font-mono">
                        {selectedModalInvestor.email}
                        {selectedModalInvestor.company_name ? ` • ${selectedModalInvestor.company_name}` : ""}
                      </div>
                    </div>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-brand/10 text-brand border border-brand/20">
                      ID: {selectedModalInvestor.id.slice(0, 8)}...
                    </span>
                  </div>
                ) : (
                  <div className="text-[11px] font-mono text-red-400 flex items-center gap-1 mt-1">
                    <AlertTriangle className="h-3 w-3" /> Please select a registered investor account.
                  </div>
                )}

                {/* Ownership Reassignment Warning & Confirmation */}
                {editingKitDoc && modalInvestorId && editingKitDoc.investor_id !== modalInvestorId && (
                  <div className="p-3 bg-amber-500/10 border border-amber-500/40 rounded-[2px] space-y-2 mt-2">
                    <div className="flex items-center gap-2 text-amber-400 font-heading font-semibold text-xs">
                      <AlertTriangle className="h-4 w-4 shrink-0" />
                      <span>Ownership Reassignment Confirmation</span>
                    </div>
                    <p className="text-[11px] text-ink-muted">
                      You are reassigning this confidential document from{" "}
                      <strong className="text-ink">
                        {investorList.find((i) => i.id === editingKitDoc.investor_id)?.full_name || "previous owner"}
                      </strong>{" "}
                      to <strong className="text-ink">{selectedModalInvestor?.full_name}</strong> ({selectedModalInvestor?.email}).
                      The previous owner will immediately lose access to this document.
                    </p>
                    <label className="flex items-center gap-2 pt-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={reassignmentConfirmed}
                        onChange={(e) => setReassignmentConfirmed(e.target.checked)}
                        className="h-4 w-4 rounded border-amber-500/50 text-amber-500 focus:ring-amber-500 cursor-pointer"
                      />
                      <span className="text-xs font-heading font-semibold text-amber-300">
                        I confirm reassigning this document to {selectedModalInvestor?.full_name}
                      </span>
                    </label>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-[11px] font-mono uppercase text-ink-muted mb-1">
                  Document Title *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. FY 2026 Institutional Investor Factsheet & Media Kit"
                  value={kitFormData.title}
                  onChange={(e) => setKitFormData({ ...kitFormData, title: e.target.value })}
                  className="w-full px-3 py-2 bg-panel-1 border border-line rounded-[2px] text-ink focus:outline-hidden focus:border-brand"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-mono uppercase text-ink-muted mb-1">
                    Category *
                  </label>
                  <select
                    value={kitFormData.category}
                    onChange={(e) => setKitFormData({ ...kitFormData, category: e.target.value })}
                    className="w-full px-3 py-2 bg-panel-1 border border-line rounded-[2px] text-ink focus:outline-hidden focus:border-brand font-mono"
                  >
                    <option value="Investor Pack">Investor Pack</option>
                    <option value="Annual Report">Annual Report</option>
                    <option value="Financial Statement">Financial Statement</option>
                    <option value="Earnings Presentation">Earnings Presentation</option>
                    <option value="Factsheet">Corporate Factsheet</option>
                    <option value="Audio Summary">Audio Summary</option>
                    <option value="Other">Other Confidential File</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-mono uppercase text-ink-muted mb-1">
                    Financial Year
                  </label>
                  <input
                    type="number"
                    value={kitFormData.financial_year || 2026}
                    onChange={(e) =>
                      setKitFormData({ ...kitFormData, financial_year: parseInt(e.target.value) || 2026 })
                    }
                    className="w-full px-3 py-2 bg-panel-1 border border-line rounded-[2px] text-ink focus:outline-hidden focus:border-brand font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-mono uppercase text-ink-muted mb-1">
                  Description / Executive Notes
                </label>
                <textarea
                  rows={3}
                  placeholder="Summary of documents contained in this kit package..."
                  value={kitFormData.description || ""}
                  onChange={(e) => setKitFormData({ ...kitFormData, description: e.target.value })}
                  className="w-full px-3 py-2 bg-panel-1 border border-line rounded-[2px] text-ink focus:outline-hidden focus:border-brand"
                />
              </div>

              {/* Document File Attachment */}
              <div className="p-3 bg-panel-1 border border-line rounded-[2px] space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-mono uppercase text-ink font-semibold">
                    Document File Attachment (PDF)
                  </span>
                  {isUploading && (
                    <span className="text-xs text-brand flex items-center gap-1 font-mono">
                      <Loader2 className="h-3 w-3 animate-spin" /> Uploading...
                    </span>
                  )}
                </div>

                {/* Show existing document if editing and no new file selected */}
                {editingKitDoc && editingKitDoc.document_url && !selectedKitFile && (
                  <div className="flex items-center justify-between p-2 rounded-[2px] bg-panel-2 border border-line text-xs">
                    <div className="flex items-center gap-2 truncate max-w-sm">
                      <FileText className="h-4 w-4 text-brand shrink-0" />
                      <div className="truncate">
                        <span className="font-heading font-medium text-ink block truncate">
                          {editingKitDoc.document_filename || "Attached PDF"}
                        </span>
                        {editingKitDoc.document_size && (
                          <span className="text-[10px] font-mono text-ink-subtle">
                            {editingKitDoc.document_size}
                          </span>
                        )}
                      </div>
                    </div>
                    <a
                      href={getAdminKitDocumentDownloadUrl(editingKitDoc.id)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] text-brand hover:underline font-mono shrink-0"
                    >
                      <Download className="h-3 w-3" />
                      <span>Download</span>
                    </a>
                  </div>
                )}

                {/* Selected/Staged new file display */}
                {selectedKitFile && (
                  <div className="flex items-center justify-between p-2 rounded-[2px] bg-emerald-500/10 border border-emerald-500/30 text-xs">
                    <div className="flex items-center gap-2 truncate max-w-sm">
                      <FileText className="h-4 w-4 text-emerald-400 shrink-0" />
                      <div className="truncate">
                        <span className="font-heading font-medium text-ink block truncate">
                          {selectedKitFile.name}
                        </span>
                        <span className="text-[10px] font-mono text-ink-subtle">
                          {selectedKitFile.size >= 1024 * 1024
                            ? `${(selectedKitFile.size / (1024 * 1024)).toFixed(1)} MB`
                            : `${Math.round(selectedKitFile.size / 1024)} KB`}{" "}
                          {kitFileAlreadyUploaded
                            ? "(Uploaded to private storage)"
                            : "(Staged for upload)"}
                        </span>
                      </div>
                    </div>
                    {!kitFileAlreadyUploaded && (
                      <button
                        type="button"
                        onClick={handleClearSelectedKitFile}
                        className="text-xs text-ink-subtle hover:text-ink p-1 rounded transition-colors cursor-pointer"
                        title="Clear selected file"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                )}

                <div className="flex items-center gap-3">
                  <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[2px] bg-brand/10 text-brand text-xs font-heading font-semibold hover:bg-brand/20 transition-colors">
                    <Upload className="h-3.5 w-3.5" />
                    <span>{editingKitDoc && editingKitDoc.document_url ? "Replace PDF" : "Choose PDF"}</span>
                    <input
                      type="file"
                      accept=".pdf,application/pdf"
                      onChange={handleKitFileSelect}
                      className="hidden"
                    />
                  </label>
                  {!selectedKitFile && !editingKitDoc?.document_url && (
                    <span className="text-xs text-ink-subtle font-mono truncate max-w-sm">
                      No file selected (PDF max 15 MB)
                    </span>
                  )}
                </div>
              </div>

              {/* Publication Status */}
              <div className="flex items-center justify-between p-3 bg-panel-1 border border-line rounded-[2px]">
                <div>
                  <span className="block font-heading font-semibold text-ink text-xs">
                    Publish Immediately
                  </span>
                  <span className="text-[11px] text-ink-subtle">
                    When active, this document is visible to {selectedModalInvestor?.full_name || "the selected investor"} in their portal.
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={kitFormData.is_published}
                  onChange={(e) => setKitFormData({ ...kitFormData, is_published: e.target.checked })}
                  className="h-4 w-4 rounded border-line text-brand focus:ring-brand cursor-pointer"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-line">
                <button
                  type="button"
                  onClick={() => {
                    setIsKitModalOpen(false);
                    setSelectedKitFile(null);
                    setKitFileAlreadyUploaded(false);
                  }}
                  disabled={isSaving || isUploading}
                  className="px-4 py-2 rounded-[2px] bg-panel-1 text-ink hover:bg-panel-2 border border-line transition-colors cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={
                    isSaving ||
                    isUploading ||
                    !modalInvestorId ||
                    Boolean(editingKitDoc && editingKitDoc.investor_id !== modalInvestorId && !reassignmentConfirmed)
                  }
                  className="flex items-center gap-2 px-5 py-2 rounded-[2px] bg-brand text-brand-contrast font-heading font-semibold hover:bg-brand-hover transition-colors shadow-xs disabled:opacity-50 cursor-pointer"
                >
                  {isSaving || isUploading ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>{isUploading ? "Uploading..." : "Saving..."}</span>
                    </>
                  ) : (
                    <span>
                      {kitFileAlreadyUploaded
                        ? "Retry Metadata Update"
                        : editingKitDoc
                        ? "Save Changes"
                        : "Assign to Investor"}
                    </span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 2. Dividend Record Add/Edit Modal */}
      {isDividendModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#000000]/70 backdrop-blur-xs">
          <div className="eb-glass-strong w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-[2px] border border-line shadow-2xl p-6">
            <div className="flex items-center justify-between border-b border-line pb-4 mb-4">
              <h2 className="text-base font-heading font-bold text-ink flex items-center gap-2">
                <Coins className="h-4 w-4 text-brand" />
                <span>{editingDividend ? "Edit Dividend Record" : "Add Investor Dividend Record"}</span>
              </h2>
              <button
                type="button"
                onClick={() => setIsDividendModalOpen(false)}
                className="text-ink-subtle hover:text-ink cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveDividend} className="space-y-4 text-xs">
              {/* Current Dividend Record Owner Display (When Editing) */}
              {editingDividend && (
                <div className="p-3 bg-panel-2 border border-line rounded-[2px] flex items-center justify-between">
                  <div>
                    <span className="text-[10px] font-mono uppercase text-ink-subtle block">Current Dividend Record Owner:</span>
                    <div className="font-heading font-semibold text-ink text-xs mt-0.5 flex items-center gap-1.5">
                      <UserCheck className="h-3.5 w-3.5 text-brand" />
                      <span>
                        {investorList.find((i) => i.id === editingDividend.investor_id)?.full_name || "Assigned Investor"} (
                        {investorList.find((i) => i.id === editingDividend.investor_id)?.email || editingDividend.investor_id})
                      </span>
                    </div>
                  </div>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-panel-1 border border-line text-ink-subtle">
                    Current Owner
                  </span>
                </div>
              )}

              {/* Dynamic Searchable Investor Selection */}
              <div className="p-3 bg-panel-1 border border-line rounded-[2px] space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-mono uppercase text-ink font-semibold flex items-center gap-1.5">
                    <Users className="h-3.5 w-3.5 text-brand" />
                    <span>Select Target Investor *</span>
                  </label>
                  {selectedModalInvestor && (
                    <span className="text-[10px] font-mono text-emerald-400 flex items-center gap-1">
                      <CheckCircle2 className="h-3 w-3" /> Selected
                    </span>
                  )}
                </div>

                {/* Instant search filter */}
                <div className="relative">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-ink-subtle" />
                  <input
                    type="text"
                    placeholder="Type to filter investors by name, email, or company..."
                    value={modalInvestorSearch}
                    onChange={(e) => setModalInvestorSearch(e.target.value)}
                    className="w-full pl-8 pr-3 py-1.5 bg-panel-2 border border-line rounded-[2px] text-ink font-mono text-xs focus:outline-hidden focus:border-brand placeholder:text-ink-subtle"
                  />
                </div>

                {/* Dropdown populated from registered investor accounts */}
                <select
                  required
                  value={modalInvestorId}
                  onChange={(e) => {
                    setModalInvestorId(e.target.value);
                    setReassignmentConfirmed(false);
                  }}
                  className="w-full px-3 py-2 bg-panel-2 border border-line rounded-[2px] text-ink font-mono text-xs focus:outline-hidden focus:border-brand cursor-pointer"
                >
                  <option value="">-- Choose Registered Investor (Required) --</option>
                  {filteredModalInvestors.map((inv) => (
                    <option key={inv.id} value={inv.id}>
                      {inv.full_name} ({inv.email}){inv.company_name ? ` — ${inv.company_name}` : ""}
                    </option>
                  ))}
                </select>

                {/* Selected Investor Preview Card */}
                {selectedModalInvestor ? (
                  <div className="p-2.5 bg-panel-2/70 border border-brand/30 rounded-[2px] flex items-center justify-between">
                    <div className="space-y-0.5">
                      <div className="text-xs font-heading font-bold text-ink">
                        {selectedModalInvestor.full_name}
                      </div>
                      <div className="text-[11px] text-ink-subtle font-mono">
                        {selectedModalInvestor.email}
                        {selectedModalInvestor.company_name ? ` • ${selectedModalInvestor.company_name}` : ""}
                      </div>
                    </div>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-brand/10 text-brand border border-brand/20">
                      ID: {selectedModalInvestor.id.slice(0, 8)}...
                    </span>
                  </div>
                ) : (
                  <div className="text-[11px] font-mono text-red-400 flex items-center gap-1 mt-1">
                    <AlertTriangle className="h-3 w-3" /> Please select a registered investor account.
                  </div>
                )}

                {/* Ownership Reassignment Warning & Confirmation */}
                {editingDividend && modalInvestorId && editingDividend.investor_id !== modalInvestorId && (
                  <div className="p-3 bg-amber-500/10 border border-amber-500/40 rounded-[2px] space-y-2 mt-2">
                    <div className="flex items-center gap-2 text-amber-400 font-heading font-semibold text-xs">
                      <AlertTriangle className="h-4 w-4 shrink-0" />
                      <span>Ownership Reassignment Confirmation</span>
                    </div>
                    <p className="text-[11px] text-ink-muted">
                      You are reassigning this dividend distribution record from{" "}
                      <strong className="text-ink">
                        {investorList.find((i) => i.id === editingDividend.investor_id)?.full_name || "previous owner"}
                      </strong>{" "}
                      to <strong className="text-ink">{selectedModalInvestor?.full_name}</strong> ({selectedModalInvestor?.email}).
                      The previous owner will immediately lose access to this dividend record.
                    </p>
                    <label className="flex items-center gap-2 pt-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={reassignmentConfirmed}
                        onChange={(e) => setReassignmentConfirmed(e.target.checked)}
                        className="h-4 w-4 rounded border-amber-500/50 text-amber-500 focus:ring-amber-500 cursor-pointer"
                      />
                      <span className="text-xs font-heading font-semibold text-amber-300">
                        I confirm reassigning this dividend record to {selectedModalInvestor?.full_name}
                      </span>
                    </label>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-mono uppercase text-ink-muted mb-1">
                    Financial Year *
                  </label>
                  <input
                    type="number"
                    required
                    value={dividendFormData.financial_year}
                    onChange={(e) =>
                      setDividendFormData({
                        ...dividendFormData,
                        financial_year: parseInt(e.target.value) || 2026,
                      })
                    }
                    className="w-full px-3 py-2 bg-panel-1 border border-line rounded-[2px] text-ink focus:outline-hidden focus:border-brand font-mono"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-mono uppercase text-ink-muted mb-1">
                    Period *
                  </label>
                  <select
                    value={dividendFormData.period}
                    onChange={(e) => setDividendFormData({ ...dividendFormData, period: e.target.value })}
                    className="w-full px-3 py-2 bg-panel-1 border border-line rounded-[2px] text-ink focus:outline-hidden focus:border-brand font-mono"
                  >
                    <option value="Interim">Interim</option>
                    <option value="Final">Final</option>
                    <option value="Special">Special</option>
                    <option value="Quarterly">Quarterly</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-mono uppercase text-ink-muted mb-1">
                    Dividend Rate / Entitlement *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. 0.25 MYR per share"
                    value={dividendFormData.dividend_rate || ""}
                    onChange={(e) => setDividendFormData({ ...dividendFormData, dividend_rate: e.target.value })}
                    className="w-full px-3 py-2 bg-panel-1 border border-line rounded-[2px] text-ink focus:outline-hidden focus:border-brand font-mono"
                  />
                </div>
              </div>

              {/* Payout Policy — Strictly Locked to "Payout: Based on actuals" */}
              <div className="p-3 bg-panel-2 border border-line rounded-[2px]">
                <div className="flex items-center justify-between">
                  <label className="block text-[11px] font-mono uppercase text-ink-muted">
                    Payout Policy (Approved Corporate Standard)
                  </label>
                  <span className="text-[10px] font-mono text-emerald-400 font-bold">Standard Enforced</span>
                </div>
                <input
                  type="text"
                  disabled
                  value="Payout: Based on actuals"
                  className="mt-1 w-full px-3 py-2 bg-panel border border-line rounded-[2px] text-emerald-400 font-mono font-semibold opacity-90 cursor-not-allowed"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-mono uppercase text-ink-muted mb-1">
                    Status *
                  </label>
                  <select
                    value={dividendFormData.status}
                    onChange={(e) => setDividendFormData({ ...dividendFormData, status: e.target.value })}
                    className="w-full px-3 py-2 bg-panel-1 border border-line rounded-[2px] text-ink focus:outline-hidden focus:border-brand font-mono"
                  >
                    <option value="Announced">Announced</option>
                    <option value="Approved">Approved</option>
                    <option value="Paid">Paid</option>
                    <option value="Pending">Pending</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-mono uppercase text-ink-muted mb-1">
                    Payment Date
                  </label>
                  <input
                    type="date"
                    value={dividendFormData.payment_date || ""}
                    onChange={(e) => setDividendFormData({ ...dividendFormData, payment_date: e.target.value })}
                    className="w-full px-3 py-2 bg-panel-1 border border-line rounded-[2px] text-ink focus:outline-hidden focus:border-brand font-mono"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-mono uppercase text-ink-muted mb-1">
                    Record Date / Ex-Date
                  </label>
                  <input
                    type="date"
                    value={dividendFormData.record_date || ""}
                    onChange={(e) => setDividendFormData({ ...dividendFormData, record_date: e.target.value })}
                    className="w-full px-3 py-2 bg-panel-1 border border-line rounded-[2px] text-ink focus:outline-hidden focus:border-brand font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-mono uppercase text-ink-muted mb-1">
                  Description / Declaration Notice
                </label>
                <textarea
                  rows={2}
                  placeholder="Declaration details approved by Board of Directors..."
                  value={dividendFormData.description || ""}
                  onChange={(e) => setDividendFormData({ ...dividendFormData, description: e.target.value })}
                  className="w-full px-3 py-2 bg-panel-1 border border-line rounded-[2px] text-ink focus:outline-hidden focus:border-brand"
                />
              </div>

              {/* Supporting Document / Voucher */}
              <div className="p-3 bg-panel-1 border border-line rounded-[2px] space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-mono uppercase text-ink font-semibold">
                    Supporting Document / Dividend Voucher (PDF)
                  </span>
                  {isUploading && (
                    <span className="text-xs text-brand flex items-center gap-1 font-mono">
                      <Loader2 className="h-3 w-3 animate-spin" /> Uploading...
                    </span>
                  )}
                </div>

                {/* Show existing document if editing and no new file selected */}
                {editingDividend && editingDividend.document_url && !selectedDividendFile && (
                  <div className="flex items-center justify-between p-2 rounded-[2px] bg-panel-2 border border-line text-xs">
                    <div className="flex items-center gap-2 truncate max-w-xs">
                      <FileText className="h-4 w-4 text-brand shrink-0" />
                      <div className="truncate">
                        <span className="font-heading font-medium text-ink block truncate">
                          {editingDividend.document_filename || "Attached Voucher"}
                        </span>
                        {editingDividend.document_size && (
                          <span className="text-[10px] font-mono text-ink-subtle">
                            {editingDividend.document_size}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <a
                        href={getAdminDividendDocumentDownloadUrl(editingDividend.id)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] text-brand hover:underline font-mono"
                      >
                        <Download className="h-3 w-3" />
                        <span>Download</span>
                      </a>
                      <button
                        type="button"
                        onClick={handleDetachDividendDoc}
                        disabled={isDetachingDividendDoc}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[2px] bg-red-500/10 text-red-400 hover:bg-red-500/20 text-[11px] font-mono transition-colors disabled:opacity-50 cursor-pointer"
                        title="Detach document and keep financial data"
                      >
                        {isDetachingDividendDoc ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Trash2 className="h-3 w-3" />
                        )}
                        <span>Detach</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Selected/Staged new file display */}
                {selectedDividendFile && (
                  <div className="flex items-center justify-between p-2 rounded-[2px] bg-emerald-500/10 border border-emerald-500/30 text-xs">
                    <div className="flex items-center gap-2 truncate max-w-xs">
                      <FileText className="h-4 w-4 text-emerald-400 shrink-0" />
                      <div className="truncate">
                        <span className="font-heading font-medium text-ink block truncate">
                          {selectedDividendFile.name}
                        </span>
                        <span className="text-[10px] font-mono text-ink-subtle">
                          {selectedDividendFile.size >= 1024 * 1024
                            ? `${(selectedDividendFile.size / (1024 * 1024)).toFixed(1)} MB`
                            : `${Math.round(selectedDividendFile.size / 1024)} KB`}{" "}
                          (Staged for upload)
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {editingDividend && errorMsg && (
                        <button
                          type="button"
                          onClick={handleRetryDividendUpload}
                          disabled={isUploading}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[2px] bg-brand text-brand-contrast text-[11px] font-mono hover:bg-brand-hover transition-colors cursor-pointer"
                        >
                          <RefreshCw className={cn("h-3 w-3", isUploading && "animate-spin")} />
                          <span>Retry Upload</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleClearSelectedDividendFile}
                        className="text-xs text-ink-subtle hover:text-ink p-1 rounded transition-colors cursor-pointer"
                        title="Clear selected file"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                )}

                <div className="flex items-center gap-3">
                  <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[2px] bg-brand/10 text-brand text-xs font-heading font-semibold hover:bg-brand/20 transition-colors">
                    <Upload className="h-3.5 w-3.5" />
                    <span>{editingDividend && editingDividend.document_url ? "Replace PDF" : "Choose PDF"}</span>
                    <input
                      type="file"
                      accept=".pdf,application/pdf"
                      onChange={handleDividendFileSelect}
                      className="hidden"
                    />
                  </label>
                  {!selectedDividendFile && !editingDividend?.document_url && (
                    <span className="text-xs text-ink-subtle font-mono truncate max-w-sm">
                      No file selected (PDF max 15 MB)
                    </span>
                  )}
                </div>
              </div>

              {/* Publication Status */}
              <div className="flex items-center justify-between p-3 bg-panel-1 border border-line rounded-[2px]">
                <div>
                  <span className="block font-heading font-semibold text-ink text-xs">
                    Publish Immediately
                  </span>
                  <span className="text-[11px] text-ink-subtle">
                    Visible to {selectedModalInvestor?.full_name || "the selected investor"} upon saving.
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={dividendFormData.is_published}
                  onChange={(e) => setDividendFormData({ ...dividendFormData, is_published: e.target.checked })}
                  className="h-4 w-4 rounded border-line text-brand focus:ring-brand cursor-pointer"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-line">
                <button
                  type="button"
                  onClick={() => setIsDividendModalOpen(false)}
                  className="px-4 py-2 rounded-[2px] bg-panel-1 text-ink hover:bg-panel-2 border border-line transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={
                    isSaving ||
                    !modalInvestorId ||
                    Boolean(editingDividend && editingDividend.investor_id !== modalInvestorId && !reassignmentConfirmed)
                  }
                  className="flex items-center gap-2 px-5 py-2 rounded-[2px] bg-brand text-brand-contrast font-heading font-semibold hover:bg-brand-hover transition-colors shadow-xs disabled:opacity-50 cursor-pointer"
                >
                  {isSaving ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Saving...</span>
                    </>
                  ) : (
                    <span>{editingDividend ? "Save Changes" : "Create Record"}</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 3. Investor Comment Review Modal */}
      {reviewingComment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#000000]/70 backdrop-blur-xs">
          <div className="eb-glass-strong w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-[2px] border border-line shadow-2xl p-6">
            <div className="flex items-center justify-between border-b border-line pb-4 mb-4">
              <h2 className="text-base font-heading font-bold text-ink flex items-center gap-2">
                <MessageSquare className="h-4 w-4 text-brand" />
                <span>Review Investor Comment</span>
              </h2>
              <button
                type="button"
                onClick={() => setReviewingComment(null)}
                className="text-ink-subtle hover:text-ink cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleUpdateCommentStatus} className="space-y-4 text-xs">
              <div className="rounded bg-panel-1 border border-line p-3 space-y-2">
                <div className="flex items-center justify-between text-[11px] font-mono">
                  <span className="text-ink-subtle">Investor:</span>
                  <span className="text-ink font-semibold">{reviewingComment.investor_name} ({reviewingComment.investor_email})</span>
                </div>
                <div className="flex items-center justify-between text-[11px] font-mono">
                  <span className="text-ink-subtle">Date Submitted:</span>
                  <span className="text-ink-muted">
                    {new Date(reviewingComment.created_at).toLocaleString("en-MY", {
                      dateStyle: "full",
                      timeStyle: "medium",
                    })}
                  </span>
                </div>
                <div className="border-t border-line/50 pt-2">
                  <span className="text-[11px] font-mono uppercase text-ink-subtle block mb-1">Subject:</span>
                  <div className="font-heading font-bold text-ink text-sm">{reviewingComment.subject}</div>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-mono uppercase text-ink-muted mb-1">
                  Full Comment Content:
                </label>
                <div className="w-full p-3 bg-panel-2 border border-line rounded-[2px] text-ink whitespace-pre-wrap leading-relaxed max-h-48 overflow-y-auto">
                  {reviewingComment.comment}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-mono uppercase text-ink-muted mb-1">
                  Review Status *
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(["NEW", "REVIEWED", "REPLIED"] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setReviewStatus(st)}
                      className={cn(
                        "py-2 px-3 text-center rounded-[2px] font-mono text-xs transition-all cursor-pointer",
                        reviewStatus === st
                          ? st === "NEW"
                            ? "bg-amber-500 text-black font-bold"
                            : st === "REVIEWED"
                            ? "bg-sky-500 text-black font-bold"
                            : "bg-emerald-500 text-black font-bold"
                          : "bg-panel-1 text-ink-muted hover:text-ink border border-line"
                      )}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-[11px] font-mono uppercase text-ink-muted">
                    Internal Admin Notes
                  </label>
                  <span className="text-[10px] font-mono text-amber-500">
                    Confidential — Never visible to investor
                  </span>
                </div>
                <textarea
                  rows={3}
                  value={reviewAdminNotes}
                  onChange={(e) => setReviewAdminNotes(e.target.value)}
                  placeholder="Record internal resolution notes, team actions, or reply references..."
                  className="w-full px-3 py-2 bg-panel-1 border border-line rounded-[2px] text-ink focus:outline-hidden focus:border-brand"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-line">
                <button
                  type="button"
                  onClick={() => setReviewingComment(null)}
                  className="px-4 py-2 rounded-[2px] bg-panel-1 text-ink hover:bg-panel-2 border border-line transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isUpdatingComment}
                  className="flex items-center gap-2 px-5 py-2 rounded-[2px] bg-brand text-brand-contrast font-heading font-semibold hover:bg-brand-hover transition-colors shadow-xs disabled:opacity-50 cursor-pointer"
                >
                  {isUpdatingComment ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Saving...</span>
                    </>
                  ) : (
                    <span>Update Status</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 4. Common Content Add/Edit Modal (For the other 8 categories) */}
      {isEditorOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#000000]/70 backdrop-blur-xs">
          <div className="eb-glass-strong w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-[2px] border border-line shadow-2xl p-6">
            <div className="flex items-center justify-between border-b border-line pb-4 mb-4">
              <h2 className="text-base font-heading font-bold text-ink flex items-center gap-2">
                <SectionIcon className="h-4 w-4 text-brand" />
                <span>{editingItem ? "Edit Content" : "Add New Content"}</span>
                <span className="text-xs font-mono text-ink-subtle">
                  ({currentConfig.label})
                </span>
              </h2>
              <button
                type="button"
                onClick={() => setIsEditorOpen(false)}
                className="text-ink-subtle hover:text-ink cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4 text-xs">
              <div>
                <label className="block text-[11px] font-mono uppercase text-ink-muted mb-1">
                  Title *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Q3 Financial Statement 2025"
                  value={formData.title}
                  onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                  className="w-full px-3 py-2 bg-panel-1 border border-line rounded-[2px] text-ink focus:outline-hidden focus:border-brand"
                />
              </div>

              <div>
                <label className="block text-[11px] font-mono uppercase text-ink-muted mb-1">
                  Subtitle / Summary
                </label>
                <input
                  type="text"
                  placeholder="Brief descriptive excerpt or key metric"
                  value={formData.subtitle || ""}
                  onChange={(e) => setFormData({ ...formData, subtitle: e.target.value })}
                  className="w-full px-3 py-2 bg-panel-1 border border-line rounded-[2px] text-ink focus:outline-hidden focus:border-brand"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-mono uppercase text-ink-muted mb-1">
                    Quarter / Category
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Q3 or Audited"
                    value={formData.quarter || ""}
                    onChange={(e) => setFormData({ ...formData, quarter: e.target.value })}
                    className="w-full px-3 py-2 bg-panel-1 border border-line rounded-[2px] text-ink focus:outline-hidden focus:border-brand"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-mono uppercase text-ink-muted mb-1">
                    Fiscal Year
                  </label>
                  <input
                    type="number"
                    value={formData.fiscal_year || 2025}
                    onChange={(e) =>
                      setFormData({ ...formData, fiscal_year: parseInt(e.target.value) || 2025 })
                    }
                    className="w-full px-3 py-2 bg-panel-1 border border-line rounded-[2px] text-ink focus:outline-hidden focus:border-brand font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-mono uppercase text-ink-muted mb-1">
                    Published Date
                  </label>
                  <input
                    type="date"
                    value={formData.published_date || ""}
                    onChange={(e) => setFormData({ ...formData, published_date: e.target.value })}
                    className="w-full px-3 py-2 bg-panel-1 border border-line rounded-[2px] text-ink focus:outline-hidden focus:border-brand font-mono"
                  />
                </div>
              </div>

              {/* Document Attachment & Visibility */}
              <div className="p-3 bg-panel-1 border border-line rounded-[2px] space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-mono uppercase text-ink font-semibold flex items-center gap-1.5">
                    <FileText className="h-3.5 w-3.5 text-brand" />
                    <span>Document Attachment (PDF)</span>
                  </span>
                  {isUploading && (
                    <span className="text-xs text-brand flex items-center gap-1 font-mono">
                      <Loader2 className="h-3 w-3 animate-spin" /> Processing...
                    </span>
                  )}
                </div>

                {/* Visibility Selector */}
                <div className="p-2.5 bg-panel-2 border border-line rounded-[2px] flex items-center justify-between">
                  <div>
                    <span className="text-xs font-heading font-semibold text-ink flex items-center gap-1.5">
                      {formData.is_private ? (
                        <Lock className="h-3.5 w-3.5 text-amber-400" />
                      ) : (
                        <Globe className="h-3.5 w-3.5 text-sky-400" />
                      )}
                      <span>Visibility: {formData.is_private ? "Private Document" : "Public Document"}</span>
                    </span>
                    <span className="text-[11px] text-ink-subtle block">
                      {formData.is_private
                        ? "Restricted to authorized investors in the investor portal."
                        : "Publicly accessible on the corporate IR website."}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleChangeVisibility}
                    disabled={isUploading}
                    className={cn(
                      "px-2.5 py-1 text-xs font-mono font-bold rounded-[2px] border transition-colors cursor-pointer",
                      formData.is_private
                        ? "bg-amber-500/10 text-amber-300 border-amber-500/30 hover:bg-amber-500/20"
                        : "bg-sky-500/10 text-sky-400 border-sky-500/30 hover:bg-sky-500/20"
                    )}
                  >
                    Switch to {formData.is_private ? "Public" : "Private"}
                  </button>
                </div>

                {/* File picker & actions */}
                <div className="flex items-center gap-3">
                  <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[2px] bg-brand/10 text-brand text-xs font-heading font-semibold hover:bg-brand/20 transition-colors">
                    <Upload className="h-3.5 w-3.5" />
                    <span>
                      {(formData.document_filename || editingItem?.has_document) ? "Replace File" : "Choose File"}
                    </span>
                    <input
                      type="file"
                      accept=".pdf"
                      onChange={(e) => handleFileUpload(e, "common")}
                      className="hidden"
                    />
                  </label>
                  <span className="text-xs text-ink-subtle font-mono truncate flex-1">
                    {formData.document_filename || (editingItem?.has_document ? "Document attached" : "No file selected")}
                  </span>
                  {(formData.document_filename || editingItem?.has_document) && (
                    <div className="flex items-center gap-2">
                      {editingItem && (
                        <a
                          href={getAdminInvestorContentDownloadUrl(editingItem.id)}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[2px] border border-line text-xs font-heading text-ink hover:bg-panel-2"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>Download</span>
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={handleDetachDocument}
                        disabled={isUploading}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[2px] bg-red-500/10 text-red-400 text-xs font-heading hover:bg-red-500/20 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Detach</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Publication Status */}
              <div className="flex items-center justify-between p-3 bg-panel-1 border border-line rounded-[2px]">
                <div>
                  <span className="block font-heading font-semibold text-ink text-xs">
                    Publish Immediately
                  </span>
                  <span className="text-[11px] text-ink-subtle">
                    Item will be visible across authorized portals upon saving.
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={formData.is_published}
                  onChange={(e) => setFormData({ ...formData, is_published: e.target.checked })}
                  className="h-4 w-4 rounded border-line text-brand focus:ring-brand cursor-pointer"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-line">
                <button
                  type="button"
                  onClick={() => setIsEditorOpen(false)}
                  className="px-4 py-2 rounded-[2px] bg-panel-1 text-ink hover:bg-panel-2 border border-line transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="flex items-center gap-2 px-5 py-2 rounded-[2px] bg-brand text-brand-contrast font-heading font-semibold hover:bg-brand-hover transition-colors shadow-xs disabled:opacity-50 cursor-pointer"
                >
                  {isSaving ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Saving...</span>
                    </>
                  ) : (
                    <span>{editingItem ? "Save Changes" : "Create Item"}</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal for Common Content */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#000000]/70 backdrop-blur-xs">
          <div className="eb-glass-strong w-full max-w-md rounded-[2px] border border-red-500/30 p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-3 text-red-400">
              <AlertTriangle className="h-5 w-5 shrink-0" />
              <h3 className="font-heading font-bold text-sm text-ink">Confirm Deletion</h3>
            </div>
            <p className="text-xs text-ink-muted">
              Are you sure you want to delete{" "}
              <strong className="text-ink font-semibold">&ldquo;{deleteTarget.title}&rdquo;</strong>?
              This action cannot be undone.
            </p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-1.5 rounded-[2px] bg-panel-1 text-ink hover:bg-panel-2 border border-line text-xs cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDelete}
                disabled={isDeleting}
                className="flex items-center gap-2 px-4 py-1.5 rounded-[2px] bg-red-600 text-white font-heading font-semibold text-xs hover:bg-red-700 transition-colors cursor-pointer"
              >
                {isDeleting ? "Deleting..." : "Delete Permanently"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal for Kit Doc */}
      {deleteKitTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#000000]/70 backdrop-blur-xs">
          <div className="eb-glass-strong w-full max-w-md rounded-[2px] border border-red-500/30 p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-3 text-red-400">
              <AlertTriangle className="h-5 w-5 shrink-0" />
              <h3 className="font-heading font-bold text-sm text-ink">Delete Investor Kit Document</h3>
            </div>
            <p className="text-xs text-ink-muted">
              Are you sure you want to remove{" "}
              <strong className="text-ink font-semibold">&ldquo;{deleteKitTarget.title}&rdquo;</strong>{" "}
              from <span className="text-brand font-semibold">{selectedInvestor?.full_name}</span>?
            </p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setDeleteKitTarget(null)}
                className="px-4 py-1.5 rounded-[2px] bg-panel-1 text-ink hover:bg-panel-2 border border-line text-xs cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteKitDoc}
                disabled={isDeleting}
                className="flex items-center gap-2 px-4 py-1.5 rounded-[2px] bg-red-600 text-white font-heading font-semibold text-xs hover:bg-red-700 transition-colors cursor-pointer"
              >
                {isDeleting ? "Deleting..." : "Delete Document"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal for Dividend */}
      {deleteDividendTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#000000]/70 backdrop-blur-xs">
          <div className="eb-glass-strong w-full max-w-md rounded-[2px] border border-red-500/30 p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-3 text-red-400">
              <AlertTriangle className="h-5 w-5 shrink-0" />
              <h3 className="font-heading font-bold text-sm text-ink">Delete Dividend Record</h3>
            </div>
            <p className="text-xs text-ink-muted">
              Are you sure you want to remove the dividend record for FY{" "}
              <strong className="text-ink font-semibold">{deleteDividendTarget.financial_year} ({deleteDividendTarget.period})</strong>{" "}
              assigned to <span className="text-brand font-semibold">{selectedInvestor?.full_name}</span>?
            </p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setDeleteDividendTarget(null)}
                className="px-4 py-1.5 rounded-[2px] bg-panel-1 text-ink hover:bg-panel-2 border border-line text-xs cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteDividend}
                disabled={isDeleting}
                className="flex items-center gap-2 px-4 py-1.5 rounded-[2px] bg-red-600 text-white font-heading font-semibold text-xs hover:bg-red-700 transition-colors cursor-pointer"
              >
                {isDeleting ? "Deleting..." : "Delete Record"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function InvestorManagementPage() {
  return (
    <Suspense
      fallback={
        <div className="p-12 flex flex-col items-center justify-center gap-3 text-ink-subtle text-xs">
          <Loader2 className="h-6 w-6 animate-spin text-brand" />
          <span>Loading Investor Management...</span>
        </div>
      }
    >
      <InvestorManagementContent />
    </Suspense>
  );
}
