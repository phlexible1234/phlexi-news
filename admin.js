(() => {
  "use strict";

  // DATABASE CONNECTION
  const $ = id => document.getElementById(id);
  const db = window.phlexiSupabase;

  const configWarning = $("configWarning");
  const loginPanel = $("loginPanel");
  const dashboard = $("dashboard");

  const say = (id, message) => {
    const element = $(id);
    if (element) element.textContent = message;
  };

  if (!window.phlexiSupabaseReady || !db) {
    configWarning?.classList.remove("hidden");
    return;
  }

  // HTML ESCAPING
  const escapeHtml = (value = "") =>
    String(value).replace(/[&<>"']/g, char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[char]);

  const formatDate = value => {
    if (!value) return "Unknown";

    const date = new Date(value);

    return Number.isNaN(date.getTime())
      ? "Unknown"
      : date.toLocaleString();
  };

  // CREATE ARTICLE SLUG
  const slugify = value =>
    value.toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 80) || "story";

  // CURRENT ADMIN
  let currentAdminId = null;
  let dashboardLoading = false;

  // LOGIN DISPLAY
  function showLoggedOut() {
    loginPanel?.classList.remove("hidden");
    dashboard?.classList.add("hidden");
    $("logoutBtn")?.classList.add("hidden");
  }

  function showDenied(message) {
    dashboard?.classList.add("hidden");
    $("logoutBtn")?.classList.add("hidden");
    loginPanel?.classList.remove("hidden");
    say("loginNote", message);
  }

  // CHECK ADMIN ACCESS
  async function showLoggedIn() {
    if (dashboardLoading) return;

    dashboardLoading = true;

    try {
      loginPanel?.classList.add("hidden");
      dashboard?.classList.add("hidden");
      $("logoutBtn")?.classList.remove("hidden");

      const { data: userData, error: userError } =
        await db.auth.getUser();

      if (userError || !userData?.user) {
        throw userError || new Error("No authenticated user found.");
      }

      currentAdminId = userData.user.id;

      const { data, error } = await db.rpc("is_admin");

      if (error) {
        throw new Error(
          "Could not verify administrator access: " + error.message
        );
      }

      if (data !== true) {
        throw new Error(
          "Access denied. This account is not an administrator."
        );
      }

      dashboard?.classList.remove("hidden");

      await Promise.all([
        loadArticles(),
        loadSubscribers(),
        loadMessages(),
        loadReaders(),
        loadAnalytics(),
        loadWeeklyLeaderboards(),
        createMaintenanceControl()
      ]);

      say("loginNote", "");

    } catch (error) {
      console.error("Admin dashboard error:", error);
      showDenied(error.message || "Could not open the admin dashboard.");

    } finally {
      dashboardLoading = false;
    }
  }

  // CHECK EXISTING SESSION
  async function refresh() {
    const { data, error } = await db.auth.getSession();

    if (error) throw error;

    if (!data.session) {
      showLoggedOut();
      return;
    }

    await showLoggedIn();
  }

  // ADMIN LOGIN
  window.adminLogin = async function(event) {
    event?.preventDefault();

    const email = $("loginEmail").value.trim();
    const password = $("loginPassword").value;
    const loginButton = $("loginForm").querySelector("button");

    loginButton.disabled = true;
    say("loginNote", "Signing in...");

    try {
      const { data, error } = await db.auth.signInWithPassword({
        email,
        password
      });

      if (error) throw error;

      if (!data.session || !data.user) {
        throw new Error("No active login session was returned.");
      }

      say("loginNote", "Checking administrator access...");
      await showLoggedIn();

    } catch (error) {
      console.error("Admin login error:", error);
      showLoggedOut();
      say("loginNote", "Login failed: " + error.message);

    } finally {
      loginButton.disabled = false;
    }
  };

  // LOGOUT
  $("logoutBtn").addEventListener("click", async () => {
    try {
      const { error } = await db.auth.signOut();

      if (error) throw error;

      currentAdminId = null;
      say("loginNote", "");
      showLoggedOut();

    } catch (error) {
      alert("Logout failed: " + error.message);
    }
  });

  // AUTHENTICATION STATE
  db.auth.onAuthStateChange((event, session) => {
    if (event === "SIGNED_OUT" || !session) {
      currentAdminId = null;
      showLoggedOut();
    }
  });

  // ARTICLE EDITOR
  function clearEditor() {
    $("articleForm").reset();
    $("articleId").value = "";
    $("author").value = "Phlexi~News Desk";
    $("editorHeading").textContent = "Write a story";
    say("saveNote", "");
  }

  $("resetForm").addEventListener("click", clearEditor);

  // UPLOAD ARTICLE IMAGE
  async function uploadImage(file) {
    if (!file) return null;

    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      throw new Error("Please use a JPG, PNG or WebP image.");
    }

    if (file.size > 5 * 1024 * 1024) {
      throw new Error("Image must be 5 MB or smaller.");
    }

    const extension = file.name.split(".").pop().toLowerCase();
    const path = `${Date.now()}-${crypto.randomUUID()}.${extension}`;

    const { error } = await db.storage
      .from("article-images")
      .upload(path, file, { upsert: false });

    if (error) throw error;

    return db.storage
      .from("article-images")
      .getPublicUrl(path).data.publicUrl;
  }

  // SAVE ARTICLE
  $("articleForm").addEventListener("submit", async event => {
    event.preventDefault();

    say("saveNote", "Saving story...");

    try {
      const id = $("articleId").value;
      const title = $("title").value.trim();
      const file = $("imageFile").files[0];

      let image_url = $("imageUrl").value.trim() || null;

      if (file) {
        image_url = await uploadImage(file);
      }

      const payload = {
        title,
        slug: slugify(title),
        category: $("category").value,
        excerpt: $("excerpt").value.trim(),
        body: $("body").value.trim(),
        author: $("author").value.trim() || "Phlexi~News Desk",
        image_url,
        status: $("status").value,
        updated_at: new Date().toISOString()
      };

      payload.published_at =
        payload.status === "published"
          ? new Date().toISOString()
          : null;

      const result = id
        ? await db.from("articles").update(payload).eq("id", id)
        : await db.from("articles").insert(payload);

      if (result.error) throw result.error;

      say(
        "saveNote",
        payload.status === "published"
          ? "Story published successfully."
          : "Draft saved successfully."
      );

      clearEditor();
      await loadArticles();
      await loadAnalytics();

    } catch (error) {
      say("saveNote", error.message || "Could not save story.");
    }
  });

  // LOAD ARTICLES
  async function loadArticles() {
    const box = $("articleList");
    box.textContent = "Loading...";

    const { data, error } = await db
      .from("articles")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      box.textContent = error.message;
      return;
    }

    if (!data.length) {
      box.textContent = "No stories yet. Write your first story above.";
      return;
    }

    box.innerHTML = data.map(article => `
      <div class="admin-item">
        <div>
          <strong>${escapeHtml(article.title)}</strong>
          <small>
            ${escapeHtml(article.category)} ·
            ${escapeHtml((article.status || "").toUpperCase())} ·
            ${formatDate(article.created_at)}
          </small>
        </div>

        <div class="admin-actions">
          <button class="admin-btn light"
            data-edit="${escapeHtml(article.id)}">Edit</button>

          <button class="admin-btn dark"
            data-toggle="${escapeHtml(article.id)}">
            ${article.status === "published" ? "Unpublish" : "Publish"}
          </button>

          <button class="admin-btn light danger"
            data-delete="${escapeHtml(article.id)}">Delete</button>
        </div>
      </div>
    `).join("");

    box.querySelectorAll("[data-edit]").forEach(button => {
      button.onclick = () =>
        editArticle(data.find(a => String(a.id) === button.dataset.edit));
    });

    box.querySelectorAll("[data-toggle]").forEach(button => {
      button.onclick = async () => {
        const article = data.find(
          a => String(a.id) === button.dataset.toggle
        );

        if (!article) return;

        const status =
          article.status === "published" ? "draft" : "published";

        const { error } = await db.from("articles")
          .update({
            status,
            published_at:
              status === "published"
                ? new Date().toISOString()
                : null
          })
          .eq("id", article.id);

        if (error) {
          alert(error.message);
        } else {
          await loadArticles();
          await loadAnalytics();
        }
      };
    });

    box.querySelectorAll("[data-delete]").forEach(button => {
      button.onclick = async () => {
        if (!confirm("Delete this story permanently?")) return;

        const { error } = await db.from("articles")
          .delete()
          .eq("id", button.dataset.delete);

        if (error) {
          alert(error.message);
        } else {
          await loadArticles();
          await loadAnalytics();
        }
      };
    });
  }

  // EDIT ARTICLE
  function editArticle(article) {
    if (!article) return;

    $("articleId").value = article.id;
    $("title").value = article.title;
    $("category").value = article.category;
    $("excerpt").value = article.excerpt;
    $("body").value = article.body;
    $("author").value = article.author;
    $("imageUrl").value = article.image_url || "";
    $("status").value = article.status;

    $("editorHeading").textContent = "Edit story";

    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  // NEWSLETTER SUBSCRIBERS
  async function loadSubscribers() {
    const body = $("subscriberRows");

    const { data, error } = await db
      .from("newsletter_subscribers")
      .select("email,created_at")
      .order("created_at", { ascending: false });

    if (error) {
      body.innerHTML =
        `<tr><td colspan="2">${escapeHtml(error.message)}</td></tr>`;
      return;
    }

    body.innerHTML = data.length
      ? data.map(subscriber => `
          <tr>
            <td>${escapeHtml(subscriber.email)}</td>
            <td>${formatDate(subscriber.created_at)}</td>
          </tr>
        `).join("")
      : '<tr><td colspan="2">No subscribers yet.</td></tr>';
  }

  // CONTACT MESSAGES
  async function loadMessages() {
    const box = $("messageList");

    const { data, error } = await db
      .from("contact_messages")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      box.textContent = error.message;
      return;
    }

    box.innerHTML = data.length
      ? data.map(message => `
          <div class="admin-item">
            <div>
              <strong>
                ${escapeHtml(message.subject || "No subject")} ·
                ${escapeHtml(message.name)}
              </strong>

              <small>
                ${escapeHtml(message.email)} ·
                ${formatDate(message.created_at)}
              </small>

              <p>${escapeHtml(message.message)}</p>
            </div>

            <button class="admin-btn light"
              data-read="${escapeHtml(message.id)}">
              ${message.is_read ? "Mark unread" : "Mark read"}
            </button>
          </div>
        `).join("")
      : "No messages yet.";

    box.querySelectorAll("[data-read]").forEach(button => {
      button.onclick = async () => {
        const message = data.find(
          m => String(m.id) === button.dataset.read
        );

        if (!message) return;

        const { error } = await db.from("contact_messages")
          .update({ is_read: !message.is_read })
          .eq("id", message.id);

        if (error) alert(error.message);
        else await loadMessages();
      };
    });
  }

  // READER MANAGEMENT
  let allReaders = [];

  async function loadReaders() {
    const box = $("readerList");
    box.innerHTML = "<p>Loading registered readers...</p>";

    say("readerNote", "");

    const { data, error } = await db.rpc("get_admin_readers");

    if (error) {
      box.textContent = "Could not load readers: " + error.message;

      say(
        "readerNote",
        "Check the get_admin_readers function and its permissions in Supabase."
      );

      return;
    }

    allReaders = data || [];

    const admins = allReaders.filter(
      reader => reader.role === "admin"
    ).length;

    const readers = allReaders.length - admins;

    $("readerCount").textContent = allReaders.length;
    $("adminCount").textContent = admins;
    $("normalReaderCount").textContent = readers;
    $("totalRegisteredReaders").textContent = allReaders.length;

    renderReaders(allReaders);
  }

  function renderReaders(readers) {
    const box = $("readerList");

    if (!readers.length) {
      box.innerHTML =
        '<div class="empty-state">No registered readers found.</div>';
      return;
    }

    box.innerHTML = readers.map(reader => {
      const avatar = reader.avatar_url ||
        "https://placehold.co/100x100/222/d4af37?text=User";

      const isSelf = reader.id === currentAdminId;
      const isAdmin = reader.role === "admin";

      return `
        <div class="reader-item">
          <img class="reader-avatar"
            src="${escapeHtml(avatar)}"
            alt="Reader profile picture">

          <div class="reader-info">
            <strong>${escapeHtml(reader.display_name || "Unnamed Reader")}</strong>
            <small>@${escapeHtml(reader.username || "no-username")}</small>
            <small>${escapeHtml(reader.email || "No email available")}</small>
            <small>Joined: ${formatDate(reader.created_at)}</small>
          </div>

          <div>
            <span class="reader-role">
              ${isAdmin ? "ADMIN" : "READER"}
            </span>
            ${isSelf ? '<span class="badge-label">Your account</span>' : ""}
          </div>

          <div class="reader-controls">
            ${!isSelf ? `
              <button class="admin-btn light"
                data-role="${escapeHtml(reader.id)}"
                data-newrole="${isAdmin ? "reader" : "admin"}">
                ${isAdmin ? "Remove Admin" : "Promote to Admin"}
              </button>

              <button class="admin-btn danger-btn"
                data-remove="${escapeHtml(reader.id)}">
                Delete Account
              </button>
            ` : ""}
          </div>
        </div>
      `;
    }).join("");

    box.querySelectorAll("[data-role]").forEach(button => {
      button.onclick = async () => {
        const reader = allReaders.find(
          item => String(item.id) === button.dataset.role
        );

        if (!reader) return;

        const newRole = button.dataset.newrole;

        const action = newRole === "admin"
          ? "promote this reader to admin"
          : "remove admin access from this account";

        if (!confirm(`Are you sure you want to ${action}?`)) return;

        say("readerNote", "Updating account role...");

        const { error } = await db.rpc("change_reader_role", {
          target_user: reader.id,
          new_role: newRole
        });

        if (error) {
          say("readerNote", "Role update failed: " + error.message);
          return;
        }

        say("readerNote", "Account role updated successfully.");

        await loadReaders();
      };
    });

    box.querySelectorAll("[data-remove]").forEach(button => {
      button.onclick = async () => {
        const reader = allReaders.find(
          item => String(item.id) === button.dataset.remove
        );

        if (!reader) return;

        if (reader.id === currentAdminId) {
          say(
            "readerNote",
            "You cannot delete your own account from this dashboard."
          );
          return;
        }

        const confirmed = confirm(
          `Permanently delete ${reader.display_name || reader.email || "this account"}?\n\nThis action cannot be undone.`
        );

        if (!confirmed) return;

        say("readerNote", "Deleting account...");

        const { error } = await db.rpc("delete_reader_account", {
          target_user: reader.id
        });

        if (error) {
          say("readerNote", "Account deletion failed: " + error.message);
          return;
        }

        say("readerNote", "Account deletion request completed.");

        await loadReaders();
      };
    });
  }

  $("readerSearch").addEventListener("input", () => {
    const search = $("readerSearch").value.trim().toLowerCase();

    const filtered = allReaders.filter(reader =>
      [
        reader.display_name,
        reader.username,
        reader.email
      ].some(value =>
        String(value || "").toLowerCase().includes(search)
      )
    );

    renderReaders(filtered);
  });

  // ANALYTICS
  async function loadAnalytics() {
    say("analyticsNote", "Loading analytics...");

    const { count, error: countError } = await db
      .from("article_views")
      .select("id", { count: "exact", head: true });

    if (countError) {
      $("totalArticleViews").textContent = "Error";
      $("totalWebsiteViews").textContent = "Not available";

      say(
        "analyticsNote",
        "Could not count article views: " + countError.message
      );

      return;
    }

    $("totalArticleViews").textContent = count || 0;
    $("totalWebsiteViews").textContent = "Not tracked yet";

    const { data: stats, error: statsError } =
      await db.rpc("get_admin_article_stats");

    if (statsError) {
      say(
        "analyticsNote",
        "View count loaded, but article statistics failed: " +
        statsError.message
      );

      return;
    }

    const publishedStats = (stats || []).filter(
      article => article.status === "published"
    );

    const mostViewed = [...publishedStats]
      .sort((a, b) => Number(b.total_views) - Number(a.total_views))
      .slice(0, 10);

    const leastViewed = [...publishedStats]
      .sort((a, b) => Number(a.total_views) - Number(b.total_views))
      .slice(0, 10);

    $("mostViewedRows").innerHTML = mostViewed.length
      ? mostViewed.map(article => `
          <tr>
            <td>${escapeHtml(article.title)}</td>
            <td>${escapeHtml(article.category)}</td>
            <td><strong>${Number(article.total_views) || 0}</strong></td>
          </tr>
        `).join("")
      : '<tr><td colspan="3">No published articles yet.</td></tr>';

    $("leastViewedRows").innerHTML = leastViewed.length
      ? leastViewed.map(article => `
          <tr>
            <td>${escapeHtml(article.title)}</td>
            <td>${escapeHtml(article.category)}</td>
            <td><strong>${Number(article.total_views) || 0}</strong></td>
          </tr>
        `).join("")
      : '<tr><td colspan="3">No published articles yet.</td></tr>';

    await loadRecentViews();

    say("analyticsNote", "Analytics updated successfully.");
  }

  // RECENT READING ACTIVITY
  async function loadRecentViews() {
    const body = $("recentViewsRows");

    const { data, error } =
      await db.rpc("get_admin_article_viewers");

    if (error) {
      body.innerHTML =
        `<tr><td colspan="3">${escapeHtml(error.message)}</td></tr>`;

      return;
    }

    if (!data || !data.length) {
      body.innerHTML =
        '<tr><td colspan="3">No reading activity yet.</td></tr>';

      return;
    }

    body.innerHTML = data.slice(0, 30).map(view => {
      const readerName =
        view.display_name ||
        view.username ||
        (view.reader_id ? "Registered reader" : "Guest visitor");

      return `
        <tr>
          <td>${escapeHtml(view.article_title || "Deleted article")}</td>
          <td>${escapeHtml(readerName)}</td>
          <td>${formatDate(view.viewed_at)}</td>
        </tr>
      `;
    }).join("");
  }

  // WEEKLY LEADERBOARDS
  async function loadWeeklyLeaderboards() {
    say("weeklyNote", "Loading weekly rankings...");

    const [topResult, engagedResult] = await Promise.all([
      db.from("weekly_top_viewers")
        .select("*")
        .order("total_views", { ascending: false })
        .limit(20),

      db.from("weekly_most_engaged")
        .select("*")
        .order("engagement_score", { ascending: false })
        .limit(20)
    ]);

    if (topResult.error) {
      $("topViewerRows").innerHTML =
        `<tr><td colspan="3">${escapeHtml(topResult.error.message)}</td></tr>`;

    } else {
      const rows = topResult.data || [];

      $("topViewerRows").innerHTML = rows.length
        ? rows.map((reader, index) => `
            <tr>
              <td>${index === 0 ? "🔵 1st" : index + 1}</td>
              <td>${escapeHtml(reader.display_name || reader.username || "Reader")}</td>
              <td><strong>${Number(reader.total_views) || 0}</strong></td>
            </tr>
          `).join("")
        : '<tr><td colspan="3">No registered reader views this week yet.</td></tr>';
    }

    if (engagedResult.error) {
      $("mostEngagedRows").innerHTML =
        `<tr><td colspan="3">${escapeHtml(engagedResult.error.message)}</td></tr>`;

    } else {
      const rows = engagedResult.data || [];

      $("mostEngagedRows").innerHTML = rows.length
        ? rows.map((reader, index) => `
            <tr>
              <td>${index === 0 ? "🏆 1st" : index + 1}</td>
              <td>${escapeHtml(reader.display_name || reader.username || "Reader")}</td>
              <td><strong>${Number(reader.engagement_score) || 0}</strong></td>
            </tr>
          `).join("")
        : '<tr><td colspan="3">No likes or comments this week yet.</td></tr>';
    }

    if (topResult.error || engagedResult.error) {
      say(
        "weeklyNote",
        "Some leaderboard data could not load. Check the view permissions in Supabase."
      );

    } else {
      say("weeklyNote", "Weekly rankings updated.");
    }
  }

  // RECORD WEEKLY AWARDS
  $("awardWeeklyBtn").addEventListener("click", async () => {
    const confirmed = confirm(
      "Record this week's Top Viewer and Most Engaged awards? This saves the current leaders in the award history."
    );

    if (!confirmed) return;

    say("weeklyNote", "Recording weekly awards...");

    const { data, error } = await db.rpc("award_weekly_badges");

    if (error) {
      say("weeklyNote", "Could not record awards: " + error.message);
      return;
    }

    say(
      "weeklyNote",
      typeof data === "string"
        ? data
        : "Weekly awards recorded."
    );

    await loadWeeklyLeaderboards();
  });

  // REFRESH ANALYTICS AND READERS
  $("refreshAnalytics").addEventListener("click", async () => {
    await Promise.all([
      loadAnalytics(),
      loadReaders(),
      loadWeeklyLeaderboards()
    ]);
  });

  // WEBSITE MAINTENANCE MODE
  async function createMaintenanceControl() {
    const card = $("maintenanceCard");
    const status = $("maintenanceStatus");
    const toggle = $("maintenanceToggle");

    if (!card || !status || !toggle) {
      console.error("Maintenance controls are missing from admin.html");
      return;
    }

    toggle.disabled = true;
    status.textContent = "Checking website status...";
    toggle.textContent = "Loading...";

    toggle.onclick = async () => {
      const currentlyOn = toggle.dataset.enabled === "true";
      const nextStatus = !currentlyOn;

      const message = nextStatus
        ? "Turn ON maintenance mode? Visitors will see the maintenance notice."
        : "Turn OFF maintenance mode and make the website available again?";

      if (!confirm(message)) return;

      toggle.disabled = true;
      status.textContent = "Updating website status...";

      try {
        const { data, error } = await db
          .from("site_settings")
          .update({
            maintenance_mode: nextStatus,
            updated_at: new Date().toISOString()
          })
          .eq("id", 1)
          .select("maintenance_mode")
          .maybeSingle();

        if (error) throw error;

        if (!data) {
          throw new Error("No settings row was updated.");
        }

        updateMaintenanceDisplay(data.maintenance_mode);

      } catch (error) {
        console.error("Maintenance update error:", error);
        status.textContent = "Update failed: " + error.message;

      } finally {
        toggle.disabled = false;
      }
    };

    try {
      const { data, error } = await db
        .from("site_settings")
        .select("maintenance_mode")
        .eq("id", 1)
        .maybeSingle();

      if (error) throw error;

      if (!data) {
        throw new Error("Maintenance settings row was not found.");
      }

      updateMaintenanceDisplay(data.maintenance_mode);

    } catch (error) {
      console.error("Maintenance status error:", error);

      status.textContent = "Could not load status: " + error.message;
      toggle.disabled = true;
    }
  }

function updateMaintenanceDisplay(enabled) {
  const status = $("maintenanceStatus");
  const toggle = $("maintenanceToggle");

  status.textContent = enabled
    ? "🔴 Maintenance Mode is ON"
    : "🟢 Website is Online";

  toggle.textContent = enabled
    ? "Turn Website Online"
    : "Activate Maintenance Mode";

  toggle.dataset.enabled = String(enabled);

  toggle.className = enabled
    ? "admin-btn dark"
    : "admin-btn";

  // Enable the button
  toggle.disabled = false;
}

  // START ADMIN DASHBOARD
  refresh().catch(error => {
    console.error("Admin startup error:", error);

    say(
      "loginNote",
      "Could not load the admin page: " + error.message
    );

    showLoggedOut();
  });

})();