# Dudes hangout bot

Discord bot that posts a **weekly in-person hangout vote**, sends **reminders** if nobody has voted, then **auto-closes** and announces the outcome (including playful shame lines on “NO”).

Stack: Node.js, TypeScript, discord.js v14, Prisma, PostgreSQL, Luxon, Zod, Pino.

## Hosting note

This is a **long-running Node process** (Discord gateway client), not a static website. You typically run it on a **VPS**, **container host**, or a **PaaS** that supports always-on workers (for example Railway, Fly.io, Render, or a small VM). A normal “shared PHP web host” is usually **not** a good fit unless it supports persistent Node processes.

## Configuration: `.env` or JSON

Some hosts discourage `.env`. This bot supports an optional JSON file with the **same keys** as environment variables:

- **`config.json`** or **`json.config`** in the process working directory (`config.json` is checked first).
- Or set **`CONFIG_PATH`** to a relative or absolute path (for example `/run/secrets/bot.json` on a VPS).

**Precedence:** for each key, a **non-empty environment variable** wins; otherwise the value from JSON is used.

Copy `config.example.json` to `config.json` (or `json.config`), fill in values, and keep that file **out of git** (it is listed in `.gitignore`). Avoid committing real tokens.

`LOG_LEVEL` is optional and defaults to `info`.

If `CONFIG_PATH` is set but the file is missing, startup fails fast with an error.

## Quick start (local)

1. Create a Postgres database and configure secrets using **either** `.env` (from `.env.example`) **or** `config.json` / `json.config` as described above.
2. Create a Discord application + bot token, and set `DISCORD_TOKEN` + `DISCORD_CLIENT_ID` (and `DATABASE_URL`) in your chosen config source.
3. Install and migrate:

```bash
npm install
npx prisma migrate dev
npm run dev
```

4. In Discord, run `/hangout-config` (Manage Server permission) to pick channel, schedule, vote window, reminders, and optional voter role.

## Docker

Build and run with `DATABASE_URL`, `DISCORD_TOKEN`, and `DISCORD_CLIENT_ID` provided at runtime (environment **or** a mounted `config.json` at `/app/config.json`):

```bash
docker build -t hangout-bot .
docker run --env-file .env hangout-bot
# or (example) mount a JSON config:
# docker run -v /path/on/host/config.json:/app/config.json:ro hangout-bot
```

The container runs `prisma migrate deploy` on startup, then starts the bot.

## GitHub

1. Create a new empty repository on GitHub (no README/license if you will push an existing tree).
2. From this folder:

```bash
git init
git add .
git commit -m "Initial commit: weekly hangout vote bot"
git branch -M main
git remote add origin https://github.com/<you>/<repo>.git
git push -u origin main
```

If you use the [GitHub CLI](https://cli.github.com/):

```bash
gh repo create <you>/hangout-bot --private --source=. --remote=origin --push
```

## Production checklist

- Prefer `LOG_LEVEL=info` (or `warn`) in production.
- Run **one** bot instance per token (or add distributed locking if you intentionally scale horizontally).
- Ensure the database is reachable from your host and migrations have been applied (`migrate deploy`).
