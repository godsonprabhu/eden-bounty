import { z } from "zod";

// ----------------------------------------------------------------------
// URL parsing
// ----------------------------------------------------------------------

export interface ResolvedCmsResource {
  table: string;
  id?: string;
  action?: string;
  investorId?: string;
}

export function resolveResource(slug: string[]): ResolvedCmsResource | null {
  if (slug[0] === "company" && slug[1]) {
    const table = CMS_RESOURCES_BY_SLUG[`company/${slug[1]}`];
    if (table) {
      return { table, id: slug[2], action: slug[3] };
    }
    return null;
  }
  if (slug[0] === "investors" && slug[1] && (slug[2] === "kit-documents" || slug[2] === "dividends")) {
    const table = CMS_RESOURCES_BY_SLUG[slug[2]];
    if (table) {
      return { table, investorId: slug[1], id: slug[3], action: slug[4] };
    }
    return null;
  }
  const table = CMS_RESOURCES_BY_SLUG[slug[0]];
  if (table) {
    return { table, id: slug[1], action: slug[2] };
  }
  return null;
}

// ----------------------------------------------------------------------
// Resource configuration
// ----------------------------------------------------------------------

export interface CmsResourceConfig {
  table: string;
  idColumn: string;
  getColumns: string[];
  insertableFields: string[];
  updatableFields: string[];
  deletable: boolean;
  requireSuperAdmin: boolean;
  investorScoped: boolean;
  insertSchema: z.ZodTypeAny;
  updateSchema: z.ZodTypeAny;
}

// Helper to build schemas with strict unknown-field rejection.
function insertSchema(fields: Record<string, z.ZodTypeAny>) {
  return z.object(fields).strict();
}

function updateSchema(fields: Record<string, z.ZodTypeAny>) {
  return z.object(fields).partial().strict();
}

// Common field definitions.
const nullableString = z.string().optional().nullable();
const nullableNumber = z.coerce.number().optional().nullable();
const nullableStringArray = z.array(z.string()).optional().nullable();
const nullableStringRecord = z.record(z.string(), z.unknown()).optional().nullable();

// ----------------------------------------------------------------------
// investor_content
// ----------------------------------------------------------------------

const investorContentInsert = insertSchema({
  section: z.string().min(1).max(200),
  title: z.string().min(1).max(500),
  financial_year: nullableNumber,
  fiscal_year: nullableNumber,
  category: nullableString,
  description: z.string().max(5000).optional().nullable(),
  subtitle: nullableString,
  quarter: nullableString,
  metrics: nullableStringRecord,
  agenda: z.string().max(5000).optional().nullable(),
  event_date: z.string().datetime().optional().nullable(),
  published_date: z.string().datetime().optional().nullable(),
  effective_date: z.string().datetime().optional().nullable(),
  priority: z.string().max(50).optional().nullable(),
  status: z.string().max(50).optional().nullable(),
  is_published: z.boolean().optional(),
  document_url: nullableString,
  document_filename: z.string().max(255).optional().nullable(),
  document_size: z.string().max(50).optional().nullable(),
  cover_image_url: nullableString,
  display_order: z.coerce.number().int().min(0).optional().nullable(),
  is_private: z.boolean().optional(),
});

const investorContentUpdate = updateSchema({
  section: z.string().min(1).max(200),
  title: z.string().min(1).max(500),
  financial_year: nullableNumber,
  fiscal_year: nullableNumber,
  category: nullableString,
  description: z.string().max(5000).optional().nullable(),
  subtitle: nullableString,
  quarter: nullableString,
  metrics: nullableStringRecord,
  agenda: z.string().max(5000).optional().nullable(),
  event_date: z.string().datetime().optional().nullable(),
  published_date: z.string().datetime().optional().nullable(),
  effective_date: z.string().datetime().optional().nullable(),
  priority: z.string().max(50).optional().nullable(),
  status: z.string().max(50).optional().nullable(),
  is_published: z.boolean().optional(),
  document_url: nullableString,
  document_filename: z.string().max(255).optional().nullable(),
  document_size: z.string().max(50).optional().nullable(),
  cover_image_url: nullableString,
  display_order: z.coerce.number().int().min(0).optional().nullable(),
  is_private: z.boolean().optional(),
});

