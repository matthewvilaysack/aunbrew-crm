# Twenty basics

A beginner's guide to running Twenty yourself, based only on [Twenty's own documentation](https://docs.twenty.com/developers/self-host/capabilities/docker-compose).
Nothing custom to Aun Brew is covered here. That is in [technical.md](technical.md).

## What Twenty is

Twenty is an open source CRM: one place to keep track of the people and companies you work with, and the deals you have with them.
Self-hosting means it runs on your own computer or server instead of on Twenty's cloud.

## The four parts

![How Twenty's parts connect](twenty-basics.png)

```mermaid
flowchart TD
  browser[Your browser] -->|port 3000| server[Server]
  server --> db[(Postgres)]
  server --> redis[(Redis)]
  worker[Worker] --> db
  worker --> redis
```

Docker Compose is the tool that starts all four together, from one file called `docker-compose.yml`.

| Part | What it does |
|---|---|
| Server | The app you open in your browser, and the API behind it |
| Worker | Does background jobs, such as sending email |
| Postgres | The database. Your CRM records live here |
| Redis | Holds the queue of background jobs and a cache |

Only the server can be opened from a browser.
Postgres and Redis are not published, and Twenty says to keep it that way.

## Words you will see

| Word | Meaning |
|---|---|
| Workspace | Your company's space in Twenty. It holds all your records and members |
| Object | A type of thing you track, such as People, Companies or Opportunities |
| Record | One item of that type, such as one person |
| Field | One piece of information on a record, such as a phone number |
| Opportunity | A possible deal or sale |
| View | A saved way of looking at records, with its own filters, sorting and layout |
| Workflow | An automation: when something happens, do these steps |

## Installing it from scratch

Aun Brew's copy is already installed, so skip to [Using it](#using-it).
These are Twenty's steps for a new install, in a new empty folder.

You need Docker, Docker Compose and at least 2 GB of RAM.

1. Download the settings file and the compose file.

   ```bash
   curl -o .env https://raw.githubusercontent.com/twentyhq/twenty/refs/heads/main/packages/twenty-docker/.env.example
   curl -o docker-compose.yml https://raw.githubusercontent.com/twentyhq/twenty/refs/heads/main/packages/twenty-docker/docker-compose.yml
   ```

2. Generate an encryption key and a database password.

   ```bash
   openssl rand -base64 32
   openssl rand -hex 32
   ```

3. In `.env`, uncomment `ENCRYPTION_KEY` and set it to the first value, then uncomment `PG_DATABASE_PASSWORD` and set it to the second.
   Keep the encryption key safe: if you lose it, you lose access to every secret stored in the database.

4. Start it.

   ```bash
   docker compose up -d
   ```

5. Open http://localhost:3000.
   The first user to sign up becomes the admin.

## Using it

Twenty suggests three first steps:

1. **Connect your mailbox** in Settings, Apps preferences, Accounts.
   Emails and calendar events are imported, and contacts are created from them.
   On a self-hosted copy, Google and Microsoft need [extra setup](https://docs.twenty.com/developers/self-host/capabilities/setup) first.
2. **Shape your data** in Settings, Data model.
   Start with People, Companies and Opportunities and add fields to them, because those are the objects that show synced emails and meetings.
3. **Import a CSV** from the command menu (`Cmd+K`).
   Download the sample file first to see the expected format.

## Looking after it

**Back up the database:**

```bash
docker exec twenty-db-1 pg_dump -U postgres default > backup_$(date +%Y%m%d).sql
```

Twenty recommends testing a restore regularly and keeping copies somewhere other than this computer.

**Upgrade** by backing up, stopping Twenty, changing `TAG` in `.env`, and starting it again.
The server updates the database by itself when it starts.

**If emails are not being sent**, the usual cause is that the worker is not running.

**Never run `docker compose down --volumes` on a copy you care about.**
It permanently deletes the database.
It appears in Twenty's troubleshooting page, but only for brand new installs.

## Aun Brew's copy is started differently

The secrets are not in a `.env` file here, so do not run `docker compose up` directly in this folder.
Use the `./crm` script, which supplies them:

| Twenty's docs say | Here, run |
|---|---|
| `docker compose up -d` | `./crm up` |
| `docker compose down` | `./crm down` |
| `docker exec ... pg_dump ...` | `./crm backup` |
| Change `TAG` in `.env` | Change `TAG` in `./crm` |

## Where to read more

- [Docker Compose install](https://docs.twenty.com/developers/self-host/capabilities/docker-compose)
- [Settings](https://docs.twenty.com/developers/self-host/capabilities/setup)
- [Upgrades](https://docs.twenty.com/developers/self-host/capabilities/upgrade-guide)
- [Security](https://docs.twenty.com/developers/self-host/capabilities/security), before putting it on the internet
- [Troubleshooting](https://docs.twenty.com/developers/self-host/capabilities/troubleshooting)
- [Quickstart](https://docs.twenty.com/getting-started/quickstart) and [glossary](https://docs.twenty.com/getting-started/core-concepts/glossary)
