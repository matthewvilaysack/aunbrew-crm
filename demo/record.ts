// Records the outreach demo walkthrough. Usage: bun record.ts <outDir>
import { chromium, type Page } from "@playwright/test"
import { writeFileSync } from "node:fs"

const OUT = process.argv[2]
const TEXT = "01a29142-542e-703b-aa50-decaf81a3f40"
const EMAIL = "01a29157-8580-72f9-928a-aabee594f83e"
const BASE = "http://localhost:3000"

const browser = await chromium.launch()
const ctx = await browser.newContext({
  viewport: { width: 1920, height: 1080 },
  storageState: "state.json",
  recordVideo: { dir: OUT, size: { width: 1920, height: 1080 } },
})
await ctx.addInitScript(() => {
  const mk = () => {
    if (document.getElementById("demo-cursor")) return
    const c = document.createElement("div")
    c.id = "demo-cursor"
    c.style.cssText = "position:fixed;z-index:2147483647;pointer-events:none;width:26px;height:26px;left:0;top:0;transform:translate(-4px,-3px);transition:none"
    c.innerHTML = '<svg width="26" height="26" viewBox="0 0 24 24"><path d="M3 2l7 19 2.6-7.4L20 11z" fill="#1E1A16" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>'
    document.documentElement.appendChild(c)
    addEventListener("mousemove", (e) => { c.style.left = e.clientX + "px"; c.style.top = e.clientY + "px" }, true)
  }
  addEventListener("DOMContentLoaded", mk)
  setInterval(mk, 500)
})
const p = await ctx.newPage()
const t0 = Date.now()
const marks: Record<string, number> = {}
const mark = (n: string) => { marks[n] = (Date.now() - t0) / 1000; console.log(n, marks[n].toFixed(1)) }
let cx = 960, cy = 540

async function glide(x: number, y: number) {
  await p.mouse.move(x, y, { steps: 28 })
  cx = x; cy = y
}
async function click(loc: ReturnType<Page["locator"]>) {
  const b = await loc.boundingBox()
  if (!b) throw new Error("no box")
  await glide(b.x + b.width / 2, b.y + b.height / 2)
  await p.waitForTimeout(250)
  await p.mouse.click(cx, cy)
}
const hold = (s: number) => p.waitForTimeout(s * 1000)
const node = (name: string) => p.locator("text=" + name).first()

async function openWorkflow(id: string) {
  await p.goto(`${BASE}/workflow/${id}`, { waitUntil: "load" })
  await hold(4)
  await click(p.locator('text="Flow" >> visible=true').first())
  await hold(1.5)
}
async function tour() {
  await click(node("Search Records")); await hold(4)
  await click(node("Iterator")); await hold(3)
  await click(node("HTTP Request")); await hold(5)
}
async function runTest() {
  await click(p.getByRole("button", { name: "Test" }).first())
  await hold(13)
}

await p.goto(BASE, { waitUntil: "load" }); await hold(4)
mark("people")
await click(p.locator('a[href^="/objects/people"]').first())
await hold(6)

mark("workflows")
const wf = p.locator('a[href^="/workflows"]').first()
if (!(await wf.isVisible().catch(() => false))) { await click(p.getByText("Automations", { exact: true }).first()); await hold(1) }
await click(wf); await hold(5)

mark("text-flow")
await openWorkflow(TEXT); await hold(3)
mark("text-tour"); await tour()
mark("text-run"); await runTest(); await hold(3)

mark("log-texts")
await p.goto("http://localhost:4010", { waitUntil: "load" }); await hold(7)

mark("email-flow")
await openWorkflow(EMAIL); await hold(2)
mark("email-tour"); await click(node("Search Records")); await hold(4); await click(node("HTTP Request")); await hold(5)
mark("email-run"); await runTest(); await hold(3)

mark("log-emails")
await p.goto("http://localhost:4010", { waitUntil: "load" }); await hold(8)
mark("end")

const vid = p.video()
await ctx.close()
writeFileSync(`${OUT}/marks.json`, JSON.stringify(marks, null, 2))
console.log("video", await vid?.path())
await browser.close()
