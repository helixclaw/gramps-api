import { getConfig } from "./config.js";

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
  private accessToken: string | null = null;
  private refreshToken: string | null = null;

  /**
   * Authenticate with username:password and obtain JWT tokens.
   * Called automatically on first request or when refresh fails.
   */
  private async login(): Promise<void> {
    const auth = this.config.GRAMPS_WEB_AUTH;
    if (!auth) {
      throw new MCPError(
        MCPErrorCode.AUTH,
        0,
        "No authentication configured. Set GRAMPS_WEB_AUTH (username:password) or GRAMPS_WEB_API_TOKEN."
      );
    }

    const colonIdx = auth.indexOf(":");
    const username = auth.substring(0, colonIdx);
    const password = auth.substring(colonIdx + 1);

    const url = new URL("/api/token/", this.config.GRAMPS_WEB_BASE_URL);
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.config.GRAMPS_WEB_REQUEST_TIMEOUT_MS);

    try {
      const response = await fetch(url.toString(), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      if (!response.ok) {
        const text = await response.text().catch(() => "");
        throw new MCPError(
          MCPErrorCode.AUTH,
          response.status,
          `Login failed (HTTP ${response.status}): ${text || response.statusText}`
        );
      }

      const data = await response.json();
      this.accessToken = data.access_token ?? null;
      this.refreshToken = data.refresh_token ?? null;

      if (!this.accessToken) {
        throw new MCPError(MCPErrorCode.AUTH, 0, "Login response missing access_token");
      }
    } catch (error) {
      clearTimeout(timeoutId);
      if (error instanceof MCPError) throw error;
      throw new MCPError(
        MCPErrorCode.AUTH,
        0,
        `Login failed: ${error instanceof Error ? error.message : String(error)}`,
        error instanceof Error ? error : undefined
      );
    }
  }

  /**
   * Use the refresh token to get a new access token.
   * Returns true on success, false if refresh failed (caller should re-login).
   */
  private async refresh(): Promise<boolean> {
    if (!this.refreshToken) return false;

    const url = new URL("/api/token/refresh/", this.config.GRAMPS_WEB_BASE_URL);
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.config.GRAMPS_WEB_REQUEST_TIMEOUT_MS);

    try {
      const response = await fetch(url.toString(), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${this.refreshToken}`,
        },
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      if (!response.ok) return false;

      const data = await response.json();
      this.accessToken = data.access_token ?? this.accessToken;
      if (data.refresh_token) {
        this.refreshToken = data.refresh_token;
      }
      return true;
    } catch {
      clearTimeout(timeoutId);
      return false;
    }
  }

  /**
   * Get a valid bearer token, logging in or refreshing as needed.
   */
  private async getToken(): Promise<string> {
    // Static token mode — no JWT flow needed
    if (this.config.GRAMPS_WEB_API_TOKEN) {
      return this.config.GRAMPS_WEB_API_TOKEN;
    }

    if (this.accessToken) return this.accessToken;
    await this.login();
    return this.accessToken!;
  }

  /**
   * Make an HTTP request to the Gramps Web API with automatic auth handling.
   */
  async request<T>(
    method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
    endpoint: string,
    data?: any
  ): Promise<T> {
    // Ensure we have a token before the first call
    const token = await this.getToken();
    const result = await this._doRequest<T>(method, endpoint, data, token);

    // If 401 and we're using JWT flow, try refresh then retry once
    if (result.status === 401 && this.config.GRAMPS_WEB_AUTH) {
      const refreshed = await this.refresh();
      if (!refreshed) {
        // Refresh failed — full re-login
        this.accessToken = null;
        this.refreshToken = null;
        await this.login();
      }
      return (await this._doRequest<T>(method, endpoint, data, this.accessToken!)).body;
    }

    return result.body;
  }

  private async _doRequest<T>(
    method: string,
    endpoint: string,
    data: any,
    token: string
  ): Promise<{ status: number; body: T }> {
    const url = new URL(endpoint, this.config.GRAMPS_WEB_BASE_URL);

    const headers: HeadersInit = {
      Accept: "application/json",
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    };

    if (this.config.GRAMPS_WEB_TREE_ID) {
      headers["X-Tree-Id"] = this.config.GRAMPS_WEB_TREE_ID;
    }

    if (!this.config.GRAMPS_WEB_VERIFY_TLS) {
      process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.config.GRAMPS_WEB_REQUEST_TIMEOUT_MS);

    try {
      const response = await fetch(url.toString(), {
        method,
        headers,
        ...(data && { body: JSON.stringify(data) }),
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      // Return raw status for 401 so caller can handle refresh
      if (response.status === 401) {
        return { status: 401, body: undefined as T };
      }

      if (!response.ok) {
        await this.handleHttpError(response);
      }

      const text = await response.text();
      if (!text) return { status: response.status, body: {} as T };

      try {
        return { status: response.status, body: JSON.parse(text) };
      } catch (e) {
        throw new MCPError(MCPErrorCode.SERVER, response.status, "Invalid JSON response from server", e as Error);
      }
    } catch (error) {
      clearTimeout(timeoutId);
      if (error instanceof MCPError) throw error;
      if (error instanceof Error && error.name === "AbortError") {
        throw new MCPError(MCPErrorCode.SERVER, 0, `Request timeout after ${this.config.GRAMPS_WEB_REQUEST_TIMEOUT_MS}ms`, error);
      }
      throw new MCPError(MCPErrorCode.SERVER, 0, `Unexpected error: ${error instanceof Error ? error.message : String(error)}`, error instanceof Error ? error : undefined);
    } finally {
      if (!this.config.GRAMPS_WEB_VERIFY_TLS) {
        delete process.env.NODE_TLS_REJECT_UNAUTHORIZED;
      }
    }
  }

  private async handleHttpError(response: Response): Promise<never> {
    let details: string;
    let errorCode: MCPErrorCode;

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

    switch (response.status) {
      case 400: case 422: errorCode = MCPErrorCode.VALIDATION; break;
      case 401: case 403: errorCode = MCPErrorCode.AUTH; break;
      case 404: errorCode = MCPErrorCode.NOT_FOUND; break;
      default: errorCode = MCPErrorCode.SERVER; break;
    }

    throw new MCPError(errorCode, response.status, details);
  }

  async get<T>(endpoint: string): Promise<T> { return this.request<T>("GET", endpoint); }
  async post<T>(endpoint: string, data?: any): Promise<T> { return this.request<T>("POST", endpoint, data); }
  async put<T>(endpoint: string, data?: any): Promise<T> { return this.request<T>("PUT", endpoint, data); }
  async patch<T>(endpoint: string, data?: any): Promise<T> { return this.request<T>("PATCH", endpoint, data); }
  async delete<T>(endpoint: string): Promise<T> { return this.request<T>("DELETE", endpoint); }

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
