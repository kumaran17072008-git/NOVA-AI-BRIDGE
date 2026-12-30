const statusPill = document.querySelector("#status-pill");
const statusMessage = document.querySelector("#status-message");
const refreshButton = document.querySelector("#refresh");
const authPanel = document.querySelector("#auth-panel");
const authError = document.querySelector("#auth-error");
const workspace = document.querySelector("#workspace");
const signInHost = document.querySelector("#sign-in");
const userButtonHost = document.querySelector("#user-button");
const taskForm = document.querySelector("#task-form");
const taskInput = document.querySelector("#task-input");
const taskCount = document.querySelector("#task-count");
const taskSubmit = document.querySelector("#task-submit");
const providerSelect = document.querySelector("#provider-select");
const memoryContextToggle = document.querySelector("#memory-context-toggle");
const resultMeta = document.querySelector("#result-meta");
const taskStatus = document.querySelector("#task-status");
const taskResult = document.querySelector("#task-result");
const taskId = document.querySelector("#task-id");
const resultText = document.querySelector("#result-text");
const memoryForm = document.querySelector("#memory-form");
const memoryInput = document.querySelector("#memory-input");
const memoryList = document.querySelector("#memory-list");
const historyList = document.querySelector("#history-list");
const clearLocalButton = document.querySelector("#clear-local");

let currentUserId = null;
let mountedSignIn = false;
let mountedUserButton = false;
let clerkInstance = null;
let localData = { memories: [], history: [] };

async function refreshStatus() {
  refreshButton.disabled = true;
  refreshButton.textContent = "Checking…";
  statusPill.className = "pill pending";
  statusPill.textContent = "Checking";
  statusMessage.textContent = "Checking the NOVA server…";
  try {
    const response = await fetch("/health", { headers: { Accept: "application/json" }, cache: "no-store" });
    if (!response.ok) throw new Error("Server returned " + response.status);
    const data = await response.json();
    statusPill.className = "pill online";
    statusPill.textContent = "Online";
    statusMessage.textContent = data.status || "NOVA server is responding.";
  } catch {
    statusPill.className = "pill offline";
    statusPill.textContent = "Unavailable";
    statusMessage.textContent = "Could not reach the NOVA server. Check its deployment and try again.";
  } finally {
    refreshButton.disabled = false;
    refreshButton.textContent = "Refresh status";
  }
}

function storageKey() {
  return `nova:local:v1:${currentUserId}`;
}

function loadLocalData() {
  localData = { memories: [], history: [] };
  try {
    const raw = localStorage.getItem(storageKey());
    if (raw) {
      const parsed = JSON.parse(raw);
      localData.memories = Array.isArray(parsed.memories) ? parsed.memories.slice(0, 50) : [];
      localData.history = Array.isArray(parsed.history) ? parsed.history.slice(0, 20) : [];
    }
  } catch {
    taskStatus.textContent = "Local storage is unavailable in this browser.";
  }
  renderMemories();
  renderHistory();
}

function saveLocalData() {
  try {
    localStorage.setItem(storageKey(), JSON.stringify(localData));
    return true;
  } catch {
    taskStatus.textContent = "Could not save local data. Check your browser storage settings.";
    return false;
  }
}

function renderMemories() {
  memoryList.replaceChildren();
  if (!localData.memories.length) {
    const empty = document.createElement("li");
    empty.className = "empty-state";
    empty.textContent = "No saved notes yet.";
    memoryList.append(empty);
    return;
  }
  for (const item of localData.memories) {
    const li = document.createElement("li");
    const note = document.createElement("span");
    note.textContent = item.text;
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "small-button";
    remove.textContent = "Delete";
    remove.setAttribute("aria-label", "Delete saved note");
    remove.addEventListener("click", () => {
      localData.memories = localData.memories.filter(entry => entry.id !== item.id);
      saveLocalData();
      renderMemories();
    });
    li.append(note, remove);
    memoryList.append(li);
  }
}

function renderHistory() {
  historyList.replaceChildren();
  if (!localData.history.length) {
    const empty = document.createElement("li");
    empty.className = "empty-state";
    empty.textContent = "Your completed tasks will appear here.";
    historyList.append(empty);
    return;
  }
  for (const item of [...localData.history].reverse()) {
    const li = document.createElement("li");
    const details = document.createElement("div");
    const title = document.createElement("b");
    title.textContent = item.task.length > 90 ? item.task.slice(0, 90) + "…" : item.task;
    const date = document.createElement("small");
    date.textContent = new Date(item.createdAt).toLocaleString();
    const view = document.createElement("button");
    view.type = "button";
    view.className = "small-button";
    view.textContent = "View";
    view.addEventListener("click", () => {
      taskId.textContent = item.id;
      resultMeta.textContent = item.provider ? `Handled by ${item.provider}${item.reviewed ? " · reviewed" : ""}` : "Saved result";
      resultText.textContent = item.result;
      taskResult.hidden = false;
      taskResult.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
    details.append(title, date);
    li.append(details, view);
    historyList.append(li);
  }
}

function showAuthState(user) {
  const signedIn = Boolean(user);
  authPanel.hidden = signedIn;
  workspace.hidden = !signedIn;
  if (!signedIn) {
    currentUserId = null;
    localData = { memories: [], history: [] };
    mountedUserButton = false;
    return;
  }
  if (currentUserId !== user.id) {
    currentUserId = user.id;
    mountedUserButton = false;
    loadLocalData();
  }
  if (!mountedUserButton && window.Clerk) {
    userButtonHost.replaceChildren();
    window.Clerk.mountUserButton(userButtonHost);
    mountedUserButton = true;
  }
}

function loadScript(src, attributes = {}) {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = src;
    script.async = false;
    script.crossOrigin = "anonymous";
    for (const [key, value] of Object.entries(attributes)) script.setAttribute(key, value);
    script.onload = resolve;
    script.onerror = () => reject(new Error("Could not load secure sign-in service."));
    document.head.append(script);
  });
}

