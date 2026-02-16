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
    const response = await this.client.get<any>(`/families${queryString}`);

    // Handle different response formats
    const items = response.data || response.items || response;
    const total = response.total || response.count || items.length;

    return {
      total,
      items: Array.isArray(items) ? items.map(this.normalizeFamily) : [],
    };
  }

  /**
   * Fetch family by handle or Gramps ID
   */
  async getFamily(input: GetFamilyInput): Promise<GetFamilyOutput> {
    let response: any;

    if (input.handle) {
      response = await this.client.get<any>(`/families/${input.handle}`);
    } else if (input.gramps_id) {
      // Try to find by Gramps ID
      const searchResponse = await this.client.get<any>(
        `/families${this.client.buildQuery({ gramps_id: input.gramps_id })}`
      );
      
      const items = searchResponse.data || searchResponse.items || searchResponse;
      if (!Array.isArray(items) || items.length === 0) {
        throw new MCPError(
          MCPErrorCode.NOT_FOUND,
          404,
          `Family with Gramps ID '${input.gramps_id}' not found`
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
    
    const response = await this.client.post<any>("/families", grampsFamilyData);

    return {
      family: this.normalizeFamily(response),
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
    const existingResponse = await this.client.get<any>(`/families/${input.handle}`);
    
    // Convert updates to Gramps format and merge
    const updates = this.convertUpdateToGrampsFormat(input);
    const mergedData = { ...existingResponse, ...updates };
    
    const response = await this.client.put<any>(`/families/${input.handle}`, mergedData);

    return {
      family: this.normalizeFamily(response),
    };
  }

  /**
   * Normalize Gramps Web API family data to our MCP format
   */
  private normalizeFamily(grampsData: any): Family {
    // Extract parent handles
    const parentHandles = grampsData.parent_handles || [];
    const fatherHandle = grampsData.father_handle || 
                        (grampsData.father ? grampsData.father.handle : null) ||
                        parentHandles.find((h: any, i: number) => i === 0) || null;
    const motherHandle = grampsData.mother_handle || 
                        (grampsData.mother ? grampsData.mother.handle : null) ||
                        parentHandles.find((h: any, i: number) => i === 1) || null;

    // Extract child handles
    const childHandles = grampsData.child_handles || 
                        grampsData.children?.map((c: any) => c.handle || c) || 
                        [];

    return {
      handle: grampsData.handle,
      gramps_id: grampsData.gramps_id,
      father_handle: fatherHandle,
      mother_handle: motherHandle,
      parent_handles: parentHandles.filter(Boolean),
      child_handles: childHandles.filter(Boolean),
      marriage_event_handle: grampsData.marriage_event_handle || 
                            grampsData.marriage?.handle ||
                            null,
      tags: grampsData.tags || grampsData.tag_list || [],
      private: Boolean(grampsData.private),
    };
  }

  /**
   * Convert MCP create input to Gramps Web format
   */
  private convertToGrampsFormat(input: CreateFamilyInput): any {
    const grampsData: any = {
      parent_handles: input.parent_handles,
      child_handles: input.child_handles,
    };

    // Handle marriage event creation
    if (input.marriage_event) {
      // In a full implementation, we would create the marriage event first
      // and then reference it here. For now, we'll just store the basic data.
      grampsData.marriage_event = input.marriage_event;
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