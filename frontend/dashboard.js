
const API_BASE = window.ResearchMateConfig.apiBase;

// =====================================
// Authentication
// =====================================

let accessToken = localStorage.getItem("rm_access_token");
let refreshToken = localStorage.getItem("rm_refresh_token");

let refreshPromise = null;

window.addEventListener("storage", event => {
    if (event.key === "rm_access_token") {
        accessToken = event.newValue;
    }

    if (event.key === "rm_refresh_token") {
        refreshToken = event.newValue;
    }

    // অন্য Tab থেকে Logout হলে এই Tab-ও Logout হবে।
    if (
        (event.key === "rm_access_token" ||
         event.key === "rm_refresh_token") &&
        !localStorage.getItem("rm_access_token") &&
        !localStorage.getItem("rm_refresh_token")
    ) {
        window.location.replace("index.html");
    }
});


// =====================================
// Refresh Access Token
// =====================================

function refreshAccessToken() {

    if (refreshPromise) {
        return refreshPromise;
    }

    refreshPromise = (async () => {

        // সবসময় সর্বশেষ Refresh Token ব্যবহার করবে।
        refreshToken = localStorage.getItem("rm_refresh_token");

        if (!refreshToken) {
            throw new Error("Session expired. Please log in again.");
        }

        const response = await fetch(`${API_BASE}token/refresh/`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                refresh: refreshToken
            })
        });

        const data = await response.json().catch(() => null);

        if (!response.ok || !data || !data.access) {
            throw new Error("Session expired. Please log in again.");
        }

        // নতুন Access Token সংরক্ষণ।
        accessToken = data.access;

        localStorage.setItem("rm_access_token", accessToken);

        // Backend Refresh Token Rotate করলে নতুন Token সংরক্ষণ।
        if (data.refresh) {
            refreshToken = data.refresh;

            localStorage.setItem(
                "rm_refresh_token",
                refreshToken
            );
        }

        return accessToken;

    })();

    return refreshPromise.finally(() => {
        refreshPromise = null;
    });
}


// =====================================
// API Helper
// =====================================

async function apiRequest(endpoint, retry = true) {

    // অন্য Tab থেকে Token Update হলে সর্বশেষ Token নেবে।
    accessToken = localStorage.getItem("rm_access_token");

    const response = await fetch(`${API_BASE}${endpoint}`, {
        method: "GET",
        headers: {
            ...(accessToken
                ? { "Authorization": `Bearer ${accessToken}` }
                : {}),
            "Content-Type": "application/json"
        }
    });

    if (response.status === 401 && retry) {

        await refreshAccessToken();

        return apiRequest(endpoint, false);
    }

    if (response.status === 401) {
        throw new Error("Session expired. Please log in again.");
    }

    if (!response.ok) {
        throw new Error(`API request failed: ${response.status}`);
    }

    if (response.status === 204) {
        return null;
    }

    return response.json();
}


// =====================================
// Utility Functions
// =====================================

function getList(data) {

    if (Array.isArray(data)) {
        return data;
    }

    if (data && Array.isArray(data.results)) {
        return data.results;
    }

    return [];
}


function escapeHTML(value) {

    return String(value ?? "").replace(/[&<>"']/g, character => {

        const entities = {
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#039;"
        };

        return entities[character];

    });
}


function formatDate(dateValue) {

    if (!dateValue) {
        return "Recently";
    }

    const date = new Date(dateValue);

    if (Number.isNaN(date.getTime())) {
        return "Recently";
    }

    return date.toLocaleDateString("en-US", {
        year: "numeric",
        month: "short",
        day: "numeric"
    });
}


function getProjectInitials(title) {

    if (!title) {
        return "RP";
    }

    const words = title.trim().split(/\s+/);

    if (words.length === 1) {
        return words[0].substring(0, 2).toUpperCase();
    }

    return (
        words[0][0] + words[1][0]
    ).toUpperCase();
}


function getProgressColor(index) {

    const colors = [
        "blue",
        "purple",
        "green"
    ];

    return colors[index % colors.length];
}


function getProgressFillClass(index) {

    const classes = [
        "",
        "purple-fill",
        "green-fill"
    ];

    return classes[index % classes.length];
}


// =====================================
// Dashboard Summary
// =====================================