async function initialiseAuth() {
  try {
    const response = await fetch("/api/config", { cache: "no-store" });
    if (!response.ok) throw new Error("NOVA authentication settings are unavailable.");
    const { clerkPublishableKey, providers = [] } = await response.json();
    providerSelect.replaceChildren(new Option("NOVA Auto — choose the best available AI", "auto"));
    for (const provider of providers) providerSelect.add(new Option(provider.label, provider.id));
    if (!clerkPublishableKey || !clerkPublishableKey.startsWith("pk_")) {
      throw new Error("The Clerk publishable key is not configured on the server.");
    }
    const encodedDomain = clerkPublishableKey.split("_")[2];
    if (!encodedDomain) throw new Error("The Clerk publishable key is invalid.");
    const domain = atob(encodedDomain.replace(/-/g, "+").replace(/_/g, "/")).replace(/\$$/, "");
    await loadScript(`https://${domain}/npm/@clerk/ui@1/dist/ui.browser.js`);
    await loadScript(`https://${domain}/npm/@clerk/clerk-js@6/dist/clerk.browser.js`, {
      "data-clerk-publishable-key": clerkPublishableKey
    });
    if (!window.Clerk) throw new Error("Secure sign-in did not initialise.");
    await window.Clerk.load({ ui: { ClerkUI: window.__internal_ClerkUICtor } });
    clerkInstance = window.Clerk;
    clerkInstance.addListener(({ user }) => showAuthState(user));
    showAuthState(clerkInstance.user);
    if (!clerkInstance.isSignedIn && !mountedSignIn) {
      signInHost.replaceChildren();
      clerkInstance.mountSignIn(signInHost);
      mountedSignIn = true;
    }
  } catch (error) {
    authError.hidden = false;
    authError.textContent = error.message || "Could not initialise secure sign-in. Please refresh.";
  }
}

taskInput.addEventListener("input", () => {
  taskCount.textContent = `${taskInput.value.length.toLocaleString()} / 12,000`;
});

taskForm.addEventListener("submit", async event => {
  event.preventDefault();
  const task = taskInput.value.trim();
  if (!task || !clerkInstance?.session) return;
  taskSubmit.disabled = true;
  taskSubmit.textContent = "Working…";
  taskStatus.textContent = "NOVA is selecting an available AI provider…";
  taskResult.hidden = true;
  try {
    const token = await clerkInstance.session.getToken();
    if (!token) throw new Error("Your session expired. Please sign in again.");
    const response = await fetch("/api/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ task, provider: providerSelect.value, memoryContext: memoryContextToggle.checked ? localData.memories.map(item => item.text).join("\\n").slice(0, 6000) : "" })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Task could not be completed.");
    taskId.textContent = data.taskId;
    resultText.textContent = data.result;
    resultMeta.textContent = `Handled by ${data.provider}${data.reviewed ? ` · reviewed by ${data.reviewer}` : " · single-provider mode"}`;
    taskResult.hidden = false;
    taskStatus.textContent = data.reviewed ? "Task completed and independently reviewed." : "Task completed."; 
    localData.history.push({ id: data.taskId, task, result: data.result, provider: data.provider, reviewed: data.reviewed, createdAt: data.createdAt });
    localData.history = localData.history.slice(-20);
    saveLocalData();
    renderHistory();
  } catch (error) {
    taskStatus.textContent = error.message || "Something went wrong. Please retry.";
  } finally {
    taskSubmit.disabled = false;
    taskSubmit.textContent = "Send task to NOVA";
  }
});

memoryForm.addEventListener("submit", event => {
  event.preventDefault();
  const value = memoryInput.value.trim();
  if (!value || !currentUserId) return;
  localData.memories.push({ id: crypto.randomUUID(), text: value, createdAt: new Date().toISOString() });
  localData.memories = localData.memories.slice(-50);
  if (saveLocalData()) memoryInput.value = "";
  renderMemories();
});

clearLocalButton.addEventListener("click", () => {
  if (!currentUserId || !window.confirm("Delete all NOVA notes and task history saved in this browser for this account?")) return;
  localStorage.removeItem(storageKey());
  localData = { memories: [], history: [] };
  renderMemories();
  renderHistory();
  taskResult.hidden = true;
  taskStatus.textContent = "This device's NOVA notes and task history have been cleared.";
});

refreshButton.addEventListener("click", refreshStatus);
refreshStatus();
initialiseAuth();
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {}));
}
