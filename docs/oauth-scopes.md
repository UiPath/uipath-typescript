# OAuth Scopes Reference

This page lists the specific OAuth scopes required in external app for each SDK method.

## Agent Traces

| Method | OAuth Scope |
|--------|-------------|
| `getErrorsTimeline()` | `Insights.RealTimeData Insights OR.Folders.Read` |
| `getLatencyTimeline()` | `Insights.RealTimeData Insights OR.Folders.Read` |
| `getUnitConsumption()` | `Insights.RealTimeData Insights OR.Folders.Read` |
| `getSpansByTraceId()` | `Insights.RealTimeData Insights OR.Folders.Read` |
| `getSpansByReference()` | `Insights.RealTimeData Insights OR.Folders.Read` |
| `getGovernanceDecisions()` | `Traces.Api Insights.RealTimeData Insights OR.Folders.Read` |
| `getGovernanceSummary()` | `Traces.Api Insights.RealTimeData Insights OR.Folders.Read` |

## Agents

| Method | OAuth Scope |
|--------|-------------|
| `getAll()` | `Insights.RealTimeData Insights OR.Folders.Read` |
| `getErrors()` | `Insights.RealTimeData Insights OR.Folders.Read` |
| `getErrorsTimeline()` | `Insights.RealTimeData Insights OR.Folders.Read` |
| `getConsumptionTimeline()` | `Insights.RealTimeData Insights OR.Folders.Read` |
| `getLatencyTimeline()` | `Insights.RealTimeData Insights OR.Folders.Read` |
| `getTopErrorCount()` | `Insights.RealTimeData Insights OR.Folders.Read` |
| `getTopConsumption()` | `Insights.RealTimeData Insights OR.Folders.Read` |
| `getIncidentDistribution()` | `Insights.RealTimeData Insights OR.Folders.Read` |
| `getSummary()` | `Insights.RealTimeData Insights OR.Folders.Read` |
| `getUnitConsumptionSummary()` | `Insights.RealTimeData Insights OR.Folders.Read` |

## Assets

| Method | OAuth Scope |
|--------|-------------|
| `getAll()` | `OR.Assets` or `OR.Assets.Read` |
| `getById()` | `OR.Assets` or `OR.Assets.Read` |
| `getByName()` | `OR.Assets` or `OR.Assets.Read` |
| `getByKey()` | `OR.Assets` or `OR.Assets.Read` |
| `updateValue()` | `OR.Assets` or `OR.Assets.Read`, `OR.Assets` or `OR.Assets.Write` |
| `updateValueById()` | `OR.Assets` or `OR.Assets.Read`, `OR.Assets` or `OR.Assets.Write` |

## Attachments

| Method | OAuth Scope |
|--------|-------------|
| `getById()` | `OR.Folders` or `OR.Folders.Read` |
| `create()` | `OR.Folders` or `OR.Folders.Write` |
| `downloadById()` | `OR.Folders` or `OR.Folders.Read` |

## Buckets

| Method | OAuth Scope |
|--------|-------------|
| `getAll()` | `OR.Buckets` or `OR.Buckets.Read` |
| `getById()` | `OR.Buckets` or `OR.Buckets.Read` |
| `getByName()` | `OR.Buckets` or `OR.Buckets.Read` |
| `getFileMetaData()` | `OR.Buckets` or `OR.Buckets.Read` |
| `getReadUri()` | `OR.Buckets` or `OR.Buckets.Read` |
| `uploadFile()` | `OR.Buckets` or `OR.Buckets.Write` |
| `deleteFile()` | `OR.Buckets` or `OR.Buckets.Write` |
| `getFiles()` | `OR.Buckets` or `OR.Buckets.Read` |

## Business Rules

