import { chromium } from "@playwright/test"

const shot = (n: string) => `/private/tmp/claude-501/s/730376107733/scratchpad/onboard-${n}.png`
const browser = await chromium.launch()
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, storageState: "state.json" })
const page = await ctx.newPage()
await page.goto("http://localhost:3000/", { waitUntil: "networkidle" })

for (let step = 1; step < 10; step++) {
  await page.waitForTimeout(2500)
  await page.screenshot({ path: shot(String(step)) })
  const text = await page.locator("body").innerText()
  console.log(`--- ${step} ${page.url()}\n` + text.slice(0, 500))
  const inputs = page.locator("input:visible[type=text], input:visible:not([type])")
  const n = await inputs.count()
  const values = ["Aun Brew & Co.", "Aun", "Owner"]
  for (let i = 0; i < n; i++) {
    const v = await inputs.nth(i).inputValue()
    if (!v) await inputs.nth(i).fill(text.includes("Create your workspace") ? values[0] : values[i + 1] ?? "Owner")
  }
  const btn = page.getByRole("button", { name: /create workspace|continue|skip|finish|get started/i }).first()
  if (!(await btn.isVisible().catch(() => false))) break
  await btn.click()
}
await ctx.storageState({ path: "state.json" })
await browser.close()
