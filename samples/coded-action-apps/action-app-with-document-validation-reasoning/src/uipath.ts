import { UiPath } from '@uipath/uipath-typescript/core';
import { CodedActionApp, type CodedActionAppServiceModel } from '@uipath/coded-action-app';
import { previewService } from './dev/previewService';

// `npm run dev` outside Action Center has no host to answer getTask(), so it serves the sample in src/dev.
// Action Center always adds `basedomain` to the URL.
export const usePreview =
  import.meta.env.DEV && !new URLSearchParams(window.location.search).has('basedomain');

export const sdk = new UiPath();

export const codedActionApp: CodedActionAppServiceModel = usePreview ? previewService : new CodedActionApp();
