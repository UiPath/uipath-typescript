import { TaskStatus, Theme } from '@uipath/coded-action-app';
import type { CodedActionAppServiceModel, Task } from '@uipath/coded-action-app';
import sample from './sample-task-data.json';

// Local preview only (`npm run dev` opened outside Action Center): serves sample-task-data.json
// as the task and logs what completeTask would send.
const params = new URLSearchParams(window.location.search);

export const previewService: CodedActionAppServiceModel = {
  setTaskData: () => {},
  showMessage: (msg, type) => console.info(`[${type}] ${msg}`),
  completeTask: async (actionTaken, data) => {
    console.info('completeTask', actionTaken, JSON.stringify(data, null, 2));
    return { success: true, errorCode: null, errorMessage: null };
  },
  getTask: async (): Promise<Task> => ({
    taskId: 1,
    title: 'Preview',
    status: TaskStatus.Pending,
    isReadOnly: params.get('readonly') === '1',
    action: null,
    data: sample,
    folderId: 1,
    folderName: 'Shared',
    theme: params.get('theme') === 'dark' ? Theme.Dark : Theme.Light,
  }),
};
