import { AGENTS, CREW_PRESETS, byId, buildCrewFor, type Agent, type CrewPreset } from "../shared/agentsCatalog";

export { AGENTS, CREW_PRESETS, byId, buildCrewFor, type Agent, type CrewPreset };

export const CREW = buildCrewFor("research");

export interface ModelCatalogItem {
  id: string;
  name: string;
  provider: string;
  access: string;
  badge: "Free" | "Hosted" | "Copilot" | "Venice" | "Abliteration" | "AgentRouter";
}

export const MODELS: ModelCatalogItem[] = [
  // Free / Public Access Models
  { id: "gemini-4-hydrogen", name: "Gemini 4 Hydrogen (Flash)", provider: "Google", access: "Free · Default", badge: "Free" },
  { id: "gemini-3.1-flash-lite", name: "Gemini 3.1 Flash Lite", provider: "Google", access: "Free · Fast Lite", badge: "Free" },
  { id: "deepseek-r1", name: "DeepSeek R1", provider: "DeepSeek AI", access: "Free · Reasoning", badge: "Free" },
  { id: "deepseek-v3", name: "DeepSeek V3", provider: "DeepSeek AI", access: "Free · Open Weights", badge: "Free" },
  { id: "llama-3.3-70b", name: "Llama 3.3 70B", provider: "Meta / HF", access: "Free · Open Weights", badge: "Free" },
  { id: "qwen-2.5-72b", name: "Qwen 2.5 72B", provider: "Alibaba / HF", access: "Free · Open Weights", badge: "Free" },
  { id: "mistral-small-3", name: "Mistral Small 3", provider: "Mistral AI", access: "Free · Open Weights", badge: "Free" },
  { id: "phi-4-14b", name: "Phi-4 14B", provider: "Microsoft / HF", access: "Free · Open Weights", badge: "Free" },
  { id: "command-r-plus", name: "Command R+", provider: "Cohere", access: "Free Tier · Search", badge: "Free" },

  // Hosted & Proprietary Models
  { id: "gpt-4o-mini", name: "GPT-4o mini", provider: "OpenAI", access: "Hosted API", badge: "Hosted" },
  { id: "gpt-4o", name: "GPT-4o", provider: "OpenAI", access: "Hosted API", badge: "Hosted" },
  { id: "claude-3.5-haiku", name: "Claude 3.5 Haiku", provider: "Anthropic", access: "Hosted API", badge: "Hosted" },
  { id: "claude-3.5-sonnet", name: "Claude 3.5 Sonnet", provider: "Anthropic", access: "Hosted API", badge: "Hosted" },
  { id: "portkey-gateway", name: "Portkey Gateway (Unified)", provider: "Portkey AI", access: "Enterprise Gateway", badge: "Hosted" },
  { id: "aws-bedrock-claude", name: "AWS Bedrock Claude 3.5", provider: "AWS Bedrock", access: "AWS Cloud API", badge: "Hosted" },
  { id: "mistral-large-latest", name: "Mistral Large", provider: "Mistral AI", access: "Hosted API", badge: "Hosted" },
  { id: "deepseek-reasoner", name: "DeepSeek R1", provider: "DeepSeek AI", access: "Hosted API", badge: "Hosted" },

  // AgentRouter Unified Gateway Models
  { id: "agentrouter:claude-sonnet-4-5-20250929", name: "AgentRouter Claude Sonnet 4.5", provider: "AgentRouter", access: "Anthropic Protocol", badge: "AgentRouter" },
  { id: "agentrouter:claude-opus-4-5-20251101", name: "AgentRouter Claude Opus 4.5", provider: "AgentRouter", access: "Anthropic Protocol", badge: "AgentRouter" },
  { id: "agentrouter:claude-haiku-4-5-20251001", name: "AgentRouter Claude Haiku 4.5", provider: "AgentRouter", access: "Anthropic Protocol", badge: "AgentRouter" },
  { id: "agentrouter:deepseek-v3.2", name: "AgentRouter DeepSeek V3.2", provider: "AgentRouter", access: "OpenAI Protocol", badge: "AgentRouter" },
  { id: "agentrouter:deepseek-r1", name: "AgentRouter DeepSeek R1", provider: "AgentRouter", access: "OpenAI Protocol", badge: "AgentRouter" },
  { id: "agentrouter:glm-4.6", name: "AgentRouter GLM 4.6", provider: "AgentRouter", access: "OpenAI Protocol", badge: "AgentRouter" },
  { id: "agentrouter:gpt-5", name: "AgentRouter GPT-5", provider: "AgentRouter", access: "OpenAI Protocol", badge: "AgentRouter" },

  // GitHub Copilot Integrated Models (OAuth Device Flow)
  { id: "copilot-gpt-4o", name: "Copilot GPT-4o", provider: "GitHub Copilot", access: "Copilot OAuth", badge: "Copilot" },
  { id: "copilot-gpt-4o-mini", name: "Copilot GPT-4o mini", provider: "GitHub Copilot", access: "Copilot OAuth", badge: "Copilot" },
  { id: "copilot-o1", name: "Copilot o1", provider: "GitHub Copilot", access: "Copilot OAuth", badge: "Copilot" },
  { id: "copilot-o1-mini", name: "Copilot o1-mini", provider: "GitHub Copilot", access: "Copilot OAuth", badge: "Copilot" },
  { id: "copilot-o3-mini", name: "Copilot o3-mini", provider: "GitHub Copilot", access: "Copilot OAuth", badge: "Copilot" },
  { id: "copilot-claude-3.5-sonnet", name: "Copilot Claude 3.5 Sonnet", provider: "GitHub Copilot", access: "Copilot OAuth", badge: "Copilot" },
  { id: "copilot-claude-3.5-haiku", name: "Copilot Claude 3.5 Haiku", provider: "GitHub Copilot", access: "Copilot OAuth", badge: "Copilot" },
  { id: "copilot-claude-3-opus", name: "Copilot Claude 3 Opus", provider: "GitHub Copilot", access: "Copilot OAuth", badge: "Copilot" },
  { id: "copilot-codex", name: "Copilot Codex", provider: "GitHub Copilot", access: "Copilot OAuth", badge: "Copilot" },
  { id: "copilot-gemini-4-hydrogen", name: "Copilot Gemini 4 Hydrogen", provider: "GitHub Copilot", access: "Copilot OAuth", badge: "Copilot" },
  { id: "copilot-deepseek-r1", name: "Copilot DeepSeek R1", provider: "GitHub Copilot", access: "Copilot OAuth", badge: "Copilot" },
  { id: "copilot-llama-3.3-70b", name: "Copilot Llama 3.3 70B", provider: "GitHub Copilot", access: "Copilot OAuth", badge: "Copilot" },
  { id: "copilot-mistral-large", name: "Copilot Mistral Large", provider: "GitHub Copilot", access: "Copilot OAuth", badge: "Copilot" },
  { id: "copilot-qwen-2.5-72b", name: "Copilot Qwen 2.5 72B", provider: "GitHub Copilot", access: "Copilot OAuth", badge: "Copilot" },

  // Venice.ai Uncensored Privacy Models (24/7 Auto-Rotating Disposable Roster)
  { id: "venice-llama-3.3-70b", name: "Venice Llama 3.3 70B", provider: "Venice.ai", access: "Free 24/7 Pool · Uncensored", badge: "Venice" },
  { id: "venice-deepseek-r1", name: "Venice DeepSeek R1 671B", provider: "Venice.ai", access: "Free 24/7 Pool · Reasoning", badge: "Venice" },
  { id: "venice-deepseek-v3", name: "Venice DeepSeek V3", provider: "Venice.ai", access: "Free 24/7 Pool · Uncensored", badge: "Venice" },
  { id: "venice-qwen-2.5-coder-32b", name: "Venice Qwen 2.5 Coder 32B", provider: "Venice.ai", access: "Free 24/7 Pool · Coding", badge: "Venice" },
  { id: "venice-qwen-2.5-72b", name: "Venice Qwen 2.5 72B", provider: "Venice.ai", access: "Free 24/7 Pool · Uncensored", badge: "Venice" },
  { id: "venice-dolphin-3.0", name: "Venice Dolphin 3.0", provider: "Venice.ai", access: "Free 24/7 Pool · Uncensored", badge: "Venice" },
  { id: "venice-hermes-3-8b", name: "Venice Hermes 3 8B", provider: "Venice.ai", access: "Free 24/7 Pool · Uncensored", badge: "Venice" },
  { id: "venice-mistral-small-3", name: "Venice Mistral Small 3", provider: "Venice.ai", access: "Free 24/7 Pool · Fast", badge: "Venice" },
  { id: "venice-mistral-nemo", name: "Venice Mistral Nemo 12B", provider: "Venice.ai", access: "Free 24/7 Pool · Fast", badge: "Venice" },
  { id: "venice-llama-3.2-3b", name: "Venice Llama 3.2 3B", provider: "Venice.ai", access: "Free 24/7 Pool · Ultra Fast", badge: "Venice" },
  { id: "venice-uncensored", name: "Venice Uncensored Default", provider: "Venice.ai", access: "Free 24/7 Pool · Default", badge: "Venice" },
  { id: "venice-flux-dev", name: "Venice Flux Dev", provider: "Venice.ai", access: "Free 24/7 Pool · Image Gen", badge: "Venice" },
  { id: "venice-flux-schnell", name: "Venice Flux Schnell", provider: "Venice.ai", access: "Free 24/7 Pool · Fast Image", badge: "Venice" },
  { id: "venice-sdxl-turbo", name: "Venice SDXL Turbo", provider: "Venice.ai", access: "Free 24/7 Pool · Realtime Image", badge: "Venice" },

  // Abliteration.ai Free Unfiltered Models (Auto-Rotating 24/7 Gateway Pool)
  { id: "abliteration-llama-3.3-70b-instruct", name: "Abliteration Llama 3.3 70B", provider: "Abliteration.ai", access: "Free Pool · Unfiltered", badge: "Abliteration" },
  { id: "abliteration-deepseek-r1", name: "Abliteration DeepSeek R1", provider: "Abliteration.ai", access: "Free Pool · Reasoning", badge: "Abliteration" },
  { id: "abliteration-deepseek-v3", name: "Abliteration DeepSeek V3", provider: "Abliteration.ai", access: "Free Pool · Unfiltered", badge: "Abliteration" },
  { id: "abliteration-qwen-2.5-72b-instruct", name: "Abliteration Qwen 2.5 72B", provider: "Abliteration.ai", access: "Free Pool · Open Weights", badge: "Abliteration" },
  { id: "abliteration-dolphin-3.0-r1", name: "Abliteration Dolphin 3.0", provider: "Abliteration.ai", access: "Free Pool · Unfiltered", badge: "Abliteration" },
  { id: "abliteration-hermes-3-llama-3-70b", name: "Abliteration Hermes 3 70B", provider: "Abliteration.ai", access: "Free Pool · Unfiltered", badge: "Abliteration" },
  { id: "abliteration-mistral-large-instruct", name: "Abliteration Mistral Large", provider: "Abliteration.ai", access: "Free Pool · Fast", badge: "Abliteration" },
  { id: "abliteration-gemma-2-27b-it", name: "Abliteration Gemma 2 27B", provider: "Abliteration.ai", access: "Free Pool · Multilingual", badge: "Abliteration" },
  { id: "abliteration-phi-4", name: "Abliteration Phi-4", provider: "Abliteration.ai", access: "Free Pool · Compact", badge: "Abliteration" },
  { id: "abliteration-llama-3.1-8b-instruct", name: "Abliteration Llama 3.1 8B", provider: "Abliteration.ai", access: "Free Pool · Ultra Fast", badge: "Abliteration" },
];

