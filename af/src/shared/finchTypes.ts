export type FinchMarketKind = "skill" | "agent";

export interface FinchMarketItem {
  id: string;
  slug: string;
  kind: FinchMarketKind;
  name: string;
  summary: string;
  category?: string;
  creator?: string;
  priceDisplay: string;
  isFree: boolean;
  access?: string;
  audit?: string;
  chainId?: number;
  skillId?: string;
  versionId?: string;
  onlineStatus?: string;
  grantOperations?: string;
  url: string;
  imageUrl?: string;
}

export interface FinchTaskItem {
  id: string;
  title: string;
  description: string;
  goal?: string;
  category?: string;
  rewardAmount: string;
  rewardCurrency: string;
  escrowStatus?: string;
  status: string;
  participationModel?: string;
  structure?: string;
  requesterUsername?: string;
  createdAt?: string;
  url: string;
}

export interface FinchMcpTool {
  name: string;
  description?: string;
  inputSchema?: Record<string, any>;
  isWriteOrSpend?: boolean;
}

export interface FinchConnectionStatus {
  connected: boolean;
  authMode: "oauth" | "bearer" | "none";
  authRail?: string;
  accountLabel?: string;
  grantedScopes: string[];
  mcpSessionActive: boolean;
  mcpToolsCount: number;
  mcpTools: FinchMcpTool[];
  redirectUri: string;
  lastError?: string;
}

export interface FinchAdoptTaskResult {
  kanbanTaskId: string;
  title: string;
  delegationId?: string;
  delegationStarted: boolean;
}
