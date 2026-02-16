import { z } from "zod";
import { GrampsWebClient, MCPError, MCPErrorCode } from "../client.js";
import { getConfig } from "../config.js";
import {
  Event,
  ListEventsInput,
  ListEventsOutput,
  GetEventInput,
  GetEventOutput,
  CreateEventInput,
  CreateEventOutput,
} from "../schemas/index.js";

export class EventTools {
  constructor(private client: GrampsWebClient) {}

  /**
   * Paginated list of events
   */
  async listEvents(input: ListEventsInput): Promise<ListEventsOutput> {
    const params: Record<string, any> = {};
    
    if (input.type) params.type = input.type;
    if (input.limit) params.limit = input.limit;
    if (input.offset) params.offset = input.offset;

    const queryString = this.client.buildQuery(params);
    const response = await this.client.get<any>(`/events${queryString}`);

    // Handle different response formats
    const items = response.data || response.items || response;
    const total = response.total || response.count || items.length;

    return {
      total,
      items: Array.isArray(items) ? items.map(this.normalizeEvent) : [],
    };
  }

  /**
   * Fetch event by handle or Gramps ID
   */
  async getEvent(input: GetEventInput): Promise<GetEventOutput> {
    let response: any;

    if (input.handle) {
      response = await this.client.get<any>(`/events/${input.handle}`);
    } else if (input.gramps_id) {
      // Try to find by Gramps ID
      const searchResponse = await this.client.get<any>(
        `/events${this.client.buildQuery({ gramps_id: input.gramps_id })}`
      );
      
      const items = searchResponse.data || searchResponse.items || searchResponse;
      if (!Array.isArray(items) || items.length === 0) {
        throw new MCPError(
          MCPErrorCode.NOT_FOUND,
          404,
          `Event with Gramps ID '${input.gramps_id}' not found`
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
      event: this.normalizeEvent(response),
    };
  }

  /**
   * Create a new event (birth, death, marriage, etc.)
   */
  async createEvent(input: CreateEventInput): Promise<CreateEventOutput> {
    const config = getConfig();
    
    if (config.GRAMPS_WEB_READ_ONLY) {
      throw new MCPError(
        MCPErrorCode.VALIDATION,
        403,
        "Cannot create event: server is in read-only mode"
      );
    }

    // Convert MCP format to Gramps Web format
    const grampsEventData = this.convertToGrampsFormat(input);
    
    const response = await this.client.post<any>("/events", grampsEventData);

    return {
      event: this.normalizeEvent(response),
    };
  }

  /**
   * Normalize Gramps Web API event data to our MCP format
   */
  private normalizeEvent(grampsData: any): Event {
    return {
      handle: grampsData.handle,
      gramps_id: grampsData.gramps_id,
      type: grampsData.type || grampsData.event_type || "Unknown",
      date: grampsData.date || grampsData.date_string || null,
      place_handle: grampsData.place_handle || 
                   (grampsData.place ? grampsData.place.handle : null) ||
                   null,
      description: grampsData.description || grampsData.desc || null,
      citation_handles: grampsData.citation_handles || 
                       grampsData.citations?.map((c: any) => c.handle || c) || 
                       [],
      note_handles: grampsData.note_handles || 
                   grampsData.notes?.map((n: any) => n.handle || n) || 
                   [],
      tags: grampsData.tags || grampsData.tag_list || [],
      private: Boolean(grampsData.private),
    };
  }

  /**
   * Convert MCP create input to Gramps Web format
   */
  private convertToGrampsFormat(input: CreateEventInput): any {
    return {
      type: input.type,
      date: input.date,
      place_handle: input.place_handle,
      description: input.description,
      tags: input.tags || [],
    };
  }
}

// Tool definitions for MCP server registration
export const eventToolDefinitions = [
  {
    name: "gramps_list_events",
    description: "Paginated list of events with optional type filter",
    inputSchema: ListEventsInput,
    outputSchema: ListEventsOutput,
  },
  {
    name: "gramps_get_event",
    description: "Fetch event by handle or Gramps ID",
    inputSchema: GetEventInput,
    outputSchema: GetEventOutput,
  },
  {
    name: "gramps_create_event",
    description: "Create a new event (birth, death, marriage, etc.)",
    inputSchema: CreateEventInput,
    outputSchema: CreateEventOutput,
  },
];