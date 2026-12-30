const statusPill = document.querySelector("#status-pill");
const statusMessage = document.querySelector("#status-message");
const refreshButton = document.querySelector("#refresh");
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
refreshButton.addEventListener("click", refreshStatus);
refreshStatus();
if ("serviceWorker" in navigator) window.addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {}));
