const ASK_URL = "http://127.0.0.1:4020/ask"
const log = document.getElementById("log")
const form = document.getElementById("ask")
const question = document.getElementById("question")
const web = document.getElementById("web")
const send = document.getElementById("send")

function el(tag, cls, text) {
  const n = document.createElement(tag)
  if (cls) n.className = cls
  if (text !== undefined) n.textContent = text
  return n
}

function openPerson(id) {
  window.__TAURI__.core.invoke("open_person", { id }).catch((e) => log.appendChild(el("div", "note warn", `Could not open that person: ${e}`)))
}

function render(block, res) {
  block.appendChild(el("div", "a", res.answer))
  if (res.matches.length) {
    const list = el("ul", "people")
    for (const m of res.matches) {
      const li = el("li")
      const name = el("button", "", m.name || "(no name)")
      name.onclick = () => openPerson(m.personId)
      li.append(name, el("span", "tag", m.source === "web" ? "from the web" : "from your CRM"), el("div", "why", m.why))
      list.appendChild(li)
    }
    block.appendChild(list)
  }
  if (res.droppedCitations.length) block.appendChild(el("div", "note warn", `Left out ${res.droppedCitations.length} person the model named who is not in your CRM.`))
  const s = res.sources
  block.appendChild(el("div", "note", `Read ${s.people} people, ${s.notes} notes, ${s.emails} emails${s.emailsRestricted ? " (email text is hidden by the CRM key's permissions)" : ""}.`))
}

form.addEventListener("submit", async (e) => {
  e.preventDefault()
  const q = question.value.trim()
  if (!q) return
  const block = el("section")
  block.appendChild(el("div", "q", q))
  const pending = el("div", "note", "Reading your CRM...")
  block.appendChild(pending)
  log.appendChild(block)
  log.scrollTop = log.scrollHeight
  question.value = ""
  send.disabled = true
  try {
    const r = await fetch(ASK_URL, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ question: q, web: web.checked }) })
    const res = await r.json()
    pending.remove()
    if (!r.ok) block.appendChild(el("div", "note warn", res.error))
    else render(block, res)
  } catch {
    pending.remove()
    block.appendChild(el("div", "note warn", "Can't reach the agents service on 127.0.0.1:4020. Start it with `bun server.ts` in agents/."))
  } finally {
    send.disabled = false
    log.scrollTop = log.scrollHeight
  }
})

question.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); form.requestSubmit() }
})
