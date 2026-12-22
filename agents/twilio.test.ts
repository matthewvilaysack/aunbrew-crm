import { expect, test } from "bun:test"
import { createTwilioSender } from "./twilio"

test("posts a form-encoded message with basic auth", async () => {
  let seen: { path: string; auth: string | null; form: Record<string, string> } | undefined
  const server = Bun.serve({ port: 0, fetch: async (r) => {
    seen = { path: new URL(r.url).pathname, auth: r.headers.get("authorization"), form: Object.fromEntries(new URLSearchParams(await r.text())) }
    return Response.json({ sid: "SM1" }, { status: 201 })
  } })
  await createTwilioSender({ accountSid: "AC1", authToken: "tok", from: "+15550001111", baseUrl: `http://localhost:${server.port}` })("+19165550100", "hi")
  server.stop()
  expect(seen).toEqual({ path: "/2010-04-01/Accounts/AC1/Messages.json", auth: "Basic " + btoa("AC1:tok"), form: { To: "+19165550100", From: "+15550001111", Body: "hi" } })
})

test("a Twilio error is raised with its status", async () => {
  const server = Bun.serve({ port: 0, fetch: () => new Response('{"message":"bad number"}', { status: 400 }) })
  const send = createTwilioSender({ accountSid: "AC1", authToken: "tok", from: "+1", baseUrl: `http://localhost:${server.port}` })
  await expect(send("+1", "x")).rejects.toThrow("twilio returned 400")
  server.stop()
})
