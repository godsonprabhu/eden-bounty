export interface FinancialMetric {
  name: string;
  unit?: string;
  y2026: string;
  y2025: string;
  y2024: string;
  y2023: string;
  y2022: string;
  isTotal?: boolean;
}

export interface SharePriceMetric {
  name: string;
  d2026: string;
  d2025: string;
  d2024: string;
  d2023: string;
  d2022: string;
}

export const FINANCIAL_HIGHLIGHTS_DATA = {
  periods: [
    { year: "2026*", date: "30/09/2026" },
    { year: "2025*", date: "31/12/2025" },
    { year: "2024*", date: "31/12/2024" },
    { year: "2023*", date: "31/12/2023" },
    { year: "2022*", date: "31/12/2022" },
  ],
  financialStatements: [
    { name: "Assets", y2026: "31,958.31", y2025: "25,832.97", y2024: "26,208.28", y2023: "24,345.82", y2022: "24,303.96" },
    { name: "Liabilities", y2026: "15,081.46", y2025: "10,851.16", y2024: "9,344.74", y2023: "8,100.07", y2022: "7,841.16" },
    { name: "Equity", y2026: "16,876.81", y2025: "14,981.77", y2024: "16,863.49", y2023: "16,245.71", y2022: "16,462.77", isTotal: true },
    { name: "Paid-up Capital", y2026: "1,559.29", y2025: "1,559.29", y2024: "1,559.29", y2023: "1,559.29", y2022: "1,559.29" },
    { name: "Revenue", y2026: "5,532.79", y2025: "5,335.62", y2024: "6,267.15", y2023: "5,192.98", y2022: "9,146.64" },
    { name: "Profit (Loss) from Other Activities", y2026: "21.46", y2025: "20.93", y2024: "20.29", y2023: "21.22", y2022: "29.13" },
    { name: "Net Profit", y2026: "1,355.59", y2025: "413.85", y2024: "1,468.28", y2023: "709.60", y2022: "4,850.79", isTotal: true },
    { name: "EPS", y2026: "0.91", y2025: "0.27", y2024: "0.94", y2023: "0.46", y2022: "3.11" },
    { name: "ROA (%)**", y2026: "8.73", y2025: "3.96", y2024: "8.04", y2023: "4.91", y2022: "21.99" },
    { name: "ROE (%)**", y2026: "10.62", y2025: "2.60", y2024: "8.87", y2023: "4.34", y2022: "31.47" },
    { name: "Net Profit Margin (%)", y2026: "24.50", y2025: "7.76", y2024: "23.43", y2023: "13.66", y2022: "53.03" },
  ] as FinancialMetric[],
  marketPriceDates: ["03/11/2026", "30/12/2025", "30/12/2024", "28/12/2023", "30/12/2022"],
  marketPriceMetrics: [
    { name: "Last Price", d2026: "8.95", d2025: "6.05", d2024: "6.75", d2023: "8.65", d2022: "16.10" },
    { name: "Market Cap.", d2026: "13,955.66", d2025: "9,433.72", d2024: "10,525.22", d2023: "13,487.87", d2022: "25,104.60" },
  ] as SharePriceMetric[],
  valuationDates: ["30/09/2026", "30/09/2025", "30/09/2024", "30/09/2023", "30/09/2022"],
  valuationMetrics: [
    { name: "P/E", d2026: "7.81", d2025: "28.23", d2024: "7.18", d2023: "13.33", d2022: "4.13" },
    { name: "P/BV", d2026: "0.79", d2025: "0.59", d2024: "0.66", d2023: "0.78", d2022: "1.38" },
    { name: "Book Value per Share", d2026: "11.37", d2025: "10.20", d2024: "10.22", d2023: "11.04", d2022: "11.70" },
    { name: "Dividend Yield (%)", d2026: "4.48", d2025: "6.94", d2024: "3.70", d2023: "20.23", d2022: "10.87" },
  ] as SharePriceMetric[],
  notes: [
    "* Based on consolidated financial statements.",
    "** Annualized returns based on weighted average shares and equity."
  ],
};

export interface QuarterDocument {
  hasFS: boolean;
  hasChanges: boolean;
  fsTitle?: string;
  changesTitle?: string;
}

export interface YearFinancialStatement {
  year: number;
  q1: QuarterDocument;
  q2: QuarterDocument;
  q3: QuarterDocument;
  annual: QuarterDocument;
}

