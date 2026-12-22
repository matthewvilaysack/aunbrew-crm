import Anthropic from "@anthropic-ai/sdk"
import { afterAll, beforeAll, expect, test } from "bun:test"
import { buildDossiers, claudeModel, createAsk, createCrmReader, type Model } from "./ask"

const tables: Record<string, any[]> = {
  people: [
    { id: "p1", name: { firstName: "Pa", lastName: "Vang" }, jobTitle: "Contractor", companyId: "c1", emails: { primaryEmail: "pa@example.com" } },
    { id: "p2", name: { firstName: "Dana", lastName: "Ruiz" }, jobTitle: "Operations Manager", companyId: null },
    { id: "p3", name: { firstName: "Lee", lastName: "Moua" }, jobTitle: "", companyId: null },
  ],
  companies: [{ id: "c1", name: "Vang Electric" }],
  notes: [{ id: "n1", title: "Met at Riverside Market", bodyV2: { markdown: "Rewired the back room at Riverside Market, does commercial plumbing too." } }],
  noteTargets: [{ noteId: "n1", targetPersonId: "p1" }, { noteId: "missing", targetPersonId: "p2" }],
  messageParticipants: [{ messageId: "m1", personId: "p2" }, { messageId: "m2", personId: "p3" }, { messageId: "m1", personId: null }],
  messages: [
    { id: "m1", subject: "Catering for 80", text: "Dana ran the food logistics for the Hmong New Year booth.", receivedAt: "2026-11-02T10:00:00Z" },
    { id: "m2", subject: "FIELD_RESTRICTED_ADDITIONAL_PERMISSIONS_REQUIRED", text: "FIELD_RESTRICTED_ADDITIONAL_PERMISSIONS_REQUIRED" },
  ],
}

let crm: ReturnType<typeof Bun.serve>, requests: string[] = []
beforeAll(() => {
  crm = Bun.serve({ port: 0, fetch: (r) => {
    const url = new URL(r.url)
    requests.push(url.pathname + url.search)
    if (r.headers.get("authorization") !== "Bearer k") return new Response("no", { status: 401 })
    const object = url.pathname.split("/").pop()!
    const rows = tables[object] ?? []
    const page = url.searchParams.get("starting_after") ? rows.slice(2) : rows.slice(0, 2)
    return Response.json({ data: { [object]: page }, pageInfo: { hasNextPage: !url.searchParams.get("starting_after") && rows.length > 2, endCursor: "cur2" } })
  } })
})
afterAll(() => crm.stop())

const gather = () => buildDossiers(createCrmReader(`http://localhost:${crm.port}`, "k"))
const stub = (reply: Awaited<ReturnType<Model>>): Model => async () => reply

test("pagination follows the cursor so the third person is not lost", async () => {
  requests = []
  const { dossiers } = await gather()
  expect(dossiers.map((d) => d.id)).toEqual(["p1", "p2", "p3"])
  expect(requests).toContain("/rest/people?limit=200&starting_after=cur2")
})

test("notes and emails attach to the right person and restricted emails are skipped and reported", async () => {
  const { dossiers, stats } = await gather()
  const [pa, dana, lee] = dossiers
  expect(pa.company).toBe("Vang Electric")
  expect(pa.notes[0]).toContain("commercial plumbing")
  expect(dana.notes).toEqual([])
  expect(dana.emails[0]).toContain("food logistics")
  expect(lee.emails).toEqual([])
  expect(stats).toEqual({ people: 3, notes: 1, emails: 1, emailsRestricted: true })
})

test("a cited person who is not in the CRM is dropped, never shown", async () => {
  const ask = createAsk(gather, stub({ answer: "Pa and Pat", matches: [
    { personId: "p1", why: "plumbing in a note", source: "crm" },
    { personId: "invented-99", why: "made up", source: "crm" },
  ] }))
  const res = await ask("who knows plumbing?")
  expect(res.matches).toEqual([{ personId: "p1", name: "Pa Vang", why: "plumbing in a note", source: "crm" }])
  expect(res.droppedCitations).toEqual(["invented-99"])
})

test("the model sees every dossier and the web flag", async () => {
  let seen: { ids: string[]; web: boolean } | undefined
  const ask = createAsk(gather, async (_q, dossiers, web) => { seen = { ids: dossiers.map((d) => d.id), web }; return { answer: "No one.", matches: [] } })
  const res = await ask("who can fix a espresso machine?", true)
  expect(seen).toEqual({ ids: ["p1", "p2", "p3"], web: true })
  expect(res.matches).toEqual([])
})

test("an empty question is refused before touching the CRM", async () => {
  requests = []
  const ask = createAsk(gather, stub({ answer: "", matches: [] }))
  await expect(ask("   ")).rejects.toThrow("ask a question")
  expect(requests).toEqual([])
})

test("a CRM error surfaces instead of an empty answer", async () => {
  const ask = createAsk(() => buildDossiers(createCrmReader(`http://localhost:${crm.port}`, "wrong")), stub({ answer: "", matches: [] }))
  await expect(ask("anyone?")).rejects.toThrow("returned 401")
})

const live = process.env.LIVE === "1" ? test : test.skip

live("live: Claude finds the plumber and returns no one for a skill nobody has", async () => {
  const ask = createAsk(gather, claudeModel(new Anthropic()))
  const plumbing = await ask("who do I know who is good at plumbing?")
  expect(plumbing.matches.map((m) => m.personId)).toEqual(["p1"])
  expect(plumbing.droppedCitations).toEqual([])
  const none = await ask("who do I know who is good at underwater welding?")
  expect(none.matches).toEqual([])
  expect(none.droppedCitations).toEqual([])
}, 120_000)
