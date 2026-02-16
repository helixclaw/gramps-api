#!/usr/bin/env node

import { loadConfig } from "./config.js";
import { GrampsWebClient, MCPError } from "./client.js";
import {
  HealthTools,
  PeopleTools,
  FamilyTools,
  EventTools,
  PlaceTools,
  NavigationTools,
} from "./tools/index.js";

// ── Arg parsing helpers ──

function parseArgs(argv: string[]): { flags: Record<string, string | true>; positional: string[] } {
  const flags: Record<string, string | true> = {};
  const positional: string[] = [];

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg.startsWith("--")) {
      const key = arg.slice(2);
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith("--")) {
        flags[key] = next;
        i++;
      } else {
        flags[key] = true;
      }
    } else {
      positional.push(arg);
    }
  }

  return { flags, positional };
}

function mergeJsonFlagWithFlags(flags: Record<string, string | true>): Record<string, string | true> {
  const jsonFlag = flagStr(flags, "json");
  if (!jsonFlag) return flags;
  
  try {
    const jsonData = JSON.parse(jsonFlag);
    // JSON flag takes precedence over individual flags
    return { ...flags, ...jsonData };
  } catch (error) {
    throw new Error(`Invalid JSON in --json flag: ${error instanceof Error ? error.message : String(error)}`);
  }
}

function flagStr(flags: Record<string, string | true>, key: string): string | undefined {
  const v = flags[key];
  return typeof v === "string" ? v : undefined;
}

function flagNum(flags: Record<string, string | true>, key: string): number | undefined {
  const v = flagStr(flags, key);
  return v !== undefined ? Number(v) : undefined;
}

function flagBool(flags: Record<string, string | true>, key: string): boolean | undefined {
  const v = flags[key];
  if (v === true) return true;
  if (typeof v === "string") return v.toLowerCase() === "true";
  return undefined;
}

function flagList(flags: Record<string, string | true>, key: string): string[] | undefined {
  const v = flagStr(flags, key);
  return v ? v.split(",").map(s => s.trim()) : undefined;
}

// ── Command definitions ──

interface Command {
  name: string;
  description: string;
  usage: string;
  run: (tools: Tools, flags: Record<string, string | true>) => Promise<any>;
}

interface Tools {
  health: HealthTools;
  people: PeopleTools;
  families: FamilyTools;
  events: EventTools;
  places: PlaceTools;
  navigation: NavigationTools;
}

