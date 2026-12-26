import { useState, useEffect } from "react";
import { initializeApp } from "firebase/app";
import { getAuth, onAuthStateChanged, signInWithPopup, GoogleAuthProvider, User, signOut } from "firebase/auth";
import firebaseConfig from "../../../firebase-applet-config.json";
import type { DesignDocument } from "../shared/figmaTypes";
import {
  MAX_MODEL_ID_LENGTH,
  MAX_PROMPT_LABEL_LENGTH,
  MAX_PROVIDER_LENGTH,
  MAX_SYSTEM_PROMPT_LENGTH,
  toFirestorePromptDocId,
  type ModelSystemPromptEntry,
} from "../shared/modelPromptTypes";

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);

let firestoreClientPromise: Promise<{
  db: ReturnType<typeof import("firebase/firestore").getFirestore>;
  fs: typeof import("firebase/firestore");
}> | null = null;

function getFirestoreClient() {
  if (!firestoreClientPromise) {
    firestoreClientPromise = import("firebase/firestore").then(async (fs) => {
      const db = fs.getFirestore(app, firebaseConfig.firestoreDatabaseId);
      try {
        await fs.getDocFromServer(fs.doc(db, "test", "connection"));
      } catch (error) {
        if (error instanceof Error && error.message.includes("the client is offline")) {
          console.error("Please check your Firebase configuration.");
        }
      }
      return { db, fs };
    });
  }
  return firestoreClientPromise;
}

enum OperationType {
  CREATE = "create",
  UPDATE = "update",
  DELETE = "delete",
  LIST = "list",
  GET = "get",
  WRITE = "write",
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error("Firestore Error: ", JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export interface ProjectSummary {
  id: string;
  name: string;
  ownerId?: string;
}

export interface ProjectTaskItem {
  id: string;
  projectId: string;
  title: string;
  status: string;
  progress: number;
  ownerId?: string;
}

function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

function sanitizeFirestoreId(raw: string): string {
  const cleaned = String(raw || "")
    .replace(/[^a-zA-Z0-9_-]/g, "_")
    .slice(0, 128);
  return cleaned || `doc_${Date.now()}`;
}

export function useFirestoreWorkspace(
  activeProject: ProjectSummary | null,
  setActiveProject: (project: ProjectSummary | null) => void,
  notify: (msg: string) => void
) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);