export const investorContentResource: CmsResourceConfig = {
  table: "investor_content",
  idColumn: "id",
  getColumns: [
    "id", "section", "title", "financial_year", "fiscal_year", "category", "description",
    "subtitle", "quarter", "metrics", "agenda", "event_date", "published_date",
    "effective_date", "priority", "status", "is_published", "document_url",
    "document_filename", "document_size", "cover_image_url", "display_order",
    "is_private", "migration_status", "has_document", "published_at", "created_at", "updated_at",
  ],
  insertableFields: [
    "section", "title", "financial_year", "fiscal_year", "category", "description",
    "subtitle", "quarter", "metrics", "agenda", "event_date", "published_date",
    "effective_date", "priority", "status", "is_published", "document_url",
    "document_filename", "document_size", "cover_image_url", "display_order", "is_private",
  ],
  updatableFields: [
    "section", "title", "financial_year", "fiscal_year", "category", "description",
    "subtitle", "quarter", "metrics", "agenda", "event_date", "published_date",
    "effective_date", "priority", "status", "is_published", "document_url",
    "document_filename", "document_size", "cover_image_url", "display_order", "is_private",
  ],
  deletable: true,
  requireSuperAdmin: false,
  investorScoped: false,
  insertSchema: investorContentInsert,
  updateSchema: investorContentUpdate,
};

// ----------------------------------------------------------------------
// services
// ----------------------------------------------------------------------

const servicesInsert = insertSchema({
  code: z.string().max(100).optional().nullable(),
  name: z.string().min(1).max(200),
  sector: nullableString,
  accent_color: nullableString,
  image: z.string().min(1).max(2000),
  images: nullableStringArray,
  description: z.string().min(1).max(10000),
  scope_focus: nullableString,
  highlights: nullableStringArray,
  capabilities: nullableStringArray,
  product_offerings: nullableStringArray,
  packaging_options: nullableStringArray,
  specifications: nullableStringRecord,
  target_customers: nullableStringArray,
  applications: nullableStringArray,
  documents: nullableStringRecord,
  display_order: z.coerce.number().int().min(0).optional().nullable(),
  is_active: z.boolean().optional(),
});

const servicesUpdate = updateSchema({
  code: z.string().max(100).optional().nullable(),
  name: z.string().min(1).max(200),
  sector: nullableString,
  accent_color: nullableString,
  image: z.string().min(1).max(2000),
  images: nullableStringArray,
  description: z.string().min(1).max(10000),
  scope_focus: nullableString,
  highlights: nullableStringArray,
  capabilities: nullableStringArray,
  product_offerings: nullableStringArray,
  packaging_options: nullableStringArray,
  specifications: nullableStringRecord,
  target_customers: nullableStringArray,
  applications: nullableStringArray,
  documents: nullableStringRecord,
  display_order: z.coerce.number().int().min(0).optional().nullable(),
  is_active: z.boolean().optional(),
});

export const servicesResource: CmsResourceConfig = {
  table: "services",
  idColumn: "id",
  getColumns: [
    "id", "code", "name", "sector", "accent_color", "image", "images", "description",
    "scope_focus", "highlights", "capabilities", "product_offerings", "packaging_options",
    "specifications", "target_customers", "applications", "documents", "display_order",
    "is_active", "created_at", "updated_at",
  ],
  insertableFields: [
    "code", "name", "sector", "accent_color", "image", "images", "description",
    "scope_focus", "highlights", "capabilities", "product_offerings", "packaging_options",
    "specifications", "target_customers", "applications", "documents", "display_order", "is_active",
  ],
  updatableFields: [
    "code", "name", "sector", "accent_color", "image", "images", "description",
    "scope_focus", "highlights", "capabilities", "product_offerings", "packaging_options",
    "specifications", "target_customers", "applications", "documents", "display_order", "is_active",
  ],
  deletable: true,
  requireSuperAdmin: false,
  investorScoped: false,
  insertSchema: servicesInsert,
  updateSchema: servicesUpdate,
};

