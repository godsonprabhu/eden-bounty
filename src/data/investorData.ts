export const INVESTOR_SECTIONS = [
  { id: "overview", label: "Overview", description: "Personalized investment summary, capital allocation, performance & expectations" },
  { id: "highlights", label: "Financial Highlights", description: "Consolidated performance, balance sheet & valuation metrics" },
  { id: "statements", label: "Financial Statements", description: "Audited quarterly and annual financial statements" },
  { id: "reports", label: "Annual Reports", description: "Corporate annual report publication archive" },
  { id: "kit", label: "Investor Kit", description: "Investor bundles & executive disclosures" },
  { id: "announcements", label: "Announcements", description: "Corporate disclosures, press releases & trade news" },
  { id: "presentations", label: "Presentations", description: "Earnings decks, roadshow slides & analyst briefings" },
  { id: "meetings", label: "Shareholder Meetings", description: "AGM notices, voting resolutions & meeting minutes" },
  { id: "dividends", label: "Dividend Information", description: "Dividend payout policy & distribution history" },
  { id: "calendar", label: "IR Calendar", description: "Earnings calls, investor meetings & analyst briefings" },
  { id: "alerts", label: "Investor Alerts", description: "Direct email notification subscription & regulatory disclosures" },
] as const;

export type InvestorSectionId = (typeof INVESTOR_SECTIONS)[number]["id"];
