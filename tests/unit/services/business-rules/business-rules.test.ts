import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { BusinessRuleService } from '@/services/business-rules/business-rules';
import {
  BusinessRuleOrderBy,
  BusinessRuleResultErrorCode,
  BusinessRuleSortOrder,
  BusinessRuleUploadChange,
  BusinessRuleValidationIssueCode,
} from '@/models/business-rules/business-rules.types';
import type { BusinessRuleTagInput, BusinessRuleVersion } from '@/models/business-rules/business-rules.types';
import type { BusinessRuleGetResponse } from '@/models/business-rules/business-rules.models';
import { ApiClient } from '@/core/http/api-client';
import { NotFoundError, ServerError, ValidationError } from '@/core/errors';
import { createServiceTestDependencies, createMockApiClient } from '@tests/utils/setup';
import {
  createMockRawEvaluateResponse,
  createMockPartialEvaluationResult,
  createMockValidateResponse,
  createMockRawRule,
  createMockRawRuleVersion,
  createMockRawUploadResponse,
  createMockDownloadApiResponse,
} from '@tests/utils/mocks/business-rules';
import { PaginationHelpers } from '@/utils/pagination/helpers';
import type { BusinessRuleVersionApiResponse } from '@/models/business-rules/business-rules.internal-types';
import { BUSINESS_RULES_TEST_CONSTANTS as C } from '@tests/utils/constants/business-rules';
import { TEST_CONSTANTS } from '@tests/utils/constants/common';
import { BUSINESS_RULES_ENDPOINTS } from '@/utils/constants/endpoints';
import { FOLDER_KEY } from '@/utils/constants/headers';

vi.mock('@/core/http/api-client');

const mocks = vi.hoisted(() => import('@tests/utils/mocks/core'));
vi.mock('@/utils/pagination/helpers', async () => (await mocks).mockPaginationHelpers);

const INPUT = { creditScore: 720, annualIncome: 60000 };
const TAGS: BusinessRuleTagInput[] = [{ name: C.TAG_NAME, value: C.TAG_VALUE }];

/** The FormData body of the first post() call. */
const postedForm = (post: ReturnType<typeof createMockApiClient>['post']): FormData => post.mock.calls[0][1] as FormData;