export const FINANCIAL_STATEMENTS_DATA: YearFinancialStatement[] = [
  { year: 2026, q1: { hasFS: true, hasChanges: false }, q2: { hasFS: true, hasChanges: false }, q3: { hasFS: true, hasChanges: false }, annual: { hasFS: false, hasChanges: false } },
  { year: 2025, q1: { hasFS: true, hasChanges: false }, q2: { hasFS: true, hasChanges: false }, q3: { hasFS: true, hasChanges: false }, annual: { hasFS: true, hasChanges: false } },
  { year: 2024, q1: { hasFS: true, hasChanges: false }, q2: { hasFS: true, hasChanges: false }, q3: { hasFS: true, hasChanges: false }, annual: { hasFS: true, hasChanges: false } },
  { year: 2023, q1: { hasFS: true, hasChanges: false }, q2: { hasFS: true, hasChanges: false }, q3: { hasFS: true, hasChanges: false }, annual: { hasFS: true, hasChanges: false } },
  { year: 2022, q1: { hasFS: true, hasChanges: false }, q2: { hasFS: true, hasChanges: false }, q3: { hasFS: true, hasChanges: false }, annual: { hasFS: true, hasChanges: false } },
  { year: 2021, q1: { hasFS: true, hasChanges: false }, q2: { hasFS: true, hasChanges: false }, q3: { hasFS: true, hasChanges: false }, annual: { hasFS: true, hasChanges: false } },
  { year: 2020, q1: { hasFS: true, hasChanges: false }, q2: { hasFS: true, hasChanges: false }, q3: { hasFS: true, hasChanges: false }, annual: { hasFS: true, hasChanges: false } },
  { year: 2019, q1: { hasFS: true, hasChanges: true }, q2: { hasFS: true, hasChanges: true }, q3: { hasFS: true, hasChanges: true }, annual: { hasFS: true, hasChanges: false } },
  { year: 2018, q1: { hasFS: true, hasChanges: true }, q2: { hasFS: true, hasChanges: true }, q3: { hasFS: true, hasChanges: true }, annual: { hasFS: true, hasChanges: true } },
  { year: 2017, q1: { hasFS: true, hasChanges: true }, q2: { hasFS: true, hasChanges: true }, q3: { hasFS: true, hasChanges: true }, annual: { hasFS: true, hasChanges: true } },
  { year: 2016, q1: { hasFS: true, hasChanges: true }, q2: { hasFS: true, hasChanges: true }, q3: { hasFS: true, hasChanges: true }, annual: { hasFS: true, hasChanges: true } },
  { year: 2015, q1: { hasFS: true, hasChanges: true }, q2: { hasFS: true, hasChanges: true }, q3: { hasFS: true, hasChanges: true }, annual: { hasFS: true, hasChanges: true } },
  { year: 2014, q1: { hasFS: true, hasChanges: true }, q2: { hasFS: true, hasChanges: true }, q3: { hasFS: true, hasChanges: true }, annual: { hasFS: true, hasChanges: true } },
  { year: 2013, q1: { hasFS: true, hasChanges: true }, q2: { hasFS: true, hasChanges: true }, q3: { hasFS: true, hasChanges: true }, annual: { hasFS: true, hasChanges: true } },
  { year: 2012, q1: { hasFS: true, hasChanges: true }, q2: { hasFS: true, hasChanges: true }, q3: { hasFS: true, hasChanges: true }, annual: { hasFS: true, hasChanges: true } },
  { year: 2011, q1: { hasFS: true, hasChanges: true }, q2: { hasFS: true, hasChanges: true }, q3: { hasFS: true, hasChanges: true }, annual: { hasFS: true, hasChanges: true } },
  { year: 2010, q1: { hasFS: true, hasChanges: false }, q2: { hasFS: true, hasChanges: false }, q3: { hasFS: true, hasChanges: false }, annual: { hasFS: true, hasChanges: false } },
  { year: 2009, q1: { hasFS: true, hasChanges: false }, q2: { hasFS: true, hasChanges: false }, q3: { hasFS: true, hasChanges: false }, annual: { hasFS: true, hasChanges: false } },
  { year: 2008, q1: { hasFS: true, hasChanges: false }, q2: { hasFS: true, hasChanges: false }, q3: { hasFS: true, hasChanges: false }, annual: { hasFS: true, hasChanges: false } },
  { year: 2007, q1: { hasFS: true, hasChanges: false }, q2: { hasFS: true, hasChanges: false }, q3: { hasFS: true, hasChanges: false }, annual: { hasFS: true, hasChanges: false } },
  { year: 2006, q1: { hasFS: true, hasChanges: false }, q2: { hasFS: true, hasChanges: false }, q3: { hasFS: true, hasChanges: false }, annual: { hasFS: true, hasChanges: false } },
  { year: 2005, q1: { hasFS: true, hasChanges: false }, q2: { hasFS: true, hasChanges: false }, q3: { hasFS: true, hasChanges: false }, annual: { hasFS: true, hasChanges: false } },
  { year: 2004, q1: { hasFS: true, hasChanges: false }, q2: { hasFS: true, hasChanges: false }, q3: { hasFS: true, hasChanges: false }, annual: { hasFS: true, hasChanges: false } },
  { year: 2003, q1: { hasFS: true, hasChanges: false }, q2: { hasFS: true, hasChanges: false }, q3: { hasFS: true, hasChanges: false }, annual: { hasFS: true, hasChanges: false } },
  { year: 2002, q1: { hasFS: true, hasChanges: false }, q2: { hasFS: true, hasChanges: false }, q3: { hasFS: true, hasChanges: false }, annual: { hasFS: true, hasChanges: false } },
  { year: 2001, q1: { hasFS: true, hasChanges: false }, q2: { hasFS: true, hasChanges: false }, q3: { hasFS: true, hasChanges: false }, annual: { hasFS: true, hasChanges: false } },
];

export interface AnnualReportItem {
  year: number;
  title: string;
  subtitle: string;
  fileSize: string;
  themeGradient: string;
  accentColor: string;
  highlights: string[];
}

