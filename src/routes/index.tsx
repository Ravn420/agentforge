import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/")({ component: Home });

function Home() {
  return (
    <main className="min-h-screen bg-slate-950 p-8 text-slate-100">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
        <div className="bg-slate-800 rounded-xl p-6 border border-slate-600">
          <h3 className="text-sm font-medium text-slate-400 mb-2">System Status</h3>
          <p className="text-3xl font-medium text-slate-100">Online</p>
        </div>

        <div className="bg-slate-800 rounded-xl p-6 border border-slate-600">
          <h3 className="text-sm font-medium text-slate-400 mb-2">Active Sessions</h3>
          <p className="text-3xl font-medium text-slate-100">12</p>
        </div>

        <div className="bg-slate-800 rounded-xl p-6 border border-slate-600">
          <h3 className="text-sm font-medium text-slate-400 mb-2">Storage Used</h3>
          <p className="text-3xl font-medium text-slate-100">2.4 GB / 10 GB</p>
        </div>

        <div className="bg-slate-800 rounded-xl p-6 border border-slate-600">
          <h3 className="text-sm font-medium text-slate-400 mb-2">API Requests</h3>
          <p className="text-3xl font-medium text-slate-100">4,852</p>
        </div>
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        <div>
          <h2 className="text-xl font-semibold text-slate-100 mb-4">Recent Activity</h2>
          <ul className="space-y-3 text-slate-300">
            <li>
              <span className="text-slate-400">•</span>
              <span>User login completed</span>
            </li>
            <li>
              <span className="text-slate-400">•</span>
              <span>Dashboard view loaded</span>
            </li>
            <li>
              <span className="text-slate-400">•</span>
              <span>API request processed</span>
            </li>
          </ul>
        </div>

        <div>
          <h2 className="text-xl font-semibold text-slate-100 mb-4">System Info</h2>
          <p className="text-slate-300">AgentForge v2.0.0</p>
          <p className="text-slate-300">Node.js 26.0.0</p>
          <p className="text-slate-300">Preview running on 127.0.0.1:8080</p>
        </div>
      </div>
    </main>
  );
}