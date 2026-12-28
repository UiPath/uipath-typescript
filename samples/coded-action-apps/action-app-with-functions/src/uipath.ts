import { CodedActionApp } from '@uipath/coded-action-app';
import { UiPath } from '@uipath/uipath-typescript/core';

export const codedActionApp = new CodedActionApp();

// No sign-in needed: inside Action Center the SDK gets its token from the host page.
export const sdk = new UiPath();
