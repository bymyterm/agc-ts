import { BaseResource } from './base';
import type { ApiClientAuth } from '../auth/apiClient';
import type { HttpClient } from '../http';
import type { QueryParams } from '../types';
import { AgcApiError } from '../errors';

// ---- Data models (数据模型) ------------------------------------------------

/** A single store review. */
export interface ReviewInfo {
  /** Review text. */
  content?: string;
  /** Review ID. */
  reviewId?: string;
  /** App version the review was left on. */
  appVersion?: string;
  /** Device model. */
  phoneType?: string;
  /** Star rating, 1–5. */
  rating?: number;
  /** Like count. */
  likes?: number;
  /** Reply count. */
  replies?: number;
  /** Review time, epoch milliseconds. */
  dateline?: number;
  /**
   * Audit state: 0 pending risk-control, 1 pending assignment, 2 pending
   * manual review, 3 approved, 4 rejected, 5 auto-approved, 6 auto-rejected.
   */
  auditState?: number;
  /** The developer's reply text, when replied. */
  devReplyContent?: string;
  /** ISO country code. */
  countryCode?: string;
}

/** A rating-only entry (no review text). */
export interface AppRating {
  reviewId?: string;
  appVersion?: string;
  phoneType?: string;
  rating?: number;
  /** Rating time, epoch milliseconds. */
  dateline?: number;
}

/** Rating statistics for one country. */
export interface RatingStat {
  /** ISO country code. */
  countryCode?: string;
  /** Average score. */
  averageScore?: number;
  /** Total rating count. */
  totalRatings?: number;
  oneStarTimes?: number;
  twoStarTimes?: number;
  threeStarTimes?: number;
  fourStarTimes?: number;
  fiveStarTimes?: number;
}

/** A developer reply. */
export interface ReplyInfo {
  /** ISO language. */
  lang?: string;
  appId?: string;
  reviewId?: string;
  devReplyContent?: string;
  /** Reply time, epoch milliseconds. */
  replyTime?: number;
}

// ---- Requests / responses --------------------------------------------------

/** Query for {@link CommentsResource.listReviews} / {@link CommentsResource.listRatings}. */
export interface ListReviewsQuery {
  /** App ID. */
  appId: string;
  /** Start of the window, epoch milliseconds. */
  beginTime: number;
  /** End of the window, epoch milliseconds. The window may span at most 180 days. */
  endTime: number;
  /** ISO country codes, comma-separated; all must belong to one site. */
  countries: string;
  /** Keyword fuzzy-matched against the review text. */
  content?: string;
  /** Star ratings, comma-separated (e.g. `"4,5"`). Default: all. */
  ratings?: string;
  /** App versions, comma-separated (e.g. `"1.0.0,1.0.1"`). Default: all. */
  appVersions?: string;
  /**
   * Reply states, comma-separated: 0 unanswered, 1 answered, 6 user replied
   * to the developer's answer, 3 developer replied to the user's follow-up.
   */
  devReplyStates?: string;
  /** ISO-639-1 languages, comma-separated (e.g. `"zh,en"`). Default: all. */
  langs?: string;
  /** Sort: 0 by time desc (default), 1 by score desc, 2 by score asc. */
  sort?: number;
  /** Page number, default 1. */
  page?: number;
  /** Page size. */
  limit?: number;
}

/** Envelope shared by the Comments API (`rtnCode`, not the Connect `ret`). */
export interface CommentsResponse<T = unknown> {
  rtnCode: number;
  rtnDesc: string;
  data?: T;
  /** 1 when a next page exists. */
  hasNext?: number;
  [key: string]: unknown;
}

/** Response of the single-review detail endpoint. */
export interface ReviewDetailResponse extends CommentsResponse {
  review?: ReviewInfo;
  replyList?: ReplyInfo[];
}