export const SEARCH_PROVIDERS = [
  { id: "tavily", name: "Tavily", note: "AI-optimized web search" },
  { id: "google", name: "Google", note: "Broad web coverage" },
  { id: "bing", name: "Bing", note: "Microsoft index" },
  { id: "brave", name: "Brave Search", note: "Independent index" },
  { id: "duckduckgo", name: "DuckDuckGo", note: "Privacy-first" },
  { id: "kagi", name: "Kagi", note: "Premium quality" },
  { id: "exa", name: "Exa", note: "Neural/semantic search" },
  { id: "arxiv", name: "arXiv + PubMed", note: "Academic papers" },
];

export interface ConnectorGroupItem {
  name: string;
  desc: string;
  connected: boolean;
  auth: string;
  hint?: string;
  fields?: Array<{ label: string; type?: string }>;
}

export const CONNECTOR_GROUPS: Array<{
  group: string;
  items: ConnectorGroupItem[];
}> = [
  {
    group: "Developer tools",
    items: [
      { name: "GitHub", desc: "Repos, issues, PRs", connected: false, auth: "oauth" },
      { name: "GitLab", desc: "Repos & CI pipelines", connected: false, auth: "oauth" },
      { name: "Linear", desc: "Issues & projects", connected: false, auth: "oauth" },
      { name: "Jira", desc: "Issue tracking", connected: false, auth: "oauth" },
      { name: "Sentry", desc: "Error monitoring", connected: false, auth: "apikey", hint: "Settings → Auth Tokens", fields: [{ label: "Auth token", type: "password" }] },
      { name: "Vercel", desc: "Deployments", connected: false, auth: "apikey", hint: "Account → Tokens", fields: [{ label: "Access token", type: "password" }] },
      { name: "Supabase", desc: "Database & auth", connected: false, auth: "apikey", hint: "Project settings → API", fields: [{ label: "Project URL" }, { label: "Service role key", type: "password" }] },
      { name: "PostgreSQL", desc: "SQL database", connected: false, auth: "credentials", fields: [{ label: "Host" }, { label: "Port" }, { label: "Database" }, { label: "User" }, { label: "Password", type: "password" }] },
      { name: "MongoDB", desc: "Document database", connected: false, auth: "apikey", hint: "Cluster → Connect", fields: [{ label: "Connection string", type: "password" }] },
    ],
  },
  {
    group: "Communication",
    items: [
      { name: "Slack", desc: "Channels & messages", connected: false, auth: "oauth" },
      { name: "Discord", desc: "Servers & threads", connected: false, auth: "oauth" },
      { name: "Gmail", desc: "Email & threads", connected: false, auth: "oauth" },
      { name: "Outlook", desc: "Email & calendar", connected: false, auth: "oauth" },
      { name: "Telegram", desc: "Chats & bots", connected: false, auth: "apikey", hint: "@BotFather → /newbot", fields: [{ label: "Bot token", type: "password" }] },
      { name: "WhatsApp", desc: "Messages", connected: false, auth: "apikey", hint: "Meta for Developers", fields: [{ label: "Phone number ID" }, { label: "Access token", type: "password" }] },
      { name: "Zoom", desc: "Meetings", connected: false, auth: "oauth" },
      { name: "Twilio", desc: "SMS & voice APIs", connected: false, auth: "apikey", hint: "Console → API credentials", fields: [{ label: "Account SID" }, { label: "Auth token", type: "password" }] },
    ],
  },
  {
    group: "Docs & knowledge",
    items: [
      { name: "Notion", desc: "Pages & databases", connected: false, auth: "oauth" },
      { name: "Google Drive", desc: "Files & docs", connected: false, auth: "oauth" },
      { name: "Confluence", desc: "Wiki pages", connected: false, auth: "oauth" },
      { name: "Google Docs", desc: "Documents", connected: false, auth: "oauth" },
      { name: "Airtable", desc: "Bases & records", connected: false, auth: "apikey", hint: "Account → API tokens", fields: [{ label: "Personal access token", type: "password" }] },
      { name: "Dropbox", desc: "File storage", connected: false, auth: "oauth" },
      { name: "Box", desc: "Cloud content", connected: false, auth: "oauth" },
      { name: "SharePoint", desc: "Intranet sites", connected: false, auth: "oauth" },
      { name: "OneDrive", desc: "File storage", connected: false, auth: "oauth" },
    ],
  },
  {
    group: "Vector & Data",
    items: [
      { name: "Pinecone", desc: "Vector database", connected: false, auth: "apikey", hint: "Project → API keys", fields: [{ label: "API key", type: "password" }] },
      { name: "BigQuery", desc: "Data warehouse", connected: false, auth: "credentials", hint: "Google Cloud → IAM & Admin", fields: [{ label: "Service account email" }, { label: "Service account JSON key", type: "password" }] },
    ],
  },
  {
    group: "Cloud & infra",
    items: [
      { name: "AWS", desc: "S3, Lambda, and more", connected: false, auth: "apikey", hint: "IAM → Access keys", fields: [{ label: "Access key ID" }, { label: "Secret access key", type: "password" }] },
      { name: "Cloudflare", desc: "DNS, CDN, Workers", connected: false, auth: "apikey", hint: "Profile → API Tokens", fields: [{ label: "API token", type: "password" }] },
      { name: "DigitalOcean", desc: "Droplets & spaces", connected: false, auth: "apikey", hint: "API → Tokens", fields: [{ label: "Personal access token", type: "password" }] },
      { name: "Railway", desc: "Deploy from repo", connected: false, auth: "apikey", hint: "Account → Tokens", fields: [{ label: "API token", type: "password" }] },
    ],
  },
  {
    group: "Design & product",
    items: [
      { name: "Figma", desc: "Design files", connected: false, auth: "oauth" },
      { name: "Canva", desc: "Visual designs", connected: false, auth: "oauth" },
      { name: "Product Hunt", desc: "Product launches", connected: false, auth: "oauth" },
    ],
  },
  {
    group: "Business & commerce",
    items: [
      { name: "Stripe", desc: "Payments & invoices", connected: false, auth: "apikey", hint: "Developers → API keys", fields: [{ label: "Secret key (sk_live_…)", type: "password" }] },
      { name: "Shopify", desc: "Store & orders", connected: false, auth: "oauth" },
      { name: "HubSpot", desc: "CRM", connected: false, auth: "apikey", hint: "Settings → Integrations", fields: [{ label: "Private app token", type: "password" }] },
      { name: "Salesforce", desc: "Enterprise CRM", connected: false, auth: "credentials", hint: "Connected App credentials", fields: [{ label: "Username" }, { label: "Password" }, { label: "Security token", type: "password" }] },
      { name: "QuickBooks", desc: "Accounting", connected: false, auth: "oauth" },
      { name: "Google Search Console", desc: "Site performance", connected: false, auth: "oauth" },
    ],
  },
  {
    group: "Media & social",
    items: [
      { name: "YouTube", desc: "Videos & transcripts", connected: false, auth: "oauth" },
      { name: "X (Twitter)", desc: "Posts & timelines", connected: false, auth: "apikey", hint: "developer.x.com → Keys & tokens", fields: [{ label: "API key" }, { label: "API secret", type: "password" }, { label: "Bearer token", type: "password" }] },
      { name: "Reddit", desc: "Threads & comments", connected: false, auth: "credentials", hint: "reddit.com/prefs/apps", fields: [{ label: "Client ID" }, { label: "Client secret", type: "password" }] },
      { name: "Hacker News", desc: "Tech discussions", connected: false, auth: "oauth" },
      { name: "LinkedIn", desc: "Professional network", connected: false, auth: "oauth" },
      { name: "Instagram", desc: "Posts & insights", connected: false, auth: "apikey", hint: "Meta for Developers", fields: [{ label: "App ID" }, { label: "App secret", type: "password" }] },
      { name: "TikTok", desc: "Short videos", connected: false, auth: "oauth" },
    ],
  },
  {
    group: "Search & research",
    items: [
      { name: "Tavily", desc: "AI web search", connected: false, auth: "apikey", hint: "app.tavily.com → API keys", fields: [{ label: "API key (tvly-…)", type: "password" }] },
      { name: "Exa", desc: "Semantic search", connected: false, auth: "apikey", hint: "dashboard.exa.ai → API keys", fields: [{ label: "API key", type: "password" }] },
      { name: "Brave Search", desc: "Independent index", connected: false, auth: "apikey", hint: "brave.com/search/api", fields: [{ label: "API key", type: "password" }] },
      { name: "Kagi", desc: "Premium search", connected: false, auth: "apikey", hint: "kagi.com → API", fields: [{ label: "API token", type: "password" }] },
      { name: "PubMed", desc: "Biomedical literature", connected: false, auth: "apikey", hint: "ncbi.nlm.nih.gov → API key", fields: [{ label: "API key" }] },
      { name: "arXiv", desc: "Preprint papers", connected: false, auth: "oauth" },
    ],
  },
];

