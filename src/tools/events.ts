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
    const response = await this.client.get<any>(`/api/events/${queryString}`);

    // Real API returns plain array
    const items = Array.isArray(response) ? response : [];

    return {
      total: items.length,
      items: items.map(item => this.normalizeEvent(item)),
    };
  }

  /**
   * Fetch event by handle or Gramps ID
   */
  async getEvent(input: GetEventInput): Promise<GetEventOutput> {
    let response: any;

    if (input.handle) {
      response = await this.client.get<any>(`/api/events/${input.handle}`);
    } else if (input.gramps_id) {
      // Try to find by Gramps ID
      const searchResponse = await this.client.get<any>(
        `/api/events/${this.client.buildQuery({ gramps_id: input.gramps_id })}`
      );
      
      // Real API returns plain array
      if (!Array.isArray(searchResponse) || searchResponse.length === 0) {
        throw new MCPError(
          MCPErrorCode.NOT_FOUND,
          404,
          `Event with Gramps ID '${input.gramps_id}' not found`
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
    
    const response = await this.client.post<any>("/api/events/", grampsEventData);

    // Handle change-tracking response format
    const event = Array.isArray(response) && response.length > 0 
      ? response[0].new || response[0]
      : response;

    return {
      event: this.normalizeEvent(event),
    };
  }

  /**
   * Normalize Gramps Web API event data to our MCP format
   */
  private normalizeEvent(grampsData: any): Event {
    // Handle type field - could be string or object
    let eventType = "Unknown";
    if (typeof grampsData.type === "string") {
      eventType = grampsData.type;
    } else if (grampsData.type && typeof grampsData.type === "object") {
      eventType = grampsData.type.string || grampsData.type._class || "Unknown";
    }

    // Handle date field
    let dateText = null;
    if (grampsData.date) {
      dateText = grampsData.date.text || grampsData.date.sortval || null;
    }

    return {
      handle: grampsData.handle,
      gramps_id: grampsData.gramps_id,
      type: eventType,
      date: dateText,
      place_handle: grampsData.place || null,
      description: grampsData.description || null,
      citation_handles: grampsData.citation_list || [],
      note_handles: grampsData.note_list || [],
      tags: grampsData.tag_list || [],
      private: Boolean(grampsData.private),
    };
  }

  /**
   * Convert MCP create input to Gramps Web format
   */
  private convertToGrampsFormat(input: CreateEventInput): any {
    // Parse date if provided
    let dateObj = {
      calendar: 0,
      dateval: [0, 0, 0, false],
      format: null,
      modifier: 0,
      newyear: 0,
      quality: 0,
      sortval: 0,
      text: "",
      year: 0
    };

    if (input.date) {
      // Simple date parsing - in real implementation would be more robust
      const match = input.date.match(/(\d{1,2})\s+(\w+)\s+(\d{4})/);
      if (match && match[1] && match[2] && match[3]) {
        const [, day, month, year] = match;
        const monthMap: { [key: string]: number } = {
          'JAN': 1, 'FEB': 2, 'MAR': 3, 'APR': 4, 'MAY': 5, 'JUN': 6,
          'JUL': 7, 'AUG': 8, 'SEP': 9, 'OCT': 10, 'NOV': 11, 'DEC': 12
        };
        const monthNum = monthMap[month.toUpperCase()] || 0;
        const dayNum = parseInt(day);
        const yearNum = parseInt(year);
        dateObj = {
          calendar: 0,
          dateval: [dayNum, monthNum, yearNum, false],
          format: null,
          modifier: 0,
          newyear: 0,
          quality: 0,
          sortval: yearNum * 10000 + monthNum * 100 + dayNum,
          text: input.date,
          year: yearNum
        };
      }
    }

    return {
      gramps_id: "", // Let API assign
      type: input.type,
      date: dateObj,
      description: input.description || "",
      place: input.place_handle || null,
      private: false,
      attribute_list: [],
      citation_list: [],
      media_list: [],
      note_list: [],
      tag_list: input.tags || []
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