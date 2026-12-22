import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"

export type Config = { crmUrl: string; apiKey: string; sinkUrl: string; stateFile: string; invoicesDir: string; sms?: (to: string, message: string) => Promise<void> }
type Kind = "text" | "invoice-out" | "invoice-in"
type Item = { id: string; kind: Kind; status: "pending" | "approved" | "rejected"; summary: string; payload: Record<string, any>; createdAt: string }

const usd = (micros: number) => (micros / 1e6).toLocaleString("en-US", { style: "currency", currency: "USD" })
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!)
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "")

export function createAgents(cfg: Config) {
  mkdirSync(cfg.invoicesDir, { recursive: true })
  const items: Item[] = existsSync(cfg.stateFile) ? JSON.parse(readFileSync(cfg.stateFile, "utf8")) : []
  const save = () => writeFileSync(cfg.stateFile, JSON.stringify(items, null, 2))

  async function crm(path: string) {
    const r = await fetch(`${cfg.crmUrl}/rest/${path}`, { headers: { Authorization: `Bearer ${cfg.apiKey}` } })
    if (!r.ok) throw new Error(`CRM ${path} returned ${r.status}`)
    return (await r.json()).data
  }

  async function markContacted(personId: string) {
    const r = await fetch(`${cfg.crmUrl}/rest/people/${personId}`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${cfg.apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({ lastContacted: new Date().toISOString() }),
    })
    if (!r.ok) throw new Error(`text sent, but Last contacted was not saved: CRM returned ${r.status}`)
  }

  async function send(path: string, body: object) {
    const r = await fetch(`${cfg.sinkUrl}${path}`, { method: "POST", body: JSON.stringify(body) })
    if (!r.ok) throw new Error(`sink ${path} returned ${r.status}`)
  }

  function enqueue(kind: Kind, summary: string, payload: Record<string, any>, dedupeKey: string) {
    if (items.some((i) => i.status !== "rejected" && i.payload.dedupeKey === dedupeKey)) return false
    items.push({ id: crypto.randomUUID().slice(0, 8), kind, status: "pending", summary, payload: { ...payload, dedupeKey }, createdAt: new Date().toISOString() })
    return true
  }

  async function draftTexts() {
    const { people } = await crm("people?limit=200&filter=" + encodeURIComponent("textOptIn[eq]:true"))
    let drafted = 0
    const skipped: string[] = []
    for (const p of people) {
      const number = p.phones?.primaryPhoneNumber
      if (!number) { skipped.push(`${p.name.firstName} ${p.name.lastName}`); continue }
      const to = `${p.phones.primaryPhoneCallingCode || "+1"}${number}`
      const message = `Hi ${p.name.firstName}, your ${p.favoriteDrink || "usual"} is on us this Friday at Aun Brew. Reply STOP to opt out.`
      if (enqueue("text", `Text ${p.name.firstName}: ${message}`, { to, message, personId: p.id }, `text:${to}:${message}`)) drafted++
    }
    save()
    return { drafted, optedIn: people.length, skippedNoPhone: skipped }
  }

  async function draftInvoices() {
    const [{ opportunities }, { companies }] = await Promise.all([
      crm("opportunities?limit=200&filter=" + encodeURIComponent("stage[eq]:CUSTOMER")),
      crm("companies?limit=200"),
    ])
    const byId = new Map<string, any>(companies.map((c: any) => [c.id, c]))
    let drafted = 0
    const skipped: string[] = []
    for (const o of opportunities) {
      const amount = Number(o.amount?.amountMicros ?? 0)
      const company = byId.get(o.companyId)
      if (!amount || !company) { skipped.push(o.name); continue }
      const number = `AB-${o.id.slice(0, 6).toUpperCase()}`
      const due = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10)
      const file = `${cfg.invoicesDir}/${number}.html`
      const summary = `Invoice ${number} to ${company.name}: ${usd(amount)}, due ${due}`
      if (!enqueue("invoice-out", summary, { number, company: company.name, amountMicros: amount, due, file }, `inv-out:${o.id}`)) continue
      writeFileSync(file, `<!doctype html><meta charset=utf-8><title>${number}</title><body style="font:16px system-ui;max-width:640px;margin:40px auto"><h1>Invoice ${number}</h1><p>Aun Brew &amp; Co.<br>Bill to: ${esc(company.name)}</p><table border=1 cellpadding=8 style="border-collapse:collapse;width:100%"><tr><th align=left>Description<th align=right>Amount</tr><tr><td>${esc(o.name)}<td align=right>${usd(amount)}</tr><tr><td><b>Total due ${due}</b><td align=right><b>${usd(amount)}</b></tr></table>`)
      drafted++
    }
    save()
    return { drafted, wonDeals: opportunities.length, skippedNoAmountOrCompany: skipped }
  }

  function logVendorInvoice(b: any) {
    for (const k of ["vendor", "number", "amount", "due"]) if (b?.[k] === undefined) throw new Error(`missing ${k}`)
    const amountMicros = Math.round(Number(b.amount) * 1e6)
    if (!Number.isFinite(amountMicros) || amountMicros <= 0) throw new Error("amount must be a positive number")
    const drafted = enqueue("invoice-in", `Vendor invoice ${b.number} from ${b.vendor}: ${usd(amountMicros)}, due ${b.due}`, { vendor: b.vendor, number: b.number, amountMicros, due: b.due }, `inv-in:${b.vendor}:${b.number}`)
    save()
    return { drafted }
  }

  function pending(id: string) {
    const item = items.find((i) => i.id === id)
    if (!item) throw new Error(`no item ${id}`)
    if (item.status !== "pending") throw new Error(`item ${id} is already ${item.status}`)
    return item
  }

  async function sendText(item: Item) {
    const { to, message, personId } = item.payload
    if (!cfg.sms) return send("/sms", { to, message })
    const { person } = await crm(`people/${personId}`)
    if (person.textOptIn !== true) throw new Error(`${person.name.firstName} is no longer opted in to texts`)
    await cfg.sms(to, message)
  }

  async function approve(id: string) {
    const item = pending(id)
    if (item.kind === "text") await sendText(item)
    if (item.kind === "invoice-out") await send("/email", { to: `billing@${slug(item.payload.company)}.example.com`, message: item.summary })
    item.status = "approved"
    save()
    if (item.kind === "text" && cfg.sms) await markContacted(item.payload.personId)
  }

  function reject(id: string) {
    pending(id).status = "rejected"
    save()
  }

  function page() {
    const rows = [...items].reverse().map((i) => {
      const act = i.status === "pending" ? `<form method=post action=/approve/${i.id}><button>Approve</button></form><form method=post action=/reject/${i.id}><button>Reject</button></form>` : i.status
      return `<tr><td>${i.kind}<td>${esc(i.summary)}<td>${act}</tr>`
    }).join("")
    return `<!doctype html><meta charset=utf-8><title>Aun Brew agents</title><body style="font:16px system-ui;padding:32px"><h2>Aun Brew agents (nothing is sent to customers)</h2><form method=post action=/draft/texts style=display:inline><button>Draft texts</button></form> <form method=post action=/draft/invoices style=display:inline><button>Draft invoices</button></form><table border=1 cellpadding=8 style="border-collapse:collapse;margin-top:16px"><tr><th>Kind<th>Item<th>Action</tr>${rows}</table>`
  }

  async function fetchHandler(req: Request) {
    const { pathname } = new URL(req.url)
    if (req.method === "GET" && pathname === "/") return new Response(page(), { headers: { "content-type": "text/html" } })
    if (req.method === "GET" && pathname === "/queue") return Response.json(items)
    if (req.method === "GET" && pathname.startsWith("/invoices/")) return new Response(Bun.file(`${cfg.invoicesDir}/${pathname.split("/").pop()}`))
    if (req.method !== "POST") return new Response("not found", { status: 404 })

    const fromForm = req.headers.get("content-type")?.includes("form")
    const done = (result: unknown) => (fromForm ? new Response(null, { status: 303, headers: { Location: "/" } }) : Response.json(result))
    if (pathname === "/draft/texts") return done(await draftTexts())
    if (pathname === "/draft/invoices") return done(await draftInvoices())
    if (pathname === "/invoice/in") return Response.json(logVendorInvoice(await req.json()))
    const m = pathname.match(/^\/(approve|reject)\/([\w-]+)$/)
    if (m) {
      await (m[1] === "approve" ? approve(m[2]) : reject(m[2]))
      return done({ ok: true })
    }
    return new Response("not found", { status: 404 })
  }

  return async (req: Request) => {
    try {
      return await fetchHandler(req)
    } catch (e) {
      return Response.json({ error: (e as Error).message }, { status: 400 })
    }
  }
}
