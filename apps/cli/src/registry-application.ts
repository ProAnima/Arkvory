import type { CliApplication } from './application.js';
import { registerArtifactTools, registerDiscoveryTools } from './mcp/catalog-tools.js';
import { registerDownloadTool } from './mcp/download-tool.js';
import { registerStageTools } from './mcp/stage-tools.js';
import { registerUploadTools } from './mcp/write-tools.js';
import { movesContent, registryCommand, registryCommands } from './registry-commands.js';

/** Registry in arkvoryctl: artifacts, files, packages, stages and trees. */
export const registry: CliApplication = {
  commands: registryCommands,
  movesContent,
  run: registryCommand,
  tools: {
    browse: (server, context, actions) => {
      registerDiscoveryTools(server, context, actions);
      registerArtifactTools(server, context, actions);
    },
    fetch: (server, context, actions) => {
      if (actions.has('content.read')) registerDownloadTool(server, context);
    },
    write: (server, context, actions) => {
      registerUploadTools(server, context, actions);
      registerStageTools(server, context, actions);
    },
  },
};
