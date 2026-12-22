export type TwilioConfig = { accountSid: string; authToken: string; from: string; baseUrl?: string }

export function createTwilioSender(cfg: TwilioConfig) {
  const base = cfg.baseUrl ?? "https://api.twilio.com"
  const auth = "Basic " + btoa(`${cfg.accountSid}:${cfg.authToken}`)
  return async (to: string, body: string) => {
    const r = await fetch(`${base}/2010-04-01/Accounts/${cfg.accountSid}/Messages.json`, {
      method: "POST",
      headers: { Authorization: auth, "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ To: to, From: cfg.from, Body: body }),
    })
    if (!r.ok) throw new Error(`twilio returned ${r.status}: ${(await r.text()).slice(0, 300)}`)
  }
}
