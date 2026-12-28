/*
  ADN66 Push — admin refonte une page
  Admin prioritaire, mot de passe mémorisé localStorage, stats auto-refresh,
  historique prêt pour route Worker /admin/push/history.
*/
const cfg = window.ADN_PUSH_CONFIG || {};

const ADMIN_KEY_STORAGE = "adn66_admin_key";
const DEFAULT_ADMIN_KEY = "0000";
// Catalogue unique provenant du bucket R2 partagé avec Facebook.
const PENDING_DISPATCH_KEY = "adn66_pending_dispatch_v1";
const $ = (id) => document.getElementById(id);

const adminStatus = $("adminStatus");
const statTotal = $("statTotal");
const statApero = $("statApero");
const statCatalan = $("statCatalan");
const statX = $("statX");
const statsUpdatedAt = $("statsUpdatedAt");
const historyList = $("historyList");
const historyStatus = $("historyStatus");
const imageSelect = $("imageGallerySelect");
const imageUrl = $("imageUrl");
const imagePreview = $("imagePreview");
const imagePreviewBox = $("imagePreviewBox");
const imageStatus = $("imageGalleryStatus");
const scheduleEnabled = $("scheduleEnabled");
const scheduleSlots = $("scheduleSlots");
const scheduleStateText = $("scheduleStateText");

let imageCatalog = [];
let statsTimer = null;
let historyTimer = null;

function setStatus(message, type = "") {
  if (!adminStatus) return;
  adminStatus.textContent = message;
  adminStatus.className = "status" + (type ? " " + type : "");
}

function setMiniStatus(el, message, type = "") {
  if (!el) return;
  el.textContent = message;
  el.dataset.type = type;
}

function isWorkerReady() {
  return cfg.WORKER_BASE_URL && !String(cfg.WORKER_BASE_URL).includes("VOTRE-WORKER");
}

function getAdminKey() {
  if (typeof window.adnAdminGateGetKey === "function") {
    const fromGate = window.adnAdminGateGetKey();
    if (fromGate) return fromGate;
  }
  try { return localStorage.getItem(ADMIN_KEY_STORAGE) || DEFAULT_ADMIN_KEY; } catch { return DEFAULT_ADMIN_KEY; }
}

function requireKey() {
  const key = getAdminKey().trim();
  if (!key) throw new Error("Mot de passe admin non mémorisé. Rechargez la page et reconnectez-vous.");
  return key;
}

function headers(json = false) {
  const h = { "X-Admin-Key": requireKey() };
  if (json) h["Content-Type"] = "application/json";
  return h;
}

function targetLabel(value) {
  return cfg.TARGETS?.[value]?.label || cfg.BRANDS?.[value]?.label || value || "Tous";
}

function formatDateTime(value) {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return new Intl.DateTimeFormat("fr-FR", {
    weekday: "long", day: "2-digit", month: "2-digit", year: "numeric",
    hour: "2-digit", minute: "2-digit", second: "2-digit"
  }).format(d);
}

function endpointShort(endpoint) {
  const raw = String(endpoint || "");
  if (!raw) return "—";
  return raw.length > 28 ? raw.slice(0, 16) + "…" + raw.slice(-8) : raw;
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#039;"
  }[char]));
}

function actionLabel(value) {
  const action = String(value || "").toLowerCase();
  if (action === "subscribe") return "Nouvel abonnement";
  if (action === "unsubscribe") return "Désabonnement";
  if (action === "target_change") return "Changement de cible";
  return "Événement";
}

function cleanDeviceLabel(row) {
  const provided = row.device_label || row.deviceLabel || row.device || "";
  if (provided && !String(provided).startsWith("Mozilla/")) return String(provided);

  const ua = String(row.user_agent || row.userAgent || "").toLowerCase();
  let os = "Appareil inconnu";
  if (ua.includes("android")) os = "Téléphone Android";
  else if (ua.includes("iphone")) os = "iPhone";
  else if (ua.includes("ipad")) os = "iPad";
  else if (ua.includes("windows")) os = "PC Windows";
  else if (ua.includes("mac os")) os = "Mac";
  else if (ua.includes("linux")) os = "Appareil Linux";

  let browser = "Navigateur";
  if (ua.includes("edg/")) browser = "Edge";
  else if (ua.includes("opr/") || ua.includes("opera")) browser = "Opera";
  else if (ua.includes("firefox/")) browser = "Firefox";
  else if (ua.includes("chrome/") || ua.includes("crios/")) browser = "Chrome";
  else if (ua.includes("safari/")) browser = "Safari";

  return `${os} — ${browser}`;
}

