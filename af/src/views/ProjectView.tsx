import React from "react";
import type { ClawFile } from "../api";
import type { ProjectSummary, ProjectTaskItem } from "../hooks/useFirestoreWorkspace";
import { ICONS } from "../components/Icons";
import { StatusBar, SubHeader } from "../components/CommonUI";
import { AppPreviewCanvas } from "../components/preview/AppPreviewCanvas";

interface ProjectViewProps {
  onBack: () => void;
  onOpenSidebar: () => void;
  activeProject: ProjectSummary | null;
  setActiveProject: (p: ProjectSummary | null) => void;
  deleteProject: (id: string) => Promise<void>;
  projectTab: string;
  setProjectTab: (t: string) => void;
  projectSectionTab: string;
  setProjectSectionTab: (t: string) => void;
  projectTasks: ProjectTaskItem[];
  updateProjectTaskProgress: (projectId: string, taskId: string, progress: number) => Promise<void>;
  addProjectTask: (projectId: string, title: string, status: string) => Promise<void>;
  deleteProjectTask: (projectId: string, taskId: string) => Promise<void>;
  showAddTaskModal: boolean;
  setShowAddTaskModal: (v: boolean) => void;
  newTaskTitle: string;
  setNewTaskTitle: (v: string) => void;
  newTaskStatus: string;
  setNewTaskStatus: (v: string) => void;
  clawFiles: ClawFile[] | null;
  onOpenClaw: () => void;
  onOpenClawFilePreview: (filePath: string) => void;
  onEngageConversation: () => void;
  notify: (msg: string) => void;
}

