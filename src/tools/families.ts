import { z } from "zod";
import { GrampsWebClient, MCPError, MCPErrorCode } from "../client.js";
import { getConfig } from "../config.js";
import {
  Family,
  ListFamiliesInput,
  ListFamiliesOutput,
  GetFamilyInput,
  GetFamilyOutput,
  CreateFamilyInput,
  CreateFamilyOutput,
  UpdateFamilyInput,
  UpdateFamilyOutput,
} from "../schemas/index.js";

export class FamilyTools {
  constructor(private client: GrampsWebClient) {}

  /**
   * List family units with pagination
   */
  async listFamilies(input: ListFamiliesInput): Promise<ListFamiliesOutput> {
    const params: Record<string, any> = {};
    
    if (input.limit) params.limit = input.limit;
    if (input.offset) params.offset = input.offset;

    const queryString = this.client.buildQuery(params);
    const response = await this.client.get<any>(`/api/families/${queryString}`);

    // Real API returns plain array
    const items = Array.isArray(response) ? response : [];

    return {
      total: items.length,
      items: items.map(item => this.normalizeFamily(item)),
    };
  }

  /**
   * Fetch family by handle or Gramps ID
   */
  async getFamily(input: GetFamilyInput): Promise<GetFamilyOutput> {
    let response: any;

    if (input.handle) {
      response = await this.client.get<any>(`/api/families/${input.handle}`);
    } else if (input.gramps_id) {
      // Try to find by Gramps ID
      const searchResponse = await this.client.get<any>(
        `/api/families/${this.client.buildQuery({ gramps_id: input.gramps_id })}`
      );
      
      // Real API returns plain array
      if (!Array.isArray(searchResponse) || searchResponse.length === 0) {
        throw new MCPError(
          MCPErrorCode.NOT_FOUND,
          404,
          `Family with Gramps ID '${input.gramps_id}' not found`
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
      family: this.normalizeFamily(response),
    };
  }

  /**
   * Create a new family unit linking spouses and children
   */
  async createFamily(input: CreateFamilyInput): Promise<CreateFamilyOutput> {
    const config = getConfig();
    
    if (config.GRAMPS_WEB_READ_ONLY) {
      throw new MCPError(
        MCPErrorCode.VALIDATION,
        403,
        "Cannot create family: server is in read-only mode"
      );
    }

    // Convert MCP format to Gramps Web format
    const grampsFamilyData = this.convertToGrampsFormat(input);
    
    const response = await this.client.post<any>("/api/families/", grampsFamilyData);

    // Handle change-tracking response format
    const family = Array.isArray(response) && response.length > 0 
      ? response[0].new || response[0]
      : response;

    return {
      family: this.normalizeFamily(family),
    };
  }

  /**
   * Add/remove children or change parents for an existing family
   */
  async updateFamily(input: UpdateFamilyInput): Promise<UpdateFamilyOutput> {
    const config = getConfig();
    
    if (config.GRAMPS_WEB_READ_ONLY) {
      throw new MCPError(
        MCPErrorCode.VALIDATION,
        403,
        "Cannot update family: server is in read-only mode"
      );
    }

    // First get the existing family
    const existingResponse = await this.client.get<any>(`/api/families/${input.handle}`);
    
    // Convert updates to Gramps format and merge
    const updates = this.convertUpdateToGrampsFormat(input);
    const mergedData = { ...existingResponse, ...updates };
    
    const response = await this.client.put<any>(`/api/families/${input.handle}`, mergedData);

    // Handle change-tracking response format
    const family = Array.isArray(response) && response.length > 0 
      ? response[0].new || response[0]
      : response;

    return {
      family: this.normalizeFamily(family),
    };
  }

  /**
   * Normalize Gramps Web API family data to our MCP format
   */
  private normalizeFamily(grampsData: any): Family {
    // Extract child handles from child_ref_list
    const childHandles = grampsData.child_ref_list?.map((ref: any) => ref.ref) || [];

    // In real API, father_handle and mother_handle are direct properties
    const fatherHandle = grampsData.father_handle || null;
    const motherHandle = grampsData.mother_handle || null;
    const parentHandles = [fatherHandle, motherHandle].filter(Boolean);

    return {
      handle: grampsData.handle,
      gramps_id: grampsData.gramps_id,
      father_handle: fatherHandle,
      mother_handle: motherHandle,
      parent_handles: parentHandles,
      child_handles: childHandles,
      marriage_event_handle: null, // Would need to extract from event_ref_list
      tags: grampsData.tag_list || [],
      private: Boolean(grampsData.private),
    };
  }

  /**
   * Convert MCP create input to Gramps Web format
   */
  private convertToGrampsFormat(input: CreateFamilyInput): any {
    const parentHandles = input.parent_handles || [];
    
    const grampsData: any = {
      gramps_id: "", // Let API assign
      father_handle: parentHandles[0] || null,
      mother_handle: parentHandles[1] || null,
      type: "Married", // Default type
      child_ref_list: (input.child_handles || []).map(handle => ({
        ref: handle,
        frel: "Birth",
        mrel: "Birth",
        private: false,
        citation_list: [],
        note_list: []
      })),
      event_ref_list: [],
      complete: 0,
      private: false,
      attribute_list: [],
      citation_list: [],
      lds_ord_list: [],
      media_list: [],
      note_list: [],
      tag_list: []
    };

    // Handle marriage event creation
    if (input.marriage_event) {
      // In a full implementation, we would create the marriage event first
      // and then reference it here via event_ref_list
      // For now, we'll skip this complex operation
    }

    return grampsData;
  }

  /**
   * Convert MCP update input to Gramps Web format
   */
  private convertUpdateToGrampsFormat(input: UpdateFamilyInput): any {
    const updates: any = {};

    if (input.parent_handles !== undefined) {
      updates.parent_handles = input.parent_handles || [];
    }

    if (input.child_handles !== undefined) {
      updates.child_handles = input.child_handles || [];
    }

    if (input.marriage_event_handle !== undefined) {
      updates.marriage_event_handle = input.marriage_event_handle;
    }

    return updates;
  }
}

// Tool definitions for MCP server registration
export const familyToolDefinitions = [
  {
    name: "gramps_list_families",
    description: "List family units with pagination",
    inputSchema: ListFamiliesInput,
    outputSchema: ListFamiliesOutput,
  },
  {
    name: "gramps_get_family",
    description: "Fetch family by handle or Gramps ID",
    inputSchema: GetFamilyInput,
    outputSchema: GetFamilyOutput,
  },
  {
    name: "gramps_create_family",
    description: "Create a new family unit linking spouses and children",
    inputSchema: CreateFamilyInput,
    outputSchema: CreateFamilyOutput,
  },
  {
    name: "gramps_update_family",
    description: "Add/remove children or change parents for an existing family",
    inputSchema: UpdateFamilyInput,
    outputSchema: UpdateFamilyOutput,
  },
];