async function loadStats({ silent = false } = {}) {
  if (!isWorkerReady()) {
    if (!silent) setStatus("Worker Cloudflare non configuré.", "warn");
    return;
  }

  try {
    const res = await fetch(`${cfg.WORKER_BASE_URL}/admin/push/stats`, {
      cache: "no-store",
      headers: headers(false)
    });
    if (!res.ok) throw new Error("HTTP " + res.status);
    const data = await res.json();

    if (statTotal) statTotal.textContent = data.total ?? 0;
    if (statApero) statApero.textContent = data.targets?.apero ?? 0;
    if (statCatalan) statCatalan.textContent = data.targets?.catalan ?? 0;
    if (statX) statX.textContent = data.targets?.x ?? 0;
    if (statsUpdatedAt) statsUpdatedAt.textContent = "MAJ " + new Intl.DateTimeFormat("fr-FR", {hour:"2-digit", minute:"2-digit", second:"2-digit"}).format(new Date());
    if (!silent) setStatus("Statistiques à jour.", "success");
  } catch (err) {
    if (!silent) setStatus("Stats indisponibles : " + err.message, "error");
  }
}

async function loadHistory({ silent = false } = {}) {
  if (!historyList || !isWorkerReady()) return;

  try {
    const res = await fetch(`${cfg.WORKER_BASE_URL}/admin/push/history?limit=50`, {
      cache: "no-store",
      headers: headers(false)
    });
    if (!res.ok) {
      if (res.status === 404) throw new Error("Route /admin/push/history à ajouter au Worker.");
      throw new Error("HTTP " + res.status);
    }
    const data = await res.json();
    const rows = data.history || data.items || data.rows || [];

    historyList.innerHTML = "";
    if (!rows.length) {
      historyList.innerHTML = `<div class="empty-box">Aucun historique pour le moment.</div>`;
    } else {
      for (const row of rows) {
        const action = row.action_label || row.actionLabel || actionLabel(row.action || row.event);
        const target = row.target_label || row.targetLabel || targetLabel(row.target);
        const created = formatDateTime(row.created_at || row.createdAt || row.date);
        const device = cleanDeviceLabel(row);
        const item = document.createElement("article");
        item.className = "history-item";
        item.innerHTML = `
          <div>
            <strong>${escapeHtml(created)}</strong>
            <span>${escapeHtml(action)} — ${escapeHtml(target)} — ${escapeHtml(device)}</span>
          </div>
        `;
        historyList.appendChild(item);
      }
    }
    setMiniStatus(historyStatus, "Historique à jour.", "success");
  } catch (err) {
    if (!silent) setMiniStatus(historyStatus, err.message, "warn");
  }
}

function renderImageOptions() {
  if (!imageSelect) return;

  const previous = imageSelect.value || "";
  imageSelect.innerHTML = `<option value="">Aucune image</option>`;

  for (const img of imageCatalog) {
    const opt = document.createElement("option");
    opt.value = img.url;
    opt.textContent = img.name;
    imageSelect.appendChild(opt);
  }

  if (previous && imageCatalog.some(img => img.url === previous)) {
    imageSelect.value = previous;
  }

  updateImagePreview();
}

async function loadImages(force = false) {
  if (!imageSelect || (!force && imageCatalog.length) || !isWorkerReady()) return;
  setMiniStatus(imageStatus, "Chargement de la bibliothèque R2…", "warn");
  try {
    const response = await fetch(`${cfg.WORKER_BASE_URL}/admin/push/images`, {
      cache:"no-store", headers:headers(false)
    });
    if(!response.ok) throw new Error("HTTP "+response.status);
    const data=await response.json();
    if(data.source!=="R2" || !Array.isArray(data.images)) throw new Error("Catalogue R2 non disponible.");
    imageCatalog=data.images.filter(img=>img && typeof img.name==="string" && typeof img.url==="string" && img.url.startsWith("https://"));
    renderImageOptions();
    setMiniStatus(imageStatus,`${imageCatalog.length} image(s) disponible(s) — Cloudflare R2`,imageCatalog.length?"success":"warn");
  } catch(error) {
    // Conserver une galerie déjà chargée en cas de panne momentanée, jamais les anciennes images GitHub.
    setMiniStatus(imageStatus,"Bibliothèque R2 indisponible : "+error.message,"error");
  }
}

