import { z } from "zod";
import { readFileSync } from "fs";
import { resolve } from "path";

// Environment variable schema with validation
const configSchema = z.object({
  GRAMPS_WEB_BASE_URL: z.string().url("GRAMPS_WEB_BASE_URL must be a valid URL"),
  GRAMPS_WEB_AUTH: z.string().optional().refine(
    val => !val || val.includes(":"),
    "GRAMPS_WEB_AUTH must be in username:password format"
  ),
  GRAMPS_WEB_API_TOKEN: z.string().optional(),
  GRAMPS_WEB_TREE_ID: z.string().optional(),
  GRAMPS_WEB_REQUEST_TIMEOUT_MS: z.string().optional().transform(val => 
    val ? parseInt(val, 10) : 15000
  ).refine(val => !isNaN(val) && val > 0, "Timeout must be a positive number"),
  GRAMPS_WEB_VERIFY_TLS: z.string().optional().transform(val =>
    val ? val.toLowerCase() !== "false" : true
  ),
  GRAMPS_WEB_READ_ONLY: z.string().optional().transform(val =>
    val ? val.toLowerCase() === "true" : false
  ),
});

export type Config = z.infer<typeof configSchema>;

let _config: Config | null = null;

/**
 * Load .env file if it exists
 */
function loadDotEnv(): void {
  try {
    const envPath = resolve(process.cwd(), '.env');
    const envContent = readFileSync(envPath, 'utf-8');
    
    for (const line of envContent.split('\n')) {
      const trimmedLine = line.trim();
      if (trimmedLine && !trimmedLine.startsWith('#')) {
        const [key, ...valueParts] = trimmedLine.split('=');
        if (key && valueParts.length > 0) {
          const value = valueParts.join('=').replace(/^["']|["']$/g, '');
          process.env[key.trim()] = value;
        }
      }
    }
  } catch (error) {
    // .env file doesn't exist or can't be read, that's fine
  }
}

/**
 * Load and validate configuration from environment variables
 */
export function loadConfig(): Config {
  if (_config) {
    return _config;
  }

  // Load .env file first
  loadDotEnv();

  try {
    _config = configSchema.parse(process.env);
    return _config;
  } catch (error) {
    if (error instanceof z.ZodError) {
      const issues = error.issues.map(issue => 
        `${issue.path.join('.')}: ${issue.message}`
      ).join('\n  ');
      throw new Error(`Configuration validation failed:\n  ${issues}`);
    }
    throw error;
  }
}

/**
 * Get current config, loading if not already loaded
 */
export function getConfig(): Config {
  return _config || loadConfig();
}