export const ProjectView: React.FC<ProjectViewProps> = ({
  onBack,
  onOpenSidebar,
  activeProject,
  setActiveProject,
  deleteProject,
  projectTab,
  setProjectTab,
  projectSectionTab,
  setProjectSectionTab,
  projectTasks,
  updateProjectTaskProgress,
  addProjectTask,
  deleteProjectTask,
  showAddTaskModal,
  setShowAddTaskModal,
  newTaskTitle,
  setNewTaskTitle,
  newTaskStatus,
  setNewTaskStatus,
  clawFiles,
  onOpenClaw,
  onOpenClawFilePreview,
  onEngageConversation,
  notify,
}) => {
  const tasksForProject = projectTasks.filter((t) => t.projectId === activeProject?.id);

  const handleDeleteCurrentProject = async () => {
    if (!activeProject) return;
    const name = activeProject.name;
    const pid = activeProject.id;
    await deleteProject(pid);
    setActiveProject(null);
    onBack();
    notify(`Deleted project "${name}"`);
  };

  return (
    <div className="absolute inset-0 z-[5] bg-white flex flex-col">
      <StatusBar />
      <SubHeader
        title={activeProject?.name || "Project"}
        onBack={onBack}
        onOpenSidebar={onOpenSidebar}
        action={
          activeProject ? (
            <button
              type="button"
              onClick={handleDeleteCurrentProject}
              className="px-2.5 py-1 rounded-lg text-rose-600 hover:bg-rose-50 text-[11.5px] font-medium transition-colors cursor-pointer whitespace-nowrap"
            >
              Delete
            </button>
          ) : undefined
        }
      />

      <div className="px-4 py-2 border-b border-gray-100">
        <div className="grid grid-cols-3 p-0.5 bg-gray-100 rounded-lg">
          {[
            { label: "Tasks", value: "Chat" },
            { label: "Files", value: "Library" },
            { label: "Live Canvas", value: "Preview" },
          ].map((t) => (
            <button
              type="button"
              key={t.label}
              onClick={() => setProjectTab(t.value)}
              className={`py-1.5 rounded-md text-[12px] font-medium transition-colors cursor-pointer ${
                projectTab === t.value ? "bg-white text-gray-900 shadow-xs" : "text-gray-600 hover:text-gray-900"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div className={`flex-1 ${projectTab === "Preview" ? "relative overflow-hidden flex flex-col" : "overflow-y-auto px-4 py-3 space-y-4"}`}>
        {projectTab === "Preview" ? (
          <div className="flex-1 w-full h-full relative">
            <AppPreviewCanvas
              initialUrl="/"
              projectName={activeProject?.name || "Project View"}
            />
          </div>
        ) : projectTab === "Chat" ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-[12.5px] font-semibold text-gray-900">
                Project Tasks ({tasksForProject.length})
              </h2>
              <button
                type="button"
                onClick={() => setShowAddTaskModal(true)}
                className="text-[12px] font-medium text-blue-600 hover:text-blue-700 cursor-pointer"
              >
                + Add Task
              </button>
            </div>

            {tasksForProject.length === 0 ? (
              <div className="py-12 text-center space-y-2 border border-dashed border-gray-200 rounded-xl">
                <div className="text-[13px] font-medium text-gray-700">No tasks in this project</div>
                <p className="text-[12px] text-gray-400">Add a task to track milestones and progress.</p>
                <button
                  type="button"
                  onClick={() => setShowAddTaskModal(true)}
                  className="mt-1 px-3.5 py-1.5 rounded-lg bg-slate-900 text-white text-[12px] font-medium hover:bg-slate-800 cursor-pointer"
                >
                  Create Task
                </button>
              </div>
            ) : (
              <div className="divide-y divide-gray-100 border-t border-b border-gray-100">
                {tasksForProject.map((t) => (
                  <div
                    key={t.id}
                    className="py-3 space-y-2 hover:bg-gray-50/60 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div
                        className="min-w-0 flex-1 cursor-pointer"
                        onClick={() => updateProjectTaskProgress(t.projectId, t.id, (t.progress + 10) % 110)}
                      >
                        <div className="text-[13px] font-medium text-gray-900 truncate">{t.title}</div>
                        <div className="text-[11.5px] text-gray-500 truncate">{t.status}</div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className="text-[12px] font-mono tabular-nums font-medium text-gray-700 cursor-pointer"
                          onClick={() => updateProjectTaskProgress(t.projectId, t.id, (t.progress + 10) % 110)}
                        >
                          {t.progress}%
                        </span>
                        <button
                          type="button"
                          onClick={async (e) => {
                            e.stopPropagation();
                            await deleteProjectTask(t.projectId, t.id);
                            notify(`Deleted task "${t.title}"`);
                          }}
                          className="p-1.5 rounded-lg text-gray-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                          aria-label={`Delete task ${t.title}`}
                        >
                          {ICONS.close}
                        </button>
                      </div>
                    </div>
                    <div
                      className="w-full bg-gray-100 rounded-full h-1.5 overflow-hidden cursor-pointer"
                      onClick={() => updateProjectTaskProgress(t.projectId, t.id, (t.progress + 10) % 110)}
                    >
                      <div
                        className="bg-slate-900 h-full rounded-full transition-all duration-300"
                        style={{ width: `${t.progress}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : projectTab === "Library" ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-[12.5px] font-semibold text-gray-900">Workspace Files</h2>
              <button
                type="button"
                onClick={onOpenClaw}
                className="text-[12px] font-medium text-blue-600 hover:text-blue-700 cursor-pointer"
              >
                Open Claw
              </button>
            </div>
            {clawFiles && clawFiles.length > 0 ? (
              <div className="divide-y divide-gray-100 border-t border-b border-gray-100">
                {clawFiles.map((f) => (
                  <button
                    type="button"
                    key={f.name}
                    onClick={() => onOpenClawFilePreview(f.name)}
                    className="w-full py-2.5 flex items-center justify-between gap-2 text-left hover:bg-gray-50 transition-colors cursor-pointer"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-[13px] font-medium text-gray-900 truncate">{f.name}</div>
                      <div className="text-[11.5px] text-gray-500">
                        {f.source} · {f.size}
                      </div>
                    </div>
                    <span className="text-[11.5px] text-blue-600 font-medium shrink-0">View</span>
                  </button>
                ))}
              </div>
            ) : (
              <div className="py-12 text-center space-y-2 border border-dashed border-gray-200 rounded-xl">
                <div className="text-[13px] font-medium text-gray-700">No scanned files loaded</div>
                <p className="text-[12px] text-gray-400">Use AgentForge Claw to scan or upload workspace artifacts.</p>
                <button
                  type="button"
                  onClick={onOpenClaw}
                  className="mt-1 px-3.5 py-1.5 rounded-lg bg-slate-900 text-white text-[12px] font-medium hover:bg-slate-800 cursor-pointer"
                >
                  Open Claw
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="py-14 text-center space-y-2">
            <div className="w-11 h-11 mx-auto rounded-xl bg-gray-100 text-gray-700 flex items-center justify-center">
              {projectSectionTab === "Swarm"
                ? ICONS.swarm
                : projectSectionTab === "Build"
                ? ICONS.build
                : ICONS.deploy}
            </div>
            <div className="text-[13.5px] font-semibold text-gray-900">{projectSectionTab}</div>
            <div className="text-[12.5px] text-gray-500">
              {projectSectionTab === "Swarm" && "No active swarm in this project."}
              {projectSectionTab === "Build" && "No builds triggered yet."}
              {projectSectionTab === "Deploy" && "No active deployments yet."}
            </div>
          </div>
        )}
      </div>

      <div className="border-t border-gray-100 px-6 py-2 bg-white">
        <div className="flex items-center justify-between text-gray-400">
          {[
            { icon: ICONS.slides, label: "Slides" },
            { icon: ICONS.swarm, label: "Swarm" },
            { icon: ICONS.build, label: "Build" },
            { icon: ICONS.deploy, label: "Deploy" },
          ].map((n) => (
            <button
              type="button"
              key={n.label}
              onClick={() => setProjectSectionTab(n.label)}
              className={`flex flex-col items-center gap-0.5 py-1 transition-colors cursor-pointer ${
                projectSectionTab === n.label ? "text-slate-900 font-medium" : "hover:text-gray-600"
              }`}
            >
              {n.icon}
              <span className="text-[10px] font-medium">{n.label}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="px-4 pb-5 pt-2 bg-white">
        <button
          type="button"
          onClick={onEngageConversation}
          className="w-full flex items-center justify-center gap-2 rounded-xl bg-slate-900 py-2.5 text-[13px] font-medium text-white hover:bg-slate-800 transition-colors cursor-pointer"
        >
          Engage in conversation
        </button>
      </div>

      {showAddTaskModal && (
        <div className="absolute inset-0 z-[110] bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl p-5 w-full max-w-sm shadow-2xl border border-gray-200">
            <h3 className="text-[16px] font-semibold mb-3 text-gray-900">Add Task</h3>
            <div className="space-y-2.5">
              <input
                value={newTaskTitle}
                onChange={(e) => setNewTaskTitle(e.target.value)}
                placeholder="Task title"
                className="w-full rounded-xl border border-gray-200 px-3 py-2 text-[13.5px] outline-none focus:border-slate-900"
              />
              <input
                value={newTaskStatus}
                onChange={(e) => setNewTaskStatus(e.target.value)}
                placeholder="Status (e.g. In Progress)"
                className="w-full rounded-xl border border-gray-200 px-3 py-2 text-[13.5px] outline-none focus:border-slate-900"
              />
            </div>
            <div className="flex gap-2 mt-4">
              <button
                type="button"
                onClick={() => setShowAddTaskModal(false)}
                className="flex-1 py-2 rounded-xl border border-gray-200 text-gray-700 text-[13px] font-medium hover:bg-gray-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (!newTaskTitle || !activeProject) return;
                  await addProjectTask(activeProject.id, newTaskTitle, newTaskStatus || "Not started");
                  setNewTaskTitle("");
                  setNewTaskStatus("");
                  setShowAddTaskModal(false);
                  notify("Task added");
                }}
                className="flex-1 py-2 rounded-xl bg-slate-900 text-white text-[13px] font-medium hover:bg-slate-800 cursor-pointer"
              >
                Add Task
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