describe('BusinessRuleService Unit Tests', () => {
  let service: BusinessRuleService;
  let mockApiClient: ReturnType<typeof createMockApiClient>;

  const createService = (folderKey?: string) => {
    const { instance } = createServiceTestDependencies({ folderKey });
    mockApiClient = createMockApiClient();
    vi.mocked(ApiClient).mockImplementation(function () { return mockApiClient; });
    service = new BusinessRuleService(instance);
  };

  beforeEach(() => {
    vi.mocked(PaginationHelpers.getAll).mockReset();
    createService();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('evaluate', () => {
    it('should POST the rule name, input and options to the evaluate endpoint with the folder key header', async () => {
      mockApiClient.post.mockResolvedValue(createMockRawEvaluateResponse());

      await service.evaluate(C.RULE_NAME, INPUT, {
        folderKey: C.FOLDER_KEY,
        version: C.RULE_VERSION,
        decisionNames: [C.DECISION_NAME],
      });

      expect(mockApiClient.post).toHaveBeenCalledWith(
        BUSINESS_RULES_ENDPOINTS.EVALUATE,
        { businessRuleName: C.RULE_NAME, input: INPUT, version: C.RULE_VERSION, decisionNames: [C.DECISION_NAME] },
        expect.objectContaining({ headers: { [FOLDER_KEY]: C.FOLDER_KEY } })
      );
    });

    it('should return the evaluation without the response metadata', async () => {
      mockApiClient.post.mockResolvedValue(createMockRawEvaluateResponse());

      const result = await service.evaluate(C.RULE_NAME, INPUT, { folderKey: C.FOLDER_KEY });

      expect(result).toEqual({
        businessRuleName: C.RULE_NAME,
        version: C.RULE_VERSION,
        executionId: C.EXECUTION_ID,
        ruleKey: C.RULE_KEY,
        result: { decisions: [{ decisionName: C.DECISION_NAME, outputs: { [C.DECISION_NAME]: C.DECISION_OUTPUT } }] },
      });
      expect(result).not.toHaveProperty('meta');
    });

    it('should resolve with decision errors on a partial success', async () => {
      mockApiClient.post.mockResolvedValue(createMockRawEvaluateResponse({
        result: createMockPartialEvaluationResult(),
        error: { code: BusinessRuleResultErrorCode.PartialSuccess, message: C.PARTIAL_SUCCESS_MESSAGE },
      }));

      const result = await service.evaluate(C.RULE_NAME, INPUT, { folderKey: C.FOLDER_KEY });

      expect(result.error?.code).toBe(BusinessRuleResultErrorCode.PartialSuccess);
      expect(result.result.decisions[1].error?.code).toBe(BusinessRuleResultErrorCode.DecisionFailed);
      expect(result.result.decisions[1]).not.toHaveProperty('outputs');
    });

    it('should fall back to the configured folder key when none is given', async () => {
      createService(C.CONFIG_FOLDER_KEY);
      mockApiClient.post.mockResolvedValue(createMockRawEvaluateResponse());

      await service.evaluate(C.RULE_NAME, INPUT);

      expect(mockApiClient.post.mock.calls[0][2]?.headers).toEqual({ [FOLDER_KEY]: C.CONFIG_FOLDER_KEY });
    });

    it('should send a padded folder key trimmed', async () => {
      mockApiClient.post.mockResolvedValue(createMockRawEvaluateResponse());

      await service.evaluate(C.RULE_NAME, INPUT, { folderKey: ` ${C.FOLDER_KEY} ` });

      expect(mockApiClient.post.mock.calls[0][2]?.headers).toEqual({ [FOLDER_KEY]: C.FOLDER_KEY });
    });

    it('should reject with ValidationError on a blank folder key even when one is configured', async () => {
      createService(C.CONFIG_FOLDER_KEY);

      await expect(service.evaluate(C.RULE_NAME, INPUT, { folderKey: '   ' })).rejects.toBeInstanceOf(ValidationError);
      expect(mockApiClient.post).not.toHaveBeenCalled();
    });

    it('should reject with ValidationError when no folder key is given or configured', async () => {
      await expect(service.evaluate(C.RULE_NAME, INPUT)).rejects.toBeInstanceOf(ValidationError);
      expect(mockApiClient.post).not.toHaveBeenCalled();
    });

    it('should reject with NotFoundError when the rule does not exist', async () => {
      mockApiClient.post.mockRejectedValue(new NotFoundError({ message: C.ERROR_RULE_NOT_FOUND }));

      await expect(service.evaluate(C.RULE_NAME, INPUT, { folderKey: C.FOLDER_KEY })).rejects.toBeInstanceOf(NotFoundError);
    });
  });

  describe('validate', () => {
    it('should POST the DMN XML to the validate endpoint and return the issues', async () => {
      mockApiClient.post.mockResolvedValue(createMockValidateResponse());

      const result = await service.validate(C.DMN_XML);

      expect(mockApiClient.post).toHaveBeenCalledWith(BUSINESS_RULES_ENDPOINTS.VALIDATE, { dmnXml: C.DMN_XML }, expect.anything());
      expect(result.isValid).toBe(false);
      expect(result.issues[0]).toEqual({
        code: BusinessRuleValidationIssueCode.DmnError,
        message: C.VALIDATION_ISSUE_MESSAGE,
        elementId: C.VALIDATION_ELEMENT_ID,
      });
    });

    it('should not send a folder header', async () => {
      createService(C.CONFIG_FOLDER_KEY);
      mockApiClient.post.mockResolvedValue(createMockValidateResponse({ isValid: true, issues: [] }));

      await service.validate(C.DMN_XML);

      expect(mockApiClient.post.mock.calls[0][2]?.headers?.[FOLDER_KEY]).toBeUndefined();
    });

    it('should reject with ValidationError when the server rejects the request', async () => {
      mockApiClient.post.mockRejectedValue(new ValidationError({ message: TEST_CONSTANTS.ERROR_MESSAGE }));

      await expect(service.validate(C.DMN_XML)).rejects.toBeInstanceOf(ValidationError);
    });
  });

  describe('upload', () => {
    const file = new Blob([C.UIRULE_CONTENT]);

    it('should POST the archive as the file part with the name, description and failIfExists params', async () => {
      mockApiClient.post.mockResolvedValue(createMockRawUploadResponse());

      await service.upload(C.RULE_NAME, file, { folderKey: C.FOLDER_KEY, description: C.RULE_DESCRIPTION, failIfExists: true });

      const [path, , spec] = mockApiClient.post.mock.calls[0];
      expect(path).toBe(BUSINESS_RULES_ENDPOINTS.RULE.COLLECTION);
      expect(spec).toEqual(expect.objectContaining({
        params: { name: C.RULE_NAME, description: C.RULE_DESCRIPTION, failIfExists: true },
        headers: { [FOLDER_KEY]: C.FOLDER_KEY },
      }));
      const part = postedForm(mockApiClient.post).get('file') as File;
      expect(part.name).toBe(`${C.RULE_NAME}.uirule`);
      expect(await part.text()).toBe(C.UIRULE_CONTENT);
    });

    it('should rename the time fields on the rule and its default version', async () => {
      mockApiClient.post.mockResolvedValue(createMockRawUploadResponse());

      const rule = await service.upload(C.RULE_NAME, file, { folderKey: C.FOLDER_KEY });

      expect(rule.change).toBe(BusinessRuleUploadChange.Created);
      expect(rule.createdTime).toBe(C.CREATED_TIME);
      expect(rule.lastModifiedTime).toBe(C.MODIFIED_TIME);
      expect(rule.defaultVersion.createdTime).toBe(C.CREATED_TIME);
      expect(rule).not.toHaveProperty('creationTime');
      expect(rule).not.toHaveProperty('lastModificationTime');
      expect(rule.defaultVersion).not.toHaveProperty('creationTime');
      expect(rule).not.toHaveProperty('existingVersion');
    });

    it('should return the transformed existing version when nothing changed', async () => {
      mockApiClient.post.mockResolvedValue(createMockRawUploadResponse({
        change: BusinessRuleUploadChange.ExistingVersion,
        existingVersion: createMockRawRuleVersion(),
      }));

      const rule = await service.upload(C.RULE_NAME, file, { folderKey: C.FOLDER_KEY });

      expect(rule.change).toBe(BusinessRuleUploadChange.ExistingVersion);
      expect(rule.existingVersion?.createdTime).toBe(C.CREATED_TIME);
      expect(rule.existingVersion).not.toHaveProperty('creationTime');
    });

    it('should reject with ValidationError when no folder key is given or configured', async () => {
      await expect(service.upload(C.RULE_NAME, file)).rejects.toBeInstanceOf(ValidationError);
      expect(mockApiClient.post).not.toHaveBeenCalled();
    });

    it('should reject with ValidationError on a blank name without calling the API', async () => {
      await expect(service.upload(' ', file, { folderKey: C.FOLDER_KEY })).rejects.toBeInstanceOf(ValidationError);
      expect(mockApiClient.post).not.toHaveBeenCalled();
    });

    it('should send a padded name trimmed', async () => {
      mockApiClient.post.mockResolvedValue(createMockRawUploadResponse());

      await service.upload(` ${C.RULE_NAME} `, file, { folderKey: C.FOLDER_KEY });

      expect(mockApiClient.post.mock.calls[0][2]?.params).toEqual(expect.objectContaining({ name: C.RULE_NAME }));
    });

    it('should reject when the server rejects the upload', async () => {
      mockApiClient.post.mockRejectedValue(new ValidationError({ message: C.ERROR_RULE_NAME_CONFLICT }));

      await expect(service.upload(C.RULE_NAME, file, { folderKey: C.FOLDER_KEY })).rejects.toBeInstanceOf(ValidationError);
    });
  });

  describe('uploadFromDmn', () => {
    it('should POST the model as an XML dmnXml part to the from-dmn endpoint', async () => {
      mockApiClient.post.mockResolvedValue(createMockRawUploadResponse());

      await service.uploadFromDmn(C.RULE_NAME, C.DMN_XML, { folderKey: C.FOLDER_KEY, description: C.RULE_DESCRIPTION });

      const [path, , spec] = mockApiClient.post.mock.calls[0];
      expect(path).toBe(BUSINESS_RULES_ENDPOINTS.RULE.UPLOAD_FROM_DMN);
      expect(spec).toEqual(expect.objectContaining({
        params: { name: C.RULE_NAME, description: C.RULE_DESCRIPTION, failIfExists: undefined },
        headers: { [FOLDER_KEY]: C.FOLDER_KEY },
      }));
      const part = postedForm(mockApiClient.post).get('dmnXml') as File;
      expect(part.type).toBe('application/xml');
      expect(await part.text()).toBe(C.DMN_XML);
    });

    it('should return the transformed rule with what the upload did', async () => {
      mockApiClient.post.mockResolvedValue(createMockRawUploadResponse({
        change: BusinessRuleUploadChange.NewVersion,
        defaultVersion: createMockRawRuleVersion({ version: C.NEXT_RULE_VERSION }),
      }));

      const rule = await service.uploadFromDmn(C.RULE_NAME, C.DMN_XML, { folderKey: C.FOLDER_KEY });

      expect(rule.change).toBe(BusinessRuleUploadChange.NewVersion);
      expect(rule.defaultVersion.version).toBe(C.NEXT_RULE_VERSION);
      expect(rule.createdTime).toBe(C.CREATED_TIME);
      expect(rule).not.toHaveProperty('creationTime');
    });

    it('should fall back to the configured folder key when none is given', async () => {
      createService(C.CONFIG_FOLDER_KEY);
      mockApiClient.post.mockResolvedValue(createMockRawUploadResponse());

      await service.uploadFromDmn(C.RULE_NAME, C.DMN_XML);

      expect(mockApiClient.post.mock.calls[0][2]?.headers).toEqual({ [FOLDER_KEY]: C.CONFIG_FOLDER_KEY });
    });

    it('should reject with ValidationError on a blank name without calling the API', async () => {
      await expect(service.uploadFromDmn('', C.DMN_XML, { folderKey: C.FOLDER_KEY })).rejects.toBeInstanceOf(ValidationError);
      expect(mockApiClient.post).not.toHaveBeenCalled();
    });

    it('should reject when the server rejects the model', async () => {
      mockApiClient.post.mockRejectedValue(new ValidationError({ message: C.ERROR_INVALID_DMN }));

      await expect(service.uploadFromDmn(C.RULE_NAME, C.DMN_XML, { folderKey: C.FOLDER_KEY })).rejects.toBeInstanceOf(ValidationError);
    });
  });

  describe('updateById', () => {
    it('should PUT the given name and description without reading the rule first', async () => {
      mockApiClient.put.mockResolvedValue(createMockRawRule());

      await service.updateById(C.RULE_KEY, {
        folderKey: C.FOLDER_KEY,
        name: C.UPDATED_RULE_NAME,
        description: C.UPDATED_DESCRIPTION,
        tags: TAGS,
      });

      expect(mockApiClient.get).not.toHaveBeenCalled();
      expect(mockApiClient.put).toHaveBeenCalledWith(
        BUSINESS_RULES_ENDPOINTS.RULE.BY_KEY(C.RULE_KEY),
        { name: C.UPDATED_RULE_NAME, description: C.UPDATED_DESCRIPTION, tags: TAGS },
        expect.objectContaining({ headers: { [FOLDER_KEY]: C.FOLDER_KEY } })
      );
    });

    it('should keep the current name when only the description changes', async () => {
      mockApiClient.get.mockResolvedValue(createMockRawRule());
      mockApiClient.put.mockResolvedValue(createMockRawRule({ description: C.UPDATED_DESCRIPTION }));

      await service.updateById(C.RULE_KEY, { folderKey: C.FOLDER_KEY, description: C.UPDATED_DESCRIPTION });

      expect(mockApiClient.get).toHaveBeenCalledWith(
        BUSINESS_RULES_ENDPOINTS.RULE.BY_KEY(C.RULE_KEY),
        expect.objectContaining({ headers: { [FOLDER_KEY]: C.FOLDER_KEY } })
      );
      expect(mockApiClient.put.mock.calls[0][1]).toEqual({ name: C.RULE_NAME, description: C.UPDATED_DESCRIPTION, tags: undefined });
    });

    it('should keep the current description when only the name changes', async () => {
      mockApiClient.get.mockResolvedValue(createMockRawRule());
      mockApiClient.put.mockResolvedValue(createMockRawRule({ name: C.UPDATED_RULE_NAME }));

      await service.updateById(C.RULE_KEY, { folderKey: C.FOLDER_KEY, name: C.UPDATED_RULE_NAME });

      expect(mockApiClient.put.mock.calls[0][1]).toEqual({ name: C.UPDATED_RULE_NAME, description: C.RULE_DESCRIPTION, tags: undefined });
    });

    it('should send an empty description to clear it', async () => {
      mockApiClient.put.mockResolvedValue(createMockRawRule({ description: null }));

      await service.updateById(C.RULE_KEY, { folderKey: C.FOLDER_KEY, name: C.RULE_NAME, description: '' });

      expect(mockApiClient.get).not.toHaveBeenCalled();
      expect(mockApiClient.put.mock.calls[0][1]).toEqual({ name: C.RULE_NAME, description: '', tags: undefined });
    });

    it('should return the updated rule with renamed time fields', async () => {
      mockApiClient.put.mockResolvedValue(createMockRawRule({ name: C.UPDATED_RULE_NAME }));

      const rule = await service.updateById(C.RULE_KEY, { folderKey: C.FOLDER_KEY, name: C.UPDATED_RULE_NAME, description: C.RULE_DESCRIPTION });

      expect(rule.name).toBe(C.UPDATED_RULE_NAME);
      expect(rule.lastModifiedTime).toBe(C.MODIFIED_TIME);
      expect(rule.defaultVersion.createdTime).toBe(C.CREATED_TIME);
      expect(rule).not.toHaveProperty('lastModificationTime');
    });

    it('should encode the rule key in the path', async () => {
      mockApiClient.put.mockResolvedValue(createMockRawRule());

      await service.updateById(C.RULE_KEY_WITH_SLASH, { folderKey: C.FOLDER_KEY, name: C.RULE_NAME, description: C.RULE_DESCRIPTION });

      expect(mockApiClient.put.mock.calls[0][0]).toBe(C.RULE_KEY_WITH_SLASH_PATH);
    });

    it('should reject with NotFoundError and not PUT when the rule does not exist', async () => {
      mockApiClient.get.mockRejectedValue(new NotFoundError({ message: C.ERROR_RULE_NOT_FOUND }));

      await expect(service.updateById(C.RULE_KEY, { folderKey: C.FOLDER_KEY, description: C.UPDATED_DESCRIPTION }))
        .rejects.toBeInstanceOf(NotFoundError);
      expect(mockApiClient.put).not.toHaveBeenCalled();
    });

    it('should reject with ValidationError on a blank rule key without calling the API', async () => {
      await expect(service.updateById(' ', { folderKey: C.FOLDER_KEY, name: C.RULE_NAME })).rejects.toBeInstanceOf(ValidationError);
      expect(mockApiClient.get).not.toHaveBeenCalled();
      expect(mockApiClient.put).not.toHaveBeenCalled();
    });

    it('should reject with ValidationError when no folder key is given or configured', async () => {
      await expect(service.updateById(C.RULE_KEY, { name: C.RULE_NAME })).rejects.toBeInstanceOf(ValidationError);
      expect(mockApiClient.get).not.toHaveBeenCalled();
      expect(mockApiClient.put).not.toHaveBeenCalled();
    });
  });

  describe('deleteById', () => {
    it('should DELETE the rule with the folder key header', async () => {
      mockApiClient.delete.mockResolvedValue(undefined);

      const result = await service.deleteById(C.RULE_KEY, { folderKey: C.FOLDER_KEY });

      expect(result).toBeUndefined();
      expect(mockApiClient.delete).toHaveBeenCalledWith(
        BUSINESS_RULES_ENDPOINTS.RULE.BY_KEY(C.RULE_KEY),
        expect.objectContaining({ headers: { [FOLDER_KEY]: C.FOLDER_KEY } })
      );
    });

    it('should reject with NotFoundError when the rule does not exist', async () => {
      mockApiClient.delete.mockRejectedValue(new NotFoundError({ message: C.ERROR_RULE_NOT_FOUND }));

      await expect(service.deleteById(C.RULE_KEY, { folderKey: C.FOLDER_KEY })).rejects.toBeInstanceOf(NotFoundError);
    });

    it('should reject with ValidationError on a blank rule key without calling the API', async () => {
      await expect(service.deleteById('', { folderKey: C.FOLDER_KEY })).rejects.toBeInstanceOf(ValidationError);
      expect(mockApiClient.delete).not.toHaveBeenCalled();
    });

    it('should reject with ValidationError on a blank folder key', async () => {
      await expect(service.deleteById(C.RULE_KEY, { folderKey: ' ' })).rejects.toBeInstanceOf(ValidationError);
      expect(mockApiClient.delete).not.toHaveBeenCalled();
    });
  });

  describe('getAll', () => {
    it('should page the folder\'s rules with top/skip and the folder key header', async () => {
      vi.mocked(PaginationHelpers.getAll).mockResolvedValue({ items: [], totalCount: 0 });
      const options = {
        folderKey: C.FOLDER_KEY,
        search: C.SEARCH,
        orderBy: BusinessRuleOrderBy.CreatedTime,
        order: BusinessRuleSortOrder.Descending,
        label: C.LABEL,
        property: C.PROPERTY,
        pageSize: C.PAGE_SIZE,
      };

      await service.getAll(options);

      const [config, passedOptions] = vi.mocked(PaginationHelpers.getAll).mock.calls[0];
      expect(config.getEndpoint()).toBe(BUSINESS_RULES_ENDPOINTS.RULE.COLLECTION);
      expect(config.headers).toEqual({ [FOLDER_KEY]: C.FOLDER_KEY });
      expect(config.excludeFromPrefix).toEqual(['search', 'orderBy', 'order', 'label', 'property']);
      expect(config.pagination).toEqual(expect.objectContaining({
        itemsField: 'items',
        totalCountField: 'totalCount',
        paginationParams: expect.objectContaining({ pageSizeParam: 'top', offsetParam: 'skip', countParam: undefined }),
      }));
      expect(passedOptions).toEqual({
        search: C.SEARCH, orderBy: options.orderBy, order: options.order, label: C.LABEL, property: C.PROPERTY, pageSize: C.PAGE_SIZE,
      });
    });

    it('should rename the time fields and attach rule methods in its transform', async () => {
      vi.mocked(PaginationHelpers.getAll).mockResolvedValue({ items: [], totalCount: 0 });

      await service.getAll({ folderKey: C.FOLDER_KEY });

      const config = vi.mocked(PaginationHelpers.getAll).mock.calls[0][0];
      const rule = config.transformFn!(createMockRawRule()) as BusinessRuleGetResponse;
      expect(rule.createdTime).toBe(C.CREATED_TIME);
      expect(rule.lastModifiedTime).toBe(C.MODIFIED_TIME);
      expect(rule.defaultVersion.createdTime).toBe(C.CREATED_TIME);
      expect(rule).not.toHaveProperty('creationTime');
      expect(rule).not.toHaveProperty('lastModificationTime');
      expect(typeof rule.update).toBe('function');
      expect(typeof rule.delete).toBe('function');
    });

    it('should reject with ValidationError when no folder key is given or configured', async () => {
      await expect(service.getAll()).rejects.toBeInstanceOf(ValidationError);
      expect(PaginationHelpers.getAll).not.toHaveBeenCalled();
    });

    it('should reject when the request fails', async () => {
      vi.mocked(PaginationHelpers.getAll).mockRejectedValue(new ServerError({ message: TEST_CONSTANTS.ERROR_MESSAGE }));

      await expect(service.getAll({ folderKey: C.FOLDER_KEY })).rejects.toBeInstanceOf(ServerError);
    });
  });

  describe('getById', () => {
    it('should GET the rule with the folder key header and return it with methods', async () => {
      mockApiClient.get.mockResolvedValue(createMockRawRule());

      const rule = await service.getById(C.RULE_KEY, { folderKey: C.FOLDER_KEY });

      expect(mockApiClient.get).toHaveBeenCalledWith(
        BUSINESS_RULES_ENDPOINTS.RULE.BY_KEY(C.RULE_KEY),
        expect.objectContaining({ headers: { [FOLDER_KEY]: C.FOLDER_KEY } })
      );
      expect(rule.key).toBe(C.RULE_KEY);
      expect(typeof rule.getVersions).toBe('function');
      expect(typeof rule.getDownloadUrl).toBe('function');
    });

    it('should rename the time fields on the rule and its default version', async () => {
      mockApiClient.get.mockResolvedValue(createMockRawRule());

      const rule = await service.getById(C.RULE_KEY, { folderKey: C.FOLDER_KEY });

      expect(rule.createdTime).toBe(C.CREATED_TIME);
      expect(rule.lastModifiedTime).toBe(C.MODIFIED_TIME);
      expect(rule.defaultVersion.createdTime).toBe(C.CREATED_TIME);
      expect(rule).not.toHaveProperty('creationTime');
      expect(rule).not.toHaveProperty('lastModificationTime');
      expect(rule.defaultVersion).not.toHaveProperty('creationTime');
    });

    it('should reject with ValidationError on a blank rule key without calling the API', async () => {
      await expect(service.getById(' ', { folderKey: C.FOLDER_KEY })).rejects.toBeInstanceOf(ValidationError);
      expect(mockApiClient.get).not.toHaveBeenCalled();
    });

    it('should reject with NotFoundError when the rule does not exist', async () => {
      mockApiClient.get.mockRejectedValue(new NotFoundError({ message: C.ERROR_RULE_NOT_FOUND }));

      await expect(service.getById(C.RULE_KEY, { folderKey: C.FOLDER_KEY })).rejects.toBeInstanceOf(NotFoundError);
    });
  });

  describe('getVersions', () => {
    it('should page the rule\'s versions with the folder key header', async () => {
      vi.mocked(PaginationHelpers.getAll).mockResolvedValue({ items: [], totalCount: 0 });

      await service.getVersions(C.RULE_KEY, { folderKey: C.FOLDER_KEY, isDefault: false, pageSize: C.PAGE_SIZE });

      const [config, passedOptions] = vi.mocked(PaginationHelpers.getAll).mock.calls[0];
      expect(config.getEndpoint()).toBe(BUSINESS_RULES_ENDPOINTS.RULE.VERSIONS(C.RULE_KEY));
      expect(config.headers).toEqual({ [FOLDER_KEY]: C.FOLDER_KEY });
      expect(config.excludeFromPrefix).toEqual(['isDefault', 'orderBy', 'order']);
      expect(config.pagination).toEqual(expect.objectContaining({
        paginationParams: expect.objectContaining({ pageSizeParam: 'top', offsetParam: 'skip' }),
      }));
      expect(passedOptions).toEqual({ isDefault: false, pageSize: C.PAGE_SIZE });
    });

    it('should rename creationTime on each version in its transform', async () => {
      vi.mocked(PaginationHelpers.getAll).mockResolvedValue({ items: [], totalCount: 0 });

      await service.getVersions(C.RULE_KEY, { folderKey: C.FOLDER_KEY });

      const config = vi.mocked(PaginationHelpers.getAll).mock.calls[0][0];
      const version = config.transformFn!(createMockRawRuleVersion() satisfies BusinessRuleVersionApiResponse) as BusinessRuleVersion;
      expect(version.createdTime).toBe(C.CREATED_TIME);
      expect(version).not.toHaveProperty('creationTime');
    });

    it('should reject with ValidationError on a blank rule key without calling the API', async () => {
      await expect(service.getVersions('', { folderKey: C.FOLDER_KEY })).rejects.toBeInstanceOf(ValidationError);
      expect(PaginationHelpers.getAll).not.toHaveBeenCalled();
    });

    it('should reject with NotFoundError when the rule does not exist', async () => {
      vi.mocked(PaginationHelpers.getAll).mockRejectedValue(new NotFoundError({ message: C.ERROR_RULE_NOT_FOUND }));

      await expect(service.getVersions(C.RULE_KEY, { folderKey: C.FOLDER_KEY })).rejects.toBeInstanceOf(NotFoundError);
    });
  });

  describe('getDownloadUrl', () => {
    it('should GET the download link for a version and rename expiresAt', async () => {
      mockApiClient.get.mockResolvedValue(createMockDownloadApiResponse());

      const link = await service.getDownloadUrl(C.RULE_KEY, { folderKey: C.FOLDER_KEY, version: C.RULE_VERSION });

      expect(mockApiClient.get).toHaveBeenCalledWith(
        BUSINESS_RULES_ENDPOINTS.RULE.DOWNLOAD(C.RULE_KEY),
        expect.objectContaining({ params: { version: C.RULE_VERSION }, headers: { [FOLDER_KEY]: C.FOLDER_KEY } })
      );
      expect(link.downloadUri).toBe(C.DOWNLOAD_URI);
      expect(link.expiresTime).toBe(C.DOWNLOAD_EXPIRES_TIME);
      expect(link.requiresAuth).toBe(false);
      expect(link).not.toHaveProperty('expiresAt');
    });

    it('should keep a null expiry as null', async () => {
      mockApiClient.get.mockResolvedValue(createMockDownloadApiResponse({ expiresAt: null }));

      const link = await service.getDownloadUrl(C.RULE_KEY, { folderKey: C.FOLDER_KEY });

      expect(link.expiresTime).toBeNull();
    });

    it('should reject with ValidationError on a blank rule key without calling the API', async () => {
      await expect(service.getDownloadUrl(' ', { folderKey: C.FOLDER_KEY })).rejects.toBeInstanceOf(ValidationError);
      expect(mockApiClient.get).not.toHaveBeenCalled();
    });

    it('should reject with NotFoundError when the version does not exist', async () => {
      mockApiClient.get.mockRejectedValue(new NotFoundError({ message: C.ERROR_VERSION_NOT_FOUND }));

      await expect(service.getDownloadUrl(C.RULE_KEY, { folderKey: C.FOLDER_KEY, version: C.RULE_VERSION }))
        .rejects.toBeInstanceOf(NotFoundError);
    });
  });

  describe('getDownloadUrlByName', () => {
    it('should GET the download link with the trimmed name and version as query params', async () => {
      mockApiClient.get.mockResolvedValue(createMockDownloadApiResponse());

      const link = await service.getDownloadUrlByName(` ${C.RULE_NAME} `, { folderKey: C.FOLDER_KEY, version: C.RULE_VERSION });

      expect(mockApiClient.get).toHaveBeenCalledWith(
        BUSINESS_RULES_ENDPOINTS.RULE.DOWNLOAD_BY_NAME,
        expect.objectContaining({ params: { name: C.RULE_NAME, version: C.RULE_VERSION }, headers: { [FOLDER_KEY]: C.FOLDER_KEY } })
      );
      expect(link.expiresTime).toBe(C.DOWNLOAD_EXPIRES_TIME);
      expect(link).not.toHaveProperty('expiresAt');
    });

    it('should reject with ValidationError on a blank name without calling the API', async () => {
      await expect(service.getDownloadUrlByName('', { folderKey: C.FOLDER_KEY })).rejects.toBeInstanceOf(ValidationError);
      expect(mockApiClient.get).not.toHaveBeenCalled();
    });

    it('should reject with NotFoundError when no rule has the name', async () => {
      mockApiClient.get.mockRejectedValue(new NotFoundError({ message: C.ERROR_RULE_NOT_FOUND }));

      await expect(service.getDownloadUrlByName(C.RULE_NAME, { folderKey: C.FOLDER_KEY })).rejects.toBeInstanceOf(NotFoundError);
    });
  });

  describe('methods on returned rules', () => {
    it('should attach rule methods to upload and update responses', async () => {
      mockApiClient.post.mockResolvedValue(createMockRawUploadResponse());
      mockApiClient.put.mockResolvedValue(createMockRawRule());

      const uploaded = await service.uploadFromDmn(C.RULE_NAME, C.DMN_XML, { folderKey: C.FOLDER_KEY });
      const updated = await service.updateById(C.RULE_KEY, { folderKey: C.FOLDER_KEY, name: C.RULE_NAME, description: C.RULE_DESCRIPTION });

      expect(typeof uploaded.delete).toBe('function');
      expect(typeof updated.getVersions).toBe('function');
    });
  });
});
