// Analyst-supplied Workstream B pilot content. This module performs no retrieval,
// authentication, persistence or registry mutation.
export type PilotEvidence = {
  id: string;
  kind: string;
  url: string;
  locator: string;
  basis: string;
  retrieved: string;
  amount?: number;
  low?: number;
  high?: number;
  currency?: string;
  authoritative?: boolean;
  comparable_scope?: boolean;
};

export type PilotScenario = {
  name: string;
  labor: number;
  expenses: number;
  price: number;
  currency: "USD";
  status: string;
  assumptions: string;
  exceeds_published_maximum: null;
};

export type PilotCase = {
  id: string;
  published_budget: null;
  published_status: "undisclosed_or_unverified";
  issuer_budget_confidence: "unknown";
  supplier_price_range: null | {
    low: number;
    high: number;
    currency: "USD";
    confidence: "low";
    basis: string;
  };
  scenarios: PilotScenario[];
  commercial_feasibility: {
    decision_status: string;
    context: string;
  };
  comparable_context: unknown[];
  contextual_evidence_ids: string[];
  evidence: PilotEvidence[];
  open_questions: string[];
  registry_write_allowed: false;
  qualification_override_allowed: false;
  include_estimate_in_confirmed_pipeline: false;
};

export const budgetPilotCases: PilotCase[] = [
  {
    id: "RFP-PEW-2026-PHDI-02",
    published_budget: null,
    published_status: "undisclosed_or_unverified",
    issuer_budget_confidence: "unknown",
    supplier_price_range: {
      low: 175000,
      high: 425000,
      currency: "USD",
      confidence: "low",
      basis: "illustrative scope assumptions, not issuer allocation",
    },
    scenarios: [
      {
        name: "Lean",
        labor: 166000,
        expenses: 9000,
        price: 175000,
        currency: "USD",
        status: "illustrative_supplier_price",
        assumptions:
          "18 months; 6 virtual group meetings; at least monthly Pew updates included in leadership/PM hours. Illustrative fully loaded fees; no actual staffing commitments, rate quotes, insurance premiums or validated meeting counts; assumes partner can sustain network; check honoraria and travel with issuer. Pew authors final framework.",
        exceeds_published_maximum: null,
      },
      {
        name: "Standard",
        labor: 266000,
        expenses: 19000,
        price: 285000,
        currency: "USD",
        status: "illustrative_supplier_price",
        assumptions:
          "18 months; 9 group meetings, mostly virtual; at least monthly Pew updates included in leadership/PM hours. Illustrative fully loaded fees; no actual staffing commitments, rate quotes, insurance premiums or validated meeting counts; assumes partner can sustain network; check honoraria and travel with issuer. Pew authors final framework.",
        exceeds_published_maximum: null,
      },
      {
        name: "Expanded",
        labor: 389000,
        expenses: 36000,
        price: 425000,
        currency: "USD",
        status: "illustrative_supplier_price",
        assumptions:
          "18 months; 12 group meetings, some in person; at least monthly Pew updates included in leadership/PM hours. Illustrative fully loaded fees; no actual staffing commitments, rate quotes, insurance premiums or validated meeting counts; assumes partner can sustain network; check honoraria and travel with issuer. Pew authors final framework.",
        exceeds_published_maximum: null,
      },
    ],
    commercial_feasibility: {
      decision_status: "Preliminary scoped price scenarios exist; feasibility undetermined.",
      context:
        "Pending clarification and validation of staffing, meeting, insurance and travel assumptions.",
    },
    comparable_context: [],
    contextual_evidence_ids: [
      "p-scope",
      "p-rev",
      "p-exp",
      "p-net",
      "p-v0",
      "p-v1",
      "p-v2",
      "p-v3",
      "p-v4",
      "p-nnphi",
    ],
    evidence: [
      {
        id: "p-scope",
        kind: "scope",
        url: "https://www.pew.org/en/about/current-contract-and-grant-opportunities",
        locator: "attached RFP pp2–3, 6–7, 10–12; official listing",
        basis:
          "18 months, bidder budget range, national reach, advisory design/launch/manage/sustain; no disclosed budget",
        retrieved: "2026-12-09",
        authoritative: true,
      },
      {
        id: "p-rev",
        kind: "organization_financials",
        url: "https://www.pew.org/-/media/assets/2026/04/thepewcharitabletrustsyear2025form990.pdf",
        locator: "p1 Part I line12",
        basis: "FY ending Jun 2025 revenue",
        retrieved: "2026-12-09",
        amount: 467971224,
        currency: "USD",
        authoritative: true,
      },
      {
        id: "p-exp",
        kind: "organization_financials",
        url: "https://www.pew.org/-/media/assets/2026/04/thepewcharitabletrustsyear2025form990.pdf",
        locator: "p1 Part I line18",
        basis: "FY ending Jun 2025 expenses",
        retrieved: "2026-12-09",
        amount: 392066052,
        currency: "USD",
        authoritative: true,
      },
      {
        id: "p-net",
        kind: "organization_financials",
        url: "https://www.pew.org/-/media/assets/2026/04/thepewcharitabletrustsyear2025form990.pdf",
        locator: "p1 Part I line22",
        basis: "FY ending Jun 2025 net assets",
        retrieved: "2026-12-09",
        amount: 1140068700,
        currency: "USD",
        authoritative: true,
      },
      {
        id: "p-v0",
        kind: "annual_vendor_payments",
        url: "https://www.pew.org/-/media/assets/2026/04/thepewcharitabletrustsyear2025form990.pdf",
        locator: "p8 Part VII B",
        basis: "Berlin Rosen, coalition/policy calendar 2024 aggregate compensation; not award",
        retrieved: "2026-12-09",
        amount: 2104174,
        currency: "USD",
        authoritative: true,
      },
      {
        id: "p-v1",
        kind: "annual_vendor_payments",
        url: "https://www.pew.org/-/media/assets/2026/04/thepewcharitabletrustsyear2025form990.pdf",
        locator: "p8 Part VII B",
        basis:
          "L.S. Europe Logos, coalition/policy calendar 2024 aggregate compensation; not award",
        retrieved: "2026-12-09",
        amount: 1529670,
        currency: "USD",
        authoritative: true,
      },
      {
        id: "p-v2",
        kind: "annual_vendor_payments",
        url: "https://www.pew.org/-/media/assets/2026/04/thepewcharitabletrustsyear2025form990.pdf",
        locator: "p8 Part VII B",
        basis: "Velir Studios, website calendar 2024 aggregate compensation; not award",
        retrieved: "2026-12-09",
        amount: 1502141,
        currency: "USD",
        authoritative: true,
      },
      {
        id: "p-v3",
        kind: "annual_vendor_payments",
        url: "https://www.pew.org/-/media/assets/2026/04/thepewcharitabletrustsyear2025form990.pdf",
        locator: "p8 Part VII B",
        basis: "HTC Global, IT calendar 2024 aggregate compensation; not award",
        retrieved: "2026-12-09",
        amount: 1457727,
        currency: "USD",
        authoritative: true,
      },
      {
        id: "p-v4",
        kind: "annual_vendor_payments",
        url: "https://www.pew.org/-/media/assets/2026/04/thepewcharitabletrustsyear2025form990.pdf",
        locator: "p8 Part VII B",
        basis:
          "Education Development Center, program implementation calendar 2024 aggregate compensation; not award",
        retrieved: "2026-12-09",
        amount: 1092409,
        currency: "USD",
        authoritative: true,
      },
      {
        id: "p-nnphi",
        kind: "external_comparable",
        url: "https://nnphi.org/blog/request-for-proposal-foundational-public-health-systems-change-training-consultant/",
        locator: "funding and project dates",
        basis:
          "Historical narrower training consultancy; $60k ceiling; dates internally inconsistent, no duration normalization",
        retrieved: "2026-12-09",
        amount: 60000,
        currency: "USD",
        authoritative: true,
        comparable_scope: false,
      },
    ],
    open_questions: [
      "Dec 18 clarification responses; price proposal template separately linked; national reach, staffing and actual insurance cost; advisory size and format; direct comparable award not found; $225k–$350k concept-note working range is analyst judgment within full $175k–$425k scenario envelope, not a statistical interval.",
    ],
    registry_write_allowed: false,
    qualification_override_allowed: false,
    include_estimate_in_confirmed_pipeline: false,
  },
  {
    id: "RFP-ALPHARETTA-27-104",
    published_budget: null,
    published_status: "undisclosed_or_unverified",
    issuer_budget_confidence: "unknown",
    supplier_price_range: null,
    scenarios: [],
    commercial_feasibility: {
      decision_status: "Not assessed.",
      context: "Controlling package and budget clause unavailable; no full-scope price.",
    },
    comparable_context: [],
    contextual_evidence_ids: ["a-scope", "a-secondary"],
    evidence: [
      {
        id: "a-scope",
        kind: "scope",
        url: "https://pur.doas.ga.gov/gpr/eventDetails?eSourceNumber=PE-66085-NONST-2027-000000101&sourceSystemType=gpr20",
        locator: "indexed official listing; direct open returned unsupported browser",
        basis:
          "Citywide AI assessment and two-year roadmap (roadmap horizon not duration); original package unavailable",
        retrieved: "2026-12-09",
      },
      {
        id: "a-secondary",
        kind: "secondary_estimate",
        url: "https://proposalworkspace.com/state-opportunities/georgia-27-104-city-wide-ai-assessment-and-strategic-roadmap-d18cdc23-90c7-4e1e-8671-6a8a9ccaa63a",
        locator: "AI-extracted summary",
        basis: "Reported available budget; unverified original, not independent award evidence",
        retrieved: "2026-12-09",
        amount: 125000,
        currency: "USD",
        authoritative: false,
      },
    ],
    open_questions: [
      "Recover controlling RFP/addendum and budget clause; confirm departments, workshops, actual period of performance and implementation boundaries. No full-scope price recommended yet.",
    ],
    registry_write_allowed: false,
    qualification_override_allowed: false,
    include_estimate_in_confirmed_pipeline: false,
  },
  {
    id: "RFP-CHARLOTTEWORKS-202611-AINAV",
    published_budget: null,
    published_status: "undisclosed_or_unverified",
    issuer_budget_confidence: "unknown",
    supplier_price_range: {
      low: 185500,
      high: 360500,
      currency: "USD",
      confidence: "low",
      basis: "illustrative scope assumptions, not issuer allocation",
    },
    scenarios: [
      {
        name: "Phase 1 lean + 12 months support",
        labor: 168500,
        expenses: 17000,
        price: 185500,
        currency: "USD",
        status: "illustrative_supplier_price",
        assumptions:
          "Illustrative only; Phase 1 job-seeker MVP and assumed 12 months of support; no phase 2/3; 1,000 sessions/month baseline; unvalidated token, licensing, architecture and security costs.",
        exceeds_published_maximum: null,
      },
      {
        name: "Phase 1 expanded + 12 months support",
        labor: 326500,
        expenses: 34000,
        price: 360500,
        currency: "USD",
        status: "illustrative_supplier_price",
        assumptions:
          "Illustrative only; same scope boundary as lean with more integration/testing; 12 months assumed, no actual vendor quote; later phases separately priced.",
        exceeds_published_maximum: null,
      },
    ],
    commercial_feasibility: {
      decision_status:
        "Preliminary Phase 1 + assumed 12-month support scenarios only; feasibility undetermined.",
      context: "Pending architecture, support/SLA, hosting/API and security costs.",
    },
    comparable_context: [],
    contextual_evidence_ids: ["c-scope", "c-qa"],
    evidence: [
      {
        id: "c-scope",
        kind: "scope",
        url: "https://www.charlotteworks.com/events/charlotte-works-and-celc-release-rfp-for-ai-enabled-workforce-ecosystem-navigator/",
        locator: "issuer listing and linked RFP",
        basis: "Design/build/launch/manage AI navigator, phased rollout",
        retrieved: "2026-12-09",
        authoritative: true,
      },
      {
        id: "c-qa",
        kind: "scope",
        url: "https://www.charlotteworks.com/wp-content/uploads/2026/12/RFP-QA-Addendum-%E2%80%94-AI-Enabled-Workforce-Ecosystem-Navigator-1.pdf",
        locator: "Q5, Q16–17; p4 visually inspected",
        basis:
          "No fixed ceiling; 1,000 monthly sessions sizing baseline; itemize phases and operating cost; data architecture withheld until later stages",
        retrieved: "2026-12-09",
        authoritative: true,
      },
    ],
    open_questions: [
      "Confirm architecture and data quality, support SLA, hosting/API tiers, accessibility testing, ongoing IP handover, staffing and actual contract period.",
    ],
    registry_write_allowed: false,
    qualification_override_allowed: false,
    include_estimate_in_confirmed_pipeline: false,
  },
  {
    id: "RFP-LIFEPATH-ADMIN-2027-002",
    published_budget: null,
    published_status: "undisclosed_or_unverified",
    issuer_budget_confidence: "unknown",
    supplier_price_range: {
      low: 98000,
      high: 213500,
      currency: "USD",
      confidence: "low",
      basis: "illustrative scope assumptions, not issuer allocation",
    },
    scenarios: [
      {
        name: "One assigned grant project, lean",
        labor: 86000,
        expenses: 12000,
        price: 98000,
        currency: "USD",
        status: "illustrative_supplier_price",
        assumptions:
          "One illustrative assigned project, not annual or aggregate contract; assumes usable existing platform and data, no extensive integrations.",
        exceeds_published_maximum: null,
      },
      {
        name: "One assigned grant project, expanded",
        labor: 189500,
        expenses: 24000,
        price: 213500,
        currency: "USD",
        status: "illustrative_supplier_price",
        assumptions:
          "One illustrative assigned project; assumes greater configuration and evaluation effort; no enterprise-wide rollout, no guaranteed assignment.",
        exceeds_published_maximum: null,
      },
    ],
    commercial_feasibility: {
      decision_status:
        "Per-assigned-project scenarios only; feasibility at assignment level undetermined.",
      context: "Pending assignment volume, data/PHI/security and vendor cost.",
    },
    comparable_context: [],
    contextual_evidence_ids: ["l-scope"],
    evidence: [
      {
        id: "l-scope",
        kind: "scope",
        url: "https://www.lifepathsystems.org/wp-content/uploads/2026/11/ADMIN-2027-RFP-002.pdf",
        locator: "p4 A.01.1 and A.02; visually inspected",
        basis:
          "Assignments vary by grant; multiple firms possible; no assumption every grant is in initial engagement; secure reporting platform required",
        retrieved: "2026-12-09",
        authoritative: true,
      },
    ],
    open_questions: [
      "Number of assigned grants, data sources, PHI handling, vendor quotes, security requirements, actual task order volumes. Do not infer contract total.",
    ],
    registry_write_allowed: false,
    qualification_override_allowed: false,
    include_estimate_in_confirmed_pipeline: false,
  },
  {
    id: "RFP-NEWPORTNEWS-27-2371-3608",
    published_budget: null,
    published_status: "undisclosed_or_unverified",
    issuer_budget_confidence: "unknown",
    supplier_price_range: null,
    scenarios: [],
    commercial_feasibility: {
      decision_status: "Not assessed.",
      context:
        "Official rate card, task-order terms and minimum guarantee unverified; no model supplied.",
    },
    comparable_context: [],
    contextual_evidence_ids: ["n-portal", "n-secondary"],
    evidence: [
      {
        id: "n-portal",
        kind: "scope",
        url: "https://procurement.opengov.com/portal/embed/nnva/project-list?departmentId=all&limit=300&status=open",
        locator: "portal search controls only",
        basis: "Full package not recovered today",
        retrieved: "2026-12-09",
      },
      {
        id: "n-secondary",
        kind: "secondary_estimate",
        url: "https://www.highergov.com/sl/contract-opportunity/va-it-professional-and-technology-services-77653889/",
        locator: "description and estimated value",
        basis:
          "Secondary reports nonexclusive task orders, no minimum, speculative aggregate $500k–$5m",
        retrieved: "2026-12-09",
        low: 500000,
        high: 5000000,
        currency: "USD",
        authoritative: false,
      },
    ],
    open_questions: [
      "Verify official rate card, categories, contract terms, minimum guarantee and task-order history; model rate cards and individual orders only. No total forecast.",
    ],
    registry_write_allowed: false,
    qualification_override_allowed: false,
    include_estimate_in_confirmed_pipeline: false,
  },
];

const pilotById = new Map(budgetPilotCases.map((pilot) => [pilot.id, pilot]));

export function pilotForOpportunity(id: string): PilotCase | null {
  return pilotById.get(id) ?? null;
}

export const manualResearchChecklist = [
  "Verify the controlling issuer documents, amendments and official submission instructions.",
  "Locate the controlling budget clause and distinguish a ceiling, range, rate card or undisclosed budget.",
  "Confirm duration, phase boundaries, deliverables and scope assumptions.",
  "Verify staffing, direct-cost rates, expenses, insurance, travel and other cost requirements.",
  "Find comparable awards with normalized scope and duration; do not treat vendor compensation as an award.",
  "Resolve technical and commercial terms, including security, hosting, IP, support, payment and task-order conditions.",
] as const;
