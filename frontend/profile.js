/* =========================================================
   ResearchMate · Profile
   Every value comes from the API. Saving returns the server's
   copy, and that copy is what the page (and the sidebar) shows.
========================================================= */

const API_BASE_URL = window.ResearchMateConfig.apiBase.replace(/\/$/, "");

window.addEventListener("storage", event => {
    if (event.key === "rm_access_token" && !event.newValue) {
        window.location.replace("index.html");
    }
});

const $ = id => document.getElementById(id);
const ui = () => window.ResearchMateUI;

const FIELD_IDS = {
    full_name: "fullName",
    email: "email",
    occupation_type: "occupationType",
    occupation_title: "occupationTitle",
    university: "university",
    department: "department",
    student_id: "studentId",
    study_level: "studyLevel",
    bio: "bio"
};

const ROLE_LABELS = {
    student: "Student",
    researcher: "Researcher",
    faculty: "Faculty / Professor",
    professional: "Working professional",
    other: "Member"
};

let originalProfile = null;   // last copy saved on the server
let pendingAvatar = null;     // { blob, previewUrl } while a new picture is being previewed
let signingOut = false;

function getAccessToken() {
    return localStorage.getItem("rm_access_token");
}

function clearSessionAndRedirect() {
    localStorage.removeItem("rm_access_token");
    localStorage.removeItem("rm_refresh_token");
    window.ResearchMateUI && ResearchMateUI.flash("Your session has expired. Please log in again.", "warning", "Signed out");
    window.location.replace("index.html");
}

let refreshPromise = null;

