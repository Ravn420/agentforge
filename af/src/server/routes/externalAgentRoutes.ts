import { Router } from "express";
import {
  createExternalAgentTask,
  getExternalAgentConfig,
  listExternalTasks,
  pollExternalAgentTask,
  sendExternalAgentMessage,
  updateExternalAgentConfig,
} from "../bots/externalAgentManager";

export const externalAgentRouter = Router();

externalAgentRouter.get("/api/external-agents/config", (_req, res) => {
  try {
    const config = getExternalAgentConfig();
    res.json(config);
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Failed to fetch external agent config" });
  }
});

externalAgentRouter.post("/api/external-agents/config", (req, res) => {
  try {
    const config = updateExternalAgentConfig(req.body || {});
    res.json(config);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Failed to update external agent config" });
  }
});

externalAgentRouter.get("/api/external-agents/tasks", (_req, res) => {
  try {
    const tasks = listExternalTasks();
    res.json({ tasks });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Failed to list external agent tasks" });
  }
});

externalAgentRouter.post("/api/external-agents/tasks", async (req, res) => {
  try {
    const { agentType, prompt, title, endpointUrl } = req.body || {};
    if (!prompt) {
      return res.status(400).json({ error: "Prompt is required." });
    }
    const type = (String(agentType || "manus").toLowerCase() === "a2a" ? "a2a" : "manus") as any;
    const task = await createExternalAgentTask(type, String(prompt), title ? String(title) : undefined, endpointUrl ? String(endpointUrl) : undefined);
    res.json({ task });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Failed to create external agent task" });
  }
});

externalAgentRouter.post("/api/external-agents/tasks/:id/poll", async (req, res) => {
  try {
    const taskId = req.params.id;
    const task = await pollExternalAgentTask(taskId);
    res.json({ task });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Failed to poll external agent task" });
  }
});

externalAgentRouter.post("/api/external-agents/tasks/:id/message", async (req, res) => {
  try {
    const taskId = req.params.id;
    const { content } = req.body || {};
    if (!content) {
      return res.status(400).json({ error: "Message content is required." });
    }
    const task = await sendExternalAgentMessage(taskId, String(content));
    res.json({ task });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Failed to send message to external agent task" });
  }
});