const commands: Command[] = [
  // Health
  {
    name: "health",
    description: "Check API connectivity and metadata",
    usage: "gramps health",
    run: (t) => t.health.checkHealth({}),
  },

  // People
  {
    name: "list_people",
    description: "List people with optional filters and pagination",
    usage: "gramps list_people [--query <text>] [--limit <n>] [--offset <n>] [--order_by name|gramps_id|change] [--ascending]",
    run: (t, f) => t.people.listPeople({
      query: flagStr(f, "query") ?? null,
      limit: flagNum(f, "limit") ?? null,
      offset: flagNum(f, "offset") ?? null,
      order_by: flagStr(f, "order_by") as any ?? null,
      ascending: flagBool(f, "ascending") ?? null,
    }),
  },
  {
    name: "get_person",
    description: "Fetch a person by handle or Gramps ID",
    usage: "gramps get_person --handle <handle> | --gramps_id <id>",
    run: (t, f) => t.people.getPerson({
      handle: flagStr(f, "handle") ?? null,
      gramps_id: flagStr(f, "gramps_id") ?? null,
    }),
  },
  {
    name: "search_people",
    description: "Full-text search across people",
    usage: "gramps search_people --text <query> [--limit <n>]",
    run: (t, f) => t.people.searchPeople({
      text: flagStr(f, "text")!,
      limit: flagNum(f, "limit") ?? null,
    }),
  },
  {
    name: "create_person",
    description: "Create a new person record",
    usage: "gramps create_person --first_name <name> --surname <name> [--gender MALE|FEMALE|OTHER|UNKNOWN] [--birth_date <date>] [--birth_place <handle>] [--death_date <date>] [--death_place <handle>] [--tags <t1,t2>]",
    run: (t, f) => t.people.createPerson({
      primary_name: {
        first_name: flagStr(f, "first_name")!,
        surname: flagStr(f, "surname")!,
      },
      gender: flagStr(f, "gender") as any ?? null,
      birth: (flagStr(f, "birth_date") || flagStr(f, "birth_place")) ? {
        date: flagStr(f, "birth_date") ?? null,
        place_handle: flagStr(f, "birth_place") ?? null,
      } : undefined,
      death: (flagStr(f, "death_date") || flagStr(f, "death_place")) ? {
        date: flagStr(f, "death_date") ?? null,
        place_handle: flagStr(f, "death_place") ?? null,
      } : undefined,
      tags: flagList(f, "tags") ?? [],
    }),
  },
  {
    name: "update_person",
    description: "Update an existing person",
    usage: "gramps update_person --handle <handle> [--first_name <name>] [--surname <name>] [--gender MALE|FEMALE|OTHER|UNKNOWN] [--birth_date <date>] [--birth_place <handle>] [--death_date <date>] [--death_place <handle>] [--tags <t1,t2>]",
    run: (t, f) => t.people.updatePerson({
      handle: flagStr(f, "handle")!,
      primary_name: (flagStr(f, "first_name") || flagStr(f, "surname")) ? {
        first_name: flagStr(f, "first_name") ?? null,
        surname: flagStr(f, "surname") ?? null,
      } : undefined,
      gender: flagStr(f, "gender") as any ?? null,
      birth: (flagStr(f, "birth_date") || flagStr(f, "birth_place")) ? {
        date: flagStr(f, "birth_date") ?? null,
        place_handle: flagStr(f, "birth_place") ?? null,
      } : undefined,
      death: (flagStr(f, "death_date") || flagStr(f, "death_place")) ? {
        date: flagStr(f, "death_date") ?? null,
        place_handle: flagStr(f, "death_place") ?? null,
      } : undefined,
      tags: flagList(f, "tags"),
    }),
  },
  {
    name: "delete_person",
    description: "Delete a person by handle",
    usage: "gramps delete_person --handle <handle>",
    run: (t, f) => t.people.deletePerson({ handle: flagStr(f, "handle")! }),
  },

  // Families
  {
    name: "list_families",
    description: "List family units with pagination",
    usage: "gramps list_families [--limit <n>] [--offset <n>]",
    run: (t, f) => t.families.listFamilies({
      limit: flagNum(f, "limit") ?? null,
      offset: flagNum(f, "offset") ?? null,
    }),
  },
  {
    name: "get_family",
    description: "Fetch a family by handle or Gramps ID",
    usage: "gramps get_family --handle <handle> | --gramps_id <id>",
    run: (t, f) => t.families.getFamily({
      handle: flagStr(f, "handle") ?? null,
      gramps_id: flagStr(f, "gramps_id") ?? null,
    }),
  },
  {
    name: "create_family",
    description: "Create a new family unit",
    usage: "gramps create_family --parents <h1,h2> --children <h1,h2> [--marriage_date <date>] [--marriage_place <handle>]",
    run: (t, f) => t.families.createFamily({
      parent_handles: flagList(f, "parents") ?? [],
      child_handles: flagList(f, "children") ?? [],
      marriage_event: (flagStr(f, "marriage_date") || flagStr(f, "marriage_place")) ? {
        date: flagStr(f, "marriage_date") ?? null,
        place_handle: flagStr(f, "marriage_place") ?? null,
      } : undefined,
    }),
  },
  {
    name: "update_family",
    description: "Update an existing family",
    usage: "gramps update_family --handle <handle> [--parents <h1,h2>] [--children <h1,h2>] [--marriage_event_handle <handle>]",
    run: (t, f) => t.families.updateFamily({
      handle: flagStr(f, "handle")!,
      parent_handles: flagList(f, "parents") ?? null,
      child_handles: flagList(f, "children") ?? null,
      marriage_event_handle: flagStr(f, "marriage_event_handle") ?? null,
    }),
  },

  // Events
  {
    name: "list_events",
    description: "List events with optional type filter and pagination",
    usage: "gramps list_events [--type <type>] [--limit <n>] [--offset <n>]",
    run: (t, f) => t.events.listEvents({
      type: flagStr(f, "type") ?? null,
      limit: flagNum(f, "limit") ?? null,
      offset: flagNum(f, "offset") ?? null,
    }),
  },
  {
    name: "get_event",
    description: "Fetch an event by handle or Gramps ID",
    usage: "gramps get_event --handle <handle> | --gramps_id <id>",
    run: (t, f) => t.events.getEvent({
      handle: flagStr(f, "handle") ?? null,
      gramps_id: flagStr(f, "gramps_id") ?? null,
    }),
  },
  {
    name: "create_event",
    description: "Create a new event",
    usage: "gramps create_event --type <type> [--date <date>] [--place <handle>] [--description <text>] [--tags <t1,t2>]",
    run: (t, f) => t.events.createEvent({
      type: flagStr(f, "type")!,
      date: flagStr(f, "date") ?? null,
      place_handle: flagStr(f, "place") ?? null,
      description: flagStr(f, "description") ?? null,
      tags: flagList(f, "tags") ?? [],
    }),
  },

  // Places
  {
    name: "list_places",
    description: "List places with optional search and pagination",
    usage: "gramps list_places [--query <text>] [--limit <n>] [--offset <n>]",
    run: (t, f) => t.places.listPlaces({
      query: flagStr(f, "query") ?? null,
      limit: flagNum(f, "limit") ?? null,
      offset: flagNum(f, "offset") ?? null,
    }),
  },
  {
    name: "get_place",
    description: "Fetch a place by handle or Gramps ID",
    usage: "gramps get_place --handle <handle> | --gramps_id <id>",
    run: (t, f) => t.places.getPlace({
      handle: flagStr(f, "handle") ?? null,
      gramps_id: flagStr(f, "gramps_id") ?? null,
    }),
  },
  {
    name: "create_place",
    description: "Create a new place",
    usage: "gramps create_place --title <title> [--latitude <n>] [--longitude <n>] [--code <code>] [--place_type <type>] [--tags <t1,t2>]",
    run: (t, f) => t.places.createPlace({
      title: flagStr(f, "title")!,
      latitude: flagNum(f, "latitude") ?? null,
      longitude: flagNum(f, "longitude") ?? null,
      code: flagStr(f, "code") ?? null,
      place_type: flagStr(f, "place_type") ?? null,
      tags: flagList(f, "tags") ?? [],
    }),
  },

  // Navigation
  {
    name: "get_person_with_family",
    description: "Fetch a person and all their immediate family records",
    usage: "gramps get_person_with_family --handle <handle>",
    run: (t, f) => t.navigation.getPersonWithFamily({ handle: flagStr(f, "handle")! }),
  },
  {
    name: "get_ancestors",
    description: "Fetch ancestors up to N generations",
    usage: "gramps get_ancestors --handle <handle> --max_generations <n>",
    run: (t, f) => t.navigation.getAncestors({
      handle: flagStr(f, "handle")!,
      max_generations: flagNum(f, "max_generations")!,
    }),
  },
  {
    name: "get_descendants",
    description: "Fetch descendants up to N generations",
    usage: "gramps get_descendants --handle <handle> --max_generations <n>",
    run: (t, f) => t.navigation.getDescendants({
      handle: flagStr(f, "handle")!,
      max_generations: flagNum(f, "max_generations")!,
    }),
  },
];

