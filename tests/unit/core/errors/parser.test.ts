// ===== IMPORTS =====
import { describe, it, expect } from 'vitest';
import { errorResponseParser } from '../../../../src/core/errors/parser';
import { ERROR_PARSER_TEST_CONSTANTS } from '../../../utils/constants/errors';

// ===== TEST SUITE =====
describe('ErrorResponseParser Unit Tests', () => {
  describe('parse', () => {
    it('should parse an Orchestrator JSON error body', async () => {
      const response = new Response(
        JSON.stringify({
          message: ERROR_PARSER_TEST_CONSTANTS.ORCHESTRATOR_ERROR_MESSAGE,
          errorCode: ERROR_PARSER_TEST_CONSTANTS.ORCHESTRATOR_ERROR_CODE,
          traceId: ERROR_PARSER_TEST_CONSTANTS.ORCHESTRATOR_TRACE_ID,
        }),
        { status: 400, statusText: 'Bad Request', headers: { 'content-type': 'application/json' } }
      );

      const result = await errorResponseParser.parse(response);

      expect(result.message).toBe(ERROR_PARSER_TEST_CONSTANTS.ORCHESTRATOR_ERROR_MESSAGE);
      expect(result.code).toBe('400');
      expect(result.requestId).toBe(ERROR_PARSER_TEST_CONSTANTS.ORCHESTRATOR_TRACE_ID);
    });

    it('should keep a plain { message } body as the message, even with no status text', async () => {
      const response = new Response(JSON.stringify({ message: "This app isn't allowed to upload to the \"Uploads\" bucket." }), {
        status: 403,
        headers: { 'content-type': 'application/json' },
      });

      const result = await errorResponseParser.parse(response);

      expect(result.message).toBe("This app isn't allowed to upload to the \"Uploads\" bucket.");
      expect(result.code).toBe('403');
    });

    it('should preserve a non-JSON error body in responseText', async () => {
      // Blob storage answers with XML, not JSON. Parsing the response directly
      // consumes the body, leaving nothing for the fallback to read — so the
      // provider's own error code would be lost to anyone debugging an upload.
      const response = new Response(ERROR_PARSER_TEST_CONSTANTS.XML_ERROR_BODY, {
        status: 403,
        statusText: ERROR_PARSER_TEST_CONSTANTS.XML_ERROR_STATUS_TEXT,
        headers: { 'content-type': 'application/xml' },
      });

      const result = await errorResponseParser.parse(response);

      expect(result.details.responseText).toBe(ERROR_PARSER_TEST_CONSTANTS.XML_ERROR_BODY);
      expect(result.details.parseError).toBeDefined();
    });

    it('should fall back to statusText as the message for a non-JSON body', async () => {
      const response = new Response(ERROR_PARSER_TEST_CONSTANTS.XML_ERROR_BODY, {
        status: 403,
        statusText: ERROR_PARSER_TEST_CONSTANTS.XML_ERROR_STATUS_TEXT,
        headers: { 'content-type': 'application/xml' },
      });

      const result = await errorResponseParser.parse(response);

      expect(result.message).toBe(ERROR_PARSER_TEST_CONSTANTS.XML_ERROR_STATUS_TEXT);
      expect(result.code).toBe('403');
    });

    it('should parse an Entity (Data Fabric) error body', async () => {
      const response = new Response(
        JSON.stringify({
          error: ERROR_PARSER_TEST_CONSTANTS.ENTITY_ERROR_MESSAGE,
          traceId: ERROR_PARSER_TEST_CONSTANTS.ENTITY_TRACE_ID,
        }),
        { status: 400, headers: { 'content-type': 'application/json' } }
      );

      const result = await errorResponseParser.parse(response);

      expect(result.message).toBe(ERROR_PARSER_TEST_CONSTANTS.ENTITY_ERROR_MESSAGE);
      expect(result.code).toBe('400');
      expect(result.requestId).toBe(ERROR_PARSER_TEST_CONSTANTS.ENTITY_TRACE_ID);
      expect(result.details.error).toBe(ERROR_PARSER_TEST_CONSTANTS.ENTITY_ERROR_MESSAGE);
    });

    it('should parse a PIMS error body and append its validation errors to the message', async () => {
      const response = new Response(
        JSON.stringify({
          type: ERROR_PARSER_TEST_CONSTANTS.PIMS_ERROR_TYPE,
          title: ERROR_PARSER_TEST_CONSTANTS.PIMS_ERROR_TITLE,
          status: ERROR_PARSER_TEST_CONSTANTS.PIMS_ERROR_STATUS,
          errors: ERROR_PARSER_TEST_CONSTANTS.PIMS_FIELD_ERRORS,
          traceId: ERROR_PARSER_TEST_CONSTANTS.PIMS_TRACE_ID,
        }),
        { status: 400, headers: { 'content-type': 'application/json' } }
      );

      const result = await errorResponseParser.parse(response);

      expect(result.message).toBe(
        `${ERROR_PARSER_TEST_CONSTANTS.PIMS_ERROR_TITLE}. Validation errors: ${ERROR_PARSER_TEST_CONSTANTS.PIMS_FIELD_ERRORS_MESSAGE}`
      );
      expect(result.code).toBe('400');
      expect(result.requestId).toBe(ERROR_PARSER_TEST_CONSTANTS.PIMS_TRACE_ID);
      expect(result.details.type).toBe(ERROR_PARSER_TEST_CONSTANTS.PIMS_ERROR_TYPE);
      expect(result.details.errors).toEqual(ERROR_PARSER_TEST_CONSTANTS.PIMS_FIELD_ERRORS);
    });

    it('should use only the title for a PIMS error body without validation errors', async () => {
      const response = new Response(
        JSON.stringify({
          type: ERROR_PARSER_TEST_CONSTANTS.PIMS_ERROR_TYPE,
          title: ERROR_PARSER_TEST_CONSTANTS.PIMS_ERROR_TITLE,
          status: ERROR_PARSER_TEST_CONSTANTS.PIMS_ERROR_STATUS,
        }),
        { status: 400, headers: { 'content-type': 'application/json' } }
      );

      const result = await errorResponseParser.parse(response);

      expect(result.message).toBe(ERROR_PARSER_TEST_CONSTANTS.PIMS_ERROR_TITLE);
    });

    it('should use the detail of a problem+json body as the message and keep its code and trace id', async () => {
      const response = new Response(
        JSON.stringify({
          type: ERROR_PARSER_TEST_CONSTANTS.PROBLEM_TYPE,
          title: ERROR_PARSER_TEST_CONSTANTS.PROBLEM_TITLE,
          status: ERROR_PARSER_TEST_CONSTANTS.PROBLEM_STATUS,
          code: ERROR_PARSER_TEST_CONSTANTS.PROBLEM_CODE,
          detail: ERROR_PARSER_TEST_CONSTANTS.PROBLEM_DETAIL,
          traceId: ERROR_PARSER_TEST_CONSTANTS.PROBLEM_TRACE_ID,
        }),
        { status: 422, headers: { 'content-type': 'application/problem+json' } }
      );

      const result = await errorResponseParser.parse(response);

      expect(result.message).toBe(ERROR_PARSER_TEST_CONSTANTS.PROBLEM_DETAIL);
      expect(result.requestId).toBe(ERROR_PARSER_TEST_CONSTANTS.PROBLEM_TRACE_ID);
      expect(result.details.code).toBe(ERROR_PARSER_TEST_CONSTANTS.PROBLEM_CODE);
      expect(result.details.title).toBe(ERROR_PARSER_TEST_CONSTANTS.PROBLEM_TITLE);
    });

    it('should fall back to the status text for an unrecognised JSON body', async () => {
      const response = new Response(JSON.stringify(ERROR_PARSER_TEST_CONSTANTS.GENERIC_UNKNOWN_BODY), {
        status: 502,
        statusText: ERROR_PARSER_TEST_CONSTANTS.BAD_GATEWAY_STATUS_TEXT,
        headers: { 'content-type': 'application/json' },
      });

      const result = await errorResponseParser.parse(response);

      expect(result.message).toBe(ERROR_PARSER_TEST_CONSTANTS.BAD_GATEWAY_STATUS_TEXT);
      expect(result.code).toBe('502');
      expect(result.details.originalResponse).toEqual(ERROR_PARSER_TEST_CONSTANTS.GENERIC_UNKNOWN_BODY);
    });

    it('should use the generic message when an unrecognised JSON body has no status text', async () => {
      const response = new Response(JSON.stringify(ERROR_PARSER_TEST_CONSTANTS.GENERIC_UNKNOWN_BODY), {
        status: 500,
        headers: { 'content-type': 'application/json' },
      });

      const result = await errorResponseParser.parse(response);

      expect(result.message).toBe(ERROR_PARSER_TEST_CONSTANTS.GENERIC_FALLBACK_MESSAGE);
    });

    it('should treat a JSON null body as an unrecognised format', async () => {
      const response = new Response('null', { status: 500, statusText: ERROR_PARSER_TEST_CONSTANTS.INTERNAL_ERROR_STATUS_TEXT });

      const result = await errorResponseParser.parse(response);

      expect(result.message).toBe(ERROR_PARSER_TEST_CONSTANTS.INTERNAL_ERROR_STATUS_TEXT);
      expect(result.details.originalResponse).toBeNull();
    });

    it('should surface the request id header for a non-JSON error body', async () => {
      const response = new Response(ERROR_PARSER_TEST_CONSTANTS.XML_ERROR_BODY, {
        status: 403,
        headers: { [ERROR_PARSER_TEST_CONSTANTS.REQUEST_ID_HEADER]: ERROR_PARSER_TEST_CONSTANTS.REQUEST_ID },
      });

      const result = await errorResponseParser.parse(response);

      expect(result.requestId).toBe(ERROR_PARSER_TEST_CONSTANTS.REQUEST_ID);
    });

    it('should return an empty responseText when the error body stream fails', async () => {
      const body = new ReadableStream({
        start(controller) {
          controller.error(new Error(ERROR_PARSER_TEST_CONSTANTS.STREAM_FAILURE_MESSAGE));
        },
      });
      const response = new Response(body, { status: 500, statusText: ERROR_PARSER_TEST_CONSTANTS.INTERNAL_ERROR_STATUS_TEXT });

      const result = await errorResponseParser.parse(response);

      expect(result.message).toBe(ERROR_PARSER_TEST_CONSTANTS.INTERNAL_ERROR_STATUS_TEXT);
      expect(result.details.responseText).toBe('');
    });

    it('should handle an empty body', async () => {
      const response = new Response('', { status: 500, statusText: ERROR_PARSER_TEST_CONSTANTS.INTERNAL_ERROR_STATUS_TEXT });

      const result = await errorResponseParser.parse(response);

      expect(result.message).toBe(ERROR_PARSER_TEST_CONSTANTS.INTERNAL_ERROR_STATUS_TEXT);
      expect(result.details.responseText).toBe('');
    });
  });
});
