# ResearchMate

### Your Smart Companion for Academic Research

ResearchMate is a web-based academic research workspace for students and researchers. It brings research project organization, academic paper management, notes, citations, progress tracking, and research assistance into one workspace.

ResearchMate is being developed as a university Project 300 project by **Jarin Akther Salvi** and **MD. Taiyab Ur Rahman**.

## Features

### Core workspace
- **Dashboard** — Overview of research activity.
- **Projects** — Create and manage research projects.
- **Paper library** — Organize papers associated with research projects.
- **Research notes** — Create and manage notes.
- **Citations** — Manage citation records and generate basic APA, MLA, and IEEE formatted references.
- **Profile** — Manage user profile and research preferences.
- **AI tools** — Access research-focused AI endpoints for summarization, keyword extraction, topic suggestions, and topic-gap exploration.

### Research Studio
ResearchMate includes interfaces and/or backend support for:
1. Research progress and project milestones
2. Paper comparison
3. Ask Your Papers / research conversations
4. Literature review matrix
5. Citation building
6. Research workflow tasks
7. Research events and reminders
8. Topic exploration and research-gap assistance

**Implementation note:** The backend contains persistent APIs for projects, papers, notes, citations, milestones, conversations, literature matrix entries, tasks, events, and PDF uploads. AI endpoints have baseline behavior and can use a configured OpenAI-compatible provider. Some Research Studio screens or workflows may still be frontend demonstrations or require further frontend-to-API integration. Feature availability should be verified in the current build rather than assumed from the interface alone.

## Technology stack

### Frontend
- HTML5
- CSS3
- JavaScript
- Bootstrap (where used)
- Browser `localStorage` for selected client-side preferences and some demonstration behavior

### Backend
- Python
- Django
- Django REST Framework
- Simple JWT authentication
- SQLite for local development
- Configurable OpenAI-compatible chat-completions API for AI features

## Repository structure

```text
ResearchMate/
├── frontend/
│   ├── index.html
│   ├── register.html
│   ├── dashboard.html
│   ├── projects.html
│   ├── papers.html
│   ├── notes.html
│   ├── citations.html
│   ├── profile.html
│   ├── ai-tools.html
│   ├── research-studio.html
│   ├── script.js
│   ├── theme.js
│   └── ...
├── backend/
│   ├── config/
│   ├── projects/
│   ├── manage.py
│   ├── requirements.txt
│   ├── env.example
│   ├── API_ENDPOINTS.md
│   └── README.md
├── docs/
└── README.md
```

## Run ResearchMate locally (Windows)

The frontend and backend run in **two separate terminals** during local development.

### 1. Clone and open the project

```powershell
git clone https://github.com/Taiyab2002/ResearchMate.git
cd ResearchMate
```

Open the folder in VS Code:

```powershell
code .
```

### 2. Start the Django backend

Open a PowerShell terminal in VS Code and run:

```powershell
cd backend
python -m venv venv
.\venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt
python manage.py migrate
python manage.py check
python manage.py runserver 127.0.0.1:8000
```

Keep this terminal running. The API base URL is:

`http://127.0.0.1:8000/api/`

Django serves the API, not the frontend homepage. It is normal for `http://127.0.0.1:8000/` to show a 404 because the project routes are under `/api/` and `/admin/`.

### 3. Configure AI (optional)

The backend AI provider loads environment variables from `backend/.env`. The repository includes `backend/env.example` as a safe template.

1. In the `backend` folder, copy `env.example` to a new file named `.env`.
2. Open `backend/.env` and set your provider key and model.
3. Keep `.env` local; it is ignored by Git.

Example configuration:

```env
AI_API_KEY=put_your_real_api_key_here
AI_API_BASE_URL=https://openrouter.ai/api/v1/chat/completions
AI_MODEL=openrouter/free
```

Do not put a real API key in `env.example` or commit it to GitHub. If your local configuration file is currently named `env.env`, rename it to `.env` in the `backend` folder so the AI provider can load it.

### 4. Start the frontend

Open a **second** PowerShell terminal in VS Code:

```powershell
cd frontend
```

Recommended: use the VS Code **Live Server** extension.

1. Open `frontend/index.html`.
2. Right-click the file.
3. Select **Open with Live Server**.

Live Server should open a local address similar to:

`http://127.0.0.1:5500/`

The frontend JavaScript is configured to call the backend at `http://127.0.0.1:8000/api/`. Keep both the Live Server and Django terminals running.

If Live Server uses a different port, add that origin to `CORS_ALLOWED_ORIGINS` in `backend/config/settings.py`.

### 5. Create a user account

Open the frontend in your browser, register an account, and then log in. Authenticated API features use JWT tokens.

## API documentation

Backend API base URL:

`http://127.0.0.1:8000/api/`

See [`backend/API_ENDPOINTS.md`](backend/API_ENDPOINTS.md) for the endpoint list, request details, authentication, and implementation notes.

Common endpoint groups include:
- Registration, login, token refresh, logout, and profile
- Projects, papers, notes, and citations
- Milestones, conversations, literature matrix, tasks, and events
- PDF uploads
- AI summarization, keywords, topic suggestions, and topic-gap assistance

## Useful backend commands

Run these from the `backend` folder with the virtual environment activated:

```powershell
python manage.py check
python manage.py migrate
python manage.py test projects
python manage.py send_research_reminders --dry-run
```

## Current development notes

- SQLite is used for local development.
- Some browser-side preferences or demo data may be stored in `localStorage`; this is browser-specific and is not automatically synchronized between devices.
- AI functionality requires valid provider configuration. Without provider credentials, supported endpoints may use baseline behavior or return a configuration error, depending on the feature.
- Reminder email delivery requires SMTP configuration and a scheduled invocation of the reminder command.
- PDF uploads are stored locally during development. Production deployment requires secure storage and access controls.
- Before public deployment, replace the development Django secret with a new secret, set `DEBUG=False`, configure allowed hosts, use HTTPS, and configure production database and file storage.

## Development roadmap

- [x] Build the initial core frontend pages and theme controls.
- [x] Create the Django REST API backend and database models.
- [x] Add JWT authentication and owner-scoped research records.
- [x] Add research-related API endpoints and API documentation.
- [x] Add configurable AI-provider integration and safe environment template.
- [ ] Complete frontend-to-backend integration for all planned screens.
- [ ] Complete responsive and end-to-end testing.
- [ ] Configure production database, secure file storage, and deployment.
- [ ] Complete production security and deployment checks.

## Contributors

- **Jarin Akther Salvi** — Backend development
- **MD. Taiyab Ur Rahman** — Frontend development

## License

No license has been specified yet. Unless a license is added, the repository should not be assumed to grant permission for unrestricted reuse or redistribution.
