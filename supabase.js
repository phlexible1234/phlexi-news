// Shared Supabase client for the public website and admin dashboard.
(function () {
  const ready =
    window.PHLEXI_SUPABASE_URL &&
    window.PHLEXI_SUPABASE_ANON_KEY &&
    !window.PHLEXI_SUPABASE_URL.includes("PASTE_") &&
    !window.PHLEXI_SUPABASE_ANON_KEY.includes("PASTE_");

  window.phlexiSupabaseReady = Boolean(ready);
  if (ready && window.supabase?.createClient) {
    window.phlexiSupabase = window.supabase.createClient(
      window.PHLEXI_SUPABASE_URL,
      window.PHLEXI_SUPABASE_ANON_KEY
    );
  }
})();
