#!/usr/bin/env npx tsx
/**
 * Import/sync vcard data into Gramps Web.
 */

const BASE = process.env.GRAMPS_WEB_BASE_URL!;
const AUTH = process.env.GRAMPS_WEB_AUTH!;

let accessToken: string | null = null;

async function login() {
  const [username, password] = [AUTH.slice(0, AUTH.indexOf(":")), AUTH.slice(AUTH.indexOf(":") + 1)];
  const res = await fetch(`${BASE}/api/token/`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  if (!res.ok) throw new Error(`Login failed: ${res.status}`);
  const data = await res.json();
  accessToken = data.access_token;
}

async function api(method: string, path: string, body?: any): Promise<any> {
  if (!accessToken) await login();
  const res = await fetch(`${BASE}/api${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${accessToken}`,
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (res.status === 401) {
    await login();
    return api(method, path, body);
  }
  const text = await res.text();
  if (!res.ok) throw new Error(`API ${method} ${path} → ${res.status}: ${text.slice(0, 200)}`);
  return text ? JSON.parse(text) : {};
}

// Gramps Web returns change-tracking arrays for POST/PUT — extract the created object
function extractHandle(response: any): string {
  if (Array.isArray(response) && response.length > 0) {
    return response[0].handle;
  }
  return response.handle;
}

function parseDate(bday: string) {
  const [y, m, d] = bday.split("-").map(Number);
  const months = ["", "JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
  return {
    calendar: 0,
    dateval: [d, m, y, false],
    format: null,
    modifier: 0,
    newyear: 0,
    quality: 0,
    sortval: 0,
    text: `${d} ${months[m]} ${y}`,
    year: y,
  };
}

async function createBirthEvent(bday: string): Promise<string> {
  const date = parseDate(bday);
  const result = await api("POST", "/events/", {
    type: "Birth",
    date,
    description: "",
    place: null,
    private: false,
    citation_list: [],
    note_list: [],
    media_list: [],
    attribute_list: [],
    tag_list: [],
  });
  return extractHandle(result);
}

function makeEventRef(eventHandle: string) {
  return {
    ref: eventHandle,
    role: "Primary",
    private: false,
    attribute_list: [],
    citation_list: [],
    note_list: [],
  };
}

async function addBirthToPerson(personHandle: string, bday: string) {
  const eventHandle = await createBirthEvent(bday);
  const person = await api("GET", `/people/${personHandle}`);
  person.event_ref_list.push(makeEventRef(eventHandle));
  person.birth_ref_index = person.event_ref_list.length - 1;
  await api("PUT", `/people/${personHandle}`, person);
}

async function createPerson(firstName: string, surname: string, gender: number, bday?: string): Promise<string> {
  const eventRefList: any[] = [];
  let birthRefIndex = -1;

  if (bday) {
    const eventHandle = await createBirthEvent(bday);
    eventRefList.push(makeEventRef(eventHandle));
    birthRefIndex = 0;
  }

  const result = await api("POST", "/people/", {
    primary_name: {
      call: "", citation_list: [],
      date: { calendar: 0, dateval: [0, 0, 0, false], format: null, modifier: 0, newyear: 0, quality: 0, sortval: 0, text: "", year: 0 },
      display_as: 0, famnick: "", first_name: firstName, group_as: "", nick: "",
      note_list: [], private: false, sort_as: 0, suffix: "",
      surname_list: [{ connector: "", origintype: "", prefix: "", primary: true, surname }],
      title: "", type: "Birth Name",
    },
    gender,
    event_ref_list: eventRefList,
    birth_ref_index: birthRefIndex,
    death_ref_index: -1,
    private: false,
    family_list: [], parent_family_list: [], alternate_names: [],
    address_list: [], attribute_list: [], citation_list: [],
    lds_ord_list: [], media_list: [], note_list: [],
    person_ref_list: [], tag_list: [], urls: [],
  });

  return extractHandle(result);
}

async function main() {
  console.log("=== Gramps VCF Import ===\n");

  const people = await api("GET", "/people/");
  const byName: Record<string, any> = {};
  for (const p of people) {
    const first = p.primary_name.first_name;
    const surname = p.primary_name.surname_list?.[0]?.surname || "";
    byName[`${first} ${surname}`.trim()] = p;
  }

  // People to add birth dates to (only if missing)
  const birthUpdates = [
    // Jerry already done above, but let's check
    { match: "Jerry Cardoza", bday: "1942-01-31" },
    { match: "Rodney Alan Cardoza", bday: "1964-11-14" },
    { match: "Michelle Nicole Cardoza", bday: "1966-03-31" },
    { match: "Mike Cardoza", bday: "1963-07-15" },
    { match: "Brittany Cardoza", bday: "1996-08-22" },
    { match: "Jenna Cardoza", bday: "2000-02-17" },
    { match: "Noah Alan Cardoza", bday: "2000-09-04" },
  ];

  console.log("--- Adding birth dates ---");
  for (const { match, bday } of birthUpdates) {
    const existing = byName[match];
    if (!existing) {
      console.log(`⚠️  Not found: ${match}`);
      continue;
    }
    if (existing.birth_ref_index >= 0) {
      console.log(`✅ ${match} — already has birth date`);
      continue;
    }
    console.log(`📝 ${match} — adding birth: ${bday}`);
    await addBirthToPerson(existing.handle, bday);
    console.log(`   ✅ Done`);
  }

  // Create missing people
  console.log("\n--- Creating missing people ---");

  if (!byName["Annah Liyah Cardoza"]) {
    console.log("📝 Creating Annah Liyah Cardoza (F, born 2004-01-16)");
    const h = await createPerson("Annah Liyah", "Cardoza", 0, "2004-01-16");
    console.log(`   ✅ Created: ${h}`);
  } else {
    console.log("✅ Annah Liyah Cardoza — already exists");
  }

  if (!byName["Abram Cardoza"]) {
    console.log("📝 Creating Abram Cardoza (M, born 2007-10-06)");
    const h = await createPerson("Abram", "Cardoza", 1, "2007-10-06");
    console.log(`   ✅ Created: ${h}`);
  } else {
    console.log("✅ Abram Cardoza — already exists");
  }

  console.log("\n=== Import complete ===");
}

main().catch(e => { console.error(e); process.exit(1); });
