/* =========================================================
   ResearchMate · Paper Library
   Everything on this page comes from the API: nothing is
   hard-coded. Papers are created by scanning an uploaded PDF.
========================================================= */

const API_BASE = window.ResearchMateConfig.apiBase;

window.addEventListener("storage", event => {
    if (event.key === "rm_access_token" && !event.newValue) {
        window.location.replace("index.html");
    }
});

let papers = [];
let projects = [];
let currentPaperId = null;
let lastScannedId = null;

const $ = id => document.getElementById(id);

const papersGrid = $("papersGrid");
const uploadModal = $("uploadModal");
const paperDetailsModal = $("paperDetailsModal");
const confirmModal = $("confirmModal");
const paperForm = $("paperForm");
const paperFile = $("paperFile");
const paperProjectSelect = $("paperProject");
const paperSearch = $("paperSearch");
const yearFilter = $("yearFilter");
const bookmarkFilter = $("bookmarkFilter");
const emptyPapers = $("emptyPapers");
const paperResultCount = $("paperResultCount");

/* =========================================================
   AUTHENTICATION
========================================================= */

function getAccessToken() {
    return localStorage.getItem("rm_access_token");
}

function getRefreshToken() {
    return localStorage.getItem("rm_refresh_token");
}

function redirectToLogin() {
    window.ResearchMateUI && ResearchMateUI.flash("Your session has expired. Please log in again.", "warning", "Signed out");
    window.location.href = "index.html";
}

let refreshPromise = null;

function refreshAccessToken() {
    if (refreshPromise) return refreshPromise;

    refreshPromise = (async () => {
    const refreshToken = getRefreshToken();

    if (!refreshToken) {
        redirectToLogin();
        throw new Error("No refresh token available.");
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

    if (!response.ok) {
        localStorage.removeItem("rm_access_token");
        localStorage.removeItem("rm_refresh_token");

        redirectToLogin();
        throw new Error("Session expired.");
    }

    const data = await response.json();

    localStorage.setItem("rm_access_token", data.access);

    if (data.refresh) {
        localStorage.setItem("rm_refresh_token", data.refresh);
    }

    return data.access;

    })();

    return refreshPromise.finally(() => {
        refreshPromise = null;
    });
}

/* =========================================================
   API REQUEST HANDLER
========================================================= */

async function apiRequest(endpoint, options = {}, retry = true) {
    let token = getAccessToken();

    if (!token) {
        redirectToLogin();
        throw new Error("Authentication required.");
    }

    const headers = {
        ...(options.headers || {}),
        "Authorization": `Bearer ${token}`
    };

    if (!(options.body instanceof FormData)) {
        headers["Content-Type"] = "application/json";
    }

    let response;

    try {
        response = await fetch(`${API_BASE}${endpoint}`, {
            ...options,
            headers
        });
    } catch (error) {
        throw new Error(
            "Cannot connect to the backend. Make sure Django server is running."
        );
    }

    if (response.status === 401 && retry) {
        await refreshAccessToken();
        return apiRequest(endpoint, options, false);
    }

    if (response.status === 401) {
        redirectToLogin();
        throw new Error("Authentication failed.");
    }

    if (!response.ok) {
        let errorMessage = "Something went wrong.";

        try {
            const errorData = await response.json();

            if (typeof errorData.detail === "string") {
                throw new Error(errorData.detail);
            }

            errorMessage = Object.entries(errorData)
                .map(([field, messages]) => {
                    const message = Array.isArray(messages)
                        ? messages.join(", ")
                        : typeof messages === "object"
                            ? JSON.stringify(messages)
                            : messages;

                    return `${field}: ${message}`;
                })
                .join("\n");

        } catch (error) {
            errorMessage = error instanceof SyntaxError
                ? `Server error: ${response.status}`
                : error.message;
        }

        throw new Error(errorMessage);
    }

    if (response.status === 204) {
        return null;
    }

    return response.json();
}

/* =========================================================
   INITIALIZATION
========================================================= */

document.addEventListener("DOMContentLoaded", initializePaperLibrary);

/* =========================================================
   SMALL HELPERS
========================================================= */

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
    })[character]);
}

