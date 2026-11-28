(() => {
"use strict";

// Never block the admin dashboard.
const page = window.location.pathname.toLowerCase();

if (
page.endsWith("/admin.html") ||
page.endsWith("admin.html")
) {
return;
}

async function checkMaintenanceMode() {
try {
const db = window.phlexiSupabase;

  if (!window.phlexiSupabaseReady || !db) return;

  const { data, error } = await db
    .from("site_settings")
    .select("maintenance_mode")
    .eq("id", 1)
    .single();

  if (error) {
    console.error("Maintenance check failed:", error.message);
    return;
  }

  if (data?.maintenance_mode !== true) return;

  // Replace the public page with the maintenance notice.
  document.documentElement.innerHTML = `
    <head>
      <meta charset="UTF-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>Under Maintenance | Phlexi~News</title>

      <style>
        * {
          box-sizing: border-box;
        }

        body {
          margin: 0;
          min-height: 100vh;
          background: #ffffff;
          color: #171717;
          font-family: Arial, Helvetica, sans-serif;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 25px;
          text-align: center;
        }

        .maintenance-box {
          width: 100%;
          max-width: 650px;
        }

        .maintenance-logo {
          font-size: 25px;
          font-weight: 800;
          letter-spacing: 2px;
          margin-bottom: 45px;
        }

        .maintenance-logo span {
          color: #c49a45;
        }

        .maintenance-icon {
          font-size: 55px;
          margin-bottom: 20px;
        }

        h1 {
          font-size: clamp(27px, 6vw, 43px);
          line-height: 1.2;
          margin: 0 0 20px;
          font-weight: 800;
          letter-spacing: 1px;
        }

        p {
          font-size: 16px;
          line-height: 1.8;
          color: #666666;
          margin: 0 auto;
          max-width: 500px;
        }

        .gold-line {
          width: 65px;
          height: 4px;
          background: #c49a45;
          margin: 25px auto;
        }

        .footer {
          margin-top: 55px;
          font-size: 12px;
          color: #999999;
          letter-spacing: 1px;
        }
      </style>
    </head>

    <body>
      <main class="maintenance-box">
        <div class="maintenance-logo">
          PHLEXI<span>~</span>NEWS
        </div>

        <div class="maintenance-icon">⚙️</div>

        <h1>WEBSITE UNDER MAINTENANCE</h1>

        <div class="gold-line"></div>

        <p>
          We're currently making improvements to give you
          a better experience. Please check back soon.
        </p>

        <div class="footer">
          © ${new Date().getFullYear()} PHLEXI~NEWS
          · INFORM · INSPIRE · CONNECT
        </div>
      </main>
    </body>
  `;
} catch (error) {
  console.error("Maintenance script error:", error);
}

}

checkMaintenanceMode();
})();