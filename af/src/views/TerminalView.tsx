import React, { useState, useRef, useEffect } from "react";
import { StatusBar, SubHeader } from "../components/CommonUI";

interface TerminalViewProps {
  onBack: () => void;
  onOpenSidebar: () => void;
  notify: (msg: string) => void;
}

interface CommandLog {
  id: string;
  command: string;
  stdout: string;
  stderr: string;
  durationMs: number;
  cwd: string;
  timestamp: string;
}

export const TerminalView: React.FC<TerminalViewProps> = ({
  onBack,
  onOpenSidebar,
  notify,
}) => {
  const [inputCmd, setInputCmd] = useState("");
  const [logs, setLogs] = useState<CommandLog[]>([
    {
      id: "init",
      command: "uname -a && uptime",
      stdout: "Linux agentforge-sandbox 6.x.x-amd64 #1 SMP PREEMPT_DYNAMIC x86_64 GNU/Linux\nSystem online · Node.js 22 · Terminal bridge active",
      stderr: "",
      durationMs: 12,
      cwd: "/app/applet",
      timestamp: new Date().toLocaleTimeString(),
    },
  ]);
  const [running, setRunning] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [logs]);

  const handleRunCommand = async (cmdToRun?: string) => {
    const raw = String(cmdToRun !== undefined ? cmdToRun : inputCmd).trim();
    if (!raw || running) return;

    if (raw.toLowerCase() === "clear") {
      setLogs([]);
      setInputCmd("");
      return;
    }

    setRunning(true);
    setInputCmd("");

    try {
      const res = await fetch("/api/terminal/exec", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ command: raw }),
      });
      const data = await res.json();
      const item: CommandLog = {
        id: `cmd_${Date.now()}`,
        command: raw,
        stdout: data.stdout || "",
        stderr: data.stderr || "",
        durationMs: data.durationMs || 0,
        cwd: data.cwd || "/app/applet",
        timestamp: new Date().toLocaleTimeString(),
      };
      setLogs((prev) => [...prev, item]);
    } catch (err: any) {
      setLogs((prev) => [
        ...prev,
        {
          id: `cmd_${Date.now()}`,
          command: raw,
          stdout: "",
          stderr: err?.message || "Network error executing terminal command.",
          durationMs: 0,
          cwd: "/app/applet",
          timestamp: new Date().toLocaleTimeString(),
        },
      ]);
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="absolute inset-0 z-[20] bg-slate-950 text-slate-100 flex flex-col font-mono">
      <StatusBar />
      <SubHeader title="Terminal & Shell Console" onBack={onBack} onOpenSidebar={onOpenSidebar} />

      <div className="flex-1 overflow-y-auto p-4 space-y-4 text-[12.5px]">
        <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-3 text-[11.5px] text-slate-300 space-y-1">
          <div className="font-semibold text-emerald-400">⚡ Full Terminal Sandbox Access</div>
          <div>Execute arbitrary commands in the backend container environment. Packaged inside the app for APK & PWA use.</div>
        </div>

        <div className="flex flex-wrap gap-1.5 pt-1">
          {["npm run build", "npm run typecheck", "git status", "ls -la", "uname -a", "node -v"].map((quick) => (
            <button
              key={quick}
              type="button"
              onClick={() => handleRunCommand(quick)}
              disabled={running}
              className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-[11px] text-slate-300 cursor-pointer disabled:opacity-50 transition-colors"
            >
              $ {quick}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setLogs([])}
            className="px-2.5 py-1 rounded-lg bg-rose-950/50 hover:bg-rose-900/60 border border-rose-900/50 text-[11px] text-rose-300 cursor-pointer ml-auto"
          >
            Clear Output
          </button>
        </div>

        <div className="space-y-4">
          {logs.map((log) => (
            <div key={log.id} className="bg-slate-900/90 border border-slate-800 rounded-xl p-3.5 space-y-2">
              <div className="flex items-center justify-between text-[11px] text-slate-400 border-b border-slate-800 pb-1.5">
                <span className="text-emerald-400 font-semibold">$ {log.command}</span>
                <div className="flex items-center gap-2">
                  <span>{log.durationMs}ms</span>
                  <span>{log.timestamp}</span>
                </div>
              </div>

              {log.stdout && (
                <pre className="text-slate-200 whitespace-pre-wrap overflow-x-auto text-[11.5px] leading-relaxed">
                  {log.stdout}
                </pre>
              )}
              {log.stderr && (
                <pre className="text-rose-400 whitespace-pre-wrap overflow-x-auto text-[11.5px] leading-relaxed">
                  {log.stderr}
                </pre>
              )}
            </div>
          ))}
          <div ref={bottomRef} />
        </div>
      </div>

      <div className="p-3 bg-slate-900 border-t border-slate-800 flex items-center gap-2">
        <span className="text-emerald-400 font-bold">$</span>
        <input
          type="text"
          value={inputCmd}
          onChange={(e) => setInputCmd(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              handleRunCommand();
            }
          }}
          disabled={running}
          placeholder="Type command (e.g. npm test, git log -n 5)..."
          className="flex-1 bg-transparent border-0 outline-none text-slate-100 placeholder-slate-500 text-[13px] font-mono"
        />
        <button
          type="button"
          onClick={() => handleRunCommand()}
          disabled={running || !inputCmd.trim()}
          className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-800 disabled:text-slate-500 text-white rounded-xl text-[12px] font-semibold transition-colors cursor-pointer"
        >
          {running ? "Running..." : "Execute"}
        </button>
      </div>
    </div>
  );
};
