# @uipath/coded-action-app

An SDK enabling coded apps to be the UI for tasks within UiPath Action Center. SDK handles bi-directional communication between the coded app and UiPath Action Center host using window.postMessage events.

## Installation

```bash
npm install @uipath/coded-action-app
```

## Overview

Action Center renders a coded action app within an iframe. `@uipath/coded-action-app` provides service CodedActionAppService which offers below capabilities:

- **Receive** - `getTask()` - On app load, UiPath Action Center provides the task details.
- **Notify** - `setTaskData()` - Notify Action Center when task data changes (e.g. to enable the Save button).
- **Complete** - `completeTask()` - Completes the task when user clicks on submit buttons (e.g. 'Approve' or 'Reject' buttons)
- **Display** - `showMessage()` - Displays toast messages inside Action Center.
- **Task actions** - `saveTask()`, `forwardTask()`, `reassignTask()`, `unassignTask()` - Run Action Center's own Save, Forward, Reassign or Unassign from a button in your app.

## Usage

### Initialise the service

```ts
import { CodedActionAppService } from '@uipath/coded-action-app';

const service = new CodedActionAppService();
```

The class is also exported under the alias `CodedActionApp` for convenience:

```ts
import { CodedActionApp } from '@uipath/coded-action-app';

const service = new CodedActionApp();
```

---

### Get task details from Action Center

Call this once when the app loads. It sends an `AC.init` event to Action Center and waits for the task data to be posted back. (**Recommended**: Do not call it more than once in your app)

```ts
const taskData = await service.getTask();

console.log(taskData.taskId);     // number
console.log(taskData.title);      // string
console.log(taskData.status);     // TaskStatus enum
console.log(taskData.isReadOnly); // boolean
console.log(taskData.data);       // the task's form data
console.log(taskData.folderId);   // number
console.log(taskData.folderName); // string
console.log(taskData.jobKey);     // string | null — GUID key of the job that created the task
console.log(taskData.theme);      // Theme enum — the UI theme Action Center is currently using
```

> **Note:** This call will reject with an error if Action Center does not respond within 3 seconds, or if the parent origin is not trusted.

---

### Hide the header buttons your app replaces

If your app has its own buttons for saving, forwarding, reassigning or unassigning, call `init` with `hideHeaderActions` when the app loads, so Action Center hides its matching header buttons for this task and the user is not offered the same action twice:

```ts
import { TaskAction } from '@uipath/coded-action-app';

service.init({ hideHeaderActions: [TaskAction.Save, TaskAction.Forward] });
```

You can call it before or after `getTask`; each call replaces the previous one. Until it is called, Action Center shows all its header buttons. Only the actions you list may be called from the app: calling `saveTask`, `forwardTask`, `reassignTask` or `unassignTask` for any other action resolves with status `failed`, and the user uses Action Center's header button for it instead.

---

### Notify Action Center of data changes

Call this whenever the user modifies the task form data. Action Center uses this signal to enable its Save button. Make sure to pass the full current task data.

```ts
service.setTaskData({ field: 'updatedValue' });
```

---

### Complete a task

Call this when the user submits the form to mark the task as complete. Provide the action taken (e.g. `"Approve"` or `"Reject"`) and the final data payload. The call returns a `Promise<TaskCompleteResponse>` that resolves once Action Center confirms the completion.

```ts
const result = await service.completeTask('Approve', { approved: true, notes: 'Looks good' });

if (!result.success) {
  console.error(result.errorMessage);
}
```

> **Note:** Only one `completeTask` call may be in flight at a time. Calling it again before the previous call resolves rejects with `"A completeTask call is already in progress"`.

---

### Display a message in Action Center

Show a toast notification inside Action Center using one of the four severity levels.

```ts
import { MessageSeverity } from '@uipath/coded-action-app';

service.showMessage('Validation successful', MessageSeverity.Success);
service.showMessage('Validation failed', MessageSeverity.Error);
service.showMessage('Please review the details', MessageSeverity.Warning);
service.showMessage('User information', MessageSeverity.Info);
```

---

### Save, forward, reassign or unassign a task

These do what Action Center's header toolbar does, for the actions your app listed in `init`'s `hideHeaderActions`; any other action is refused. `saveTask(data)` saves the data you pass, without completing the task. The other three open the same dialog as the toolbar: Forward and Reassign let the user pick the assignee (Forward also asks for a comment), and Unassign asks the user to confirm.

Forward is a save and a reassign in a single operation: the task's data and its new assignee go to Action Center in one request, so the task is never left saved but not reassigned, or the other way round. If the app has sent changes with `setTaskData` that are not saved yet, the Forward dialog warns the user and offers **Save and Forward**, which saves the latest data and forwards, or **Forward**, which forwards without them. You don't need to call `saveTask` before `forwardTask`. Reassign only changes the assignee and never saves. Each call resolves with a `TaskActionResponse` once Action Center has saved, or once the user confirms or cancels. Call `getTask()` first.

```ts
import { TaskActionStatus } from '@uipath/coded-action-app';

const result = await service.forwardTask();   // or reassignTask() / unassignTask() / saveTask(data)

if (result.status === TaskActionStatus.Failed) {
  console.error(result.errorMessage);
}
```

Action Center applies its usual rules and resolves with status `failed` when the action isn't allowed:

