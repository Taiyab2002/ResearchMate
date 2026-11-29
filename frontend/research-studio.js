
(() => {
"use strict";

// =====================================
// Configuration & State
// =====================================

const API_BASE = "http://127.0.0.1:8000/api/";

window.addEventListener("storage", event => {
    if (event.key === "rm_access_token" && !event.newValue) {
        window.location.replace("index.html");
    }
});

function getCurrentUserScope() {
    const token = localStorage.getItem("rm_access_token") || "";
    try {
        const payload = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
        const decoded = JSON.parse(atob(payload));
        return String(decoded.user_id || decoded.user || decoded.sub || "default");
    } catch {
        return "default";
    }
}

const USER_SCOPE = getCurrentUserScope();
const SHOULD_MIGRATE_LEGACY =
    USER_SCOPE !== "default" &&
    !localStorage.getItem("researchmate-studio-legacy-migrated");
const KEY = `researchmate-studio-v1:${USER_SCOPE}`;
const PROJECT_KEY = `researchmate-studio-active-project:${USER_SCOPE}`;
const CHAT_KEY = `researchmate-studio-conversations:${USER_SCOPE}`;

const $ = id => document.getElementById(id);

let accessToken = localStorage.getItem("rm_access_token");
let refreshToken = localStorage.getItem("rm_refresh_token");

let projects = [];
let papers = [];

let selectedProjectId = null;
let milestones = [];
let matrix = [];
let tasks = [];
let events = [];

let conversationId = null;
let chatMessages = [];

let apiReady = false;
let loadingProjectData = false;

const defaults = {
    milestones: [
        { id: 1, title: "Define research question", date: "", done: true },
        { id: 2, title: "Screen relevant papers", date: "", done: false },
        { id: 3, title: "Draft literature review", date: "", done: false }
    ],
    compare: [
        {
            id: 1,
            title: "Study A (sample)",
            method: "Literature review",
            sample: "Published studies",
            finding: "Summarize key themes",
            limitation: "Replace with verified details"
        },
        {
            id: 2,
            title: "Study B (sample)",
            method: "Survey",
            sample: "Study participants",
            finding: "Record reported outcome",
            limitation: "Check sample and scope"
        }
    ],
    matrix: [
        {
            id: 1,
            study: "Example study (2024)",
            objective: "Investigate the topic",
            method: "Review / sample",
            finding: "Record verified result",
            gap: "Validate using the paper"
        }
    ],
    tasks: [
        {
            id: 1,
            title: "Collect relevant papers",
            priority: "High",
            due: "",
            status: "To do"
        },
        {
            id: 2,
            title: "Review abstracts",
            priority: "Medium",
            due: "",
            status: "In progress"
        },
        {
            id: 3,
            title: "Set research objectives",
            priority: "Low",
            due: "",
            status: "Done"
        }
    ],
    events: [
        { id: 1, title: "Review research question", date: "", type: "Milestone" }
    ],
    topics: [
        {
            id: 1,
            name: "Central research topic",
            parent: null,
            gap: "Which populations or settings are underrepresented?"
        },
        {
            id: 2,
            name: "Methods and evidence",
            parent: 1,
            gap: "Which methods produce comparable evidence?"
        },
        {
            id: 3,
            name: "Limitations and future work",
            parent: 1,
            gap: "Which limitations recur across the papers?"
        }
    ],
    chat: []
};

let state;

try {
    const scopedState = localStorage.getItem(KEY);
    const legacyState = SHOULD_MIGRATE_LEGACY
        ? localStorage.getItem("researchmate-studio-v1")
        : null;
    state = JSON.parse(scopedState || legacyState) || structuredClone(defaults);
} catch (error) {
    state = JSON.parse(JSON.stringify(defaults));
}

if (!state.compare) state.compare = defaults.compare;
if (!state.topics) state.topics = defaults.topics;

if (SHOULD_MIGRATE_LEGACY) {
    localStorage.setItem("researchmate-studio-legacy-migrated", "true");
}

// Preserve existing browser data. Backend-backed collections are
// loaded separately and are never silently overwritten.

const save = () => {
    try {
        localStorage.setItem(KEY, JSON.stringify(state));
    } catch (error) {
        toast("Could not save browser-based data.", "warning");
    }

    updateCompletion();
};

const toast = (message, type = "success") => {
    if (window.ResearchMateUI?.toast) {
        window.ResearchMateUI.toast(message, type);
    } else {
        console.log(message);
    }
};

const esc = value =>
    String(value ?? "").replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    }[character]));

const empty = message =>
    `<div class="rm-empty">${esc(message)}</div>`;

const getList = data => {
    if (Array.isArray(data)) return data;
    if (Array.isArray(data?.results)) return data.results;
    return [];
};

function handleSessionError(error) {
    if (!error.message.includes("Session expired")) return false;

    localStorage.removeItem("rm_access_token");
    localStorage.removeItem("rm_refresh_token");

    alert("Your session has expired. Please log in again.");
    window.location.replace("index.html");

    return true;
}


// =====================================
// Authentication & API Helper
// =====================================

let refreshPromise = null;

function refreshAccessToken() {
    if (refreshPromise) return refreshPromise;

    refreshPromise = (async () => {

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

    if (!response.ok || !data?.access) {
        throw new Error("Session expired. Please log in again.");
    }

    accessToken = data.access;

    localStorage.setItem("rm_access_token", accessToken);

    // Supports refresh-token rotation if enabled by the backend.
    if (data.refresh) {
        refreshToken = data.refresh;
        localStorage.setItem("rm_refresh_token", refreshToken);
    }

    return accessToken;

    })();

    return refreshPromise.finally(() => {
        refreshPromise = null;
    });
}