function refreshAccessToken() {
    if (refreshPromise) return refreshPromise;

    refreshPromise = (async () => {
    const refreshToken = localStorage.getItem("rm_refresh_token");
    if (!refreshToken) {
        clearSessionAndRedirect();
        throw new Error("Session expired. Please log in again.");
    }

    const response = await fetch(`${API_BASE_URL}/token/refresh/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refresh: refreshToken })
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.access) {
        clearSessionAndRedirect();
        throw new Error("Session expired. Please log in again.");
    }

    localStorage.setItem("rm_access_token", data.access);
    if (data.refresh) localStorage.setItem("rm_refresh_token", data.refresh);
    return data.access;

    })();

    return refreshPromise.finally(() => {
        refreshPromise = null;
    });
}

async function authenticatedRequest(url, options = {}) {
    let token = getAccessToken();
    if (!token) {
        clearSessionAndRedirect();
        throw new Error("Please log in to access your profile.");
    }

    const makeRequest = currentToken => fetch(url, {
        ...options,
        headers: {
            ...(options.headers || {}),
            Authorization: `Bearer ${currentToken}`,
            ...(options.body instanceof FormData ? {} : { "Content-Type": "application/json" })
        }
    });

    let response = await makeRequest(token);
    if (response.status === 401) {
        token = await refreshAccessToken();
        response = await makeRequest(token);
    }
    if (response.status === 401) {
        clearSessionAndRedirect();
        throw new Error("Session expired. Please log in again.");
    }
    return response;
}

/* =========================================================
   HELPERS
========================================================= */

async function readJson(response) {
    return response.json().catch(() => ({}));
}

function errorText(data, fallback) {
    if (data && typeof data.detail === "string") return data.detail;
    const text = Object.values(data || {}).flat().filter(item => typeof item === "string").join(" ");
    return text || fallback;
}

function setFieldError(id, message) {
    const box = $(id);
    if (!box) return;
    box.textContent = message || "";
    box.hidden = !message;
}

function isStudent() {
    return $("occupationType").value === "student";
}

function readForm() {
    const data = {};
    Object.entries(FIELD_IDS).forEach(([key, id]) => {
        data[key] = ($(id).value || "").trim();
    });
    if (!isStudent()) {
        data.student_id = "";
        data.study_level = "";
    } else {
        data.occupation_title = "";
    }
    return data;
}

function fillForm(profile) {
    Object.entries(FIELD_IDS).forEach(([key, id]) => {
        $(id).value = profile[key] || "";
    });
    $("occupationType").value = profile.occupation_type || "student";
    $("emailNotifications").checked = profile.email_notifications !== false;
    $("researchTips").checked = profile.research_tips !== false;
    syncRoleFields();
    updateBioCount();
}

/* =========================================================
   ROLE-AWARE FIELDS
========================================================= */

function syncRoleFields() {
    const student = isStudent();
    $("studentIdField").hidden = !student;
    $("studyLevelField").hidden = !student;
    $("professionFields").hidden = student;
    $("universityLabel").textContent = student ? "University / institution" : "Organization / institution";
}

function updateBioCount() {
    $("bioCount").textContent = $("bio").value.length;
}

/* =========================================================
   PREVIEW (live while typing, authoritative after saving)
========================================================= */

function roleBadge(form) {
    if (form.occupation_type === "student") {
        return form.study_level ? `Student · ${form.study_level}` : "Student";
    }
    const base = ROLE_LABELS[form.occupation_type] || "Member";
    return form.occupation_title ? `${form.occupation_title}` : base;
}

function completeness(form) {
    const checks = [
        ["name", form.full_name],
        ["email", form.email],
        ["institution", form.university],
        ["department", form.department],
        form.occupation_type === "student"
            ? ["student ID", form.student_id]
            : ["job title", form.occupation_title],
        ["about me", form.bio]
    ];
    const done = checks.filter(([, value]) => value).length;
    return { percent: Math.round((done / checks.length) * 100), missing: checks.filter(([, value]) => !value).map(([name]) => name) };
}

function updatePreview() {
    const form = readForm();
    $("profileNamePreview").textContent = form.full_name || "Add your name";
    $("profileEmailPreview").textContent = form.email || "No email address yet";
    $("profileIdentityBadge").textContent = roleBadge(form);
    $("profileOrgPreview").textContent = [form.university, form.department].filter(Boolean).join(" · ");

    if (!pendingAvatar && !(originalProfile && originalProfile.avatar_url)) {
        window.ResearchMateAvatar.apply($("avatarPreview"), { full_name: form.full_name, username: originalProfile && originalProfile.username });
    }

    const result = completeness(form);
    $("completenessValue").textContent = `${result.percent}%`;
    $("completenessBar").style.width = `${result.percent}%`;
    $("completenessHint").textContent = result.missing.length
        ? `Still to add: ${result.missing.join(", ")}.`
        : "Your profile is complete.";

    $("unsavedNote").hidden = !hasUnsavedChanges();
}

function hasUnsavedChanges() {
    if (!originalProfile) return false;
    const form = readForm();
    return Object.keys(FIELD_IDS).some(key => (form[key] || "") !== (originalProfile[key] || ""));
}

function formatMonth(iso) {
    const date = new Date(iso);
    return Number.isNaN(date.getTime()) ? "–" : date.toLocaleDateString(undefined, { month: "short", year: "numeric" });
}

/* Called with the server's copy of the profile. */
function showProfile(profile) {
    originalProfile = profile;
    fillForm(profile);
    $("usernameBadge").textContent = profile.username || "–";
    $("signedInAs").textContent = profile.full_name ? `${profile.full_name} (@${profile.username})` : `@${profile.username}`;
    $("memberSince").textContent = profile.created_at ? formatMonth(profile.created_at) : "–";
    $("avatarRemove").hidden = !profile.avatar_url;
    updatePreview();
    window.ResearchMateAvatar.apply($("avatarPreview"), profile);
    window.dispatchEvent(new CustomEvent("rm:profile", { detail: profile }));
}

/* =========================================================
   LOAD
========================================================= */

async function loadProfile() {
    try {
        const response = await authenticatedRequest(`${API_BASE_URL}/profile/`);
        const data = await readJson(response);
        if (!response.ok) throw new Error(errorText(data, "Unable to load your profile."));
        showProfile(data);
    } catch (error) {
        console.error("Profile loading error:", error);
        $("profileNamePreview").textContent = "Couldn't load your profile";
        $("profileEmailPreview").textContent = "Check that the server is running, then refresh.";
        ui().toast(error.message || "Unable to load your profile.", "error", "Profile unavailable");
    }
}

/* =========================================================
   SAVE PERSONAL INFORMATION
========================================================= */

async function saveProfile(event) {
    event.preventDefault();
    setFieldError("emailError", "");

    const data = readForm();

    if (!data.full_name) {
        ui().toast("Add your name so it shows up on your profile.", "warning", "Name needed");
        $("fullName").focus();
        return;
    }
    if (!data.email || !$("email").checkValidity()) {
        setFieldError("emailError", "Enter a valid email address.");
        $("email").focus();
        return;
    }

    const button = $("saveProfileButton");
    ui().setLoading(button, true, "Saving...");

    try {
        const response = await authenticatedRequest(`${API_BASE_URL}/profile/`, {
            method: "PATCH",
            body: JSON.stringify(data)
        });
        const saved = await readJson(response);

        if (!response.ok) {
            if (saved.email) setFieldError("emailError", [].concat(saved.email).join(" "));
            throw new Error(errorText(saved, "Unable to update your profile."));
        }

        showProfile(saved);
        ui().toast("Your changes are saved and now show everywhere.", "success", "Profile updated");
    } catch (error) {
        console.error("Profile update error:", error);
        ui().toast(error.message, "error", "Couldn't save your profile");
    } finally {
        ui().setLoading(button, false);
    }
}

async function discardChanges() {
    if (!hasUnsavedChanges()) {
        ui().toast("There's nothing to discard.", "info");
        return;
    }
    const confirmed = await ui().confirm({
        title: "Discard your changes?",
        message: "The form goes back to your last saved information.",
        confirmText: "Discard changes",
        cancelText: "Keep editing",
        tone: "danger"
    });
    if (confirmed) {
        setFieldError("emailError", "");
        showProfile(originalProfile);
    }
}

/* =========================================================
   PREFERENCES
========================================================= */

async function savePreferences() {
    const button = $("savePreferences");
    ui().setLoading(button, true, "Saving...");
    try {
        const response = await authenticatedRequest(`${API_BASE_URL}/profile/`, {
            method: "PATCH",
            body: JSON.stringify({
                email_notifications: $("emailNotifications").checked,
                research_tips: $("researchTips").checked
            })
        });
        const data = await readJson(response);
        if (!response.ok) throw new Error(errorText(data, "Unable to save preferences."));
        originalProfile = { ...originalProfile, email_notifications: data.email_notifications, research_tips: data.research_tips };
        ui().toast("Your preferences are saved.", "success", "Preferences updated");
    } catch (error) {
        ui().toast(error.message, "error", "Couldn't save preferences");
    } finally {
        ui().setLoading(button, false);
    }
}

/* =========================================================
   PASSWORD
========================================================= */

async function changePassword(event) {
    event.preventDefault();
    setFieldError("currentPasswordError", "");
    setFieldError("newPasswordError", "");

    const current = $("currentPassword").value;
    const next = $("newPassword").value;
    const confirm = $("confirmPassword").value;

    if (!current || !next || !confirm) {
        ui().toast("Fill in all three password fields.", "warning", "Missing details");
        return;
    }
    if (next.length < 8) {
        setFieldError("newPasswordError", "Use at least 8 characters.");
        return;
    }
    if (next !== confirm) {
        setFieldError("newPasswordError", "The new passwords don't match.");
        return;
    }

    const button = $("changePasswordButton");
    ui().setLoading(button, true, "Updating...");
    try {
        const response = await authenticatedRequest(`${API_BASE_URL}/profile/change-password/`, {
            method: "POST",
            body: JSON.stringify({ current_password: current, new_password: next })
        });
        const data = await readJson(response);
        if (!response.ok) {
            if (data.current_password) setFieldError("currentPasswordError", [].concat(data.current_password).join(" "));
            if (data.new_password) setFieldError("newPasswordError", [].concat(data.new_password).join(" "));
            throw new Error(errorText(data, "Unable to update your password."));
        }
        $("passwordForm").reset();
        ui().toast("Use your new password the next time you log in.", "success", "Password updated");
    } catch (error) {
        ui().toast(error.message, "error", "Couldn't update the password");
    } finally {
        ui().setLoading(button, false);
    }
}

/* =========================================================
   PROFILE PICTURE
========================================================= */

const AVATAR_SIZE = 512;

/* Center-crop to a square and shrink, so uploads are small and always the same shape. */
function prepareAvatar(file) {
    return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file);
        const image = new Image();
        image.onload = () => {
            const side = Math.min(image.naturalWidth, image.naturalHeight);
            const size = Math.min(AVATAR_SIZE, side);
            const canvas = document.createElement("canvas");
            canvas.width = canvas.height = size;
            const context = canvas.getContext("2d");
            context.drawImage(
                image,
                (image.naturalWidth - side) / 2, (image.naturalHeight - side) / 2, side, side,
                0, 0, size, size
            );
            URL.revokeObjectURL(url);
            const keepAlpha = file.type === "image/png" || file.type === "image/webp";
            canvas.toBlob(
                blob => blob ? resolve(blob) : reject(new Error("The picture could not be processed.")),
                keepAlpha ? "image/png" : "image/jpeg",
                0.9
            );
        };
        image.onerror = () => {
            URL.revokeObjectURL(url);
            reject(new Error("That file isn't a picture we can read."));
        };
        image.src = url;
    });
}

function clearPendingAvatar() {
    if (pendingAvatar) URL.revokeObjectURL(pendingAvatar.previewUrl);
    pendingAvatar = null;
    $("avatarFile").value = "";
    $("avatarActions").hidden = true;
    $("avatarRemove").hidden = !(originalProfile && originalProfile.avatar_url);
    if (originalProfile) window.ResearchMateAvatar.apply($("avatarPreview"), originalProfile);
}

async function chooseAvatar() {
    const file = $("avatarFile").files && $("avatarFile").files[0];
    if (!file) return;

    if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) {
        ui().toast("Choose a JPG, PNG, WebP or GIF picture.", "warning", "Unsupported file");
        $("avatarFile").value = "";
        return;
    }
    if (file.size > 15 * 1024 * 1024) {
        ui().toast("Choose a picture smaller than 15 MB.", "warning", "Picture too large");
        $("avatarFile").value = "";
        return;
    }

    try {
        const blob = await prepareAvatar(file);
        if (pendingAvatar) URL.revokeObjectURL(pendingAvatar.previewUrl);
        pendingAvatar = { blob, previewUrl: URL.createObjectURL(blob) };
        const preview = $("avatarPreview");
        preview.style.backgroundImage = `url("${pendingAvatar.previewUrl}")`;
        preview.classList.add("has-image");
        preview.textContent = "";
        $("avatarActions").hidden = false;
        $("avatarRemove").hidden = true;
    } catch (error) {
        ui().toast(error.message, "error", "Couldn't use that picture");
        clearPendingAvatar();
    }
}

async function saveAvatar() {
    if (!pendingAvatar) return;
    const button = $("avatarSave");
    ui().setLoading(button, true, "Uploading...");

    const form = new FormData();
    form.append("avatar", pendingAvatar.blob, pendingAvatar.blob.type === "image/png" ? "avatar.png" : "avatar.jpg");

    try {
        const response = await authenticatedRequest(`${API_BASE_URL}/profile/`, { method: "PATCH", body: form });
        const data = await readJson(response);
        if (!response.ok) throw new Error(errorText(data, "Unable to upload your picture."));

        URL.revokeObjectURL(pendingAvatar.previewUrl);
        pendingAvatar = null;
        $("avatarFile").value = "";
        $("avatarActions").hidden = true;
        showProfile({ ...originalProfile, ...data });
        ui().toast("Your new picture is live.", "success", "Profile picture updated");
    } catch (error) {
        console.error("Avatar upload error:", error);
        ui().toast(error.message, "error", "Couldn't upload the picture");
    } finally {
        ui().setLoading(button, false);
    }
}

async function removeAvatar() {
    const confirmed = await ui().confirm({
        title: "Remove your profile picture?",
        message: "Your initials will be shown instead. You can add a picture again any time.",
        confirmText: "Remove picture",
        tone: "danger"
    });
    if (!confirmed) return;

    try {
        const response = await authenticatedRequest(`${API_BASE_URL}/profile/`, {
            method: "PATCH",
            body: JSON.stringify({ remove_avatar: true })
        });
        const data = await readJson(response);
        if (!response.ok) throw new Error(errorText(data, "Unable to remove your picture."));
        showProfile({ ...originalProfile, ...data });
        ui().toast("Your picture was removed.", "success", "Picture removed");
    } catch (error) {
        ui().toast(error.message, "error", "Couldn't remove the picture");
    }
}

/* =========================================================
   WIRING
========================================================= */

Object.values(FIELD_IDS).forEach(id => {
    $(id).addEventListener("input", updatePreview);
    $(id).addEventListener("change", updatePreview);
});
$("occupationType").addEventListener("change", () => { syncRoleFields(); updatePreview(); });
$("bio").addEventListener("input", updateBioCount);
$("email").addEventListener("input", () => setFieldError("emailError", ""));

$("profileForm").addEventListener("submit", saveProfile);
$("resetProfileButton").addEventListener("click", discardChanges);
$("savePreferences").addEventListener("click", savePreferences);
$("passwordForm").addEventListener("submit", changePassword);
$("avatarFile").addEventListener("change", chooseAvatar);
$("avatarSave").addEventListener("click", saveAvatar);
$("avatarCancel").addEventListener("click", clearPendingAvatar);
$("avatarRemove").addEventListener("click", removeAvatar);

async function signOut() {
    if (hasUnsavedChanges() || pendingAvatar) {
        const confirmed = await ui().confirm({
            title: "Sign out with unsaved changes?",
            message: "You have changes on this page that haven't been saved. They will be lost.",
            confirmText: "Sign out anyway",
            cancelText: "Stay here",
            tone: "danger"
        });
        if (!confirmed) return;
    }
    signingOut = true;
    ui().setLoading($("signOutButton"), true, "Signing out...");
    await window.ResearchMateSession.signOut();
}

$("signOutButton").addEventListener("click", signOut);

window.addEventListener("beforeunload", event => {
    if (!signingOut && (hasUnsavedChanges() || pendingAvatar)) {
        event.preventDefault();
        event.returnValue = "";
    }
});

document.addEventListener("DOMContentLoaded", loadProfile);
