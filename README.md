# Recipe Vault

A local-only personal recipe manager with an atmospheric glass interface, a React client, a local Fastify API, and SQLite persistence.

The Appearance settings let you choose a background image from your device. Custom backgrounds remain in the browser's local IndexedDB storage, while the interface samples the active image to generate complementary accents for controls, links, focus rings, borders, and selected states. Restoring the bundled Vault background clears that browser-local image.

## Structure

- `apps/web` - Vite, React, and TypeScript frontend.
- `apps/api` - Fastify API server and SQLite migrations.
- `packages/shared` - Shared recipe, nutrition, collection, and meal-plan types.
- `data` - Local SQLite database location.
- `uploads` - Local uploaded recipe images.

## Commands

```bash
npm install
npm run dev
npm run typecheck
npm run test
npm run build
```

The API runs on `http://localhost:4000` and the web app runs on `http://localhost:5173`.

For local development, the Vite app defaults to `http://localhost:4000` for API calls. Production Docker builds use same-origin API calls, so the browser calls `/api` on the same host that served the app. You can override either behavior with `VITE_API_BASE`.

## Docker Deployment

Recipe Vault can run as a single production container. Fastify serves the API, uploaded images, and the built React app from one origin.

```bash
cp .env.example .env
docker compose up -d --build
docker compose logs -f
```

The default Docker URL is `http://localhost:8080`.

Useful checks:

```bash
curl http://localhost:8080/api/health
curl http://localhost:8080/
curl -i http://localhost:8080/api/not-found
```

`/api/not-found` should return a JSON 404 response, not the React app HTML.

To stop the app:

```bash
docker compose down
```

## Docker Configuration

The Compose file reads these values from `.env`:

```bash
RECIPE_VAULT_PORT=8080
RECIPE_VAULT_BIND_ADDR=0.0.0.0
PORT=4000
HOST=0.0.0.0
```

`RECIPE_VAULT_PORT` is the host port. `PORT` is the container port used by Fastify. Leave `HOST=0.0.0.0` inside Docker.

The container runs as the non-root `node` user. The host `data` and `uploads` directories must be writable by that container user. If writes fail on your server, fix ownership or permissions on those directories before starting the container.

## Persistence And Backups

Docker bind-mounts these local folders:

- `./data:/app/data`
- `./uploads:/app/uploads`

The SQLite database is stored at `data/recipe-vault.sqlite`. Uploaded recipe images are stored in `uploads/`.

For a simple backup, stop the container first, then copy both `data/recipe-vault.sqlite` and `uploads/`:

```bash
docker compose down
cp data/recipe-vault.sqlite /path/to/backup/
cp -R uploads /path/to/backup/
docker compose up -d
```

If you need hot backups while the app is running, use SQLite backup tooling instead of copying the database file directly.

## Tailscale Access

Tailscale is expected to run on the host server, outside Docker.

Default tailnet access:

```text
http://<server-tailnet-name-or-ip>:8080
```

By default, `RECIPE_VAULT_BIND_ADDR=0.0.0.0` exposes the port on both LAN interfaces and Tailscale. To expose only on Tailscale, set `RECIPE_VAULT_BIND_ADDR` in `.env` to the host server's Tailscale IP, then restart:

```bash
docker compose up -d
```

This deployment does not add app-level authentication, public internet exposure, TLS termination, or a Tailscale sidecar.