async function apiRequest(endpoint, options = {}, retry = true) {

    const response = await fetch(`${API_BASE}${endpoint}`, {
        ...options,
        headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${accessToken}`,
            ...(options.headers || {})
        }
    });

    if (response.status === 401 && retry) {
        await refreshAccessToken();
        return apiRequest(endpoint, options, false);
    }

    if (response.status === 401) {
        throw new Error("Session expired. Please log in again.");
    }

    if (response.status === 204) {
        return null;
    }

    const data = await response.json().catch(() => null);

    if (!response.ok) {

        let message = "Something went wrong.";

        if (data) {
            message = Object.entries(data)
                .map(([key, value]) => {
                    return `${key}: ${
                        Array.isArray(value)
                            ? value.join(", ")
                            : typeof value === "object"
                                ? JSON.stringify(value)
                                : value
                    }`;
                })
                .join("\n");
        }

        throw new Error(message);
    }

    return data;
}


function ensureAuthentication() {

    if (!accessToken || !refreshToken) {
        window.location.replace("index.html");
        return false;
    }

    return true;
}


// =====================================
// Project Selector
// =====================================

function renderProjectSelector() {

    const select = $("studioProjectSelect");

    if (!select) return;

    if (!projects.length) {
        select.innerHTML = `<option value="">No research projects found</option>`;
        select.disabled = true;

        $("studioProjectStatus").textContent =
            "Create a research project first from My Projects.";

        return;
    }

    select.disabled = false;

    select.innerHTML =
        `<option value="">Select a research project</option>` +
        projects.map(project => `
            <option value="${project.id}">
                ${esc(project.title)}
            </option>
        `).join("");

    const savedId = localStorage.getItem(PROJECT_KEY) ||
        (SHOULD_MIGRATE_LEGACY
            ? localStorage.getItem("researchmate-studio-active-project")
            : null);

    const available = projects.find(
        project => String(project.id) === String(savedId)
    );

    selectedProjectId = available
        ? Number(available.id)
        : Number(projects[0].id);

    select.value = String(selectedProjectId);

    localStorage.setItem(PROJECT_KEY, selectedProjectId);

    $("studioProjectStatus").textContent =
        "Project selected. Its related research data will load below.";
}


async function loadProjects() {

    try {

        const response = await apiRequest("projects/");

        projects = getList(response);

        renderProjectSelector();

        if (!selectedProjectId) {
            return;
        }

        await loadProjectWorkspace();

    } catch (error) {

        console.error("Project loading error:", error);

        if (handleSessionError(error)) return;

        $("studioProjectStatus").textContent =
            "Unable to load projects: " + error.message;
    }
}


$("studioProjectSelect").addEventListener("change", async event => {

    const id = Number(event.target.value);

    if (!id) return;

    selectedProjectId = id;

    localStorage.setItem(PROJECT_KEY, id);

    await loadProjectWorkspace();
});


// =====================================
// Load Project Workspace
// =====================================

async function loadProjectWorkspace() {

    if (!selectedProjectId || loadingProjectData) return;

    loadingProjectData = true;

    $("studioProjectStatus").textContent =
        "Loading selected project data...";

    try {

        // Load papers first so matrix rows can resolve their source-paper titles.
        await loadPapers();

        await Promise.all([
            loadMilestones(),
            loadMatrix(),
            loadTasks(),
            loadEvents()
        ]);

        await loadConversation();

        $("studioProjectStatus").textContent =
            "Workspace synchronized with the selected project.";

        updateCompletion();

    } catch (error) {

        console.error("Workspace loading error:", error);

        if (handleSessionError(error)) return;

        $("studioProjectStatus").textContent =
            "Some project data could not be loaded: " + error.message;

        toast("Unable to load all project data.", "warning");

    } finally {

        loadingProjectData = false;
    }
}


// =====================================
// Project Milestones
// =====================================

async function loadMilestones() {

    const response = await apiRequest("milestones/");

    milestones = getList(response).filter(
        item => Number(item.project) === selectedProjectId
    );

    renderMilestones();
}


function renderMilestones() {

    const completed = milestones.filter(
        item => item.status === "completed"
    ).length;

    $("milestoneCount").textContent = milestones.length;
    $("milestoneDone").textContent = completed;

    $("milestonePercent").textContent =
        (milestones.length
            ? Math.round(completed / milestones.length * 100)
            : 0) + "%";

    $("milestoneList").innerHTML = milestones.length
        ? milestones.map(item => `
            <div class="rm-milestone">

                <input
                    type="checkbox"
                    data-milestone="${item.id}"
                    ${item.status === "completed" ? "checked" : ""}
                    aria-label="Mark ${esc(item.title)} complete"
                >

                <div class="rm-milestone-main">
                    <strong class="${
                        item.status === "completed" ? "rm-done-text" : ""
                    }">${esc(item.title)}</strong>

                    <small>
                        ${item.target_date
                            ? "Target: " + esc(item.target_date)
                            : "No target date set"}
                    </small>
                </div>

                <button
                    class="rm-icon-btn"
                    data-delete-milestone="${item.id}"
                    aria-label="Delete milestone"
                >×</button>

            </div>
        `).join("")
        : empty("Add your first milestone to start tracking progress.");

    updateCompletion();
}


$("milestoneForm").addEventListener("submit", async event => {

    event.preventDefault();

    if (!selectedProjectId) {
        return toast("Select a research project first.", "warning");
    }

    const title = $("milestoneTitle").value.trim();

    if (!title) return;

    const payload = {
        project: selectedProjectId,
        title,
        description: "",
        status: "pending",
        target_date: $("milestoneDate").value || null,
        sequence: milestones.length + 1
    };

    try {

        await apiRequest("milestones/", {
            method: "POST",
            body: JSON.stringify(payload)
        });

        event.target.reset();

        await loadMilestones();

        await loadProjectsProgress();

        toast("Milestone added.");

    } catch (error) {

        if (handleSessionError(error)) return;

        toast("Unable to add milestone: " + error.message, "warning");
    }
});


$("milestoneList").addEventListener("change", async event => {

    const id = event.target.dataset.milestone;

    if (!id) return;

    const item = milestones.find(
        milestone => String(milestone.id) === String(id)
    );

    if (!item) return;

    const status = event.target.checked
        ? "completed"
        : "pending";

    try {

        await apiRequest(`milestones/${id}/`, {
            method: "PATCH",
            body: JSON.stringify({ status })
        });

        await loadMilestones();

        await loadProjectsProgress();

        toast("Milestone updated.");

    } catch (error) {

        if (handleSessionError(error)) return;

        toast("Unable to update milestone: " + error.message, "warning");

        renderMilestones();
    }
});


$("milestoneList").addEventListener("click", async event => {

    const button = event.target.closest("[data-delete-milestone]");

    if (!button) return;

    const id = button.dataset.deleteMilestone;

    if (!confirm("Delete this milestone?")) return;

    try {

        await apiRequest(`milestones/${id}/`, {
            method: "DELETE"
        });

        await loadMilestones();

        await loadProjectsProgress();

        toast("Milestone deleted.");

    } catch (error) {

        if (handleSessionError(error)) return;

        toast("Unable to delete milestone: " + error.message, "warning");
    }
});


async function loadProjectsProgress() {

    try {

        const response = await apiRequest("projects/");

        projects = getList(response);

    } catch (error) {
        console.error("Project progress refresh error:", error);
    }
}


// =====================================
// Paper Library
// =====================================

async function loadPapers() {

    const response = await apiRequest("papers/");

    papers = getList(response).filter(
        paper => Number(paper.project) === selectedProjectId
    );

    renderPaperSelectors();
}


function renderPaperSelectors() {

    const chatSelect = $("chatPaperSelect");
    const matrixSelect = $("matrixPaper");

    chatSelect.innerHTML = papers.length
        ? papers.map(paper => `
            <option value="${paper.id}">
                ${esc(paper.title)}
            </option>
        `).join("")
        : `<option value="">No papers found in this project</option>`;

    matrixSelect.innerHTML =
        `<option value="">Select a paper</option>` +
        papers.map(paper => `
            <option value="${paper.id}">
                ${esc(paper.title)}
            </option>
        `).join("");

    chatSelect.disabled = !papers.length;
    matrixSelect.disabled = !papers.length;
}


// =====================================
// Ask Your Papers
// =====================================

function getSelectedPaperIds() {

    return Array.from($("chatPaperSelect").selectedOptions)
        .map(option => Number(option.value))
        .filter(Boolean);
}


function getConversationStorage() {

    try {
        const scoped = localStorage.getItem(CHAT_KEY);
        const legacy = SHOULD_MIGRATE_LEGACY
            ? localStorage.getItem("researchmate-studio-conversations")
            : null;
        return JSON.parse(scoped || legacy) || {};
    } catch (error) {
        return {};
    }
}


function saveConversationStorage() {

    const storage = getConversationStorage();

    storage[selectedProjectId] = conversationId;

    localStorage.setItem(CHAT_KEY, JSON.stringify(storage));
}


async function loadConversation() {

    const storage = getConversationStorage();

    conversationId = storage[selectedProjectId] || null;

    chatMessages = [];

    if (!conversationId) {
        renderChat();
        return;
    }

    try {

        const response = await apiRequest(
            `conversations/${conversationId}/`
        );

        if (response && response.id) {
            chatMessages = response.messages || [];
        } else {
            conversationId = null;
        }

    } catch (error) {

        console.warn("Conversation could not be loaded:", error);

        conversationId = null;

        const updated = getConversationStorage();
        delete updated[selectedProjectId];

        localStorage.setItem(CHAT_KEY, JSON.stringify(updated));
    }

    renderChat();
}


async function ensureConversation() {

    const paperIds = getSelectedPaperIds();

    if (!paperIds.length) {
        throw new Error("Select at least one paper first.");
    }

    if (!conversationId) {

        const response = await apiRequest("conversations/", {
            method: "POST",
            body: JSON.stringify({
                title: "Research Studio Conversation",
                paper_ids: paperIds
            })
        });

        conversationId = response.id;

        saveConversationStorage();

    } else {

        await apiRequest(`conversations/${conversationId}/`, {
            method: "PATCH",
            body: JSON.stringify({
                paper_ids: paperIds
            })
        });
    }
}


function renderChat() {

    const wrap = $("chatMessages");

    const welcome = `
        <div class="rm-chat-bubble assistant">
            Hi! Select your research papers and ask a question about their content.
        </div>
    `;

    wrap.innerHTML = welcome + chatMessages.map(message => {

        const role = message.role === "user"
            ? "user"
            : "assistant";

        const content = message.content || message.text || "";

        return `
            <div class="rm-chat-bubble ${role}">
                ${esc(content)}
            </div>
        `;

    }).join("");

    wrap.scrollTop = wrap.scrollHeight;
}


async function sendChat(question) {

    question = question.trim();

    if (!question) return;

    if (!selectedProjectId) {
        return toast("Select a research project first.", "warning");
    }

    const button = $("chatForm").querySelector("button");

    button.disabled = true;
    button.textContent = "Thinking...";

    chatMessages.push({
        role: "user",
        content: question
    });

    renderChat();

    try {

        await ensureConversation();

        const response = await apiRequest(
            `conversations/${conversationId}/ask/`,
            {
                method: "POST",
                body: JSON.stringify({
                    question
                })
            }
        );

        // Backend ask action returns a serialized ResearchMessage directly
        // (role/content/evidence), rather than assistant_message/message.
        if (response?.role && response?.content) {
            chatMessages.push({
                role: response.role,
                content: response.content,
                evidence: response.evidence || []
            });
        } else if (response?.assistant_message) {
            chatMessages.push(response.assistant_message);
        } else if (response?.message) {
            chatMessages.push({
                role: "assistant",
                content: response.message
            });
        }

        // Keep the original response evidence visible.
        if (response?.evidence?.length) {
            chatMessages.push({
                role: "assistant",
                content: "Sources: " + response.evidence
                    .map(item => item.paper_title || item.title || "Selected paper")
                    .join(", ")
            });
        }

        renderChat();

        toast("Research answer received.");

    } catch (error) {

        if (handleSessionError(error)) return;

        chatMessages.push({
            role: "assistant",
            content: "Unable to get an answer: " + error.message
        });

        renderChat();

        toast("Ask Your Papers failed.", "warning");

    } finally {

        button.disabled = false;
        button.textContent = "Send ↗";

        $("chatInput").value = "";
    }
}


$("chatForm").addEventListener("submit", event => {

    event.preventDefault();

    sendChat($("chatInput").value);
});


document.querySelectorAll("[data-prompt]").forEach(button => {

    button.addEventListener("click", () => {
        sendChat(button.dataset.prompt);
    });
});


// =====================================
// Literature Review Matrix
// =====================================

async function loadMatrix() {

    const response = await apiRequest("literature-matrix/");

    matrix = getList(response).filter(
        item => Number(item.project) === selectedProjectId
    );

    renderMatrix();
}


function getPaperTitle(paperId) {

    const paper = papers.find(
        item => Number(item.id) === Number(paperId)
    );

    if (!paper) return "Unknown paper";

    const author = paper.authors ? ` · ${paper.authors}` : "";
    const year = paper.year ? ` (${paper.year})` : "";

    return `${paper.title}${author}${year}`;
}


function renderMatrix() {

    const query = $("matrixSearch").value.toLowerCase();

    const filtered = matrix.filter(item => {

        const paperTitle = getPaperTitle(item.paper);

        const text = [
            paperTitle,
            item.notes,
            item.research_question,
            item.methodology,
            item.dataset_sample,
            item.key_findings,
            item.research_gap,
            item.limitations
        ].join(" ").toLowerCase();

        return text.includes(query);
    });

    $("matrixBody").innerHTML = filtered.length
        ? filtered.map(item => `
            <tr data-id="${item.id}">

                <td>
                    <strong>${esc(item.notes || getPaperTitle(item.paper))}</strong>
                    <small class="d-block rm-note">${esc(getPaperTitle(item.paper))}</small>
                </td>

                <td>
                    <input
                        data-field="research_question"
                        aria-label="Objective"
                        value="${esc(item.research_question)}"
                    >
                </td>

                <td>
                    <input
                        data-field="methodology"
                        aria-label="Method"
                        value="${esc(item.methodology)}"
                    >
                </td>

                <td>
                    <input
                        data-field="key_findings"
                        aria-label="Key finding"
                        value="${esc(item.key_findings)}"
                    >
                </td>

                <td>
                    <input
                        data-field="research_gap"
                        aria-label="Gap or limitation"
                        value="${esc(item.research_gap || item.limitations)}"
                    >
                </td>

                <td>
                    <button
                        class="rm-icon-btn"
                        data-delete-matrix="${item.id}"
                        aria-label="Delete study"
                    >×</button>
                </td>

            </tr>
        `).join("")
        : `<tr><td colspan="6">${empty(
            "No matching studies. Add a study or change your filter."
        )}</td></tr>`;
}


$("matrixForm").addEventListener("submit", async event => {

    event.preventDefault();

    if (!selectedProjectId) {
        return toast("Select a research project first.", "warning");
    }

    const paperId = Number($("matrixPaper").value);

    if (!paperId) {
        return toast("Select a source paper.", "warning");
    }

    const paper = papers.find(item => Number(item.id) === paperId);

    if (!paper) {
        return toast("The selected paper is not available.", "warning");
    }

    const study = $("matrixStudy").value.trim();

    const payload = {
        paper: paperId,
        project: selectedProjectId,
        research_question: $("matrixObjective").value.trim(),
        methodology: $("matrixMethod").value.trim(),
        key_findings: $("matrixFinding").value.trim(),
        research_gap: $("matrixGap").value.trim(),
        limitations: $("matrixGap").value.trim(),
        dataset_sample: "",
        notes: study
    };

    try {

        await apiRequest("literature-matrix/", {
            method: "POST",
            body: JSON.stringify(payload)
        });

        event.target.reset();

        await loadMatrix();

        toast("Study added to the literature matrix.");

    } catch (error) {

        if (handleSessionError(error)) return;

        toast("Unable to save matrix entry: " + error.message, "warning");
    }
});


$("matrixSearch").addEventListener("input", renderMatrix);


$("matrixBody").addEventListener("change", async event => {

    const field = event.target.dataset.field;

    if (!field) return;

    const row = event.target.closest("tr");

    const item = matrix.find(
        entry => String(entry.id) === String(row?.dataset.id)
    );

    if (!item) return;

    const payload = {
        [field]: event.target.value
    };

    try {

        await apiRequest(`literature-matrix/${item.id}/`, {
            method: "PATCH",
            body: JSON.stringify(payload)
        });

        await loadMatrix();

        toast("Matrix entry updated.");

    } catch (error) {

        if (handleSessionError(error)) return;

        toast("Unable to update matrix: " + error.message, "warning");

        renderMatrix();
    }
});


$("matrixBody").addEventListener("click", async event => {

    const button = event.target.closest("[data-delete-matrix]");

    if (!button) return;

    const id = button.dataset.deleteMatrix;

    if (!confirm("Delete this literature matrix entry?")) return;

    try {

        await apiRequest(`literature-matrix/${id}/`, {
            method: "DELETE"
        });

        await loadMatrix();

        toast("Matrix entry deleted.");

    } catch (error) {

        if (handleSessionError(error)) return;

        toast("Unable to delete matrix entry: " + error.message, "warning");
    }
});


$("exportMatrix").addEventListener("click", () => {

    const columns = [
        "Study / author",
        "Source paper",
        "Objective",
        "Method",
        "Key finding",
        "Research gap"
    ];

    const rows = matrix.map(item => [
        item.notes || "",
        getPaperTitle(item.paper),
        item.research_question,
        item.methodology,
        item.key_findings,
        item.research_gap
    ]);

    const csv = [
        columns,
        ...rows
    ].map(row =>
        row.map(value =>
            `"${String(value ?? "").replace(/"/g, '""')}"`
        ).join(",")
    ).join("\r\n");

    const url = URL.createObjectURL(
        new Blob(["\ufeff" + csv], {
            type: "text/csv;charset=utf-8;"
        })
    );

    const anchor = document.createElement("a");

    anchor.href = url;
    anchor.download = "researchmate-literature-matrix.csv";
    anchor.click();

    URL.revokeObjectURL(url);

    toast("Matrix CSV exported.");
});


