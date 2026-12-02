(() => {
  "use strict";

  // DATABASE CONNECTION
  const $ = id => document.getElementById(id);
  const db = window.phlexiSupabase;

  // ======================================
  // PHLEXI NEWSROOM MANAGEMENT
  // RSS collection is review-only.
  // Automatic publishing is ALWAYS disabled.
  // ======================================

  function getNewsSourceName(item) {
    const source = item?.newsroom_sources;

    if (Array.isArray(source)) {
      return source[0]?.source_name || "Unknown source";
    }

    return source?.source_name || "Unknown source";
  }

  async function loadNewsroomSources() {
    const list = $("newsSourceList");
    if (!list) return;

    list.textContent = "Loading news sources...";

    const { data, error } = await db
      .from("newsroom_sources")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      list.textContent = "Could not load news sources: " + error.message;
      console.error("Newsroom sources error:", error);
      return;
    }

    if (!data?.length) {
      list.innerHTML =
        '<div class="empty-state">No news sources have been added yet.</div>';
      return;
    }

    list.innerHTML = data.map(source => `
      <div class="admin-item newsroom-source-item">

        <div class="newsroom-copy">
          <strong>${escapeHtml(source.source_name)}</strong>

          <small>
            Status: ${source.is_active ? "ACTIVE" : "INACTIVE"}
            · Automatic publishing: OFF
          </small>

          <small class="newsroom-url">
            ${escapeHtml(source.feed_url)}
          </small>

          <p>
            ${escapeHtml(
              source.permission_notes ||
              "No permission/licensing notes recorded."
            )}
          </p>
        </div>

        <button
          type="button"
          class="admin-btn ${source.is_active ? "danger-btn" : "light"}"
          data-toggle-news-source="${escapeHtml(source.id)}"
          data-active="${source.is_active ? "true" : "false"}">

          ${source.is_active ? "Deactivate source" : "Activate source"}

        </button>

      </div>
    `).join("");

    list.querySelectorAll("[data-toggle-news-source]").forEach(button => {
      button.addEventListener("click", async () => {
        const currentlyActive = button.dataset.active === "true";

        const source = data.find(
          row => String(row.id) === button.dataset.toggleNewsSource
        );

        if (!source) return;

        if (
          !currentlyActive &&
          !String(source.permission_notes || "").trim()
        ) {
          say(
            "newsroomNote",
            "Add permission/licensing notes before activating this source."
          );
          return;
        }

        button.disabled = true;

        const { error: updateError } = await db
          .from("newsroom_sources")
          .update({
            is_active: !currentlyActive,
            trusted_for_auto: false,
            auto_publish_enabled: false
          })
          .eq("id", source.id);

        if (updateError) {
          button.disabled = false;

          say(
            "newsroomNote",
            "Could not update source: " + updateError.message
          );

          return;
        }

        say(
          "newsroomNote",
          currentlyActive
            ? "Source deactivated."
            : "Source activated. Collected stories still require manual review."
        );

        await loadNewsroomSources();
      });
    });
  }

  // LOAD COLLECTED STORIES

  async function loadNewsroomItems() {
    const list = $("newsItemList");
    if (!list) return;

    list.textContent = "Loading collected stories...";

    const { data, error } = await db
      .from("newsroom_items")
      .select(`
        id,
        original_title,
        original_summary,
        original_url,
        status,
        collected_at,
        article_id,
        newsroom_sources(source_name)
      `)
      .order("collected_at", { ascending: false })
      .limit(50);

    if (error) {
      list.textContent =
        "Could not load collected stories: " + error.message;

      console.error("Newsroom items error:", error);
      return;
    }

    if (!data?.length) {
      list.innerHTML = `
        <div class="empty-state">
          No stories have been collected yet.
          The collector runs when at least one source is active.
        </div>
      `;

      return;
    }

    list.innerHTML = data.map(item => {
      const status = String(item.status || "unknown").toLowerCase();

      const canReview =
        ["collected", "pending_review"].includes(status) &&
        !item.article_id;

      const originalUrl = safeHttpUrl(item.original_url);

      return `
        <article class="admin-item newsroom-story-item">

          <div class="newsroom-copy">

            <strong>
              ${escapeHtml(item.original_title || "Untitled feed item")}
            </strong>

            <small>
              Source: ${escapeHtml(getNewsSourceName(item))}
            </small>

            <small>
              Status:
              <b>
                ${escapeHtml(
                  status.replaceAll("_", " ").toUpperCase()
                )}
              </b>
            </small>

            <p>
              ${escapeHtml(
                item.original_summary ||
                "The feed did not provide a summary."
              )}
            </p>

            ${
              originalUrl
                ? `<a href="${escapeHtml(originalUrl)}"
                     target="_blank"
                     rel="noopener noreferrer">
                     View original source ↗
                   </a>`
                : "<small>Original link unavailable or invalid.</small>"
            }

            <small>
              Collected: ${escapeHtml(formatDate(item.collected_at))}
            </small>

            ${
              item.article_id
                ? `<small>Linked draft: ${escapeHtml(item.article_id)}</small>`
                : ""
            }

          </div>

          ${
            canReview
              ? `
                <div class="admin-actions newsroom-review-actions">

                  <button
                    type="button"
                    class="admin-btn"
                    data-approve-news-item="${escapeHtml(item.id)}">
                    Approve as draft
                  </button>

                  <button
                    type="button"
                    class="admin-btn danger-btn"
                    data-reject-news-item="${escapeHtml(item.id)}">
                    Reject
                  </button>

                </div>
              `
              : ""
          }

        </article>
      `;
    }).join("");

    list.querySelectorAll("[data-approve-news-item]").forEach(button => {
      button.addEventListener("click", () => {
        approveNewsroomItem(
          button.dataset.approveNewsItem,
          button
        );
      });
    });

    list.querySelectorAll("[data-reject-news-item]").forEach(button => {
      button.addEventListener("click", () => {
        rejectNewsroomItem(
          button.dataset.rejectNewsItem,
          button
        );
      });
    });
  }

  // ALLOW ONLY HTTP AND HTTPS LINKS

  function safeHttpUrl(value) {
    try {
      const url = new URL(String(value || ""));

      return ["http:", "https:"].includes(url.protocol)
        ? url.href
        : "";

    } catch (_) {
      return "";
    }
  }

  // APPROVE NEWSROOM ITEM AS AN UNPUBLISHED DRAFT

  async function approveNewsroomItem(itemId, button) {
    if (!itemId) return;

    button.disabled = true;

    try {
      const itemResult = await db
        .from("newsroom_items")
        .select(`
          id,
          original_title,
          original_summary,
          original_url,
          status,
          article_id,
          newsroom_sources(source_name)
        `)
        .eq("id", itemId)
        .maybeSingle();

      if (itemResult.error || !itemResult.data) {
        throw new Error(
          itemResult.error?.message ||
          "Could not retrieve this story."
        );
      }

      const item = itemResult.data;

      if (item.article_id) {
        say(
          "newsroomNote",
          "A draft is already linked to this newsroom item. No duplicate was created."
        );

        await loadNewsroomItems();
        return;
      }

      const currentStatus = String(item.status || "").toLowerCase();

      if (!["collected", "pending_review"].includes(currentStatus)) {
        say(
          "newsroomNote",
          "This item is no longer awaiting review."
        );

        await loadNewsroomItems();
        return;
      }

      const title = String(item.original_title || "").trim();
      const summary = String(item.original_summary || "").trim();
      const sourceName = getNewsSourceName(item);
      const sourceUrl = safeHttpUrl(item.original_url);

      if (!title || !sourceUrl) {
        throw new Error(
          "This feed item is missing a valid headline or original URL."
        );
      }

      if (!confirm(
        "Create an UNPUBLISHED DRAFT?\n\n" +
        "This will create a draft article using the RSS headline and summary.\n\n" +
        "You must verify the story, write original reporting, and check usage rights before publishing."
      )) {
        return;
      }

      say("newsroomNote", "Creating unpublished draft...");

      const draftBody = [
        summary ||
          "No summary was supplied by the RSS feed. Add independently verified reporting before publication.",
        "",
        `Source attribution: ${sourceName}`,
        `Original story: ${sourceUrl}`,
        "",
        "EDITORIAL CHECK REQUIRED:",
        "Verify the facts independently, add original reporting, and confirm permission/licensing before publishing."
      ].join("\n");

      const { data: article, error: insertError } = await db
        .from("articles")
        .insert({
          title: title,
          slug: `${slugify(title)}-${Date.now().toString(36)}`.slice(0, 100),
          category: "General",
          excerpt: (
            summary ||
            "RSS item awaiting editorial review."
          ).slice(0, 400),
          body: draftBody,
          author: "Phlexi~News Desk",
          image_url: null,
          status: "draft",
          published_at: null
        })
        .select("id")
        .single();

      if (insertError) throw insertError;

      // Link the new draft only if the item is still awaiting review.
      const { data: linkedItem, error: updateError } = await db
        .from("newsroom_items")
        .update({
          status: "approved",
          article_id: article.id,
          publish_mode: "review"
        })
        .eq("id", itemId)
        .is("article_id", null)
        .in("status", ["collected", "pending_review"])
        .select("id")
        .maybeSingle();

      if (updateError || !linkedItem) {
        console.error(
          "Newsroom linking error:",
          updateError
        );

        // Remove our newly created draft if linking failed.
        const { error: deleteError } = await db
          .from("articles")
          .delete()
          .eq("id", article.id)
          .eq("status", "draft");

        if (deleteError) {
          console.error(
            "Could not remove unlinked draft:",
            deleteError
          );

          say(
            "newsroomNote",
            "The draft was created but could not be linked. Check Articles before trying again. Draft ID: " +
            article.id
          );

        } else {
          say(
            "newsroomNote",
            "The newsroom item changed before approval completed. The unused draft was removed. Refresh and try again."
          );
        }

        await loadNewsroomItems();
        await loadArticles();

        return;
      }

      say(
        "newsroomNote",
        "Success! Draft created and linked. It remains UNPUBLISHED."
      );

      await Promise.all([
        loadNewsroomItems(),
        loadArticles()
      ]);

    } catch (error) {
      console.error("Newsroom approval error:", error);

      say(
        "newsroomNote",
        "Could not create draft: " + error.message
      );

    } finally {
      if (button?.isConnected) {
        button.disabled = false;
      }
    }
  }

  // REJECT NEWSROOM ITEM

  async function rejectNewsroomItem(itemId, button) {
    if (!confirm(
      "Reject this collected story?\n\nIt will remain in newsroom history as rejected."
    )) {
      return;
    }

    button.disabled = true;

    const { data, error } = await db
      .from("newsroom_items")
      .update({
        status: "rejected",
        publish_mode: "review"
      })
      .eq("id", itemId)
      .is("article_id", null)
      .in("status", ["collected", "pending_review"])
      .select("id")
      .maybeSingle();

    if (error) {
      button.disabled = false;

      say(
        "newsroomNote",
        "Could not reject story: " + error.message
      );

      return;
    }

    if (!data) {
      say(
        "newsroomNote",
        "This story has already been processed or is no longer awaiting review."
      );
    } else {
      say("newsroomNote", "Story marked as rejected.");
    }

    await loadNewsroomItems();
  }

  // LOAD NEWSROOM

  async function loadNewsroom() {
    await Promise.all([
      loadNewsroomSources(),
      loadNewsroomItems()
    ]);
  }

  // ADD NEWS SOURCE

  const newsSourceForm = $("newsSourceForm");

  if (newsSourceForm) {
    newsSourceForm.addEventListener("submit", async event => {
      event.preventDefault();

      const button = newsSourceForm.querySelector(
        'button[type="submit"]'
      );

      const sourceName = $("newsSourceName").value.trim();

      const feedUrl = safeHttpUrl(
        $("newsSourceUrl").value.trim()
      );

      const permissionNotes = $("newsSourcePermission").value.trim();

      if (!sourceName || !feedUrl) {
        say(
          "newsSourceNote",
          "Enter a source name and a valid HTTP/HTTPS RSS URL."
        );
        return;
      }

      if (!permissionNotes) {
        say(
          "newsSourceNote",
          "Record the source's permission/licensing status or restrictions before adding it."
        );
        return;
      }

      button.disabled = true;
      button.textContent = "Adding...";

      try {
        const { error } = await db
          .from("newsroom_sources")
          .insert({
            source_name: sourceName,
            feed_url: feedUrl,
            source_type: "rss",
            permission_notes: permissionNotes,
            is_active: false,
            trusted_for_auto: false,
            auto_publish_enabled: false
          });

        if (error) throw error;

        newsSourceForm.reset();

        say(
          "newsSourceNote",
          "Source added successfully. It is inactive until you activate it. Automatic publishing remains OFF."
        );

        await loadNewsroomSources();

      } catch (error) {
        console.error("Add source error:", error);

        say(
          "newsSourceNote",
          "Could not add source: " + error.message
        );

      } finally {
        button.disabled = false;
        button.textContent = "Add News Source";
      }
    });
  }

  $("resetNewsSource")?.addEventListener("click", () => {
    newsSourceForm?.reset();
    say("newsSourceNote", "");
  });

  $("refreshNewsSources")?.addEventListener(
    "click",
    loadNewsroomSources
  );

  $("refreshNewsItems")?.addEventListener(
    "click",
    loadNewsroomItems
  );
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

  // FORMAT NAIRA
  const formatNaira = kobo => {
    const amount = Number(kobo || 0) / 100;

    return new Intl.NumberFormat("en-NG", {
      style: "currency",
      currency: "NGN",
      minimumFractionDigits: 2
    }).format(amount);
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
        createMaintenanceControl(),
        loadWithdrawals(),
        loadNewsroom(),
        loadAdvertisements()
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

    if (!box) return;

    box.textContent = "Loading contact messages...";

    const { data, error } = await db
      .from("contact_messages")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      box.textContent = "Could not load messages: " + error.message;
      console.error("Contact messages error:", error);
      return;
    }

    if (!data?.length) {
      box.innerHTML = `
        <div class="empty-state">
          No contact messages yet.
        </div>
      `;
      return;
    }

    box.innerHTML = data.map(message => `
      <div class="admin-item contact-message-item">

        <div class="contact-message-content">

          <strong>
            ${escapeHtml(message.subject || "No subject")}
            ·
            ${escapeHtml(message.name || "Unknown sender")}
          </strong>

          <small>
            Email: ${escapeHtml(message.email || "No email provided")}
          </small>

          <small>
            Received: ${escapeHtml(formatDate(message.created_at))}
          </small>

          <small>
            Status:
            <b>${message.is_read ? "READ" : "UNREAD"}</b>
          </small>

          <p>${escapeHtml(message.message || "")}</p>

        </div>

        <div class="admin-actions">

          <button
            type="button"
            class="admin-btn light"
            data-copy-email="${escapeHtml(message.id)}">
            Copy Email
          </button>

          <button
            type="button"
            class="admin-btn ${message.is_read ? "light" : "dark"}"
            data-read="${escapeHtml(message.id)}">
            ${message.is_read ? "Mark Unread" : "Mark Read"}
          </button>

        </div>

      </div>
    `).join("");

    // COPY SENDER EMAIL
    box.querySelectorAll("[data-copy-email]").forEach(button => {
      button.addEventListener("click", async () => {

        const message = data.find(
          item => String(item.id) === button.dataset.copyEmail
        );

        if (!message?.email) {
          alert("This message has no email address.");
          return;
        }

        const email = String(message.email).trim();

        try {
          await navigator.clipboard.writeText(email);

          button.textContent = "Copied!";
          button.disabled = true;

          setTimeout(() => {
            if (button.isConnected) {
              button.textContent = "Copy Email";
              button.disabled = false;
            }
          }, 1800);

        } catch (error) {
          console.error("Clipboard error:", error);

          // Fallback for browsers where clipboard access is unavailable.
          const input = document.createElement("textarea");
          input.value = email;
          input.style.position = "fixed";
          input.style.opacity = "0";

          document.body.appendChild(input);
          input.select();

          const copied = document.execCommand("copy");
          input.remove();

          if (copied) {
            button.textContent = "Copied!";
            setTimeout(() => {
              if (button.isConnected) {
                button.textContent = "Copy Email";
              }
            }, 1800);
          } else {
            alert("Could not copy automatically. Email: " + email);
          }
        }
      });
    });

    // MARK READ / UNREAD
    box.querySelectorAll("[data-read]").forEach(button => {
      button.addEventListener("click", async () => {

        const message = data.find(
          item => String(item.id) === button.dataset.read
        );

        if (!message) return;

        button.disabled = true;

        const { error: updateError } = await db
          .from("contact_messages")
          .update({
            is_read: !message.is_read
          })
          .eq("id", message.id);

        if (updateError) {
          alert("Could not update message: " + updateError.message);
          button.disabled = false;
          return;
        }

        await loadMessages();
      });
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

  // READER WITHDRAWAL MANAGEMENT

  let allWithdrawals = [];

  async function loadWithdrawals() {
    const box = $("withdrawalList");

    if (!box) return;

    box.textContent = "Loading withdrawal requests...";
    say("withdrawalNote", "");

    try {
      const { data, error } = await db
        .from("reader_withdrawals")
        .select("*")
        .order("requested_at", { ascending: false });

      if (error) throw error;

      allWithdrawals = data || [];

      const pending = allWithdrawals.filter(
        item => item.status === "pending"
      ).length;

      const approved = allWithdrawals.filter(
        item => item.status === "approved"
      ).length;

      const paid = allWithdrawals.filter(
        item => item.status === "paid"
      ).length;

      say("pendingWithdrawalCount", pending);
      say("approvedWithdrawalCount", approved);
      say("paidWithdrawalCount", paid);

      renderWithdrawals(allWithdrawals);

      say(
        "withdrawalNote",
        "Withdrawal records updated successfully."
      );

    } catch (error) {
      console.error("Withdrawal loading error:", error);

      box.textContent =
        "Could not load withdrawal requests: " + error.message;

      say(
        "withdrawalNote",
        "Check the reader_withdrawals table and administrator SELECT permissions."
      );
    }
  }

  function renderWithdrawals(withdrawals) {
    const box = $("withdrawalList");

    if (!withdrawals.length) {
      box.innerHTML = `
        <div class="empty-state">
          No withdrawal requests have been submitted yet.
        </div>
      `;
      return;
    }

    box.innerHTML = withdrawals.map(item => {
      const status = String(item.status || "unknown").toLowerCase();

      const points = Number(item.points_requested) || 0;

      const amount = formatNaira(item.amount_kobo);

      let actionButtons = "";

      if (status === "pending") {
        actionButtons = `
          <div class="admin-actions">
            <button type="button"
              class="admin-btn"
              data-approve-withdrawal="${escapeHtml(item.id)}">
              Approve
            </button>

            <button type="button"
              class="admin-btn danger-btn"
              data-reject-withdrawal="${escapeHtml(item.id)}">
              Reject
            </button>
          </div>
        `;
      }

      if (status === "approved") {
        actionButtons = `
          <div class="admin-actions">
            <button type="button"
              class="admin-btn"
              data-pay-withdrawal="${escapeHtml(item.id)}">
              Mark as Paid
            </button>
          </div>
        `;
      }

      return `
        <div class="withdrawal-item">

          <h3>Withdrawal Request</h3>

          <span class="withdrawal-status ${escapeHtml(status)}">
            ${escapeHtml(status)}
          </span>

          <div class="withdrawal-details">

            <div>
              <small>Reader ID</small>
              <strong>${escapeHtml(item.reader_id || "Unknown")}</strong>
            </div>

            <div>
              <small>Points Requested</small>
              <strong>${points.toLocaleString("en-NG")} points</strong>
            </div>

            <div>
              <small>Withdrawal Amount</small>
              <strong>${escapeHtml(amount)}</strong>
            </div>

            <div>
              <small>Request Date</small>
              <strong>${escapeHtml(formatDate(item.requested_at))}</strong>
            </div>

            <div>
              <small>Bank Name</small>
              <strong>${escapeHtml(item.bank_name || "Not available")}</strong>
            </div>

            <div>
              <small>Account Name</small>
              <strong>${escapeHtml(item.account_name || "Not available")}</strong>
            </div>

            <div>
              <small>Account Number</small>
              <strong>${escapeHtml(item.account_number || "Not available")}</strong>
            </div>

            <div>
              <small>Bank Code</small>
              <strong>${escapeHtml(item.bank_code || "Not available")}</strong>
            </div>

            <div>
              <small>Processed Date</small>
              <strong>${escapeHtml(formatDate(item.processed_at))}</strong>
            </div>

            <div>
              <small>Paid Date</small>
              <strong>${escapeHtml(formatDate(item.paid_at))}</strong>
            </div>

          </div>

          ${
            item.admin_note
              ? `<p><strong>Admin note:</strong> ${escapeHtml(item.admin_note)}</p>`
              : ""
          }

          ${
            item.payment_reference
              ? `<p><strong>Payment reference:</strong> ${escapeHtml(item.payment_reference)}</p>`
              : ""
          }

          ${actionButtons}

        </div>
      `;
    }).join("");

    // APPROVE WITHDRAWAL
    box.querySelectorAll("[data-approve-withdrawal]").forEach(button => {
      button.addEventListener("click", async () => {
        await approveWithdrawal(button.dataset.approveWithdrawal);
      });
    });

    // REJECT WITHDRAWAL
    box.querySelectorAll("[data-reject-withdrawal]").forEach(button => {
      button.addEventListener("click", async () => {
        await rejectWithdrawal(button.dataset.rejectWithdrawal);
      });
    });

    // MARK WITHDRAWAL AS PAID
    box.querySelectorAll("[data-pay-withdrawal]").forEach(button => {
      button.addEventListener("click", async () => {
        await markWithdrawalPaid(button.dataset.payWithdrawal);
      });
    });
  }

  // APPROVE WITHDRAWAL
  async function approveWithdrawal(withdrawalId) {
    const confirmed = confirm(
      "Approve this withdrawal request?\n\nThe reader's points will be deducted by the secure Supabase approval function."
    );

    if (!confirmed) return;

    say("withdrawalNote", "Approving withdrawal...");

    try {
      const { data, error } = await db.rpc(
        "approve_reader_withdrawal",
        {
          p_withdrawal_id: withdrawalId
        }
      );

      if (error) throw error;

      say(
        "withdrawalNote",
        typeof data === "string"
          ? data
          : "Withdrawal approved successfully."
      );

      await loadWithdrawals();

    } catch (error) {
      console.error("Withdrawal approval error:", error);

      say(
        "withdrawalNote",
        "Approval failed: " + error.message
      );
    }
  }

  // REJECT WITHDRAWAL
  async function rejectWithdrawal(withdrawalId) {
    const note = prompt(
      "Enter a reason for rejecting this withdrawal request:"
    );

    if (note === null) return;

    if (!note.trim()) {
      say(
        "withdrawalNote",
        "Please provide a rejection reason."
      );
      return;
    }

    if (!confirm("Are you sure you want to reject this withdrawal?")) {
      return;
    }

    say("withdrawalNote", "Rejecting withdrawal...");

    try {
      const { data, error } = await db.rpc(
        "reject_reader_withdrawal",
        {
          p_withdrawal_id: withdrawalId,
          p_admin_note: note.trim()
        }
      );

      if (error) throw error;

      say(
        "withdrawalNote",
        typeof data === "string"
          ? data
          : "Withdrawal rejected successfully."
      );

      await loadWithdrawals();

    } catch (error) {
      console.error("Withdrawal rejection error:", error);

      say(
        "withdrawalNote",
        "Rejection failed: " + error.message
      );
    }
  }

  // MARK WITHDRAWAL AS PAID
  async function markWithdrawalPaid(withdrawalId) {
    const reference = prompt(
      "Enter the bank transfer payment reference:"
    );

    if (reference === null) return;

    if (!reference.trim()) {
      say(
        "withdrawalNote",
        "A payment reference is required."
      );
      return;
    }

    if (!confirm(
      "Have you actually transferred the money to the reader's bank account?\n\nOnly continue if payment has been completed."
    )) {
      return;
    }

    say("withdrawalNote", "Recording completed payment...");

    try {
      const { data, error } = await db.rpc(
        "mark_reader_withdrawal_paid",
        {
          p_withdrawal_id: withdrawalId,
          p_payment_reference: reference.trim()
        }
      );

      if (error) throw error;

      say(
        "withdrawalNote",
        typeof data === "string"
          ? data
          : "Payment recorded successfully."
      );

      await loadWithdrawals();

    } catch (error) {
      console.error("Withdrawal payment error:", error);

      say(
        "withdrawalNote",
        "Could not record payment: " + error.message
      );
    }
  }

  // REFRESH WITHDRAWALS
  $("refreshWithdrawals").addEventListener("click", async () => {
    const button = $("refreshWithdrawals");

    button.disabled = true;
    button.textContent = "Refreshing...";

    try {
      await loadWithdrawals();
    } finally {
      button.disabled = false;
      button.textContent = "Refresh Withdrawals ↻";
    }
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
    const { count: websiteViews, error: websiteViewsError } = await db
  .from("website_views")
  .select("id", { count: "exact", head: true });

$("totalWebsiteViews").textContent = websiteViewsError
  ? "Not available"
  : (websiteViews || 0).toLocaleString();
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

    toggle.disabled = false;
  }

  // ADVERTISING MANAGEMENT

  let allAdvertisements = [];

  async function loadAdvertisements() {
    const box = $("advertList");

    if (!box) return;

    box.textContent = "Loading advertisements...";

    try {
      const { data, error } = await db
        .from("advertising_campaigns")
        .select("*")
        .order("created_at", { ascending: false });

      if (error) throw error;

      allAdvertisements = data || [];

      const now = Date.now();

      const active = allAdvertisements.filter(ad =>
        ad.status === "active" &&
        ad.payment_status === "paid" &&
        new Date(ad.starts_at).getTime() <= now &&
        new Date(ad.ends_at).getTime() > now
      );

      const expired = allAdvertisements.filter(ad =>
        new Date(ad.ends_at).getTime() <= now
      );

      const clicks = allAdvertisements.reduce(
        (total, ad) => total + Number(ad.clicks || 0),
        0
      );

      say("activeAdCount", active.length);
      say("expiredAdCount", expired.length);
      say("totalAdClicks", clicks);

      renderAdvertisements();

    } catch (error) {
      console.error("Advertising loading error:", error);

      box.textContent =
        "Could not load advertisements: " + error.message;
    }
  }

  function renderAdvertisements() {
    const box = $("advertList");

    if (!box) return;

    if (!allAdvertisements.length) {
      box.innerHTML = `
        <div class="empty-state">
          No advertising campaigns have been added yet.
        </div>
      `;
      return;
    }

    box.innerHTML = allAdvertisements.map(ad => `
      <div class="admin-item">

        <div>
          <strong>${escapeHtml(ad.advert_title)}</strong>

          <small>
            Advertiser: ${escapeHtml(ad.advertiser_name)}
          </small>

          <small>
            Payment: ${escapeHtml(ad.payment_status.toUpperCase())}
            · Status: ${escapeHtml(ad.status.toUpperCase())}
          </small>

          <small>
            Impressions: ${Number(ad.impressions || 0).toLocaleString()}
            · Clicks: ${Number(ad.clicks || 0).toLocaleString()}
          </small>

          <small>
            Ends: ${escapeHtml(formatDate(ad.ends_at))}
          </small>
        </div>

        <div class="admin-actions">

          <button type="button"
            class="admin-btn light"
            data-edit-advert="${escapeHtml(ad.id)}">
            Edit
          </button>

          <button type="button"
            class="admin-btn light"
            data-toggle-advert="${escapeHtml(ad.id)}">
            ${ad.status === "active" ? "Pause" : "Activate"}
          </button>

          <button type="button"
            class="admin-btn light danger"
            data-delete-advert="${escapeHtml(ad.id)}">
            Remove
          </button>

        </div>

      </div>
    `).join("");

    box.querySelectorAll("[data-edit-advert]").forEach(button => {
      button.onclick = () => {
        const advert = allAdvertisements.find(
          ad => String(ad.id) === button.dataset.editAdvert
        );

        if (advert) editAdvertisement(advert);
      };
    });

    box.querySelectorAll("[data-toggle-advert]").forEach(button => {
      button.onclick = async () => {
        const advert = allAdvertisements.find(
          ad => String(ad.id) === button.dataset.toggleAdvert
        );

        if (!advert) return;

        const nextStatus =
          advert.status === "active" ? "paused" : "active";

        const { error } = await db
          .from("advertising_campaigns")
          .update({ status: nextStatus })
          .eq("id", advert.id);

        if (error) {
          alert(error.message);
        } else {
          await loadAdvertisements();
        }
      };
    });

    box.querySelectorAll("[data-delete-advert]").forEach(button => {
      button.onclick = async () => {
        const advert = allAdvertisements.find(
          ad => String(ad.id) === button.dataset.deleteAdvert
        );

        if (!advert) return;

        if (!confirm("Remove this advertising campaign permanently?")) {
          return;
        }

        const { error } = await db
          .from("advertising_campaigns")
          .delete()
          .eq("id", advert.id);

        if (error) {
          alert(error.message);
        } else {
          await loadAdvertisements();
        }
      };
    });
  }

  // EDIT ADVERTISEMENT
function editAdvertisement(advert) {
$("advertId").value = advert.id;
$("advertiserName").value = advert.advertiser_name;
$("advertTitle").value = advert.advert_title;
$("advertLink").value = advert.destination_url;
$("advertPlacement").value = advert.placement;
$("advertPayment").value = advert.payment_status;
$("advertStatus").value = advert.status;

$("advertImage").required = false;

$("advertDuration").value = "custom";

$("customAdvertDates").classList.remove("hidden");

// Convert saved UTC dates to Nigeria time (UTC+1)
const startDate = new Date(advert.starts_at);
const endDate = new Date(advert.ends_at);

const toNigeriaDateTime = date => {
const nigeriaTime = new Date(
date.getTime() + 60 * 60 * 1000
);

return nigeriaTime.toISOString().slice(0, 16);

};

$("advertStartDate").value =
toNigeriaDateTime(startDate);

$("advertEndDate").value =
toNigeriaDateTime(endDate);

$("advertStartDate").required = true;
$("advertEndDate").required = true;

$("advertNote").textContent =
"Editing advertisement. Leave the image empty to keep the current banner.";

window.scrollTo({ top: 0, behavior: "smooth" });
}

  // ADVERTISEMENT FORM AND BANNER UPLOAD

  const advertForm = $("advertForm");

  // SHOW CUSTOM CAMPAIGN DATES

  $("advertDuration").addEventListener("change", () => {
    const custom = $("advertDuration").value === "custom";

    $("customAdvertDates").classList.toggle("hidden", !custom);

    $("advertStartDate").required = custom;
    $("advertEndDate").required = custom;
  });

  // CLEAR ADVERTISEMENT FORM

  $("resetAdvertForm").addEventListener("click", () => {
    advertForm.reset();

    $("advertId").value = "";
    $("advertImage").required = true;

    $("customAdvertDates").classList.add("hidden");

    $("advertStartDate").required = false;
    $("advertEndDate").required = false;

    say("advertNote", "");
  });

  // UPLOAD ADVERTISEMENT BANNER

  async function uploadAdvertBanner(file) {
    if (!file) return null;

    const allowedTypes = [
      "image/jpeg",
      "image/png",
      "image/webp"
    ];

    if (!allowedTypes.includes(file.type)) {
      throw new Error("Use a JPG, PNG or WebP banner.");
    }

    if (file.size > 5 * 1024 * 1024) {
      throw new Error("Advert banner must not exceed 5 MB.");
    }

    const extension = file.name.split(".").pop().toLowerCase();

    const path = `${Date.now()}-${crypto.randomUUID()}.${extension}`;

    const { error } = await db.storage
      .from("advert-banners")
      .upload(path, file, { upsert: false });

    if (error) throw error;

    return path;
  }

  // CONVERT ADVERTISEMENT DATE AND TIME TO NIGERIAN TIME

function getAdvertDates() {
const duration = $("advertDuration").value;

let start;
let end;

if (duration === "custom") {
const startDateTime = $("advertStartDate").value;
const endDateTime = $("advertEndDate").value;

if (!startDateTime || !endDateTime) {
  throw new Error("Select both campaign start and end dates and times.");
}

// datetime-local values are interpreted as Nigeria local time (UTC+1).
start = new Date(`${startDateTime}:00+01:00`);
end = new Date(`${endDateTime}:00+01:00`);

} else {
start = new Date();

end = new Date(
  start.getTime() +
  Number(duration) * 24 * 60 * 60 * 1000
);

}

if (
Number.isNaN(start.getTime()) ||
Number.isNaN(end.getTime()) ||
end <= start
) {
throw new Error("The campaign end date and time must be after its start date and time.");
}

return {
starts_at: start.toISOString(),
ends_at: end.toISOString()
};
}

  // SAVE ADVERTISEMENT

  advertForm.addEventListener("submit", async event => {
    event.preventDefault();

    const saveButton = advertForm.querySelector(
      'button[type="submit"]'
    );

    saveButton.disabled = true;

    say("advertNote", "Saving advertisement...");

    try {
      const id = $("advertId").value;

      const file = $("advertImage").files[0];

      const existingAdvert = id
        ? allAdvertisements.find(ad => String(ad.id) === id)
        : null;

      if (id && !existingAdvert) {
        throw new Error("Could not find the advertisement being edited.");
      }

      if (!id && !file) {
        throw new Error("Please upload an advert banner.");
      }

      let imagePath = existingAdvert?.image_path || null;

      if (file) {
        imagePath = await uploadAdvertBanner(file);
      }

      const dates = getAdvertDates();

      const payload = {
        advertiser_name: $("advertiserName").value.trim(),
        advert_title: $("advertTitle").value.trim(),
        image_path: imagePath,
        destination_url: $("advertLink").value.trim(),
        placement: $("advertPlacement").value,
        payment_status: $("advertPayment").value,
        status: $("advertStatus").value,
        starts_at: dates.starts_at,
        ends_at: dates.ends_at,
        updated_at: new Date().toISOString()
      };

      if (!payload.advertiser_name || !payload.advert_title) {
        throw new Error("Enter the advertiser name and advert title.");
      }

      if (
        !["http:", "https:"].includes(
          new URL(payload.destination_url).protocol
        )
      ) {
        throw new Error("Enter a valid HTTP or HTTPS destination link.");
      }

      if (!id) {
        payload.created_by = currentAdminId;
      }

      const result = id
        ? await db
            .from("advertising_campaigns")
            .update(payload)
            .eq("id", id)
        : await db
            .from("advertising_campaigns")
            .insert(payload);

      if (result.error) throw result.error;

      say("advertNote", "Advertisement saved successfully!");

      advertForm.reset();

      $("advertId").value = "";
      $("advertImage").required = true;

      $("customAdvertDates").classList.add("hidden");

      $("advertStartDate").required = false;
      $("advertEndDate").required = false;

      await loadAdvertisements();

    } catch (error) {
      console.error("Advertisement save error:", error);

      say(
        "advertNote",
        "Could not save advertisement: " + error.message
      );

    } finally {
      saveButton.disabled = false;
    }
  });

  // REFRESH ADVERTISEMENTS

  $("refreshAdverts").addEventListener("click", async () => {
    const button = $("refreshAdverts");

    button.disabled = true;
    button.textContent = "Refreshing...";

    try {
      await loadAdvertisements();
    } finally {
      button.disabled = false;
      button.textContent = "Refresh Advertisements ↻";
    }
  });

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