/** Response of the ratings endpoint: per-country stats plus the rating entries. */
export interface RatingsResponse extends CommentsResponse {
  score?: RatingStat[];
  appRatings?: AppRating[];
}

/** Body for {@link CommentsResource.replyToReview}. */
export interface ReplyToReviewBody {
  /** Language of the reply: zh / en / bo / ug. */
  lang: string;
  appId: string;
  /** Review ID. */
  reviewId: string;
  /** Reply text. */
  devReplyContent: string;
  /** ISO country code of the review. */
  countryCode: string;
  /** Set when replying to a user's follow-up reply rather than the review itself. */
  toReplyId?: string;
}

/**
 * Comments API — query store reviews and rating stats, and reply to reviews.
 *
 * Auth notes:
 * - All endpoints accept **API Client** auth only (OAuth2
 *   `client_credentials`): `client_id` rides as its own header next to the
 *   exchanged Bearer token. Service Account JWTs are rejected with
 *   `205524993 client token auth failed`. When no {@link ApiClientAuth} is
 *   configured, requests fall back to the Service Account auth of the shared
 *   HttpClient (and will fail).
 * - Caller role must be the account holder or a team member granted
 *   管理评论 / 查看评论.
 * - Responses use the `{rtnCode, rtnDesc, data}` envelope instead of the
 *   Connect `ret` envelope; a non-zero `rtnCode` throws {@link AgcApiError}.
 */
export class CommentsResource extends BaseResource {
  constructor(http: HttpClient, private readonly apiClientAuth?: ApiClientAuth) {
    super(http);
  }

  /** GET /marketing-api/v2/reviews/manage/dev/reviews — query the review list. */
  listReviews(query: ListReviewsQuery): Promise<CommentsResponse<ReviewInfo[]>> {
    return this.call('GET', '/marketing-api/v2/reviews/manage/dev/reviews', { query: { ...query } });
  }

  /** GET /marketing-api/v2/reviews/manage/dev/ratings — rating stats + rating-only entries. */
  listRatings(query: ListReviewsQuery): Promise<RatingsResponse> {
    return this.call('GET', '/marketing-api/v2/reviews/manage/dev/ratings', { query: { ...query } });
  }

  /** GET /marketing-api/v2/reviews/manage/dev/reviews/{reviewId} — one review's detail. */
  getReview(params: { appId: string; reviewId: string }): Promise<ReviewDetailResponse> {
    return this.call('GET', `/marketing-api/v2/reviews/manage/dev/reviews/${params.reviewId}`, {
      query: { appId: params.appId },
    });
  }

  /** POST /marketing-api/v2/manage/dev/reviews — reply to a review (or to a user's follow-up). */
  replyToReview(body: ReplyToReviewBody): Promise<CommentsResponse> {
    return this.call('POST', '/marketing-api/v2/manage/dev/reviews', { body });
  }

  private async call<T extends CommentsResponse>(
    method: string,
    path: string,
    options: { query?: QueryParams; body?: unknown } = {},
  ): Promise<T> {
    const headers: Record<string, string> = {};
    if (this.apiClientAuth) {
      headers.client_id = this.apiClientAuth.clientId;
      headers.Authorization = `Bearer ${await this.apiClientAuth.getToken()}`;
    }
    // buildQuery skips undefined values, so unset optional query fields are safe.
    const res = await this.http.request<T>(method, path, { ...options, headers });
    assertRtnCode(res, method, path);
    return res;
  }
}

/** Throw an {@link AgcApiError} when the Comments envelope carries a non-zero `rtnCode`. */
export function assertRtnCode(data: CommentsResponse, method: string, path: string): void {
  if (typeof data?.rtnCode === 'number' && data.rtnCode !== 0) {
    throw new AgcApiError(
      `Comments API error ${data.rtnCode}: ${data.rtnDesc ?? 'unknown error'} (${method} ${path})`,
      data.rtnCode,
      method,
      path,
      data,
    );
  }
}
