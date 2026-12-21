# Getting Started

## Prerequisites

- **Node.js** 20.x or higher
- **npm** 8.x or higher (or yarn/pnpm)
- **TypeScript** 4.5+ (for TypeScript projects)


## Install the SDK

=== "npm"

    <!-- termynal -->

    ```bash
    $ npm install @uipath/uipath-typescript

    found 0 vulnerabilities
    ```

=== "yarn"

    <!-- termynal -->

    ```bash
    $ yarn add @uipath/uipath-typescript
    ✨ Done in 1.85s.
    ```

=== "pnpm"

    <!-- termynal -->

    ```bash
    $ pnpm add @uipath/uipath-typescript
    ```

## Project Setup

=== "TypeScript Project"

    <!-- termynal -->

    ```bash
    $ mkdir my-uipath-project && cd my-uipath-project
    $ npm init -y
    Wrote to package.json
    $ npm install typescript @types/node ts-node --save-dev

    added x packages in 1s
    $ npx tsc --init
    Created a new tsconfig.json
    $ npm install @uipath/uipath-typescript

    added x packages in 1s
    ```

=== "JavaScript Project"

    <!-- termynal -->

    ```bash
    $ mkdir my-uipath-project && cd my-uipath-project
    $ npm init -y
    Wrote to package.json
    $ npm install @uipath/uipath-typescript

    added x packages in 1s
    ```




## **Import & Initialize**

Choose `/core` to import individual services or `/services` to access them all on one client.

=== "Modular imports"

    ```typescript
    // Import core SDK and only the services you need
    import { UiPath } from '@uipath/uipath-typescript/core';
    import { Entities } from '@uipath/uipath-typescript/entities';

    // Configure and initialize the SDK
    const sdk = new UiPath({
      baseUrl: 'https://cloud.uipath.com',
      orgName: 'your-org',
      tenantName: 'your-tenant',
      clientId: 'your-client-id',
      redirectUri: 'http://localhost:3000/callback',
      scope: 'OR.Tasks OR.DataService'
    });

    await sdk.initialize();

    // Create service instances
    const entities = new Entities(sdk);

    // Use the services
    const allEntities = await entities.getAll();
    ```

=== "One client with all services"

    Import `UiPath` from `@uipath/uipath-typescript/services` to get a typed
    property for each public service. The property name is the service class
    name with a lowercase first letter. For example, `Connections` becomes
    `sdk.connections` and `MaestroProcesses` becomes `sdk.maestroProcesses`.
    A few names add their product: `Messages` and `Exchanges` become
    `sdk.conversationMessages` and `sdk.conversationExchanges`, `Feedback`
    becomes `sdk.agentFeedback` and `Settings` becomes `sdk.platformSettings`.
    Conversational Agent user settings are at `sdk.conversationalAgent.user`.

    ```typescript
    import { UiPath } from '@uipath/uipath-typescript/services';
    import { CaseInstances } from '@uipath/uipath-typescript/cases';

    // Reads configuration from the environment or the app's meta tags.
    const sdk = new UiPath();
    await sdk.initialize();

    const connections = await sdk.connections.getAll();
    const entities = await sdk.entities.getAll();

    // Custom options apply only to this separate instance.
    const cases = new CaseInstances(sdk, { useCaseAppRoutes: true });
    ```

    Each property creates its service on first access. Later reads on that client
    return the same instance. Each client owns its own services. The import loads
    every service module, and each module bundles its own copy of the SDK core,
    so an app that uses it is over 1 MB minified. Use modular imports when bundle
    size matters.

    In a [coded function](authentication.md#coded-functions), create `new UiPath(ctx)`
    inside the handler and pass that client to helpers. Each invocation then uses
    its own tenant, folder and credentials.

=== "Legacy root import"

    ```typescript
    // Import everything from the main package
    import { UiPath } from '@uipath/uipath-typescript';

    // Configure and initialize the SDK
    const sdk = new UiPath({
      baseUrl: 'https://cloud.uipath.com',
      orgName: 'your-org',
      tenantName: 'your-tenant',
      clientId: 'your-client-id',
      redirectUri: 'http://localhost:3000/callback',
      scope: 'OR.Tasks OR.DataService'
    });

    await sdk.initialize();

    // Access services directly from sdk instance
    const allTasks = await sdk.tasks.getAll();
    const allEntities = await sdk.entities.getAll();
    ```

    The deprecated root import supports a subset of services. Its nested properties, such as `sdk.maestro.processes`, use a different layout from `/services`.

## **Telemetry**

To improve the developer experience, the SDK collects basic usage data about method invocations. Telemetry is enabled by default. For details on UiPath’s privacy practices, see our [privacy policy](https://www.uipath.com/legal/privacy-policy).

### **Disabling telemetry**

=== "Coded apps"

    Set `UIPATH_APPS_TELEMETRY_DISABLED` to `true` in the [deployment's environment variables](coded-apps/ci-cd-github-actions.md#coded-app-inside-solution). For the dev server, add it to `.env.local` (needs `@uipath/coded-apps-dev` 1.0.0 or later).

    ```bash
    UIPATH_APPS_TELEMETRY_DISABLED=true
    ```

=== "Node.js and Deno"

    Set `UIPATH_TELEMETRY_DISABLED` to `true` in the process environment. The [UiPath CLI](https://www.npmjs.com/package/@uipath/cli) reads the same variable. On Deno, allow it with `--allow-env=UIPATH_TELEMETRY_DISABLED`.

    ```bash
    export UIPATH_TELEMETRY_DISABLED=true
    ```

## **Vibe Coding**

The SDK is designed for rapid prototyping and development, making it perfect for vibe coding. Here are three ways to get started:

### **Option 1: AI Agent Skills**

Install the agent skill in your AI agent of choice to build, deploy, and create coded apps:

=== "Install skill"

    <!-- termynal -->

    ```bash
    # install uipath cli 
    $ npm install -g @uipath/cli

    # install all uipath skills
    $ uip skills install
    ```
    This will install all uipath skills including the uipath-coded-apps skill.
    See [UiPath Skills](https://github.com/uipath/skills) and [UiPath CLI](https://github.com/UiPath/cli) for more details.

### **Option 2: AI IDE Integration**

After installing the SDK, supercharge your development with AI IDEs:

1. **Install the SDK**: `npm install @uipath/uipath-typescript`
2. **Drag & Drop**: From your `node_modules/@uipath/uipath-typescript` folder, drag the entire package into your AI IDE
3. **Start Prompting**: Your AI assistant now has full context of the SDK!

**Works with:**
- **GitHub Copilot**
- **Cursor**
- **Claude**
- **Any AI coding assistant**

![Vibe Coding Demo](assets/vibe-coding-demo.gif)

### **Option 3: Copy Documentation for LLMs**

Give your AI assistant complete context by copying our documentation:

=== "Copy Full Documentation"

    **For Maximum Context:**
    
    1. **Download Complete Documentation**: [llms-full-content.txt](/uipath-typescript/llms-full-content.txt)
    
    2. **Copy and Paste**: Copy the entire content and paste it into your AI chat
    
    3. **Start Prompting**: Your AI now has complete SDK knowledge!

=== "Copy Individual Pages"

    **For Specific Features:**
    
    1. **Use the copy button** (📋) on any documentation page
    2. **Paste into your AI chat** 
    3. **Ask specific questions** about that feature