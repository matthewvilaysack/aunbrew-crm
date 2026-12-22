// Seeds the local Twenty workspace with fictional Aun Brew & Co. sample data.
// Every person, business, phone (555) and email (example.com) here is invented.
// Usage: bun seed.ts --wipe-sample
//   Adds the Aun Brew fields if missing, deletes sample records, loads fresh ones.
//   Refuses to delete anything if a record exists that this script (or Twenty's starter data) didn't create.
import { $ } from "bun"

const BASE = "http://localhost:3000"
const KEY = (await $`pass show aunbrew-crm/api-key`.text()).trim()

async function api(method: string, path: string, body?: unknown) {
  const r = await fetch(BASE + path, {
    method,
    headers: { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  })
  const text = await r.text()
  if (!r.ok) throw new Error(`${method} ${path} -> ${r.status}: ${text.slice(0, 500)}`)
  return text ? JSON.parse(text) : {}
}

const opts = (labels: string[], colors: string[]) =>
  labels.map((label, i) => ({
    value: label.toUpperCase().replace(/[^A-Z0-9]+/g, "_"),
    label,
    position: i,
    color: colors[i % colors.length],
  }))
const PALETTE = ["pink", "purple", "orange", "green", "blue", "yellow", "turquoise", "red"]

const FIELDS: Record<string, any[]> = {
  person: [
    { name: "favoriteDrink", label: "Favorite drink", type: "TEXT", icon: "IconCup" },
    { name: "customerType", label: "Customer type", type: "SELECT", icon: "IconTag",
      options: opts(["Regular", "New", "Wholesale contact", "Partner contact", "Catering contact"], PALETTE) },
    { name: "leadSource", label: "Lead source", type: "SELECT", icon: "IconSpeakerphone",
      options: opts(["Walk-in", "Instagram", "TikTok", "Square online order", "Referral", "Event"], PALETTE) },
    { name: "visitsPerMonth", label: "Visits per month", type: "NUMBER", icon: "IconRepeat" },
    { name: "textOptIn", label: "Text opt-in", type: "BOOLEAN", icon: "IconMessage", defaultValue: false },
  ],
  company: [
    { name: "partnerType", label: "Partner type", type: "SELECT", icon: "IconHeartHandshake",
      options: opts(["Supplier", "Wholesale buyer", "Catering client", "Nonprofit", "Event partner", "Neighbor business"], PALETTE) },
  ],
}

async function ensureFields() {
  const objs = (await api("GET", "/rest/metadata/objects")).data
  for (const [singular, fields] of Object.entries(FIELDS)) {
    const obj = objs.find((o: any) => o.nameSingular === singular)
    if (!obj) throw new Error(`no ${singular} object in metadata`)
    const have = new Set(obj.fields.map((f: any) => f.name))
    for (const f of fields) {
      if (have.has(f.name)) continue
      await api("POST", "/rest/metadata/fields", { objectMetadataId: obj.id, isNullable: true, ...f })
      console.log(`field ${singular}.${f.name} created`)
    }
  }
}

const SAMPLE_AUTHORS = new Set(["local seed script", "System"])
const OWNED = ["people", "companies", "opportunities", "notes", "tasks"]

async function assertOnlySampleData() {
  for (const plural of OWNED) {
    const rows = (await api("GET", `/rest/${plural}?limit=200`)).data[plural]
    const real = rows.filter((r: any) => !SAMPLE_AUTHORS.has(r.createdBy?.name))
    if (real.length) {
      const names = real.slice(0, 5).map((r: any) => r.title ?? r.name?.firstName ?? r.name).join(", ")
      throw new Error(`refusing to wipe: ${real.length} ${plural} were not created by this script (${names})`)
    }
  }
}

async function wipe(plural: string) {
  const rows = (await api("GET", `/rest/${plural}?limit=200`)).data[plural]
  for (const r of rows) await api("DELETE", `/rest/${plural}/${r.id}`)
  return rows.length
}

const sel = (label: string) => label.toUpperCase().replace(/[^A-Z0-9]+/g, "_")
const usd = (n: number) => ({ amountMicros: n * 1_000_000, currencyCode: "USD" })
const daysFromNow = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString()
const addr = (street: string, city = "Rancho Cordova", postcode = "95670") => ({
  addressStreet1: street, addressCity: city, addressState: "CA", addressPostcode: postcode, addressCountry: "United States",
})

const COMPANIES = [
  { key: "tea", name: "Valley Leaf Tea Supply", domain: "valleyleaf.example.com", partner: "Supplier", a: addr("4100 Power Inn Rd", "Sacramento", "95826"), emp: 18 },
  { key: "mekong", name: "Little Mekong Kitchen", domain: "littlemekong.example.com", partner: "Wholesale buyer", a: addr("10800 Folsom Blvd"), emp: 12 },
  { key: "gateway", name: "Gateway Oaks Offices", domain: "gatewayoaks.example.com", partner: "Catering client", a: addr("2880 Gateway Oaks Dr", "Sacramento", "95833"), emp: 240 },
  { key: "hmong", name: "Sac Hmong New Year Committee", domain: "sachmongny.example.com", partner: "Event partner", a: addr("1600 Exposition Blvd", "Sacramento", "95815"), emp: 30 },
  { key: "boosters", name: "Cordova Valley High Boosters", domain: "cvhboosters.example.com", partner: "Nonprofit", a: addr("2239 Chase Dr"), emp: 15 },
  { key: "gym", name: "Sunrise Strength Gym", domain: "sunrisestrength.example.com", partner: "Neighbor business", a: addr("2350 Sunrise Blvd"), emp: 9 },
]

const PEOPLE = [
  { f: "Maya", l: "Thao", drink: "Taro Sesame, 50% sweet", type: "Regular", src: "Walk-in", visits: 9, opt: true },
  { f: "Jordan", l: "Reyes", drink: "Brown Sugar Delux", type: "Regular", src: "TikTok", visits: 6, opt: true },
  { f: "Priya", l: "Nair", drink: "Astroby, less ice", type: "Regular", src: "Instagram", visits: 5, opt: true },
  { f: "Kevin", l: "Lor", drink: "Thai Milk Tea", type: "New", src: "Square online order", visits: 1, opt: false },
  { f: "Alyssa", l: "Bautista", drink: "Palawan Fruit Tea", type: "Regular", src: "Referral", visits: 7, opt: true },
  { f: "Marcus", l: "Green", drink: "Grapefruit Frost", type: "New", src: "Event", visits: 2, opt: true },
  { f: "Linh", l: "Pham", drink: "Salted Cocoa Milk Tea", type: "Regular", src: "Instagram", visits: 4, opt: false },
  { f: "Tou", l: "Vang", drink: "Signature Fruit Tea", type: "Partner contact", src: "Event", visits: 3, opt: true, co: "hmong", title: "Festival vendor lead" },
  { f: "Sam", l: "Okafor", drink: "Princess Peach", type: "Catering contact", src: "Referral", visits: 2, opt: true, co: "gateway", title: "Office manager" },
  { f: "Dana", l: "Whitfield", drink: "Cloud matcha", type: "Wholesale contact", src: "Walk-in", visits: 1, opt: false, co: "mekong", title: "Owner" },
  { f: "Ellie", l: "Moua", drink: "Taro Milk Tea", type: "Partner contact", src: "Walk-in", visits: 3, opt: true, co: "boosters", title: "Booster club treasurer" },
  { f: "Chris", l: "Tan", drink: "", type: "Wholesale contact", src: "Referral", visits: 0, opt: false, co: "tea", title: "Account rep" },
  { f: "Rosa", l: "Delgado", drink: "Thai Milk Tea", type: "Partner contact", src: "Walk-in", visits: 4, opt: true, co: "gym", title: "Gym owner" },
]

const DEALS = [
  { name: "Holiday party catering, 80 drinks", co: "gateway", who: "Sam", amt: 520, stage: "PROPOSAL", close: 6 },
  { name: "Monthly boba Friday for Gateway Oaks", co: "gateway", who: "Sam", amt: 1800, stage: "MEETING", close: 30 },
  { name: "Wholesale milk tea for Little Mekong", co: "mekong", who: "Dana", amt: 1200, stage: "SCREENING", close: 21 },
  { name: "Hmong New Year festival booth", co: "hmong", who: "Tou", amt: 2500, stage: "CUSTOMER", close: -10 },
  { name: "Boosters fundraiser night (20% back)", co: "boosters", who: "Ellie", amt: 600, stage: "NEW", close: 25 },
  { name: "Post-workout drink discount for gym members", co: "gym", who: "Rosa", amt: 400, stage: "MEETING", close: 14 },
]

const NOTES = [
  { title: "Catering call with Sam", who: "Sam", body: "Wants 80 drinks for Dec 23, mostly Thai Milk Tea and Brown Sugar Delux. Needs an invoice for their accounts payable. Send the catering menu and a quote by Monday." },
  { title: "Festival recap", who: "Tou", body: "Sold out of Palawan Fruit Tea by 2pm. Committee wants us back next year with two registers and a bigger booth." },
  { title: "Wholesale tasting", who: "Dana", body: "Liked the Thai Milk Tea base. Asking for gallon pricing and weekly delivery on Tuesdays." },
]

const TASKS = [
  { title: "Send catering quote to Gateway Oaks", due: 2, status: "TODO" },
  { title: "Text regulars about the new Grapefruit Frost", due: 1, status: "IN_PROGRESS" },
  { title: "Reorder tapioca and Thai tea base from Valley Leaf", due: 3, status: "TODO" },
  { title: "Confirm fundraiser date with Cordova Valley High Boosters", due: 5, status: "TODO" },
]

await ensureFields()
if (!process.argv.includes("--wipe-sample")) {
  console.error("pass --wipe-sample to replace the sample data (it refuses if any real records exist)")
  process.exit(2)
}
await assertOnlySampleData()
for (const p of ["noteTargets", "taskTargets", "notes", "tasks", "opportunities", "people", "companies"]) {
  console.log(`wiped ${await wipe(p)} ${p}`)
}

const coId: Record<string, string> = {}
for (const c of COMPANIES) {
  const r = await api("POST", "/rest/companies", {
    name: c.name, domainName: { primaryLinkUrl: `https://${c.domain}` }, address: c.a,
    partnerType: sel(c.partner),
  })
  coId[c.key] = r.data.createCompany.id
}

const personId: Record<string, string> = {}
for (const [i, p] of PEOPLE.entries()) {
  const r = await api("POST", "/rest/people", {
    name: { firstName: p.f, lastName: p.l },
    emails: { primaryEmail: `${p.f}.${p.l}@example.com`.toLowerCase() },
    phones: { primaryPhoneNumber: `9165550${String(100 + i)}`, primaryPhoneCountryCode: "US", primaryPhoneCallingCode: "+1" },
    jobTitle: p.title ?? "",
    companyId: p.co ? coId[p.co] : undefined,
    favoriteDrink: p.drink, customerType: sel(p.type), leadSource: sel(p.src),
    visitsPerMonth: p.visits, textOptIn: p.opt,
  })
  personId[p.f] = r.data.createPerson.id
}

for (const d of DEALS) {
  await api("POST", "/rest/opportunities", {
    name: d.name, amount: usd(d.amt), stage: d.stage, closeDate: daysFromNow(d.close),
    companyId: coId[d.co], pointOfContactId: personId[d.who],
  })
}

for (const n of NOTES) {
  const r = await api("POST", "/rest/notes", { title: n.title, bodyV2: { markdown: n.body } })
  await api("POST", "/rest/noteTargets", { noteId: r.data.createNote.id, targetPersonId: personId[n.who] })
}

for (const t of TASKS) {
  await api("POST", "/rest/tasks", { title: t.title, dueAt: daysFromNow(t.due), status: t.status })
}

console.log(`seeded ${COMPANIES.length} partners, ${PEOPLE.length} people, ${DEALS.length} deals, ${NOTES.length} notes, ${TASKS.length} tasks`)
