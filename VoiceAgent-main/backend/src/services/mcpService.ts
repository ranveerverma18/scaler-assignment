// MCP tool system — Airtel tools removed.
// Reserved for future portfolio-specific tools (e.g. live GitHub stats).

const TOOLS: Record<string, (args: Record<string, unknown>) => Promise<string>> = {};

export const mcpTools = {
  execute: async (toolName: string, args: Record<string, unknown>): Promise<string> => {
    const tool = TOOLS[toolName];
    if (!tool) return `Tool "${toolName}" not found.`;
    try {
      const start = Date.now();
      const result = await tool(args);
      console.log(`[mcp] ${toolName}(${JSON.stringify(args)}) → ${Date.now() - start}ms`);
      return result;
    } catch (e) {
      return `Tool error: ${String(e)}`;
    }
  },
  list: () => Object.keys(TOOLS),
};