export const ANNUAL_REPORTS_DATA: AnnualReportItem[] = [
  {
    year: 2025,
    title: "Form 56-1 One Report",
    subtitle: "Consolidated Annual Registration Statement 2025",
    fileSize: "24.8 MB",
    themeGradient: "from-sky-900 via-emerald-950 to-neutral-900",
    accentColor: "#059669",
    highlights: ["Global wholesale volume expansion", "Integrated supply chain milestones", "Carbon & fleet efficiency indicators"],
  },
  {
    year: 2024,
    title: "Form 56-1 One Report",
    subtitle: "Consolidated Annual Registration Statement 2024",
    fileSize: "21.4 MB",
    themeGradient: "from-indigo-950 via-blue-950 to-neutral-900",
    accentColor: "#2563EB",
    highlights: ["Commercial trading desk deployment", "Capital expenditure optimization", "Operational risk framework"],
  },
  {
    year: 2023,
    title: "Form 56-1 One Report",
    subtitle: "Consolidated Annual Registration Statement 2023",
    fileSize: "19.8 MB",
    themeGradient: "from-amber-950 via-orange-950 to-neutral-900",
    accentColor: "#D97706",
    highlights: ["Post-pandemic logistics realignment", "Key commercial counterparty expansion", "Treasury resilience"],
  },
  {
    year: 2022,
    title: "Form 56-1 One Report",
    subtitle: "Consolidated Annual Registration Statement 2022",
    fileSize: "18.2 MB",
    themeGradient: "from-rose-950 via-red-950 to-neutral-900",
    accentColor: "#E11D48",
    highlights: ["Record 4,850M Net Profit cycle", "Strategic dividend distribution", "Debt de-leveraging completion"],
  },
  {
    year: 2021,
    title: "Form 56-1 One Report",
    subtitle: "Consolidated Annual Registration Statement 2021",
    fileSize: "16.5 MB",
    themeGradient: "from-teal-950 via-cyan-950 to-neutral-900",
    accentColor: "#0D9488",
    highlights: ["Global freight rebound performance", "Restructuring and dividend resumption", "Sustainable vessel governance"],
  },
  {
    year: 2020,
    title: "Annual Report 2020",
    subtitle: "Annual Corporate Report & Audited Accounts",
    fileSize: "15.1 MB",
    themeGradient: "from-cyan-950 via-slate-900 to-neutral-900",
    accentColor: "#0284C7",
    highlights: ["Operational continuity measures", "Seafarer safety protocols", "Balance sheet preservation"],
  },
  {
    year: 2019,
    title: "Annual Report 2019",
    subtitle: "Annual Corporate Report & Audited Accounts",
    fileSize: "14.3 MB",
    themeGradient: "from-slate-900 via-sky-950 to-neutral-900",
    accentColor: "#38BDF8",
    highlights: ["IMO 2020 compliance transition", "Fleet modernization investments", "Corporate governance awards"],
  },
  {
    year: 2018,
    title: "Annual Report 2018",
    subtitle: "Annual Corporate Report & Audited Accounts",
    fileSize: "13.9 MB",
    themeGradient: "from-neutral-900 via-stone-800 to-neutral-900",
    accentColor: "#A3A3A3",
    highlights: ["Commercial alliance updates", "Long-term voyage charter portfolios", "Environmental reporting"],
  },
];

export interface InvestorKitYear {
  year: number;
  hasAnnualReport: boolean;
  financialStatements: { q1: boolean; q2: boolean; q3: boolean; q4: boolean };
  mda: { q1: boolean; q2: boolean; q3: boolean; q4: boolean };
  presentations: { q1: boolean; q2: boolean; q3: boolean; q4: boolean };
  hasSustainability: boolean;
  audioSummaries: { q1: boolean; q2: boolean; q3: boolean; q4: boolean };
}

export const INVESTOR_KITS_DATA: InvestorKitYear[] = [
  {
    year: 2026,
    hasAnnualReport: false,
    financialStatements: { q1: true, q2: true, q3: true, q4: false },
    mda: { q1: true, q2: true, q3: true, q4: false },
    presentations: { q1: true, q2: true, q3: true, q4: false },
    hasSustainability: false,
    audioSummaries: { q1: true, q2: true, q3: true, q4: false },
  },
  {
    year: 2025,
    hasAnnualReport: true,
    financialStatements: { q1: true, q2: true, q3: true, q4: true },
    mda: { q1: true, q2: true, q3: true, q4: true },
    presentations: { q1: true, q2: true, q3: true, q4: true },
    hasSustainability: true,
    audioSummaries: { q1: true, q2: true, q3: true, q4: true },
  },
  {
    year: 2024,
    hasAnnualReport: true,
    financialStatements: { q1: true, q2: true, q3: true, q4: true },
    mda: { q1: true, q2: true, q3: true, q4: true },
    presentations: { q1: true, q2: true, q3: true, q4: true },
    hasSustainability: true,
    audioSummaries: { q1: true, q2: true, q3: true, q4: true },
  },
  {
    year: 2023,
    hasAnnualReport: true,
    financialStatements: { q1: true, q2: true, q3: true, q4: true },
    mda: { q1: true, q2: true, q3: true, q4: true },
    presentations: { q1: true, q2: true, q3: true, q4: true },
    hasSustainability: true,
    audioSummaries: { q1: false, q2: false, q3: false, q4: false },
  },
  {
    year: 2022,
    hasAnnualReport: true,
    financialStatements: { q1: true, q2: true, q3: true, q4: true },
    mda: { q1: true, q2: true, q3: true, q4: true },
    presentations: { q1: true, q2: true, q3: true, q4: true },
    hasSustainability: true,
    audioSummaries: { q1: false, q2: false, q3: false, q4: false },
  },
  {
    year: 2021,
    hasAnnualReport: true,
    financialStatements: { q1: true, q2: true, q3: true, q4: true },
    mda: { q1: true, q2: true, q3: true, q4: true },
    presentations: { q1: true, q2: true, q3: true, q4: true },
    hasSustainability: true,
    audioSummaries: { q1: false, q2: false, q3: false, q4: false },
  },
];