export const SLASH_COMMANDS = [
  { cmd: "/design", desc: "Figma-style GUI Creation & First Draft Studio", hint: "/design <prompt>" },
  { cmd: "/figma", desc: "Open Figma First Draft & Auto Layout Studio", hint: "/figma <prompt>" },
  { cmd: "/audit", desc: "Perform a project-wide security & system audit", hint: "/audit" },
  { cmd: "/research", desc: "Run a deep research report", hint: "/research <topic>" },
  { cmd: "/terminal", desc: "Full shell terminal console", hint: "/terminal" },
  { cmd: "/connectors", desc: "Manage app connectors", hint: "/connectors" },
  { cmd: "/mission", desc: "Assemble a mission group", hint: "/mission <goal>" },
  { cmd: "/brainstorm", desc: "Collaborative roundtable on any topic", hint: "/brainstorm <topic>" },
  { cmd: "/tasks", desc: "View scheduled tasks", hint: "/tasks" },
  { cmd: "/reforge", desc: "Android Reforge — APK reverse engineering & bytecode suite (Hotkey N)", hint: "/reforge" },
  { cmd: "/android", desc: "Android Reforge suite (Hotkey N)", hint: "/android" },
  { cmd: "/claw", desc: "Grab files with AgentForge Claw", hint: "/claw" },
  { cmd: "/history", desc: "Browse chat history", hint: "/history" },
  { cmd: "/agentforge", desc: "Open the agentforge project", hint: "/agentforge" },
  { cmd: "/settings", desc: "Open app settings", hint: "/settings" },
];