function updateImagePreview() {
  const url = imageSelect?.value || "";
  if (imageUrl) imageUrl.value = url;
  if (!imagePreviewBox || !imagePreview) return;
  if (!url) {
    imagePreviewBox.hidden = true;
    imagePreview.removeAttribute("src");
    return;
  }
  imagePreview.src = url;
  imagePreviewBox.hidden = false;
}

function getBrand(key) {
  return cfg.BRANDS?.[key] || cfg.BRANDS?.apero || {};
}

function cleanUrl(url) {
  const raw = String(url || "").trim();
  if (!raw) return "";
  const u = new URL(raw, window.location.href);
  if (u.protocol !== "https:") throw new Error("URL image invalide : HTTPS obligatoire.");
  return u.toString();
}

let dispatchPolling = null;
let sendInFlight = false;
let dispatchBusy = false;
let pendingRequest = null;
try { pendingRequest=JSON.parse(sessionStorage.getItem(PENDING_DISPATCH_KEY)||"null"); } catch {}
function setPendingRequest(value) {
  pendingRequest=value;
  try { if(value) sessionStorage.setItem(PENDING_DISPATCH_KEY,JSON.stringify(value)); else sessionStorage.removeItem(PENDING_DISPATCH_KEY); } catch {}
}
function syncSendButton() {
  const button=$("sendForm")?.querySelector('button[type="submit"]');
  if(button) { button.disabled=sendInFlight||dispatchBusy; button.textContent=sendInFlight?"Demande en cours…":dispatchBusy?"Diffusion en cours / sécurité":"Envoyer maintenant"; }
}
function renderDispatch(data) {
  const status=$("dispatchStatus");
  if(!data || data.status==="none") { dispatchBusy=false; syncSendButton(); return; }
  const done=["completed","partial","error"].includes(data.status);
  const remaining=Math.max(0,Number(data.cooldown_until||0)-Date.now());
  dispatchBusy=!done || (data.active && remaining>0);
  syncSendButton();
  if(pendingRequest?.id===data.dispatch_id) setPendingRequest(null);
  if(!status) return;
  const total=Number(data.total_count||0);
  const processed=Number(data.sent_count||0)+Number(data.failed_count||0)+Number(data.uncertain_count||0)+Number(data.skipped_count||0);
  const progress=$("dispatchProgress");
  if(progress) { progress.max=Math.max(1,total); progress.value=processed; progress.hidden=false; }
  const line=`${processed}/${total} traités — Acceptés : ${data.sent_count||0} · Échecs : ${data.failed_count||0} · Incertains : ${data.uncertain_count||0} · Non envoyés : ${data.skipped_count||0}`;
  if(data.status==="error") setMiniStatus(status,"Diffusion interrompue. "+line,"error");
  else if(done) setMiniStatus(status,(data.status==="partial"?"Diffusion partielle. ":"Diffusion terminée. ")+line+(remaining>0?` · Nouvelle diffusion possible dans ${Math.ceil(remaining/1000)} s.`:""),data.status==="partial"?"warn":"success");
  else setMiniStatus(status,"Diffusion en cours — "+line,"warn");
}
async function loadDispatchStatus(id="") {
  if(!isWorkerReady()) return;
  try {
    const res=await fetch(`${cfg.WORKER_BASE_URL}/admin/push/dispatch${id?"?id="+encodeURIComponent(id):""}`,{cache:"no-store",headers:headers(false)});
    if(!res.ok) throw new Error("HTTP "+res.status);
    renderDispatch(await res.json());
  } catch(error) {
    setMiniStatus($("dispatchStatus"),"Suivi momentanément indisponible. Ne relancez pas si une diffusion a été acceptée.","warn");
  }
}
function startDispatchPolling() {
  clearInterval(dispatchPolling);
  loadDispatchStatus();
  dispatchPolling=setInterval(()=>loadDispatchStatus(),5000);
}