// =====================================
// Paper Comparison Studio
// =====================================

function renderCompare() {

    $("compareBody").innerHTML = state.compare.map(item => `
        <tr data-id="${item.id}">

            ${["title", "method", "sample", "finding", "limitation"]
                .map(field => `
                    <td>
                        <input
                            data-field="${field}"
                            aria-label="${field}"
                            value="${esc(item[field])}"
                        >
                    </td>
                `).join("")}

            <td>
                <button
                    class="rm-icon-btn"
                    data-delete-compare="${item.id}"
                    aria-label="Remove paper"
                >×</button>
            </td>

        </tr>
    `).join("") || `
        <tr><td colspan="6">${empty("Add a paper to begin comparing.")}</td></tr>
    `;
}


$("addCompareRow").addEventListener("click", () => {

    state.compare.push({
        id: Date.now(),
        title: "New paper",
        method: "",
        sample: "",
        finding: "",
        limitation: ""
    });

    save();
    renderCompare();

    toast("Comparison row added.");
});


$("compareBody").addEventListener("change", event => {

    const row = event.target.closest("tr");

    const item = state.compare.find(
        entry => String(entry.id) === String(row?.dataset.id)
    );

    if (item && event.target.dataset.field) {

        item[event.target.dataset.field] = event.target.value;

        save();
    }
});


