# Aun Brew CRM and agents: technical notes

![Architecture](architecture.png)

The editable version is `architecture.excalidraw` next to this file.

## Pieces

| Piece | Where | Port |
|---|---|---|
| Twenty server | docker compose service `server` | 3000 |
| Twenty worker (runs workflows) | docker compose service `worker` | none |
| Postgres 16 | docker compose service `db` | internal |
| Redis | docker compose service `redis` | internal |
| Agents service | `agents/server.ts`, run with bun | 4020 |
| Outreach log (dry-run sink) | `demo/outreach-mock.ts`, run with bun | 4010 |

## Running it

The CRM stack is started with `./crm up`.
`./crm` pulls its secrets from `pass` (`aunbrew-crm/app-secret`, `encryption-key`, `pg-password`) so none of them live in the repo.
The Twenty image is pinned by digest in `./crm`.
Bump it deliberately, and run `./crm backup` first.

The agents service is started with `bun server.ts` in `agents/`.
The outreach log is started with `bun outreach-mock.ts` in `demo/`.
Neither restarts after a reboot.

## Configuration

The agents service reads these environment variables.

| Variable | Default |
|---|---|
| `CRM_URL` | `http://localhost:3000` |
| `CRM_API_KEY` | `pass show aunbrew-crm/api-key` |
| `SINK_URL` | `http://localhost:4010` |
| `PORT` | `4020` |
| `SMS_PROVIDER` | unset, which sends texts to the dry-run log. Set to `twilio` to send real texts. |

The service refuses to start without an API key.

With `SMS_PROVIDER=twilio` it also reads `twilio-account-sid`, `twilio-auth-token` and `twilio-from-number` from `pass` under `aunbrew-crm/`, and refuses to start if any is missing or empty.
Approving a text then sends it through Twilio, after re-reading the person from the CRM and refusing if Text opt-in is no longer true.
After the text goes out, the person's Last contacted field is set to the time it was sent.
If that update fails, the text stays approved so it is never sent twice, and the approval returns an error saying Last contacted was not saved.
In dry-run mode Last contacted is left alone, because nobody was actually texted.
Email and invoices still go to the sink.

## Agents service

It reads the CRM over the REST API and keeps an approval queue in `agents/state.json`.
Nothing is sent until a person approves an item.
Approving a text posts to `SINK_URL/sms`, and approving an outgoing invoice posts to `SINK_URL/email`.
If the sink answers with an error, the item stays pending and the request fails.

| Endpoint | What it does |
|---|---|
| `GET /` | Approval page |
| `GET /queue` | Queue as JSON |
| `POST /draft/texts` | Drafts one text per person with Text opt-in set and a phone number |
| `POST /draft/invoices` | Drafts one invoice per opportunity at stage Customer that has an amount and a company |
| `POST /invoice/in` | Logs a vendor invoice (`vendor`, `number`, `amount`, `due`) |
| `POST /approve/:id` | Sends the item to the sink and marks it approved |
| `POST /reject/:id` | Marks the item rejected |

Drafting is idempotent.
An item is skipped when a non-rejected item with the same key already exists.
Drafting reports the people or deals it skipped.

Outgoing invoices are written to `agents/invoices/<number>.html`.
Approving a vendor invoice only marks it approved.

## Twenty workflows

Two draft workflows exist, "Text opt-in customers" and "Email regulars".
Each runs Search Records, then an Iterator, then an HTTP Request that posts to the sink.
Twenty blocks calls to internal addresses.
`OUTBOUND_HTTP_ALLOWED_INTERNAL_HOSTS: "host.docker.internal"` is set on the server and worker in `docker-compose.yml` so the HTTP step can reach the sink.

## Tests

Run `bun test` in `agents/`.
The tests use stand-in CRM and sink servers, so nothing touches the network or the real CRM.

## Backups

`./crm backup` writes a gzipped Postgres dump to `~/Backups/aunbrew-crm/`.
Copies of `docker-compose.yml` and `agents/state.json` taken before changes are kept in the same folder.

## Not built yet

- Real texts are coded but unused until the Twilio account, number and business registration exist. Email needs a mail provider.
- Reading vendor invoices from a mailbox. They are posted to `/invoice/in` by hand today.
- Starting the services at login.
- A hosted deployment.
