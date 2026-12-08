import { Router } from "express";
import { exec } from "child_process";
import { promisify } from "util";

const execAsync = promisify(exec);

export const terminalRouter = Router();

const BLOCKED_COMMANDS = [
  "rm -rf /",
  "mkfs",
  ":(){ :|:& };:",
  "dd if=/dev/zero",
  "wget http",
  "curl http",
];

terminalRouter.post("/api/terminal/exec", async (req, res) => {
  try {
    const { command, cwd } = req.body || {};
    const cmd = String(command || "").trim();
    if (!cmd) {
      return res.status(400).json({ success: false, error: "Command is required." });
    }

    if (BLOCKED_COMMANDS.some((bad) => cmd.includes(bad))) {
      return res.status(403).json({ success: false, error: "Command blocked by system security policy." });
    }

    const targetCwd = String(cwd || process.cwd()).trim();
    const startTime = Date.now();

    const { stdout, stderr } = await execAsync(cmd, {
      cwd: targetCwd,
      timeout: 60000,
      maxBuffer: 10 * 1024 * 1024,
    });

    const durationMs = Date.now() - startTime;
    res.json({
      success: true,
      stdout: stdout || "",
      stderr: stderr || "",
      durationMs,
      cwd: targetCwd,
    });
  } catch (err: any) {
    res.json({
      success: false,
      stdout: err?.stdout || "",
      stderr: err?.stderr || err?.message || "Command execution failed.",
      durationMs: 0,
    });
  }
});