$("compareBody").addEventListener("click", event => {

    const button = event.target.closest("[data-delete-compare]");

    if (!button) return;

    state.compare = state.compare.filter(
        item => String(item.id) !== button.dataset.deleteCompare
    );

    save();
    renderCompare();
});


// =====================================
// Citation Builder
// =====================================

function parseCitationDetails(value) {

    const details = value.trim();

    const result = {
        volume: "",
        issue: "",
        pages: "",
        doi: ""
    };

    const doiMatch = details.match(/10\.\d{4,9}\/[^\s]+/i);

    if (doiMatch) {
        result.doi = doiMatch[0].replace(/[.,;]+$/, "");
    }

    const volumeMatch = details.match(
        /(\d+)\s*\(\s*(\d+)\s*\)\s*,?\s*([\d–—-]+)?/
    );

    if (volumeMatch) {
        result.volume = volumeMatch[1];
        result.issue = volumeMatch[2];
        result.pages = volumeMatch[3] || "";
    } else if (details && !result.doi) {
        result.pages = details;
    }

    return result;
}


function generateCitationPreview() {

    const type = $("citeType").value;
    const authors = $("citeAuthors").value.trim();
    const year = $("citeYear").value.trim();
    const title = $("citeTitle").value.trim();
    const publisher = $("citePublisher").value.trim();
    const details = $("citeDetails").value.trim();
    const style = $("citeStyle").value;

    const parsed = parseCitationDetails(details);

    if (style === "APA") {

        if (type === "book") {
            return `${authors} (${year}). ${title}. ${publisher}.`;
        }

        if (type === "website") {
            return `${authors} (${year}). ${title}. ${publisher}.`;
        }

        return `${authors} (${year}). ${title}. ${publisher}.`;
    }

    if (style === "IEEE") {
        return `${authors}, "${title}," ${publisher}, ${year}.`;
    }

    return `${authors}. "${title}." ${publisher}, ${year}.`;
}


