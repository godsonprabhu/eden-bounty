"use client";

import { useState, useEffect, useRef, type FormEvent } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Copy,
  Mail,
  Send,
  ShieldCheck,
  Building2,
  User,
  Globe,
  FileText,
  AlertCircle,
  RotateCcw,
  ArrowRight,
  ExternalLink,
} from "lucide-react";

const OFFICIAL_EMAIL = "info@edenbounty.org";

interface AuthenticatedCustomer {
  id: string;
  fullName: string;
  email: string;
  companyName?: string;
  country?: string;
}

interface FormState {
  firstName: string;
  lastName: string;
  email: string;
  company: string;
  country: string;
  comments: string;
  website: string; // Honeypot anti-bot field
}

const EMPTY_FORM: FormState = {
  firstName: "",
  lastName: "",
  email: "",
  company: "",
  country: "Malaysia",
  comments: "",
  website: "",
};

type Status = "idle" | "sending" | "sent" | "error";

export function ContactForm() {
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [authenticatedCustomer, setAuthenticatedCustomer] = useState<AuthenticatedCustomer | null>(null);
  const [status, setStatus] = useState<Status>("idle");
  const [errorMessage, setErrorMessage] = useState("");
  const [assignedReference, setAssignedReference] = useState<string | null>(null);
  const [copiedRef, setCopiedRef] = useState(false);
  const idempotencyKeyRef = useRef<string | null>(null);

  // Email draft state with clipboard fallback
  const [emailDraftNotice, setEmailDraftNotice] = useState<{
    open: boolean;
    copied: boolean;
    subject: string;
    body: string;
    recipient: string;
  } | null>(null);

  // Auto-populate profile details if authenticated customer session exists
  useEffect(() => {
    let isMounted = true;
    fetch("/api/v1/customer/me", { credentials: "include" })
      .then((res) => (res.ok ? res.json() : null))
      .then((payload) => {
        if (!isMounted || !payload?.data?.email) return;
        const cust = payload.data;
        const profile: AuthenticatedCustomer = {
          id: cust.id,
          fullName: cust.full_name || "",
          email: cust.email || "",
          companyName: cust.company_name || "",
          country: cust.country || "Malaysia",
        };
        setAuthenticatedCustomer(profile);

        // Split fullName into first and last name if available
        const nameParts = (cust.full_name || "").trim().split(" ");
        const first = nameParts[0] || "";
        const last = nameParts.slice(1).join(" ") || "";

        setForm((prev) => ({
          ...prev,
          firstName: prev.firstName || first,
          lastName: prev.lastName || last,
          email: prev.email || cust.email || "",
          company: prev.company || cust.company_name || "",
          country: prev.country || cust.country || "Malaysia",
        }));
      })
      .catch(() => {
        // Guest mode fallback
      });

    return () => {
      isMounted = false;
    };
  }, []);

  const setField =
    (field: keyof FormState) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      setForm((prev) => ({ ...prev, [field]: e.target.value }));
      if (status === "error") setErrorMessage("");
    };

  const validate = (): string | null => {
    if (!form.firstName.trim()) return "Please enter your first name.";
    if (!form.lastName.trim()) return "Please enter your last name.";
    if (!form.email.trim() || !/^\S+@\S+\.\S+$/.test(form.email)) {
      return "Please enter a valid corporate or business email address.";
    }
    if (!form.company.trim()) return "Please enter your company name.";
    if (!form.country.trim()) return "Please enter your company domicile or country.";
    if (form.comments.trim().length < 10) {
      return "Please provide your comments or message (min. 10 characters).";
    }
    return null;
  };

  async function handleSubmitOnline(e: FormEvent) {
    e.preventDefault();
    const problem = validate();
    if (problem) {
      setErrorMessage(problem);
      setStatus("error");
      return;
    }

    setStatus("sending");
    setErrorMessage("");

    try {
      const idempotencyKey = idempotencyKeyRef.current ?? crypto.randomUUID();
      idempotencyKeyRef.current = idempotencyKey;
      const payload = {
        full_name: [form.firstName.trim(), form.lastName.trim()].filter(Boolean).join(" "),
        business_email: form.email.trim().toLowerCase(),
        company_name: form.company.trim(),
        country: form.country.trim(),
        subject: "General Contact",
        message: form.comments.trim(),
        website_url_hp: form.website || undefined,
        idempotency_key: idempotencyKey,
      };

      const res = await fetch("/api/public/contact", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          "Idempotency-Key": idempotencyKey,
        },
        body: JSON.stringify(payload),
      });

      const data = await res.json().catch(() => null);

      if (!res.ok) {
        const errorMsg =
          data?.detail?.[0]?.msg ||
          data?.detail ||
          data?.message ||
          "We could not process your enquiry at this time. Please try again or prepare an email draft.";
        throw new Error(typeof errorMsg === "string" ? errorMsg : JSON.stringify(errorMsg));
      }

      const assignedRef = data?.data?.reference_number || "EB-CON-RECEIVED";
      setAssignedReference(assignedRef);
      idempotencyKeyRef.current = null;
      setStatus("sent");
    } catch (err: unknown) {
      setErrorMessage(
        (err instanceof Error && err.message) ||
          "A network or server error occurred. You can use the email draft option to send your message directly."
      );
      setStatus("error");
    }
  }

  async function handleOpenEmailDraft() {
    const combinedName =
      [form.firstName.trim(), form.lastName.trim()].filter(Boolean).join(" ") || "Prospective Client";
    const companyStr = form.company.trim() || "Corporate Entity";
    const subject = `Corporate Contact Enquiry – ${companyStr} – ${combinedName}`;
    const body = [
      "Dear EDEN BOUNTY Corporate Desk,",
      "",
      "I would like to submit a corporate contact enquiry with the following details:",
      "",
      `Contact Representative: ${combinedName}`,
      `Company / Entity: ${form.company.trim() || "Not specified"}`,
      `Email Address: ${form.email.trim() || "Not specified"}`,
      `Company Domicile / Country: ${form.country.trim() || "Malaysia"}`,
      "",
      "Comments / Message:",
      form.comments.trim() || "Please contact our office regarding corporate business opportunities and collaboration.",
      "",
      "Best regards,",
      combinedName,
    ].join("\n");

    const mailtoUrl = `mailto:${OFFICIAL_EMAIL}?subject=${encodeURIComponent(
      subject
    )}&body=${encodeURIComponent(body)}`;

    // 1. Attempt mailto execution
    try {
      const link = document.createElement("a");
      link.href = mailtoUrl;
      link.style.display = "none";
      document.body.appendChild(link);
      link.click();
      setTimeout(() => {
        if (link.parentNode) link.parentNode.removeChild(link);
      }, 500);
    } catch {
      window.location.href = mailtoUrl;
    }

    // 2. Clipboard fallback (copies complete draft)
    const fullDraft = `To: ${OFFICIAL_EMAIL}\nSubject: ${subject}\n\n${body}`;
    let copied = false;
    if (navigator?.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(fullDraft);
        copied = true;
      } catch {
        // Clipboard permission denied
      }
    }

    setEmailDraftNotice({
      open: true,
      copied,
      subject,
      body,
      recipient: OFFICIAL_EMAIL,
    });
  }

  const handleReset = () => {
    idempotencyKeyRef.current = null;
    setForm({
      ...EMPTY_FORM,
      firstName: authenticatedCustomer?.fullName.split(" ")[0] || "",
      lastName: authenticatedCustomer?.fullName.split(" ").slice(1).join(" ") || "",
      email: authenticatedCustomer?.email || "",
      company: authenticatedCustomer?.companyName || "",
      country: authenticatedCustomer?.country || "Malaysia",
    });
    setStatus("idle");
    setErrorMessage("");
    setAssignedReference(null);
  };

  const copyRefToClipboard = async () => {
    if (assignedReference && typeof navigator !== "undefined" && navigator.clipboard) {
      try {
        await navigator.clipboard.writeText(assignedReference);
        setCopiedRef(true);
        setTimeout(() => setCopiedRef(false), 2500);
      } catch {
        // clipboard access restricted
      }
    }
  };

  // Success Confirmation View
  if (status === "sent") {
    return (
      <div
        role="region"
        aria-label="Contact submission confirmation"
        className="rounded-[2px] border border-brand/50 bg-panel/95 backdrop-blur-md p-6 sm:p-9 space-y-6 text-center shadow-2xl animate-in fade-in duration-300"
      >
        <div className="flex h-16 w-16 items-center justify-center rounded-full bg-brand/10 border border-brand text-brand mx-auto shadow-md">
          <CheckCircle2 className="h-8 w-8" />
        </div>

        <div className="space-y-2">
          <p className="font-mono text-xs uppercase tracking-widest text-brand">
            Receipt Confirmed · Corporate Desk
          </p>
          <h3 className="eb-display text-2xl sm:text-3xl text-ink">Message Received</h3>
          <p className="text-sm text-ink-muted max-w-lg mx-auto leading-relaxed">
            Thank you for reaching out to EDEN BOUNTY. Your message has been routed to our corporate liaison desk. A representative will contact you shortly.
          </p>
        </div>

        {assignedReference && (
          <div className="max-w-md mx-auto p-4 rounded-[2px] border border-line-strong bg-panel-2 space-y-2">
            <span className="text-[10px] font-mono uppercase tracking-widest text-ink-subtle block">
              Official Reference Number
            </span>
            <div className="flex items-center justify-center gap-2">
              <span className="font-mono text-base sm:text-lg font-bold text-brand select-all break-all">
                {assignedReference}
              </span>
              <button
                type="button"
                onClick={copyRefToClipboard}
                className="p-1.5 rounded hover:bg-panel text-ink-subtle hover:text-ink transition-colors"
                title="Copy reference number"
                aria-label="Copy reference number"
              >
                <Copy className="h-4 w-4" />
              </button>
            </div>
            {copiedRef && (
              <p className="text-[11px] font-mono text-brand">Reference copied to clipboard!</p>
            )}
            <p className="text-[11px] text-ink-subtle">
              Quote this reference in all correspondence with {OFFICIAL_EMAIL}.
            </p>
          </div>
        )}

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={handleReset}
            className="w-full sm:w-auto inline-flex min-h-11 items-center justify-center gap-2 bg-brand text-brand-ink px-6 py-2.5 font-heading text-xs font-semibold uppercase tracking-wider hover:bg-brand-hover transition-colors shadow-md cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Send Another Message</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <form
      className="rounded-[2px] border border-line-strong bg-panel/95 backdrop-blur-md p-6 sm:p-9 space-y-7 shadow-2xl transition-all"
      onSubmit={handleSubmitOnline}
      noValidate
    >
      {/* Header Section */}
      <div className="space-y-2 border-b border-line pb-5">
        <div className="flex items-center gap-2">
          <span className="h-1.5 w-1.5 rounded-full bg-brand" />
          <p className="eb-eyebrow">Corporate Contact · General Inquiries</p>
        </div>
        <h2 className="eb-display text-3xl sm:text-4xl text-ink tracking-tight">
          Let&apos;s Build Something Together.
        </h2>
        <p className="text-xs sm:text-sm text-ink-muted leading-relaxed">
          Have a business enquiry or partnership opportunity? Our team is ready to connect.
        </p>
      </div>

      {/* Authenticated Customer Banner */}
      {authenticatedCustomer ? (
        <div className="flex items-start gap-2.5 rounded-[2px] border border-brand/40 bg-brand/5 p-3.5 text-xs text-ink">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
          <div className="flex-1 space-y-0.5">
            <span className="font-semibold text-ink block">
              Signed in as <strong className="text-brand">{authenticatedCustomer.fullName}</strong> ({authenticatedCustomer.email})
            </span>
            <span className="text-[11px] text-ink-muted block">
              Details auto-filled from your registered account. All fields remain editable for this message.
            </span>
          </div>
        </div>
      ) : (
        <div className="flex items-center justify-between rounded-[2px] border border-line bg-panel-2/90 px-3.5 py-2 text-xs text-ink-subtle">
          <span>Submitting as guest. Have an account?</span>
          <Link href="/login" className="font-semibold text-brand hover:underline flex items-center gap-1">
            <span>Sign In</span>
            <ArrowRight className="h-3 w-3" />
          </Link>
        </div>
      )}

      {/* Row 1: First Name * & Last Name * */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <label className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-ink-subtle">
            <User className="h-3.5 w-3.5 text-brand" />
            <span>First Name *</span>
          </label>
          <input
            type="text"
            name="firstName"
            required
            autoComplete="given-name"
            value={form.firstName}
            onChange={setField("firstName")}
            placeholder="e.g. Ahmad"
            className="w-full h-11 px-3.5 rounded-[2px] border border-line bg-panel-2 text-ink text-sm placeholder:text-ink-subtle/50 focus:outline-none focus:border-brand focus:ring-1 focus:ring-brand transition-colors"
          />
        </div>

        <div className="space-y-1.5">
          <label className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-ink-subtle">
            <User className="h-3.5 w-3.5 text-brand" />
            <span>Last Name *</span>
          </label>
          <input
            type="text"
            name="lastName"
            required
            autoComplete="family-name"
            value={form.lastName}
            onChange={setField("lastName")}
            placeholder="e.g. Razali"
            className="w-full h-11 px-3.5 rounded-[2px] border border-line bg-panel-2 text-ink text-sm placeholder:text-ink-subtle/50 focus:outline-none focus:border-brand focus:ring-1 focus:ring-brand transition-colors"
          />
        </div>
      </div>

      {/* Row 2: Email Address * */}
      <div className="space-y-1.5">
        <label className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-ink-subtle">
          <Mail className="h-3.5 w-3.5 text-brand" />
          <span>Email Address *</span>
        </label>
        <input
          type="email"
          name="email"
          required
          autoComplete="email"
          value={form.email}
          onChange={setField("email")}
          placeholder="e.g. ahmad.razali@company.com"
          className="w-full h-11 px-3.5 rounded-[2px] border border-line bg-panel-2 text-ink text-sm placeholder:text-ink-subtle/50 focus:outline-none focus:border-brand focus:ring-1 focus:ring-brand transition-colors"
        />
      </div>

      {/* Row 3: Company Name * & Company Domicile / Country * */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <label className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-ink-subtle">
            <Building2 className="h-3.5 w-3.5 text-brand" />
            <span>Company Name *</span>
          </label>
          <input
            type="text"
            name="company"
            required
            autoComplete="organization"
            value={form.company}
            onChange={setField("company")}
            placeholder="e.g. Apex Global Logistics Sdn Bhd"
            className="w-full h-11 px-3.5 rounded-[2px] border border-line bg-panel-2 text-ink text-sm placeholder:text-ink-subtle/50 focus:outline-none focus:border-brand focus:ring-1 focus:ring-brand transition-colors"
          />
        </div>

        <div className="space-y-1.5">
          <label className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-ink-subtle">
            <Globe className="h-3.5 w-3.5 text-brand" />
            <span>Company Domicile / Country *</span>
          </label>
          <input
            type="text"
            name="country"
            required
            autoComplete="country-name"
            value={form.country}
            onChange={setField("country")}
            placeholder="e.g. Malaysia, Singapore, UAE"
            className="w-full h-11 px-3.5 rounded-[2px] border border-line bg-panel-2 text-ink text-sm placeholder:text-ink-subtle/50 focus:outline-none focus:border-brand focus:ring-1 focus:ring-brand transition-colors"
          />
        </div>
      </div>

      {/* Row 4: Comments / Message * */}
      <div className="space-y-1.5">
        <label className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-ink-subtle">
          <FileText className="h-3.5 w-3.5 text-brand" />
          <span>Comments / Message *</span>
        </label>
        <textarea
          name="comments"
          required
          rows={5}
          value={form.comments}
          onChange={setField("comments")}
          placeholder="Please write your comments, inquiry, or partnership details here..."
          className="w-full p-3.5 rounded-[2px] border border-line bg-panel-2 text-ink text-sm placeholder:text-ink-subtle/50 focus:outline-none focus:border-brand focus:ring-1 focus:ring-brand transition-colors resize-y leading-relaxed"
        />
        <span className="text-[10px] text-ink-subtle font-mono block text-right">
          Min. 10 characters required
        </span>
      </div>

      {/* Honeypot field (hidden from legitimate users) */}
      <div className="sr-only" aria-hidden="true">
        <label htmlFor="contact_website_hp">Corporate URL</label>
        <input
          id="contact_website_hp"
          type="text"
          tabIndex={-1}
          autoComplete="off"
          value={form.website}
          onChange={setField("website")}
        />
      </div>

      {/* Error Message Alert */}
      {status === "error" && errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-2.5 p-3.5 rounded-[2px] border border-red-500/40 bg-red-500/10 text-xs text-red-200"
        >
          <AlertCircle className="h-4 w-4 shrink-0 text-red-400 mt-0.5" />
          <div className="space-y-0.5 flex-1">
            <strong className="block font-semibold">Please check the form</strong>
            <p>{errorMessage}</p>
          </div>
        </div>
      )}

      {/* Email Draft Notice Banner */}
      {emailDraftNotice?.open && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-[2px] border border-brand/50 bg-panel-2 p-4 space-y-3 animate-in fade-in duration-200"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2">
              <Mail className="h-4 w-4 text-brand shrink-0" />
              <span className="font-mono text-xs font-bold uppercase tracking-wider text-ink">
                Email Draft Generated
              </span>
            </div>
            <button
              type="button"
              onClick={() => setEmailDraftNotice(null)}
              className="text-ink-subtle hover:text-ink text-xs font-mono px-1 py-0.5 rounded hover:bg-panel-2 cursor-pointer"
              aria-label="Close notification"
            >
              ✕
            </button>
          </div>

          <p className="text-xs text-ink-muted leading-relaxed">
            Draft pre-formatted for <strong className="text-ink">{emailDraftNotice.recipient}</strong> with subject:{" "}
            <span className="font-mono text-[11px] text-ink block mt-0.5 truncate bg-panel/60 px-2 py-1 border border-line">
              {emailDraftNotice.subject}
            </span>
          </p>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={async () => {
                const fullText = `To: ${emailDraftNotice.recipient}\nSubject: ${emailDraftNotice.subject}\n\n${emailDraftNotice.body}`;
                try {
                  await navigator.clipboard.writeText(fullText);
                  setEmailDraftNotice((prev) => (prev ? { ...prev, copied: true } : null));
                } catch {}
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono font-medium rounded-[2px] border border-brand bg-brand text-brand-ink hover:bg-brand-hover cursor-pointer shadow-sm transition-colors"
            >
              <Copy className="h-3 w-3" />
              <span>{emailDraftNotice.copied ? "Draft Copied to Clipboard ✓" : "Copy Draft to Clipboard"}</span>
            </button>

            <a
              href={`mailto:${emailDraftNotice.recipient}?subject=${encodeURIComponent(
                emailDraftNotice.subject
              )}&body=${encodeURIComponent(emailDraftNotice.body)}`}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono font-medium rounded-[2px] border border-line-strong bg-panel text-ink hover:border-brand hover:text-brand cursor-pointer transition-colors"
            >
              <ExternalLink className="h-3 w-3" />
              <span>Open in Mail App</span>
            </a>
          </div>

          {emailDraftNotice.copied && (
            <p className="text-[11px] text-brand font-medium">
              ✓ Full subject and message body copied to clipboard. You can paste directly into any webmail or client.
            </p>
          )}
        </div>
      )}

      {/* Action Buttons */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-2">
        <button
          type="submit"
          disabled={status === "sending"}
          className="flex-1 inline-flex min-h-12 items-center justify-center gap-2 bg-brand text-brand-ink px-6 py-3 font-heading text-xs font-bold uppercase tracking-wider hover:bg-brand-hover active:scale-[0.99] transition-all disabled:opacity-60 shadow-lg cursor-pointer"
        >
          {status === "sending" ? (
            <>
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-brand-ink border-t-transparent" />
              <span>Sending Message...</span>
            </>
          ) : (
            <>
              <span>Send Message</span>
              <Send className="h-3.5 w-3.5" />
            </>
          )}
        </button>

        <button
          type="button"
          onClick={handleOpenEmailDraft}
          className="inline-flex min-h-12 items-center justify-center gap-2 border border-line-strong bg-panel-2 px-5 py-3 font-heading text-xs font-semibold uppercase tracking-wider text-ink hover:border-brand hover:text-brand transition-colors cursor-pointer"
          title="Open email draft pre-filled with your message"
        >
          <Mail className="h-3.5 w-3.5" />
          <span>Prepare Email Draft</span>
        </button>
      </div>

      {/* Bottom Privacy & Notice */}
      <p className="text-[11px] text-ink-subtle text-center sm:text-left leading-relaxed">
        By submitting, you agree to direct correspondence from EDEN BOUNTY SDN. BHD. regarding your inquiry. We uphold institutional confidentiality.
      </p>
    </form>
  );
}
