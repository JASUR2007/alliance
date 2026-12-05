# Alliance

Alliance is a project administration dashboard. Use it to create projects, update their status, and track the totals by status.

- `frontend/` contains the dashboard and Nginx configuration. Nginx serves the UI and proxies API requests to the backend.
- `backend/` contains the Node.js API. It stores projects in SQLite on the `alliance-data` Docker volume.

## Run with Docker Compose

1. Run `docker compose up --build -d`.
2. Open [Alliance Admin](http://localhost:8080/admin).

The dashboard opens directly and Compose publishes it on loopback. Set `ALLIANCE_PORT` in `.env` to change the host port.

## API

- `GET /api/health` reports service availability.
- `GET /api/projects` lists projects.
- `POST /api/projects` creates a project from `name` and `status`.
- `PATCH /api/projects/:id` updates a project's `status`.

Send JSON for project creation and updates. The accepted statuses are `Planned`, `Active`, and `Completed`.

The [Durxen dashboard](https://github.com/Mahima0824/durxen) served as a feature reference for this implementation.
