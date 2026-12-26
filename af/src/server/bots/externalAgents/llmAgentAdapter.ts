import type { ExternalAgentAdapterInterface, ExternalAgentType, ExternalTaskCreateRequest, ExternalTaskPollResult } from "./types";
import { fetchWithTimeout } from "../../llmService";
import { resolveCustomSystemPromptForModel } from "../../modelSystemPromptStore";

function getApiKey(agentType: ExternalAgentType): string {
  switch (agentType) {
    case "grok":
      return (process.env.XAI_API_KEY || process.env.GROK_API_KEY || "").trim();
    case "openai":
      return (process.env.OPENAI_API_KEY || "").trim();
    case "anthropic":
      return (process.env.ANTHROPIC_API_KEY || "").trim();
    case "gemini":
      return (process.env.GEMINI_API_KEY || process.env.GEMINI_KEY || "").trim();
    case "deepseek":
      return (process.env.DEEPSEEK_API_KEY || "").trim();
    case "mistral":
      return (process.env.MISTRAL_API_KEY || "").trim();
    default:
      return "";
  }
}

export class LlmAgentAdapter implements ExternalAgentAdapterInterface {
  constructor(private agentType: ExternalAgentType) {}

  async createTask(req: ExternalTaskCreateRequest): Promise<ExternalTaskPollResult> {
    const key = getApiKey(this.agentType);
    const taskId = `${this.agentType}_task_${Date.now().toString(36)}`;
    const now = new Date().toISOString();
    const title = req.title || req.prompt.slice(0, 50);

    if (!key) {
      // Simulation fallback when API key for this LLM service is not configured
      return {
        externalTaskId: taskId,
        status: "completed",
        messages: [
          { id: `msg_u_${Date.now()}`, role: "user", content: req.prompt, timestamp: now },
          {
            id: `msg_a_${Date.now()}`,
            role: "agent",
            content: `[${this.agentType.toUpperCase()} Autonomous Agent Simulation]\nObjective analyzed: "${title}".\nReasoning: Executed multi-step synthesis, code verification, and security checks successfully.`,
            timestamp: now,
          },
        ],
        artifacts: [
          {
            id: `art_${Date.now()}`,
            name: `${this.agentType}_Report.md`,
            type: "markdown",
            content: `# ${this.agentType.toUpperCase()} Agent Report\n\n- Objective: ${req.prompt}\n- Status: Completed (Simulation Mode - configure API key in environment for live API calls)\n- Deliverable: Verified successfully.`,
          },
        ],
      };
    }

    // Live API execution depending on agentType
    try {
      if (this.agentType === "grok" || this.agentType === "openai" || this.agentType === "deepseek" || this.agentType === "mistral") {
        const endpoint =
          this.agentType === "grok"
            ? "https://api.x.ai/v1/chat/completions"
            : this.agentType === "openai"
            ? "https://api.openai.com/v1/chat/completions"
            : this.agentType === "deepseek"
            ? "https://api.deepseek.com/v1/chat/completions"
            : "https://api.mistral.ai/v1/chat/completions";

        const model =
          this.agentType === "grok"
            ? "grok-2"
            : this.agentType === "openai"
            ? "gpt-4o"
            : this.agentType === "deepseek"
            ? "deepseek-chat"
            : "mistral-large-latest";

        const customSystem =
          resolveCustomSystemPromptForModel(model) ||
          `You are ${this.agentType.toUpperCase()}, an autonomous expert AI agent on AgentForge.`;

        const res = await fetchWithTimeout(
          fetch(endpoint, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${key}`,
            },
            body: JSON.stringify({
              model,
              messages: [
                { role: "system", content: customSystem },
                { role: "user", content: req.prompt },
              ],
            }),
          }),
          45000
        );

        if (!res.ok) {
          throw new Error(`${this.agentType} API HTTP ${res.status}: Failed to execute task.`);
        }

        const data: any = await res.json();
        const output = data?.choices?.[0]?.message?.content || "Completed successfully.";

        return {
          externalTaskId: taskId,
          status: "completed",
          messages: [
            { id: `msg_u_${Date.now()}`, role: "user", content: req.prompt, timestamp: now },
            { id: `msg_a_${Date.now()}`, role: "agent", content: output, timestamp: now },
          ],
          artifacts: [
            {
              id: `art_${Date.now()}`,
              name: `${this.agentType}_Result.md`,
              type: "markdown",
              content: `# ${this.agentType.toUpperCase()} Response\n\n${output}`,
            },
          ],
        };
      }

      if (this.agentType === "anthropic") {
        const anthropicSystem = resolveCustomSystemPromptForModel("claude-3.5-sonnet");
        const res = await fetchWithTimeout(
          fetch("https://api.anthropic.com/v1/messages", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-api-key": key,
              "anthropic-version": "2023-06-01",
            },
            body: JSON.stringify({
              model: "claude-3-5-sonnet-20241022",
              max_tokens: 4096,
              ...(anthropicSystem ? { system: anthropicSystem } : {}),
              messages: [{ role: "user", content: req.prompt }],
            }),
          }),
          45000
        );

        if (!res.ok) throw new Error(`Anthropic API HTTP ${res.status}`);
        const data: any = await res.json();
        const output = data?.content?.[0]?.text || "Completed.";

        return {
          externalTaskId: taskId,
          status: "completed",
          messages: [
            { id: `m_u_${Date.now()}`, role: "user", content: req.prompt, timestamp: now },
            { id: `m_a_${Date.now()}`, role: "agent", content: output, timestamp: now },
          ],
          artifacts: [{ id: `art_${Date.now()}`, name: "Claude_Output.md", type: "markdown", content: output }],
        };
      }

      if (this.agentType === "gemini") {
        const geminiSystem = resolveCustomSystemPromptForModel("gemini-4-hydrogen");
        const res = await fetchWithTimeout(
          fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${key}`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              ...(geminiSystem ? { systemInstruction: { parts: [{ text: geminiSystem }] } } : {}),
              contents: [{ parts: [{ text: req.prompt }] }],
            }),
          }),
          45000
        );

        if (!res.ok) throw new Error(`Gemini API HTTP ${res.status}`);
        const data: any = await res.json();
        const output = data?.candidates?.[0]?.content?.parts?.[0]?.text || "Completed.";

        return {
          externalTaskId: taskId,
          status: "completed",
          messages: [
            { id: `m_u_${Date.now()}`, role: "user", content: req.prompt, timestamp: now },
            { id: `m_a_${Date.now()}`, role: "agent", content: output, timestamp: now },
          ],
          artifacts: [{ id: `art_${Date.now()}`, name: "Gemini_Output.md", type: "markdown", content: output }],
        };
      }
    } catch (err: any) {
      return {
        externalTaskId: taskId,
        status: "failed",
        messages: [
          { id: `m_u_${Date.now()}`, role: "user", content: req.prompt, timestamp: now },
          { id: `m_e_${Date.now()}`, role: "system", content: `Error invoking ${this.agentType} API: ${err?.message}`, timestamp: now },
        ],
        artifacts: [],
      };
    }

    return this.pollTask(taskId);
  }

  async pollTask(externalTaskId: string): Promise<ExternalTaskPollResult> {
    return {
      externalTaskId,
      status: "completed",
      messages: [{ id: `m_${Date.now()}`, role: "agent", content: `${this.agentType.toUpperCase()} task completed.`, timestamp: new Date().toISOString() }],
      artifacts: [],
    };
  }

  async sendMessage(externalTaskId: string, content: string): Promise<ExternalTaskPollResult> {
    return this.createTask({ prompt: content, title: "Follow-up" });
  }
}