$("citationForm").addEventListener("submit", async event => {

    event.preventDefault();

    const type = $("citeType").value;

    const sourceTypeMap = {
        journal: "journal_article",
        book: "book",
        website: "website",
        conference: "conference"
    };

    const parsed = parseCitationDetails($("citeDetails").value);

    const payload = {
        citation_type: type,
        style: $("citeStyle").value,
        source_type: sourceTypeMap[type],
        title: $("citeTitle").value.trim(),
        authors: $("citeAuthors").value.trim(),
        publication_year: Number($("citeYear").value),
        journal: type === "journal" || type === "conference"
            ? $("citePublisher").value.trim()
            : "",
        publisher: type === "book" || type === "conference"
            ? $("citePublisher").value.trim()
            : "",
        doi: parsed.doi,
        volume: parsed.volume,
        issue: parsed.issue,
        pages: parsed.pages,
        url: type === "website" ? $("citePublisher").value.trim() : ""
    };

    const button = $("citationForm").querySelector("button[type=submit]");

    button.disabled = true;
    button.textContent = "Generating...";

    try {

        const response = await apiRequest("citations/", {
            method: "POST",
            body: JSON.stringify(payload)
        });

        $("citationResult").textContent =
            response.rendered_citation ||
            generateCitationPreview();

        toast("Citation generated. Verify the source metadata.");

    } catch (error) {

        if (handleSessionError(error)) return;

        toast("Citation API error: " + error.message, "warning");

    } finally {

        button.disabled = false;
        button.textContent = "Generate citation";
    }
});


