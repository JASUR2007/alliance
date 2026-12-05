# Alliance

Alliance is a project administration dashboard. Use it to create projects, update their status, and track the totals by status.

- `frontend/` contains the dashboard and Nginx configuration. Nginx serves the UI and proxies API requests to the backend.
- `backend/` contains the Node.js API. It stores projects in SQLite on the `alliance-data` Docker volume.

## Run with Docker Compose

1. Copy `.env.example` to `.env` and set `ADMIN_TOKEN` to a random, URL-safe secret of at least 24 characters.
2. Run `docker compose up --build -d`.
3. Open [Alliance Admin](http://localhost:8080/admin) and sign in with your token.

Compose binds the dashboard to loopback. Set `ALLIANCE_PORT` in `.env` to change the host port. For remote access, terminate HTTPS in front of the dashboard. The browser holds the token in memory until you sign out or reload.

## API

- `GET /api/health` reports service availability.
- `GET /api/projects` lists projects.
- `POST /api/projects` creates a project from `name` and `status`.
- `PATCH /api/projects/:id` updates a project's `status`.

Project routes require `Authorization: Bearer <ADMIN_TOKEN>`. The accepted statuses are `Planned`, `Active`, and `Completed`.

The [Durxen dashboard](https://github.com/Mahima0824/durxen) served as a feature reference for this implementation.