// ----------------------------------------------------------------------
// company_settings
// ----------------------------------------------------------------------

const companySettingsInsert = insertSchema({
  legal_name: z.string().min(1).max(200),
  registration_number: z.string().min(1).max(100),
  description: nullableString,
  about: nullableString,
  mission: nullableString,
  vision: nullableString,
  core_values: nullableStringRecord,
  registered_address: nullableString,
  office_address: nullableString,
  corporate_email: z.string().email().optional().nullable(),
  telephone: z.string().max(50).optional().nullable(),
  other_contacts: nullableStringRecord,
  website: z.string().url().optional().nullable(),
  enquiry_contact: nullableStringRecord,
  incorporation_details: nullableString,
  media: nullableStringRecord,
});

const companySettingsUpdate = updateSchema({
  legal_name: z.string().min(1).max(200),
  registration_number: z.string().min(1).max(100),
  description: nullableString,
  about: nullableString,
  mission: nullableString,
  vision: nullableString,
  core_values: nullableStringRecord,
  registered_address: nullableString,
  office_address: nullableString,
  corporate_email: z.string().email().optional().nullable(),
  telephone: z.string().max(50).optional().nullable(),
  other_contacts: nullableStringRecord,
  website: z.string().url().optional().nullable(),
  enquiry_contact: nullableStringRecord,
  incorporation_details: nullableString,
  media: nullableStringRecord,
});

export const companySettingsResource: CmsResourceConfig = {
  table: "company_settings",
  idColumn: "id",
  getColumns: [
    "id", "legal_name", "registration_number", "description", "about", "mission", "vision",
    "core_values", "registered_address", "office_address", "corporate_email", "telephone",
    "other_contacts", "website", "enquiry_contact", "incorporation_details", "media", "updated_at",
  ],
  insertableFields: [
    "legal_name", "registration_number", "description", "about", "mission", "vision",
    "core_values", "registered_address", "office_address", "corporate_email", "telephone",
    "other_contacts", "website", "enquiry_contact", "incorporation_details", "media",
  ],
  updatableFields: [
    "legal_name", "registration_number", "description", "about", "mission", "vision",
    "core_values", "registered_address", "office_address", "corporate_email", "telephone",
    "other_contacts", "website", "enquiry_contact", "incorporation_details", "media",
  ],
  deletable: false,
  requireSuperAdmin: true,
  investorScoped: false,
  insertSchema: companySettingsInsert,
  updateSchema: companySettingsUpdate,
};

// ----------------------------------------------------------------------
// directors
// ----------------------------------------------------------------------

const directorsInsert = insertSchema({
  full_name: z.string().min(1).max(200),
  designation: z.string().min(1).max(200),
  category: z.string().min(1).max(100),
  photo_url: nullableString,
  photo_storage_key: nullableString,
  bio: z.string().max(10000).optional().nullable(),
  experience: nullableString,
  linkedin_url: nullableString,
  display_order: z.coerce.number().int().min(0).optional().nullable(),
  is_active: z.boolean().optional(),
});

const directorsUpdate = updateSchema({
  full_name: z.string().min(1).max(200),
  designation: z.string().min(1).max(200),
  category: z.string().min(1).max(100),
  photo_url: nullableString,
  photo_storage_key: nullableString,
  bio: z.string().max(10000).optional().nullable(),
  experience: nullableString,
  linkedin_url: nullableString,
  display_order: z.coerce.number().int().min(0).optional().nullable(),
  is_active: z.boolean().optional(),
});

