import { CodedActionApp, type CodedActionAppServiceModel } from '@uipath/coded-action-app';
import { previewService } from './dev/previewService';

// `npm run dev` opened outside Action Center has no host to answer getTask(), so it serves
// the sample task in src/dev instead. Action Center always adds `basedomain` to the URL.
const usePreview =
  import.meta.env.DEV && !new URLSearchParams(window.location.search).has('basedomain');

const codedActionApps: CodedActionAppServiceModel = usePreview ? previewService : new CodedActionApp();

export default codedActionApps;
