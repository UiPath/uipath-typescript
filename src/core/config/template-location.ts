import { ValidationError } from '@/core/errors';
import { isTemplatePage } from '@/utils/platform';
import { TEMPLATE } from '@/utils/runtime/constants';

/** Template id, per the manifest schema. */
const TEMPLATE_ID_REGEX = /^[a-z][a-z0-9-]*$/;

/**
 * A template page address, split into the parts the SDK reads.
 *
 * @internal
 */
export interface TemplateLocation {
  /** Lowercased host. */
  host: string;
  /** `/` or `/templates/{id}/`. */
  rootPath: string;
  /** Path segment after `/templates/`, or `gallery` at the org root. */
  templateId: string;
}

/**
 * Parses the page address, or returns null when it is not a template page or outside a browser.
 * Throws `ValidationError` on a malformed template id.
 *
 * @internal
 */
export function parseTemplateLocation(): TemplateLocation | null {
  if (!isTemplatePage) return null;

  const host = window.location.host.toLowerCase();
  const { pathname } = window.location;
  if (pathname === '/') {
    return { host, rootPath: '/', templateId: TEMPLATE.GALLERY_ID };
  }

  // isTemplatePage is read at page load, so recheck the path in case the app has moved off it
  const templatesPrefix = `/${TEMPLATE.PATH_SEGMENT}/`;
  if (!pathname.startsWith(templatesPrefix)) return null;

  const templateId = pathname.slice(templatesPrefix.length).split('/')[0];
  if (!TEMPLATE_ID_REGEX.test(templateId)) {
    throw new ValidationError({ message: `Template page path "${pathname}" does not name a valid template.` });
  }
  return { host, rootPath: `${templatesPrefix}${templateId}/`, templateId };
}