export const directorsResource: CmsResourceConfig = {
  table: "directors",
  idColumn: "id",
  getColumns: [
    "id", "full_name", "designation", "category", "photo_url", "photo_storage_key", "bio",
    "experience", "linkedin_url", "display_order", "is_active", "created_at", "updated_at",
  ],
  insertableFields: [
    "full_name", "designation", "category", "photo_url", "photo_storage_key", "bio",
    "experience", "linkedin_url", "display_order", "is_active",
  ],
  updatableFields: [
    "full_name", "designation", "category", "photo_url", "photo_storage_key", "bio",
    "experience", "linkedin_url", "display_order", "is_active",
  ],
  deletable: true,
  requireSuperAdmin: true,
  investorScoped: false,
  insertSchema: directorsInsert,
  updateSchema: directorsUpdate,
};

// ----------------------------------------------------------------------
// investor_comments
// ----------------------------------------------------------------------

const investorCommentsInsert = insertSchema({
  subject: z.string().min(2).max(200),
  comment: z.string().min(2).max(5000),
  status: z.enum(["NEW", "REVIEWED", "REPLIED"]).optional(),
});

const investorCommentsUpdate = updateSchema({
  subject: z.string().min(2).max(200),
  comment: z.string().min(2).max(5000),
  status: z.enum(["NEW", "REVIEWED", "REPLIED"]).optional(),
  admin_notes: z.string().max(5000).optional().nullable(),
});

export const investorCommentsResource: CmsResourceConfig = {
  table: "investor_comments",
  idColumn: "id",
  getColumns: [
    "id", "investor_id", "subject", "comment", "status", "admin_notes", "created_at", "updated_at",
  ],
  insertableFields: ["subject", "comment", "status"],
  updatableFields: ["status", "admin_notes"],
  deletable: true,
  requireSuperAdmin: false,
  investorScoped: true,
  insertSchema: investorCommentsInsert,
  updateSchema: investorCommentsUpdate,
};

// ----------------------------------------------------------------------
// investor_kit_documents
// ----------------------------------------------------------------------

const investorKitDocumentsInsert = insertSchema({
  title: z.string().min(1).max(200),
  description: nullableString,
  category: z.string().min(1).max(100),
  financial_year: nullableNumber,
  document_url: nullableString,
  document_filename: z.string().max(255).optional().nullable(),
  document_size: z.string().max(50).optional().nullable(),
  is_published: z.boolean().optional(),
  display_order: z.coerce.number().int().min(0).optional().nullable(),
});

const investorKitDocumentsUpdate = updateSchema({
  title: z.string().min(1).max(200),
  description: nullableString,
  category: z.string().min(1).max(100),
  financial_year: nullableNumber,
  document_url: nullableString,
  document_filename: z.string().max(255).optional().nullable(),
  document_size: z.string().max(50).optional().nullable(),
  is_published: z.boolean().optional(),
  display_order: z.coerce.number().int().min(0).optional().nullable(),
});

export const investorKitDocumentsResource: CmsResourceConfig = {
  table: "investor_kit_documents",
  idColumn: "id",
  getColumns: [
    "id", "investor_id", "title", "description", "category", "financial_year", "document_url",
    "document_filename", "document_size", "is_published", "published_at", "display_order",
    "created_at", "updated_at",
  ],
  insertableFields: [
    "title", "description", "category", "financial_year", "document_url", "document_filename",
    "document_size", "is_published", "display_order",
  ],
  updatableFields: [
    "title", "description", "category", "financial_year", "document_url", "document_filename",
    "document_size", "is_published", "display_order",
  ],
  deletable: true,
  requireSuperAdmin: false,
  investorScoped: true,
  insertSchema: investorKitDocumentsInsert,
  updateSchema: investorKitDocumentsUpdate,
};

// ----------------------------------------------------------------------
// investor_dividends
// ----------------------------------------------------------------------

const investorDividendsInsert = insertSchema({
  financial_year: z.coerce.number().int().min(1900).max(2100),
  period: z.string().min(1).max(50),
  dividend_rate: nullableString,
  gross_amount: z.coerce.number().optional().nullable(),
  net_amount: z.coerce.number().optional().nullable(),
  currency: z.string().min(1).max(10),
  payout_policy: z.string().max(100).optional().nullable(),
  status: z.string().max(50).optional().nullable(),
  declaration_date: z.string().datetime().optional().nullable(),
  record_date: z.string().datetime().optional().nullable(),
  payment_date: z.string().datetime().optional().nullable(),
  description: z.string().max(5000).optional().nullable(),
  document_url: nullableString,
  document_filename: z.string().max(255).optional().nullable(),
  document_size: z.string().max(50).optional().nullable(),
  is_published: z.boolean().optional(),
  display_order: z.coerce.number().int().min(0).optional().nullable(),
});