| Method | OAuth Scope |
|--------|-------------|
| `evaluate()` | `BusinessRule.Evaluation` |
| `validate()` | `BusinessRule.Evaluation` or `BusinessRule.Resource.Write` |
| `getAll()` | `BusinessRule.Resource.Read` |
| `getById()` | `BusinessRule.Resource.Read` |
| `getVersions()` | `BusinessRule.Resource.Read` |
| `getDownloadUrl()` | `BusinessRule.Resource.Read` |
| `getDownloadUrlByName()` | `BusinessRule.Resource.Read` |
| `upload()` | `BusinessRule.Resource.Write` |
| `uploadFromDmn()` | `BusinessRule.Resource.Write` |
| `updateById()` | `BusinessRule.Resource.Write`, plus `BusinessRule.Resource.Read` when `name` or `description` is left out |
| `deleteById()` | `BusinessRule.Resource.Write` |

## ChoiceSets

| Method | OAuth Scope |
|--------|-------------|
| `getAll()` | `DataFabric.Schema.Read` |
| `getById()` | `DataFabric.Data.Read` |
| `create()` | `DataFabric.Schema.Write` |
| `updateById()` | `DataFabric.Schema.Write` |
| `deleteById()` | `DataFabric.Schema.Write` |

## Connections

### Connections

| Method | OAuth Scope |
|--------|-------------|
| `getAll()` | `IS.Connections.Read` |
| `getById()` | `IS.Connections.Read` |

### Connectors

| Method | OAuth Scope |
|--------|-------------|
| `getAll()` | `IS.Connectors.Read` |
| `getById()` | `IS.Connectors.Read` |
| `getDefaultConnection()` | `IS.Connections.Read` |
| `getConnections()` | `IS.Connections.Read` |

### Elements

| Method | OAuth Scope |
|--------|-------------|
| `getObjects()` | `IS.Connectors.Read` |
| `getActivities()` | `IS.Connectors.Read` |
| `getObjectMetadata()` | `IS.Connectors.Read` |
| `getEventObjects()` | `IS.Connectors.Read` |
| `getEventObjectMetadata()` | `IS.Connectors.Read` |
| `getInstanceObjects()` | `IS.Connectors.Read` |
| `getInstanceObjectMetadata()` | `IS.Connectors.Read` |
| `getInstanceEventObjects()` | `IS.Connectors.Read` |
| `getInstanceEventObjectMetadata()` | `IS.Connectors.Read` |

### Execution

| Function | OAuth Scope |
|----------|-------------|
| `execute()` | `IS.Connections.Read`, `OR.Folders`, `OR.Users.Read` (plus any third-party scopes required by the underlying connection) |
| `executeActivity()` | `IS.Connections.Read`, `OR.Folders`, `OR.Users.Read` (plus any third-party scopes required by the underlying connection) |
| `executeHttp()` | `IS.Connections.Read`, `OR.Folders`, `OR.Users.Read` (plus any third-party scopes required by the underlying connection) |

## Conversational Agent

To use the full Conversational Agent functionality (discover agents, manage conversations, stream real-time responses via WebSocket sessions, retrieve history, and manage personal connections), your external app needs the following combined scopes:

`OR.Execution` · `OR.Folders` · `OR.Users` · `OR.Jobs` · `ConversationalAgents` · `Traces.Api` · `IS.Connections.Read` · `IS.Connectors.Read`

/// note
The `ConversationalAgents` scope is required for real-time WebSocket sessions (`startSession()`). Without it, REST API calls for agents and conversations will work, but the socket connection will fail.
///

### Agent Memory

| Method | OAuth Scope |
|--------|-------------|
| `getTimeline()` | `Insights.RealTimeData Insights OR.Folders.Read` |
| `getCallsTimeline()` | `Insights.RealTimeData Insights OR.Folders.Read` |
| `getTopSpaces()` | `Insights.RealTimeData Insights OR.Folders.Read` |

### Agents

| Method | OAuth Scope |
|--------|-------------|
| `getAll()` | `OR.Execution` or `OR.Execution.Read` |
| `getById()` | `OR.Execution` or `OR.Execution.Read` |
| `downloadCitationSource()` | NA |

### Connections

