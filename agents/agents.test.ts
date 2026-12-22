import { afterAll, beforeAll, expect, test } from "bun:test"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { createAgents } from "./agents"

const people = [
  { name: { firstName: "Maya", lastName: "Thao" }, favoriteDrink: "Taro", phones: { primaryPhoneNumber: "9165550100", primaryPhoneCallingCode: "+1" }, id: "p1", textOptIn: true },
  { name: { firstName: "Kevin", lastName: "Lor" }, favoriteDrink: "", phones: { primaryPhoneNumber: "" }, id: "p2", textOptIn: true },
]
const opportunities = [
  { id: "aaaaaa11", name: "Booth", companyId: "c1", amount: { amountMicros: 2_500_000_000 } },
  { id: "bbbbbb22", name: "No company", companyId: null, amount: { amountMicros: 100_000_000 } },
]
const companies = [{ id: "c1", name: "Hmong Committee" }]

let crm: ReturnType<typeof Bun.serve>, sink: ReturnType<typeof Bun.serve>, sunk: { path: string; body: any }[] = [], failSink = false, textOptIn = true, sentSms: [string, string][] = [], patched: { path: string; body: any }[] = [], failPatch = false
beforeAll(() => {
  crm = Bun.serve({ port: 0, fetch: (r) => {
    const p = new URL(r.url).pathname
    if (r.method === "PATCH") {
      if (failPatch) return new Response("down", { status: 503 })
      return r.json().then((body) => { patched.push({ path: p, body }); return Response.json({ data: {} }) })
    }
    if (p.startsWith("/rest/people/")) return Response.json({ data: { person: { ...people[0], textOptIn } } })
    const data = p.endsWith("/people") ? { people } : p.endsWith("/opportunities") ? { opportunities } : { companies }
    return Response.json({ data })
  } })
  sink = Bun.serve({ port: 0, fetch: async (r) => {
    if (failSink) return new Response("down", { status: 503 })
    sunk.push({ path: new URL(r.url).pathname, body: await r.json() })
    return Response.json({ ok: true })
  } })
})
afterAll(() => { crm.stop(); sink.stop() })

function fresh(useSms = false) {
  const dir = mkdtempSync(`${tmpdir()}/agents-`)
  sunk = []
  sentSms = []
  patched = []
  failPatch = false
  failSink = false
  textOptIn = true
  return createAgents({ sms: useSms ? async (to, m) => { sentSms.push([to, m]) } : undefined, crmUrl: `http://localhost:${crm.port}`, apiKey: "k", sinkUrl: `http://localhost:${sink.port}`, stateFile: `${dir}/state.json`, invoicesDir: `${dir}/inv` })
}
const post = (h: ReturnType<typeof fresh>, path: string, body?: object) => h(new Request(`http://x${path}`, { method: "POST", body: body && JSON.stringify(body) }))
const queue = async (h: ReturnType<typeof fresh>) => (await h(new Request("http://x/queue"))).json() as Promise<any[]>

test("drafting texts skips people with no phone and reports them", async () => {
  const h = fresh()
  const out = await (await post(h, "/draft/texts")).json()
  expect(out).toEqual({ drafted: 1, optedIn: 2, skippedNoPhone: ["Kevin Lor"] })
})

test("drafting twice does not duplicate", async () => {
  const h = fresh()
  await post(h, "/draft/texts")
  expect((await (await post(h, "/draft/texts")).json()).drafted).toBe(0)
  expect(await queue(h)).toHaveLength(1)
})

test("nothing reaches the sink until approval", async () => {
  const h = fresh()
  await post(h, "/draft/texts")
  expect(sunk).toHaveLength(0)
  const [item] = await queue(h)
  await post(h, `/approve/${item.id}`)
  expect(sunk).toEqual([{ path: "/sms", body: { to: "+19165550100", message: item.payload.message } }])
})

test("approving twice is refused", async () => {
  const h = fresh()
  await post(h, "/draft/texts")
  const [item] = await queue(h)
  await post(h, `/approve/${item.id}`)
  const r = await post(h, `/approve/${item.id}`)
  expect(r.status).toBe(400)
  expect(sunk).toHaveLength(1)
})

test("a failing sink leaves the item pending", async () => {
  const h = fresh()
  await post(h, "/draft/texts")
  const [item] = await queue(h)
  failSink = true
  expect((await post(h, `/approve/${item.id}`)).status).toBe(400)
  expect((await queue(h))[0].status).toBe("pending")
})

test("invoices skip deals without a company and bill the rest", async () => {
  const h = fresh()
  const out = await (await post(h, "/draft/invoices")).json()
  expect(out).toEqual({ drafted: 1, wonDeals: 2, skippedNoAmountOrCompany: ["No company"] })
  expect((await queue(h))[0].summary).toBe(`Invoice AB-AAAAAA to Hmong Committee: $2,500.00, due ${new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10)}`)
})

test("vendor invoice rejects a bad amount", async () => {
  const h = fresh()
  const r = await post(h, "/invoice/in", { vendor: "V", number: "1", amount: "abc", due: "2027-01-01" })
  expect(r.status).toBe(400)
})

test("with a text provider, approval sends through it and not the sink", async () => {
  const h = fresh(true)
  await post(h, "/draft/texts")
  const [item] = await queue(h)
  await post(h, `/approve/${item.id}`)
  expect(sentSms).toEqual([["+19165550100", item.payload.message]])
  expect(sunk).toHaveLength(0)
})

test("with a text provider, someone who opted out since drafting is not texted", async () => {
  const h = fresh(true)
  await post(h, "/draft/texts")
  const [item] = await queue(h)
  textOptIn = false
  const r = await post(h, `/approve/${item.id}`)
  expect(r.status).toBe(400)
  expect(sentSms).toHaveLength(0)
  expect((await queue(h))[0].status).toBe("pending")
})

test("a text sent through the provider stamps the person's last contacted time", async () => {
  const h = fresh(true)
  await post(h, "/draft/texts")
  const [item] = await queue(h)
  const before = Date.now()
  await post(h, `/approve/${item.id}`)
  expect(patched).toHaveLength(1)
  expect(patched[0].path).toBe("/rest/people/p1")
  expect(Date.parse(patched[0].body.lastContacted)).toBeGreaterThanOrEqual(before - 1000)
})

test("a dry-run approval does not stamp last contacted", async () => {
  const h = fresh()
  await post(h, "/draft/texts")
  const [item] = await queue(h)
  await post(h, `/approve/${item.id}`)
  expect(sunk).toHaveLength(1)
  expect(patched).toHaveLength(0)
})

test("if last contacted cannot be saved, the sent text stays approved and the error is reported", async () => {
  const h = fresh(true)
  await post(h, "/draft/texts")
  const [item] = await queue(h)
  failPatch = true
  const r = await post(h, `/approve/${item.id}`)
  expect(r.status).toBe(400)
  expect((await r.json()).error).toContain("Last contacted")
  expect(sentSms).toHaveLength(1)
  expect((await queue(h))[0].status).toBe("approved")
})
