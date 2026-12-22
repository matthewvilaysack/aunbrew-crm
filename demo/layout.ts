// Shapes the default People and Companies table views around Aun Brew's fields,
// and names the workspace. Safe to re-run: it only sets visibility and order.
import { $ } from "bun"

const KEY = (await $`pass show aunbrew-crm/api-key`.text()).trim()

async function gql(query: string, variables: Record<string, unknown> = {}) {
  const r = await fetch("http://localhost:3000/metadata", {
    method: "POST",
    headers: { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables }),
  })
  const j: any = await r.json()
  if (j.errors) throw new Error(JSON.stringify(j.errors).slice(0, 600))
  return j.data
}

const LAYOUT: Record<string, { view: string; show: string[] }> = {
  person: {
    view: "All People",
    show: ["name", "customerType", "favoriteDrink", "visitsPerMonth", "leadSource", "textOptIn", "lastContacted", "phones", "emails", "company", "jobTitle"],
  },
  company: {
    view: "All Companies",
    show: ["name", "partnerType", "people", "opportunities", "address", "domainName", "accountOwner"],
  },
}

const objs = (await fetch("http://localhost:3000/rest/metadata/objects", {
  headers: { Authorization: `Bearer ${KEY}` },
}).then((r) => r.json())).data
const { getViews } = await gql(`{ getViews { id name objectMetadataId viewFields { id fieldMetadataId isVisible position } } }`)

for (const [singular, { view, show }] of Object.entries(LAYOUT)) {
  const obj = objs.find((o: any) => o.nameSingular === singular)
  const v = getViews.find((x: any) => x.objectMetadataId === obj.id && x.name === view)
  if (!v) throw new Error(`no view "${view}" for ${singular}`)
  const fieldId = Object.fromEntries(obj.fields.map((f: any) => [f.name, f.id]))
  const byField = Object.fromEntries(v.viewFields.map((vf: any) => [vf.fieldMetadataId, vf]))

  for (const [i, name] of show.entries()) {
    const fid = fieldId[name]
    if (!fid) throw new Error(`${singular} has no field ${name}`)
    const existing = byField[fid]
    if (existing) {
      await gql(`mutation($input: UpdateViewFieldInput!) { updateViewField(input: $input) { id } }`,
        { input: { id: existing.id, update: { isVisible: true, position: i } } })
    } else {
      await gql(`mutation($input: CreateViewFieldInput!) { createViewField(input: $input) { id } }`,
        { input: { viewId: v.id, fieldMetadataId: fid, isVisible: true, position: i, size: 160 } })
    }
  }
  const keep = new Set(show.map((n) => fieldId[n]))
  for (const vf of v.viewFields) {
    if (!keep.has(vf.fieldMetadataId) && vf.isVisible) {
      await gql(`mutation($input: UpdateViewFieldInput!) { updateViewField(input: $input) { id } }`,
        { input: { id: vf.id, update: { isVisible: false, position: 100 + vf.position } } })
    }
  }
  console.log(`${view}: ${show.join(", ")}`)
}

await gql(`mutation { updateWorkspace(data: { displayName: "Aun Brew & Co." }) { id displayName } }`)
console.log("workspace renamed")