| Method | OAuth Scope |
|--------|-------------|
| `getAvailableConnections()` | `OR.Execution` or `OR.Execution.Read`, `IS.Connections.Read`, `IS.Connectors.Read` |

### Conversations

| Method | OAuth Scope |
|--------|-------------|
| `create()` | `OR.Execution`, `OR.Folders`, `OR.Jobs` |
| `getAll()` | `OR.Execution` or `OR.Execution.Read`, `OR.Jobs` or `OR.Jobs.Read` |
| `getById()` | `OR.Execution` or `OR.Execution.Read`, `OR.Jobs` or `OR.Jobs.Read` |
| `updateById()` | `OR.Execution`, `OR.Jobs` |
| `deleteById()` | `OR.Execution`, `OR.Jobs` |
| `startSession()` | `OR.Execution`, `OR.Jobs`, `ConversationalAgents` |
| `uploadAttachment()` | `OR.Execution`, `OR.Jobs` |

### Exchanges

| Method | OAuth Scope |
|--------|-------------|
| `getAll()` | `OR.Execution` or `OR.Execution.Read`, `OR.Jobs` or `OR.Jobs.Read` |
| `getById()` | `OR.Execution` or `OR.Execution.Read`, `OR.Jobs` or `OR.Jobs.Read` |
| `createFeedback()` | `OR.Execution`, `OR.Jobs`, `Traces.Api` |

### Feedback

| Method | OAuth Scope |
|--------|-------------|
| `getAll()` | `Traces.Api` |
| `getById()` | `Traces.Api` |
| `submit()` | `Traces.Api` |
| `updateById()` | `Traces.Api` |
| `deleteById()` | `Traces.Api` |
| `createCategory()` | `Traces.Api` |
| `getCategories()` | `Traces.Api` |
| `deleteCategory()` | `Traces.Api` |

### Messages

| Method | OAuth Scope |
|--------|-------------|
| `getById()` | `OR.Execution` or `OR.Execution.Read`, `OR.Jobs` or `OR.Jobs.Read` |
| `getContentPartById()` | `OR.Execution` or `OR.Execution.Read`, `OR.Jobs` or `OR.Jobs.Read` |

### User Settings

| Method | OAuth Scope |
|--------|-------------|
| `getSettings()` | `OR.Users` or `OR.Users.Read` |
| `updateSettings()` | `OR.Users` |

## Document Understanding

