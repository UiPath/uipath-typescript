// @ts-check
import { defineFunction } from "@uipath/coded-functions-js-sdk";

export default defineFunction({
  name: "triage",
  description: "Gives a feedback record a reference number.",
  input: {
    type: "object",
    properties: {
      recordId: { type: "string" },
      title: { type: "string" },
      message: { type: "string" },
    },
    required: ["recordId"],
  },
  output: {
    type: "object",
    properties: { reference: { type: "string" } },
    required: ["reference"],
    additionalProperties: false,
  },
  handler: async (input) => ({
    reference: `FB-${input.recordId.replace(/-/g, "").slice(0, 6).toUpperCase()}`,
  }),
});
