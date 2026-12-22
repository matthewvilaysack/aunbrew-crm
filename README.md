# Aun Brew CRM

A small-business CRM setup that turns contacts into outreach without anything leaving the shop unapproved.
It started as the CRM for Aun Brew, a coffee shop that runs community events, and is meant to work for any small business that lives on regulars and local partners.

## What's here

- `crm` and `docker-compose.yml` run a self-hosted Twenty CRM, with secrets pulled from `pass`.
- `agents/` is a bun service that drafts texts to opted-in regulars and invoices for won deals into an approval queue. Nothing is sent until a person approves it.
- `agents/ask.ts` answers "who do I know who is good at X?" over the CRM. It reads people, companies and the notes linked to each person, then has Claude name only people whose record supports the answer. Any person it names who isn't in the CRM is dropped before you see it.
- `desktop/` is a Tauri app: the CRM on the left, the "Ask your network" chat on the right. Clicking a name opens that person in the CRM pane.

## Running it

```sh
cd agents && bun install && bun server.ts      # agents + /ask on 127.0.0.1:4020
cd desktop && bun install && bunx tauri dev     # the desktop app
```

The desktop app starts the agents service itself if nothing is listening on 4020.
`/ask` needs an Anthropic API key in `pass` at `aunbrew-crm/anthropic-api-key` (or `ANTHROPIC_API_KEY`) and stays off without one.
It reads the hosted workspace with `aunbrew-crm/cloud-api-key`, and `ASK_CRM_URL` points it somewhere else.
The web search toggle in the chat sends the names of people in your CRM to a web search, so it is off by default.

More detail is in [docs/technical.md](docs/technical.md).

## Tests

```sh
cd agents && bun test            # stand-in CRM and model, no network
cd agents && LIVE=1 bun test     # also asks Claude two questions against fixture data
```
