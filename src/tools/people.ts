import { z } from "zod";
import { GrampsWebClient, MCPError, MCPErrorCode } from "../client.js";
import { getConfig } from "../config.js";
import {
  Person,
  ListPeopleInput,
  ListPeopleOutput,
  GetPersonInput,
  GetPersonOutput,
  SearchPeopleInput,
  SearchPeopleOutput,
  CreatePersonInput,
  CreatePersonOutput,
  UpdatePersonInput,
  UpdatePersonOutput,
  DeletePersonInput,
  DeletePersonOutput,
} from "../schemas/index.js";

export class PeopleTools {
  constructor(private client: GrampsWebClient) {}

  /**
   * List people with simple filters and pagination
   */
  async listPeople(input: ListPeopleInput): Promise<ListPeopleOutput> {
    const params: Record<string, any> = {};
    
    if (input.query) params.filter = input.query;
    if (input.limit) params.limit = input.limit;
    if (input.offset) params.offset = input.offset;
    if (input.order_by) params.order_by = input.order_by;
    if (input.ascending !== null && input.ascending !== undefined) {
      params.ascending = input.ascending;
    }

    const queryString = this.client.buildQuery(params);
    const response = await this.client.get<any>(`/people${queryString}`);

    // Handle different response formats
    const items = response.data || response.items || response;
    const total = response.total || response.count || items.length;

    return {
      total,
      items: Array.isArray(items) ? items.map(this.normalizePerson) : [],
    };
  }

  /**
   * Fetch a person by handle or Gramps ID
   */
  async getPerson(input: GetPersonInput): Promise<GetPersonOutput> {
    let response: any;

    if (input.handle) {
      response = await this.client.get<any>(`/people/${input.handle}`);
    } else if (input.gramps_id) {
      // Try to find by Gramps ID
      const searchResponse = await this.client.get<any>(
        `/people${this.client.buildQuery({ gramps_id: input.gramps_id })}`
      );
      
      const items = searchResponse.data || searchResponse.items || searchResponse;
      if (!Array.isArray(items) || items.length === 0) {
        throw new MCPError(
          MCPErrorCode.NOT_FOUND,
          404,
          `Person with Gramps ID '${input.gramps_id}' not found`
        );
      }
      response = items[0];
    } else {
      throw new MCPError(
        MCPErrorCode.VALIDATION,
        400,
        "Either handle or gramps_id must be provided"
      );
    }

    return {
      person: this.normalizePerson(response),
    };
  }

  /**
   * Full-text search across people fields
   */
  async searchPeople(input: SearchPeopleInput): Promise<SearchPeopleOutput> {
    const params: Record<string, any> = {
      search: input.text,
    };
    
    if (input.limit) params.limit = input.limit;

    const queryString = this.client.buildQuery(params);
    const response = await this.client.get<any>(`/people${queryString}`);

    const items = response.data || response.items || response;

    return {
      items: Array.isArray(items) ? items.map(this.normalizePerson) : [],
    };
  }

  /**
   * Create a new person record
   */
  async createPerson(input: CreatePersonInput): Promise<CreatePersonOutput> {
    const config = getConfig();
    
    if (config.GRAMPS_WEB_READ_ONLY) {
      throw new MCPError(
        MCPErrorCode.VALIDATION,
        403,
        "Cannot create person: server is in read-only mode"
      );
    }

    // Convert MCP format to Gramps Web format
    const grampsPersonData = this.convertToGrampsFormat(input);
    
    const response = await this.client.post<any>("/people", grampsPersonData);

    return {
      person: this.normalizePerson(response),
    };
  }

  /**
   * Update existing person fields
   */
  async updatePerson(input: UpdatePersonInput): Promise<UpdatePersonOutput> {
    const config = getConfig();
    
    if (config.GRAMPS_WEB_READ_ONLY) {
      throw new MCPError(
        MCPErrorCode.VALIDATION,
        403,
        "Cannot update person: server is in read-only mode"
      );
    }

    // First get the existing person
    const existingResponse = await this.client.get<any>(`/people/${input.handle}`);
    
    // Convert updates to Gramps format and merge
    const updates = this.convertUpdateToGrampsFormat(input);
    const mergedData = { ...existingResponse, ...updates };
    
    const response = await this.client.put<any>(`/people/${input.handle}`, mergedData);

    return {
      person: this.normalizePerson(response),
    };
  }

  /**
   * Delete a person by handle
   */
  async deletePerson(input: DeletePersonInput): Promise<DeletePersonOutput> {
    const config = getConfig();
    
    if (config.GRAMPS_WEB_READ_ONLY) {
      throw new MCPError(
        MCPErrorCode.VALIDATION,
        403,
        "Cannot delete person: server is in read-only mode"
      );
    }

    try {
      await this.client.delete(`/people/${input.handle}`);
      return {
        success: true,
        message: `Person with handle '${input.handle}' deleted successfully`,
      };
    } catch (error) {
      if (error instanceof MCPError && error.code === MCPErrorCode.NOT_FOUND) {
        return {
          success: false,
          message: `Person with handle '${input.handle}' not found`,
        };
      }
      throw error;
    }
  }

