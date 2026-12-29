import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { createHash } from 'node:crypto';
import { BaseResource } from './base';
import { AgcHttpError } from '../errors';
import type { AgcResponse } from '../types';

/** Upload target returned by AGC — where and how to PUT the file bytes. */
export interface CommonUrlInfo {
  /** Object id of the file on the file server (used to bind it to the app later). */
  objectId: string;
  /** Absolute upload URL. */
  url: string;
  /** HTTP method to use (typically PUT). */
  method: string;
  /** Headers that must be sent with the upload request. */
  headers?: Record<string, string>;
}

export interface UploadUrlResponse extends AgcResponse {
  urlInfo?: CommonUrlInfo;
}

/**
 * Upload Management API — obtain upload URLs (single or multipart) and push
 * file bytes to the AGC file server.
 *
 * The bytes themselves are uploaded to the pre-signed URL returned by AGC, not
 * to the API base — {@link UploadResource.putToUrl} handles that transfer.
 */
export class UploadResource extends BaseResource {
  /** GET /publish/v2/upload-url/for-obs — get a single-file upload URL. */
  getFileUploadUrl(query: {
    appId: string;
    fileName: string;
    contentLength: number;
    sha256?: string;
    chineseMainlandFlag?: number;
  }): Promise<UploadUrlResponse> {
    return this.http.get<UploadUrlResponse>('/publish/v2/upload-url/for-obs', { query });
  }

  /** POST /publish/v2/upload/multipart/init — initialize a multipart upload. */
  initMultipart(query: {
    appId: string;
    fileName: string;
    contentType?: string;
    /** 1 = full release, 6 = HarmonyOS test. */
    releaseType?: number;
    chineseMainlandFlag?: number;
  }): Promise<AgcResponse> {
    return this.http.post('/publish/v2/upload/multipart/init', { query });
  }

  /** POST /publish/v2/upload/multipart/parts — get upload URLs for individual parts. */
  getMultipartUrls(upload: { objectId: string; nspUploadId: string }, body: Record<string, unknown>): Promise<AgcResponse> {
    return this.http.post('/publish/v2/upload/multipart/parts', { query: { ...upload }, body });
  }

  /** POST /publish/v2/upload/multipart/compose — merge uploaded parts. */
  composeMultipart(upload: { objectId: string; nspUploadId: string }, body: Record<string, unknown>): Promise<AgcResponse> {
    return this.http.post('/publish/v2/upload/multipart/compose', { query: { ...upload }, body });
  }

  /**
   * PUT the given bytes to a pre-signed upload URL (from {@link CommonUrlInfo}).
   * Returns nothing on success; throws {@link AgcHttpError} on a non-2xx status.
   */
  async putToUrl(urlInfo: CommonUrlInfo, data: Buffer | Uint8Array): Promise<void> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/octet-stream',
      ...urlInfo.headers,
    };
    const res = await fetch(urlInfo.url, {
      method: urlInfo.method || 'PUT',
      headers,
      body: data,
    });
    if (!res.ok) {
      throw new AgcHttpError(
        `Upload to file server failed with HTTP ${res.status}`,
        res.status,
        urlInfo.method || 'PUT',
        urlInfo.url,
        await res.text().catch(() => undefined),
      );
    }
  }

  /**
   * Convenience: read a file from disk, request an upload URL, push the bytes,
   * and return the resulting `objectId` (needed to bind the file to an app).
   */
  async uploadFile(params: {
    appId: string;
    filePath: string;
    fileName?: string;
    chineseMainlandFlag?: number;
  }): Promise<{ objectId: string; urlInfo: CommonUrlInfo }> {
    const data = await readFile(params.filePath);
    const fileName = params.fileName ?? basename(params.filePath);
    const sha256 = createHash('sha256').update(data).digest('hex');
    const res = await this.getFileUploadUrl({
      appId: params.appId,
      fileName,
      contentLength: data.length,
      sha256,
      chineseMainlandFlag: params.chineseMainlandFlag,
    });
    const urlInfo = res.urlInfo;
    if (!urlInfo?.url) {
      throw new AgcHttpError('AGC did not return an upload URL', 0, 'GET', '/publish/v2/upload-url/for-obs', res);
    }
    await this.putToUrl(urlInfo, data);
    return { objectId: urlInfo.objectId, urlInfo };
  }
}