export interface AnnouncementItem {
  id: string;
  date: string;
  title: string;
  category: "Press Release" | "Trade & Logistics" | "Strategic Insights" | "Operational Briefing";
  source: string;
  summary: string;
}

export const ANNOUNCEMENTS_DATA: AnnouncementItem[] = [
  {
    id: "ann-01",
    date: "16-03-2026",
    category: "Press Release",
    source: "EDEN BOUNTY Corporate Secretariat",
    title: "Press Release: Commercial Fleet & Logistics Operations Incident Update",
    summary: "Official statement regarding emergency maritime coordination and technical response protocols executed under international maritime safety standards.",
  },
  {
    id: "ann-02",
    date: "12-03-2026",
    category: "Press Release",
    source: "EDEN BOUNTY Corporate Secretariat",
    title: "Press Release: Operational Status Briefing — Logistics & Shipping Desk",
    summary: "Immediate containment and crew safety measures successfully instituted in coordination with regional maritime transport authorities.",
  },
  {
    id: "ann-03",
    date: "14-01-2026",
    category: "Strategic Insights",
    source: "Global Maritime & Trade Analysis",
    title: "Transformative Technologies Reshaping Global Bulk Shipping & Trading Logistics",
    summary: "Industry analysis addressing autonomous navigation, sustainable bunker fuels, and modern risk modeling in commodity logistics.",
  },
  {
    id: "ann-04",
    date: "03-11-2024",
    category: "Strategic Insights",
    source: "Corporate Decarbonization Intelligence",
    title: "Decarbonization Benchmarks & Sustainable Corporate Value Creation",
    summary: "How proactive emissions disclosure and alternative fuel supply arrangements strengthen institutional investor confidence.",
  },
  {
    id: "ann-05",
    date: "02-10-2024",
    category: "Operational Briefing",
    source: "Enterprise Technology Intelligence",
    title: "Enterprise Artificial Intelligence in Commercial Supply Chains & Logistics",
    summary: "Case studies on disciplined AI automation in predictive maintenance, cargo manifest scheduling, and maritime trading contracts.",
  },
  {
    id: "ann-06",
    date: "27-09-2024",
    category: "Operational Briefing",
    source: "Executive Cyber Defense Monitor",
    title: "Cyber Security Protocols & Critical Supply Chain Infrastructure Defense",
    summary: "Strengthening operational resilience against enterprise threat vectors across wholesale trade portals and terminal clearing systems.",
  },
  {
    id: "ann-07",
    date: "19-09-2024",
    category: "Strategic Insights",
    source: "European Environmental & ESG Desk",
    title: "Navigating Stricter ESG Data Disclosures for International Freight Operators",
    summary: "Preparation for European Union ETS inclusion and carbon footprint calculation across multimodal trading journeys.",
  },
  {
    id: "ann-08",
    date: "22-08-2024",
    category: "Operational Briefing",
    source: "Enterprise Technology Intelligence",
    title: "Contingency Governance: Enterprise Tech Redundancy and Risk Allocation",
    summary: "Institutional measures to ensure high-availability cloud operations across customer and investor trade services.",
  },
  {
    id: "ann-09",
    date: "06-08-2024",
    category: "Trade & Logistics",
    source: "International Maritime Review",
    title: "Fuel Transition Complexities in Commercial Bulk Transportation",
    summary: "Technical evaluation of dual-fuel methanol, ammonia readiness, and LNG dual propulsion in medium-range bulk carriers.",
  },
  {
    id: "ann-10",
    date: "24-07-2024",
    category: "Operational Briefing",
    source: "Enterprise Technology Intelligence",
    title: "Supply Chain Continuity: Incident Response & Disaster Recovery Preparedness",
    summary: "Enterprise blueprint for maintaining real-time shipment visibility and banking continuity during global cloud disruptions.",
  },
];

export interface PresentationItem {
  id: string;
  category: "earnings" | "investor" | "interviews" | "video";
  title: string;
  date: string;
  format: "PDF Deck" | "Video (HD)" | "Webcast";
  slidesOrDuration: string;
  fileSize?: string;
  description: string;
}

