import Anthropic from "@anthropic-ai/sdk"

export type Match = { personId: string; name: string; why: string; source: "crm" | "web" }
export type Answer = { answer: string; matches: Match[]; droppedCitations: string[]; sources: { people: number; notes: number; emails: number; emailsRestricted: boolean } }
type ModelReply = { answer: string; matches: { personId: string; why: string; source: "crm" | "web" }[] }
export type Model = (question: string, dossiers: Dossier[], web: boolean) => Promise<ModelReply>
type Dossier = { id: string; name: string; jobTitle: string; company: string; email: string; linkedin: string; lastContacted: string | null; notes: string[]; emails: string[] }

const RESTRICTED = "FIELD_RESTRICTED_ADDITIONAL_PERMISSIONS_REQUIRED"
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}...` : s)

export function createCrmReader(crmUrl: string, apiKey: string) {
  return async function all(object: string): Promise<any[]> {
    const rows: any[] = []
    let cursor: string | undefined
    do {
      const qs = `limit=200${cursor ? `&starting_after=${encodeURIComponent(cursor)}` : ""}`
      const r = await fetch(`${crmUrl}/rest/${object}?${qs}`, { headers: { Authorization: `Bearer ${apiKey}` } })
      if (!r.ok) throw new Error(`CRM ${object} returned ${r.status}`)
      const body = await r.json()
      rows.push(...(Object.values(body.data)[0] as any[]))
      cursor = body.pageInfo?.hasNextPage ? body.pageInfo.endCursor : undefined
    } while (cursor)
    return rows
  }
}

export async function buildDossiers(all: (object: string) => Promise<any[]>) {
  const [people, companies, notes, noteTargets, participants, messages] = await Promise.all(
    ["people", "companies", "notes", "noteTargets", "messageParticipants", "messages"].map(all),
  )
  const companyName = new Map(companies.map((c) => [c.id, c.name]))
  const noteById = new Map(notes.map((n) => [n.id, n]))
  const messageById = new Map(messages.map((m) => [m.id, m]))
  const emailsRestricted = messages.some((m) => m.text === RESTRICTED || m.subject === RESTRICTED)

  const dossiers: Dossier[] = people.map((p) => ({
    id: p.id,
    name: `${p.name?.firstName ?? ""} ${p.name?.lastName ?? ""}`.trim(),
    jobTitle: p.jobTitle ?? "",
    company: companyName.get(p.companyId) ?? "",
    email: p.emails?.primaryEmail ?? "",
    linkedin: p.linkedinLink?.primaryLinkUrl ?? "",
    lastContacted: p.lastContacted ?? null,
    notes: [],
    emails: [],
  }))
  const byId = new Map(dossiers.map((d) => [d.id, d]))

  let noteCount = 0
  for (const t of noteTargets) {
    const note = noteById.get(t.noteId), d = byId.get(t.targetPersonId)
    if (!note || !d) continue
    d.notes.push(clip(`${note.title}: ${note.bodyV2?.markdown ?? ""}`, 1500))
    noteCount++
  }

  let emailCount = 0
  for (const part of participants) {
    const m = messageById.get(part.messageId), d = byId.get(part.personId)
    if (!m || !d || m.text === RESTRICTED || d.emails.length >= 8) continue
    d.emails.push(clip(`${m.receivedAt?.slice(0, 10) ?? ""} ${m.subject}: ${m.text ?? ""}`, 600))
    emailCount++
  }

  return { dossiers, stats: { people: dossiers.length, notes: noteCount, emails: emailCount, emailsRestricted } }
}

const SYSTEM = `You help a small business owner find people in their own CRM.
You get one dossier per person: name, job title, company, notes and recent emails.
Answer questions like "who do I know who is good at X?" by naming only people whose dossier supports it, and say in one sentence per person what in their record shows it.
Every personId you return must be copied exactly from a dossier. Never invent a person.
If nobody fits, say so plainly and return an empty matches list.
When web search is available, you may use it only to learn more about people who are already in the dossiers; mark such matches with source "web".`

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["answer", "matches"],
  properties: {
    answer: { type: "string" },
    matches: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["personId", "why", "source"],
        properties: { personId: { type: "string" }, why: { type: "string" }, source: { type: "string", enum: ["crm", "web"] } },
      },
    },
  },
}

export function claudeModel(client: Anthropic): Model {
  return async (question, dossiers, web) => {
    const response = await client.beta.messages.create({
      model: "claude-opus-5-5",
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "medium", format: { type: "json_schema", schema: SCHEMA } },
      system: SYSTEM,
      tools: web ? [{ type: "web_search_20260318", name: "web_search", max_uses: 5 }] : undefined,
      messages: [{ role: "user", content: `Dossiers:\n${JSON.stringify(dossiers)}\n\nQuestion: ${question}` }],
    })
    if (response.stop_reason === "refusal") throw new Error(`Claude declined: ${response.stop_details?.explanation ?? "no reason given"}`)
    if (response.stop_reason === "max_tokens") throw new Error("Claude ran out of room before finishing the answer")
    const text = response.content.filter((b) => b.type === "text").map((b) => b.text).join("")
    return JSON.parse(text)
  }
}

export function createAsk(gather: () => Promise<Awaited<ReturnType<typeof buildDossiers>>>, model: Model) {
  return async function ask(question: string, web = false): Promise<Answer> {
    if (!question.trim()) throw new Error("ask a question")
    const { dossiers, stats } = await gather()
    const reply = await model(question, dossiers, web)
    const known = new Map(dossiers.map((d) => [d.id, d.name]))
    const matches: Match[] = [], droppedCitations: string[] = []
    for (const m of reply.matches) {
      const name = known.get(m.personId)
      if (name === undefined) droppedCitations.push(m.personId)
      else matches.push({ ...m, name })
    }
    return { answer: reply.answer, matches, droppedCitations, sources: stats }
  }
}
