import { z } from "zod";
import { GrampsWebClient, MCPError, MCPErrorCode } from "../client.js";
import { getConfig } from "../config.js";
import {
  Place,
  ListPlacesInput,
  ListPlacesOutput,
  GetPlaceInput,
  GetPlaceOutput,
  CreatePlaceInput,
  CreatePlaceOutput,
} from "../schemas/index.js";

export class PlaceTools {
  constructor(private client: GrampsWebClient) {}

  /**
   * Paginated list of places
   */
  async listPlaces(input: ListPlacesInput): Promise<ListPlacesOutput> {
    const params: Record<string, any> = {};
    
    if (input.query) params.filter = input.query;
    if (input.limit) params.limit = input.limit;
    if (input.offset) params.offset = input.offset;

    const queryString = this.client.buildQuery(params);
    const response = await this.client.get<any>(`/api/places/${queryString}`);

    // Real API returns plain array
    const items = Array.isArray(response) ? response : [];

    return {
      total: items.length,
      items: items.map(item => this.normalizePlace(item)),
    };
  }

  /**
   * Fetch place by handle or Gramps ID
   */
  async getPlace(input: GetPlaceInput): Promise<GetPlaceOutput> {
    let response: any;

    if (input.handle) {
      response = await this.client.get<any>(`/api/places/${input.handle}`);
    } else if (input.gramps_id) {
      // Try to find by Gramps ID
      const searchResponse = await this.client.get<any>(
        `/api/places/${this.client.buildQuery({ gramps_id: input.gramps_id })}`
      );
      
      // Real API returns plain array
      if (!Array.isArray(searchResponse) || searchResponse.length === 0) {
        throw new MCPError(
          MCPErrorCode.NOT_FOUND,
          404,
          `Place with Gramps ID '${input.gramps_id}' not found`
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
      place: this.normalizePlace(response),
    };
  }

  /**
   * Create a new place record
   */
  async createPlace(input: CreatePlaceInput): Promise<CreatePlaceOutput> {
    const config = getConfig();
    
    if (config.GRAMPS_WEB_READ_ONLY) {
      throw new MCPError(
        MCPErrorCode.VALIDATION,
        403,
        "Cannot create place: server is in read-only mode"
      );
    }

    // Convert MCP format to Gramps Web format
    const grampsPlaceData = this.convertToGrampsFormat(input);
    
    const response = await this.client.post<any>("/api/places/", grampsPlaceData);

    // Handle change-tracking response format
    const place = Array.isArray(response) && response.length > 0 
      ? response[0].new || response[0]
      : response;

    return {
      place: this.normalizePlace(place),
    };
  }

  /**
   * Normalize Gramps Web API place data to our MCP format
   */
  private normalizePlace(grampsData: any): Place {
    return {
      handle: grampsData.handle,
      gramps_id: grampsData.gramps_id,
      title: grampsData.title || grampsData.name || "",
      latitude: this.parseCoordinate(grampsData.latitude || grampsData.lat),
      longitude: this.parseCoordinate(grampsData.longitude || grampsData.lng || grampsData.lon),
      code: grampsData.code || grampsData.place_code || null,
      place_type: grampsData.place_type || grampsData.type || null,
      tags: grampsData.tags || grampsData.tag_list || [],
      private: Boolean(grampsData.private),
    };
  }

  /**
   * Parse coordinate value to number or null
   */
  private parseCoordinate(value: any): number | null {
    if (value === null || value === undefined || value === "") {
      return null;
    }
    
    const num = typeof value === "number" ? value : parseFloat(value);
    return isNaN(num) ? null : num;
  }

  /**
   * Convert MCP create input to Gramps Web format
   */
  private convertToGrampsFormat(input: CreatePlaceInput): any {
    return {
      title: input.title,
      latitude: input.latitude,
      longitude: input.longitude,
      code: input.code,
      place_type: input.place_type,
      tags: input.tags || [],
    };
  }
}

// Tool definitions for MCP server registration
export const placeToolDefinitions = [
  {
    name: "gramps_list_places",
    description: "Paginated list of places with optional query filter",
    inputSchema: ListPlacesInput,
    outputSchema: ListPlacesOutput,
  },
  {
    name: "gramps_get_place",
    description: "Fetch place by handle or Gramps ID",
    inputSchema: GetPlaceInput,
    outputSchema: GetPlaceOutput,
  },
  {
    name: "gramps_create_place",
    description: "Create a new place record",
    inputSchema: CreatePlaceInput,
    outputSchema: CreatePlaceOutput,
  },
];