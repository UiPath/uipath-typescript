import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  createBusinessRuleWithMethods,
  type BusinessRuleServiceModel,
} from '@/models/business-rules/business-rules.models';
import { ValidationError } from '@/core/errors';
import { BUSINESS_RULES_TEST_CONSTANTS as C } from '@tests/utils/constants/business-rules';
import { createMockRule } from '@tests/utils/mocks/business-rules';


describe('Business Rule Models', () => {
  let mockService: BusinessRuleServiceModel;

  beforeEach(() => {
    mockService = {
      evaluate: vi.fn(),
      validate: vi.fn(),
      getAll: vi.fn(),
      getById: vi.fn(),
      getVersions: vi.fn(),
      getDownloadUrl: vi.fn(),
      getDownloadUrlByName: vi.fn(),
      upload: vi.fn(),
      uploadFromDmn: vi.fn(),
      updateById: vi.fn(),
      deleteById: vi.fn(),
    };
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('createBusinessRuleWithMethods', () => {
    it('should keep the rule data and add the methods', () => {
      const rule = createBusinessRuleWithMethods(createMockRule(), mockService);

      expect(rule.key).toBe(C.RULE_KEY);
      expect(rule.defaultVersion.version).toBe(C.RULE_VERSION);
      expect(typeof rule.update).toBe('function');
      expect(typeof rule.delete).toBe('function');
      expect(typeof rule.getVersions).toBe('function');
      expect(typeof rule.getDownloadUrl).toBe('function');
    });
  });

  describe('rule.update', () => {
    it('should call service.updateById with the rule key and folder key', async () => {
      const rule = createBusinessRuleWithMethods(createMockRule(), mockService);

      await rule.update({ description: C.UPDATED_DESCRIPTION });

      expect(mockService.updateById).toHaveBeenCalledWith(C.RULE_KEY, { description: C.UPDATED_DESCRIPTION, folderKey: C.FOLDER_KEY });
    });

    it('should throw ValidationError when the rule key is missing', async () => {
      const rule = createBusinessRuleWithMethods(createMockRule({ key: '' }), mockService);

      await expect(rule.update({ name: C.UPDATED_RULE_NAME })).rejects.toBeInstanceOf(ValidationError);
      expect(mockService.updateById).not.toHaveBeenCalled();
    });

    it('should throw ValidationError when the folder key is missing', async () => {
      const rule = createBusinessRuleWithMethods(createMockRule({ folderKey: '' }), mockService);

      await expect(rule.update({ name: C.UPDATED_RULE_NAME })).rejects.toBeInstanceOf(ValidationError);
      expect(mockService.updateById).not.toHaveBeenCalled();
    });
  });

  describe('rule.delete', () => {
    it('should call service.deleteById with the rule key and folder key', async () => {
      const rule = createBusinessRuleWithMethods(createMockRule(), mockService);

      await rule.delete();

      expect(mockService.deleteById).toHaveBeenCalledWith(C.RULE_KEY, { folderKey: C.FOLDER_KEY });
    });

    it('should throw ValidationError when the rule key is missing', async () => {
      const rule = createBusinessRuleWithMethods(createMockRule({ key: '' }), mockService);

      await expect(rule.delete()).rejects.toBeInstanceOf(ValidationError);
      expect(mockService.deleteById).not.toHaveBeenCalled();
    });

    it('should throw ValidationError when the folder key is missing', async () => {
      const rule = createBusinessRuleWithMethods(createMockRule({ folderKey: '' }), mockService);

      await expect(rule.delete()).rejects.toBeInstanceOf(ValidationError);
      expect(mockService.deleteById).not.toHaveBeenCalled();
    });
  });

  describe('rule.getVersions', () => {
    it('should call service.getVersions with the rule key, options and folder key', async () => {
      const rule = createBusinessRuleWithMethods(createMockRule(), mockService);

      await rule.getVersions({ isDefault: false, pageSize: C.PAGE_SIZE });

      expect(mockService.getVersions).toHaveBeenCalledWith(C.RULE_KEY, { isDefault: false, pageSize: C.PAGE_SIZE, folderKey: C.FOLDER_KEY });
    });

    it('should throw ValidationError when the rule key is missing', async () => {
      const rule = createBusinessRuleWithMethods(createMockRule({ key: '' }), mockService);

      await expect(rule.getVersions()).rejects.toBeInstanceOf(ValidationError);
      expect(mockService.getVersions).not.toHaveBeenCalled();
    });

    it('should throw ValidationError when the folder key is missing', async () => {
      const rule = createBusinessRuleWithMethods(createMockRule({ folderKey: '' }), mockService);

      await expect(rule.getVersions()).rejects.toBeInstanceOf(ValidationError);
      expect(mockService.getVersions).not.toHaveBeenCalled();
    });
  });

  describe('rule.getDownloadUrl', () => {
    it('should call service.getDownloadUrl with the rule key, version and folder key', async () => {
      const rule = createBusinessRuleWithMethods(createMockRule(), mockService);

      await rule.getDownloadUrl({ version: C.RULE_VERSION });

      expect(mockService.getDownloadUrl).toHaveBeenCalledWith(C.RULE_KEY, { version: C.RULE_VERSION, folderKey: C.FOLDER_KEY });
    });

    it('should throw ValidationError when the rule key is missing', async () => {
      const rule = createBusinessRuleWithMethods(createMockRule({ key: '' }), mockService);

      await expect(rule.getDownloadUrl()).rejects.toBeInstanceOf(ValidationError);
      expect(mockService.getDownloadUrl).not.toHaveBeenCalled();
    });

    it('should throw ValidationError when the folder key is missing', async () => {
      const rule = createBusinessRuleWithMethods(createMockRule({ folderKey: '' }), mockService);

      await expect(rule.getDownloadUrl()).rejects.toBeInstanceOf(ValidationError);
      expect(mockService.getDownloadUrl).not.toHaveBeenCalled();
    });
  });
});
