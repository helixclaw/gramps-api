import { z } from "zod";
import { GrampsWebClient, MCPError, MCPErrorCode } from "../client.js";
import {
  Person,
  Family,
  Generation,
  GetPersonWithFamilyInput,
  GetPersonWithFamilyOutput,
  GetAncestorsInput,
  GetAncestorsOutput,
  GetDescendantsInput,
  GetDescendantsOutput,
} from "../schemas/index.js";
import { PeopleTools } from "./people.js";
import { FamilyTools } from "./families.js";

export class NavigationTools {
  private peopleTools: PeopleTools;
  private familyTools: FamilyTools;

  constructor(private client: GrampsWebClient) {
    this.peopleTools = new PeopleTools(client);
    this.familyTools = new FamilyTools(client);
  }

  /**
   * Given a person handle, fetch the person and all their immediate family records
   */
  async getPersonWithFamily(input: GetPersonWithFamilyInput): Promise<GetPersonWithFamilyOutput> {
    // Get the person first
    const personResponse = await this.peopleTools.getPerson({ handle: input.handle });
    const person = personResponse.person;

    // Fetch families where person is a child
    const familiesAsChild: Family[] = [];
    for (const familyHandle of person.family_handles.as_child) {
      try {
        const familyResponse = await this.familyTools.getFamily({ handle: familyHandle });
        familiesAsChild.push(familyResponse.family);
      } catch (error) {
        // Skip families that can't be loaded but don't fail the whole operation
        if (!(error instanceof MCPError && error.code === MCPErrorCode.NOT_FOUND)) {
          throw error;
        }
      }
    }

    // Fetch families where person is a spouse
    const familiesAsSpouse: Family[] = [];
    for (const familyHandle of person.family_handles.as_spouse) {
      try {
        const familyResponse = await this.familyTools.getFamily({ handle: familyHandle });
        familiesAsSpouse.push(familyResponse.family);
      } catch (error) {
        // Skip families that can't be loaded but don't fail the whole operation
        if (!(error instanceof MCPError && error.code === MCPErrorCode.NOT_FOUND)) {
          throw error;
        }
      }
    }

    return {
      person,
      families_as_child: familiesAsChild,
      families_as_spouse: familiesAsSpouse,
    };
  }

  /**
   * Fetch ancestors up to max_generations depth
   */
  async getAncestors(input: GetAncestorsInput): Promise<GetAncestorsOutput> {
    const people: Record<string, Person> = {};
    const families: Record<string, Family> = {};
    const generations: Generation[] = [];

    // Start with root person
    const rootResponse = await this.peopleTools.getPerson({ handle: input.handle });
    const rootPerson = rootResponse.person;
    people[rootPerson.handle] = rootPerson;

    // Initialize first generation
    let currentGeneration = [rootPerson.handle];
    generations.push({
      generation_index: 0,
      person_handles: [...currentGeneration],
    });

    // Walk ancestors generation by generation
    for (let gen = 1; gen <= input.max_generations && currentGeneration.length > 0; gen++) {
      const nextGeneration: string[] = [];

      for (const personHandle of currentGeneration) {
        const person = people[personHandle];
        if (!person) continue;

        // Get families where this person is a child
        for (const familyHandle of person.family_handles.as_child) {
          try {
            // Get the family if not already loaded
            if (!families[familyHandle]) {
              const familyResponse = await this.familyTools.getFamily({ handle: familyHandle });
              families[familyHandle] = familyResponse.family;
            }

            const family = families[familyHandle];

            // Get parents from this family
            for (const parentHandle of family.parent_handles) {
              if (!people[parentHandle]) {
                try {
                  const parentResponse = await this.peopleTools.getPerson({ handle: parentHandle });
                  people[parentHandle] = parentResponse.person;
                  nextGeneration.push(parentHandle);
                } catch (error) {
                  // Skip parents that can't be loaded
                  if (!(error instanceof MCPError && error.code === MCPErrorCode.NOT_FOUND)) {
                    throw error;
                  }
                }
              } else if (!nextGeneration.includes(parentHandle)) {
                nextGeneration.push(parentHandle);
              }
            }
          } catch (error) {
            // Skip families that can't be loaded
            if (!(error instanceof MCPError && error.code === MCPErrorCode.NOT_FOUND)) {
              throw error;
            }
          }
        }
      }

      if (nextGeneration.length > 0) {
        generations.push({
          generation_index: gen,
          person_handles: [...nextGeneration],
        });
        currentGeneration = nextGeneration;
      } else {
        break;
      }
    }

    return {
      root_handle: input.handle,
      generations,
      people,
      families,
    };
  }

  /**
   * Fetch descendants up to max_generations depth
   */
  async getDescendants(input: GetDescendantsInput): Promise<GetDescendantsOutput> {
    const people: Record<string, Person> = {};
    const families: Record<string, Family> = {};
    const generations: Generation[] = [];

    // Start with root person
    const rootResponse = await this.peopleTools.getPerson({ handle: input.handle });
    const rootPerson = rootResponse.person;
    people[rootPerson.handle] = rootPerson;

    // Initialize first generation
    let currentGeneration = [rootPerson.handle];
    generations.push({
      generation_index: 0,
      person_handles: [...currentGeneration],
    });

    // Walk descendants generation by generation
    for (let gen = 1; gen <= input.max_generations && currentGeneration.length > 0; gen++) {
      const nextGeneration: string[] = [];

      for (const personHandle of currentGeneration) {
        const person = people[personHandle];
        if (!person) continue;

        // Get families where this person is a spouse (parent)
        for (const familyHandle of person.family_handles.as_spouse) {
          try {
            // Get the family if not already loaded
            if (!families[familyHandle]) {
              const familyResponse = await this.familyTools.getFamily({ handle: familyHandle });
              families[familyHandle] = familyResponse.family;
            }

            const family = families[familyHandle];

            // Get children from this family
            for (const childHandle of family.child_handles) {
              if (!people[childHandle]) {
                try {
                  const childResponse = await this.peopleTools.getPerson({ handle: childHandle });
                  people[childHandle] = childResponse.person;
                  nextGeneration.push(childHandle);
                } catch (error) {
                  // Skip children that can't be loaded
                  if (!(error instanceof MCPError && error.code === MCPErrorCode.NOT_FOUND)) {
                    throw error;
                  }
                }
              } else if (!nextGeneration.includes(childHandle)) {
                nextGeneration.push(childHandle);
              }
            }
          } catch (error) {
            // Skip families that can't be loaded
            if (!(error instanceof MCPError && error.code === MCPErrorCode.NOT_FOUND)) {
              throw error;
            }
          }
        }
      }

      if (nextGeneration.length > 0) {
        generations.push({
          generation_index: gen,
          person_handles: [...nextGeneration],
        });
        currentGeneration = nextGeneration;
      } else {
        break;
      }
    }

    return {
      root_handle: input.handle,
      generations,
      people,
      families,
    };
  }
}

// Tool definitions for MCP server registration
export const navigationToolDefinitions = [
  {
    name: "gramps_get_person_with_family",
    description: "Given a person handle, fetch the person and all their immediate family records",
    inputSchema: GetPersonWithFamilyInput,
    outputSchema: GetPersonWithFamilyOutput,
  },
  {
    name: "gramps_get_ancestors",
    description: "Fetch ancestors up to max_generations depth",
    inputSchema: GetAncestorsInput,
    outputSchema: GetAncestorsOutput,
  },
  {
    name: "gramps_get_descendants",
    description: "Fetch descendants up to max_generations depth",
    inputSchema: GetDescendantsInput,
    outputSchema: GetDescendantsOutput,
  },
];