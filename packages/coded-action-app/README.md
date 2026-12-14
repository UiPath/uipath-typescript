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
- **Task actions** - `saveTask()`, `forwardTask()`, `reassignTask()`, `unassignTask()` - Run Action Center's own Save, Forward, Reassign or Unassign from a button in your app, optionally running a post-action hook before Action Center moves on.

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

If your app has its own buttons for saving, forwarding, reassigning or unassigning, pass `handledActions` so Action Center hides its matching header buttons for this task and the user is not offered the same action twice:

```ts
import { TaskAction } from '@uipath/coded-action-app';

const taskData = await service.getTask({ handledActions: [TaskAction.Save, TaskAction.Forward] });
```

Action Center shows its header buttons as usual until this arrives, and keeps showing any action you don't list. Only the actions you list may be called from the app: calling `saveTask`, `forwardTask`, `reassignTask` or `unassignTask` for any other action resolves with status `failed`, and the user uses Action Center's header button for it instead.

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

After a successful completion Action Center moves on to the next task, which unloads your app. To do follow-up work first, such as recording the decision in your own system, pass a `postActionHook`. As with the task actions below, Action Center keeps the task on screen and locked until the hook resolves or rejects, or for at most 30 seconds. The hook runs after a success or a failure, not after the user cancels:

```ts
await service.completeTask('Approve', { approved: true }, {
  postActionHook: async (response) => {
    if (response.status !== TaskActionStatus.Success) return;
    await fetch('https://my-system.example.com/api/decisions', { method: 'POST', body: JSON.stringify({ approved: true }) });
  },
});
```

> **Note:** Only one `completeTask` call may be in flight at a time. Calling it again before the previous call resolves (including while its `postActionHook` runs) rejects with `"A completeTask call is already in progress"`.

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

### Errors in your app

Once the service is created, it reports your app's uncaught errors, promise rejections nobody caught, and `console.error` calls to Action Center. Action Center lists them in its diagnostic log (in the task's ⋮ menu), and the downloaded log has each one's full message and stack. Your app's console output is unchanged. At most 200 are reported per page load.

---

### Save, forward, reassign or unassign a task

These do what Action Center's header toolbar does, for the actions your app listed in `getTask({ handledActions })`; any other action is refused. `saveTask(data)` saves the data you pass, without completing the task. The other three open the same dialogs as the toolbar, so the user picks the assignee and adds a comment there. Each call resolves with a `TaskActionResponse` once Action Center has saved, or once the user confirms or cancels. Call `getTask()` first.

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
| `forwardTask()` | it is assigned to the current user, is not read-only, and forwarding is enabled |
| `reassignTask()` | the current user is a task admin |
| `unassignTask()` | it is assigned to the current user, or the current user is in the admin view |

After a forward, reassign or unassign, Action Center moves on to the next task, which unloads your app. To do follow-up work first, such as writing the change to your own system, pass a `postActionHook`. Action Center keeps the task on screen and locked until the hook resolves or rejects, or for at most 30 seconds (`POST_ACTION_HOOK_TIMEOUT_MS`). The hook runs after a success or a failure, not after the user cancels; check `response.status` to tell which. After a save, or after any failure, the task stays open, so the hook simply runs with the task locked, for example to save the same data in your own system:

```ts
await service.saveTask(formData, {
  postActionHook: async (response) => {
    if (response.status !== TaskActionStatus.Success) return;
    await fetch('https://my-system.example.com/api/tasks/saved', { method: 'POST', body: JSON.stringify(formData) });
  },
});
```

```ts
const result = await service.forwardTask({
  postActionHook: async (response) => {
    if (response.status !== TaskActionStatus.Success) return; // the forward failed: nothing to record
    await fetch('https://my-system.example.com/api/tasks/forwarded', {
      method: 'POST',
      body: JSON.stringify({ assignee: response.assignee }),
    });
  },
});

if (result.postActionHookError) {
  // The forward went through; only the follow-up failed.
}
```

> **Note:** When the hook runs, Action Center has already done the action (or failed to). A hook that throws or times out does not undo or retry it, so make your own system tolerate a missed or repeated write.
>
> Only one task-action call may be in flight at a time. Calling another before the previous one resolves (including while its `postActionHook` runs) rejects with `"A save, forward, reassign or unassign call is already in progress"`. On the coded-app debug page these calls are simulated: Action Center opens its dialogs but calls no API, and you can choose to send an error back instead of success.

---

## API Reference

### `CodedActionAppService`

| Method | Description |
|---|---|
| `getTask(options?)` | Returns a `Promise<Task>` with the current task's metadata and form data. `options.handledActions` hides Action Center's header buttons for actions the app provides itself. |
| `setTaskData(data)` | Sends updated data to Action Center to signal that the form has changed. |
| `completeTask(actionTaken, data, options?)` | Marks the task as complete with the given action label and final data; `options.postActionHook` runs before Action Center moves on. Returns `Promise<TaskCompleteResponse>`. Rejects if a call is already in progress. |
| `showMessage(msg, type)` | Displays a toast message in Action Center with the given severity. |
| `saveTask(data, options?)` | Saves the task's data, as the header Save button does. Returns `Promise<TaskActionResponse>`. |
| `forwardTask(options?)` | Opens Action Center's Forward dialog. Returns `Promise<TaskActionResponse>`. |
| `reassignTask(options?)` | Opens Action Center's Reassign dialog. Returns `Promise<TaskActionResponse>`. |
| `unassignTask(options?)` | Unassigns the task after Action Center's confirmation. Returns `Promise<TaskActionResponse>`. |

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
  status: TaskActionStatus;        // 'success' | 'cancelled' | 'failed'
  errorCode: number | null;        // 0 when cancelled
  errorMessage: string | null;
  postActionHookError?: unknown;   // set only when the hook ran (success or failure) and threw
};

type TaskCompleteOptions = {
  postActionHook?: (response: TaskCompleteResponse) => Promise<void> | void;
};
```

---

### `TaskActionResponse`

Returned by `saveTask`, `forwardTask`, `reassignTask` and `unassignTask`.

```ts
type TaskActionResponse = {
  action: TaskAction;              // 'save' | 'forward' | 'reassign' | 'unassign'
  status: TaskActionStatus;        // 'success' | 'cancelled' | 'failed'
  errorCode: number | null;
  errorMessage: string | null;
  assignee?: TaskAssignee;         // set only on a successful forward or reassign
  postActionHookError?: unknown;   // set only when the hook ran (success or failure) and threw
};

type TaskAssignee = {
  id: number;
  key: string | null;
  displayName: string;
  emailAddress: string | null;     // usually null for a group
  isGroup: boolean;                // a directory group was picked: the task is offered to everyone in it
};

type TaskActionOptions = {
  postActionHook?: (response: TaskActionResponse) => Promise<void> | void;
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
