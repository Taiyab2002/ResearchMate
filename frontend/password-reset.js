/* Forgot-password and reset-password pages. */
(() => {
    "use strict";

    const API = window.ResearchMateConfig.apiBase;
    const $ = id => document.getElementById(id);
    const ui = () => window.ResearchMateUI;

    async function post(path, body) {
        const response = await fetch(API + path, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body)
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
            const text = typeof data.detail === "string"
                ? data.detail
                : Object.values(data).flat().filter(item => typeof item === "string").join(" ");
            const error = new Error(text || "Something went wrong. Please try again.");
            error.status = response.status;
            throw error;
        }
        return data;
    }

    /* ---------- request a link ---------- */
    const forgotForm = $("forgotForm");
    if (forgotForm) {
        forgotForm.addEventListener("submit", async event => {
            event.preventDefault();
            const email = $("email").value.trim();
            if (!email || !$("email").checkValidity()) {
                ui().toast("Enter the email address you signed up with.", "warning", "Email needed");
                $("email").focus();
                return;
            }
            const button = $("sendLink");
            ui().setLoading(button, true, "Sending...");
            try {
                await post("password-reset/", { email });
                $("sentTo").textContent = email;
                forgotForm.hidden = true;
                $("sentState").hidden = false;
                ui().toast("Check your inbox for the reset link.", "success", "Link requested");
            } catch (error) {
                ui().toast(
                    error.status === 429 ? "Too many requests. Please wait a while and try again." : error.message,
                    "error",
                    "Couldn't send the link"
                );
            } finally {
                ui().setLoading(button, false);
            }
        });
        $("sendAgain").addEventListener("click", () => {
            $("sentState").hidden = true;
            forgotForm.hidden = false;
            $("email").value = "";
            $("email").focus();
        });
    }

    /* ---------- choose a new password ---------- */
    const resetForm = $("resetForm");
    if (resetForm) {
        const params = new URLSearchParams(window.location.search);
        const uid = params.get("uid");
        const token = params.get("token");

        if (!uid || !token) {
            resetForm.hidden = true;
            $("badLink").hidden = false;
        }

        resetForm.addEventListener("submit", async event => {
            event.preventDefault();
            const next = $("newPassword").value;
            if (next.length < 8) {
                ui().toast("Use at least 8 characters.", "warning", "Password too short");
                return;
            }
            if (next !== $("confirmPassword").value) {
                ui().toast("The two passwords are different. Type them again.", "warning", "Passwords don't match");
                return;
            }
            const button = $("resetButton");
            ui().setLoading(button, true, "Updating...");
            try {
                await post("password-reset/confirm/", { uid, token, new_password: next });
                ui().flash("Your password was updated. Log in with the new one.", "success", "Password changed");
                window.location.replace("index.html");
            } catch (error) {
                ui().toast(error.message, "error", "Couldn't update the password");
                ui().setLoading(button, false);
            }
        });
    }
})();
