import { $ } from "bun"
import { createAgents } from "./agents"
import { createTwilioSender } from "./twilio"

const apiKey = process.env.CRM_API_KEY ?? (await $`pass show aunbrew-crm/api-key`.text()).trim()
if (!apiKey) throw new Error("no CRM API key: set CRM_API_KEY or store aunbrew-crm/api-key in pass")

const pass = async (entry: string) => {
  const v = (await $`pass show aunbrew-crm/${entry}`.text()).trim()
  if (!v) throw new Error(`aunbrew-crm/${entry} is empty in pass`)
  return v
}
const sms = process.env.SMS_PROVIDER === "twilio"
  ? createTwilioSender({ accountSid: await pass("twilio-account-sid"), authToken: await pass("twilio-auth-token"), from: await pass("twilio-from-number") })
  : undefined

const handler = createAgents({
  sms,
  crmUrl: process.env.CRM_URL ?? "http://localhost:3000",
  apiKey,
  sinkUrl: process.env.SINK_URL ?? "http://localhost:4010",
  stateFile: `${import.meta.dir}/state.json`,
  invoicesDir: `${import.meta.dir}/invoices`,
})
Bun.serve({ port: Number(process.env.PORT ?? 4020), fetch: handler })
console.log(`agents on :${process.env.PORT ?? 4020}, texts ${sms ? "go through Twilio" : "go to the dry-run log"}`)
