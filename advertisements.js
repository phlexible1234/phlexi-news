/* =====================================
   PHLEXI~NEWS ADVERTISEMENT SYSTEM
   Two-minute advert rotation
===================================== */

(() => {
  "use strict";

  const db = window.phlexiSupabase;

  const popup = document.getElementById("advertPopup");
  const closeButton = document.getElementById("closeAdvert");
  const advertImage = document.getElementById("advertPopupImage");
  const advertTitle = document.getElementById("advertPopupTitle");
  const advertLink = document.getElementById("advertPopupLink");

  const AD_INTERVAL = 2 * 60 * 1000;

  // Identify the current page.
  const pageName = window.location.pathname
    .split("/")
    .pop()
    .toLowerCase();

  const isArticlePage = pageName === "article.html";

  // Keep homepage and article rotations separate.
  const STORAGE_KEY = isArticlePage
    ? "phlexi_article_advert_rotation"
    : "phlexi_home_advert_rotation";

  const allowedPlacements = isArticlePage
    ? ["all", "articles"]
    : ["all", "homepage"];

  if (
    !popup ||
    !closeButton ||
    !advertImage ||
    !advertTitle ||
    !advertLink
  ) {
    return;
  }

  if (!db) {
    console.warn("Phlexi~News: Supabase client not available.");
    return;
  }

  let campaigns = [];
  let timer = null;
  let currentAdvert = null;

  // Read saved rotation information.
  function readState() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY)) || {};
    } catch {
      return {};
    }
  }

  // Save rotation information.
  function saveState(state) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (error) {
      console.warn("Could not save advert rotation:", error);
    }
  }

  // Hide the advertisement popup.
  function hidePopup() {
    popup.classList.add("hidden");
    popup.setAttribute("aria-hidden", "true");
  }

  // Display an advertisement.
  function showPopup(advert) {
    if (!advert || !advert.image_path) {
      hidePopup();
      return;
    }

    currentAdvert = advert;

    const { data } = db.storage
      .from("advert-banners")
      .getPublicUrl(advert.image_path);

    if (!data || !data.publicUrl) {
      hidePopup();
      return;
    }

    advertImage.src = data.publicUrl;
    advertImage.alt = advert.advert_title || "Advertisement";

    advertTitle.textContent = advert.advert_title || "";

    advertLink.href = advert.destination_url || "#";

    popup.classList.remove("hidden");
    popup.setAttribute("aria-hidden", "false");
  }

  // Record advertisement impressions.
  async function recordImpression(advertId, slotStart) {
    const state = readState();

    const impressionKey = `${advertId}_${slotStart}`;

    if (state.lastImpression === impressionKey) {
      return;
    }

    state.lastImpression = impressionKey;
    saveState(state);

    const { error } = await db.rpc("record_advert_impression", {
      p_advert_id: advertId
    });

    if (error) {
      console.warn(
        "Advert impression could not be recorded:",
        error.message
      );
    }
  }

  // Record advertisement clicks.
  async function recordClick(advertId) {
    const { error } = await db.rpc("record_advert_click", {
      p_advert_id: advertId
    });

    if (error) {
      console.warn(
        "Advert click could not be recorded:",
        error.message
      );
    }
  }

  // Schedule the next advertisement.
  function scheduleNextAdvert() {
    clearTimeout(timer);

    const state = readState();

    const remaining = Number(state.nextAt) - Date.now();

    if (remaining > 0) {
      timer = setTimeout(() => {
        rotateAdvert();
      }, remaining);

      return;
    }

    rotateAdvert();
  }

  // Rotate to the next eligible advertisement.
  function rotateAdvert() {
    if (!campaigns.length) {
      hidePopup();
      return;
    }

    const state = readState();

    let nextIndex = 0;

    if (state.currentAdvertId) {
      const previousIndex = campaigns.findIndex(
        advert => advert.id === state.currentAdvertId
      );

      if (previousIndex !== -1) {
        nextIndex = (previousIndex + 1) % campaigns.length;
      } else {
        nextIndex =
          (Number(state.index || 0) + 1) % campaigns.length;
      }
    }

    const advert = campaigns[nextIndex];

    const now = Date.now();

    const newState = {
      index: nextIndex,
      currentAdvertId: advert.id,
      slotStart: now,
      nextAt: now + AD_INTERVAL,
      dismissed: false
    };

    saveState(newState);

    showPopup(advert);

    recordImpression(advert.id, now);

    scheduleNextAdvert();
  }

  // Continue an existing rotation after page navigation.
  function resumeRotation() {
    const state = readState();

    if (!state.currentAdvertId || !state.nextAt) {
      rotateAdvert();
      return;
    }

    if (Date.now() >= Number(state.nextAt)) {
      rotateAdvert();
      return;
    }

    const existingAdvert = campaigns.find(
      advert => advert.id === state.currentAdvertId
    );

    if (state.dismissed || !existingAdvert) {
      hidePopup();
    } else {
      showPopup(existingAdvert);
    }

    scheduleNextAdvert();
  }

  // Close the popup without advancing the rotation.
  closeButton.addEventListener("click", () => {
    const state = readState();

    state.dismissed = true;

    saveState(state);

    hidePopup();

    // The next advert will appear only when
    // the existing two-minute interval expires.
  });

  // Track clicks on advertisements.
  advertLink.addEventListener("click", () => {
    if (currentAdvert) {
      recordClick(currentAdvert.id);
    }
  });

  // Check the timer when a visitor returns to the page.
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && campaigns.length) {
      const state = readState();

      if (state.nextAt && Date.now() >= Number(state.nextAt)) {
        rotateAdvert();
      }
    }
  });

  // Load eligible advertisements from Supabase.
  async function startAdvertisements() {
    const { data, error } = await db
      .from("advertising_campaigns")
      .select("*")
      .order("created_at", { ascending: true });

    if (error) {
      console.warn(
        "Could not load advertisements:",
        error.message
      );

      return;
    }

    // Only show adverts assigned to this page.
    campaigns = (data || []).filter(advert =>
      allowedPlacements.includes(advert.placement)
    );

    if (!campaigns.length) {
      clearTimeout(timer);
      hidePopup();
      return;
    }

    resumeRotation();
  }

  startAdvertisements();

})();