Creating a validation action and polling its result both go through the [Document Understanding API](https://docs.uipath.com/document-understanding/automation-cloud/latest/api-guide/api-overview) (`du_/api/framework/.../validation/*`). Register the `Du.Validation.Api` application scope on the external app.

| Method | OAuth Scope |
|--------|-------------|
| `startExtractionValidation()` | `Du.Validation.Api` |
| `getExtractionValidationResult()` | `Du.Validation.Api` |

## Entities

| Method | OAuth Scope |
|--------|-------------|
| `getAll()` | `DataFabric.Schema.Read` |
| `getById()` | `DataFabric.Schema.Read` |
| `getByName()` | `DataFabric.Data.Read` |
| `getAllRecords()` | `DataFabric.Data.Read` |
| `getRecordsByName()` | `DataFabric.Data.Read` |
| `getRecordById()` / `getRecord()`  | `DataFabric.Data.Read` |
| `getRecordByName()` | `DataFabric.Data.Read` |
| `insertRecordById()` / `insertRecord()` | `DataFabric.Data.Write` |
| `insertRecordsById()` / `insertRecords()` | `DataFabric.Data.Write` |
| `deleteRecordsById()` / `deleteRecords()` | `DataFabric.Data.Write` |
| `deleteRecordById()` / `deleteRecord()` | `DataFabric.Data.Write` |
| `updateRecordById()` / `updateRecord()` | `DataFabric.Data.Write` |
| `updateRecordsById()` / `updateRecords()` | `DataFabric.Data.Write` |
| `upsert()` | `DataFabric.Data.Write`, `DataFabric.Schema.Read` |
| `downloadAttachment()` | `DataFabric.Data.Read` |
| `uploadAttachment()` | `DataFabric.Data.Write` |
| `deleteAttachment()` | `DataFabric.Data.Write` |
| `queryRecordsById()` / `queryRecords()` | `DataFabric.Data.Read` |
| `importRecordsById()` / `importRecords()` | `DataFabric.Data.Write` |
| `create()` | `DataFabric.Schema.Write` |
| `updateById()` / `update()` | `DataFabric.Schema.Write` |
| `deleteById()` / `delete()` | `DataFabric.Schema.Write` |
| `clone()` | `DataFabric.Schema.Read`, `DataFabric.Data.Read`, `DataFabric.Schema.Write`, `DataFabric.Data.Write` |
| `getCloneJob()` | `DataFabric.Schema.Read` |

## Folders

| Method | OAuth Scope |
|--------|-------------|
| `getAll()` | `OR.Folders` or `OR.Folders.Read` |
| `getByKey()` | `OR.Folders` or `OR.Folders.Read` |

## Functions

`getAll()` reads the folder's HTTP triggers, which needs `OR.Jobs.Read`. `invoke()` reads the triggers to find the function and then calls its HTTP endpoint, which also needs `OR.Jobs.Write`, so it needs `OR.Jobs`.

| Method | OAuth Scope |
|--------|-------------|
| `getAll()` | `OR.Jobs.Read` |
| `invoke()` | `OR.Jobs`, `OR.Folders.Read` |

## Governance

| Method | OAuth Scope |
|--------|-------------|
| `getPolicyTraces()` | `Insights.RealTimeData Insights OR.Folders.Read` |
| `getOperationSummary()` | `Insights.RealTimeData Insights OR.Folders.Read` |

## Jobs

| Method | OAuth Scope |
|--------|-------------|
| `getAll()` | `OR.Jobs` or `OR.Jobs.Read` |
| `getById()` | `OR.Jobs` or `OR.Jobs.Read` |
| `getOutput()` | `OR.Jobs` or `OR.Jobs.Read`, `OR.Folders` or `OR.Folders.Read` |
| `stop()` | `OR.Jobs` |
| `resume()` | `OR.Jobs` or `OR.Jobs.Write` |
| `restart()` | `OR.Jobs` |
| `getAttachments()` | `OR.Jobs` or `OR.Jobs.Read` |
| `linkAttachment()` | `OR.Jobs` or `OR.Jobs.Write` |

## Maestro Case Instances

| Method | OAuth Scope |
|--------|-------------|
| `getAll()` | `PIMS OR.Execution.Read` |
| `getById()` | `PIMS OR.Execution.Read` |
| `close()` | `PIMS` |
| `pause()` | `PIMS` |
| `resume()` | `PIMS` |
| `reopen()` | `PIMS` |
| `sendMessage()` | `PIMS` |
| `getExecutionHistory()` | `PIMS` |
| `getVariables()` | `PIMS OR.Execution.Read` |
| `getStages()` | `PIMS OR.Execution.Read` |
| `getActionTasks()` | `OR.Tasks` or `OR.Tasks.Read` |
| `getSlaSummary()` | `Insights.RealTimeData Insights OR.Folders.Read PIMS` |
| `getStagesSlaSummary()` | `Insights.RealTimeData Insights OR.Folders.Read PIMS` |
| `getStagesForCaseApp()` | `PIMS` |
| `getSlaSummaryForCaseApp()` | `PIMS` |
| `getCaseJsonForCaseApp()` | `PIMS` |
| `getIncidentsForCaseApp()` | `PIMS` |
| `getAdhocTasksForCaseApp()` | `PIMS` |
| `triggerAdhocTaskForCaseApp()` | `PIMS` |
| `selectStageForCaseApp()` | `PIMS` |

## Maestro Cases

| Method | OAuth Scope |
|--------|-------------|
| `getAll()` | `PIMS` |
| `getTopRunCount()` | `Insights.RealTimeData Insights OR.Folders.Read` |
| `getTopFaultedCount()` | `Insights.RealTimeData Insights OR.Folders.Read` |
| `getTopElementFailedCount()` | `Insights.RealTimeData Insights OR.Folders.Read` |
| `getInstanceStatusTimeline()` | `Insights.RealTimeData Insights OR.Folders.Read` |
| `getIncidentsTimeline()` | `Insights.RealTimeData Insights OR.Folders.Read` |
| `getTopExecutionDuration()` | `Insights.RealTimeData Insights OR.Folders.Read` |
| `getElementStats()` | `Insights.RealTimeData Insights OR.Folders.Read` |
| `getInstanceStats()` | `Insights.RealTimeData Insights OR.Folders.Read` |

## Maestro Process Instances

| Method | OAuth Scope |
|--------|-------------|
| `getAll()` | `PIMS` |
| `getById()` | `PIMS` |
| `getExecutionHistory()` | `PIMS` `Traces.Api` |
| `getBpmn()` | `OR.Execution.Read` |
| `getVariables()` | `PIMS OR.Execution.Read` |
| `getIncidents()` | `PIMS` |
| `cancel()` | `PIMS` |
| `pause()` | `PIMS` |
| `resume()` | `PIMS` |
| `retry()` | `PIMS` |

## Maestro Processes

| Method | OAuth Scope |
|--------|-------------|
| `getAll()` | `PIMS` |
| `getIncidents()` | `PIMS` |
| `getTopRunCount()` | `Insights.RealTimeData Insights OR.Folders.Read` |
| `getTopFaultedCount()` | `Insights.RealTimeData Insights OR.Folders.Read` |
| `getTopElementFailedCount()` | `Insights.RealTimeData Insights OR.Folders.Read` |
| `getInstanceStatusTimeline()` | `Insights.RealTimeData Insights OR.Folders.Read` |
| `getIncidentsTimeline()` | `Insights.RealTimeData Insights OR.Folders.Read` |
| `getTopExecutionDuration()` | `Insights.RealTimeData Insights OR.Folders.Read` |
| `getElementStats()` | `Insights.RealTimeData Insights OR.Folders.Read` |
| `getInstanceStats()` | `Insights.RealTimeData Insights OR.Folders.Read` |

## Ontologies

| Method | OAuth Scope |
|--------|-------------|
| `getAll()` | `Ontology.Definition.Read OR.Folders.Read` |
| `getById()` | `Ontology.Definition.Read OR.Folders.Read` |
| `getByName()` | `Ontology.Definition.Read OR.Folders.Read` |
| `validateArtifactContent()` | `Ontology.Definition.Read` |

## Orchestrator Users

| Method | OAuth Scope |
|--------|-------------|
| `getAll()` | `OR.Users` or `OR.Users.Read` |

## Platform

### Directory

| Method | OAuth Scope |
|--------|-------------|
| `search()` | `PM.Directory` |
| `getGroupMembership()` | `PM.Directory` |

### Groups

| Method | OAuth Scope |
|--------|-------------|
| `getAll()` | `PM.Group` or `PM.Group.Read` |
| `getById()` | `PM.Group` or `PM.Group.Read` |
| `create()` | `PM.Group` or `PM.Group.Write` |
| `updateById()` | `PM.Group` or `PM.Group.Write` |
| `deleteById()` | `PM.Group` or `PM.Group.Write` |
| `getMembers()` | `PM.Group` or `PM.Group.Read` |

### Roles

Caller's platform roles govern access

| Method | OAuth Scope |
|--------|-------------|
| `getAll()` | None |
| `getById()` | None |
| `create()` | None |
| `updateById()` | None |
| `deleteById()` | None |
| `getAssignments()` | None |
| `updateAssignments()` | None |
| `exportAssignments()` | None |
| `getEffectiveAccess()` | None |
| `getActions()` | None |

### Settings

| Method | OAuth Scope |
|--------|-------------|
| `getUserSettings()` | `PM.Setting` or `PM.Setting.Read` |
| `updateUserSettings()` | `PM.Setting` or `PM.Setting.Write` |

### Users

| Method | OAuth Scope |
|--------|-------------|
| `getAll()` | `PM.User` or `PM.User.Read` |
| `getById()` | `PM.User` or `PM.User.Read` |
| `updateById()` | `PM.User` or `PM.User.Write` |

## Processes

| Method | OAuth Scope |
|--------|-------------|
| `getAll()` | `OR.Execution` or `OR.Execution.Read` |
| `getById()` | `OR.Execution` or `OR.Execution.Read` |
| `getByName()` | `OR.Execution` or `OR.Execution.Read` |
| `start()` | `OR.Jobs` or `OR.Jobs.Write`, `OR.Execution` or `OR.Execution.Read` |

## Queues

| Method | OAuth Scope |
|--------|-------------|
| `getAll()` | `OR.Queues` or `OR.Queues.Read` |
| `getById()` | `OR.Queues` or `OR.Queues.Read` |
| `getByName()` | `OR.Queues` or `OR.Queues.Read` |
| `getByKey()` | `OR.Queues` or `OR.Queues.Read` |
| `getAllItems()` | `OR.Queues` or `OR.Queues.Read` |
| `insertItemByName()` / `insertItem()` | `OR.Queues` or `OR.Queues.Write` |
| `startTransaction()` | `OR.Queues` or `OR.Queues.Write` |
| `completeTransaction()` | `OR.Queues` or `OR.Queues.Write` |

## TaskCatalogs

| Method | OAuth Scope |
|--------|-------------|
| `getAll()` | `OR.Tasks` or `OR.Tasks.Read` |
| `getById()` | `OR.Tasks` or `OR.Tasks.Read` |
| `getByName()` | `OR.Tasks` or `OR.Tasks.Read` |
| `create()` | `OR.Tasks` or `OR.Tasks.Write` |
| `updateById()` | `OR.Tasks` or `OR.Tasks.Write` |
| `updateByName()` | `OR.Tasks` or `OR.Tasks.Write` |

## Tasks

| Method | OAuth Scope |
|--------|-------------|
| `getAll()` | `OR.Tasks` or `OR.Tasks.Read` |
| `getById()` | `OR.Tasks` or `OR.Tasks.Read` |
| `getUsers()` | `OR.Tasks` or `OR.Tasks.Read` |
| `getFormTaskById()` | `OR.Tasks` or `OR.Tasks.Read` |
| `create()` | `OR.Tasks` or `OR.Tasks.Write` |
| `assign()` | `OR.Tasks` or `OR.Tasks.Write` |
| `reassign()` | `OR.Tasks` or `OR.Tasks.Write` |
| `unassign()` | `OR.Tasks` or `OR.Tasks.Write` |
| `complete()` | `OR.Tasks` or `OR.Tasks.Write` |
| `getDataById()` | `OR.Tasks` or `OR.Tasks.Read` |
| `getDataByKey()` | `OR.Tasks` or `OR.Tasks.Read` |
| `getSchemaByKey()` | `OR.Tasks` or `OR.Tasks.Read` |
| `getSchema()` | `OR.Tasks` or `OR.Tasks.Read`. For App tasks, also `Apps` or `Apps.Read` |
| `saveData()` | `OR.Tasks` or `OR.Tasks.Write` |
| `saveTags()` | `OR.Tasks` or `OR.Tasks.Write` |
| `editMetadata()` | `OR.Tasks` or `OR.Tasks.Write` |
| `getComments()` | `OR.Tasks` or `OR.Tasks.Read` |
| `createComment()` | `OR.Tasks` or `OR.Tasks.Write` |

## Traces

| Method | OAuth Scope |
|--------|-------------|
| `getById()` | `Traces.Api` |
| `getSpansByIds()` | `Traces.Api` |

### Decisions

| Method | OAuth Scope |
|--------|-------------|
| `create()` | `Traces.Api` |
| `getById()` | `Traces.Api` |
| `getAll()` | `Traces.Api` |
| `query()` | `Traces.Api` |