export const PRESENTATIONS_DATA: PresentationItem[] = [
  // Quarterly Earnings
  {
    id: "pres-e1",
    category: "earnings",
    title: "Q3 2026 Financial Results & Operational Overview Presentation",
    date: "03 Nov 2026",
    format: "PDF Deck",
    slidesOrDuration: "38 Slides",
    fileSize: "8.4 MB",
    description: "Detailed breakdown of Q3 revenue, voyage charter yields, operational EBITDA, and market outlook.",
  },
  {
    id: "pres-e2",
    category: "earnings",
    title: "Q2 2026 Financial Results & Mid-Year Business Review",
    date: "07 Aug 2026",
    format: "PDF Deck",
    slidesOrDuration: "42 Slides",
    fileSize: "9.1 MB",
    description: "First-half corporate trading performance, balance sheet strength, and dividend declaration analysis.",
  },
  {
    id: "pres-e3",
    category: "earnings",
    title: "Q1 2026 Financial Results Presentation",
    date: "13 May 2026",
    format: "PDF Deck",
    slidesOrDuration: "35 Slides",
    fileSize: "7.8 MB",
    description: "First quarter financial highlights, spot market vessel fixtures, and operational efficiency review.",
  },
  // Investor Presentations
  {
    id: "pres-i1",
    category: "investor",
    title: "Global Wholesale Trading & Logistics Strategy — Non-Deal Roadshow",
    date: "18 Sep 2026",
    format: "PDF Deck",
    slidesOrDuration: "46 Slides",
    fileSize: "11.5 MB",
    description: "Institutional investor briefing covering long-term supply agreements and capital allocation strategy.",
  },
  {
    id: "pres-i2",
    category: "investor",
    title: "Commodities & Industrial Services Overview — Singapore Investor Summit",
    date: "14 Jun 2026",
    format: "PDF Deck",
    slidesOrDuration: "32 Slides",
    fileSize: "6.9 MB",
    description: "Deep dive into energy, industrial materials, and cross-border commercial trading networks.",
  },
  // Interviews & Seminars
  {
    id: "pres-s1",
    category: "interviews",
    title: "Managing Director Fireside Chat: Bulk Logistics Macro Trends & Freight Cycles",
    date: "28 Aug 2026",
    format: "Webcast",
    slidesOrDuration: "48 mins",
    fileSize: "Streaming",
    description: "Executive discussion on global supply disruptions, orderbook dynamics, and trading margins.",
  },
  {
    id: "pres-s2",
    category: "interviews",
    title: "Chief Financial Officer Keynote: Capital Discipline & Shareholder Distributions",
    date: "15 Mar 2026",
    format: "Webcast",
    slidesOrDuration: "35 mins",
    fileSize: "Streaming",
    description: "Presentation to regional equity analysts on working capital management and conservative leverage.",
  },
  // Video
  {
    id: "pres-v1",
    category: "video",
    title: "Corporate Documentary: EDEN BOUNTY Wholesale Trading Infrastructure & Reach",
    date: "Jan 2026",
    format: "Video (HD)",
    slidesOrDuration: "6:45 mins",
    fileSize: "1080p Video",
    description: "Cinematic operational overview showcasing commercial desks, warehousing, and maritime logistics.",
  },
  {
    id: "pres-v2",
    category: "video",
    title: "Fleet Modernisation & Decarbonisation Technology Showcase",
    date: "Nov 2025",
    format: "Video (HD)",
    slidesOrDuration: "5:20 mins",
    fileSize: "1080p Video",
    description: "Visual walkthrough of hull hydrodynamics, silicone antifouling, and biofuel voyage testing.",
  },
];

export interface ShareholderMeetingItem {
  id: string;
  year: number;
  type: "AGM" | "EGM";
  title: string;
  date: string;
  time: string;
  venue: string;
  documents: Array<{ name: string; type: "Notice" | "Minutes" | "Voting Results" | "Presentation"; size: string }>;
  photosCount: number;
  hasVideoRecording: boolean;
}

export const SHAREHOLDER_MEETINGS_DATA: ShareholderMeetingItem[] = [
  {
    id: "agm-2026",
    year: 2026,
    type: "AGM",
    title: "Annual General Meeting of Shareholders No. 1/2026",
    date: "24 April 2026",
    time: "14:00 – 16:30 hrs (MYT)",
    venue: "Grand Ballroom, Level 3, Corporate Convention Center, Shah Alam, Selangor & Hybrid Virtual Meeting",
    documents: [
      { name: "Notice of the 2026 Annual General Meeting of Shareholders", type: "Notice", size: "1.4 MB" },
      { name: "Minutes of the 2026 Annual General Meeting", type: "Minutes", size: "2.1 MB" },
      { name: "Shareholder Voting Results & Resolutions Approved", type: "Voting Results", size: "680 KB" },
      { name: "Executive Presentation Deck delivered at AGM 2026", type: "Presentation", size: "14.2 MB" },
    ],
    photosCount: 16,
    hasVideoRecording: true,
  },
  {
    id: "agm-2025",
    year: 2025,
    type: "AGM",
    title: "Annual General Meeting of Shareholders No. 1/2025",
    date: "25 April 2025",
    time: "14:00 – 16:15 hrs (MYT)",
    venue: "Auditorium Hall, Level 2, Corporate Headquarters, Shah Alam, Selangor",
    documents: [
      { name: "Notice of the 2025 Annual General Meeting of Shareholders", type: "Notice", size: "1.2 MB" },
      { name: "Minutes of the 2025 Annual General Meeting", type: "Minutes", size: "1.8 MB" },
      { name: "Shareholder Voting Results & Resolutions Approved", type: "Voting Results", size: "540 KB" },
      { name: "Executive Presentation Deck delivered at AGM 2025", type: "Presentation", size: "12.8 MB" },
    ],
    photosCount: 12,
    hasVideoRecording: true,
  },
  {
    id: "egm-2024",
    year: 2024,
    type: "EGM",
    title: "Extraordinary General Meeting of Shareholders No. 1/2024",
    date: "18 October 2024",
    time: "10:30 – 12:00 hrs (MYT)",
    venue: "Executive Conference Center & Hybrid Webcast",
    documents: [
      { name: "Notice of Extraordinary General Meeting No. 1/2024", type: "Notice", size: "950 KB" },
      { name: "Minutes of Extraordinary General Meeting No. 1/2024", type: "Minutes", size: "1.4 MB" },
      { name: "Resolution on Commercial Trading Expansion Mandate", type: "Voting Results", size: "480 KB" },
    ],
    photosCount: 8,
    hasVideoRecording: false,
  },
  {
    id: "agm-2024",
    year: 2024,
    type: "AGM",
    title: "Annual General Meeting of Shareholders No. 1/2024",
    date: "26 April 2024",
    time: "14:00 – 16:00 hrs (MYT)",
    venue: "Corporate Headquarters Auditorium, Shah Alam, Selangor",
    documents: [
      { name: "Notice of the 2024 Annual General Meeting", type: "Notice", size: "1.1 MB" },
      { name: "Minutes of the 2024 Annual General Meeting", type: "Minutes", size: "1.7 MB" },
      { name: "Shareholder Voting Results & Dividend Approval", type: "Voting Results", size: "510 KB" },
    ],
    photosCount: 10,
    hasVideoRecording: true,
  },
];