function setText(id, value) {
    const el = document.getElementById(id);
    if (el) el.textContent = value;
}

function updateSummary(projects, papers, tasks, notes) {

    const progressOf = project =>
        Math.min(100, Math.max(0, Number(project.progress_percent) || 0));

    const activeProjects = projects.filter(project => progressOf(project) < 100).length;

    setText("activeProjectsCount", activeProjects);
    setText("savedPapersCount", papers.length);

    // Tasks and notes come from their own endpoints; show a dash if one failed.
    if (tasks) {
        const done = tasks.filter(task => task.status === "done").length;
        setText("completedTasksCount", done);
        setText("completedTasksNote", tasks.length
            ? `${done} of ${tasks.length} task${tasks.length === 1 ? "" : "s"} done`
            : "No tasks yet. Add some in Research Studio");
    } else {
        setText("completedTasksCount", "–");
        setText("completedTasksNote", "Tasks are unavailable right now");
    }
    setText("notesCount", notes ? notes.length : "–");

    let averageProgress = null;

    if (projects.length > 0) {
        const totalProgress = projects.reduce(
            (total, project) => total + progressOf(project), 0
        );
        averageProgress = Math.round(totalProgress / projects.length);
    }

    setText("overallProgress",
        averageProgress === null ? "–" : `${averageProgress}%`);

    document.getElementById("overallProgressBar").style.width =
        `${averageProgress || 0}%`;

    setText("progressBadge", projects.length
        ? `${projects.length} project${projects.length === 1 ? "" : "s"}`
        : "No projects yet");
}


function showDashboardOffline() {
    ["activeProjectsCount", "savedPapersCount", "completedTasksCount", "notesCount", "overallProgress"]
        .forEach(id => setText(id, "–"));
    document.getElementById("overallProgressBar").style.width = "0%";
    setText("progressBadge", "Offline");
}


// =====================================
// Display Projects
// =====================================

function renderProjects(projects) {

    const container = document.getElementById("dashboardProjects");

    if (!projects.length) {

        container.innerHTML = `
            <div class="activity-note">
                You haven't created any research projects yet.
                <a href="projects.html">Create your first project</a>.
            </div>
        `;

        return;
    }

    const recentProjects = projects.slice(0, 3);

    container.innerHTML = recentProjects.map((project, index) => {

        const title = escapeHTML(project.title || "Untitled Project");
        const field = escapeHTML(project.field || "Research Project");

        const progress = Math.min(
            100,
            Math.max(0, Number(project.progress_percent) || 0)
        );

        const color = getProgressColor(index);
        const fillClass = getProgressFillClass(index);
        const initials = getProjectInitials(project.title);

        return `
            <div class="project-item">

                <div class="project-mark ${color}">
                    ${escapeHTML(initials)}
                </div>

                <div class="project-info">

                    <h3>${title}</h3>

                    <p>${field}</p>

                    <div class="progress-track">
                        <div
                            class="progress-fill ${fillClass}"
                            style="width: ${progress}%"
                        ></div>
                    </div>

                    <small>${progress}% complete</small>

                </div>

            </div>
        `;

    }).join("");
}


// =====================================
// Recent Activity
// =====================================

function renderActivity(projects, papers) {

    const container = document.getElementById("dashboardActivity");

    const activities = [];

    projects.forEach(project => {

        activities.push({

            title: "Project created",
            description: project.title || "A new research project",
            date: project.created_at,
            type: "project"

        });

    });

    papers.forEach(paper => {

        activities.push({

            title: "Paper added",
            description: paper.title || "A new academic paper",
            date: paper.created_at,
            type: "paper"

        });

    });

    activities.sort((a, b) => {

        return new Date(b.date || 0) - new Date(a.date || 0);

    });

    const recentActivities = activities.slice(0, 5);

    if (!recentActivities.length) {

        container.innerHTML = `
            <div class="activity-note">
                No research activity yet.
                Your projects and saved papers will appear here.
            </div>
        `;

        return;
    }

    container.innerHTML = recentActivities.map(activity => {

        const isProject = activity.type === "project";
        const dotClass = isProject ? "purple-dot" : "blue-dot";

        return `
            <div class="activity-item">

                <span class="activity-dot ${dotClass}"></span>

                <div>

                    <h3>${escapeHTML(activity.title)}</h3>

                    <p>${escapeHTML(activity.description)}</p>

                    <small>${formatDate(activity.date)}</small>

                </div>

            </div>
        `;

    }).join("");
}


