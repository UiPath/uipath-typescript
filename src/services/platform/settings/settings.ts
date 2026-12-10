/**
 * PlatformSettingService — reads and writes a user's platform settings.
 */

import { readyMadeService } from '@/services/ready-made-service';
import { track } from '../../../core/telemetry';
import { ValidationError } from '../../../core/errors';
import type { IUiPath } from '../../../core/types';
import { SDKInternalsRegistry } from '../../../core/internals';
import type { OrganizationIdResolver } from '../../../core/organization/organization-id-resolver';
import { BaseService } from '../../base';

import type {
  PlatformSetting,
  PlatformSettingKey,
  PlatformSettingUpsert,
} from '../../../models/platform/settings.types';
import type { RawPlatformSetting } from '../../../models/platform/settings.internal-types';
import type { PlatformSettingServiceModel } from '../../../models/platform/settings.models';
import { PlatformSettingMap } from '../../../models/platform/settings.constants';

import { PLATFORM_SETTING_ENDPOINTS } from '../../../utils/constants/endpoints';
import { transformData } from '../../../utils/transform';

/**
 * Service for reading and writing UiPath platform settings.
 *
 * Every operation is user-scoped — `userId` is always sent, so reads and writes act on that
 * user's own value for a key. Both operations are bulk:
 * {@link PlatformSettingService.getUserSettings} fetches many keys in one request, and
 * {@link PlatformSettingService.updateUserSettings} upserts many keys in one request.
 *
 * Requires the `PM.Setting` scope (or `PM.Setting.Read` / `PM.Setting.Write` for
 * read-only / write-only access).
 */
export class PlatformSettingService extends BaseService implements PlatformSettingServiceModel {
  readonly #organizationIdResolver: OrganizationIdResolver;

  /**
   * Creates an instance of the Settings service.
   *
   * @param instance - UiPath SDK instance providing authentication and configuration
   */
  constructor(instance: IUiPath) {
    super(instance);
    // Identity scopes settings by organization GUID, not by the org name in the URL;
    // resolved once per SDK instance and shared
    this.#organizationIdResolver = SDKInternalsRegistry.getOrganizationIdResolver(instance);
  }

  @track('PlatformSettings.GetUserSettings')
  async getUserSettings(
    keys: PlatformSettingKey[],
    userId: string
  ): Promise<PlatformSetting[]> {
    if (!keys?.length) {
      throw new ValidationError({ message: 'keys must contain at least one setting key' });
    }
    if (!userId) {
      throw new ValidationError({ message: 'userId is required for getUserSettings' });
    }

    const organizationId = await this.#organizationIdResolver.resolve();
    // Scope travels in the query string on reads, but in the body on writes
    const params: Record<string, string | PlatformSettingKey[]> = {
      key: keys,
      userId,
      partitionGlobalId: organizationId,
    };

    const response = await this.get<RawPlatformSetting[]>(
      PLATFORM_SETTING_ENDPOINTS.SETTINGS,
      { params }
    );
    return transformData(response.data, PlatformSettingMap) as unknown as PlatformSetting[];
  }

  @track('PlatformSettings.UpdateUserSettings')
  async updateUserSettings(
    settings: PlatformSettingUpsert[],
    userId: string
  ): Promise<PlatformSetting[]> {
    if (!settings?.length) {
      throw new ValidationError({ message: 'settings must contain at least one setting to update' });
    }
    if (!userId) {
      throw new ValidationError({ message: 'userId is required for updateUserSettings' });
    }

    const organizationId = await this.#organizationIdResolver.resolve();

    const response = await this.put<RawPlatformSetting[]>(PLATFORM_SETTING_ENDPOINTS.SETTINGS, {
      settings,
      partitionGlobalId: organizationId,
      userId,
    });
    return transformData(response.data, PlatformSettingMap) as unknown as PlatformSetting[];
  }
}

/**
 * Ready-made Settings service. In a UiPath coded function, each call acts for the invocation
 * that makes it; elsewhere, it uses the configuration that `new UiPath()` loads.
 */
export const settings = /*#__PURE__*/ readyMadeService(PlatformSettingService);
