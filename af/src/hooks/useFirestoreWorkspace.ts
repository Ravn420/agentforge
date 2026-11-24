import { useState, useEffect } from "react";
import { initializeApp } from "firebase/app";
import { getAuth, onAuthStateChanged, signInWithPopup, GoogleAuthProvider, User, signOut } from "firebase/auth";
import firebaseConfig from "../../../firebase-applet-config.json";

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

  return {
    user,
    authReady,
    authBusy,
    projectsList,
    projectTasks,
    handleSignIn,
    handleSignOut,
    addProject,
    deleteProject,
    addProjectTask,
    updateProjectTaskProgress,
  };
}
