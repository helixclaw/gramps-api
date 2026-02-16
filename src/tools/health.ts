import { z } from "zod";
import { GrampsWebClient, MCPErrorCode } from "../client.js";
import { HealthInput, HealthOutput, HealthStatus } from "../schemas/index.js";

export class HealthTools {
  constructor(private client: GrampsWebClient) {}

  /**
   * Check connectivity, authentication, and basic metadata
   */
  async checkHealth(input: HealthInput): Promise<HealthOutput> {
    try {
      // Try to get API metadata
      const metaResponse = await this.client.get<any>("/api/metadata/");
      
      const status: HealthStatus = {
        status: "ok",
        api_version: metaResponse.version || metaResponse.api_version || null,
        backend_version: metaResponse.gramps_version || metaResponse.backend_version || null,
        tree_id: metaResponse.tree_id || metaResponse.current_tree || null,
        message: "Successfully connected to Gramps Web API",
      };

      return { status };
    } catch (error: any) {
      if (error.code === MCPErrorCode.AUTH) {
        return {
          status: {
            status: "error",
            api_version: null,
            backend_version: null,
            tree_id: null,
            message: `Authentication failed: ${error.details}`,
          },
        };
      }

      if (error.code === MCPErrorCode.SERVER) {
        return {
          status: {
            status: "error",
            api_version: null,
            backend_version: null,
            tree_id: null,
            message: `Connection failed: ${error.details}`,
          },
        };
      }

      // For other errors, treat as degraded service
      return {
        status: {
          status: "degraded",
          api_version: null,
          backend_version: null,
          tree_id: null,
          message: `Service degraded: ${error.details || error.message}`,
        },
      };
    }
  }
}

// Tool definition for MCP server registration
export const healthToolDefinition = {
  name: "gramps_health",
  description: "Check connectivity, authentication, and basic metadata for the Gramps Web API",
  inputSchema: HealthInput,
  outputSchema: HealthOutput,
};