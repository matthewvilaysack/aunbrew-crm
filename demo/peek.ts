import { chromium } from "@playwright/test"

const url = process.argv[2] ?? "http://localhost:3000"
const out = process.argv[3] ?? "/private/tmp/claude-501/s/730376107733/scratchpad/peek.png"
const browser = await chromium.launch()
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, storageState: process.env.STATE || undefined })
const page = await ctx.newPage()
await page.goto(url, { waitUntil: "domcontentloaded" })
await page.waitForTimeout(5000)
await page.screenshot({ path: out })
console.log(page.url())
console.log((await page.locator("body").innerText()).slice(0, 1500))
await browser.close()
