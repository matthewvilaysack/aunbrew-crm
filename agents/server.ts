import Anthropic from "@anthropic-ai/sdk"
import { $ } from "bun"
import { createAgents } from "./agents"
import { buildDossiers, claudeModel, createAsk, createCrmReader } from "./ask"
import { createTwilioSender } from "./twilio"

const apiKey = process.env.CRM_API_KEY ?? (await $`pass show aunbrew-crm/api-key`.text()).trim()
if (!apiKey) throw new Error("no CRM API key: set CRM_API_KEY or store aunbrew-crm/api-key in pass")

const pass = async (entry: string) => {
  const v = (await $`pass show aunbrew-crm/${entry}`.text()).trim()
  if (!v) throw new Error(`aunbrew-crm/${entry} is empty in pass`)
  return v
}
const passIfPresent = async (entry: string) => (await $`pass show aunbrew-crm/${entry}`.nothrow().quiet()).stdout.toString().trim()

const sms = process.env.SMS_PROVIDER === "twilio"
  ? createTwilioSender({ accountSid: await pass("twilio-account-sid"), authToken: await pass("twilio-auth-token"), from: await pass("twilio-from-number") })
  : undefined

const agents = createAgents({
  sms,
  crmUrl: process.env.CRM_URL ?? "http://localhost:3000",
  apiKey,
  sinkUrl: process.env.SINK_URL ?? "http://localhost:4010",
  stateFile: `${import.meta.dir}/state.json`,
  invoicesDir: `${import.meta.dir}/invoices`,
})

const askCrmUrl = process.env.ASK_CRM_URL ?? "https://aunbrew.twenty.com"
const askCrmKey = process.env.ASK_CRM_API_KEY ?? await pass("cloud-api-key")
const anthropicKey = process.env.ANTHROPIC_API_KEY || await passIfPresent("anthropic-api-key")
const ask = anthropicKey
  ? createAsk(() => buildDossiers(createCrmReader(askCrmUrl, askCrmKey)), claudeModel(new Anthropic({ apiKey: anthropicKey })))
  : undefined
if (!ask) console.error("no Anthropic key: /ask is off. Store one with `pass insert aunbrew-crm/anthropic-api-key` and restart.")

const desktopOrigins = new Set(["tauri://localhost", "http://tauri.localhost"])
const cors = (req: Request) => {
  const origin = req.headers.get("origin") ?? ""
  return desktopOrigins.has(origin) ? { "access-control-allow-origin": origin, "access-control-allow-headers": "content-type", vary: "origin" } : {}
}

async function askRoute(req: Request) {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(req) })
  if (!ask) return Response.json({ error: "no Anthropic key: store one with `pass insert aunbrew-crm/anthropic-api-key` and restart the agents service" }, { status: 503, headers: cors(req) })
  try {
    const { question, web } = await req.json()
    return Response.json(await ask(String(question ?? ""), web === true), { headers: cors(req) })
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 400, headers: cors(req) })
  }
}

const port = Number(process.env.PORT ?? 4020)
Bun.serve({ hostname: "127.0.0.1", port, fetch: (req) => (new URL(req.url).pathname === "/ask" ? askRoute(req) : agents(req)) })
console.log(`agents on 127.0.0.1:${port}, texts ${sms ? "go through Twilio" : "go to the dry-run log"}, ask reads ${askCrmUrl}${ask ? "" : " (off, no Anthropic key)"}`)
