import { BaseOptions } from "../common/types";
import type { BucketGetUriResponse } from "./buckets.types";

/**
 * Attachment response from the API
 */
export interface AttachmentResponse {
  /**
   * UUID of the attachment
   */
  id: string;
  
  /**
   * Name of the attachment
   */
  name: string;

  /**
   * Optional job key to link the attachment to a job when creating it.
   */
  jobKey?: string;

  /**
   * Optional category for the attachment when linking to a job.
   */
  attachmentCategory?: string;

  /**
   * When the attachment was last modified
   */
  lastModifiedTime?: string;

  /**
   * User ID who last modified the attachment
   */
  lastModifierUserId?: number;

  /**
   * When the attachment was created
   */
  createdTime?: string;

  /**
   * User ID who created the attachment
   */
  creatorUserId?: number;

  blobFileAccess: BucketGetUriResponse;
}

/**
 * A job attachment as delivered to an automation's input by the platform.
 *
 * Declare a field of this type in a coded function's input contract to get a file
 * picker in Studio Web and Orchestrator. Carries metadata only — fetch the content
 * with `attachments.downloadById()`.
 *
 * Field names mirror the platform's `job-attachment` schema verbatim: the value is
 * injected into the input untransformed, and tooling matches attachment inputs on
 * these names, so they must not change.
 */
export interface JobAttachmentSchema {
  /**
   * UUID of the attachment
   */
  ID: string;

  /**
   * Name of the attachment file, including its extension
   */
  FullName: string;

  /**
   * MIME type of the attachment content
   */
  MimeType: string;

  /**
   * Additional metadata associated with the attachment
   */
  Metadata?: Record<string, string>;
}

/**
 * Options for getting an attachment by ID
 */
export interface AttachmentGetByIdOptions extends BaseOptions {};

/**
 * Attachment returned when a new attachment is created.
 *
 * The upload URI is deliberately not exposed — the SDK uploads the content
 * before returning, so the short-lived write credential serves no further
 * purpose to the caller.
 */
export interface AttachmentCreateResponse extends Omit<AttachmentResponse, 'blobFileAccess'> {};

/**
 * Options for creating an attachment
 */
export interface AttachmentCreateOptions {
  /**
   * Key of a job to link the new attachment to. When set, the attachment is
   * created and linked in a single call — no separate `jobs.linkAttachment()`
   * is needed.
   */
  jobKey?: string;

  /**
   * Label that groups the attachment within the job. Only meaningful together
   * with `jobKey`.
   */
  category?: string;

  /**
   * ID of the folder to create the attachment in. Defaults to the tenant's
   * default folder context when omitted.
   */
  folderId?: number;
}

/**
 * Options for downloading the content of an attachment
 */
export interface AttachmentDownloadByIdOptions {
  /** Largest content the call returns, in bytes. Defaults to 104857600 (100 MiB). */
  maxBytes?: number;
  /** Cancels both requests and the reading of the content. */
  signal?: AbortSignal;
}

/**
 * Downloaded attachment
 */
export interface AttachmentDownloadResponse {
  /** Name of the attachment */
  name: string;
  /** Content of the attachment */
  content: Blob;
}
