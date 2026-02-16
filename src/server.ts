import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  ErrorCode,
  McpError,
} from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";

import { loadConfig } from "./config.js";
import { GrampsWebClient, MCPError } from "./client.js";
import {
  HealthTools,
  PeopleTools,
  FamilyTools,
  EventTools,
  PlaceTools,
  NavigationTools,
  healthToolDefinition,
  peopleToolDefinitions,
  familyToolDefinitions,
  eventToolDefinitions,
  placeToolDefinitions,
  navigationToolDefinitions,
} from "./tools/index.js";
import {
  HealthInput,
  ListPeopleInput,
  GetPersonInput,
  SearchPeopleInput,
  CreatePersonInput,
  UpdatePersonInput,
  DeletePersonInput,
  ListFamiliesInput,
  GetFamilyInput,
  CreateFamilyInput,
  UpdateFamilyInput,
  ListEventsInput,
  GetEventInput,
  CreateEventInput,
  ListPlacesInput,
  GetPlaceInput,
  CreatePlaceInput,
  GetPersonWithFamilyInput,
  GetAncestorsInput,
  GetDescendantsInput,
} from "./schemas/index.js";

export class GrampsWebMCPServer {
  private server: Server;
  private client: GrampsWebClient;
  private healthTools: HealthTools;
  private peopleTools: PeopleTools;
  private familyTools: FamilyTools;
  private eventTools: EventTools;
  private placeTools: PlaceTools;
  private navigationTools: NavigationTools;

  constructor() {
    // Load configuration
    const config = loadConfig();
    
    // Initialize client and tools
    this.client = new GrampsWebClient();
    this.healthTools = new HealthTools(this.client);
    this.peopleTools = new PeopleTools(this.client);
    this.familyTools = new FamilyTools(this.client);
    this.eventTools = new EventTools(this.client);
    this.placeTools = new PlaceTools(this.client);
    this.navigationTools = new NavigationTools(this.client);

    // Initialize MCP server
    this.server = new Server(
      {
        name: "gramps-web-mcp",
        version: "1.0.0",
      },
      {
        capabilities: {
          tools: {},
        },
      }
    );

    this.setupHandlers();
  }

  private setupHandlers() {
    // List tools handler
    this.server.setRequestHandler(ListToolsRequestSchema, async () => {
      const allTools = [
        healthToolDefinition,
        ...peopleToolDefinitions,
        ...familyToolDefinitions,
        ...eventToolDefinitions,
        ...placeToolDefinitions,
        ...navigationToolDefinitions,
      ];

      return {
        tools: allTools.map(tool => ({
          name: tool.name,
          description: tool.description,
          inputSchema: tool.inputSchema,
        })),
      };
    });

    // Call tool handler
    this.server.setRequestHandler(CallToolRequestSchema, async (request) => {
      const { name, arguments: args } = request.params;

      try {
        let result: any;

        switch (name) {
          // Health tool
          case "gramps_health":
            result = await this.healthTools.checkHealth(HealthInput.parse(args || {}));
            break;

          // People tools
          case "gramps_list_people":
            result = await this.peopleTools.listPeople(ListPeopleInput.parse(args || {}));
            break;
          case "gramps_get_person":
            result = await this.peopleTools.getPerson(GetPersonInput.parse(args || {}));
            break;
          case "gramps_search_people":
            result = await this.peopleTools.searchPeople(SearchPeopleInput.parse(args || {}));
            break;
          case "gramps_create_person":
            result = await this.peopleTools.createPerson(CreatePersonInput.parse(args || {}));
            break;
          case "gramps_update_person":
            result = await this.peopleTools.updatePerson(UpdatePersonInput.parse(args || {}));
            break;
          case "gramps_delete_person":
            result = await this.peopleTools.deletePerson(DeletePersonInput.parse(args || {}));
            break;

          // Family tools
          case "gramps_list_families":
            result = await this.familyTools.listFamilies(ListFamiliesInput.parse(args || {}));
            break;
          case "gramps_get_family":
            result = await this.familyTools.getFamily(GetFamilyInput.parse(args || {}));
            break;
          case "gramps_create_family":
            result = await this.familyTools.createFamily(CreateFamilyInput.parse(args || {}));
            break;
          case "gramps_update_family":
            result = await this.familyTools.updateFamily(UpdateFamilyInput.parse(args || {}));
            break;

          // Event tools
          case "gramps_list_events":
            result = await this.eventTools.listEvents(ListEventsInput.parse(args || {}));
            break;
          case "gramps_get_event":
            result = await this.eventTools.getEvent(GetEventInput.parse(args || {}));
            break;
          case "gramps_create_event":
            result = await this.eventTools.createEvent(CreateEventInput.parse(args || {}));
            break;

          // Place tools
          case "gramps_list_places":
            result = await this.placeTools.listPlaces(ListPlacesInput.parse(args || {}));
            break;
          case "gramps_get_place":
            result = await this.placeTools.getPlace(GetPlaceInput.parse(args || {}));
            break;
          case "gramps_create_place":
            result = await this.placeTools.createPlace(CreatePlaceInput.parse(args || {}));
            break;

          // Navigation tools
          case "gramps_get_person_with_family":
            result = await this.navigationTools.getPersonWithFamily(GetPersonWithFamilyInput.parse(args || {}));
            break;
          case "gramps_get_ancestors":
            result = await this.navigationTools.getAncestors(GetAncestorsInput.parse(args || {}));
            break;
          case "gramps_get_descendants":
            result = await this.navigationTools.getDescendants(GetDescendantsInput.parse(args || {}));
            break;

          default:
            throw new McpError(
              ErrorCode.MethodNotFound,
              `Tool '${name}' not found`
            );
        }

        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(result, null, 2),
            },
          ],
        };

      } catch (error) {
        // Map our MCPError to MCP SDK error
        if (error instanceof MCPError) {
          let mcpErrorCode: ErrorCode;
          
          switch (error.code) {
            case "NOT_FOUND":
              mcpErrorCode = ErrorCode.InvalidRequest;
              break;
            case "VALIDATION":
              mcpErrorCode = ErrorCode.InvalidParams;
              break;
            case "AUTH":
              mcpErrorCode = ErrorCode.InvalidRequest;
              break;
            case "SERVER":
            default:
              mcpErrorCode = ErrorCode.InternalError;
              break;
          }

          throw new McpError(mcpErrorCode, `${error.details} (HTTP ${error.http_status})`);
        }

        // Handle Zod validation errors
        if (error instanceof z.ZodError) {
          const issues = error.issues.map(issue => 
            `${issue.path.join('.')}: ${issue.message}`
          ).join(', ');
          throw new McpError(ErrorCode.InvalidParams, `Validation failed: ${issues}`);
        }

        // Handle unknown errors
        throw new McpError(
          ErrorCode.InternalError,
          `Unexpected error: ${error instanceof Error ? error.message : String(error)}`
        );
      }
    });
  }

  async start(transport?: StdioServerTransport) {
    const serverTransport = transport || new StdioServerTransport();
    await this.server.connect(serverTransport);
  }

  async stop() {
    await this.server.close();
  }
}

export { GrampsWebMCPServer as default };