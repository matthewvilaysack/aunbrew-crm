// Local stand-in for an SMS and email provider. Logs every request, sends nothing.
import { appendFileSync, existsSync, readFileSync } from "node:fs"

const LOG = new URL("./outreach.log", import.meta.url).pathname
Bun.serve({
  port: 4010,
  async fetch(req) {
    const url = new URL(req.url)
    if (req.method === "POST") {
      const body = await req.text()
      appendFileSync(LOG, JSON.stringify({ at: new Date().toISOString(), path: url.pathname, body: JSON.parse(body || "{}") }) + "\n")
      return Response.json({ ok: true, dryRun: true })
    }
    const rows = existsSync(LOG) ? readFileSync(LOG, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []
    const html = rows.reverse().map((r) => `<tr><td>${r.at.slice(11, 19)}</td><td>${r.path}</td><td>${r.body.to ?? ""}</td><td>${r.body.message ?? r.body.subject ?? ""}</td></tr>`).join("")
    return new Response(`<!doctype html><meta charset=utf-8><title>Outreach log</title><body style="font:16px system-ui;padding:32px"><h2>Outreach log (dry run, nothing is sent)</h2><table cellpadding=8 border=1 style="border-collapse:collapse"><tr><th>Time<th>Endpoint<th>To<th>Message</tr>${html}</table>`, { headers: { "content-type": "text/html" } })
  },
})
console.log("outreach mock on :4010")
