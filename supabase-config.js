// Phlexi~News Supabase Configuration

window.PHLEXI_SUPABASE_URL = "https://lhkvvpikzcdpwkljanjp.supabase.co";

window.PHLEXI_SUPABASE_ANON_KEY = "sb_publishable_ESMoQWlYwox9x2vA2LS_LQ_oC1tCTw8";

if (!window.supabase) {
  console.error("Supabase library has not loaded.");
} else {
  window.phlexiSupabase = window.supabase.createClient(
    window.PHLEXI_SUPABASE_URL,
    window.PHLEXI_SUPABASE_ANON_KEY
  );
}