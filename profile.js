(() => {
    "use strict";

    const db = window.phlexiSupabase;

    const $ = (id) => document.getElementById(id);

    const loginMessage = $("loginMessage");
    const profileContent = $("profileContent");
    const profileForm = $("profileForm");
    const editSection = $("editSection");
    const profileNote = $("profileNote");

    let currentUser = null;
    let currentProfile = null;
    let viewingOwnProfile = false;

    function showNote(message, success = false) {
        if (!profileNote) return;

        profileNote.textContent = message;
        profileNote.style.color = success ? "#65d68a" : "#d4af37";
    }

    function showMessage(message) {
        if (loginMessage) {
            loginMessage.classList.remove("hidden");

            const paragraph = loginMessage.querySelector("p");

            if (paragraph) {
                paragraph.textContent = message;
            }
        }

        if (profileContent) {
            profileContent.classList.add("hidden");
        }
    }

    function displayProfile(profile) {
        $("profileName").textContent =
            profile.display_name || "Phlexi~News Reader";

        $("profileUsername").textContent =
            "@" + (profile.username || "reader");

        $("profileBio").textContent =
            profile.bio || "No bio added yet.";

        const joinedDate = profile.created_at
            ? new Date(profile.created_at)
            : null;

        $("profileJoined").textContent =
            joinedDate && !Number.isNaN(joinedDate.getTime())
                ? "Member since " +
                  joinedDate.toLocaleDateString("en-NG", {
                      day: "numeric",
                      month: "long",
                      year: "numeric"
                  })
                : "";

        $("profileAvatar").src =
            profile.avatar_url ||
            "https://placehold.co/200x200/222/d4af37?text=Profile";
    }

    async function loadProfile() {
        try {
            if (!db) {
                showMessage("Supabase connection is unavailable.");
                return;
            }

            if (!window.phlexiSupabaseReady) {
                showMessage(
                    "Supabase is not configured. Check your Supabase configuration."
                );
                return;
            }

            const {
                data: authData,
                error: authError
            } = await db.auth.getUser();

            if (authError) {
                console.error("Authentication error:", authError);
                showMessage(
                    "Could not verify your login session: " +
                    authError.message
                );
                return;
            }

            currentUser = authData?.user || null;

            const params = new URLSearchParams(
                window.location.search
            );

            const requestedId =
                params.get("user") || params.get("id");

            const profileId = requestedId || currentUser?.id;

            if (!profileId) {
                showMessage(
                    "No active login session was found. Please log in again."
                );
                return;
            }

            viewingOwnProfile = Boolean(
                currentUser && currentUser.id === profileId
            );

            const {
                data: profile,
                error: profileError
            } = await db
                .from("public_profiles")
                .select(
                    "id, display_name, username, bio, avatar_url, created_at"
                )
                .eq("id", profileId)
                .maybeSingle();

            if (profileError) {
                console.error("Profile database error:", profileError);

                showMessage(
                    "Could not retrieve profile: " +
                    profileError.message
                );

                return;
            }

            if (!profile) {
                showMessage("This reader profile could not be found.");
                return;
            }

            currentProfile = profile;

            displayProfile(profile);

            profileContent.classList.remove("hidden");
            loginMessage.classList.add("hidden");

            $("editProfileBtn").classList.toggle(
                "hidden",
                !viewingOwnProfile
            );

            $("logoutBtn").classList.toggle(
                "hidden",
                !viewingOwnProfile
            );

            if (!viewingOwnProfile) {
                editSection.classList.add("hidden");
            }

            document.title =
                (profile.display_name || "Reader") +
                " | Phlexi~News";

        } catch (error) {
            console.error("Profile loading failed:", error);

            showMessage(
                "Profile loading failed: " +
                (error.message || "Unknown error")
            );
        }
    }

    $("editProfileBtn").addEventListener("click", () => {
        if (!viewingOwnProfile || !currentProfile) return;

        editSection.classList.remove("hidden");

        $("displayName").value =
            currentProfile.display_name || "";

        $("username").value =
            currentProfile.username || "";

        $("bioInput").value =
            currentProfile.bio || "";

        $("avatarFile").value = "";

        showNote("");

        editSection.scrollIntoView({
            behavior: "smooth"
        });
    });

    $("cancelEditBtn").addEventListener("click", () => {
        editSection.classList.add("hidden");
        showNote("");
    });

    profileForm.addEventListener("submit", async (event) => {
        event.preventDefault();

        if (!currentUser || !viewingOwnProfile || !currentProfile) {
            return;
        }

        const displayName = $("displayName").value.trim();

        const username = $("username").value
            .trim()
            .replace(/^@/, "")
            .toLowerCase();

        const bio = $("bioInput").value.trim();
        const file = $("avatarFile").files[0];

        if (!displayName || !username) {
            showNote("Please enter your name and username.");
            return;
        }

        if (!/^[a-z0-9_]{3,25}$/.test(username)) {
            showNote(
                "Username must contain 3–25 letters, numbers or underscores."
            );
            return;
        }

        if (
            file &&
            !["image/jpeg", "image/png", "image/webp"].includes(file.type)
        ) {
            showNote("Please select a JPG, PNG or WEBP image.");
            return;
        }

        if (file && file.size > 5 * 1024 * 1024) {
            showNote("Your picture must be smaller than 5MB.");
            return;
        }

        const saveButton = $("saveProfileBtn");

        saveButton.disabled = true;
        saveButton.textContent = "Saving...";

        try {
            let avatarUrl = currentProfile.avatar_url || null;

            if (file) {
                const extension =
                    file.name.split(".").pop().toLowerCase();

                const filePath =
                    currentUser.id +
                    "/avatar-" +
                    Date.now() +
                    "." +
                    extension;

                const {
                    error: uploadError
                } = await db.storage
                    .from("profile-photos")
                    .upload(filePath, file, {
                        cacheControl: "3600",
                        upsert: false
                    });

                if (uploadError) throw uploadError;

                const {
                    data: imageData
                } = db.storage
                    .from("profile-photos")
                    .getPublicUrl(filePath);

                avatarUrl = imageData.publicUrl;
            }

            const {
                error: updateError
            } = await db
                .from("profiles")
                .update({
                    display_name: displayName,
                    username: username,
                    bio: bio,
                    avatar_url: avatarUrl
                })
                .eq("id", currentUser.id);

            if (updateError) throw updateError;

            const {
                data: updatedProfile,
                error: reloadError
            } = await db
                .from("public_profiles")
                .select(
                    "id, display_name, username, bio, avatar_url, created_at"
                )
                .eq("id", currentUser.id)
                .single();

            if (reloadError) throw reloadError;

            currentProfile = updatedProfile;

            displayProfile(updatedProfile);

            $("avatarFile").value = "";
            editSection.classList.add("hidden");

            showNote(
                "Your profile has been updated successfully!",
                true
            );

        } catch (error) {
            console.error("Profile update failed:", error);

            if (
                error.code === "23505" ||
                error.message?.toLowerCase().includes("duplicate")
            ) {
                showNote("That username is already taken.");
            } else {
                showNote(
                    "Could not save your profile: " +
                    error.message
                );
            }

        } finally {
            saveButton.disabled = false;
            saveButton.textContent = "Save Profile";
        }
    });

    $("logoutBtn").addEventListener("click", async () => {
        if (!viewingOwnProfile || !db) return;

        const { error } = await db.auth.signOut();

        if (error) {
            showNote("Could not log out: " + error.message);
            return;
        }

        window.location.href = "auth.html";
    });

    loadProfile();
})();