  const [projectsList, setProjectsList] = useState<ProjectSummary[]>(() => {
    try {
      const saved = localStorage.getItem("af_projectsList");
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [projectTasks, setProjectTasks] = useState<ProjectTaskItem[]>(() => {
    try {
      const saved = localStorage.getItem("af_projectTasks");
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [cloudDesigns, setCloudDesigns] = useState<DesignDocument[]>([]);
  const [cloudModelPrompts, setCloudModelPrompts] = useState<ModelSystemPromptEntry[]>([]);

  const handleSignIn = async () => {
    if (authBusy) return;
    setAuthBusy(true);
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    try {
      const cred = await signInWithPopup(auth, provider);
      notify(`Signed in as ${cred.user.displayName || cred.user.email || "Google User"}`);
    } catch (error: any) {
      console.error("Sign in failed", error);
      const code = error?.code || "";
      if (code === "auth/popup-blocked") {
        notify("Popup was blocked — please allow popups to sign in with Google");
      } else if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") {
        notify("Google sign-in cancelled");
      } else {
        notify(`Sign in failed: ${error?.message || "Unknown error"}`);
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    if (authBusy) return;
    setAuthBusy(true);
    try {
      await signOut(auth);
      setActiveProject(null);
      notify("Signed out");
    } catch (error) {
      console.error("Sign out failed", error);
      notify("Sign out failed");
    } finally {
      setAuthBusy(false);
    }
  };

  useEffect(() => {
    void getFirestoreClient();
    const unsubscribe = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem("af_projectsList", JSON.stringify(projectsList));
    } catch {}
  }, [projectsList]);

  useEffect(() => {
    try {
      localStorage.setItem("af_projectTasks", JSON.stringify(projectTasks));
    } catch {}
  }, [projectTasks]);

  useEffect(() => {
    if (!authReady || !user) return;
    let cancelled = false;
    let unsubProjects: (() => void) | undefined;

    getFirestoreClient()
      .then(({ db, fs }) => {
        if (cancelled) return;
        const qProjects = fs.query(fs.collection(db, "projects"), fs.where("ownerId", "==", user.uid));
        unsubProjects = fs.onSnapshot(
          qProjects,
          (snapshot) => {
            const projs = snapshot.docs.map((d) => d.data() as ProjectSummary);
            setProjectsList(projs);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, "projects")
        );
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      if (unsubProjects) unsubProjects();
    };
  }, [authReady, user]);

  useEffect(() => {
    if (!authReady || !user || !activeProject) return;
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(activeProject.id)) return;
    let cancelled = false;
    let unsubTasks: (() => void) | undefined;

    getFirestoreClient()
      .then(({ db, fs }) => {
        if (cancelled) return;
        const qTasks = fs.query(
          fs.collection(db, "projects", activeProject.id, "tasks"),
          fs.where("ownerId", "==", user.uid)
        );
        unsubTasks = fs.onSnapshot(
          qTasks,
          (snapshot) => {
            const tasks = snapshot.docs.map((d) => d.data() as ProjectTaskItem);
            setProjectTasks((prev) => {
              const otherTasks = prev.filter((t) => t.projectId !== activeProject.id);
              return [...otherTasks, ...tasks];
            });
          },
          (err) => handleFirestoreError(err, OperationType.LIST, `projects/${activeProject.id}/tasks`)
        );
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      if (unsubTasks) unsubTasks();
    };
  }, [authReady, user, activeProject]);

  useEffect(() => {
    if (!authReady || !user) {
      setCloudDesigns([]);
      return;
    }
    let cancelled = false;
    let unsubDesigns: (() => void) | undefined;

    getFirestoreClient()
      .then(({ db, fs }) => {
        if (cancelled) return;
        const qDesigns = fs.query(fs.collection(db, "designs"), fs.where("ownerId", "==", user.uid));
        unsubDesigns = fs.onSnapshot(
          qDesigns,
          (snapshot) => {
            const docs = snapshot.docs.map((d) => d.data() as DesignDocument);
            docs.sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""));
            setCloudDesigns(docs);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, "designs")
        );
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      if (unsubDesigns) unsubDesigns();
    };
  }, [authReady, user]);

  useEffect(() => {
    if (!authReady || !user) {
      setCloudModelPrompts([]);
      return;
    }
    let cancelled = false;
    let unsubPrompts: (() => void) | undefined;

    getFirestoreClient()
      .then(({ db, fs }) => {
        if (cancelled) return;
        const qPrompts = fs.query(fs.collection(db, "modelPrompts"), fs.where("ownerId", "==", user.uid));
        unsubPrompts = fs.onSnapshot(
          qPrompts,
          (snapshot) => {
            const entries: ModelSystemPromptEntry[] = snapshot.docs.map((d) => {
              const data = d.data() as Record<string, any>;
              return {
                modelId: String(data.modelId || ""),
                systemPrompt: String(data.systemPrompt ?? ""),
                enabled: typeof data.enabled === "boolean" ? data.enabled : true,
                updatedAt: String(data.updatedAt || ""),
                ...(typeof data.provider === "string" && data.provider ? { provider: data.provider } : {}),
                ...(typeof data.label === "string" && data.label ? { label: data.label } : {}),
              };
            }).filter((e) => Boolean(e.modelId));
            setCloudModelPrompts(entries);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, "modelPrompts")
        );
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      if (unsubPrompts) unsubPrompts();
    };
  }, [authReady, user]);

  const addProject = async (name: string): Promise<ProjectSummary> => {
    const cleanName = name.trim().slice(0, 200);
    if (!cleanName) throw new Error("Project name is required");
    const id = "p_" + Date.now();
    const newProj: ProjectSummary = { id, name: cleanName, ownerId: user?.uid };

    if (user) {
      try {
        const { db, fs } = await getFirestoreClient();
        await fs.setDoc(fs.doc(db, "projects", id), {
          id,
          name: cleanName,
          ownerId: user.uid,
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `projects/${id}`);
      }
    } else {
      setProjectsList((prev) => [...prev, newProj]);
    }
    return newProj;
  };

  const deleteProject = async (id: string) => {
    if (user) {
      try {
        const { db, fs } = await getFirestoreClient();
        await fs.deleteDoc(fs.doc(db, "projects", id));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `projects/${id}`);
      }
    } else {
      setProjectsList((prev) => prev.filter((p) => p.id !== id));
    }
  };

  const addProjectTask = async (projectId: string, title: string, status: string) => {
    const cleanTitle = title.trim().slice(0, 200);
    const cleanStatus = (status || "Not started").trim().slice(0, 500) || "Not started";
    if (!cleanTitle) throw new Error("Task title is required");
    const id = "t_" + Date.now();
    const newTask: ProjectTaskItem = {
      id,
      projectId,
      title: cleanTitle,
      status: cleanStatus,
      progress: 0,
      ownerId: user?.uid,
    };

    if (user) {
      try {
        const { db, fs } = await getFirestoreClient();
        await fs.setDoc(fs.doc(db, "projects", projectId, "tasks", id), {
          id,
          projectId,
          title: cleanTitle,
          status: cleanStatus,
          progress: 0,
          ownerId: user.uid,
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `projects/${projectId}/tasks/${id}`);
      }
    } else {
      setProjectTasks((prev) => [...prev, newTask]);
    }
  };

  const deleteProjectTask = async (projectId: string, taskId: string) => {
    if (user) {
      try {
        const { db, fs } = await getFirestoreClient();
        await fs.deleteDoc(fs.doc(db, "projects", projectId, "tasks", taskId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `projects/${projectId}/tasks/${taskId}`);
      }
    } else {
      setProjectTasks((prev) => prev.filter((t) => t.id !== taskId));
    }
  };

  const updateProjectTaskProgress = async (projectId: string, taskId: string, progress: number) => {
    const boundedProgress = Math.max(0, Math.min(100, Number(progress) || 0));
    if (user) {
      try {
        const { db, fs } = await getFirestoreClient();
        const taskRef = fs.doc(db, "projects", projectId, "tasks", taskId);
        await fs.setDoc(taskRef, { progress: boundedProgress }, { merge: true });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `projects/${projectId}/tasks/${taskId}`);
      }
    } else {
      setProjectTasks((prev) =>
        prev.map((t) => (t.id === taskId ? { ...t, progress: boundedProgress } : t))
      );
    }
  };

  const saveDesignToCloud = async (docToSave: DesignDocument): Promise<boolean> => {
    if (!user) return false;
    const safeId = sanitizeFirestoreId(docToSave.id);
    const boundedPages = (docToSave.pages || []).slice(0, 20).map((page, idx) => ({
      ...page,
      id: sanitizeFirestoreId(page.id || `page_${idx + 1}`),
      name: String(page.name || `Page ${idx + 1}`).trim().slice(0, 200) || `Page ${idx + 1}`,
      viewport: page.viewport === "mobile" || page.viewport === "tablet" ? page.viewport : ("desktop" as const),
    }));
    if (boundedPages.length === 0) return false;
    const safeActivePageId = sanitizeFirestoreId(docToSave.activePageId || boundedPages[0].id);

    const payload: Record<string, unknown> = {
      id: safeId,
      ownerId: user.uid,
      name: String(docToSave.name || "Untitled Design").trim().slice(0, 200) || "Untitled Design",
      updatedAt: String(docToSave.updatedAt || new Date().toISOString()).slice(0, 64),
      kit: String(docToSave.kit || "simple-ds").slice(0, 64),
      activePageId: safeActivePageId,
      variables: stripUndefinedDeep(docToSave.variables),
      pages: stripUndefinedDeep(boundedPages),
    };
    if (Array.isArray(docToSave.components)) {
      payload.components = stripUndefinedDeep(
        docToSave.components.slice(0, 50).map((comp, idx) => ({
          ...comp,
          id: sanitizeFirestoreId(comp.id || `comp_${idx + 1}`),
          name: String(comp.name || "Component").trim().slice(0, 200) || "Component",
          type: String(comp.type || "COMPONENT").slice(0, 32),
        }))
      );
    }
    const cleanProjectId = docToSave.projectId ? String(docToSave.projectId).trim().slice(0, 128) : "";
    if (cleanProjectId) {
      payload.projectId = cleanProjectId;
    }
    const cleanProjectName = docToSave.projectName ? String(docToSave.projectName).trim().slice(0, 200) : "";
    if (cleanProjectName) {
      payload.projectName = cleanProjectName;
    }
    if (docToSave.projectScanSummary) {
      payload.projectScanSummary = String(docToSave.projectScanSummary).slice(0, 1000);
    }
    if (docToSave.implementedPath) {
      payload.implementedPath = String(docToSave.implementedPath).slice(0, 300);
    }

    try {
      const { db, fs } = await getFirestoreClient();
      await fs.setDoc(fs.doc(db, "designs", safeId), payload);
      return true;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `designs/${safeId}`);
    }
  };

  const deleteDesignFromCloud = async (id: string): Promise<void> => {
    if (!user) return;
    const safeId = sanitizeFirestoreId(id);
    try {
      const { db, fs } = await getFirestoreClient();
      await fs.deleteDoc(fs.doc(db, "designs", safeId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `designs/${safeId}`);
    }
  };

  const saveModelPromptToCloud = async (entry: ModelSystemPromptEntry): Promise<boolean> => {
    if (!user) return false;
    const cleanModelId = String(entry.modelId || "").trim().slice(0, MAX_MODEL_ID_LENGTH);
    if (!cleanModelId) return false;
    const docId = toFirestorePromptDocId(cleanModelId);
    const payload: Record<string, unknown> = {
      id: docId,
      ownerId: user.uid,
      modelId: cleanModelId,
      systemPrompt: String(entry.systemPrompt ?? "").slice(0, MAX_SYSTEM_PROMPT_LENGTH),
      enabled: Boolean(entry.enabled),
      updatedAt: String(entry.updatedAt || new Date().toISOString()).slice(0, 64),
    };
    if (entry.provider) {
      payload.provider = String(entry.provider).trim().slice(0, MAX_PROVIDER_LENGTH);
    }
    if (entry.label) {
      payload.label = String(entry.label).trim().slice(0, MAX_PROMPT_LABEL_LENGTH);
    }
    try {
      const { db, fs } = await getFirestoreClient();
      await fs.setDoc(fs.doc(db, "modelPrompts", docId), payload);
      return true;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `modelPrompts/${docId}`);
    }
  };

  const deleteModelPromptFromCloud = async (modelId: string): Promise<void> => {
    if (!user) return;
    const docId = toFirestorePromptDocId(modelId);
    try {
      const { db, fs } = await getFirestoreClient();
      await fs.deleteDoc(fs.doc(db, "modelPrompts", docId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `modelPrompts/${docId}`);
    }
  };

  return {
    user,
    authReady,
    authBusy,
    projectsList,
    projectTasks,
    cloudDesigns,
    cloudModelPrompts,
    handleSignIn,
    handleSignOut,
    addProject,
    deleteProject,
    addProjectTask,
    deleteProjectTask,
    updateProjectTaskProgress,
    saveDesignToCloud,
    deleteDesignFromCloud,
    saveModelPromptToCloud,
    deleteModelPromptFromCloud,
  };
}
