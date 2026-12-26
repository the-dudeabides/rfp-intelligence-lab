// Server-side only: public procurement summaries, not registry notes, decisions or financial data.
// HPH-RFP-DAR-01D, 2026-12-26. Reviewed = available source text reviewed;
// notice = partial public notice/mirror; recorded = prior canonical research;
// limited = brief/inaccessible source. These are not assertions of eligibility or current addenda.
// Exact ID + source URL + version + raw scope bind an overlay to its source record.
// The browser receives only matching overlays through the authenticated registry endpoint.
import {boundScopeDetail, type ScopeEnvelope} from "./scope-presentation";
import type {Opportunity} from "./registry-model";
const catalog:ScopeEnvelope[] = [
 {
  "id": "RFP-RISE-20261204-STRATEGY",
  "version": 1,
  "url": "https://www.risepartnership.com/wp-content/uploads/2026/12/RISE-Partnership-RFP-Strategic-and-Operational-Consultant.pdf",
  "scope": "Strategic and operational planning",
  "detail": {
   "level": "reviewed",
   "overview": "RISE Partnership seeks an organization-wide strategy for 2028–2032 and a practical operating roadmap to support it. The consultant will examine program and organizational capacity and gather input from participants, staff, board members, leaders and partners. The planning process must clarify which activities to streamline or expand and align staffing and systems with strategic priorities and resource constraints. The final strategy should identify priorities, measures, an implementation sequence and contingencies while coordinating with, rather than duplicating, the separate fundraising engagement.",
   "components": [
    "Assess program and organizational capacity",
    "Engage participants, staff, board, leadership and partners",
    "Evaluate priorities, staffing, systems and funding constraints",
    "Develop a strategy, measurable roadmap and initial implementation steps"
   ],
   "source": "https://www.risepartnership.com/wp-content/uploads/2026/12/RISE-Partnership-RFP-Strategic-and-Operational-Consultant.pdf"
  }
 },
 {
  "id": "RFP-FAMU-0005-2027",
  "version": 1,
  "url": "https://www.famu.edu/administration/division-of-finance-and-administration/office-of-operational-effectiveness-and-procurement-services/pdf-accessible/ITN%200005-2027%20Transformation%20Consulting%20Services.pdf",
  "scope": "Procurement transformation; Workday optimization, automation, AI, spend analytics",
  "detail": {
   "level": "reviewed",
   "overview": "FAMU seeks procurement transformation consulting through ITN 0005-2027. The document calls for a validated spend baseline, strategic sourcing opportunities, Workday optimization and modernization of procurement operations, with automation and analytics. The proposal should address delivery, staffing, risk and dependencies; the negotiated statement of work controls the final deliverables.",
   "components": [
    "Validate spend data and deliver a spend cube or equivalent analytical dataset",
    "Assess strategic sourcing opportunities and prioritize a sourcing pipeline",
    "Optimize procurement operations and Workday processes",
    "Identify automation, AI and spend analytics opportunities",
    "Develop implementation approach, work plan, staffing and risk controls"
   ],
   "document": "https://www.famu.edu/administration/division-of-finance-and-administration/office-of-operational-effectiveness-and-procurement-services/pdf-accessible/ITN%200005-2027%20Transformation%20Consulting%20Services.pdf",
   "source": "https://www.famu.edu/administration/division-of-finance-and-administration/office-of-operational-effectiveness-and-procurement-services/pdf-accessible/ITN%200005-2027%20Transformation%20Consulting%20Services.pdf"
  }
 },
 {
  "id": "RFP-PEW-2026-PHDI-02",
  "version": 1,
  "url": "https://www.pew.org/en/about/current-contract-and-grant-opportunities",
  "scope": "Responsible AI public health data advisory group development/facilitation/sustainability",
  "detail": {
   "level": "reviewed",
   "overview": "The Pew Charitable Trusts seeks assistance developing and facilitating an advisory group on responsible AI in public health data. The group will bring relevant expertise to emerging technology questions and the needs of state health departments. The work is expected to help the group convene effectively and develop evidence-informed recommendations. The engagement also considers how to sustain the advisory group's work as appropriate.",
   "components": [
    "Develop and launch the advisory group",
    "Facilitate stakeholder and expert engagement",
    "Support evidence-informed recommendations on responsible AI for public health data",
    "Consider longer-term sustainability"
   ],
   "source": "https://www.pew.org/en/about/current-contract-and-grant-opportunities",
   "budgetEvidence": {
    "label": "Bidder-proposed range (issuer RFP)",
    "source": "https://www.pew.org/-/media/assets/2026/11/rfp/pew-trusts-rfp---artificial-intelligence-and-public-health-data-advisory.pdf"
   }
  }
 },
 {
  "id": "RFP-LIFEPATH-ADMIN-2027-002",
  "version": 1,
  "url": "https://www.lifepathsystems.org/connect-with-us/contracting-opportunities/",
  "scope": "Research, evaluation, data management and secure grant performance reporting platform",
  "detail": {
   "level": "reviewed",
   "overview": "LifePath Systems seeks grant-focused research, evaluation, data management and performance monitoring. The RFP calls for evaluation logic models and data collection methods, grant-specific data dictionaries, validation and reporting dashboards, and a secure platform supporting progress against targets and reporting deadlines. The vendor must plan integration and training; LifePath retains responsibility for formal submissions and approval.",
   "components": [
    "Develop grant-specific work plans, logic models, outcomes and evaluation instruments",
    "Collect, validate, analyze and report grant data with data dictionaries",
    "Provide secure performance dashboards and quality controls",
    "Maintain grant compliance calendar and documentation",
    "Plan authorized integration, train staff and deliver user guides and support"
   ],
   "document": "https://www.lifepathsystems.org/wp-content/uploads/2026/11/ADMIN-2027-RFP-002.pdf"
  }
 },
 {
  "id": "RFP-CLIR-20261202-ORG-RENEWAL",
  "version": 1,
  "url": "https://www.clir.org/2026/12/call-for-proposals-research-consultants-for-organizational-renewal/",
  "scope": "Consulting research for organizational renewal: constituent needs, nonprofit sustainability, data gathering, strategic recommendations and 10-year action planning",
  "detail": {
   "level": "reviewed",
   "overview": "CLIR is seeking consulting research that will support its organizational renewal and long-term direction. Two complementary research areas address constituent needs in the library and information community and nonprofit sustainability. The work includes gathering and analyzing stakeholder and organizational evidence through research and engagement. Findings will inform strategic recommendations and a longer-term action plan, including consideration of viable organizational models.",
   "components": [
    "Investigate constituent needs and sector priorities",
    "Research nonprofit sustainability and business models",
    "Gather and analyze stakeholder evidence",
    "Develop strategic recommendations and support ten-year action planning"
   ],
   "source": "https://www.clir.org/2026/12/call-for-proposals-research-consultants-for-organizational-renewal/",
   "budgetEvidence": {
    "label": "Up to $60K / $50K for separate consultant roles",
    "source": "https://www.clir.org/2026/12/call-for-proposals-research-consultants-for-organizational-renewal/"
   }
  }
 },
 {
  "id": "RFP-SHASTA-27-12",
  "version": 1,
  "url": "https://procurement.opengov.com/portal/shastaca/projects/317025",
  "scope": "RFP 27-12. Community Action Plan, Agency Consulting and Strategic Plan. Needs assessment, governance, staff training, data analysis and performance measurement.",
  "detail": {
   "level": "recorded",
   "overview": "Shasta County seeks community action planning and organizational consulting in the Community Services Block Grant context. The recorded scope calls for needs assessment, governance support and strategic planning. The work also includes staff training, data analysis and performance measurement. These activities support a plan grounded in community needs and organizational performance.",
   "components": [
    "Community Action Plan and needs assessment",
    "Agency governance and consulting",
    "Strategic planning and staff training",
    "Data analysis and performance measurement"
   ]
  }
 },
 {
  "id": "RFP-SCRTD-2026-1111",
  "version": 1,
  "url": "https://scrtd.org/wp-content/uploads/2026/11/SCRTD_RFP_2026-1111.pdf",
  "scope": "RFP 2026-1111. Operational planning for nine fixed routes, ADA service classification, demand and cost modeling, GIS coverage, service delivery options and implementation roadmap.",
  "detail": {
   "level": "reviewed",
   "overview": "The district requires a decision-oriented operational and ADA complementary paratransit study for its existing fixed-route service. The consultant must classify routes under federal requirements, verify other providers' actual coverage, identify remaining obligations with editable GIS, model near- and medium-term demand and cost, and recommend a coordinated service model. The final report, roadmap and Board presentation are core tasks; ADA plan development and implementation support are optional and separately priced.",
   "components": [
    "Inventory current service and verify coverage with neighboring providers",
    "Complete route and segment classification and ADA regulatory analysis",
    "Map service areas and verified gaps with editable GIS files",
    "Model demand, cost and alternative delivery arrangements",
    "Coordinate with transport providers and accessibility stakeholders",
    "Deliver final report, implementation roadmap and Board presentation",
    "Separately price optional ADA implementation support"
   ],
   "document": "https://scrtd.org/wp-content/uploads/2026/11/SCRTD_RFP_2026-1111.pdf",
   "source": "https://scrtd.org/wp-content/uploads/2026/11/SCRTD_RFP_2026-1111.pdf"
  }
 },
 {
  "id": "RFP-PENINSULA-FAMILY-SERVICE-COMMS-PLANNING-2027",
  "version": 1,
  "url": "https://www.idealist.org/en/nonprofit-job/0c01e514cb7b4e4dae9a697034e6bccf-communications-marketing-engagement-planning-consultant-rfp-peninsula-family-service-san-mateo",
  "scope": "Communications, Marketing & Engagement Planning Consultant (RFP). Develop an organizational messaging framework and a three-year communications, marketing and engagement plan with the internal team. Scope includes stakeholder input, audience-specific messaging and practical implementation recommendations.",
  "detail": {
   "level": "reviewed",
   "overview": "Peninsula Family Service seeks a communications, marketing and engagement planning consultant. The work builds on existing strategic planning, SWOT and stakeholder findings, in collaboration with the internal communications team. It includes audience segmentation, brand positioning, a clear value proposition and audience-specific messaging. The consultant will translate the strategy into a three-year plan with practical implementation recommendations and success measures.",
   "components": [
    "Review existing research and engage the internal MarCom team",
    "Define audience segments, positioning and messaging",
    "Develop an aligned three-year communications, marketing and engagement plan",
    "Recommend implementation steps and measures of success"
   ],
   "source": "https://www.idealist.org/en/nonprofit-job/0c01e514cb7b4e4dae9a697034e6bccf-communications-marketing-engagement-planning-consultant-rfp-peninsula-family-service-san-mateo"
  }
 },
 {
  "id": "RFP-MASS-SERVICE-ALLIANCE-NEEDS-ASSESSMENT-2027",
  "version": 1,
  "url": "https://www.mass-service.org/grants",
  "scope": "Statewide service and volunteerism needs assessment: stakeholder engagement, analysis, strategic recommendations and a repeatable assessment framework",
  "detail": {
   "level": "reviewed",
   "overview": "Massachusetts Service Alliance seeks a statewide assessment of needs related to service and volunteerism. The work involves engagement across nonprofits, volunteer connectors, government and other relevant partners to understand needs and opportunities. The findings should inform strategic priorities, resource allocation, partnerships and programs. The consultant is also expected to develop a sustainable framework that can be used for future assessments.",
   "components": [
    "Engage service and volunteerism stakeholders",
    "Assess statewide needs and synthesize findings",
    "Recommend strategic priorities and resource or partnership opportunities",
    "Create a repeatable assessment framework"
   ],
   "source": "https://www.mass-service.org/grants"
  }
 },
 {
  "id": "RFP-KAUFFMAN-TEACH-KC-EVALUATION-2027",
  "version": 1,
  "url": "https://www.kauffman.org/request-for-proposals/teach-kc-collective-impact-evaluation-rfp/",
  "scope": "Teach KC collective impact evaluation",
  "detail": {
   "level": "reviewed",
   "overview": "The Kauffman Foundation seeks an evaluation of Teach KC's collective-impact work and connected educator pathways. The evaluation will examine implementation by coalition partners, participant outcomes, systems-level changes and relevant grant benchmarks. Longitudinal mixed-methods research and educator or community engagement will help explain progress. The scope also includes evaluating the costs and benefits of the work.",
   "components": [
    "Evaluate coalition implementation and educator pathways",
    "Track participant outcomes and systems-level changes",
    "Use longitudinal mixed-methods research and stakeholder engagement",
    "Examine costs, benefits and return on investment"
   ],
   "source": "https://www.kauffman.org/request-for-proposals/teach-kc-collective-impact-evaluation-rfp/",
   "budgetEvidence": {
    "label": "Not disclosed (issuer Q&A)",
    "source": "https://www.kauffman.org/request-for-proposals/teach-kc-collective-impact-evaluation-rfp/"
   }
  }
 },
 {
  "id": "RFP-HEIFER-20271204PD-COMPANY",
  "version": 1,
  "url": "https://media-refresh.heifer.org/wp-content/uploads/Governance-and-Distributed-Network-Advisory-Services-Companies-Final.pdf",
  "scope": "Governance and distributed network advisory, Companies (20271204PD)",
  "detail": {
   "level": "reviewed",
   "overview": "Heifer International seeks a company to advise on governance and its distributed network. The focus is strengthening governance and internal capacity across the network while maintaining organizational alignment and fiduciary safeguards. The advisor should support coherent practices for a distributed operating context. This is advisory work rather than a wholesale replacement of the operating system.",
   "components": [
    "Assess governance and distributed-network needs",
    "Advise on aligned, fiduciary-safe governance",
    "Support internal capacity building",
    "Recommend practical approaches for network coherence"
   ],
   "source": "https://media-refresh.heifer.org/wp-content/uploads/Governance-and-Distributed-Network-Advisory-Services-Companies-Final.pdf"
  }
 },
 {
  "id": "RFP-CAAA-COP3-EVALUATION-2027",
  "version": 1,
  "url": "https://alabamaimpacthub.org/cop3",
  "scope": "CoP3 program evaluation",
  "detail": {
   "level": "reviewed",
   "overview": "The Community Action Association of Alabama seeks independent evaluation support for its CoP3 work. The evaluator will develop a plan, performance matrices aligned with CSBG performance management, baseline instrumentation and a data dictionary. The engagement includes quarterly review of data and training or technical assistance, needs-dashboard analysis and customer satisfaction evidence. Rapid-cycle learning should help assess and improve multiple initiatives each year.",
   "components": [
    "Create evaluation plan, performance matrices and baseline instruments",
    "Develop a data dictionary and review quarterly performance",
    "Analyze needs-dashboard and customer satisfaction evidence",
    "Measure and support rapid-cycle learning initiatives"
   ],
   "source": "https://alabamaimpacthub.org/cop3"
  }
 },
 {
  "id": "RFP-START-NETWORK-AI-HUMANITARIAN-ANALYSIS",
  "version": 1,
  "url": "https://startnetwork.org/about/jobs/rfp-ai-enabled-rapid-humanitarian-analysis-platform",
  "scope": "AI-enabled rapid humanitarian analysis platform",
  "detail": {
   "level": "notice",
   "overview": "Start Network seeks design and implementation of a customized AI-enabled platform for rapid humanitarian analysis. The issuer notice describes combining trusted data sources and AI-supported research into short evidence-based crisis briefings that inform rapid Start Fund decisions. The detailed supplier requirements and acceptance criteria reside in the linked full RFP and have not been verified.",
   "components": [
    "Design and implement a platform using trusted humanitarian data",
    "Support AI-assisted analysis and crisis briefing generation",
    "Maintain evidence-linked outputs to inform rapid funding decisions"
   ],
   "document": "https://startnetwork.org/about/jobs/rfp-ai-enabled-rapid-humanitarian-analysis-platform",
   "source": "https://startnetwork.org/about/jobs/rfp-ai-enabled-rapid-humanitarian-analysis-platform"
  }
 },
 {
  "id": "RFP-SHAWNEE-HEALTH-WEBSITE-2027",
  "version": 1,
  "url": "https://www.shawneehealth.com/2026/12/07/shawnee-health-request-for-proposal/",
  "scope": "Website redesign",
  "detail": {
   "level": "reviewed",
   "overview": "Shawnee Health seeks a modern, accessible and user-centered website redesign. The website should make care and service information easier to find and connect users with patient tools, including scheduling, payments and the patient portal. Design should support accessible navigation, financial-assistance information and clear calls to action. The notice identifies a target launch in May 2027.",
   "components": [
    "Redesign the website with accessibility and usability in mind",
    "Improve navigation to health services and financial assistance",
    "Provide clear pathways to patient portal, scheduling and payments",
    "Support redirects, click-to-call and launch"
   ],
   "source": "https://www.shawneehealth.com/2026/12/07/shawnee-health-request-for-proposal/",
   "budgetEvidence": {
    "label": "Not disclosed (issuer answers)",
    "source": "https://www.shawneehealth.com/2026/12/07/shawnee-health-request-for-proposal/"
   }
  }
 },
 {
  "id": "RFP-WILLAMETTE-RURAL-HEALTH-EVALUATION-2027",
  "version": 1,
  "url": "https://willamettehealthcouncil.org/funding-opportunities/request-for-proposals/",
  "scope": "Rural health project evaluation",
  "detail": {
   "level": "reviewed",
   "overview": "Willamette Health Council seeks evaluation support for rural health projects in Marion and Polk counties. Applicants may respond to one or both distinct projects. Evaluation should assess implementation, outcomes and community impact. The findings are intended to support continuous improvement and future planning.",
   "components": [
    "Assess implementation of the selected rural health project or projects",
    "Evaluate outcomes and community impact",
    "Translate evidence into continuous-improvement insights",
    "Support future planning"
   ],
   "source": "https://willamettehealthcouncil.org/funding-opportunities/request-for-proposals/"
  }
 },
 {
  "id": "RFP-UMARYLAND-BPM059969-SAFE-MEL",
  "version": 1,
  "url": "https://www.highergov.com/sl/contract-opportunity/md-monitoring-evaluation-and-learning-me-78018773/",
  "scope": "Monitoring, evaluation and learning (BPM059969)",
  "detail": {
   "level": "notice",
   "overview": "The SAFE Center seeks a practical monitoring, evaluation and learning framework that builds on its current systems. The reported scope includes assessing potential uses of AI for data, analysis and reporting while addressing survivor confidentiality and university security requirements. AI implementation is not identified as a required deliverable in the available notice. The full official package must be checked for the controlling requirements.",
   "components": [
    "Assess existing MEL practices and systems",
    "Develop a practical, maintainable MEL framework",
    "Evaluate potential AI applications and privacy or security safeguards",
    "Plan phased implementation with stakeholders"
   ]
  }
 },
 {
  "id": "RFP-AORN-FOUNDATION-BRAND-DIGITAL-STRATEGY-2027",
  "version": 1,
  "url": "https://nonprofit-jobs.org/RFP-Work-Hub/opportunities/aorn-foundation-brand-marketing-digital-engagement-strategy/aorn-foundation-brand-marketing-digital-engagement-strategy-rfp.pdf",
  "scope": "Brand, marketing, communications and digital engagement strategy",
  "detail": {
   "level": "reviewed",
   "overview": "The AORN Foundation seeks a cohesive brand, marketing, communications and digital engagement strategy. The consultant will clarify the Foundation's positioning and messaging, including its case for support and priority audience segments. The strategy should connect campaign and content planning with audience journeys, future website requirements and digital fundraising needs. The engagement culminates in actionable recommendations and an implementation roadmap, not ongoing execution or website development unless separately negotiated.",
   "components": [
    "Develop brand positioning, key messages and case for support",
    "Define audience segments, personas and engagement journeys",
    "Design integrated campaign, content and communications strategy",
    "Recommend future website content architecture, UX and digital fundraising tools",
    "Deliver a prioritized roadmap and success measures"
   ],
   "source": "https://nonprofit-jobs.org/RFP-Work-Hub/opportunities/aorn-foundation-brand-marketing-digital-engagement-strategy/aorn-foundation-brand-marketing-digital-engagement-strategy-rfp.pdf"
  }
 },
 {
  "id": "RFP-EPC-MN-CRADLE-TO-CAREER-DATA-PROTOTYPE",
  "version": 1,
  "url": "https://www.idealist.org/en/nonprofit-job/a598463b989d4cedb1832a1edc6b72c5-consultant-to-build-minnesota-cradle-to-career-data-tool-prototype-education-partnerships-coalition-of-minnesota-minneapolis",
  "scope": "Minnesota cradle-to-career data tool prototype",
  "detail": {
   "level": "reviewed",
   "overview": "The Education Partnerships Coalition of Minnesota seeks a prototype data tool that enables communities to compare and visualize selected cradle-to-career population indicators. The tool should draw on publicly accessible or reliably obtainable data and account for availability, privacy and disaggregation limitations. The prototype should be usable for the intended audiences while documenting data choices and dependencies. The work should also provide a basis for future expansion and maintenance.",
   "components": [
    "Identify and source relevant cradle-to-career indicators",
    "Prototype comparison and visualization functionality",
    "Address privacy, disaggregation, availability and update dependencies",
    "Document the prototype and future expansion or upkeep needs"
   ],
   "source": "https://www.idealist.org/en/nonprofit-job/a598463b989d4cedb1832a1edc6b72c5-consultant-to-build-minnesota-cradle-to-career-data-tool-prototype-education-partnerships-coalition-of-minnesota-minneapolis"
  }
 },
 {
  "id": "RFP-HACIA-DEVELOPMENT-FUNDRAISING-2027",
  "version": 1,
  "url": "https://www.haciaworks.org/news/2026-development-fundraising-rfp/",
  "scope": "Development and fundraising services; grant strategy and Salesforce data infrastructure",
  "detail": {
   "level": "reviewed",
   "overview": "HACIA seeks development and fundraising assistance with a strong emphasis on grant strategy and operations. The consultant will prioritize prospects, prepare funding requests and support grant management and reporting. The work includes building reusable infrastructure, such as a funder database, calendar, templates and proposal language, and leveraging outcomes data in Salesforce. The intent is to leave a usable development foundation for a future permanent hire.",
   "components": [
    "Build and prioritize a grant funder pipeline",
    "Develop funding requests and support grant reporting",
    "Create reusable fundraising systems, templates and calendar",
    "Use Salesforce outcomes data and prepare an operational handoff"
   ],
   "source": "https://www.haciaworks.org/news/2026-development-fundraising-rfp/"
  }
 },
 {
  "id": "RFP-COMMUNITY-SMILES-IT-ASSESSMENT-2027",
  "version": 1,
  "url": "https://communitysmiles.org/uncategorized/request-for-proposals-information-technology-assessment-and-consulting-services/",
  "scope": "Information technology assessment and strategic technology roadmap",
  "detail": {
   "level": "notice",
   "overview": "Community Smiles Dental seeks a comprehensive assessment of its clinical and administrative technology environment. The assessment should identify improvements in integration, cybersecurity and efficiency, including requirements associated with expansion to a third clinic. The consultant will recommend a strategic roadmap for future technology investment. The full RFP should be reviewed to confirm the detailed assessment and security requirements.",
   "components": [
    "Review clinical and administrative IT",
    "Assess cybersecurity and systems integration",
    "Consider third-clinic expansion needs",
    "Recommend a strategic technology investment roadmap"
   ]
  }
 },
 {
  "id": "RFP-ECIDA-MARKETING-PLAN-2027",
  "version": 1,
  "url": "https://effinghamindustry.com/images/uploads/REVISED_ECIDA_Marketing_Plan_RFP.pdf",
  "scope": "ECIDA marketing plan and communications strategy",
  "detail": {
   "level": "recorded",
   "overview": "ECIDA seeks a marketing plan and communications strategy focused on its economic development work. The scope is distinct from the authority's separate rebranding and website solicitation. Confirm the detailed audience, deliverables and implementation expectations in the full request.",
   "components": [
    "Develop an economic development marketing plan",
    "Develop a communications strategy"
   ]
  }
 },
 {
  "id": "RFP-ECIDA-REBRANDING-2027",
  "version": 1,
  "url": "https://effinghamindustry.com/images/uploads/REVISED_ECIDA_Rebranding_RFP.pdf",
  "scope": "Organizational rebranding, brand development and website launch",
  "detail": {
   "level": "recorded",
   "overview": "ECIDA seeks an organizational rebranding engagement that includes brand development and a website launch. This solicitation is separate from the marketing-plan and communications-strategy project. The recorded scope establishes a brand and web delivery focus; detailed technical and creative requirements require source review.",
   "components": [
    "Organizational rebranding",
    "Brand development",
    "Website launch"
   ]
  }
 },
 {
  "id": "RFP-OBAMA-FOUNDATION-INTEGRATED-DIGITAL-MEDIA-FUNDRAISING",
  "version": 1,
  "url": "https://assets.ctfassets.net/l7h59hfnlxjx/2JCWjh8RmEqVv34EKSPYXU/2f7ac52578b8e1b0fabfabcdee0c8e71/Integrated_Fundraising_and_Media_RFP_One_pager.pdf",
  "scope": "Integrated digital media and fundraising strategy and execution",
  "detail": {
   "level": "limited",
   "overview": "The Obama Foundation has announced an integrated digital media and fundraising strategy and execution opportunity. The full RFP is NDA-gated, so specific channels, outputs and allocation of media spend cannot be confirmed from the recorded notice.",
   "components": [
    "Integrated digital media strategy",
    "Fundraising strategy and execution"
   ]
  }
 },
 {
  "id": "RFP-OBAMA-FOUNDATION-SPORTS-LEADERSHIP-DIGITAL-CONTENT",
  "version": 1,
  "url": "https://assets.ctfassets.net/l7h59hfnlxjx/4etmGNFNvgv6DapNgV74Fv/7ea5062f159751f7e23fcfa0479de2bc/Sports_Leadership_Digital_Content_and_Educational_Resource_Development_RFP_One_Pager.pdf",
  "scope": "Sports leadership digital content and educational resource development",
  "detail": {
   "level": "limited",
   "overview": "The Obama Foundation has announced a sports leadership digital content and educational resource development opportunity. The full RFP is NDA-gated, so the required formats, content volume and production responsibilities remain unverified.",
   "components": [
    "Sports leadership digital content",
    "Educational resource development"
   ]
  }
 },
 {
  "id": "RFP-CARE-UK-AI-EXPERT-SUPPORT-2027",
  "version": 1,
  "url": "https://ciuk.hacdn.org/media/documents/Invitation_to_Tender_-_AI_Expert_Support.pdf",
  "scope": "AI maturity, responsible AI governance, risk framework, Copilot, workflows, training and implementation support",
  "detail": {
   "level": "reviewed",
   "overview": "CARE International UK seeks support advancing organizational AI maturity and responsible adoption. The consultant will assess present practices, risks and governance needs and identify practical opportunities for AI-enabled workflows. The engagement includes Copilot-oriented use cases, role-based training and implementation guidance. Recommendations and reporting should help CARE apply AI capabilities in a coherent and responsible way.",
   "components": [
    "Assess AI maturity, risks and current practices",
    "Develop responsible AI governance and risk framework recommendations",
    "Identify Copilot and practical workflow opportunities",
    "Provide role-based training, implementation support and reporting"
   ],
   "source": "https://ciuk.hacdn.org/media/documents/Invitation_to_Tender_-_AI_Expert_Support.pdf"
  }
 },
 {
  "id": "RFP-IRC-JR00006445-MMA-STRATEGY-EVALUATION",
  "version": 1,
  "url": "https://theirc.wd1.myworkdayjobs.com/en-US/External_Careers/job/Global-Roving/External-Evaluation-of-the-MMA-Strategy-Implementation--2025-2030-_JR00006445",
  "scope": "Independent external evaluation of Moving Minds Alliance 2025–2030 strategy implementation and advocacy measurement indicators",
  "detail": {
   "level": "notice",
   "overview": "The International Rescue Committee is seeking an independent external evaluation of Moving Minds Alliance's 2025–2030 strategy implementation. The available recorded notice also identifies advocacy measurement indicators as a focus. Detailed evaluation questions, methods and outputs remain subject to review of the full solicitation.",
   "components": [
    "Evaluate strategy implementation",
    "Assess advocacy measurement indicators"
   ]
  }
 },
 {
  "id": "RFP-TNLCF-C0193-AI-LEARNING-EVALUATION",
  "version": 1,
  "url": "https://www.sell2wales.gov.wales/search/show/search_view.aspx?ID=NOV681475&catID=",
  "scope": "C0193 AI programme learning and evaluation: community-powered AI grants and capacity-building impact",
  "detail": {
   "level": "recorded",
   "overview": "The National Lottery Community Fund seeks learning and evaluation support for its community-powered AI programme. The recorded scope concerns the impact of grants and capacity-building activities. The engagement should produce evidence and learning about the programme rather than deliver the funded community projects themselves. The precise evaluation design and outputs require confirmation in the full notice.",
   "components": [
    "Evaluate community-powered AI grant activity",
    "Assess capacity-building impact",
    "Support programme learning"
   ],
   "budgetEvidence": {
    "label": "£83,333 estimate (excl. VAT)",
    "source": "https://www.sell2wales.gov.wales/search/show/search_view.aspx?ID=NOV681475&catID="
   }
  }
 },
 {
  "id": "RFP-BRITISH-COUNCIL-UK1550-ALUMNI-HUBSPOT",
  "version": 1,
  "url": "https://www.sell2wales.gov.wales/search/show/search_view.aspx?ID=DEC683371&catID=",
  "scope": "UK_1550 Alumni UK HubSpot CRM discovery, implementation, data architecture, reporting, governance, Cvent integration and optimization",
  "detail": {
   "level": "recorded",
   "overview": "The British Council seeks CRM discovery, implementation and optimization for the Alumni UK programme. The work centers on HubSpot, with data architecture, reporting and governance as key components. The recorded scope also identifies integration with Cvent. Discovery and implementation should be viewed as connected workstreams within the same engagement.",
   "components": [
    "HubSpot discovery and implementation",
    "Data architecture, reporting and governance",
    "Cvent integration",
    "CRM optimization"
   ],
   "budgetEvidence": {
    "label": "£450K estimate (excl. VAT)",
    "source": "https://www.sell2wales.gov.wales/search/show/search_view.aspx?ID=DEC683371&catID="
   }
  }
 },
 {
  "id": "RFP-INNOVATION-SASKATCHEWAN-S-26-13-AI",
  "version": 1,
  "url": "https://www.sasktenders.ca/Competitions/Print?id=7ad6a5c1-1d50-46ef-82e3-bdab3438ddf8",
  "scope": "S-26-13 AI strategy and implementation initiative",
  "detail": {
   "level": "limited",
   "overview": "Innovation Saskatchewan seeks an AI strategy and implementation initiative. The notice identifies both strategy and implementation, but specific use cases, deliverables and technical scope require review of the procurement documents.",
   "components": [
    "AI strategy",
    "AI implementation initiative"
   ]
  }
 },
 {
  "id": "RFP-VAUGHAN-CHC-STRATEGIC-PLANNING",
  "version": 1,
  "url": "https://www.charityvillage.com/job/request-proposals-rfp-strategic-planning-consulting-services-376680",
  "scope": "Strategic planning, community health centre stakeholder engagement and priorities for implementation",
  "detail": {
   "level": "recorded",
   "overview": "Vaughan Community Health Centre seeks strategic planning support. The work includes engagement with community health centre stakeholders and identification of priorities for implementation. The detailed planning process and final deliverables should be confirmed in the RFP.",
   "components": [
    "Facilitate strategic planning",
    "Engage community health centre stakeholders",
    "Identify implementation priorities"
   ]
  }
 },
 {
  "id": "RFP-NEXUS-UK-DATA-GOVERNANCE-2027",
  "version": 1,
  "url": "https://www.sell2wales.gov.wales/search/show/search_view.aspx?ID=DEC689545&catID=",
  "scope": "Data governance maturity, operating model and multi-year roadmap",
  "detail": {
   "level": "recorded",
   "overview": "Nexus seeks support assessing data governance maturity and developing a future operating model. The engagement connects an understanding of current capabilities with recommendations for organizational governance arrangements. A multi-year roadmap is part of the recorded scope.",
   "components": [
    "Assess data governance maturity",
    "Develop a data governance operating model",
    "Prepare a multi-year implementation roadmap"
   ],
   "budgetEvidence": {
    "label": "£200K estimate (excl. VAT)",
    "source": "https://www.sell2wales.gov.wales/search/show/search_view.aspx?ID=DEC689545&catID="
   }
  }
 },
 {
  "id": "RFP-SFA-RFP-018-2026-STRATEGY",
  "version": 1,
  "url": "https://scienceforafrica.foundation/tender/rfp-consultancy-services-strategy-development-support-sfa-foundation",
  "scope": "RFP-018-2026 organizational strategy for 2028–2032: end-strategy review, theory of change, implementation and financing",
  "detail": {
   "level": "reviewed",
   "overview": "The Science for Africa Foundation seeks consultancy support for its 2028–2032 strategic plan, with a longer seven-to-ten-year outlook. The issuer tender calls for strategy formation supported by assessment of internal and external context and stakeholder consultation, development of strategic direction and practical implementation considerations. Longer-term opportunities beyond the five-year period should be prioritized separately.",
   "components": [
    "Review institutional strategy, external environment and strategic context",
    "Engage stakeholders and consolidate evidence",
    "Develop strategic direction and priorities for 2028–2032",
    "Identify longer-term outlook and implementation considerations"
   ],
   "document": "https://scienceforafrica.foundation/tender/rfp-consultancy-services-strategy-development-support-sfa-foundation",
   "source": "https://scienceforafrica.foundation/tender/rfp-consultancy-services-strategy-development-support-sfa-foundation"
  }
 },
 {
  "id": "RFP-SFA-SHAREPOINT-DMS-MIGRATION",
  "version": 1,
  "url": "https://scienceforafrica.foundation/tender/rfp-consultancy-design-and-implement-sharepoint-intranet-document-management-system-and-data",
  "scope": "SharePoint intranet, document management and data migration: metadata, access controls, knowledge governance and training",
  "detail": {
   "level": "reviewed",
   "overview": "The Science for Africa Foundation seeks specialist design and configuration of a structured SharePoint intranet and governed document management system. The project calls for consistent staff access to approved resources, reusable page templates, structured libraries and migration of priority content. Internal teams must receive the documentation and knowledge transfer needed to operate and evolve the solution.",
   "components": [
    "Design SharePoint intranet architecture and staff-facing navigation",
    "Configure governed document libraries and reusable page templates",
    "Plan and migrate priority content into the new information architecture",
    "Establish document governance, permissions and consistent access",
    "Produce reusable templates, documentation, training and knowledge transfer"
   ],
   "document": "https://scienceforafrica.foundation/tender/rfp-consultancy-design-and-implement-sharepoint-intranet-document-management-system-and-data",
   "source": "https://scienceforafrica.foundation/tender/rfp-consultancy-design-and-implement-sharepoint-intranet-document-management-system-and-data"
  }
 },
 {
  "id": "RFP-COE-12281-MULTILEVEL-GOVERNANCE",
  "version": 1,
  "url": "https://www.coe.int/ru/web/congress/-/call-for-tenders-international-consultancy-services-in-the-field-of-multilevel-governance?redirect=/ru/web/congress/34th-session-youth-delegates",
  "scope": "International multilevel governance consultancy, AI governance, digital transformation and local democratic administration",
  "detail": {
   "level": "notice",
   "overview": "The Council of Europe is seeking consultancy support in multilevel governance, including AI governance, digital transformation and local democratic administration. This is an international procurement with scope potentially organized by area or lot. The detailed assignments, eligible lots and geography remain subject to the tender documents.",
   "components": [
    "Multilevel and local democratic governance advisory",
    "AI governance",
    "Digital transformation"
   ]
  }
 },
 {
  "id": "RFP-UNICEF-503983-MENTAL-HEALTH-DATA-EVIDENCE",
  "version": 1,
  "url": "https://www.ungm.org/Public/Notice/323998",
  "scope": "RFPS-NYH-2026-503983 long-term technical services for child and adolescent mental health and psychosocial wellbeing measurement, data and evidence",
  "detail": {
   "level": "notice",
   "overview": "UNICEF seeks long-term technical services related to child and adolescent mental health and psychosocial wellbeing. The recorded notice emphasizes measurement, data and evidence. The detailed methods, assignment structure and outputs must be confirmed from the full technical terms.",
   "components": [
    "Mental health and psychosocial wellbeing measurement",
    "Data and evidence services",
    "Long-term technical support"
   ]
  }
 },
 {
  "id": "RFP-UNITAID-325319-PPH-EVALUATION",
  "version": 1,
  "url": "https://www.ungm.org/Public/Notice/325319",
  "scope": "Portfolio evaluation of Unitaid investments in postpartum haemorrhage",
  "detail": {
   "level": "limited",
   "overview": "Unitaid seeks a portfolio evaluation of its investments relating to postpartum haemorrhage. The available scope does not establish the evaluation methodology or deliverables; the full terms should be consulted.",
   "components": [
    "Evaluate the relevant investment portfolio"
   ]
  }
 },
 {
  "id": "RFP-EIT-UM-STRATEGIC-AGENDA-2028-2034",
  "version": 1,
  "url": "https://www.eiturbanmobility.eu/request-for-proposal/strategic-consulting-services/",
  "scope": "Strategic agenda 2028–2034, operating model, sustainability and implementation roadmap",
  "detail": {
   "level": "reviewed",
   "overview": "The extended EIT Urban Mobility RFP seeks strategic consulting for the 2028–2034 Strategic Agenda and the organization's long-term financial sustainability. The work includes diagnostic assessment and benchmarking, future-state design, a stakeholder value proposition, funding scenarios, impact framework, implementation roadmap and contingency/transition planning. Delivery is milestone-based and requires coordination with the steering committee.",
   "components": [
    "Deliver inception, stakeholder engagement and diagnostic benchmarking",
    "Develop strategic agenda and future-state design with stakeholder value proposition",
    "Develop financial sustainability and EIT funding scenarios",
    "Define impact framework, KPI targets and multi-year implementation roadmap",
    "Prepare standalone contingency and transition plan and leadership presentation"
   ],
   "document": "https://www.eiturbanmobility.eu/wp-content/uploads/2026/12/Strategic-Consulting-Services-ext.pdf",
   "budgetEvidence": {
    "label": "€365K max (€350K fees + €15K travel; excl. VAT)",
    "source": "https://www.eiturbanmobility.eu/wp-content/uploads/2026/12/Strategic-Consulting-Services-ext.pdf"
   }
  }
 },
 {
  "id": "RFP-DEKALB-IL-STRATEGIC-PLANNING-2027",
  "version": 1,
  "url": "https://dekalbcounty.org/wp-content/uploads/2026/12/DeKalb-County-Strategic-Planning.pdf",
  "scope": "County-wide strategic planning: stakeholder and elected-official engagement, shared priorities, framework and measurable action plan",
  "detail": {
   "level": "reviewed",
   "overview": "DeKalb County seeks an inclusive county-wide strategic planning process. The consultant must assess existing county documents, facilitate conversations with elected officials, departments and community stakeholders, synthesize priorities and develop actionable goals with accountability measures. Final deliverables include the strategic plan, implementation and measurement framework and presentations.",
   "components": [
    "Review operating, budget, capital and departmental plans",
    "Facilitate elected-official, staff and community engagement",
    "Identify shared priorities and measurable strategic goals",
    "Prepare implementation and accountability framework",
    "Present final strategic plan and supporting materials"
   ],
   "document": "https://dekalbcounty.org/wp-content/uploads/2026/12/DeKalb-County-Strategic-Planning.pdf",
   "source": "https://dekalbcounty.org/wp-content/uploads/2026/12/DeKalb-County-Strategic-Planning.pdf"
  }
 },
 {
  "id": "RFP-OSBHA-RESOURCE-DEVELOPMENT-2027",
  "version": 1,
  "url": "https://www.idealist.org/en/nonprofit-job/712e84c98dc84e8da43a6bf78282b873-resource-development-grant-writing-consultant-ohio-school-based-health-alliance-columbus",
  "scope": "Resource development and grant writing contractor: health alliance fundraising strategy, grant proposals and donor development",
  "detail": {
   "level": "reviewed",
   "overview": "The Ohio School-Based Health Alliance seeks a resource-development consultant working with its Executive Director. The issuer posting emphasizes grant opportunity identification, funder engagement, competitive proposal preparation and a strategic approach to expanding philanthropic support. Proposers should outline their workflow and expected deliverables, with the retainer dependent on scope and effort.",
   "components": [
    "Identify and prioritize funding opportunities",
    "Develop funder relationships and donor strategies",
    "Draft competitive grant proposals and supporting materials",
    "Recommend tools, including AI where appropriate, to improve resource development"
   ],
   "document": "https://www.idealist.org/en/nonprofit-job/712e84c98dc84e8da43a6bf78282b873-resource-development-grant-writing-consultant-ohio-school-based-health-alliance-columbus",
   "source": "https://www.idealist.org/en/nonprofit-job/712e84c98dc84e8da43a6bf78282b873-resource-development-grant-writing-consultant-ohio-school-based-health-alliance-columbus",
   "budgetEvidence": {
    "label": "$2.5K–$4K/month (anticipated retainer)",
    "source": "https://www.idealist.org/en/nonprofit-job/712e84c98dc84e8da43a6bf78282b873-resource-development-grant-writing-consultant-ohio-school-based-health-alliance-columbus"
   }
  }
 },
 {
  "id": "RFP-GLOBAL-GROWERS-COMMUNICATIONS-2027",
  "version": 1,
  "url": "https://www.idealist.org/en/nonprofit-job/4d39d2145e004d6d974564840f6aba20-communications-contractor-global-growers-network-decatur",
  "scope": "Communications services for nonprofit food/agriculture network: email, campaigns, website, social and reports",
  "detail": {
   "level": "recorded",
   "overview": "Global Growers Network seeks communications services for its nonprofit food and agriculture network. The recorded scope covers multiple communications channels, including email, website and social media, as well as campaigns and reports. Specific content volumes, cadence and approvals depend on the request.",
   "components": [
    "Email and campaign communications",
    "Website and social media communications",
    "Reports"
   ],
   "budgetEvidence": {
    "label": "$2.5K/month (issuer listing; estimate)",
    "source": "https://www.idealist.org/en/nonprofit-job/4d39d2145e004d6d974564840f6aba20-communications-contractor-global-growers-network-decatur"
   }
  }
 },
 {
  "id": "RFP-UNHCR-325795-EVALUATION-FRAMEWORK",
  "version": 1,
  "url": "https://www.ungm.org/Public/Notice/325795",
  "scope": "Evaluation services framework for UNHCR's global evaluation work",
  "detail": {
   "level": "notice",
   "overview": "UNHCR seeks suppliers for an evaluation services framework supporting its global evaluation work. The recorded procurement is organized across multiple lots. Establishing a framework does not itself guarantee individual assignments or revenue; consult the full lot requirements for detailed evaluation services.",
   "components": [
    "Global evaluation services",
    "Multi-lot framework delivery"
   ]
  }
 },
 {
  "id": "RFP-PARK-HEIGHTS-WEBSITE-2027",
  "version": 1,
  "url": "https://boldnewheights.org/rfp-website/",
  "scope": "Website strategy, design, development & launch",
  "detail": {
   "level": "reviewed",
   "overview": "Park Heights Renaissance seeks a redesigned website to raise awareness and mobilize support for its work. The consultant will assess existing content and the current website, then recommend information architecture, audience journeys and conversion pathways. The engagement includes visually engaging design, website development and launch. Accessibility, search visibility and a usable handoff should be considered in accordance with the recorded request.",
   "components": [
    "Assess current website and content inventory",
    "Develop sitemap, templates and audience journeys",
    "Design and build an accessible, engaging campaign-style website",
    "Support launch, search visibility, staff training and handoff"
   ],
   "source": "https://boldnewheights.org/rfp-website/"
  }
 },
 {
  "id": "RFP-PGCF-STRATEGIC-PLANNING-2027",
  "version": 1,
  "url": "https://www.pgcf.ca/news/83/74/Strategic-Planning-Consultant",
  "scope": "Board-directed strategic planning consulting",
  "detail": {
   "level": "reviewed",
   "overview": "PGCF seeks a Board-led, staff-informed five-year strategy and operational implementation plan. The consultant will prepare and facilitate in-person sessions with governance committee, Board and staff, synthesize priorities and translate them into measurable action. The final package includes the strategy, implementation and measurement tools, and a Board presentation.",
   "components": [
    "Review existing priorities and confirm the planning process",
    "Facilitate Board and staff planning sessions in Prince George",
    "Produce a five-year strategic plan and external summary",
    "Create an operational implementation plan with measures",
    "Present final materials to the Board in editable formats"
   ],
   "document": "https://www.pgcf.ca/news/83/74/Strategic-Planning-Consultant",
   "source": "https://www.pgcf.ca/news/83/74/Strategic-Planning-Consultant",
   "budgetEvidence": {
    "label": "Bidder-priced (all-inclusive fixed fee requested)",
    "source": "https://www.pgcf.ca/news/83/74/Strategic-Planning-Consultant"
   }
  }
 },
 {
  "id": "RFP-MERIDIAN-DATA-SALESFORCE-2027",
  "version": 1,
  "url": "https://meridian.org/announcement/request-for-quotation-rfq-data-and-salesforce-services/",
  "scope": "RFQ – data and Salesforce services",
  "detail": {
   "level": "reviewed",
   "overview": "Meridian International Center seeks data and Salesforce services to strengthen how it manages program and engagement information. The consultant will consolidate and clean existing data before migrating it into Salesforce. The work also includes improving ongoing data collection and enabling staff to use data for reporting and program monitoring. Training and handoff are important to sustaining the new processes.",
   "components": [
    "Consolidate and clean existing data",
    "Migrate information to Salesforce",
    "Improve ongoing data collection and reporting processes",
    "Train staff to use data for engagement and program monitoring"
   ],
   "source": "https://meridian.org/announcement/request-for-quotation-rfq-data-and-salesforce-services/"
  }
 },
 {
  "id": "RFP-UNESCO-324941-DATA-AI",
  "version": 1,
  "url": "https://www.ungm.org/Public/Notice/324941",
  "scope": "Data & AI services, RFP/ADM/DBS/CITO/DGC/10/2026/1",
  "detail": {
   "level": "notice",
   "overview": "UNESCO seeks data and AI services through a prequalified provider pool. The recorded notice describes three separately biddable lots and a four-year framework with work as needed. Responsible AI and technical data capabilities should be assessed against the individual lot terms; no call-offs are guaranteed.",
   "components": [
    "Data services",
    "AI services, including responsible AI where specified",
    "Separately biddable supplier lots"
   ]
  }
 },
 {
  "id": "RFP-VIETHOPE-READY-UNCA-2027",
  "version": 1,
  "url": "https://viethope.org/call-for-proposals-university-needs-and-capacity-assessment-unca-for-ready-project/",
  "scope": "READY university needs and capacity assessment (UNCA)",
  "detail": {
   "level": "reviewed",
   "overview": "VietHope's READY project seeks a university needs and capacity assessment across the Mekong region, covering Cambodia, Laos, Myanmar, Thailand and Vietnam. The research examines university capacity and needs relating to curriculum, teaching and assessment. The results should help inform the project's educational capacity-building priorities. The notice describes two possible research cycles, with later work subject to authorization and funding.",
   "components": [
    "Assess university needs and institutional capacity",
    "Research curriculum, teaching and assessment needs",
    "Conduct regional research across participating countries",
    "Support separate authorized assessment cycles"
   ],
   "source": "https://viethope.org/call-for-proposals-university-needs-and-capacity-assessment-unca-for-ready-project/"
  }
 },
 {
  "id": "RFP-VIETHOPE-READY-LMNA-2027",
  "version": 1,
  "url": "https://viethope.org/call-for-proposals-labour-market-needs-assessment-lmna-for-ready-project/",
  "scope": "READY labour market needs assessment (LMNA)",
  "detail": {
   "level": "recorded",
   "overview": "VietHope's READY project seeks a labour market needs assessment distinct from its university capacity assessment. The recorded scope establishes research into labour market needs, with activity organized in separate potential phases. The detailed research questions, sampling and authorized later work must be confirmed in the solicitation.",
   "components": [
    "Labour market needs assessment",
    "Separate research phases, subject to authorization"
   ]
  }
 },
 {
  "id": "RFP-MONEY-CHARITY-MEL-2027",
  "version": 1,
  "url": "https://themoneycharity.org.uk/invitation-to-tender-monitoring-evaluation-and-learning-partner/",
  "scope": "Monitoring, evaluation and learning partner",
  "detail": {
   "level": "reviewed",
   "overview": "The Money Charity's full ITT seeks a monitoring, evaluation and learning partner to strengthen evidence collection, review and use across its financial wellbeing work. Core outputs include annual external impact reporting, evaluation advice, support with learning and funder communications, and annual review of the MEL approach. The potential scope varies by three annual budget scenarios and additional projects are separately agreed.",
   "components": [
    "Support evaluation design, data quality and learning",
    "Create annual organizational impact report and supporting evidence",
    "Advise on outcomes measurement, reporting and storytelling",
    "Participate in annual learning and planning review",
    "Propose proportionate scope at the stated annual budget levels"
   ],
   "document": "https://themoneycharity.org.uk/wp-content/uploads/2026/12/TMC-Monitoring-Evaluation-and-Learning-Partner-ITT-FINAL.pdf",
   "budgetEvidence": {
    "label": "£25K–£45K/year (indicative; incl. VAT/expenses)",
    "source": "https://themoneycharity.org.uk/wp-content/uploads/2026/12/TMC-Monitoring-Evaluation-and-Learning-Partner-ITT-FINAL.pdf"
   }
  }
 },
 {
  "id": "RFP-RAISING-THE-VILLAGE-VENN-2027",
  "version": 1,
  "url": "https://raisingthevillage.org/rfps",
  "scope": "Venn platform transformation",
  "detail": {
   "level": "limited",
   "overview": "Raising The Village seeks transformation of its Venn platform. The public listing identifies the opportunity, but the full technical package was not accessible in the recorded research. Confirm the platform specifications, intended deliverables and delivery constraints before assessing the work.",
   "components": [
    "Venn platform transformation"
   ]
  }
 },
 {
  "id": "RFP-IHRB-RESPONSIBLE-RECRUITMENT-CASE-STUDIES",
  "version": 1,
  "url": "https://ihrb.teamtailor.com/jobs/8888385-request-for-proposals-narrative-case-studies-on-responsible-recruitment-register",
  "scope": "Responsible Recruitment Register narrative case studies",
  "detail": {
   "level": "reviewed",
   "overview": "The Institute for Human Rights and Business seeks four narrative case studies for the Responsible Recruitment Register and Global Forum 2027. These cases should explain practical implementation, including what was done, costs, challenges, unsuccessful approaches and opportunities for replication. Research will draw on interviews and relevant organizational evidence. Publication and naming of participating organizations require appropriate clearance.",
   "components": [
    "Research and produce four narrative case studies",
    "Interview relevant actors and substantiate practical lessons",
    "Document costs, challenges and replication considerations",
    "Coordinate validation and publication clearance"
   ],
   "source": "https://ihrb.teamtailor.com/jobs/8888385-request-for-proposals-narrative-case-studies-on-responsible-recruitment-register"
  }
 },
 {
  "id": "RFP-MALARIA-CONSORTIUM-MIM-2027-COMMS",
  "version": 1,
  "url": "https://www.malariaconsortium.org/tenders/strategic-communications-public-relations-andevent-management-consultancy-for-mim-2027",
  "scope": "MC-UK-2026-12-021 – SCPR: conference strategic communications, PR and event management",
  "detail": {
   "level": "recorded",
   "overview": "Malaria Consortium seeks strategic communications, public relations and event-management support for its SCPR conference. The recorded scope involves an integrated approach to stakeholder communications associated with the conference. Exact media, production and on-site event responsibilities require the terms of reference.",
   "components": [
    "Conference strategic communications",
    "Public relations and stakeholder communications",
    "Event management"
   ]
  }
 },
 {
  "id": "RFP-WHO-EVALUATION-323204-LTA",
  "version": 1,
  "url": "https://www.ungm.org/Public/Notice/323204",
  "scope": "WHO-SHQ-RFP-26-3045-P-LTA long-term evaluation services",
  "detail": {
   "level": "notice",
   "overview": "The WHO Evaluation Office seeks suppliers for long-term evaluation services. The available notice establishes the evaluation services framework, but specific evaluation methods, assignments and outputs require confirmation in the tender documents.",
   "components": [
    "Long-term evaluation services"
   ]
  }
 },
 {
  "id": "RFP-UNDP-MDA-01183-CCIKMP-PORTAL",
  "version": 1,
  "url": "https://www.ungm.org/Public/Notice/326010",
  "scope": "UNDP-MDA-01183 climate information and knowledge portal",
  "detail": {
   "level": "reviewed",
   "overview": "UNDP Moldova's full RFP seeks enhancement of the existing CCIKMP climate portal through automated data collection and GIS functionality. The assignment covers inception, software requirements and design, implementation and testing, integration of the GIS module and datasets, and deployment. The terms require training and knowledge transfer along with a 12-month warranty and maintenance package, with payment tied to formal acceptance of seven deliverables.",
   "components": [
    "Produce inception and acceptance plan, software requirements and design",
    "Develop automated data collection and GIS tools and integrate them into CCIKMP",
    "Configure GeoServer/MapStore and climate or agrometeorological datasets",
    "Test, document and deploy the integrated system",
    "Train administrators and users and transfer technical knowledge",
    "Deliver 12-month warranty and maintenance support"
   ],
   "document": "https://sc.undp.md/tndgetp_doc/15283/"
  }
 },
 {
  "id": "RFP-CYSEC-18-2026-STRATEGIC-PLAN",
  "version": 1,
  "url": "https://www.cysec.gov.cy/CMSPages/GetFile.aspx?guid=7ca3c5c1-ff68-4f23-8eab-4a6c6949c421",
  "scope": "18/2026 strategic planning consultancy, 2028–2032",
  "detail": {
   "level": "notice",
   "overview": "The Cyprus Securities and Exchange Commission has announced a strategic planning consultancy for the 2028–2032 period. The available issuer announcement establishes the strategy engagement and tender reference, but does not substantiate detailed methodology or outputs.",
   "components": [
    "Strategic planning consultancy for 2028–2032"
   ],
   "budgetEvidence": {
    "label": "€150K estimated (excl. VAT; notice mirror)",
    "source": "https://www.afora.cy/en/item/707ba055-e406-40ad-b532-355a536c0aa7-purchase-of-consultancy-services-to-prepare-the-cyprus"
   }
  }
 },
 {
  "id": "RFP-SCOTTISH-ENTERPRISE-DEC569890-STRATEGY-FRAMEWORK",
  "version": 1,
  "url": "https://www.publiccontractsscotland.gov.uk/search/show/search_view.aspx?ID=DEC569890",
  "scope": "P27-0064/DEC569890 international strategy development support framework",
  "detail": {
   "level": "notice",
   "overview": "Scottish Enterprise seeks a framework supplier for international strategy development support. The recorded procurement identifies strategy development assistance delivered under a single-supplier framework. Specific assignments and scope depend on the tender and future call-offs, which are not guaranteed.",
   "components": [
    "International strategy development support",
    "Framework-based consultancy delivery"
   ]
  }
 },
 {
  "id": "RFP-DRC-DKHQ-00424938-IT-ARCHITECTURE",
  "version": 1,
  "url": "https://drc.ngo/en/tenders/dkhq_rfp_pr_00424938/",
  "scope": "DKHQ_RFP_PR_00424938 IT architecture and resilience advisory",
  "detail": {
   "level": "notice",
   "overview": "The Danish Refugee Council seeks IT architecture and resilience advisory services. The recorded tender identifies the architecture and resilience focus, but the full technical scope and deliverables require confirmation in the package.",
   "components": [
    "IT architecture advisory",
    "Technology resilience advisory"
   ]
  }
 },
 {
  "id": "RFP-UNESCO-326258-DEVSECOPS",
  "version": 1,
  "url": "https://www.ungm.org/Public/Notice/326258",
  "scope": "RFP/ADM/DBS/DGC/2026/01 IT infrastructure and cloud engineering support (DevSecOps)",
  "detail": {
   "level": "notice",
   "overview": "UNESCO seeks IT infrastructure and cloud engineering support, including DevSecOps. This procurement is distinct from its data and AI services framework. The detailed systems, roles and security responsibilities should be confirmed in the full terms of reference.",
   "components": [
    "IT infrastructure support",
    "Cloud engineering support",
    "DevSecOps"
   ]
  }
 },
 {
  "id": "RFP-GLISTEN-POLICY-LANDSCAPE-2027",
  "version": 1,
  "url": "https://www.idealist.org/en/nonprofit-job/2cc4462381104ef78e41a320d9a73dd6-policy-consultant-glisten-new-york",
  "scope": "Policy analysis and landscape/needs assessment consultant",
  "detail": {
   "level": "reviewed",
   "overview": "Glisten's issuer RFP specifies parallel K-12 LGBTQ+ policy analysis and a landscape and needs assessment. It anticipates approximately 60% of time on ongoing analysis and 40% on assessment, with rapid-response memos, policy materials and research-informed recommendations. The latter includes stakeholder research and prioritized recommendations for the next two to three years, alongside temporary support for new policy staff.",
   "components": [
    "Track federal, state and local policy and litigation and prepare rapid-response briefs",
    "Draft or review policy materials and translate research into policy recommendations",
    "Map the policy landscape, coalitions, gaps and stakeholder needs",
    "Deliver prioritized, actionable strategy recommendations",
    "Support transition of policy responsibilities to new staff"
   ],
   "document": "https://glisten.org/policy-consultant/",
   "budgetEvidence": {
    "label": "Bidder-priced (separate retainer and assessment fee)",
    "source": "https://glisten.org/policy-consultant/"
   }
  }
 },
 {
  "id": "RFP-CRG-MEDIATOR-PATHWAYS-2027",
  "version": 1,
  "url": "https://hiremewesternmass.com/job/collaborative-resolutions-group-rfp-mediation-development-planning-consultant/",
  "scope": "Mediator Pathways competency development and succession framework",
  "detail": {
   "level": "reviewed",
   "overview": "Collaborative Resolutions Group seeks a consultant to develop its Mediator Pathways competency and succession framework. The consultant will assess available surveys and roster information to identify skills and needs. The work includes defining competencies, advancement criteria and a continuing education approach across cohorts. The recorded engagement is focused on planning and framework development, including mentoring and peer consultation, rather than delivering the training itself.",
   "components": [
    "Assess survey results and mediator roster skills",
    "Develop a competency matrix and cohort advancement criteria",
    "Recommend continuing education, peer consultation and mentoring pathways",
    "Develop a succession and competency framework"
   ],
   "source": "https://hiremewesternmass.com/job/collaborative-resolutions-group-rfp-mediation-development-planning-consultant/",
   "budgetEvidence": {
    "label": "Up to $1.5K (issuer RFP posting)",
    "source": "https://hiremewesternmass.com/job/collaborative-resolutions-group-rfp-mediation-development-planning-consultant/"
   }
  }
 },
 {
  "id": "RFP-EIB-CFT-1862-PROCUREMENT-FRAMEWORK",
  "version": 1,
  "url": "https://eutenders.initask.com/notice/860239-2026",
  "scope": "CFT-1862/TED 860239-2026 project procurement consulting framework",
  "detail": {
   "level": "notice",
   "overview": "The European Investment Bank seeks project procurement consulting services under a multi-lot framework. The available listing describes the framework but the official tender package has not been reviewed. Specific lot responsibilities and future assignments should be verified before qualification; call-offs are not guaranteed.",
   "components": [
    "Project procurement consulting",
    "Multi-lot framework services"
   ],
   "budgetEvidence": {
    "label": "€5M framework estimate (4 lots; notice mirror)",
    "source": "https://eutenders.initask.com/notice/860239-2026"
   }
  }
 },
 {
  "id": "RFP-HAZELWOOD-HSDSTRPLAN26",
  "version": 1,
  "url": "https://bidscopeai.com/opportunities/0947d9d1-e008-4d3d-abe6-22416c5f2b9f",
  "scope": "Strategic planning facilitation for development of a five-year district strategic plan, broad stakeholder engagement, actionable strategy and Board approval target reported for June 30, 2027.",
  "detail": {
   "level": "recorded",
   "overview": "Hazelwood School District seeks a facilitator to develop a five-year strategic plan. The recorded scope calls for broad stakeholder engagement and translation of input into actionable strategy. The plan is intended to support district priorities and has a reported Board approval target of June 30, 2027. Verify the controlling district request and approval requirements.",
   "components": [
    "Facilitate district strategic planning",
    "Engage a broad range of stakeholders",
    "Develop an actionable five-year plan",
    "Support the Board approval process"
   ]
  }
 },
 {
  "id": "RFP-FAO-2026-58-AI-DIGITAL-MONITORING-KAZAKHSTAN",
  "version": 1,
  "url": "https://www.ungm.org/Public/Notice/323734",
  "scope": "FAO 2026-58 (2026/REUXD/FEKAZ/139156): develop and integrate a digital monitoring platform and AI detection capabilities for locust monitoring and forecasting in Kazakhstan with UAV data and AI technologies.",
  "detail": {
   "level": "notice",
   "overview": "FAO seeks development and integration of a digital monitoring platform and AI detection capabilities for locust monitoring and forecasting in Kazakhstan. The recorded procurement identifies UAV data and AI as technologies supporting the monitoring approach. The full technical terms and field-delivery requirements remain to be verified.",
   "components": [
    "Develop and integrate a digital monitoring platform",
    "Incorporate UAV data for monitoring",
    "Develop AI detection capabilities",
    "Support locust monitoring and forecasting"
   ]
  }
 },
 {
  "id": "RFP-SAN-MARINO-2026-REQ-034",
  "version": 1,
  "url": "https://bidscopeai.com/opportunities/289054de-1c7c-4b84-9c85-e48e1b0068db",
  "scope": "Strategic Plan Update 2026-REQ-034: facilitate City Council, staff and community engagement; synthesize input, update strategic plan and present final plan.",
  "detail": {
   "level": "recorded",
   "overview": "The City of San Marino seeks a consultant to update its strategic plan. The planning process includes City Council, staff and community engagement and synthesis of their input. The consultant will translate that input into an updated plan and present the final result.",
   "components": [
    "Facilitate City Council, staff and community engagement",
    "Synthesize input",
    "Update the strategic plan",
    "Present the final plan"
   ]
  }
 },
 {
  "id": "RFP-GREENSTONE-ADMIN-2026-04",
  "version": 1,
  "url": "https://greenstone.bidsandtenders.ca/Module/Tenders/en/Tender/Detail/ea76a155-37b1-481c-b8d3-71cd6ee82ab9",
  "scope": "ADMIN-2026-04: facilitate preparation of a four-year municipal strategic plan, defining priorities, Council decision-making and a longer-term vision for Greenstone.",
  "detail": {
   "level": "recorded",
   "overview": "Greenstone seeks facilitation for a four-year municipal strategic plan. The process is intended to clarify municipal priorities and support Council decision-making. The plan should also establish a longer-term vision for the municipality. Detailed engagement and deliverable requirements remain subject to the full bid document.",
   "components": [
    "Facilitate municipal strategic planning",
    "Define four-year priorities",
    "Support Council decision-making",
    "Develop a longer-term vision"
   ]
  }
 },
 {
  "id": "RFP-FARMINGTON-NM-27-170274",
  "version": 1,
  "url": "https://wcca-gj.com/plan-room/farmington-municipal-strategic-planning/",
  "scope": "27-170274: develop integrated municipal strategic plan linking mission, vision, values, service and workforce priorities, spending and capital needs to budgets, performance and accountability.",
  "detail": {
   "level": "recorded",
   "overview": "Farmington seeks an integrated municipal strategic plan connecting mission, vision and values with service and workforce priorities. The planning scope incorporates spending and capital needs and their relationship to municipal budgets. The work should connect strategic direction with measurable performance and accountability. The original procurement documents will control the detailed planning requirements.",
   "components": [
    "Clarify mission, vision, values and priorities",
    "Align service and workforce planning",
    "Connect spending and capital needs to budgets",
    "Link strategy to performance and accountability"
   ]
  }
 },
 {
  "id": "RFP-TORONTO-SHELTER-NETWORK-CENTRALIZED-HOUSING-WORKER-QI-2027",
  "version": 1,
  "url": "https://www.charityvillage.com/job/rfp-centralized-housing-worker-quality-improvement-initiative-376718",
  "scope": "Centralized Housing Worker quality improvement initiative: evaluation design, QI and implementation support for Toronto shelter partners, including comparative analysis of centralized worker model and stakeholder collaboration.",
  "detail": {
   "level": "reviewed",
   "overview": "The Centralized Housing Worker quality-improvement RFP calls for evaluation of pilot services and implementation across participating Toronto shelters. The team will lead measurement, data analysis and reporting, coordinate comparative learning across implementation sites, and facilitate collaborative improvement with service providers. The solicitation includes data-sharing and project management outputs.",
   "components": [
    "Develop evaluation and quality-improvement approach and performance measures",
    "Coordinate data-sharing, collection, analysis and reporting",
    "Evaluate the pilot and implementation across participating providers",
    "Facilitate stakeholder learning, risk management and project coordination",
    "Prepare progress and final reports with actionable implementation findings"
   ],
   "document": "https://www.charityvillage.com/job/rfp-centralized-housing-worker-quality-improvement-initiative-376718",
   "source": "https://www.charityvillage.com/job/rfp-centralized-housing-worker-quality-improvement-initiative-376718",
   "budgetEvidence": {
    "label": "$385K maximum incl. tax (Canadian solicitation; currency not explicitly stated)",
    "source": "https://www.charityvillage.com/job/rfp-centralized-housing-worker-quality-improvement-initiative-376718"
   }
  }
 },
 {
  "id": "RFP-TORONTO-SHELTER-NETWORK-SCREENING-MATCHING-QI-2027",
  "version": 1,
  "url": "https://www.charityvillage.com/job/rfp-housing-focused-screening-and-matching-quality-improvement-qi-initiative-376714",
  "scope": "Housing-focused screening and matching QI initiative: develop, validate and refine practical screening tools for specialized housing needs, psychometric assessment, data analysis and implementation support with shelter stakeholders.",
  "detail": {
   "level": "reviewed",
   "overview": "The screening and matching quality-improvement RFP seeks practical housing screening tools that can identify specialized housing needs, with psychometric testing and real-world refinement. The team will lead prospective evaluation, secure research ethics approval, manage data and coordinate implementation with shelter partners. Outputs cover training, measurement resources and final findings for sustained use.",
   "components": [
    "Develop a prospective evaluation and quality-improvement framework",
    "Obtain research ethics approval and validate/refine screening and matching tools",
    "Conduct psychometric and other data analyses",
    "Work with investigators and shelter providers on implementation",
    "Develop training and measurement resources and complete final reporting"
   ],
   "document": "https://www.charityvillage.com/job/rfp-housing-focused-screening-and-matching-quality-improvement-qi-initiative-376714",
   "source": "https://www.charityvillage.com/job/rfp-housing-focused-screening-and-matching-quality-improvement-qi-initiative-376714",
   "budgetEvidence": {
    "label": "$115,246 maximum incl. tax (Canadian solicitation; currency not explicitly stated)",
    "source": "https://www.charityvillage.com/job/rfp-housing-focused-screening-and-matching-quality-improvement-qi-initiative-376714"
   }
  }
 },
 {
  "id": "RFP-OFFICE-FOR-STUDENTS-REGIONAL-ACCESS-PARTNERSHIPS-EVAL-2027",
  "version": 1,
  "url": "https://www.sell2wales.gov.wales/search/show/search_view.aspx?ID=DEC685603&catID=",
  "scope": "Regional Access Partnerships evaluation framework PRN2644: develop an evidence-based national evaluation framework, update theory of change and deliver recommendations on evaluation and data for 17 regional partnerships. [EUROPE DELIVERY/PRESENCE CHECK]",
  "detail": {
   "level": "recorded",
   "overview": "The Office for Students seeks an evidence-based national evaluation framework for 17 Regional Access Partnerships. The work includes updating the theory of change and developing recommendations on evaluation and data. The framework should help align evaluation across the regional partnerships while reflecting the available evidence.",
   "components": [
    "Develop a national evaluation framework",
    "Update the theory of change",
    "Recommend evaluation and data approaches for 17 partnerships"
   ],
   "budgetEvidence": {
    "label": "£66,666.66 estimate (excl. VAT)",
    "source": "https://www.sell2wales.gov.wales/search/show/search_view.aspx?ID=DEC685603&catID="
   }
  }
 },
 {
  "id": "RFP-TOWN-OF-AVON-CO-DISCOVER-AVON-WEBSITE-2027",
  "version": 1,
  "url": "https://www.governmentcontracts.us/government-contracts/opportunity-details/50511688047417117.htm?cts=2cd39",
  "scope": "Discover Avon tourism website: replace destination-marketing website with accessible mobile-first design, content strategy/migration, CMS, search and analytics, training and launch support.",
  "detail": {
   "level": "recorded",
   "overview": "The Town of Avon seeks replacement of its destination-marketing website for Discover Avon. The recorded scope includes accessible, mobile-first design and content strategy and migration. It also identifies CMS, search and analytics capabilities. The engagement includes training and launch support, with full specifications requiring confirmation.",
   "components": [
    "Design an accessible mobile-first tourism website",
    "Develop content strategy and migrate content",
    "Implement CMS, search and analytics",
    "Provide training and launch support"
   ]
  }
 },
 {
  "id": "RFP-UNICEF-RFPS-NYH-2027-503989",
  "version": 1,
  "url": "https://www.ungm.org/Public/Notice/325828",
  "scope": "RFPS-NYH-2027-503989: quantitative data collection for Navigating Childhood in Digital Age research in England. [EUROPE DELIVERY/PRESENCE CHECK]",
  "detail": {
   "level": "notice",
   "overview": "UNICEF seeks quantitative data collection in England for its Navigating Childhood in the Digital Age research. The available notice establishes the geographic and research focus but does not verify the sampling, instruments or fieldwork specifications.",
   "components": [
    "Quantitative data collection",
    "Research on childhood in the digital age in England"
   ]
  }
 },
 {
  "id": "RFP-COLLEGE-OF-MARIN-MCCD27-DWPS-02",
  "version": 1,
  "url": "https://fiscal.marin.edu/bid-solicitation",
  "scope": "MCCD27-DWPS-02: College of Marin website redesign and digital experience, potentially including Drupal/Pantheon delivery reported in public mirror.",
  "detail": {
   "level": "notice",
   "overview": "The College of Marin seeks a website redesign and improved digital experience. Public reporting mentions Drupal and Pantheon as potential delivery context, but the detailed platform requirements must be confirmed against the original RFP.",
   "components": [
    "College website redesign",
    "Digital experience improvements"
   ]
  }
 },
 {
  "id": "RFP-VALLEY-WATER-VW0765-STRATEGIC-LEADERSHIP",
  "version": 1,
  "url": "https://www.sbeinc.com/Advertising/cms.cfm?classifiedID=67974&fuseaction=classified.detail&pageID=53",
  "scope": "PB file VW0765: on-call strategic leadership consulting for Santa Clara Valley Water District as required.",
  "detail": {
   "level": "notice",
   "overview": "Santa Clara Valley Water District seeks on-call strategic leadership consulting support. Assignments would be performed as required rather than as a guaranteed volume of work. Specific services and engagement expectations need to be confirmed in the original bid documents.",
   "components": [
    "On-call strategic leadership consulting"
   ]
  }
 },
 {
  "id": "RFP-CITY-OF-SEAFORD-DE-WEBSITE-2027",
  "version": 1,
  "url": "https://cdnsm5-hosted.civiclive.com/UserFiles/Servers/Server_16487754/File/Bid%20Notices/SeafordDE%20Website%20RFP%202026%20FINAL.pdf",
  "scope": "Municipal website design and replacement: redesign, content migration, CMS, accessibility, .gov transition, hosting, maintenance and technical support.",
  "detail": {
   "level": "recorded",
   "overview": "Seaford seeks replacement and redesign of its municipal website. The scope includes migrating content, delivering a content management system and addressing accessibility. The engagement also includes transition to a .gov domain, hosting, maintenance and technical support. The detailed specifications and submission requirements should be confirmed in the issuer RFP.",
   "components": [
    "Redesign the municipal website and migrate content",
    "Implement CMS and accessibility requirements",
    "Support .gov domain transition",
    "Provide hosting, maintenance and technical support"
   ]
  }
 },
 {
  "id": "RFP-CITY-OF-ARNOLD-MO-WEBSITE-2027",
  "version": 1,
  "url": "https://www.arnoldmo.org/wp-content/uploads/2026/12/RFP-Arnold-Website-Redevelopment.pdf",
  "scope": "Municipal website redesign and redevelopment: design, development, implementation, hosting, maintenance and support to improve accessibility and public digital services.",
  "detail": {
   "level": "reviewed",
   "overview": "Arnold's issuer RFP requires redevelopment of the public municipal website, including project planning, stakeholder review and design approvals. The new CMS must be usable by staff, with mobile-responsive accessible templates, robust search and support for municipal information and online services. The project includes accessibility verification and remediation, hosting and ongoing maintenance.",
   "components": [
    "Create a milestone-based project plan and facilitate City reviews",
    "Design responsive page templates and accessible public-facing navigation",
    "Implement staff-maintainable CMS and robust site/document search",
    "Test accessibility and remediate defects before launch",
    "Provide hosting, maintenance, accessibility monitoring and technical support"
   ],
   "document": "https://www.arnoldmo.org/wp-content/uploads/2026/12/RFP-Arnold-Website-Redevelopment.pdf",
   "source": "https://www.arnoldmo.org/wp-content/uploads/2026/12/RFP-Arnold-Website-Redevelopment.pdf"
  }
 },
 {
  "id": "RFP-HERTFORDSHIRE-FUTURES-HCC-11-26-CONSULTANCY-FRAMEWORK",
  "version": 1,
  "url": "https://www.sell2wales.gov.wales/search/show/search_view.aspx?ID=DEC685665&catID=",
  "scope": "HCC-11/26: Hertfordshire Futures consultancy framework across defined lots including project appraisal, monitoring and evaluation; local economic strategy and consultancy support. [EUROPE DELIVERY/PRESENCE CHECK]",
  "detail": {
   "level": "recorded",
   "overview": "Hertfordshire County Council seeks consultancy services through the Hertfordshire Futures framework. The recorded scope includes defined lots for project appraisal, monitoring and evaluation, and local economic strategy. Consultancy requirements will depend on the particular lots and any awarded assignments. The framework should not be treated as a guarantee of work.",
   "components": [
    "Project appraisal",
    "Monitoring and evaluation",
    "Local economic strategy",
    "Lot-specific consultancy support"
   ],
   "budgetEvidence": {
    "label": "£1M across 3 lots (4-year maximum; no guaranteed spend)",
    "source": "https://www.sell2wales.gov.wales/search/show/search_view.aspx?ID=DEC685665&catID="
   }
  }
 },
 {
  "id": "RFP-CEDAR-CITY-UT-WEBSITE-HOST-REDESIGN-2027",
  "version": 1,
  "url": "https://www.utah.gov/pmn/sitemap/notice/1130531.html",
  "scope": "Cedar City website host and redesign: design, development, implementation, technical training and assistance, hosting.",
  "detail": {
   "level": "recorded",
   "overview": "Cedar City seeks redesign and hosting for its municipal website. The scope includes design, development and implementation, with technical training and assistance. Hosting is a distinct part of the recorded service needs. The complete specifications and addenda remain to be confirmed.",
   "components": [
    "Design and develop the municipal website",
    "Implement the redesigned site",
    "Provide technical training and assistance",
    "Provide hosting"
   ]
  }
 },
 {
  "id": "RFP-SASKATCHEWAN-RFSQ-0586-1-INFO-MANAGEMENT",
  "version": 1,
  "url": "https://www.sasktenders.ca/Competitions/Print?id=75ed0837-1245-4774-bf3b-025f69be4130",
  "scope": "RFSQ_0586-1 continuous prequalification for Information Management Technology Consulting Services, including operational reporting, data management and analytics advisory services.",
  "detail": {
   "level": "notice",
   "overview": "Saskatchewan seeks continuous prequalification of vendors for information management and technology consulting services. The recorded scope includes operational reporting, data management and analytics advisory services. Qualification does not guarantee future assignments. Specific scope and terms apply at the procurement or call-off level.",
   "components": [
    "Operational reporting consulting",
    "Data management advisory",
    "Analytics advisory",
    "Continuous vendor prequalification"
   ]
  }
 },
 {
  "id": "RFP-PENNSYLVANIA-DGS-4400035343-CONSULTING-ITQ",
  "version": 1,
  "url": "https://www.pa.gov/content/dam/copapwp-pagov/en/dgs/documents/documents/itq-documents/consulting-services-2/consulting%20services%20itq%20sow%2012.1.26.pdf",
  "scope": "4400035343 Consulting Services ITQ: statewide prequalification for consulting services for Pennsylvania executive agencies and eligible local procurement units, including management, healthcare and professional consulting disciplines; staff augmentation/software purchase excluded.",
  "detail": {
   "level": "reviewed",
   "overview": "The original Pennsylvania Consulting Services ITQ statement of work defines statewide qualification for future orders, rather than one awarded project. Suppliers select applicable commodity codes and service categories, and must document any category-specific qualifications. Management and professional consulting disciplines are listed alongside specialist categories; no guaranteed engagement follows from prequalification.",
   "components": [
    "Select applicable consulting commodity codes and establish qualifications",
    "Provide category-specific credentials and relevant capability evidence",
    "Qualify for downstream agency consulting requirements",
    "Respond separately to subsequent orders or project-specific solicitations"
   ],
   "document": "https://www.pa.gov/content/dam/copapwp-pagov/en/dgs/documents/documents/itq-documents/consulting-services-2/consulting%20services%20itq%20sow%2012.1.26.pdf",
   "source": "https://www.pa.gov/content/dam/copapwp-pagov/en/dgs/documents/documents/itq-documents/consulting-services-2/consulting%20services%20itq%20sow%2012.1.26.pdf"
  }
 },
 {
  "id": "RFP-TEARFUND-BUSALICOM-BURUNDI-RESEARCH-2027",
  "version": 1,
  "url": "https://evaluation.org.uk/jobs-and-tenders/wp-content/uploads/jet-form-builder/4ae2db54fc557e4b9dce91ea9e9bc98d/2026/12/Consultancy-request-Burundi-sustainability-research-due-22Jan2027-2.pdf",
  "scope": "Evaluate how integrated programming affects community ownership, durable outcomes, and exit strategy in Burundi. Compare program models using qualitative and quantitative research, prepare a study design and ethics review, manage local data collection and analysis, produce the research report and learning briefs, and support stakeholder validation and dissemination.",
  "detail": {
   "level": "recorded",
   "overview": "Tearfund seeks research into how integrated programming affects community ownership, durable outcomes and exit strategies in Burundi. The work compares programme models using qualitative and quantitative research. The consultant will prepare the study design and ethics review, manage local data collection and analyze findings. Research reports and learning briefs should support stakeholder validation and dissemination.",
   "components": [
    "Develop research design and ethics review",
    "Conduct mixed-methods comparative field research and analysis",
    "Produce a research report and learning briefs",
    "Support stakeholder validation and dissemination"
   ]
  }
 },
 {
  "id": "RFP-CHARLOTTEWORKS-202611-AINAV",
  "version": 1,
  "url": "https://www.charlotteworks.com/events/charlotte-works-and-celc-release-rfp-for-ai-enabled-workforce-ecosystem-navigator/",
  "scope": "AI workforce navigator",
  "detail": {
   "level": "reviewed",
   "overview": "Charlotte Works and CELC seek a technology partner to design, launch and manage an AI-supported workforce resource navigator. The first release serves job seekers, with modular expansion for employers, community partners and leadership. The solution must combine relational data logic with conversational AI, incorporate labor-market and service directories, and preserve data ownership, safety and accessibility. The RFP requests demonstrable working capability and separately priced operations and future expansion.",
   "components": [
    "Validate personas, user journeys and MVP requirements through co-design",
    "Design an accessible mobile-first multilingual-ready hybrid AI and relational-data architecture",
    "Build and test the MVP with workforce data, referrals and resource management",
    "Deliver privacy, consent, AI safety, security and governance recommendations",
    "Launch with an SLA, hosting, maintenance and assisted management",
    "Price future features separately and provide a functional demonstration or relevant live portfolio"
   ],
   "document": "https://www.charlotteworks.com/wp-content/uploads/2026/11/Request-for-Proposals-%E2%80%94-AI-Enabled-Workforce-Ecosystem-Navigator.pdf",
   "budgetEvidence": {
    "label": "No fixed ceiling (issuer RFP)",
    "source": "https://www.charlotteworks.com/wp-content/uploads/2026/11/Request-for-Proposals-%E2%80%94-AI-Enabled-Workforce-Ecosystem-Navigator.pdf"
   }
  }
 },
 {
  "id": "RFP-ACCESSLIVING-AI-INDEPENDENCE-PILOT",
  "version": 1,
  "url": "https://www.accessliving.org/get-involved/job-openings/request-for-proposals-ai-for-independence-pilot-program-consultant/",
  "scope": "AI for Independence Pilot Program Consultant. Assess community needs, select accessible AI tools, develop and deliver training and coaching, and evaluate the pilot.",
  "detail": {
   "level": "reviewed",
   "overview": "Access Living seeks a consultant to design, deliver and evaluate an AI-for-independence pilot for people with disabilities. Needs assessment comes first, informing accessible device and tool selection, curriculum development, participant training and coaching, and final evaluation. The consultant's $60K–$80K budget covers fees and expenses; participant devices and subscriptions are separately funded by Access Living.",
   "components": [
    "Complete consumer needs assessment and findings presentation",
    "Recommend accessible AI tools with cost and procurement information",
    "Develop a four-to-six-week accessible training curriculum and evaluation plan",
    "Deliver the pilot, coaching and participant-progress tracking",
    "Complete evaluation report, recommendations and leadership presentation"
   ],
   "document": "https://www.accessliving.org/get-involved/job-openings/request-for-proposals-ai-for-independence-pilot-program-consultant/",
   "source": "https://www.accessliving.org/get-involved/job-openings/request-for-proposals-ai-for-independence-pilot-program-consultant/"
  }
 }
];
const byId=new Map(catalog.map(e=>[e.id,e]));
export function scopeEnrichments(rows:unknown[][]):ScopeEnvelope[]{
 return rows.slice(1).flatMap(row=>{
  const o={id:String(row[0]??""),scope:String(row[2]??""),url:String(row[9]??""),version:Number(row[10])};
  const entry=byId.get(o.id);
  return entry&&boundScopeDetail(o,entry)?[entry]:[];
 });
}
export function enrichOpportunityScope(o:Opportunity):Opportunity{
 if(o.scopeEnrichment)return o;
 const detail=boundScopeDetail(o,byId.get(o.id));
 return detail?{...o,scopeEnrichment:detail}:o;
}
