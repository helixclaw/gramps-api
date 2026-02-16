#!/usr/bin/env node

import { GrampsWebMCPServer } from "./server.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

async function main() {
  try {
    const server = new GrampsWebMCPServer();
    const transport = new StdioServerTransport();
    
    // Handle process termination gracefully
    process.on("SIGINT", async () => {
      await server.stop();
      process.exit(0);
    });

    process.on("SIGTERM", async () => {
      await server.stop();
      process.exit(0);
    });

    await server.start(transport);
  } catch (error) {
    console.error("Failed to start CLI server:", error);
    process.exit(1);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch(error => {
    console.error("Unhandled CLI error:", error);
    process.exit(1);
  });
}