async function sendNotification(e) {
  e.preventDefault();
  if(sendInFlight || dispatchBusy) return;
  sendInFlight=true; syncSendButton();
  try {
    const target = $("target")?.value || "all";
    const brandKey = $("brandChoice")?.value || "apero";
    const iconKey = $("iconChoice")?.value === "auto" ? brandKey : ($("iconChoice")?.value || brandKey);
    const brand = getBrand(brandKey);
    const iconBrand = getBrand(iconKey);
    const title = $("title")?.value.trim() || "";
    const body = $("body")?.value.trim() || "";
    const img = cleanUrl($("imageUrl")?.value || "");

    if (!title || !body) throw new Error("Titre et message obligatoires.");
    if (!isWorkerReady()) throw new Error("Worker Cloudflare non configuré.");

    const payload = {
      target, title, body,
      url: brand.siteUrl || "https://aperos.net/",
      site_url: brand.siteUrl || "https://aperos.net/",
      install_url: brand.playstoreUrl || "https://play.google.com/store/apps/details?id=fr.aperos.nuit66",
      playstore_url: brand.playstoreUrl || "https://play.google.com/store/apps/details?id=fr.aperos.nuit66",
      icon_url: iconBrand.iconUrl || brand.iconUrl || "",
      badge_url: iconBrand.badgeUrl || brand.badgeUrl || "",
      image_url: img,
      tag: "adn66-alerte",
      renotify: true,
      require_interaction: true,
      silent: false,
      vibrate: [500, 150, 500, 150, 800]
    };

    const signature=JSON.stringify(payload);
    if(pendingRequest && pendingRequest.signature!==signature) {
      // Ne pas substituer un autre message tant que l'état de la demande précédente est inconnu.
      const res=await fetch(`${cfg.WORKER_BASE_URL}/admin/push/dispatch?id=${encodeURIComponent(pendingRequest.id)}`,{cache:"no-store",headers:headers(false)});
      if(!res.ok) throw new Error("Vérifiez d'abord la diffusion précédente.");
      const previous=await res.json();
      if(previous.status!=="none") {renderDispatch(previous); if(dispatchBusy) throw new Error("Une diffusion est déjà en cours.");}
      else setPendingRequest(null);
    }
    const requestId=pendingRequest?.signature===signature ? pendingRequest.id : crypto.randomUUID();
    setPendingRequest({id:requestId,signature});
    payload.request_id=requestId;
    setStatus("Mise en file d’attente…", "warn");
    const res = await fetch(`${cfg.WORKER_BASE_URL}/admin/push/send`, {
      method: "POST",
      headers: headers(true),
      body: JSON.stringify(payload)
    });
    const result=await res.json().catch(()=>({}));
    if(!res.ok) {
      if([400,401,409].includes(res.status)) setPendingRequest(null);
      throw new Error(result.error||("HTTP "+res.status));
    }
    if(!result.dispatch_id) throw new Error("Worker incompatible : vérifier le déploiement avant de relancer.");
    setPendingRequest(null);
    renderDispatch(result);
    setStatus("Diffusion enregistrée. Consultez le suivi des destinataires.","success");
    await Promise.allSettled([loadStats({ silent: true }), loadHistory({ silent: true })]);
  } catch (err) {
    setStatus("Erreur envoi : " + err.message, "error");
    await loadDispatchStatus();
  } finally { sendInFlight=false; syncSendButton(); }
}

const DAYS = [
  ["1", "Lun"], ["2", "Mar"], ["3", "Mer"], ["4", "Jeu"],
  ["5", "Ven"], ["6", "Sam"], ["0", "Dim"]
];

function normalizeSlotDays(slot) {
  if (Array.isArray(slot?.days)) {
    return slot.days.map(String);
  }
  if (slot?.day !== undefined && slot?.day !== null) {
    return [String(slot.day)];
  }
  return ["1"];
}

function createSlot(slot = { days: ["1"], time: "19:30" }) {
  if (!scheduleSlots) return;

  const selectedDays = normalizeSlotDays(slot);
  const row = document.createElement("div");
  row.className = "slot-row";

  row.innerHTML = `
    <div class="day-picker" role="group" aria-label="Jours programmés">
      ${DAYS.map(([value, label]) => `
        <label class="day-chip">
          <input type="checkbox" class="slot-day" value="${value}" ${selectedDays.includes(value) ? "checked" : ""}>
          <span>${label}</span>
        </label>
      `).join("")}
    </div>
    <input class="slot-time" type="time" value="${slot.time || "19:30"}" aria-label="Heure programmée">
    <button class="secondary-btn danger-mini" type="button">Supprimer</button>
  `;

  row.querySelector("button").addEventListener("click", () => row.remove());
  scheduleSlots.appendChild(row);
}

