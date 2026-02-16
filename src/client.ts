import { getConfig } from "./config.js";

// MCP Error types that we'll map to
export enum MCPErrorCode {
  NOT_FOUND = "NOT_FOUND",
  VALIDATION = "VALIDATION", 
  AUTH = "AUTH",
  SERVER = "SERVER",
}

export class MCPError extends Error {
  constructor(
    public code: MCPErrorCode,
    public http_status: number,
    public details: string,
    public cause?: Error
  ) {
    super(details);
    this.name = "MCPError";
  }
}

export class GrampsWebClient {
  private config = getConfig();

  /**
   * Make an HTTP request to the Gramps Web API
   */
  async request<T>(
    method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
    endpoint: string,
    data?: any
  ): Promise<T> {
    const url = new URL(endpoint, this.config.GRAMPS_WEB_BASE_URL);
    
    const headers: HeadersInit = {
      "Accept": "application/json",
      "Content-Type": "application/json",
    };

    // Add auth token if configured
    if (this.config.GRAMPS_WEB_API_TOKEN) {
      headers.Authorization = `Bearer ${this.config.GRAMPS_WEB_API_TOKEN}`;
    }

    // Add tree ID to headers if configured
    if (this.config.GRAMPS_WEB_TREE_ID) {
      headers["X-Tree-Id"] = this.config.GRAMPS_WEB_TREE_ID;
    }

    const requestInit: RequestInit = {
      method,
      headers,
      ...(data && { body: JSON.stringify(data) }),
    };

    // Handle TLS verification setting
    if (!this.config.GRAMPS_WEB_VERIFY_TLS && typeof process !== "undefined") {
      // In Node.js environment, we can disable TLS verification
      // This is a development-only feature for self-signed certs
      process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";
    }

    try {
      // Create AbortController for timeout
      const controller = new AbortController();
      const timeoutId = setTimeout(() => {
        controller.abort();
      }, this.config.GRAMPS_WEB_REQUEST_TIMEOUT_MS);

      const response = await fetch(url.toString(), {
        ...requestInit,
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      // Handle different HTTP status codes
      if (!response.ok) {
        await this.handleHttpError(response);
      }

      // Try to parse JSON response
      const responseText = await response.text();
      if (!responseText) {
        return {} as T;
      }

      try {
        return JSON.parse(responseText);
      } catch (parseError) {
        throw new MCPError(
          MCPErrorCode.SERVER,
          response.status,
          "Invalid JSON response from server",
          parseError as Error
        );
      }
    } catch (error) {
      // Re-enable TLS verification
      if (!this.config.GRAMPS_WEB_VERIFY_TLS && typeof process !== "undefined") {
        delete process.env.NODE_TLS_REJECT_UNAUTHORIZED;
      }

      if (error instanceof MCPError) {
        throw error;
      }

      if (error instanceof TypeError && error.message.includes("fetch")) {
        throw new MCPError(
          MCPErrorCode.SERVER,
          0,
          "Network error: Unable to connect to Gramps Web API",
          error as Error
        );
      }

      if (error instanceof Error && error.name === "AbortError") {
        throw new MCPError(
          MCPErrorCode.SERVER,
          0,
          `Request timeout after ${this.config.GRAMPS_WEB_REQUEST_TIMEOUT_MS}ms`,
          error
        );
      }

      throw new MCPError(
        MCPErrorCode.SERVER,
        0,
        `Unexpected error: ${error instanceof Error ? error.message : String(error)}`,
        error instanceof Error ? error : undefined
      );
    } finally {
      // Always restore TLS verification
      if (!this.config.GRAMPS_WEB_VERIFY_TLS && typeof process !== "undefined") {
        delete process.env.NODE_TLS_REJECT_UNAUTHORIZED;
      }
    }
  }

  /**
   * Handle HTTP error responses by mapping to appropriate MCP errors
   */
  private async handleHttpError(response: Response): Promise<never> {
    let details: string;
    let errorCode: MCPErrorCode;

    // Try to get error details from response body
    try {
      const errorBody = await response.text();
      if (errorBody) {
        try {
          const errorJson = JSON.parse(errorBody);
          details = errorJson.message || errorJson.error || errorBody;
        } catch {
          details = errorBody;
        }
      } else {
        details = response.statusText || `HTTP ${response.status}`;
      }
    } catch {
      details = response.statusText || `HTTP ${response.status}`;
    }

    // Map HTTP status to MCP error codes
    switch (response.status) {
      case 400:
      case 422:
        errorCode = MCPErrorCode.VALIDATION;
        break;
      case 401:
      case 403:
        errorCode = MCPErrorCode.AUTH;
        break;
      case 404:
        errorCode = MCPErrorCode.NOT_FOUND;
        break;
      case 500:
      case 502:
      case 503:
      case 504:
      default:
        errorCode = MCPErrorCode.SERVER;
        break;
    }

    throw new MCPError(errorCode, response.status, details);
  }

  /**
   * GET request helper
   */
  async get<T>(endpoint: string): Promise<T> {
    return this.request<T>("GET", endpoint);
  }

  /**
   * POST request helper
   */
  async post<T>(endpoint: string, data?: any): Promise<T> {
    return this.request<T>("POST", endpoint, data);
  }

  /**
   * PUT request helper
   */
  async put<T>(endpoint: string, data?: any): Promise<T> {
    return this.request<T>("PUT", endpoint, data);
  }

  /**
   * PATCH request helper
   */
  async patch<T>(endpoint: string, data?: any): Promise<T> {
    return this.request<T>("PATCH", endpoint, data);
  }

  /**
   * DELETE request helper
   */
  async delete<T>(endpoint: string): Promise<T> {
    return this.request<T>("DELETE", endpoint);
  }

  /**
   * Build query string from parameters
   */
  buildQuery(params: Record<string, string | number | boolean | null | undefined>): string {
    const searchParams = new URLSearchParams();
    
    Object.entries(params).forEach(([key, value]) => {
      if (value !== null && value !== undefined) {
        searchParams.append(key, String(value));
      }
    });

    const query = searchParams.toString();
    return query ? `?${query}` : "";
  }
}