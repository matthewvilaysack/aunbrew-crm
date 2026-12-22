import { chromium } from "@playwright/test"
const out = "/private/tmp/claude-501/s/868110660324/scratchpad/shots"
const WF = process.argv[2], script = process.argv[3]
const b = await chromium.launch()
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, storageState: "state.json" })
const p = await ctx.newPage()
await p.goto(`http://localhost:3000/workflow/${WF}`, { waitUntil: "load" })
await p.waitForTimeout(5000)
const fn = new Function("p", "out", `return (async()=>{${script}})()`)
await fn(p, out)
await b.close()