function getSlots() {
  const rows = [...document.querySelectorAll(".slot-row")];
  const slots = [];

  for (const row of rows) {
    const time = row.querySelector(".slot-time")?.value || "19:30";
    const days = [...row.querySelectorAll(".slot-day:checked")].map(input => Number(input.value));

    for (const day of days) {
      if (Number.isInteger(day) && day >= 0 && day <= 6 && /^\d{2}:\d{2}$/.test(time)) {
        slots.push({ day, time });
      }
    }
  }

  return slots;
}

function updateScheduleText() {
  if (!scheduleStateText) return;
  scheduleStateText.textContent = scheduleEnabled?.checked ? "Programmation activée" : "Programmation désactivée";
}

async function loadSchedule() {
  if (!isWorkerReady()) return;
  try {
    const res = await fetch(`${cfg.WORKER_BASE_URL}/admin/push/schedule-settings`, { cache: "no-store", headers: headers(false) });
    if (!res.ok) return;
    const data = await res.json();
    const settings = data.settings || data || {};
    if (scheduleEnabled) scheduleEnabled.checked = Boolean(settings.enabled);
    if (scheduleSlots) scheduleSlots.innerHTML = "";
    const slots = settings.slots?.length ? settings.slots : [{ days:["1","4","6"], time:"19:30" }];
    slots.forEach(createSlot);
    updateScheduleText();
  } catch {}
}

async function saveSchedule(e) {
  e.preventDefault();
  try {
    const payload = { enabled: Boolean(scheduleEnabled?.checked), mode: "weekly_rotation", rotation: true, slots: getSlots() };
    if (payload.enabled && !payload.slots.length) throw new Error("Ajoutez au moins un jour et une heure.");
    const res = await fetch(`${cfg.WORKER_BASE_URL}/admin/push/schedule-settings`, {
      method: "POST", headers: headers(true), body: JSON.stringify(payload)
    });
    if (!res.ok) throw new Error(await res.text() || "HTTP " + res.status);
    setStatus(payload.enabled ? "Programmation enregistrée." : "Programmation désactivée.", "success");
    await loadSchedule();
  } catch (err) {
    setStatus("Erreur programmation : " + err.message, "error");
  }
}

function startAutoRefresh() {
  clearInterval(statsTimer);
  clearInterval(historyTimer);
  statsTimer = setInterval(() => loadStats({ silent: true }), 4000);
  historyTimer = setInterval(() => loadHistory({ silent: true }), 8000);
}

function bindTabs() {
  const buttons = document.querySelectorAll("[data-admin-tab]");
  const panels = document.querySelectorAll("[data-admin-panel]");
  function open(name) {
    buttons.forEach(b => b.classList.toggle("active", b.dataset.adminTab === name));
    panels.forEach(p => p.classList.toggle("active", p.dataset.adminPanel === name));
    if (name === "history") loadHistory();
  }
  buttons.forEach(b => b.addEventListener("click", () => open(b.dataset.adminTab)));
  open("dashboard");
}

function init() {
  bindTabs();
  $("refreshStatsBtn")?.addEventListener("click", () => loadStats());
  $("refreshHistoryBtn")?.addEventListener("click", () => loadHistory());
  $("sendForm")?.addEventListener("submit", sendNotification);
  $("scheduleForm")?.addEventListener("submit", saveSchedule);
  $("addScheduleSlot")?.addEventListener("click", () => createSlot({ days: [], time: "19:30" }));
  scheduleEnabled?.addEventListener("change", updateScheduleText);
  imageSelect?.addEventListener("change", updateImagePreview);
  $("refreshImageGallery")?.addEventListener("click", () => loadImages(true));
  $("logoutAdminBtn")?.addEventListener("click", () => window.adnAdminGateLock?.());
  window.addEventListener("adn66-push-subscription-changed", () => Promise.allSettled([loadStats(), loadHistory({ silent: true })]));
  window.addEventListener("adn66-admin-unlocked", () => { startDispatchPolling(); return Promise.allSettled([loadStats(), loadSchedule(), loadImages(true), loadHistory({ silent: true })]); });

  if (!scheduleSlots?.children.length) createSlot({ days:["1","4","6"], time:"19:30" });
  updateScheduleText();
  loadImages(false);
  setTimeout(() => Promise.allSettled([loadStats({ silent: true }), loadSchedule(), loadHistory({ silent: true })]), 250);
  startAutoRefresh();
  startDispatchPolling();
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
else init();