$("copyCitation").addEventListener("click", async () => {

    const text = $("citationResult").textContent;

    if (!text || text.startsWith("Complete the source")) {
        return toast("Generate a citation first.", "warning");
    }

    try {

        await navigator.clipboard.writeText(text);

        toast("Citation copied.");

    } catch (error) {

        const textarea = document.createElement("textarea");

        textarea.value = text;

        document.body.appendChild(textarea);

        textarea.select();

        document.execCommand("copy");

        textarea.remove();

        toast("Citation copied.");
    }
});


// =====================================
// Workflow Board
// =====================================

async function loadTasks() {

    const response = await apiRequest(
        `tasks/?project=${selectedProjectId}`
    );

    tasks = getList(response);

    renderTasks();
}


function mapTaskStatus(status) {

    const map = {
        todo: "To do",
        in_progress: "In progress",
        done: "Done"
    };

    return map[status] || "To do";
}


function mapTaskPriority(priority) {

    const map = {
        high: "High",
        medium: "Medium",
        low: "Low"
    };

    return map[priority] || "Medium";
}


function renderTasks() {

    const columns = [
        ["todo", "tasksTodo", "countTodo"],
        ["in_progress", "tasksProgress", "countProgress"],
        ["done", "tasksDone", "countDone"]
    ];

    columns.forEach(([status, container, count]) => {

        const items = tasks.filter(item => item.status === status);

        $(count).textContent = items.length;

        $(container).innerHTML = items.map(item => `
            <article class="rm-task-card" data-id="${item.id}">

                <strong>${esc(item.title)}</strong>

                <div class="rm-task-meta">
                    <span class="rm-priority">
                        ${esc(mapTaskPriority(item.priority))} priority
                    </span>

                    <span>
                        ${item.due_date
                            ? esc(item.due_date)
                            : "No due date"}
                    </span>
                </div>

                <div class="rm-task-actions">

                    <select
                        data-status="${item.id}"
                        aria-label="Move ${esc(item.title)} task"
                    >
                        <option value="todo" ${status === "todo" ? "selected" : ""}>To do</option>
                        <option value="in_progress" ${status === "in_progress" ? "selected" : ""}>In progress</option>
                        <option value="done" ${status === "done" ? "selected" : ""}>Done</option>
                    </select>

                    <button
                        class="rm-icon-btn"
                        data-delete-task="${item.id}"
                        aria-label="Delete task"
                    >Delete</button>

                </div>
            </article>
        `).join("") || empty("No tasks here yet.");
    });

    updateCompletion();
}


$("taskForm").addEventListener("submit", async event => {

    event.preventDefault();

    if (!selectedProjectId) {
        return toast("Select a project first.", "warning");
    }

    const priorityMap = {
        High: "high",
        Medium: "medium",
        Low: "low"
    };

    const payload = {
        title: $("taskTitle").value.trim(),
        description: "",
        priority: priorityMap[$("taskPriority").value] || "medium",
        due_date: $("taskDue").value || null,
        status: "todo",
        project: selectedProjectId
    };

    try {

        await apiRequest("tasks/", {
            method: "POST",
            body: JSON.stringify(payload)
        });

        event.target.reset();

        await loadTasks();

        toast("Task added to your board.");

    } catch (error) {

        if (handleSessionError(error)) return;

        toast("Unable to add task: " + error.message, "warning");
    }
});


$("workflowBoard").addEventListener("change", async event => {

    const id = event.target.dataset.status;

    if (!id) return;

    try {

        await apiRequest(`tasks/${id}/`, {
            method: "PATCH",
            body: JSON.stringify({
                status: event.target.value
            })
        });

        await loadTasks();

        toast("Task status updated.");

    } catch (error) {

        if (handleSessionError(error)) return;

        toast("Unable to update task: " + error.message, "warning");

        renderTasks();
    }
});


$("workflowBoard").addEventListener("click", async event => {

    const button = event.target.closest("[data-delete-task]");

    if (!button) return;

    const id = button.dataset.deleteTask;

    if (!confirm("Delete this task?")) return;

    try {

        await apiRequest(`tasks/${id}/`, {
            method: "DELETE"
        });

        await loadTasks();

        toast("Task deleted.");

    } catch (error) {

        if (handleSessionError(error)) return;

        toast("Unable to delete task: " + error.message, "warning");
    }
});


// =====================================
// Timeline & Events
// =====================================

function getLocalDateTime(date) {

    const local = new Date(`${date}T09:00:00`);

    const offset = -local.getTimezoneOffset();

    const sign = offset >= 0 ? "+" : "-";

    const hours = String(Math.floor(Math.abs(offset) / 60)).padStart(2, "0");

    const minutes = String(Math.abs(offset) % 60).padStart(2, "0");

    return `${date}T09:00:00${sign}${hours}:${minutes}`;
}


async function loadEvents() {

    const response = await apiRequest(
        `events/?project=${selectedProjectId}`
    );

    events = getList(response);

    renderEvents();
}