const investorDividendsUpdate = updateSchema({
  financial_year: z.coerce.number().int().min(1900).max(2100),
  period: z.string().min(1).max(50),
  dividend_rate: nullableString,
  gross_amount: z.coerce.number().optional().nullable(),
  net_amount: z.coerce.number().optional().nullable(),
  currency: z.string().min(1).max(10),
  payout_policy: z.string().max(100).optional().nullable(),
  status: z.string().max(50).optional().nullable(),
  declaration_date: z.string().datetime().optional().nullable(),
  record_date: z.string().datetime().optional().nullable(),
  payment_date: z.string().datetime().optional().nullable(),
  description: z.string().max(5000).optional().nullable(),
  document_url: nullableString,
  document_filename: z.string().max(255).optional().nullable(),
  document_size: z.string().max(50).optional().nullable(),
  is_published: z.boolean().optional(),
  display_order: z.coerce.number().int().min(0).optional().nullable(),
});

export const investorDividendsResource: CmsResourceConfig = {
  table: "investor_dividends",
  idColumn: "id",
  getColumns: [
    "id", "investor_id", "financial_year", "period", "dividend_rate", "gross_amount", "net_amount",
    "currency", "payout_policy", "status", "declaration_date", "record_date", "payment_date",
    "description", "document_url", "document_filename", "document_size", "is_published",
    "display_order", "created_at", "updated_at",
  ],
  insertableFields: [
    "financial_year", "period", "dividend_rate", "gross_amount", "net_amount", "currency",
    "payout_policy", "status", "declaration_date", "record_date", "payment_date", "description",
    "document_url", "document_filename", "document_size", "is_published", "display_order",
  ],
  updatableFields: [
    "financial_year", "period", "dividend_rate", "gross_amount", "net_amount", "currency",
    "payout_policy", "status", "declaration_date", "record_date", "payment_date", "description",
    "document_url", "document_filename", "document_size", "is_published", "display_order",
  ],
  deletable: true,
  requireSuperAdmin: true,
  investorScoped: true,
  insertSchema: investorDividendsInsert,
  updateSchema: investorDividendsUpdate,
};

// ----------------------------------------------------------------------
// Resource registry
// ----------------------------------------------------------------------

// portal_users is intentionally NOT included.
export const CMS_RESOURCES: Record<string, CmsResourceConfig> = {
  investor_content: investorContentResource,
  services: servicesResource,
  company_settings: companySettingsResource,
  directors: directorsResource,
  investor_comments: investorCommentsResource,
  investor_kit_documents: investorKitDocumentsResource,
  investor_dividends: investorDividendsResource,
};

// Slug key -> table name mapping (used by resolveResource).
export const CMS_RESOURCES_BY_SLUG: Record<string, string> = {
  "investor-content": "investor_content",
  services: "services",
  "company/profile": "company_settings",
  "company/directors": "directors",
  "investor-comments": "investor_comments",
  "kit-documents": "investor_kit_documents",
  dividends: "investor_dividends",
};

export function getResource(table: string): CmsResourceConfig | null {
  return CMS_RESOURCES[table] ?? null;
}

// Server-controlled fields that clients must never supply.
export const SERVER_CONTROLLED_FIELDS = new Set([
  "id",
  "investor_id",
  "customer_id",
  "user_id",
  "role",
  "is_active",
  "archived_at",
  "created_at",
  "updated_at",
  "password_hash",
  "email",
]);

export function stripServerControlledFields(body: unknown): Record<string, unknown> {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return {};
  }
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(body as Record<string, unknown>)) {
    if (!SERVER_CONTROLLED_FIELDS.has(key)) {
      result[key] = value;
    }
  }
  return result;
}
