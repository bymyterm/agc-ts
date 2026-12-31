/**
 * @byterm/agc-sdk — AppGallery Connect API client for Node.js (Service Account auth).
 */
export { AgcClient } from './client';
export type { AgcClientOptions } from './client';

export {
  ServiceAccountAuth,
  loadCredentialsFromFile,
  validateCredentials,
} from './auth/serviceAccount';
export type { ServiceAccountCredentials } from './auth/serviceAccount';

export {
  ApiClientAuth,
  loadApiClientFromFile,
  validateApiClientCredentials,
} from './auth/apiClient';
export type { ApiClientCredentials, ApiClientAuthOptions } from './auth/apiClient';

export { SITE_DOMAINS, resolveBaseUrl } from './config';
export type { AgcSite } from './config';

export { HttpClient, assertRet } from './http';
export type { HttpClientOptions, RequestOptions } from './http';

export { AgcError, AgcCredentialsError, AgcHttpError, AgcApiError } from './errors';

export type { ConnectRet, AgcResponse, QueryParams, QueryValue } from './types';

// Resource classes + their response types
export { PublishingResource, PackageCompileState } from './resources/publishing';
export type {
  AppInfo,
  AppInfoResponse,
  LanguageInfo,
  AppIdListResponse,
  CompileStatusResponse,
  VersionListResponse,
  UpdatePackageResponse,
  WaitForCompileOptions,
  PackageState,
  UpdatePhasedReleaseBody,
  UpdateOnShelfTimeBody,
  ListAgreementsBody,
  Agreement,
  AgreementListResponse,
  AgreementIdResponse,
} from './resources/publishing';

export { ProvisioningResource } from './resources/provisioning';
export type {
  CreateAppIdResponse,
  CertInfo,
  ApplyCertParams,
  ApplyCertResponse,
  ListCertsParams,
  ListCertsResponse,
  ProvisionInfo,
  ApplyProfileParams,
  ApplyProfileResponse,
  ListProfilesParams,
  ListProfilesResponse,
  UpdateProfileDevicesParams,
  UpdateProfileDevicesResponse,
} from './resources/provisioning';

export { TestingResource } from './resources/testing';
export type {
  CreateTestVersionBody,
  CreateTestVersionResponse,
  AddTestPackageBody,
  AddTestPackageResponse,
  TestDeviceMaterial,
  TestAppLanguage,
  TestDeviceTypeInfo,
  TestGroupInfo,
  TestTaskInfo,
  OpenTestInfo,
  VersionExtInfo,
  PackagePermissionIntroVideo,
  VersionVocReq,
  UpdateTestVersionBody,
  StopTestVersionBody,
  PhasedReleaseInfo,
  UpdateEffectiveVersionBody,
  UpdateOpenTestBody,
  DetectReportResponse,
  SimpleGroupInfo,
  InvitationCodeInfo,
  TesterInfo,
  PageInfo,
  CreateTestGroupBody,
  CreateTestGroupResponse,
  UpdateTestGroupBody,
  ListTestGroupsParams,
  ListTestGroupsResponse,
  AddTestMembersBody,
  DeleteTestMembersBody,
  ListTestMembersParams,
  ListTestMembersResponse,
  NotifyTestMembersBody,
  GenerateInvitationCodeBody,
  GenerateInvitationCodeResponse,
  StopInvitationCodeBody,
  GroupInvitationCodeResponse,
  FeedbackFilter,
  ListFeedbackBody,
  FeedbackInfo,
  ListFeedbackResponse,
  FeedbackFiltersResponse,
  DeleteFeedbackBody,
} from './resources/testing';

export { ReportsResource } from './resources/reports';
export type { MetricParams, MetricQuery } from './resources/reports';

export { CommentsResource, assertRtnCode } from './resources/comments';
export type {
  ReviewInfo,
  AppRating,
  RatingStat,
  ReplyInfo,
  ListReviewsQuery,
  CommentsResponse,
  ReviewDetailResponse,
  RatingsResponse,
  ReplyToReviewBody,
} from './resources/comments';

export { UploadResource } from './resources/upload';
export type { CommonUrlInfo, UploadUrlResponse } from './resources/upload';

export { DomainResource } from './resources/domain';
export type { DomainCategory } from './resources/domain';

export { PmsResource, assertPmsError } from './resources/pms';
export type {
  PurchaseType,
  PromotionStrategy,
  ProductGroupInfo,
  ProductGroupLevelInfo,
  ProductLanguageInfo,
  ProductPriceInfo,
  DefaultProductPriceInfo,
  PromotionLanguageInfo,
  PromotionPriceInfo,
  PromotionInfo,
  ProductInfo,
  ProductImportInfo,
  ProductPromotionInfo,
  PmsErrorResult,
  PmsResponse,
  CreateGroupResponse,
  SimpleProductGroupInfo,
  GroupListResponse,
  CountryPriceInfo,
  ProductDetailInfo,
  ProductResponse,
  ProductListResponse,
  ProductImportErrorInfo,
  BatchProductsResponse,
  ProductCheckInfo,
  ProductCheckResponse,
  CreatePromotionResponse,
  PromotionIntroductoryInfo,
  ProductPromotionDetailInfo,
  PromotionResponse,
  ProductPromotions,
  PromotionListResponse,
  PromotionErrorInfo,
  BatchPromotionsResponse,
  AppProductTypesResponse,
} from './resources/pms';