export interface DividendHistoryRow {
  year: number;
  period: "Interim" | "Final";
  dividendPerShare: string;
  totalDividend: string;
  adjustedPerShare: string;
  paymentType: "Cash";
  paymentDate: string;
  exDividendDate: string;
}

export interface DividendYearChartPoint {
  year: string;
  interim: number;
  final: number;
  total: number;
}

export const DIVIDEND_DATA = {
  policyStatement:
    "The Company's dividend payout is determined based on actuals after taxes and appropriation to any reserves required by law. Dividend distributions are subject to evaluation and approval by the Board of Directors in alignment with operating cash flows and commercial requirements.",
  chartData: [
    { year: "2003", interim: 0.0, final: 0.38, total: 0.38 },
    { year: "2004", interim: 0.50, final: 0.78, total: 1.28 },
    { year: "2005", interim: 0.75, final: 0.78, total: 1.53 },
    { year: "2006", interim: 1.00, final: 1.56, total: 2.56 },
    { year: "2007*", interim: 1.50, final: 2.00, total: 3.50 },
    { year: "2008", interim: 0.75, final: 0.80, total: 1.55 },
    { year: "2009", interim: 1.20, final: 0.0, total: 1.20 },
    { year: "2010", interim: 0.60, final: 0.65, total: 1.25 },
    { year: "2011", interim: 0.22, final: 0.40, total: 0.62 },
    { year: "2012", interim: 0.15, final: 0.30, total: 0.45 },
    { year: "2013", interim: 0.10, final: 0.30, total: 0.40 },
    { year: "2014", interim: 0.10, final: 0.20, total: 0.30 },
    { year: "2021", interim: 1.50, final: 0.25, total: 1.75 },
    { year: "2022", interim: 1.50, final: 0.25, total: 1.75 },
    { year: "2023", interim: 0.20, final: 0.05, total: 0.25 },
    { year: "2024", interim: 0.30, final: 0.10, total: 0.40 },
    { year: "2025", interim: 0.30, final: 0.10, total: 0.40 },
    { year: "2026", interim: 0.20, final: 0.0, total: 0.20 },
  ] as DividendYearChartPoint[],
  historyTable: [
    { year: 2026, period: "Interim", dividendPerShare: "0.10", totalDividend: "0.20", adjustedPerShare: "0.20", paymentType: "Cash", paymentDate: "09/09/2026", exDividendDate: "21/08/2026" },
    { year: 2026, period: "Interim", dividendPerShare: "0.10", totalDividend: "—", adjustedPerShare: "—", paymentType: "Cash", paymentDate: "12/06/2026", exDividendDate: "26/05/2026" },
    { year: 2025, period: "Final", dividendPerShare: "0.10", totalDividend: "0.40", adjustedPerShare: "0.40", paymentType: "Cash", paymentDate: "07/05/2026", exDividendDate: "22/04/2026" },
    { year: 2025, period: "Interim", dividendPerShare: "0.10", totalDividend: "—", adjustedPerShare: "—", paymentType: "Cash", paymentDate: "04/12/2025", exDividendDate: "20/11/2025" },
    { year: 2025, period: "Interim", dividendPerShare: "0.10", totalDividend: "—", adjustedPerShare: "—", paymentType: "Cash", paymentDate: "05/09/2025", exDividendDate: "21/08/2025" },
    { year: 2025, period: "Interim", dividendPerShare: "0.10", totalDividend: "—", adjustedPerShare: "—", paymentType: "Cash", paymentDate: "06/06/2025", exDividendDate: "22/05/2025" },
    { year: 2024, period: "Final", dividendPerShare: "0.10", totalDividend: "0.40", adjustedPerShare: "0.40", paymentType: "Cash", paymentDate: "02/05/2025", exDividendDate: "17/04/2025" },
    { year: 2024, period: "Interim", dividendPerShare: "0.10", totalDividend: "—", adjustedPerShare: "—", paymentType: "Cash", paymentDate: "06/12/2024", exDividendDate: "21/11/2024" },
    { year: 2024, period: "Interim", dividendPerShare: "0.10", totalDividend: "—", adjustedPerShare: "—", paymentType: "Cash", paymentDate: "06/09/2024", exDividendDate: "22/08/2024" },
    { year: 2024, period: "Interim", dividendPerShare: "0.10", totalDividend: "—", adjustedPerShare: "—", paymentType: "Cash", paymentDate: "07/06/2024", exDividendDate: "23/05/2024" },
    { year: 2023, period: "Final", dividendPerShare: "0.05", totalDividend: "0.25", adjustedPerShare: "0.25", paymentType: "Cash", paymentDate: "03/05/2024", exDividendDate: "19/04/2024" },
    { year: 2023, period: "Interim", dividendPerShare: "0.05", totalDividend: "—", adjustedPerShare: "—", paymentType: "Cash", paymentDate: "11/03/2024", exDividendDate: "23/02/2024" },
    { year: 2023, period: "Interim", dividendPerShare: "0.05", totalDividend: "—", adjustedPerShare: "—", paymentType: "Cash", paymentDate: "08/12/2023", exDividendDate: "23/11/2023" },
    { year: 2023, period: "Interim", dividendPerShare: "0.05", totalDividend: "—", adjustedPerShare: "—", paymentType: "Cash", paymentDate: "08/09/2023", exDividendDate: "24/08/2023" },
    { year: 2023, period: "Interim", dividendPerShare: "0.05", totalDividend: "—", adjustedPerShare: "—", paymentType: "Cash", paymentDate: "14/06/2023", exDividendDate: "29/05/2023" },
    { year: 2022, period: "Final", dividendPerShare: "0.25", totalDividend: "1.75", adjustedPerShare: "1.75", paymentType: "Cash", paymentDate: "09/05/2023", exDividendDate: "21/04/2023" },
    { year: 2022, period: "Interim", dividendPerShare: "0.50", totalDividend: "—", adjustedPerShare: "—", paymentType: "Cash", paymentDate: "09/12/2022", exDividendDate: "24/11/2022" },
    { year: 2022, period: "Interim", dividendPerShare: "0.50", totalDividend: "—", adjustedPerShare: "—", paymentType: "Cash", paymentDate: "12/09/2022", exDividendDate: "26/08/2022" },
    { year: 2022, period: "Interim", dividendPerShare: "0.50", totalDividend: "—", adjustedPerShare: "—", paymentType: "Cash", paymentDate: "08/06/2022", exDividendDate: "24/05/2022" },
    { year: 2021, period: "Final", dividendPerShare: "0.25", totalDividend: "1.75", adjustedPerShare: "1.75", paymentType: "Cash", paymentDate: "28/04/2022", exDividendDate: "12/04/2022" },
    { year: 2021, period: "Interim", dividendPerShare: "0.50", totalDividend: "—", adjustedPerShare: "—", paymentType: "Cash", paymentDate: "11/03/2022", exDividendDate: "28/02/2022" },
    { year: 2021, period: "Interim", dividendPerShare: "0.50", totalDividend: "—", adjustedPerShare: "—", paymentType: "Cash", paymentDate: "13/12/2021", exDividendDate: "26/11/2021" },
    { year: 2021, period: "Interim", dividendPerShare: "0.50", totalDividend: "—", adjustedPerShare: "—", paymentType: "Cash", paymentDate: "10/09/2021", exDividendDate: "27/08/2021" },
    { year: 2014, period: "Interim", dividendPerShare: "0.10", totalDividend: "0.20", adjustedPerShare: "0.20", paymentType: "Cash", paymentDate: "29/08/2014", exDividendDate: "13/08/2014" },
    { year: 2014, period: "Interim", dividendPerShare: "0.10", totalDividend: "—", adjustedPerShare: "—", paymentType: "Cash", paymentDate: "29/05/2014", exDividendDate: "12/05/2014" },
    { year: 2013, period: "Final", dividendPerShare: "0.10", totalDividend: "0.40", adjustedPerShare: "0.40", paymentType: "Cash", paymentDate: "11/04/2014", exDividendDate: "20/02/2014" },
    { year: 2013, period: "Interim", dividendPerShare: "0.10", totalDividend: "—", adjustedPerShare: "—", paymentType: "Cash", paymentDate: "28/11/2013", exDividendDate: "13/11/2013" },
    { year: 2013, period: "Interim", dividendPerShare: "0.10", totalDividend: "—", adjustedPerShare: "—", paymentType: "Cash", paymentDate: "28/08/2013", exDividendDate: "13/08/2013" },
  ] as DividendHistoryRow[],
  footnotes: [
    "Dividend Policy: Payout based on actuals",
    "* 2007 final dividend includes 1:1 bonus share at par",
    "All dividends shown adjusted for 1:1 bonus shares at par",
    "No final dividends for 2014 and no dividends for 2015 - Q1'2021",
  ],
};

