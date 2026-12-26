import type { ExternalAgentArtifact, ExternalAgentMessage, ExternalAgentTaskStatus, ExternalAgentType } from "../../../shared/botTypes";

export type { ExternalAgentType };

export interface ExternalTaskCreateRequest {
  prompt: string;
  title?: string;
  endpointUrl?: string;
}

export interface ExternalTaskPollResult {
  externalTaskId: string;
  status: ExternalAgentTaskStatus;
  currentQuestion?: string;
  messages: ExternalAgentMessage[];
  artifacts: ExternalAgentArtifact[];
}

export interface ExternalAgentAdapterInterface {
  createTask(req: ExternalTaskCreateRequest): Promise<ExternalTaskPollResult>;
  pollTask(externalTaskId: string, endpointUrl?: string): Promise<ExternalTaskPollResult>;
  sendMessage(externalTaskId: string, content: string, endpointUrl?: string): Promise<ExternalTaskPollResult>;
  cancelTask?(externalTaskId: string, endpointUrl?: string): Promise<void>;
}