| Method | Allowed when the task is pending and… |
|---|---|
| `saveTask(data)` | it is assigned to the current user, is not read-only, and saving is enabled |
| `forwardTask(options?)` | it is assigned to the current user, is not read-only, and forwarding is enabled |
| `reassignTask(options?)` | the current user is a task admin |
| `unassignTask()` | it is assigned to the current user, or the current user is in the admin view |

To suggest who to forward or reassign to, pass a `recipient`: a username or email address. Action Center's dialog opens with its assignee search already run for it. If exactly one user or group in the task's folder matches, it is selected; otherwise the matches are listed and the user picks one. Either way the user confirms, and can choose someone else. A `recipient` longer than 64 characters (after trimming) is ignored, and the dialog opens with an empty search:

```ts
import { TaskActionStatus } from '@uipath/coded-action-app';

const result = await service.reassignTask({ recipient: 'jane.doe@example.com' });   // or forwardTask({ recipient })

if (result.status === TaskActionStatus.Success) {
  console.log(`Reassigned to ${result.assignee?.displayName}`);
}
```

After a successful forward, reassign or unassign, Action Center moves on to the next task, which unloads your app. After a save, the task stays open.

> **Note:** Only one task-action call may be in flight at a time. Calling another before the previous one resolves rejects with `"A save, forward, reassign or unassign call is already in progress"`. On the coded-app debug page these calls are simulated: Action Center opens its dialogs but calls no API, and you can choose to send an error back instead of success.

---

## API Reference

### `CodedActionAppService`

| Method | Description |
|---|---|
| `getTask()` | Returns a `Promise<Task>` with the current task's metadata and form data. |
| `init(options)` | Configures Action Center for the current task. `hideHeaderActions` lists the actions the app has its own buttons for: Action Center hides its header buttons for them, and only those may be called from the app. |
| `setTaskData(data)` | Sends updated data to Action Center to signal that the form has changed. |
| `completeTask(actionTaken, data)` | Marks the task as complete with the given action label and final data. Returns `Promise<TaskCompleteResponse>`. Rejects if a call is already in progress. |
| `showMessage(msg, type)` | Displays a toast message in Action Center with the given severity. |
| `saveTask(data)` | Saves the task's data, as the header Save button does. Returns `Promise<TaskActionResponse>`. |
| `forwardTask(options?)` | Opens Action Center's Forward dialog, which saves the task's data and reassigns it in one operation; `options.recipient` (username or email) starts its assignee search. Returns `Promise<TaskActionResponse>`. |
| `reassignTask(options?)` | Opens Action Center's Reassign dialog; `options.recipient` (username or email) starts its assignee search. Returns `Promise<TaskActionResponse>`. |
| `unassignTask()` | Unassigns the task after Action Center's confirmation. Returns `Promise<TaskActionResponse>`. |

---

### `Task`

```ts
type Task = {
  taskId: number;
  title: string;
  status: TaskStatus;
  isReadOnly: boolean;
  action: string | null;
  data: unknown;
  folderId: number;
  folderName: string;
  jobKey: string | null;
  theme: Theme;
};
```

---

### `TaskStatus`

```ts
enum TaskStatus {
  Unassigned = 'Unassigned',
  Pending    = 'Pending',
  Completed  = 'Completed',
}
```

---

### `Theme`

The UI theme that Action Center is currently using, passed to the coded action app on load via `getTask`. Apply this to your app's styling so it matches the Action Center host.

```ts
enum Theme {
  AutoTheme         = 'autoTheme',
  Light             = 'light',
  Dark              = 'dark',
  LightHighContrast = 'light-hc',
  DarkHighContrast  = 'dark-hc',
}
```

---

### `TaskCompleteResponse`

Returned by `completeTask` when Action Center responds.

```ts
type TaskCompleteResponse = {
  success: boolean;
  errorCode: number | null;        // 0 when the user dismissed the confirmation
  errorMessage: string | null;
};
```

---

### `TaskActionResponse`

Returned by `saveTask`, `forwardTask`, `reassignTask` and `unassignTask`.

```ts
type TaskActionResponse = {
  action: TaskAction;              // 'save' | 'forward' | 'reassign' | 'unassign'
  status: TaskActionStatus;        // 'success' | 'failed' (a dismissed dialog is 'failed'; errorMessage says so)
  errorCode: number | null;
  errorMessage: string | null;
  assignee?: UserLoginInfo;        // set only on a successful forward or reassign
};

// Same as UserLoginInfo in @uipath/uipath-typescript
interface UserLoginInfo {
  name: string;
  surname: string;
  userName: string;
  emailAddress: string;
  displayName: string;
  id: number;
  type: TaskUserType;              // 'User' | 'Robot' | 'DirectoryUser' | 'DirectoryGroup' | 'DirectoryRobot' | 'DirectoryExternalApplication'
}

type ForwardTaskOptions = {
  recipient?: string;              // username or email address to search for in the Forward dialog (max 64 characters)
};

type ReassignTaskOptions = {
  recipient?: string;              // username or email address to search for in the Reassign dialog (max 64 characters)
};
```

---

### `MessageSeverity`

```ts
enum MessageSeverity {
  Info    = 'info',
  Success = 'success',
  Warning = 'warning',
  Error   = 'error',
}
```