// =====================================
// Load Dashboard Data
// =====================================

async function loadDashboard() {

    const projectsContainer =
        document.getElementById("dashboardProjects");

    const activityContainer =
        document.getElementById("dashboardActivity");

    try {

        const [projectsResponse, papersResponse] = await Promise.all([

            apiRequest("projects/"),
            apiRequest("papers/")

        ]);

        const [tasksResult, notesResult] = await Promise.allSettled([
            apiRequest("tasks/"),
            apiRequest("notes/")
        ]);

        const projects = getList(projectsResponse);
        const papers = getList(papersResponse);
        const tasks = tasksResult.status === "fulfilled" ? getList(tasksResult.value) : null;
        const notes = notesResult.status === "fulfilled" ? getList(notesResult.value) : null;

        updateSummary(projects, papers, tasks, notes);
        renderProjects(projects);
        renderActivity(projects, papers);

    } catch (error) {

        console.error("Dashboard loading error:", error);
        showDashboardOffline();

        if (
            error.message.includes("Session expired") ||
            error.message.includes("log in")
        ) {

            localStorage.removeItem("rm_access_token");
            localStorage.removeItem("rm_refresh_token");

            accessToken = null;
            refreshToken = null;

            window.ResearchMateUI && ResearchMateUI.flash("Your session has expired. Please log in again.", "warning", "Signed out");

            window.location.replace("index.html");

            return;
        }

        projectsContainer.innerHTML = `
            <div class="activity-note">
                Unable to load projects.
                Please check your backend server and try again.
            </div>
        `;

        activityContainer.innerHTML = `
            <div class="activity-note">
                Unable to load recent activity.
            </div>
        `;
    }
}


// =====================================
// Sign Out
// =====================================

const logoutButton = document.getElementById("logoutButton");

if (logoutButton) {

    logoutButton.addEventListener("click", async function (event) {

        event.preventDefault();

        if (logoutButton.disabled) return;

        logoutButton.disabled = true;

        const currentRefreshToken =
            localStorage.getItem("rm_refresh_token");

        const currentAccessToken =
            localStorage.getItem("rm_access_token");

        try {

            if (currentRefreshToken) {

                await fetch(`${API_BASE}logout/`, {

                    method: "POST",

                    headers: {
                        "Content-Type": "application/json",
                        ...(currentAccessToken
                            ? {
                                "Authorization": `Bearer ${currentAccessToken}`
                            }
                            : {})
                    },

                    body: JSON.stringify({
                        refresh: currentRefreshToken
                    })

                });
            }

        } catch (error) {

            console.warn(
                "Server-side logout could not be confirmed:",
                error
            );

        } finally {

            localStorage.removeItem("rm_access_token");
            localStorage.removeItem("rm_refresh_token");

            accessToken = null;
            refreshToken = null;

            window.ResearchMateUI && ResearchMateUI.flash("You've been signed out. See you soon.", "info", "Logged out");
            window.location.replace("index.html");
        }
    });
}


// =====================================
// Initialize Dashboard
// =====================================

async function initializeDashboard() {

    // Refresh Token না থাকলে Session Restore সম্ভব নয়।
    refreshToken = localStorage.getItem("rm_refresh_token");

    if (!refreshToken) {

        localStorage.removeItem("rm_access_token");

        window.location.replace("index.html");

        return;
    }

    accessToken = localStorage.getItem("rm_access_token");

    try {

        // Access Token না থাকলে আগে Refresh Token ব্যবহার করবে।
        if (!accessToken) {
            await refreshAccessToken();
        }

        await loadDashboard();

    } catch (error) {

        console.error("Session restoration failed:", error);

        localStorage.removeItem("rm_access_token");
        localStorage.removeItem("rm_refresh_token");

        accessToken = null;
        refreshToken = null;

        window.ResearchMateUI && ResearchMateUI.flash("Your session has expired. Please log in again.", "warning", "Signed out");

        window.location.replace("index.html");
    }
}


// Dashboard চালু
initializeDashboard();
