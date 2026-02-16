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
    const response = await this.client.get<any>(`/api/people/${queryString}`);

    // Real API returns plain array, not wrapped
    const items = Array.isArray(response) ? response : [];

    return {
      total: items.length,
      items: items.map(item => this.normalizePerson(item)),
    };
  }

  /**
   * Fetch a person by handle or Gramps ID
   */
  async getPerson(input: GetPersonInput): Promise<GetPersonOutput> {
    let response: any;

    if (input.handle) {
      response = await this.client.get<any>(`/api/people/${input.handle}`);
    } else if (input.gramps_id) {
      // Try to find by Gramps ID
      const searchResponse = await this.client.get<any>(
        `/api/people/${this.client.buildQuery({ gramps_id: input.gramps_id })}`
      );
      
      // Real API returns plain array
      if (!Array.isArray(searchResponse) || searchResponse.length === 0) {
        throw new MCPError(
          MCPErrorCode.NOT_FOUND,
          404,
          `Person with Gramps ID '${input.gramps_id}' not found`
        );
      }
      response = searchResponse[0];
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
    const response = await this.client.get<any>(`/api/people/${queryString}`);

    // Real API returns plain array
    const items = Array.isArray(response) ? response : [];

    return {
      items: items.map(item => this.normalizePerson(item)),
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
    
    const response = await this.client.post<any>("/api/people/", grampsPersonData);

    // Handle change-tracking response format
    const person = Array.isArray(response) && response.length > 0 
      ? response[0].new || response[0]
      : response;

    return {
      person: this.normalizePerson(person),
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
    const existingResponse = await this.client.get<any>(`/api/people/${input.handle}`);
    
    // Convert updates to Gramps format and merge
    const updates = this.convertUpdateToGrampsFormat(input);
    const mergedData = { ...existingResponse, ...updates };
    
    const response = await this.client.put<any>(`/api/people/${input.handle}`, mergedData);

    // Handle change-tracking response format
    const person = Array.isArray(response) && response.length > 0 
      ? response[0].new || response[0]
      : response;

    return {
      person: this.normalizePerson(person),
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
      await this.client.delete(`/api/people/${input.handle}`);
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
    const primaryName = grampsData.primary_name || {};
    
    // Extract surname from surname_list
    const surnameList = primaryName.surname_list || [];
    const primarySurname = surnameList.find((s: any) => s.primary) || surnameList[0] || {};
    
    // Extract birth/death info from event_ref_list
    const birthRef = grampsData.birth_ref_index >= 0 && grampsData.event_ref_list 
      ? grampsData.event_ref_list[grampsData.birth_ref_index] 
      : null;
    const deathRef = grampsData.death_ref_index >= 0 && grampsData.event_ref_list 
      ? grampsData.event_ref_list[grampsData.death_ref_index] 
      : null;
    
    const birth = {
      event_handle: birthRef?.ref || null,
      date: null, // Would need to fetch event details
      place_title: null, // Would need to fetch event details
    };
    
    const death = {
      event_handle: deathRef?.ref || null,
      date: null, // Would need to fetch event details
      place_title: null, // Would need to fetch event details
    };

    // Extract family handles
    const familyHandles = {
      as_child: grampsData.parent_family_list || [],
      as_spouse: grampsData.family_list || [],
    };

    return {
      handle: grampsData.handle,
      gramps_id: grampsData.gramps_id,
      primary_name: {
        first_name: primaryName.first_name || "",
        surname: primarySurname.surname || "",
        suffix: primaryName.suffix || null,
      },
      gender: this.normalizeGender(grampsData.gender),
      birth,
      death,
      family_handles: familyHandles,
      tags: grampsData.tag_list || [],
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
        case 0: return "FEMALE";  // 0=female in real API
        case 1: return "MALE";    // 1=male in real API
        case 2: return "UNKNOWN"; // 2=unknown in real API
        default: return "OTHER";
      }
    }
    return "UNKNOWN";
  }

  /**
   * Convert MCP create input to Gramps Web format
   */
  private convertToGrampsFormat(input: CreatePersonInput): any {
    return {
      gramps_id: "", // Let API assign
      gender: this.convertGenderToGrampsFormat(input.gender),
      private: false,
      birth_ref_index: -1,
      death_ref_index: -1,
      primary_name: {
        first_name: input.primary_name.first_name,
        surname_list: [{
          surname: input.primary_name.surname,
          primary: true,
          prefix: "",
          connector: "",
          origintype: ""
        }],
        suffix: (input.primary_name as any).suffix || "",
        call: "",
        nick: "",
        famnick: "",
        title: "",
        type: "Birth Name",
        group_as: "",
        sort_as: 0,
        display_as: 0,
        date: {
          calendar: 0,
          dateval: [0, 0, 0, false],
          format: null,
          modifier: 0,
          newyear: 0,
          quality: 0,
          sortval: 0,
          text: "",
          year: 0
        },
        citation_list: [],
        note_list: [],
        private: false
      },
      event_ref_list: [],
      family_list: [],
      parent_family_list: [],
      alternate_names: [],
      address_list: [],
      attribute_list: [],
      citation_list: [],
      lds_ord_list: [],
      media_list: [],
      note_list: [],
      person_ref_list: [],
      tag_list: input.tags || [],
      urls: []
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
    if (!gender) return 2; // Unknown = 2 in real API
    
    switch (gender) {
      case "FEMALE": return 0;  // 0=female in real API
      case "MALE": return 1;    // 1=male in real API
      case "UNKNOWN": return 2; // 2=unknown in real API
      case "OTHER": return 2;   // Map OTHER to unknown for now
      default: return 2;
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