// ── Main ──

function printHelp() {
  console.log("Usage: gramps <command> [options]\n");
  console.log("Commands:");
  const maxLen = Math.max(...commands.map(c => c.name.length));
  for (const cmd of commands) {
    console.log(`  ${cmd.name.padEnd(maxLen + 2)}${cmd.description}`);
  }
  console.log("\nRun 'gramps <command> --help' for command-specific usage.");
  console.log("\nOptions:");
  console.log("  --json '<JSON>'       Provide all parameters as JSON string");
  console.log("                        Example: --json '{\"first_name\":\"John\",\"surname\":\"Doe\"}'");
  console.log("\nEnvironment:");
  console.log("  GRAMPS_WEB_BASE_URL   (required) API base URL");
  console.log("  GRAMPS_WEB_AUTH       username:password for JWT auth");
  console.log("  GRAMPS_WEB_API_TOKEN  static bearer token (alternative to AUTH)");
  console.log("  GRAMPS_WEB_READ_ONLY  set to 'true' to disable mutations");
}

async function main() {
  const { flags, positional } = parseArgs(process.argv.slice(2));
  const commandName = positional[0];

  if (!commandName || flags["help"] === true) {
    printHelp();
    process.exit(0);
  }

  const command = commands.find(c => c.name === commandName);
  if (!command) {
    console.error(`Unknown command: ${commandName}`);
    console.error(`Run 'gramps --help' for available commands.`);
    process.exit(1);
  }

  if (flags["help"]) {
    console.log(`${command.description}\n`);
    console.log(`Usage: ${command.usage}`);
    process.exit(0);
  }

  try {
    loadConfig();
    const client = new GrampsWebClient();
    const tools: Tools = {
      health: new HealthTools(client),
      people: new PeopleTools(client),
      families: new FamilyTools(client),
      events: new EventTools(client),
      places: new PlaceTools(client),
      navigation: new NavigationTools(client),
    };

    // Merge --json flag with individual flags
    const mergedFlags = mergeJsonFlagWithFlags(flags);
    const result = await command.run(tools, mergedFlags);
    console.log(JSON.stringify(result, null, 2));
  } catch (error) {
    if (error instanceof MCPError) {
      console.error(JSON.stringify({
        error: error.code,
        http_status: error.http_status,
        details: error.details,
      }, null, 2));
      process.exit(1);
    }
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}

main();
