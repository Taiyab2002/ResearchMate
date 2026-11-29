const API_BASE_URL = "http://127.0.0.1:8000/api";

window.addEventListener("storage", event => {
    if (event.key === "rm_access_token" && !event.newValue) {
        window.location.replace("index.html");
    }
});

const profileForm = document.getElementById("profileForm");
const profileMessage = document.getElementById("profileMessage");
const preferencesMessage = document.getElementById("preferencesMessage");
const saveProfileButton = document.getElementById("saveProfileButton");

const FIELD_IDS = {
    full_name: "fullName",
    university: "university",
    department: "department",
    student_id: "studentId",
    study_level: "studyLevel",
    bio: "bio"
};

const DEFAULT_PROFILE = {
    full_name: "",
    email: "",
    university: "",
    department: "",
    student_id: "",
    study_level: "",
    bio: "",
    email_notifications: true,
    research_tips: true
};

let originalProfile = { ...DEFAULT_PROFILE };

function getAccessToken() {
    return localStorage.getItem("rm_access_token");
}

function clearSessionAndRedirect() {
    localStorage.removeItem("rm_access_token");
    localStorage.removeItem("rm_refresh_token");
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

function getFormProfile() {
    const profile = {};
    Object.entries(FIELD_IDS).forEach(([key, id]) => {
        profile[key] = document.getElementById(id)?.value?.trim() || "";
    });
    profile.email_notifications = document.getElementById("emailNotifications").checked;
    profile.research_tips = document.getElementById("researchTips").checked;
    return profile;
}

function getIdentityLabel(studyLevel) {
    if (!studyLevel) return "ResearchMate Member";
    if (["Student", "Employee", "Researcher", "Faculty / Professor"].includes(studyLevel)) {
        return studyLevel;
    }
    if (studyLevel === "PhD") return "PhD Researcher";
    if (studyLevel === "Other") return "ResearchMate Member";
    return `Student · ${studyLevel}`;
}

function updateProfilePreview() {
    const profile = getFormProfile();
    const name = profile.full_name || "Your Name";
    document.getElementById("profileNamePreview").textContent = name;
    document.getElementById("profileEmailPreview").textContent =
        document.getElementById("email").value || "Email unavailable";

    const initials = name.split(/\s+/).filter(Boolean).slice(0, 2)
        .map(part => part[0].toUpperCase()).join("");
    document.getElementById("avatarPreview").textContent = initials || "?";

    const identity = getIdentityLabel(profile.study_level);
    document.getElementById("profileIdentityBadge").textContent = identity;
    document.getElementById("accountTypeBadge").textContent = identity;

    const complete = Boolean(profile.full_name && profile.university && profile.department);
    const status = document.getElementById("profileStatus");
    status.textContent = complete ? "Complete" : "Incomplete";
    status.className = `badge ${complete ? "text-bg-success" : "text-bg-warning"}`;
}

function setProfileForm(profile) {
    Object.entries(FIELD_IDS).forEach(([key, id]) => {
        document.getElementById(id).value = profile[key] || "";
    });
    document.getElementById("email").value = profile.email || "";
    document.getElementById("emailNotifications").checked = profile.email_notifications !== false;
    document.getElementById("researchTips").checked = profile.research_tips !== false;
    updateProfilePreview();
}

Object.values(FIELD_IDS).forEach(id => {
    document.getElementById(id)?.addEventListener("input", updateProfilePreview);
    document.getElementById(id)?.addEventListener("change", updateProfilePreview);
});

document.getElementById("emailNotifications").addEventListener("change", updateProfilePreview);
document.getElementById("researchTips").addEventListener("change", updateProfilePreview);

function showMessage(element, message, type = "secondary") {
    element.textContent = message;
    element.className = `small mt-3 mb-0 text-${type}`;
}

async function loadProfile() {
    showMessage(profileMessage, "Loading your profile...");
    try {
        const response = await authenticatedRequest(`${API_BASE_URL}/profile/`);
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.detail || "Unable to load profile information.");

        originalProfile = { ...DEFAULT_PROFILE, ...data };
        setProfileForm(originalProfile);
        showMessage(profileMessage, "Profile loaded successfully.", "success");
    } catch (error) {
        console.error("Profile loading error:", error);
        showMessage(profileMessage, error.message || "Unable to load your profile.", "danger");
    }
}

profileForm.addEventListener("submit", async event => {
    event.preventDefault();
    if (!profileForm.reportValidity()) return;

    const profileData = getFormProfile();
    saveProfileButton.disabled = true;
    saveProfileButton.textContent = "Saving...";
    showMessage(profileMessage, "Updating your profile...");

    try {
        const response = await authenticatedRequest(`${API_BASE_URL}/profile/`, {
            method: "PATCH",
            body: JSON.stringify(profileData)
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
            const message = Object.values(data).flat().join(" ");
            throw new Error(message || "Unable to update your profile.");
        }

        originalProfile = { ...DEFAULT_PROFILE, ...data };
        setProfileForm(originalProfile);
        showMessage(profileMessage, "All profile fields have been saved successfully.", "success");
    } catch (error) {
        console.error("Profile update error:", error);
        showMessage(profileMessage, error.message || "Unable to update your profile.", "danger");
    } finally {
        saveProfileButton.disabled = false;
        saveProfileButton.textContent = "Save Changes";
    }
});

profileForm.addEventListener("reset", () => {
    setTimeout(() => {
        setProfileForm(originalProfile);
        showMessage(profileMessage, "Form restored to the last saved information.");
    }, 0);
});

document.getElementById("savePreferences").addEventListener("click", async () => {
    const preferences = {
        email_notifications: document.getElementById("emailNotifications").checked,
        research_tips: document.getElementById("researchTips").checked
    };
    const button = document.getElementById("savePreferences");
    button.disabled = true;
    try {
        const response = await authenticatedRequest(`${API_BASE_URL}/profile/`, {
            method: "PATCH",
            body: JSON.stringify(preferences)
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(Object.values(data).flat().join(" ") || "Unable to save preferences.");
        originalProfile = { ...originalProfile, ...data };
        document.getElementById("emailNotifications").checked = originalProfile.email_notifications !== false;
        document.getElementById("researchTips").checked = originalProfile.research_tips !== false;
        showMessage(preferencesMessage, "Preferences saved successfully.", "success");
    } catch (error) {
        showMessage(preferencesMessage, error.message || "Unable to save preferences.", "danger");
    } finally {
        button.disabled = false;
    }
});

document.addEventListener("DOMContentLoaded", loadProfile);
