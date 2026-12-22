import { chromium } from "@playwright/test"
import { $ } from "bun"

const shot = (n: string) => `/private/tmp/claude-501/s/730376107733/scratchpad/signup-${n}.png`
const email = "owner@aunbrew.test"
const password = (await $`pass show aunbrew-crm/admin-password`.text()).trim()

const browser = await chromium.launch()
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
const page = await ctx.newPage()
const dump = async (n: string) => {
  await page.waitForTimeout(2000)
  await page.screenshot({ path: shot(n) })
  console.log(`--- ${n} ${page.url()}\n` + (await page.locator("body").innerText()).slice(0, 600))
}

await page.goto("http://localhost:3000/welcome", { waitUntil: "networkidle" })
await page.getByText("Continue with Email").click()
await page.getByPlaceholder(/email/i).fill(email)
await page.keyboard.press("Enter")
await dump("1")
await page.getByPlaceholder(/password/i).fill(password)
await page.keyboard.press("Enter")
await dump("2")

for (let step = 3; step < 9; step++) {
  const name = page.getByPlaceholder(/apple|workspace|company/i).first()
  if (await name.isVisible().catch(() => false)) await name.fill("Aun Brew & Co.")
  const first = page.getByPlaceholder(/tim/i).first()
  if (await first.isVisible().catch(() => false)) {
    await first.fill("Aun")
    await page.getByPlaceholder(/cook/i).first().fill("Owner")
  }
  const btn = page.getByRole("button", { name: /continue|skip|finish|get started/i }).first()
  if (!(await btn.isVisible().catch(() => false))) break
  await btn.click()
  await dump(String(step))
}

await ctx.storageState({ path: "state.json" })
await browser.close()
