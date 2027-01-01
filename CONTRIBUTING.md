## TypeScript development

Use the Node.js version in `.node-version` for development. Run these commands from the repository root.

| Command | Purpose |
| --- | --- |
| `npm ci` | Install all workspaces from one lockfile |
| `npm run typecheck` | Check types and dependency boundaries |
| `npm test` | Run dependency checks against examples and run unit tests |
| `npm run build` | Build the viewer |
| `npm run build-storybook` | Build the component catalog |

The SDK uses neither DOM nor Node.js APIs. The viewer and agent can import the SDK.
The MCP server, agent and launcher run on Node.js 24 or later. `sh tools/bake-plugin.sh build/plugin` bundles them with their dependencies.
Emscripten uses Python internally when rebuilding the native export module.

## Submitting Pull Requests

When you are sending a pull request, please sign the [CLA](https://cla-assistant.io/kakao/prevue)(Contributor Licensing Agreement) for Individual.  
If you need a Contributor Licensing Agreement for Corporate, please [contact us](mailto:oss@kakaocorp.com).