function notify(message, type = "info", title) {
    if (window.ResearchMateUI) {
        window.ResearchMateUI.toast(message, type, title);
    } else if (type === "error") {
        ResearchMateUI.toast(message, "error");
    }
}

function showError(message) {
    notify(message || "Something went wrong. Please try again.", "error");
}

function getProjectName(projectId) {
    const project = projects.find(item => String(item.id) === String(projectId));
    return project ? project.title : "Unknown project";
}

function getList(data) {
    return Array.isArray(data) ? data : (data && data.results) || [];
}

function formatBytes(bytes) {
    if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function splitKeywords(text) {
    return (text || "").split(",").map(item => item.trim()).filter(Boolean);
}

function replacePaper(updated) {
    const index = papers.findIndex(item => item.id === updated.id);
    if (index >= 0) papers[index] = updated; else papers.unshift(updated);
}

function refreshView() {
    refreshYearFilter();
    updateStatistics();
    renderPapers();
}

/* =========================================================
   MODALS
========================================================= */

const allModals = () => [uploadModal, paperDetailsModal].filter(Boolean);

function openModal(modal) {
    if (!modal) return;
    modal.hidden = false;
    document.body.classList.add("modal-open");
}

function closeModal(modal) {
    if (!modal) return;
    modal.hidden = true;
    if (allModals().every(item => item.hidden)) {
        document.body.classList.remove("modal-open");
    }
}

/* =========================================================
   INITIALIZATION
========================================================= */

document.addEventListener("DOMContentLoaded", initializePaperLibrary);

async function initializePaperLibrary() {
    if (!getAccessToken()) {
        redirectToLogin();
        return;
    }

    setupEventListeners();

    try {
        await loadProjects();
        await loadPapers();
    } catch (error) {
        console.error("Paper Library initialization error:", error);
        showLoadError(error.message);
    }
}

function showLoadError(message) {
    ["totalPapers", "bookmarkedPapers", "pdfPapers"].forEach(id => { $(id).textContent = "–"; });
    if (paperResultCount) paperResultCount.textContent = "";
    if (emptyPapers) emptyPapers.hidden = true;
    papersGrid.innerHTML = `
        <div class="activity-note">
            <h3>Couldn't load your papers</h3>
            ${escapeHTML(message || "Check that the Django server is running, then refresh.")}
        </div>`;
}

/* =========================================================
   EVENT LISTENERS
========================================================= */

function setupEventListeners() {

    $("openUploadModal")?.addEventListener("click", openUploadDialog);
    [$("closeUploadModal"), $("cancelUpload")].forEach(button =>
        button?.addEventListener("click", () => closeModal(uploadModal)));
    [$("closePaperDetails"), $("closePaperDetailsButton")].forEach(button =>
        button?.addEventListener("click", () => closeModal(paperDetailsModal)));

    allModals().forEach(modal => modal.addEventListener("click", event => {
        if (event.target === modal) closeModal(modal);
    }));

    document.addEventListener("keydown", event => {
        if (event.key !== "Escape") return;
        const open = allModals().filter(modal => !modal.hidden);
        if (open.length) closeModal(open[open.length - 1]);
    });

    paperSearch?.addEventListener("input", renderPapers);
    yearFilter?.addEventListener("change", renderPapers);
    bookmarkFilter?.addEventListener("change", renderPapers);

    /* one delegated handler for every card */
    papersGrid.addEventListener("click", event => {
        const target = event.target.closest("[data-action]");
        if (!target) return;
        const id = target.dataset.id;
        if (target.dataset.action === "bookmark") toggleBookmark(id);
        if (target.dataset.action === "details") showPaperDetails(id);
        if (target.dataset.action === "delete") requestDelete(id);
    });

    /* scan flow */
    paperForm?.addEventListener("submit", handleScan);
    paperFile?.addEventListener("change", updateDropzone);
    const zone = $("paperDropzone");
    ["dragenter", "dragover"].forEach(name => zone?.addEventListener(name, event => {
        event.preventDefault();
        zone.classList.add("dragging");
    }));
    ["dragleave", "drop"].forEach(name => zone?.addEventListener(name, event => {
        event.preventDefault();
        zone.classList.remove("dragging");
    }));
    zone?.addEventListener("drop", event => {
        if (event.dataTransfer?.files?.length) {
            paperFile.files = event.dataTransfer.files;
            updateDropzone();
        }
    });
    $("scanAddAnother")?.addEventListener("click", openUploadDialog);
    $("scanOpenPaper")?.addEventListener("click", () => {
        closeModal(uploadModal);
        if (lastScannedId) showPaperDetails(lastScannedId);
    });

    /* details actions */
    $("paperEditButton")?.addEventListener("click", startEdit);
    $("cancelEdit")?.addEventListener("click", showDetailsView);
    $("paperEditForm")?.addEventListener("submit", saveEdit);
    $("paperDeleteButton")?.addEventListener("click", () => requestDelete(currentPaperId));
    $("paperDownloadButton")?.addEventListener("click", () => downloadPdf(currentPaperId));
    $("paperRescanButton")?.addEventListener("click", () => rescanPaper(currentPaperId));
}

/* =========================================================
   LOAD DATA
========================================================= */

async function loadProjects() {
    paperProjectSelect.innerHTML = `<option value="">Loading projects...</option>`;

    try {
        projects = getList(await apiRequest("projects/"));
        populateProjectDropdown();
    } catch (error) {
        paperProjectSelect.innerHTML = `<option value="">Unable to load projects</option>`;
        throw error;
    }
}

function populateProjectDropdown() {
    const help = $("paperProjectHelp");
    paperProjectSelect.innerHTML = "";

    if (projects.length === 0) {
        paperProjectSelect.innerHTML = `<option value="">No projects yet</option>`;
        paperProjectSelect.disabled = true;
        if (help) help.hidden = false;
        return;
    }

    paperProjectSelect.disabled = false;
    if (help) help.hidden = true;

    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = "Select a research project";
    paperProjectSelect.appendChild(placeholder);

    projects.forEach(project => {
        const option = document.createElement("option");
        option.value = project.id;
        option.textContent = project.title;
        paperProjectSelect.appendChild(option);
    });

    if (projects.length === 1) paperProjectSelect.value = projects[0].id;
}

async function loadPapers() {
    papers = getList(await apiRequest("papers/"));
    papers.sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
    refreshView();
}

/* =========================================================
   STATISTICS AND FILTERS
========================================================= */

function updateStatistics() {
    $("totalPapers").textContent = papers.length;
    $("bookmarkedPapers").textContent = papers.filter(paper => paper.bookmarked).length;
    $("pdfPapers").textContent = papers.filter(paper => paper.has_pdf).length;
}

function refreshYearFilter() {
    if (!yearFilter) return;

    const selectedYear = yearFilter.value;
    const years = [...new Set(
        papers.map(paper => Number(paper.year)).filter(year => Number.isFinite(year) && year > 0)
    )].sort((a, b) => b - a);

    yearFilter.innerHTML = `<option value="all">All Years</option>`;
    years.forEach(year => {
        const option = document.createElement("option");
        option.value = year;
        option.textContent = year;
        yearFilter.appendChild(option);
    });

    if (years.includes(Number(selectedYear))) yearFilter.value = selectedYear;
}

/* =========================================================
   RENDER PAPERS
========================================================= */

function renderPapers() {
    const term = (paperSearch?.value || "").toLowerCase().trim();
    const year = yearFilter?.value || "all";
    const onlyBookmarked = (bookmarkFilter?.value || "all") !== "all";

    const visible = papers.filter(paper => {
        const text = [paper.title, paper.authors, paper.journal, paper.keywords, paper.abstract]
            .join(" ").toLowerCase();
        return text.includes(term)
            && (year === "all" || String(paper.year) === year)
            && (!onlyBookmarked || paper.bookmarked === true);
    });

    papersGrid.innerHTML = "";

    if (paperResultCount) {
        paperResultCount.textContent = `${visible.length} ${visible.length === 1 ? "paper" : "papers"}`;
    }

    if (emptyPapers) {
        emptyPapers.hidden = visible.length !== 0;
        emptyPapers.textContent = papers.length === 0
            ? "Your library is empty. Click “Add Paper” and upload a PDF to start."
            : "No papers match your search or filters.";
    }

    visible.forEach(paper => {
        const card = document.createElement("article");
        card.className = "paper-card";
        const keywords = splitKeywords(paper.keywords).slice(0, 6);

        card.innerHTML = `
            <div class="paper-card-header">
                <span class="paper-year ${paper.year ? "" : "unknown"}">${paper.year ? escapeHTML(paper.year) : "Year unknown"}</span>
                <button type="button" class="bookmark-btn ${paper.bookmarked ? "active" : ""}"
                    data-action="bookmark" data-id="${paper.id}"
                    aria-label="${paper.bookmarked ? "Remove bookmark" : "Bookmark paper"}"
                    title="${paper.bookmarked ? "Remove bookmark" : "Bookmark paper"}">${paper.bookmarked ? "★" : "☆"}</button>
            </div>

            <div class="paper-card-content">
                <h3>${escapeHTML(paper.title)}</h3>
                <p class="paper-authors">${escapeHTML(paper.authors || "Authors not detected")}</p>
                ${paper.journal ? `<p class="paper-journal">${escapeHTML(paper.journal)}</p>` : ""}
                <div class="paper-keywords">
                    ${keywords.map(keyword => `<span class="keyword-tag">${escapeHTML(keyword)}</span>`).join("")}
                </div>
                <p class="paper-project">${escapeHTML(getProjectName(paper.project))}${paper.has_pdf ? ` <span class="badge text-bg-success">PDF</span>` : ""}</p>
            </div>

            <div class="paper-card-footer">
                <button type="button" class="view-paper-btn" data-action="details" data-id="${paper.id}">View details</button>
                <button type="button" class="note-action delete" data-action="delete" data-id="${paper.id}">Delete</button>
            </div>`;

        papersGrid.appendChild(card);
    });
}

/* =========================================================
   BOOKMARK
========================================================= */

async function toggleBookmark(paperId) {
    const paper = papers.find(item => String(item.id) === String(paperId));
    if (!paper) return;

    try {
        const updated = await apiRequest(`papers/${paperId}/`, {
            method: "PATCH",
            body: JSON.stringify({ bookmarked: !paper.bookmarked })
        });
        replacePaper(updated);
        refreshView();
        if (!paperDetailsModal.hidden && currentPaperId === updated.id) showPaperDetails(updated.id);
    } catch (error) {
        console.error("Bookmark error:", error);
        showError(error.message);
    }
}

/* =========================================================
   SCAN AND ADD
========================================================= */

function openUploadDialog() {
    paperForm.reset();
    paperForm.hidden = false;
    $("scanResult").hidden = true;
    $("scanError").hidden = true;
    $("scanProgress").hidden = true;
    $("scanSubmit").disabled = projects.length === 0;
    if (projects.length === 1) paperProjectSelect.value = projects[0].id;
    updateDropzone();
    openModal(uploadModal);
}

function updateDropzone() {
    const file = paperFile.files && paperFile.files[0];
    const zone = $("paperDropzone");
    zone.classList.toggle("has-file", Boolean(file));
    $("dropzoneTitle").textContent = file ? file.name : "Drop a PDF here, or click to choose";
    $("dropzoneHint").textContent = file ? formatBytes(file.size) : "PDF only, up to 20 MB";
    $("scanError").hidden = true;
}

function setScanning(active) {
    $("scanProgress").hidden = !active;
    $("scanSubmit").disabled = active;
    $("cancelUpload").disabled = active;
    $("scanSubmit").textContent = active ? "Scanning..." : "Scan and add paper";
    paperForm.classList.toggle("is-scanning", active);
}

function showScanError(message) {
    const box = $("scanError");
    box.textContent = message;
    box.hidden = false;
}

async function handleScan(event) {
    event.preventDefault();

    const file = paperFile.files && paperFile.files[0];
    const projectId = paperProjectSelect.value;

    if (!projectId) return showScanError("Choose the research project this paper belongs to.");
    if (!file) return showScanError("Choose a PDF file to scan.");
    if (!file.name.toLowerCase().endsWith(".pdf")) return showScanError("Only PDF files can be scanned.");
    if (file.size > 20 * 1024 * 1024) return showScanError("This file is larger than 20 MB.");

    const formData = new FormData();
    formData.append("file", file);
    formData.append("project", projectId);

    $("scanError").hidden = true;
    setScanning(true);

    try {
        const result = await apiRequest("papers/scan-upload/", { method: "POST", body: formData });
        replacePaper(result.paper);
        refreshView();
        showScanResult(result);
    } catch (error) {
        console.error("Scan error:", error);
        showScanError(error.message);
    } finally {
        setScanning(false);
    }
}

const FIELD_LABELS = {
    title: "Title", authors: "Authors", year: "Year", journal: "Journal",
    keywords: "Keywords", abstract: "Abstract", doi: "DOI"
};

function showScanResult({ paper, scan }) {
    lastScannedId = paper.id;
    paperForm.hidden = true;

    $("scanResultTitle").textContent = paper.title;
    $("scanResultMeta").textContent = [paper.authors, paper.year, paper.journal].filter(Boolean).join(" · ")
        || "No further details could be read from this file.";

    const found = new Set(scan.detected);
    $("scanResultChips").innerHTML = Object.keys(FIELD_LABELS).map(field => `
        <span class="scan-chip ${found.has(field) ? "found" : "missing"}">
            ${found.has(field) ? "✓" : "–"} ${FIELD_LABELS[field]}
        </span>`).join("");

    const missing = scan.missing.map(field => FIELD_LABELS[field].toLowerCase());
    let note;
    if (scan.status === "no_text") {
        note = "This PDF has no readable text, so it is probably a scan of images. Only the file name could be used for the title. You can fill in the rest with Edit details.";
    } else if (missing.length) {
        note = `Couldn't find: ${missing.join(", ")}. You can add them with Edit details.`;
    } else {
        note = "Everything above was read from the PDF.";
    }
    if (scan.sources.keywords === "frequency") {
        note += " The keywords are suggestions based on the most frequent terms, because the paper doesn't list its own.";
    }
    $("scanResultNote").textContent = note;
    $("scanResult").hidden = false;
}

/* =========================================================
   PAPER DETAILS
========================================================= */

function pdfStatusText(paper) {
    if (!paper.has_pdf) return "No PDF attached";
    if (paper.pdf_status === "no_text") return "PDF attached (scanned images, no readable text)";
    return paper.page_count ? `PDF attached · ${paper.page_count} page${paper.page_count === 1 ? "" : "s"}` : "PDF attached";
}

function showDetailsView() {
    $("paperEditForm").hidden = true;
    $("paperDetailsContent").hidden = false;
    $("paperDetailsActions").hidden = false;
}

function showPaperDetails(paperId) {
    const paper = papers.find(item => String(item.id) === String(paperId));
    if (!paper) return;

    currentPaperId = paper.id;
    $("paperDetailsTitle").textContent = paper.title;
    $("paperDetailsBadge").textContent = paper.auto_extracted ? "Details read from the PDF" : "Paper details";

    const row = (label, value) => `
        <div class="detail-item"><strong>${label}</strong><span>${value}</span></div>`;
    const none = `<em class="muted">Not found</em>`;

    $("paperDetailsContent").innerHTML = `
        <div class="paper-details">
            ${row("Authors", paper.authors ? escapeHTML(paper.authors) : none)}
            ${row("Year", paper.year ? escapeHTML(paper.year) : none)}
            ${row("Journal / conference", paper.journal ? escapeHTML(paper.journal) : none)}
            ${row("DOI", paper.doi ? `<a class="text-link" target="_blank" rel="noopener noreferrer" href="https://doi.org/${encodeURI(paper.doi)}">${escapeHTML(paper.doi)}</a>` : none)}
            ${row("Keywords", paper.keywords ? escapeHTML(paper.keywords) : none)}
            ${row("Project", escapeHTML(getProjectName(paper.project)))}
            ${row("Bookmark", paper.bookmarked ? "★ Bookmarked" : "☆ Not bookmarked")}
            ${row("PDF", escapeHTML(pdfStatusText(paper)))}
        </div>
        ${paper.abstract ? `<div class="details-section"><strong>Abstract</strong><p class="details-text">${escapeHTML(paper.abstract)}</p></div>` : ""}`;

    $("paperDownloadButton").hidden = !paper.has_pdf;
    $("paperRescanButton").hidden = !paper.has_pdf;
    showDetailsView();
    openModal(paperDetailsModal);
}

/* ---------- edit ---------- */

function startEdit() {
    const paper = papers.find(item => item.id === currentPaperId);
    if (!paper) return;
    $("editTitle").value = paper.title || "";
    $("editAuthors").value = paper.authors || "";
    $("editYear").value = paper.year || "";
    $("editJournal").value = paper.journal || "";
    $("editDoi").value = paper.doi || "";
    $("editKeywords").value = paper.keywords || "";
    $("editAbstract").value = paper.abstract || "";
    $("paperDetailsContent").hidden = true;
    $("paperDetailsActions").hidden = true;
    $("paperEditForm").hidden = false;
    $("editTitle").focus();
}

async function saveEdit(event) {
    event.preventDefault();
    const year = $("editYear").value.trim();

    try {
        const updated = await apiRequest(`papers/${currentPaperId}/`, {
            method: "PATCH",
            body: JSON.stringify({
                title: $("editTitle").value.trim(),
                authors: $("editAuthors").value.trim(),
                year: year ? Number(year) : null,
                journal: $("editJournal").value.trim(),
                doi: $("editDoi").value.trim(),
                keywords: $("editKeywords").value.trim(),
                abstract: $("editAbstract").value.trim()
            })
        });
        replacePaper(updated);
        refreshView();
        showPaperDetails(updated.id);
        notify("Your changes are saved.", "success", "Paper updated");
    } catch (error) {
        console.error("Save error:", error);
        showError(error.message);
    }
}

/* ---------- re-scan and download ---------- */

async function rescanPaper(paperId) {
    const button = $("paperRescanButton");
    button.disabled = true;
    button.textContent = "Scanning...";
    try {
        const result = await apiRequest(`papers/${paperId}/rescan/`, { method: "POST" });
        replacePaper(result.paper);
        refreshView();
        showPaperDetails(result.paper.id);
        notify("The details were read from the PDF again.", "success", "Re-scan complete");
    } catch (error) {
        showError(error.message);
    } finally {
        button.disabled = false;
        button.textContent = "Re-scan PDF";
    }
}

async function downloadPdf(paperId, retry = true) {
    const paper = papers.find(item => String(item.id) === String(paperId));
    if (!paper || !paper.download_url) return;

    try {
        const response = await fetch(paper.download_url, {
            headers: { Authorization: `Bearer ${getAccessToken()}` }
        });
        if (response.status === 401 && retry) {
            await refreshAccessToken();
            return downloadPdf(paperId, false);
        }
        if (!response.ok) throw new Error("The PDF could not be downloaded.");

        const blob = await response.blob();
        const link = document.createElement("a");
        link.href = URL.createObjectURL(blob);
        link.download = `${(paper.title || "paper").replace(/[^\w\- ]+/g, "").trim().slice(0, 80) || "paper"}.pdf`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(link.href), 4000);
    } catch (error) {
        showError(error.message);
    }
}

/* =========================================================
   DELETE
========================================================= */

async function requestDelete(paperId) {
    const paper = papers.find(item => String(item.id) === String(paperId));
    if (!paper) return;

    const confirmed = await ResearchMateUI.confirm({
        title: "Delete this paper?",
        message: `"${paper.title}" will be removed from your library${paper.has_pdf ? ", together with its uploaded PDF" : ""}. This can't be undone.`,
        confirmText: "Delete paper",
        tone: "danger"
    });

    if (confirmed) await deletePaper(paper.id);
}

async function deletePaper(paperId) {
    const paper = papers.find(item => item.id === paperId);

    try {
        await apiRequest(`papers/${paperId}/`, { method: "DELETE" });
        papers = papers.filter(item => item.id !== paperId);
        closeModal(paperDetailsModal);
        refreshView();
        notify(paper ? `"${paper.title}" was removed from your library.` : "The paper was removed.", "success", "Paper deleted");
    } catch (error) {
        console.error("Delete error:", error);
        notify(error.message, "error", "Couldn't delete the paper");
    }
}
