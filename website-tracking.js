// PHLEXI~NEWS — WEBSITE-WIDE VISIT TRACKING

(function () {
async function trackWebsiteVisit() {
try {
const db = window.phlexiSupabase;

  if (!db || !window.phlexiSupabaseReady) {
    return;
  }

  // Avoid counting repeated refreshes of the same page
  // in the same browser tab within 30 minutes.
  const pagePath = window.location.pathname || "/";
  const storageKey = "phlexi_view_" + pagePath;

  const lastVisit = sessionStorage.getItem(storageKey);
  const now = Date.now();

  if (lastVisit && now - Number(lastVisit) < 30 * 60 * 1000) {
    return;
  }

  const { error } = await db
    .from("website_views")
    .insert({
      page_path: pagePath,
      visitor_id: null
    });

  if (error) {
    console.error("Website view tracking error:", error.message);
    return;
  }

  sessionStorage.setItem(storageKey, String(now));

} catch (error) {
  console.error("Website tracking error:", error);
}

}

if (document.readyState === "loading") {
document.addEventListener("DOMContentLoaded", trackWebsiteVisit);
} else {
trackWebsiteVisit();
}
})();