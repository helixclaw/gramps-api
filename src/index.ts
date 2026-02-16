#!/usr/bin/env node

import { GrampsWebMCPServer } from "./server.js";

async function main() {
  console.error("Starting Gramps Web MCP Server...");
  
  try {
    const server = new GrampsWebMCPServer();
    
    // Handle process termination gracefully
    process.on("SIGINT", async () => {
      console.error("Received SIGINT, shutting down gracefully...");
      await server.stop();
      process.exit(0);
    });

    process.on("SIGTERM", async () => {
      console.error("Received SIGTERM, shutting down gracefully...");
      await server.stop();
      process.exit(0);
    });

    await server.start();
    console.error("Gramps Web MCP Server started successfully");
  } catch (error) {
    console.error("Failed to start server:", error);
    process.exit(1);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch(error => {
    console.error("Unhandled error:", error);
    process.exit(1);
  });
}