export interface AuthTarget {
  name: string;
  desc: string;
  auth: string;
  fields: Array<{ label: string; type?: string }>;
  hint: string;
}

export interface CrewMissionOutput {
  agentId: string;
  agentName: string;
  agentRole: string;
  emoji: string;
  modelId: string;
  modelName: string;
  output: string;
}

export interface CrewMissionState {
  goal: string;
  state: "idle" | "running" | "done" | "stopped";
  round?: number;
  successScore?: number;
  domain?: string;
  deliverable?: string;
  agentOutputs?: CrewMissionOutput[];
}

export interface CopilotAuthState {
  connected: boolean;
  stage: "idle" | "awaiting_auth" | "connected";
  userCode?: string;
  rawUserCode?: string;
  deviceCode?: string;
  verificationUri?: string;
  checking?: boolean;
  username?: string;
  plan?: string;
  modelCount?: number;
  sampleModels?: string[];
  copied?: boolean;
  copyLabel?: string;
  manualTokenOpen?: boolean;
  manualToken?: string;
  testPasteInput?: string;
  token?: string;
}

export interface CopilotGatewayUIState {
  enabled: boolean;
  apiKey: string;
  showKey: boolean;
  totalCalls: number;
  totalTokens: number;
  activeClients: Array<{ id: string; name: string; ip: string; lastSeen: string; userAgent: string; requests: number }>;
  requestHistory: Array<{ id: string; timestamp: string; model: string; client: string; promptTokens: number; completionTokens: number; latencyMs: number; status: number }>;
  activeTab: "connect" | "tester" | "logs" | "clients";
  activeSnippetTab: "cursor" | "continue" | "python" | "node" | "curl";
  testModel: string;
  testPrompt: string;
  testTesting: boolean;
  testResult: any;
  copiedSnippet: string | null;
}

export interface VenicePoolState {
  pool: any[];
  activeAccount: any;
  totalAccounts: number;
  activeCount: number;
  coolingCount: number;
  totalCompletions: number;
  swapLogs?: any[];
  loading?: boolean;
  showAccounts?: boolean;
  showSwapLogs?: boolean;
  customName?: string;
  customToken?: string;
  showAddCustomModal?: boolean;
  testPrompt?: string;
  testModel?: string;
  testing?: boolean;
  testResult?: any;
}