  /**
   * Normalize Gramps Web API person data to our MCP format
   */
  private normalizePerson(grampsData: any): Person {
    // Extract primary name
    const primaryName = grampsData.primary_name || grampsData.name || {};
    
    // Extract birth/death info
    const birth = {
      event_handle: grampsData.birth?.handle || null,
      date: grampsData.birth?.date || null,
      place_title: grampsData.birth?.place?.title || null,
    };
    
    const death = {
      event_handle: grampsData.death?.handle || null,
      date: grampsData.death?.date || null,
      place_title: grampsData.death?.place?.title || null,
    };

    // Extract family handles
    const familyHandles = {
      as_child: grampsData.parent_family_list || grampsData.families_as_child || [],
      as_spouse: grampsData.family_list || grampsData.families_as_spouse || [],
    };

    return {
      handle: grampsData.handle,
      gramps_id: grampsData.gramps_id,
      primary_name: {
        first_name: primaryName.first_name || primaryName.given || "",
        surname: primaryName.surname || primaryName.family || "",
        suffix: primaryName.suffix || null,
      },
      gender: this.normalizeGender(grampsData.gender),
      birth,
      death,
      family_handles: familyHandles,
      tags: grampsData.tags || grampsData.tag_list || [],
      private: Boolean(grampsData.private),
    };
  }

  /**
   * Normalize gender field
   */
  private normalizeGender(gender: any): "UNKNOWN" | "MALE" | "FEMALE" | "OTHER" {
    if (typeof gender === "string") {
      const g = gender.toLowerCase();
      if (g.includes("male") && !g.includes("female")) return "MALE";
      if (g.includes("female")) return "FEMALE";
      if (g.includes("other")) return "OTHER";
    }
    if (typeof gender === "number") {
      switch (gender) {
        case 1: return "MALE";
        case 2: return "FEMALE";
        case 3: return "OTHER";
      }
    }
    return "UNKNOWN";
  }

  /**
   * Convert MCP create input to Gramps Web format
   */
  private convertToGrampsFormat(input: CreatePersonInput): any {
    return {
      primary_name: {
        first_name: input.primary_name.first_name,
        surname: input.primary_name.surname,
      },
      gender: this.convertGenderToGrampsFormat(input.gender),
      // Birth and death events would be created separately in a full implementation
      tags: input.tags || [],
    };
  }

  /**
   * Convert MCP update input to Gramps Web format
   */
  private convertUpdateToGrampsFormat(input: UpdatePersonInput): any {
    const updates: any = {};

    if (input.primary_name) {
      updates.primary_name = {
        first_name: input.primary_name.first_name,
        surname: input.primary_name.surname,
      };
    }

    if (input.gender !== undefined) {
      updates.gender = this.convertGenderToGrampsFormat(input.gender);
    }

    if (input.tags !== undefined) {
      updates.tags = input.tags;
    }

    return updates;
  }

  /**
   * Convert MCP gender to Gramps format
   */
  private convertGenderToGrampsFormat(gender?: string | null): number {
    if (!gender) return 0; // Unknown
    
    switch (gender) {
      case "MALE": return 1;
      case "FEMALE": return 2;
      case "OTHER": return 3;
      default: return 0;
    }
  }
}

// Tool definitions for MCP server registration
export const peopleToolDefinitions = [
  {
    name: "gramps_list_people",
    description: "List people with simple filters and pagination",
    inputSchema: ListPeopleInput,
    outputSchema: ListPeopleOutput,
  },
  {
    name: "gramps_get_person",
    description: "Fetch a person by handle or Gramps ID",
    inputSchema: GetPersonInput,
    outputSchema: GetPersonOutput,
  },
  {
    name: "gramps_search_people",
    description: "Full-text search across people fields (name, ID, notes)",
    inputSchema: SearchPeopleInput,
    outputSchema: SearchPeopleOutput,
  },
  {
    name: "gramps_create_person",
    description: "Create a new person record",
    inputSchema: CreatePersonInput,
    outputSchema: CreatePersonOutput,
  },
  {
    name: "gramps_update_person",
    description: "Update existing person fields",
    inputSchema: UpdatePersonInput,
    outputSchema: UpdatePersonOutput,
  },
  {
    name: "gramps_delete_person",
    description: "Delete a person by handle",
    inputSchema: DeletePersonInput,
    outputSchema: DeletePersonOutput,
  },
];