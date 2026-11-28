(() => {
const db = window.phlexiSupabase;

const loginMessage = document.getElementById("loginMessage");
const profileContent = document.getElementById("profileContent");
const profileForm = document.getElementById("profileForm");
const editSection = document.getElementById("editSection");
const profileNote = document.getElementById("profileNote");

const $ = (id) => document.getElementById(id);

let currentUser = null;
let currentProfile = null;
let viewingOwnProfile = false;

function showNote(message, success = false) {
profileNote.textContent = message;
profileNote.style.color = success ? "#65d68a" : "#d4af37";
}

function showLoginRequired(message) {
loginMessage.classList.remove("hidden");
profileContent.classList.add("hidden");

if (message) {
  loginMessage.querySelector("p").textContent = message;
}

}

function displayProfile(profile) {
$("profileName").textContent =
profile.display_name || "Phlexi~News Reader";

$("profileUsername").textContent =
  "@" + (profile.username || "reader");

$("profileBio").textContent =
  profile.bio || "No bio added yet.";

$("profileJoined").textContent =
  "Member since " +
  new Date(profile.created_at).toLocaleDateString("en-NG", {
    day: "numeric",
    month: "long",
    year: "numeric"
  });

$("profileAvatar").src =
  profile.avatar_url ||
  "https://placehold.co/200x200/222/d4af37?text=Profile";

}

async function loadProfile() {
if (!window.phlexiSupabaseReady || !db) {
showLoginRequired("Supabase is not configured.");
return;
}

const { data: authData } = await db.auth.getUser();
currentUser = authData?.user || null;

const params = new URLSearchParams(window.location.search);
const requestedId = params.get("id");

const profileId = requestedId || currentUser?.id;

if (!profileId) {
  showLoginRequired("Please log in to view your profile.");
  return;
}

viewingOwnProfile =
  Boolean(currentUser && currentUser.id === profileId);

const { data: profile, error } = await db
  .from("public_profiles")
  .select("id, display_name, username, bio, avatar_url, created_at")
  .eq("id", profileId)
  .single();

if (error || !profile) {
  showLoginRequired("This profile could not be found.");
  return;
}

currentProfile = profile;
displayProfile(profile);

profileContent.classList.remove("hidden");
loginMessage.classList.add("hidden");

if (viewingOwnProfile) {
  $("editProfileBtn").classList.remove("hidden");
  $("logoutBtn").classList.remove("hidden");
} else {
  $("editProfileBtn").classList.add("hidden");
  $("logoutBtn").classList.add("hidden");
  editSection.classList.add("hidden");
}

document.title =
  profile.display_name + " | Phlexi~News";

}

$("editProfileBtn").addEventListener("click", () => {
if (!viewingOwnProfile) return;

editSection.classList.remove("hidden");

$("displayName").value = currentProfile.display_name || "";
$("username").value = currentProfile.username || "";
$("bioInput").value = currentProfile.bio || "";

showNote("");

editSection.scrollIntoView({ behavior: "smooth" });

});

$("cancelEditBtn").addEventListener("click", () => {
editSection.classList.add("hidden");
showNote("");
});

profileForm.addEventListener("submit", async (event) => {
event.preventDefault();

if (!currentUser || !viewingOwnProfile) return;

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
  showNote("Username must contain 3–25 letters, numbers or underscores.");
  return;
}

if (file && !["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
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
    const extension = file.name.split(".").pop().toLowerCase();
    const filePath =
      currentUser.id + "/avatar-" + Date.now() + "." + extension;

    const { error: uploadError } = await db.storage
      .from("profile-photos")
      .upload(filePath, file, {
        cacheControl: "3600",
        upsert: false
      });

    if (uploadError) throw uploadError;

    const { data: imageData } = db.storage
      .from("profile-photos")
      .getPublicUrl(filePath);

    avatarUrl = imageData.publicUrl;
  }

  const { error: updateError } = await db
    .from("profiles")
    .update({
      display_name: displayName,
      username,
      bio,
      avatar_url: avatarUrl
    })
    .eq("id", currentUser.id);

  if (updateError) throw updateError;

  const { data: updatedProfile, error: reloadError } = await db
    .from("public_profiles")
    .select("id, display_name, username, bio, avatar_url, created_at")
    .eq("id", currentUser.id)
    .single();

  if (reloadError) throw reloadError;

  currentProfile = updatedProfile;
  displayProfile(updatedProfile);

  $("avatarFile").value = "";
  editSection.classList.add("hidden");

  showNote("Your profile has been updated successfully!", true);

} catch (error) {
  console.error(error);

  if (
    error.code === "23505" ||
    error.message?.toLowerCase().includes("duplicate")
  ) {
    showNote("That username is already taken.");
  } else {
    showNote("Could not save your profile: " + error.message);
  }
} finally {
  saveButton.disabled = false;
  saveButton.textContent = "Save Profile";
}

});

$("logoutBtn").addEventListener("click", async () => {
if (!viewingOwnProfile) return;

await db.auth.signOut();
window.location.href = "auth.html";

});

loadProfile();
})();