function renderEvents() {

    const sorted = [...events].sort((a, b) =>
        String(a.due_at || "").localeCompare(String(b.due_at || ""))
    );

    $("timelineList").innerHTML = sorted.map(item => {

        const date = item.due_at
            ? item.due_at.slice(0, 10)
            : "";

        const typeMatch = String(item.description || "").match(
            /Type:\s*([^|]+)/
        );

        const type = typeMatch ? typeMatch[1].trim() : "Research event";

        const today = new Date().toISOString().slice(0, 10);

        const dateLabel = date
            ? new Date(date + "T12:00:00").toLocaleDateString(
                undefined,
                { month: "short", day: "numeric", year: "numeric" }
            )
            : "Date not set";

        const stateLabel = date < today
            ? "Past date"
            : date === today
                ? "Today"
                : "Scheduled";

        return `
            <div class="rm-event">

                <div class="rm-event-date">
                    ${esc(dateLabel)}
                </div>

                <div class="rm-event-dot"></div>

                <article class="rm-event-card">

                    <strong>${esc(item.title)}</strong>

                    <small>${esc(type)} · ${stateLabel}</small>

                    <button
                        class="rm-icon-btn"
                        data-delete-event="${item.id}"
                        style="float:right"
                        aria-label="Delete event"
                    >×</button>

                </article>
            </div>
        `;
    }).join("") || empty("Add a deadline or research event to build your timeline.");
}


$("eventForm").addEventListener("submit", async event => {

    event.preventDefault();

    if (!selectedProjectId) {
        return toast("Select a project first.", "warning");
    }

    const date = $("eventDate").value;

    if (!date) {
        return toast("Choose an event date.", "warning");
    }

    const type = $("eventType").value;

    const payload = {
        title: $("eventTitle").value.trim(),
        description: `Type: ${type}`,
        due_at: getLocalDateTime(date),
        reminder_at: null,
        status: "upcoming",
        project: selectedProjectId
    };

    try {

        await apiRequest("events/", {
            method: "POST",
            body: JSON.stringify(payload)
        });

        event.target.reset();

        await loadEvents();

        toast("Timeline event added.");

    } catch (error) {

        if (handleSessionError(error)) return;

        toast("Unable to add event: " + error.message, "warning");
    }
});


$("timelineList").addEventListener("click", async event => {

    const button = event.target.closest("[data-delete-event]");

    if (!button) return;

    const id = button.dataset.deleteEvent;

    if (!confirm("Delete this timeline event?")) return;

    try {

        await apiRequest(`events/${id}/`, {
            method: "DELETE"
        });

        await loadEvents();

        toast("Timeline event deleted.");

    } catch (error) {

        if (handleSessionError(error)) return;

        toast("Unable to delete event: " + error.message, "warning");
    }
});


// =====================================
// Topic Explorer
// =====================================

function renderTopics() {
    const parent = $("topicParent");
    const selected = parent.value;

    parent.innerHTML =
        '<option value="">No parent / central topic</option>' +
        state.topics.map(item => `
            <option value="${item.id}">${esc(item.name)}</option>
        `).join("");

    if (state.topics.some(item => String(item.id) === selected)) {
        parent.value = selected;
    }

    $("topicMap").innerHTML = state.topics.map(item => `
        <button class="rm-topic-node" data-topic="${item.id}">
            <strong>${esc(item.name)}</strong>
            <small>${item.parent ? "↳ linked topic" : "◉ central / independent"}</small>
        </button>
    `).join("") || empty("Add a topic to start your map.");

    $("gapList").innerHTML = state.topics.filter(item => item.gap).map(item => `
        <div class="rm-gap-item">
            <strong>${esc(item.name)}</strong>
            <div>${esc(item.gap)}</div>
            <small>Question to investigate · manually entered</small>
        </div>
    `).join("") || empty("Add a possible gap or research question to a topic.");
}

function addTopicToMap(name, gap = "", parentId = null) {
    const cleanName = String(name || "").trim();
    if (!cleanName) return;

    const existing = state.topics.find(item =>
        item.name.toLowerCase() === cleanName.toLowerCase()
    );
    if (existing) {
        if (gap && !(existing.gap || "").includes(gap)) {
            existing.gap = existing.gap
                ? `${existing.gap} | ${gap}`
                : gap;
            save();
            renderTopics();
            toast("Research note added to the existing topic.", "success");
        } else {
            toast("This topic is already in your map.", "info");
        }
        return;
    }

    state.topics.push({
        id: Date.now() + Math.floor(Math.random() * 1000),
        name: cleanName,
        parent: parentId,
        gap: String(gap || "")
    });
    save();
    renderTopics();
}

$("topicForm").addEventListener("submit", event => {
    event.preventDefault();
    addTopicToMap(
        $("topicName").value,
        $("topicGap").value.trim(),
        $("topicParent").value ? Number($("topicParent").value) : null
    );
    event.target.reset();
    toast("Topic added to your map.");
});

$("topicMap").addEventListener("click", event => {
    const button = event.target.closest("[data-topic]");
    if (!button) return;

    document.querySelectorAll(".rm-topic-node").forEach(node => {
        node.classList.toggle("selected", node === button);
    });

    const item = state.topics.find(topic => String(topic.id) === button.dataset.topic);
    if (item) toast(`${item.name}${item.gap ? " — " + item.gap : ""}`, "info");
});

function getSelectedProjectPaperContext() {
    return papers
        .filter(paper => Number(paper.project) === Number(selectedProjectId))
        .map(paper => [
            `Title: ${paper.title || ""}`,
            `Authors: ${paper.authors || ""}`,
            `Year: ${paper.year || ""}`,
            `Abstract: ${paper.abstract || ""}`
        ].join("\n"))
        .join("\n\n")
        .slice(0, 18000);
}

function setTopicAIMessage(message, isError = false) {
    $("topicAIResults").textContent = message;
    $("topicAIResults").className = `rm-gap-list ${isError ? "text-danger" : ""}`;
}

