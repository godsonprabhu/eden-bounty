import { businessDivisions } from "@/data/divisions";

export type NavVariant = "link" | "outline" | "primary";

export interface NavLink {
  title: string;
  href: string;
  description?: string;
}

export interface NavColumn {
  heading: string;
  links: NavLink[];
}

export interface NavMenuItem {
  title: string;
  href: string;
  index: string;
  /** Short line shown on the left of the mega-menu panel. */
  intro?: string;
  /** Items without columns are plain links (no dropdown panel). */
  columns?: NavColumn[];
}

/** Canonical route of the Request for Quotation page. */
export const RFQ_HREF = "/rfq";

/** Canonical route of the dedicated Contact page. */
export const CONTACT_HREF = "/contact";

/** Splits the active services (single source of truth: data/divisions.ts) into menu columns. */
function divisionColumns(perColumn = 4): NavColumn[] {
  const columns: NavColumn[] = [];
  for (let i = 0; i < businessDivisions.length; i += perColumn) {
    columns.push({
      heading: i === 0 ? "Commercial services" : " ",
      links: businessDivisions.slice(i, i + perColumn).map((d) => ({
        title: d.name,
        href: `/services/${d.id}`,
      })),
    });
  }
  return columns;
}

export const SITE_MENU: NavMenuItem[] = [
  { title: "Home", href: "/", index: "00" },
  {
    title: "About",
    href: "/about",
    index: "01",
    intro: "Who we are, how we are organised and the standards we trade by.",
    columns: [
      {
        heading: "The company",
        links: [
          { title: "Company Overview", href: "/about#overview", description: "The registered entity and what it does" },
          { title: "Vision & Mission", href: "/about#vision-mission", description: "What we work towards" },
        ],
      },
      {
        heading: "Organisation",
        links: [
          { title: "Management / Leadership", href: "/about#leadership", description: "How the company is directed" },
          { title: "Company Structure", href: "/about#structure", description: "Corporate record and services" },
        ],
      },
    ],
  },
  {
    title: "Services",
    href: "/services",
    index: "02",
    intro: "Wholesale trading organised into commercial services, handled through one commercial desk.",
    columns: [
      ...divisionColumns(),
      {
        heading: "Enquiries",
        links: [
          { title: "All services", href: "/services", description: "Overview of every active service" },
          { title: "Request a quotation", href: RFQ_HREF, description: "Send an RFQ for the right service" },
        ],
      },
    ],
  },
  {
    title: "Investors",
    href: "/investors/login",
    index: "03",
    intro: "Confirmed corporate disclosures and secure reporting dashboard for verified stakeholders.",
    columns: [
      {
        heading: "Investor relations",
        links: [
          { title: "Investor Overview", href: "/investors/login", description: "Corporate identity and key facts (Sign in required)" },
          { title: "Portal Showcase (10 Modules)", href: "/investors/login", description: "Secured reporting modules overview" },
          { title: "Investor Login", href: "/investors/login", description: "Secure access to your investor dashboard" },
        ],
      },
      {
        heading: "Financial disclosures",
        links: [
          { title: "Financial Highlights", href: "/investors/login", description: "Consolidated metrics & valuation" },
          { title: "Financial Statements", href: "/investors/login", description: "Quarterly & annual audited accounts" },
          { title: "Annual Reports", href: "/investors/login", description: "Published annual reports archive" },
          { title: "Investor Kit", href: "/investors/login", description: "Consolidated annual bundles" },
          { title: "Announcements", href: "/investors/login", description: "Disclosures & shipping news" },
        ],
      },
      {
        heading: "Governance & distributions",
        links: [
          { title: "Presentations", href: "/investors/login", description: "Quarterly earnings & video decks" },
          { title: "Shareholder Meetings", href: "/investors/login", description: "AGM notices, voting & minutes" },
          { title: "Dividend Information", href: "/investors/login", description: "Payout policy & 2003–2026 history" },
          { title: "IR Calendar", href: "/investors/login", description: "Earnings calls & analyst briefings" },
          { title: "Investor Alerts", href: "/investors/login", description: "Email notifications & filings" },
        ],
      },
    ],
  },
];

/** Action buttons shown beside the menu. */
export const SITE_ACTIONS: Array<{ title: string; href: string; variant: Exclude<NavVariant, "link"> }> = [
  { title: "Login", href: "/login", variant: "outline" },
  { title: "Contact", href: CONTACT_HREF, variant: "primary" },
];

/** Flat list used by the footer. Preserves Investor reference linking to the Investor Login page. */
export const SITE_NAV: Array<{ title: string; href: string; index: string; variant: NavVariant }> = [
  ...SITE_MENU.map((m) => ({ title: m.title, href: m.href, index: m.index, variant: "link" as const })),
  { title: "Login", href: "/login", index: "04", variant: "outline" },
  { title: "Contact", href: CONTACT_HREF, index: "05", variant: "primary" },
];