export interface IRCalendarEvent {
  id: string;
  date: string;
  year: number;
  time: string;
  topic: string;
  type: "Earnings Call" | "Analyst Meeting" | "Opportunity Day" | "Annual Results";
  venue: string;
  isUpcoming?: boolean;
}

export const IR_CALENDAR_DATA: IRCalendarEvent[] = [
  { id: "cal-01", date: "3 Nov 2026", year: 2026, time: "10:15 – 11:00 hours (MYT)", topic: "Q3 2026 Earnings Call & Investor Webcast", type: "Earnings Call", venue: "Live Webcast & Bursa Malaysia Portal" },
  { id: "cal-02", date: "7 Aug 2026", year: 2026, time: "10:15 – 11:00 hours (MYT)", topic: "Q2 2026 Earnings Call & Mid-Year Review", type: "Earnings Call", venue: "Live Webcast & Corporate Dial-in" },
  { id: "cal-03", date: "13 May 2026", year: 2026, time: "14:15 – 15:00 hours (MYT)", topic: "Q1 2026 Earnings Call", type: "Earnings Call", venue: "Live Webcast & Teleconference" },
  { id: "cal-04", date: "7 May 2026", year: 2026, time: "10:00 – 11:00 hours (MYT)", topic: "Analyst Meeting — Q1 2026 Financial Results", type: "Analyst Meeting", venue: "Virtual Investor Meeting" },
  { id: "cal-05", date: "23 Feb 2026", year: 2026, time: "15:15 – 16:00 hours (MYT)", topic: "2025 Full-Year Annual Results Presentation", type: "Annual Results", venue: "Live Webcast & Press Briefing" },
  { id: "cal-06", date: "16 Feb 2026", year: 2026, time: "10:00 – 11:00 hours (MYT)", topic: "Analyst Meeting — 2025 Financial Results", type: "Analyst Meeting", venue: "Virtual Meeting" },
  { id: "cal-07", date: "12 Nov 2025", year: 2025, time: "14:15 – 15:00 hours (MYT)", topic: "Q3 2025 Opportunity Day & Strategy Session", type: "Opportunity Day", venue: "Live Webcast via Bursa Malaysia" },
  { id: "cal-08", date: "4 Nov 2025", year: 2025, time: "10:00 – 11:00 hours (MYT)", topic: "Analyst Meeting — Q3 2025 Financial Results", type: "Analyst Meeting", venue: "Virtual Meeting" },
  { id: "cal-09", date: "13 Aug 2025", year: 2025, time: "15:15 – 16:00 hours (MYT)", topic: "Q2 2025 Opportunity Day", type: "Opportunity Day", venue: "Live Webcast" },
  { id: "cal-10", date: "4 Aug 2025", year: 2025, time: "10:00 – 11:00 hours (MYT)", topic: "Analyst Meeting — Q2 2025 Financial Results", type: "Analyst Meeting", venue: "Virtual Meeting" },
  { id: "cal-11", date: "14 May 2025", year: 2025, time: "15:15 – 16:00 hours (MYT)", topic: "Q1 2025 Opportunity Day", type: "Opportunity Day", venue: "Live Webcast" },
  { id: "cal-12", date: "8 May 2025", year: 2025, time: "10:00 – 11:00 hours (MYT)", topic: "Analyst Meeting — Q1 2025 Financial Results", type: "Analyst Meeting", venue: "Virtual Meeting" },
  { id: "cal-13", date: "24 Feb 2025", year: 2025, time: "15:15 – 16:00 hours (MYT)", topic: "2024 Full-Year Annual Results Presentation", type: "Annual Results", venue: "Live Webcast" },
  { id: "cal-14", date: "11 Feb 2025", year: 2025, time: "10:00 – 11:00 hours (MYT)", topic: "Analyst Meeting — 2024 Financial Results", type: "Analyst Meeting", venue: "Virtual Meeting" },
  { id: "cal-15", date: "6 Nov 2024", year: 2024, time: "15:15 – 16:00 hours (MYT)", topic: "Q3 2024 Opportunity Day", type: "Opportunity Day", venue: "Live Webcast" },
];

export const INVESTOR_SECTIONS = [
  { id: "highlights", label: "Financial Highlights", description: "Consolidated performance, balance sheet & valuation metrics" },
  { id: "statements", label: "Financial Statements", description: "Audited quarter & annual statements (2001–2026)" },
  { id: "reports", label: "Annual Reports", description: "Form 56-1 One Report corporate publication archive" },
  { id: "kit", label: "Investor Kit", description: "Comprehensive annual investor bundles & executive summaries" },
  { id: "announcements", label: "Announcements", description: "Corporate disclosures, press releases & trade news" },
  { id: "presentations", label: "Presentations", description: "Earnings decks, roadshow slides, videos & analyst webcasts" },
  { id: "meetings", label: "Shareholder Meetings", description: "AGM notices, voting resolutions, photo galleries & minutes" },
  { id: "dividends", label: "Dividend Information", description: "Dividend payout policy, multi-year charts & distribution history" },
  { id: "calendar", label: "IR Calendar", description: "Earnings calls, investor meetings & analyst briefings" },
  { id: "alerts", label: "Investor Alerts", description: "Direct email notification subscription & regulatory disclosures" },
] as const;

export type InvestorSectionId = typeof INVESTOR_SECTIONS[number]["id"];
