# Conversational Agent Chat

Package: `@uipath/ui-widgets-conversational-agent-chat`

A React chat interface powered by [UiPath Conversational Agents](../../api/interfaces/ConversationalAgentServiceModel/). Built on UiPath Apollo React chat components, it drops an AI chat experience into your application with streaming, attachments and tool-call visibility.

## Features

- Real-time streaming responses from conversational agents
- File attachment support with drag and drop
- Tool call visualization and tracking
- Conversation history management
- Start new conversations or continue existing ones
- Built on Apollo React chat components
- Written in TypeScript for type safety

## Installation

```
npm install @uipath/ui-widgets-conversational-agent-chat
```

### Peer dependencies

```
npm install react@^19.2.0 react-dom@^19.2.0 @uipath/uipath-typescript@^1.5.5
```

## Usage

Theming

Add either a `light` or `dark` class to your HTML `<body>` element to enable proper theming.

```
import { ConversationalAgentChat } from "@uipath/ui-widgets-conversational-agent-chat";
import "@uipath/ui-widgets-conversational-agent-chat/ConversationalAgentChat.css";
import { UiPath } from "@uipath/uipath-typescript/core";
import { useEffect, useState } from "react";

function App() {
  const [sdk, setSdk] = useState<UiPath | null>(null);

  useEffect(() => {
    const init = async () => {
      const uipath = new UiPath({
        baseUrl: "https://api.uipath.com",
        orgName: "your-org",
        tenantName: "your-tenant",
        clientId: "your-client-id",
        redirectUri: "http://localhost:3000/callback",
        scope:
          "OR.Execution OR.Folders OR.Users OR.Jobs ConversationalAgents Traces.Api",
      });
      await uipath.initialize();
      setSdk(uipath);
    };
    init();
  }, []);

  if (!sdk) return <div>Loading...</div>;

  return <ConversationalAgentChat sdk={sdk} agentId={123} folderId={456} />;
}
```

Scopes for streaming

The `ConversationalAgents` scope is what makes the real-time WebSocket session work; without it the REST calls succeed but the socket connection fails. See [OAuth Scopes](../../oauth-scopes/#conversational-agent) for the authoritative list.

## Props

| Prop                     | Type     | Required | Description                                                                                                                                                                                    |
| ------------------------ | -------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sdk`                    | `UiPath` | Yes      | UiPath SDK instance for API communication                                                                                                                                                      |
| `agentId`                | `number` | No       | The ID of the conversational agent release. Required unless `existingConversationId` is provided                                                                                               |
| `folderId`               | `number` | No       | The folder ID the agent lives in. When omitted, the widget resolves it by listing agents and matching on `agentId` — prefer passing it when known                                              |
| `existingConversationId` | `string` | No       | Load an existing conversation by ID instead of creating a new one on the first message                                                                                                         |
| `externalUserId`         | `string` | No       | External user identifier sent as `x-uipath-external-user-id` (HTTP header / WebSocket query param). Required when authenticating via an app-scoped external app; omit for standard user tokens |

## Agent picker + chat

`ConversationalAgentPickerChat` is a higher-level component that lists every conversational agent reachable by a given SDK instance and opens a chat with the selected one. Use it when you don't know the `agentId` / `folderId` up front and want the user to pick.

```
import { ConversationalAgentPickerChat } from "@uipath/ui-widgets-conversational-agent-chat";
import "@uipath/ui-widgets-conversational-agent-chat/ConversationalAgentChat.css";
import { UiPath } from "@uipath/uipath-typescript/core";
import { useEffect, useState } from "react";

function App() {
  const [sdk, setSdk] = useState<UiPath | null>(null);

  useEffect(() => {
    const init = async () => {
      const uipath = new UiPath({
        baseUrl: "https://api.uipath.com",
        orgName: "your-org",
        tenantName: "your-tenant",
        clientId: "your-client-id",
        redirectUri: "http://localhost:3000/callback",
        scope:
          "OR.Execution OR.Folders OR.Users OR.Jobs ConversationalAgents Traces.Api",
      });
      await uipath.initialize();
      setSdk(uipath);
    };
    init();
  }, []);

  if (!sdk) return <div>Loading...</div>;

  return <ConversationalAgentPickerChat sdk={sdk} />;
}
```

### Props

| Prop              | Type                            | Required | Description                                                           |
| ----------------- | ------------------------------- | -------- | --------------------------------------------------------------------- |
| `sdk`             | `UiPath`                        | Yes      | UiPath SDK instance. Changing it refetches the list and resets the UI |
| `locale`          | `Locale`                        | No       | Passthrough to the inner chat                                         |
| `theme`           | \`"light"                       | "dark"   | "light-hc"                                                            |
| `readOnly`        | `boolean`                       | No       | Passthrough to the inner chat                                         |
| `overrideLabels`  | `OverrideLabels`                | No       | Passthrough to the inner chat                                         |
| `onAgentSelected` | `(agent: AgentSummary) => void` | No       | Fired when the user picks an agent (telemetry, routing, etc.)         |

### Behavior

- Calls `ConversationalAgent(sdk).getAll()` on mount, then renders one row per agent (`name` + `description`).
- Clicking an agent swaps to the chat view with that agent's `id` and `folderId`.
- **Back** clears the selection and returns to the list — no refetch.
- If the user's accessible tenants live behind your own auth or chrome, switch tenants by rebuilding the `UiPath` instance and passing the new one as `sdk`; the picker handles the rest.

## Features in detail

### Streaming responses

Responses stream in real time, so the conversation stays fluid while the agent generates its reply.

### File attachments

Users can attach files to their messages via drag and drop or the file picker.

The `allowedAttachments` prop sets which file types users can attach and the max size in bytes. It replaces the default as a whole, so spread the exported `DEFAULT_ALLOWED_ATTACHMENTS` to extend it:

```
import {
  ConversationalAgentChat,
  DEFAULT_ALLOWED_ATTACHMENTS,
} from "@uipath/ui-widgets-conversational-agent-chat";

const WITH_VIDEO = {
  ...DEFAULT_ALLOWED_ATTACHMENTS,
  types: {
    ...DEFAULT_ALLOWED_ATTACHMENTS.types,
    "video/mp4": [".mp4"],
    "video/quicktime": [".mov"],
  },
  maxSize: 100 * 1024 * 1024,
};

<ConversationalAgentChat
  sdk={sdk}
  agentId={123}
  allowedAttachments={supportsVideo ? WITH_VIDEO : undefined}
/>;
```

The config is read when the chat initializes for an agent or conversation.

### Tool call tracking

When the agent uses tools, the widget displays:

- Tool name and input parameters
- Execution status
- Output results
- Error handling

### Session management

The widget handles conversation creation and persistence, session initialization and maintenance, and multiple conversations via **New Chat**.

## Styling

```
import "@uipath/ui-widgets-conversational-agent-chat/ConversationalAgentChat.css";
```

Both light and dark themes are supported through the UiPath Apollo design system.

## TypeScript

```
import type { ConversationalAgentChatProps } from "@uipath/ui-widgets-conversational-agent-chat";
```