$("topicSuggestButton").addEventListener("click", async () => {
    const topic = $("topicName").value.trim();
    if (!topic) {
        toast("Enter a topic first.", "warning");
        $("topicName").focus();
        return;
    }

    const button = $("topicSuggestButton");
    button.disabled = true;
    button.textContent = "Generating...";
    setTopicAIMessage("Generating topic suggestions...");

    try {
        const data = await apiRequest("ai/topic-suggestions/", {
            method: "POST",
            body: JSON.stringify({ topic })
        });

        const suggestions = data.topic_suggestions || [];
        const result = $("topicAIResults");
        result.replaceChildren();

        if (!suggestions.length) {
            result.textContent = "No suggestions were returned.";
            return;
        }

        suggestions.forEach((suggestion, index) => {
            const card = document.createElement("div");
            card.className = "rm-gap-item";

            const title = document.createElement("strong");
            title.textContent = `${index + 1}. ${suggestion.title || "Research idea"}`;

            const description = document.createElement("p");
            description.className = "rm-note";
            description.textContent = suggestion.explanation || "AI-generated idea; validate through literature review.";

            const addButton = document.createElement("button");
            addButton.type = "button";
            addButton.className = "btn btn-sm btn-outline-primary";
            addButton.textContent = "＋ Add to topic map";
            addButton.addEventListener("click", () => {
                addTopicToMap(suggestion.title, suggestion.explanation || "AI-generated idea — verify through literature review.");
            });

            card.append(title, description, addButton);
            result.appendChild(card);
        });

        const note = document.createElement("p");
        note.className = "rm-note";
        note.textContent = data.notice || "AI-generated suggestions are not verified research gaps.";
        result.appendChild(note);
    } catch (error) {
        if (!handleSessionError(error)) setTopicAIMessage(error.message || "Unable to generate suggestions.", true);
    } finally {
        button.disabled = false;
        button.textContent = "Suggest Topics";
    }
});

$("topicGapButton").addEventListener("click", async () => {
    const topic = $("topicName").value.trim();
    if (!topic) {
        toast("Enter a topic first.", "warning");
        $("topicName").focus();
        return;
    }

    const button = $("topicGapButton");
    button.disabled = true;
    button.textContent = "Analyzing...";
    setTopicAIMessage("Analyzing possible research gaps...");

    try {
        const data = await apiRequest("ai/topic-gap/", {
            method: "POST",
            body: JSON.stringify({
                topic,
                paper_context: getSelectedProjectPaperContext()
            })
        });

        const result = $("topicAIResults");
        result.replaceChildren();

        const sections = [
            ["analysis", "Analysis"],
            ["subtopics", "Subtopics"],
            ["relationships", "Relationships"],
            ["potential_gaps", "Potential Research Gaps"],
            ["rationale", "Rationale"]
        ];

        let count = 0;
        sections.forEach(([key, label]) => {
            if (data[key] === undefined || data[key] === null) return;

            const section = document.createElement("div");
            section.className = "rm-gap-item";

            const heading = document.createElement("strong");
            heading.textContent = label;

            const content = document.createElement("div");
            const value = data[key];
            content.textContent = Array.isArray(value)
                ? value.map(item => typeof item === "string" ? item : JSON.stringify(item)).join("\n• ")
                : typeof value === "object" ? JSON.stringify(value, null, 2) : String(value);

            section.append(heading, content);
            result.appendChild(section);
            count++;
        });

        if (!count) result.textContent = "No gap analysis was returned.";

        const warning = document.createElement("p");
        warning.className = "rm-note";
        warning.textContent = data.notice || "AI-generated gap hypotheses — verify against current academic literature.";
        result.appendChild(warning);

        if (Array.isArray(data.potential_gaps) && data.potential_gaps.length) {
            const addAll = document.createElement("button");
            addAll.type = "button";
            addAll.className = "btn btn-sm btn-outline-primary";
            addAll.textContent = "Add first suggested gap to this topic";
            addAll.addEventListener("click", () => {
                const firstGap = data.potential_gaps[0];
                const gapText = typeof firstGap === "string" ? firstGap : JSON.stringify(firstGap);
                addTopicToMap(topic, `AI-generated hypothesis (verify): ${gapText}`);
            });
            result.appendChild(addAll);
        }
    } catch (error) {
        if (!handleSessionError(error)) setTopicAIMessage(error.message || "Unable to analyze research gaps.", true);
    } finally {
        button.disabled = false;
        button.textContent = "Find Research Gaps";
    }
});

// =====================================
// Workspace Completion
// =====================================

function updateCompletion() {

    const total = milestones.length + matrix.length + tasks.length + events.length;

    const completedMilestones = milestones.filter(
        item => item.status === "completed"
    ).length;

    const completedTasks = tasks.filter(
        item => item.status === "done"
    ).length;

    const completed = completedMilestones + completedTasks;

    const percentage = total
        ? Math.round(completed / total * 100)
        : 0;

    $("studioCompletion").textContent = percentage + "%";

    $("studioProgressBar").style.width = percentage + "%";
}


// =====================================
// Feature Navigation
// =====================================

function setPanel(name) {

    document.querySelectorAll(".rm-feature-tab").forEach(button => {
        button.classList.toggle("active", button.dataset.panel === name);
    });

    document.querySelectorAll(".rm-feature-panel").forEach(panel => {
        panel.classList.toggle("active", panel.id === "panel-" + name);
    });
}


document.querySelectorAll(".rm-feature-tab").forEach(button => {

    button.addEventListener("click", () => {
        setPanel(button.dataset.panel);
    });
});


// =====================================
// Initialize
// =====================================

async function initializeStudio() {

    if (!ensureAuthentication()) return;

    renderCompare();
    renderTopics();

    // Keep the previous local prototype data untouched.
    // Project-based records are now loaded from the backend.

    if (!apiReady) {
        apiReady = true;
        await loadProjects();
    }
}


initializeStudio();

})();
