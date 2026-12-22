document.addEventListener("DOMContentLoaded", async () => {
  const SUPABASE_URL = "https://yolnyhkiqmbjqgfegemg.supabase.co";
  const SUPABASE_KEY = "sb_publishable_59lPsNJYkErSqo7ot1v7ew_QKRmmhL4";
  const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

  const WORKER_PROXY_URL = "https://shy-field-9c2c.rmsberasia.workers.dev";
  const CF_MODEL = "@cf/black-forest-labs/flux-1-schnell";

  const STORAGE_ACCOUNT_ID = "wallpaperai_cf_account_id";
  const STORAGE_API_TOKEN = "wallpaperai_cf_api_token";
  const STORAGE_FAVS = "wallpaperai_favs";
  const SESSION_CHAT_KEY = "wallpaperai_session_chat_images";

  const appShell = document.getElementById("appShell");
  const splashScreen = document.getElementById("splashScreen");
  const splashBarFill = document.getElementById("splashBarFill");
  const topBar = document.getElementById("topBar");
  const gridWrap = document.getElementById("gridWrap");
  const grid = document.getElementById("wallpaperGrid");
  const emptyMsg = document.getElementById("emptyMsg");
  const pageTitle = document.getElementById("pageTitle");
  const wallpaperSearchInput = document.getElementById("wallpaperSearchInput");
  const clearSearchBtn = document.getElementById("clearSearchBtn");
  const pills = document.querySelectorAll(".pill");
  const navItems = document.querySelectorAll(".nav-item");

  const openSettingsBtn = document.getElementById("openSettingsBtn");
  const settingsModal = document.getElementById("settingsModal");
  const closeSettingsBtn = document.getElementById("closeSettingsBtn");
  const modalConnBadge = document.getElementById("modalConnBadge");
  const cfAccountIdInput = document.getElementById("cfAccountIdInput");
  const cfApiTokenInput = document.getElementById("cfApiTokenInput");
  const toggleTokenBtn = document.getElementById("toggleTokenBtn");
  const saveApiBtn = document.getElementById("saveApiBtn");
  const updateApiBtn = document.getElementById("updateApiBtn");
  const clearApiBtn = document.getElementById("clearApiBtn");
  const settingsMsg = document.getElementById("settingsMsg");

  const aiChatWorkspace = document.getElementById("aiChatWorkspace");
  const aiStyleSelect = document.getElementById("aiStyleSelect");
  const aiRatioSelect = document.getElementById("aiRatioSelect");
  const chatMessages = document.getElementById("chatMessages");
  const aiPromptInput = document.getElementById("aiPromptInput");
  const sendPromptBtn = document.getElementById("sendPromptBtn");

  const previewModal = document.getElementById("previewModal");
  const closeModalBtn = document.getElementById("closeModalBtn");
  const modalImg = document.getElementById("modalImg");
  const targetBtns = document.querySelectorAll(".target-btn");
  const openSetSheetBtn = document.getElementById("openSetSheetBtn");
  const setSheet = document.getElementById("setSheet");
  const sheetCancel = document.getElementById("sheetCancel");
  const modalFavBtn = document.getElementById("modalFavBtn");
  const modalDownloadBtn = document.getElementById("modalDownloadBtn");
  const modalToast = document.getElementById("modalToast");

  let wallpapers = [];
  let favorites = JSON.parse(localStorage.getItem(STORAGE_FAVS) || "[]");
  let activeCat = "EXPLORE";
  let searchQuery = "";
  let activeNav = "home";
  let wallpaperTarget = "Both";
  let selectedWp = null;
  let isGenerating = false;
  let toastTimer = null;
  let isHandlingBack = false;
  const cardCache = new Map();
  const generatedBlobUrls = new Set();

  // --- Session-Only Chat Persistence ---
  function saveChatImageToSession(dataUrl, category) {
    try {
      const list = JSON.parse(sessionStorage.getItem(SESSION_CHAT_KEY) || "[]");
      list.push({ image_url: dataUrl, category });
      sessionStorage.setItem(SESSION_CHAT_KEY, JSON.stringify(list));
    } catch (_) {}
  }

  function restoreSessionChatImages() {
    try {
      const list = JSON.parse(sessionStorage.getItem(SESSION_CHAT_KEY) || "[]");
      if (!Array.isArray(list)) return;
      list.forEach((item) => {
        if (item && item.image_url) {
          appendCleanImage(item.image_url, item.category || "AI", false);
        }
      });
    } catch (_) {}
  }

  function blobUrlToDataUrl(url) {
    return new Promise((resolve) => {
      if (url.startsWith("data:")) {
        resolve(url);
        return;
      }
      fetch(url)
        .then((res) => res.blob())
        .then((blob) => {
          const reader = new FileReader();
          reader.onloadend = () => resolve(reader.result || url);
          reader.onerror = () => resolve(url);
          reader.readAsDataURL(blob);
        })
        .catch(() => resolve(url));
    });
  }

  // --- Android Native Wallpaper Bridge Contract ---
  window.onWallpaperResult = function (ok) {
    showToast(ok ? "Wallpaper set" : "Could not set wallpaper");
  };

  function applyWallpaper(target) {
    const normalized = String(target || "both").toLowerCase();
    const imgUrl = selectedWp?.image_url || modalImg.src || "";
    const bridge = window.AndroidWallpaper;
    if (bridge && typeof bridge.setWallpaper === "function") {
      showToast("Setting wallpaper...");
      bridge.setWallpaper(imgUrl, normalized);
    } else {
      showToast("This works only in the installed APK");
    }
  }

  function openSetSheet() {
    if (!setSheet) return;
    setSheet.classList.add("open");
    pushBackState("sheet");
  }

  function closeSetSheet(fromPopState = false) {
    if (!setSheet) return;
    setSheet.classList.remove("open");
    if (!fromPopState && history.state?.wallpaperai === "sheet") {
      try { history.back(); } catch (_) {}
    }
  }

  setSheet?.querySelectorAll("button[data-target]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.dataset.target;
      closeSetSheet(false);
      applyWallpaper(target);
    });
  });
  sheetCancel?.addEventListener("click", () => closeSetSheet(false));
  setSheet?.addEventListener("click", (e) => {
    if (e.target === setSheet) closeSetSheet(false);
  });
  openSetSheetBtn?.addEventListener("click", openSetSheet);

  // --- Phone Back Button Handling (Every Screen & Modal) ---
  function pushBackState(tag) {
    if (isHandlingBack) return;
    try {
      history.pushState({ wallpaperai: tag }, "");
    } catch (_) {}
  }

  window.addEventListener("popstate", () => {
    isHandlingBack = true;

    if (setSheet?.classList.contains("open")) {
      closeSetSheet(true);
    } else if (previewModal.classList.contains("open")) {
      closeModal(true);
    } else if (settingsModal.classList.contains("open")) {
      closeSettingsModal(true);
    } else if (activeNav !== "home") {
      activeNav = "home";
      gridWrap.scrollTop = 0;
      renderActiveView();
    } else if (searchQuery) {
      searchQuery = "";
      wallpaperSearchInput.value = "";
      syncSearchClearBtn();
      renderActiveView();
    } else if (activeCat !== "EXPLORE") {
      activeCat = "EXPLORE";
      gridWrap.scrollTop = 0;
      renderActiveView();
    }

    isHandlingBack = false;
  });

  function safeVibrate() {
    try {
      if (window.FreeApp && typeof window.FreeApp.vibrate === "function") {
        window.FreeApp.vibrate();
      } else if (navigator.vibrate) {
        navigator.vibrate(35);
      }
    } catch (_) {}
  }

  function showToast(text, duration = 2600) {
    if (!modalToast) return;
    modalToast.textContent = text;
    modalToast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => modalToast.classList.remove("show"), duration);
  }

  function syncSearchClearBtn() {
    if (!clearSearchBtn) return;
    clearSearchBtn.classList.toggle("show", Boolean(wallpaperSearchInput.value.trim()));
  }

  function syncTargetButtons() {
    targetBtns.forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.target === wallpaperTarget);
    });
  }

  function getSavedCredentials() {
    return {
      accountId: (localStorage.getItem(STORAGE_ACCOUNT_ID) || "").trim(),
      apiToken: (localStorage.getItem(STORAGE_API_TOKEN) || "").trim()
    };
  }

  function refreshSettingsBadge() {
    const { accountId, apiToken } = getSavedCredentials();
    const hasCreds = Boolean(accountId && apiToken);
    if (modalConnBadge) {
      modalConnBadge.textContent = hasCreds ? "Saved" : "Proxy";
      modalConnBadge.classList.toggle("connected", hasCreds);
    }
  }

  function openSettingsModal() {
    const { accountId, apiToken } = getSavedCredentials();
    cfAccountIdInput.value = accountId;
    cfApiTokenInput.value = apiToken;
    cfApiTokenInput.type = "password";
    toggleTokenBtn.textContent = "Show";
    settingsMsg.textContent = "";
    refreshSettingsBadge();
    settingsModal.classList.add("open");
    pushBackState("settings");
  }

  function closeSettingsModal(fromPopState = false) {
    settingsModal.classList.remove("open");
    if (!fromPopState && history.state?.wallpaperai === "settings") {
      try { history.back(); } catch (_) {}
    }
  }

  function persistCredentials(label) {
    localStorage.setItem(STORAGE_ACCOUNT_ID, cfAccountIdInput.value.trim());
    localStorage.setItem(STORAGE_API_TOKEN, cfApiTokenInput.value.trim());
    settingsMsg.textContent = label;
    refreshSettingsBadge();
  }

  function clearCredentials() {
    localStorage.removeItem(STORAGE_ACCOUNT_ID);
    localStorage.removeItem(STORAGE_API_TOKEN);
    cfAccountIdInput.value = "";
    cfApiTokenInput.value = "";
    settingsMsg.textContent = "Cleared";
    refreshSettingsBadge();
  }

  toggleTokenBtn.addEventListener("click", () => {
    const isHidden = cfApiTokenInput.type === "password";
    cfApiTokenInput.type = isHidden ? "text" : "password";
    toggleTokenBtn.textContent = isHidden ? "Hide" : "Show";
  });

  openSettingsBtn.addEventListener("click", openSettingsModal);
  closeSettingsBtn.addEventListener("click", () => closeSettingsModal(false));
  settingsModal.addEventListener("click", (e) => {
    if (e.target === settingsModal) closeSettingsModal(false);
  });
  saveApiBtn.addEventListener("click", () => persistCredentials("Saved"));
  updateApiBtn.addEventListener("click", () => persistCredentials("Updated"));
  clearApiBtn.addEventListener("click", clearCredentials);

  function formatTimer(seconds) {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }

  function appendTimedLoader() {
    const card = document.createElement("div");
    card.className = "gen-loader-card";
    card.innerHTML = `
      <div class="loader-orbit">
        <div class="loader-core"></div>
      </div>
      <div class="loader-timer">00:00</div>
    `;
    chatMessages.appendChild(card);
    chatMessages.scrollTop = chatMessages.scrollHeight;

    const timerEl = card.querySelector(".loader-timer");
    let elapsed = 0;
    const intervalId = setInterval(() => {
      elapsed += 1;
      if (timerEl) timerEl.textContent = formatTimer(elapsed);
    }, 1000);

    return {
      stop() {
        clearInterval(intervalId);
        card.remove();
      }
    };
  }

  function appendStatusDot(codeText) {
    const dot = document.createElement("div");
    dot.style.cssText =
      "padding:8px 14px;border-radius:999px;background:#2a1519;border:1px solid #f43f5e;color:#fda4af;font-size:12px;font-weight:700;";
    dot.textContent = codeText;
    chatMessages.appendChild(dot);
    chatMessages.scrollTop = chatMessages.scrollHeight;
  }

  function appendCleanImage(imageUrl, category, shouldPersist = true) {
    const wrap = document.createElement("div");
    wrap.className = "generated-image-wrap";

    const img = document.createElement("img");
    img.alt = "";
    img.onload = () => {
      img.classList.add("revealed");
      chatMessages.scrollTop = chatMessages.scrollHeight;
    };
    img.onerror = () => img.classList.add("revealed");
    img.src = imageUrl;

    wrap.addEventListener("click", () => {
      openModal({
        id: "flux_" + Date.now(),
        category,
        image_url: imageUrl
      });
    });

    wrap.appendChild(img);
    chatMessages.appendChild(wrap);
    chatMessages.scrollTop = chatMessages.scrollHeight;

    if (shouldPersist) {
      blobUrlToDataUrl(imageUrl).then((dataUrl) => {
        saveChatImageToSession(dataUrl, category);
      });
    }
  }

  function getTargetDimensions(ratio) {
    if (ratio.includes("16:9")) return { width: 1920, height: 1080 };
    if (ratio.includes("1:1")) return { width: 1080, height: 1080 };
    return { width: 1080, height: 1920 };
  }

  async function cropToAspectWallpaper(imageUrl, targetWidth, targetHeight) {
    return new Promise((resolve) => {
      const img = new Image();
      if (!imageUrl.startsWith("data:") && !imageUrl.startsWith("blob:")) {
        img.crossOrigin = "anonymous";
      }
      img.onload = () => {
        try {
          const canvas = document.createElement("canvas");
          canvas.width = targetWidth;
          canvas.height = targetHeight;
          const ctx = canvas.getContext("2d");

          const targetRatio = targetWidth / targetHeight;
          const srcRatio = img.width / img.height;

          let sx = 0, sy = 0, sw = img.width, sh = img.height;
          if (srcRatio > targetRatio) {
            sw = img.height * targetRatio;
            sx = (img.width - sw) / 2;
          } else {
            sh = img.width / targetRatio;
            sy = (img.height - sh) / 2;
          }

          ctx.drawImage(img, sx, sy, sw, sh, 0, 0, targetWidth, targetHeight);
          canvas.toBlob((blob) => {
            if (blob) {
              const newUrl = URL.createObjectURL(blob);
              generatedBlobUrls.add(newUrl);
              resolve(newUrl);
            } else {
              resolve(imageUrl);
            }
          }, "image/png", 0.95);
        } catch (_) {
          resolve(imageUrl);
        }
      };
      img.onerror = () => resolve(imageUrl);
      img.src = imageUrl;
    });
  }

  async function parseImageResponse(response) {
    const contentType = response.headers.get("content-type") || "";
    if (contentType.includes("application/json")) {
      const jsonData = await response.json();
      const b64 = jsonData?.result?.image || jsonData?.image || "";
      if (typeof b64 === "string" && b64.trim()) {
        return b64.startsWith("data:image") ? b64 : `data:image/png;base64,${b64}`;
      }
      if (jsonData?.result?.url) return jsonData.result.url;
      return "";
    }
    const blob = await response.blob();
    if (blob && blob.size > 0) {
      const url = URL.createObjectURL(blob);
      generatedBlobUrls.add(url);
      return url;
    }
    return "";
  }

  async function generateCloudflareImage(rawPrompt, style, ratio) {
    isGenerating = true;
    sendPromptBtn.disabled = true;
    const loader = appendTimedLoader();

    const { width, height } = getTargetDimensions(ratio);
    const composedPrompt = `${rawPrompt}, ${style} style, vertical wallpaper, centered, sharp, no text`;
    const { accountId, apiToken } = getSavedCredentials();

    try {
      let response = null;

      if (accountId && apiToken) {
        try {
          const directUrl = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/run/${encodeURIComponent(CF_MODEL)}`;
          const directRes = await fetch(directUrl, {
            method: "POST",
            headers: {
              "Authorization": `Bearer ${apiToken}`,
              "Content-Type": "application/json"
            },
            body: JSON.stringify({ prompt: composedPrompt, width, height })
          });
          if (directRes.ok) {
            response = directRes;
          }
        } catch (_) {}
      }

      if (!response) {
        response = await fetch(WORKER_PROXY_URL, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ prompt: composedPrompt, width, height })
        });
      }

      loader.stop();

      if (!response.ok) {
        let errCode = `HTTP ${response.status}`;
        try {
          const errData = await response.json();
          const msg = errData?.errors?.[0]?.message || errData?.error;
          if (msg) errCode = `${response.status}: ${String(msg).slice(0, 42)}`;
        } catch (_) {}
        appendStatusDot(errCode);
        showToast(errCode);
        return;
      }

      const finalImageUrl = await parseImageResponse(response);
      if (!finalImageUrl) {
        appendStatusDot("EMPTY");
        showToast("EMPTY");
        return;
      }

      const outputUrl = await cropToAspectWallpaper(finalImageUrl, width, height);
      appendCleanImage(outputUrl, style, true);
    } catch (_) {
      loader.stop();
      appendStatusDot("NET");
      showToast("NET");
    } finally {
      isGenerating = false;
      sendPromptBtn.disabled = false;
    }
  }

  function handleSendPrompt() {
    if (isGenerating) return;
    const rawPrompt = aiPromptInput.value.trim();
    aiPromptInput.value = "";
    if (!rawPrompt) return;
    generateCloudflareImage(rawPrompt, aiStyleSelect.value, aiRatioSelect.value);
  }

  sendPromptBtn.addEventListener("click", handleSendPrompt);
  aiPromptInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSendPrompt();
    }
  });

  function startCardLoad(card) {
    if (!card || card.dataset.requested === "1") return;
    card.dataset.requested = "1";
    const img = card.querySelector("img");
    const realSrc = card.dataset.src;
    if (!img || !realSrc) return;
    img.onload = () => card.classList.add("loaded");
    img.onerror = () => card.classList.add("loaded");
    img.src = realSrc;
  }

  const scrollLoadObserver = new IntersectionObserver(
    (entries, observer) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        observer.unobserve(entry.target);
        startCardLoad(entry.target);
      });
    },
    { root: gridWrap, rootMargin: "450px 0px", threshold: 0.01 }
  );

  function checkVisibleCardsOnScroll() {
    const wrapRect = gridWrap.getBoundingClientRect();
    grid.querySelectorAll(".wp-card").forEach((card) => {
      if (card.dataset.requested === "1") return;
      const rect = card.getBoundingClientRect();
      if (rect.top <= wrapRect.bottom + 450 && rect.bottom >= wrapRect.top - 250) {
        scrollLoadObserver.unobserve(card);
        startCardLoad(card);
      }
    });
  }

  gridWrap.addEventListener("scroll", checkVisibleCardsOnScroll, { passive: true });

  async function trackAppInstall() {
    try {
      let deviceId = localStorage.getItem("wallpaperai_device_id");
      if (!deviceId) {
        deviceId = "dev_" + Date.now() + "_" + Math.random().toString(36).slice(2, 10);
        localStorage.setItem("wallpaperai_device_id", deviceId);
      }
      if (localStorage.getItem("wallpaperai_install_logged") === "1") return;
      const { error } = await db
        .from("app_installs")
        .upsert([{ device_id: deviceId }], { onConflict: "device_id", ignoreDuplicates: true });
      if (!error) localStorage.setItem("wallpaperai_install_logged", "1");
    } catch (_) {}
  }

  async function updateWallpaperMetric(wp, field, delta) {
    if (!wp || wp.id === undefined || wp.id === null || String(wp.id).startsWith("flux_")) return;
    const nextVal = Math.max(0, Number(wp[field] || 0) + delta);
    wp[field] = nextVal;
    try {
      await db.from("wallpapers").update({ [field]: nextVal }).eq("id", wp.id);
    } catch (_) {}
  }

  function saveFavorites() {
    localStorage.setItem(STORAGE_FAVS, JSON.stringify(favorites));
  }

  function isFav(id) {
    return favorites.includes(String(id));
  }

  function syncCardHeart(id) {
    const cachedCard = cardCache.get(String(id));
    if (!cachedCard) return;
    const badge = cachedCard.querySelector(".fav-badge");
    if (!badge) return;
    const saved = isFav(id);
    badge.classList.toggle("saved", saved);
    badge.textContent = saved ? "♥" : "♡";
  }

  function toggleFav(wp) {
    if (!wp) return;
    safeVibrate();
    const key = String(wp.id);
    if (isFav(key)) {
      favorites = favorites.filter((item) => item !== key);
      updateWallpaperMetric(wp, "likes_count", -1);
    } else {
      favorites.push(key);
      updateWallpaperMetric(wp, "likes_count", 1);
    }
    saveFavorites();
    syncModalFavBtn();
    syncCardHeart(key);
    if (activeNav === "favorites") renderActiveView();
  }

  function syncModalFavBtn() {
    if (!selectedWp) return;
    modalFavBtn.classList.toggle("active", isFav(selectedWp.id));
  }

  function openModal(wp) {
    selectedWp = wp;
    modalDownloadBtn.classList.remove("done");
    modalToast.classList.remove("show");
    syncTargetButtons();
    syncModalFavBtn();
    modalImg.src = wp.image_url;
    previewModal.classList.add("open");
    pushBackState("preview");
  }

  function closeModal(fromPopState = false) {
    closeSetSheet(true);
    previewModal.classList.remove("open");
    modalImg.src = "";
    selectedWp = null;
    if (!fromPopState && history.state?.wallpaperai === "preview") {
      try { history.back(); } catch (_) {}
    }
  }

  async function downloadWallpaper(wp, shouldTrack = true, targetLabel = wallpaperTarget) {
    if (!wp || !wp.image_url) return;
    safeVibrate();
    const fileName = `WallpaperAI_${targetLabel.toLowerCase()}_${(wp.category || "art").toLowerCase()}_${wp.id || Date.now()}.png`;
    if (shouldTrack) updateWallpaperMetric(wp, "downloads_count", 1);

    try {
      const response = await fetch(wp.image_url);
      if (!response.ok) throw new Error("Fetch failed");
      const blob = await response.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
      modalDownloadBtn.classList.add("done");
      setTimeout(() => modalDownloadBtn.classList.remove("done"), 1400);
      showToast(targetLabel);
    } catch (_) {
      const a = document.createElement("a");
      a.href = wp.image_url;
      a.download = fileName;
      a.target = "_blank";
      document.body.appendChild(a);
      a.click();
      a.remove();
      showToast(targetLabel);
    }
  }

  function getOrCreateCard(wp) {
    const key = String(wp.id ?? wp.image_url);
    if (cardCache.has(key)) return cardCache.get(key);
    const card = document.createElement("div");
    card.className = "wp-card";
    card.dataset.src = wp.image_url || "";
    const img = document.createElement("img");
    img.alt = "";
    img.decoding = "async";
    const favBadge = document.createElement("button");
    favBadge.className = "fav-badge" + (isFav(wp.id) ? " saved" : "");
    favBadge.type = "button";
    favBadge.textContent = isFav(wp.id) ? "♥" : "♡";
    favBadge.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleFav(wp);
    });
    card.addEventListener("click", () => openModal(wp));
    card.appendChild(img);
    card.appendChild(favBadge);
    cardCache.set(key, card);
    return card;
  }

  function renderActiveView() {
    const isAi = activeNav === "ai";
    navItems.forEach((b) => b.classList.toggle("active", b.dataset.nav === activeNav));
    pills.forEach((p) => p.classList.toggle("active", activeNav === "home" && p.dataset.cat === activeCat));

    appShell.classList.toggle("ai-mode", isAi);
    gridWrap.classList.toggle("ai-wrap", isAi);
    topBar.classList.toggle("hidden", isAi);
    grid.classList.toggle("hidden", isAi);
    aiChatWorkspace.classList.toggle("show", isAi);
    emptyMsg.classList.remove("show");

    if (activeNav === "favorites") pageTitle.textContent = "Favorites";
    else if (activeNav === "ai") pageTitle.textContent = "AI Chat";
    else pageTitle.textContent = activeCat === "EXPLORE" ? "WallpaperAI" : activeCat;

    if (isAi) return;

    const q = searchQuery.trim().toLowerCase();
    const list = wallpapers.filter((item) => {
      const cat = (item.category || "").trim().toUpperCase();
      const title = `${item.title || ""} ${item.name || ""} ${item.tags || ""}`.toLowerCase();
      const navOk = activeNav !== "favorites" || isFav(item.id);
      const catOk = activeNav === "favorites" || activeCat === "EXPLORE" || cat === activeCat;
      const searchOk = !q || cat.toLowerCase().includes(q) || title.includes(q);
      return navOk && catOk && searchOk;
    });

    emptyMsg.classList.toggle("show", list.length === 0);

    const fragment = document.createDocumentFragment();
    const pendingCards = [];
    list.forEach((wp) => {
      const card = getOrCreateCard(wp);
      fragment.appendChild(card);
      if (card.dataset.requested !== "1") pendingCards.push(card);
    });
    grid.replaceChildren(fragment);

    pendingCards.slice(0, 6).forEach((card) => startCardLoad(card));
    pendingCards.slice(6).forEach((card) => scrollLoadObserver.observe(card));
    checkVisibleCardsOnScroll();
  }

  async function initApp() {
    syncTargetButtons();
    syncSearchClearBtn();
    refreshSettingsBadge();
    restoreSessionChatImages();
    splashBarFill.style.width = "45%";
    trackAppInstall();

    let data = null;
    let error = null;
    try {
      const res = await Promise.race([
        db.from("wallpapers").select("*").order("id", { ascending: false }),
        new Promise((resolve) => setTimeout(() => resolve({ data: null, error: "timeout" }), 2500))
      ]);
      data = res?.data;
      error = res?.error;
    } catch (e) {
      error = e;
    }

    splashBarFill.style.width = "88%";
    if (!error && Array.isArray(data)) {
      wallpapers = data;
    }
    renderActiveView();
    splashBarFill.style.width = "100%";
    requestAnimationFrame(() => {
      setTimeout(() => splashScreen.classList.add("hide"), 120);
    });
  }

  wallpaperSearchInput.addEventListener("input", (e) => {
    searchQuery = e.target.value || "";
    syncSearchClearBtn();
    renderActiveView();
  });

  clearSearchBtn.addEventListener("click", () => {
    searchQuery = "";
    wallpaperSearchInput.value = "";
    syncSearchClearBtn();
    renderActiveView();
  });

  pills.forEach((pill) => {
    pill.addEventListener("click", () => {
      const nextCat = (pill.dataset.cat || "EXPLORE").trim().toUpperCase();
      if (activeNav === "home" && activeCat === nextCat) return;
      activeNav = "home";
      activeCat = nextCat;
      gridWrap.scrollTop = 0;
      renderActiveView();
      if (activeCat !== "EXPLORE") pushBackState(`cat_${activeCat}`);
    });
  });

  navItems.forEach((btn) => {
    btn.addEventListener("click", () => {
      const nextNav = btn.dataset.nav || "home";
      if (activeNav === nextNav) return;
      activeNav = nextNav;
      gridWrap.scrollTop = 0;
      renderActiveView();
      if (activeNav !== "home") pushBackState(`nav_${activeNav}`);
    });
  });

  targetBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      wallpaperTarget = btn.dataset.target || "Both";
      syncTargetButtons();
    });
  });

  modalFavBtn.addEventListener("click", () => selectedWp && toggleFav(selectedWp));
  modalDownloadBtn.addEventListener("click", () => downloadWallpaper(selectedWp, true, wallpaperTarget));
  closeModalBtn.addEventListener("click", () => closeModal(false));
  previewModal.addEventListener("click", (e) => {
    if (e.target === previewModal) closeModal(false);
  });

  await initApp();
});
