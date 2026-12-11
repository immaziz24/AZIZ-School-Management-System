# Four-plan commercial management: data and function reference

Generated 2026-12-11 04:55 UTC from the real code by `node scripts\phase10-handover.mjs`. It lists every database path and every Cloud Function found in the code. Write rules for new collections: **Cloud Functions only** (no browser rule), because the Firestore rules file is close to its size limit.

## Main database paths ranked by how many paths each root has

- **platformConfig**: `platformConfig/`, `platformConfig/addonPrices`, `platformConfig/backupPolicy`, `platformConfig/cancelSettings`, `platformConfig/commercialTerms`, `platformConfig/email`, `platformConfig/entitlementMode`, `platformConfig/fairUse`, `platformConfig/featureApprovals`, `platformConfig/featureDraft`, `platformConfig/institutionPlans`, `platformConfig/marketplace` and 13 more
- **platformJobs**: `platformJobs`, `platformJobs/backup-`, `platformJobs/billing-`, `platformJobs/cost`, `platformJobs/emailTest`, `platformJobs/expenses-`, `platformJobs/failedLogins`, `platformJobs/followups`, `platformJobs/followupsRun`, `platformJobs/health`, `platformJobs/notify`, `platformJobs/ping` and 4 more
- **config**: `config`, `config/financeCategories`, `config/insightSettings`, `config/logo`, `config/onboarding`, `config/receiptSettings`, `config/studio`, `config/studioCutout`, `config/studioLogo`, `config/studioPhoto`, `config/summaryMeta`
- **platformExpenses**: `platformExpenses`, `platformExpenses/`, `platformExpenses/RX_`
- **schools**: `schools`, `schools/`
- **platformAdmins**: `platformAdmins`, `platformAdmins/`
- **supportTickets**: `supportTickets`, `supportTickets/`
- **onboardingDrafts**: `onboardingDrafts`, `onboardingDrafts/`
- **plans**: `plans`, `plans/`
- **platformAudit**: `platformAudit`, `platformAudit/`
- **institutions**: `institutions`, `institutions/`
- **memberships**: `memberships`, `memberships/`
- **students**: `students`, `students/`
- **audit**: `audit`, `audit/`
- **payments**: `payments`, `payments/`
- **teacherProfiles**: `teacherProfiles`, `teacherProfiles/`
- **teacherInvites**: `teacherInvites`, `teacherInvites/`
- **platformStaff**: `platformStaff`, `platformStaff/`
- **platformBillingNotes**: `platformBillingNotes`, `platformBillingNotes/`
- **platformPeriods**: `platformPeriods`, `platformPeriods/`
- **platformCoupons**: `platformCoupons`, `platformCoupons/`
- **platformRecurring**: `platformRecurring`, `platformRecurring/`
- **platformBankLines**: `platformBankLines`, `platformBankLines/`
- **platformLeads**: `platformLeads`, `platformLeads/`
- **platformTargets**: `platformTargets`, `platformTargets/`
- **platformQuotes**: `platformQuotes`, `platformQuotes/`
- **platformActivity**: `platformActivity`, `platformActivity/`
- **domainMap**: `domainMap`, `domainMap/`
- **themeHistory**: `themeHistory`, `themeHistory/`
- **platformMessages**: `platformMessages`, `platformMessages/`
- **storageRequests**: `storageRequests`, `storageRequests/`
- **platformHolds**: `platformHolds`, `platformHolds/`
- **platformDrills**: `platformDrills`, `platformDrills/`
- **platformExports**: `platformExports`, `platformExports/`
- **platformReviews**: `platformReviews`, `platformReviews/`
- **platformReleases**: `platformReleases`, `platformReleases/`
- **platformUsage**: `platformUsage`, `platformUsage/`
- **platformTemplates**: `platformTemplates`, `platformTemplates/`
- **platformScheduled**: `platformScheduled`, `platformScheduled/`
- **platformPartners**: `platformPartners`, `platformPartners/`
- **platformCampaigns**: `platformCampaigns`, `platformCampaigns/`
- **platformAttribution**: `platformAttribution`, `platformAttribution/`
- **platformRewards**: `platformRewards`, `platformRewards/`
- **platformCompat**: `platformCompat`, `platformCompat/`
- **platformTenantMeta**: `platformTenantMeta`, `platformTenantMeta/`
- **platformSecurityAlerts**: `platformSecurityAlerts`, `platformSecurityAlerts/`
- **platformPrivacyRequests**: `platformPrivacyRequests`, `platformPrivacyRequests/`
- **invites**: `invites`, `invites/`
- **identityMemberships**: `identityMemberships`, `identityMemberships/`
- **platformEntitlementStats**: `platformEntitlementStats`, `platformEntitlementStats/`
- **platformAlerts**: `platformAlerts`, `platformAlerts/`
- **benchmarkMetrics**: `benchmarkMetrics`, `benchmarkMetrics/`
- **platformGlobalStats**: `platformGlobalStats/_owners`, `platformGlobalStats/_table`
- **platformRevealRate**: `platformRevealRate`, `platformRevealRate/`
- **platformGroups**: `platformGroups`, `platformGroups/`
- **platformExec**: `platformExec/layout`, `platformExec/targets`
- **platformExecReports**: `platformExecReports`, `platformExecReports/`
- **platformNps**: `platformNps`, `platformNps/`
- **platformTestimonials**: `platformTestimonials`, `platformTestimonials/`
- **platformCommPrefs**: `platformCommPrefs`, `platformCommPrefs/`
- **platformMsgCosts**: `platformMsgCosts`, `platformMsgCosts/`
- **platformCommLog**: `platformCommLog`, `platformCommLog/`
- **platformFeedback**: `platformFeedback`, `platformFeedback/`
- **platformRequests**: `platformRequests`, `platformRequests/`
- **platformVotes**: `platformVotes`, `platformVotes/`
- **platformReportFiles**: `platformReportFiles`, `platformReportFiles/`
- **platformSupportGrants**: `platformSupportGrants`, `platformSupportGrants/`
- **platformAutomationQueue**: `platformAutomationQueue`, `platformAutomationQueue/`
- **platformSignalReviews**: `platformSignalReviews`, `platformSignalReviews/`
- **platformTriageReviews**: `platformTriageReviews`, `platformTriageReviews/`
- **auidRegistry**: `auidRegistry`, `auidRegistry/`
- **platformCancellations**: `platformCancellations`, `platformCancellations/`
- **teacherEmploymentEvents**: `teacherEmploymentEvents`, `teacherEmploymentEvents/`
- **teacherSeparations**: `teacherSeparations`, `teacherSeparations/`
- **separationDisputes**: `separationDisputes`, `separationDisputes/`
- **platformGstHistory**: `platformGstHistory`, `platformGstHistory/`
- **teacherInviteAudit**: `teacherInviteAudit`, `teacherInviteAudit/`
- **teacherPortfolioConsent**: `teacherPortfolioConsent`, `teacherPortfolioConsent/`
- **passportShares**: `passportShares`, `passportShares/`
- **employmentCertRequests**: `employmentCertRequests`, `employmentCertRequests/`
- **teacherLimitExceptions**: `teacherLimitExceptions`, `teacherLimitExceptions/`
- **duplicateCases**: `duplicateCases`, `duplicateCases/`
- **setupProjects**: `setupProjects`, `setupProjects/`
- **platformRefunds**: `platformRefunds`, `platformRefunds/`
- **FR-**: `FR-`
- **x**: `x`
- **schoolReservations**: `schoolReservations/`
- **subdomainReservations**: `subdomainReservations/`
- **provisioningJobs**: `provisioningJobs/`
- **emailOutbox**: `emailOutbox/`
- **emailCodes**: `emailCodes/`
- **feeCharges**: `feeCharges/`
- **batches**: `batches/`
- **receiptVerify**: `receiptVerify/`
- **receipts**: `receipts/`
- **receiptAssets**: `receiptAssets/`
- **attendance**: `attendance/`
- **salaryDues**: `salaryDues/`
- **teachers**: `teachers/`
- **salaryPayments**: `salaryPayments/`
- **salaryReceipts**: `salaryReceipts/`
- **expenseTemplates**: `expenseTemplates/`
- **expenses**: `expenses/RX-`
- **refunds**: `refunds/`
- **insightStates**: `insightStates/`
- **analyticsSummaries**: `analyticsSummaries/`
- **teacherPhotos**: `teacherPhotos/`
- **subjects**: `subjects/`
- **sessions**: `sessions/`
- **exams**: `exams/`
- **marks**: `marks/`
- **notices**: `notices/`
- **featureCatalogue**: `featureCatalogue`
- **platformDomainChecks**: `platformDomainChecks/`
- **platformStorage**: `platformStorage/`
- **errorReports**: `errorReports`
- **platformPartnerCodes**: `platformPartnerCodes/`
- **platformCompatSeen**: `platformCompatSeen/`
- **platformGrants**: `platformGrants/`
- **entitlements**: `entitlements`
- **entitlementHistory**: `entitlementHistory`
- **v**: `v`
- **teacherCalendarSettings**: `teacherCalendarSettings/`
- **platformAlertCounters**: `platformAlertCounters/`
- **serverState**: `serverState/domainSalt`
- **platformGrowth**: `platformGrowth/settings`
- **teacherDevices**: `teacherDevices/`
- **auidOwners**: `auidOwners/`
- **platformReactivations**: `platformReactivations/`
- **teacherMembershipLocks**: `teacherMembershipLocks/`
- **teacherAccess**: `teacherAccess/`
- **teacherAlerts**: `teacherAlerts/`
- **teacherSeparationLocks**: `teacherSeparationLocks/`
- **disputeLocks**: `disputeLocks/`
- **migrationRuns**: `migrationRuns/`
- **planHistory**: `planHistory/`
- **teacherInviteLocks**: `teacherInviteLocks/`
- **teacherSeatLocks**: `teacherSeatLocks/`
- **teacherContacts**: `teacherContacts/`
- **teacherMobileCodes**: `teacherMobileCodes/`
- **lookupStats**: `lookupStats/`
- **lookupAlerts**: `lookupAlerts/`
- **teacherLookups**: `teacherLookups/`

## Documents added for the four-plan work

| Path | What it holds | Written by |
|---|---|---|
| platformConfig/entitlementMode | access guard mode: off, shadow (Watch only) or enforce | Super Admin screen "Access control" |
| platformConfig/trialSettings | published free-trial lengths, version, history | "Trial, custom plans, approvals" |
| platformConfig/featureApprovals | dependency-list approval and per-feature ready marks | same screen |
| platformConfig/gst (published copy) | GST settings: on/off, rate, GSTIN, state | "GST and tax settings" |
| plans/{planId} | the four plans and custom plans (custom: `custom: true`, `basedOn`) | plan tools |
| schools/{id}/billing/main | school plan, status, monthly price, special-price flag | billing callables |
| schools/{id}/billing/price | agreed price per plan and cycle (protects existing agreements) | price tools |
| schools/{id}/invoices/{id} | invoices; `gst` object, `amountBeforeTax`, `refunded`, `refundHold` | billing callables and `invoiceGstStamp` |
| platformRefunds, platformCancellations, platformReactivations | refunds, cancellations, reactivations | refunds screen callables |
| platformAlerts, platformAlertCounters, platformEntitlementStats | access-guard alerts and daily counts | access guard |
| platformAudit | audit trail of Super Admin actions (before and after values) | every sensitive callable |

## Cloud Functions found (536)

| Name | Type |
|---|---|
| acceptSchoolConsent | callable |
| acceptTeacherInvite | callable |
| activateSchool | callable |
| activityPrune | scheduled |
| adminAccessReviewRecord | callable |
| adminAccessReviewReport | callable |
| adminAccountMoneyReport | callable |
| adminAccountStatement | callable |
| adminActivityReport | callable |
| adminAddonApply | callable |
| adminAddonEnd | callable |
| adminAddonGet | callable |
| adminAddonList | callable |
| adminAddonPrices | callable |
| adminAddonQuote | callable |
| adminAutomation | callable |
| adminAutomationSet | callable |
| adminBackupHealth | callable |
| adminBankImport | callable |
| adminBankList | callable |
| adminBankMatch | callable |
| adminBankRelease | callable |
| adminBillingNoteCreate | callable |
| adminBillingNoteList | callable |
| adminBillingScheduleOverview | callable |
| adminBillingScheduleSet | callable |
| adminBulkStatus | callable |
| adminCampaignList | callable |
| adminCampaignSave | callable |
| adminCancelDateSet | callable |
| adminCancelList | callable |
| adminCancelSettingsGet | callable |
| adminCancelSettingsSave | callable |
| adminCoachingGrowth | callable |
| adminCommercialTermsGet | callable |
| adminCommercialTermsSave | callable |
| adminConfigCheck | callable |
| adminConsentList | callable |
| adminCostAttribution | callable |
| adminCostAttributionSet | callable |
| adminCouponApply | callable |
| adminCouponList | callable |
| adminCouponSave | callable |
| adminCustomPlanList | callable |
| adminCustomPlanSave | callable |
| adminDashboardSummary | callable |
| adminDirectoryList | callable |
| adminDisputeList | callable |
| adminDisputeResolve | callable |
| adminDomainCheck | callable |
| adminDomainOverview | callable |
| adminDrillRecord | callable |
| adminDuplicateScan | callable |
| adminEmailCheck | callable |
| adminEntitlementAlertClose | callable |
| adminEntitlementAlerts | callable |
| adminEntitlementMode | callable |
| adminEntitlementReport | callable |
| adminEntitlementsPublish | callable |
| adminExecutive | callable |
| adminExecutiveAsk | callable |
| adminExecutiveSet | callable |
| adminExecutiveSimulate | callable |
| adminExpenseList | callable |
| adminExpenseSave | callable |
| adminExpenseVoid | callable |
| adminExplorerList | callable |
| adminExportClose | callable |
| adminExportDecide | callable |
| adminExportList | callable |
| adminExportRequest | callable |
| adminFairUse | callable |
| adminFeatureApply | callable |
| adminFeatureApprovalsGet | callable |
| adminFeatureApprovalsSave | callable |
| adminFeatureDraftGet | callable |
| adminFeatureDraftSave | callable |
| adminFeatureDrift | callable |
| adminFeatureExplain | callable |
| adminFeatureHistory | callable |
| adminFeaturePreview | callable |
| adminFeatureUsage | callable |
| adminFeatureUsageSet | callable |
| adminGlobalAccount | callable |
| adminGlobalOverview | callable |
| adminGlobalRefresh | callable |
| adminGlobalReveal | callable |
| adminGlobalSearch | callable |
| adminGroupDelete | callable |
| adminGroupList | callable |
| adminGroupSave | callable |
| adminGrowth | callable |
| adminGrowthSet | callable |
| adminGstDiscard | callable |
| adminGstGet | callable |
| adminGstPreview | callable |
| adminGstPublish | callable |
| adminGstSaveDraft | callable |
| adminIdentityAudit | callable |
| adminIdentityDetail | callable |
| adminIdentityDirectory | callable |
| adminIdentitySetStatus | callable |
| adminInfraStatus | callable |
| adminInstitutionBatchReport | callable |
| adminInstitutionCost | callable |
| adminInstitutionDetail | callable |
| adminInstitutionForecast | callable |
| adminInstitutionInsights | callable |
| adminInstitutionList | callable |
| adminInstitutionPlanGet | callable |
| adminInstitutionPlanSave | callable |
| adminInstitutionPrivateAccess | callable |
| adminInstitutionSetConversion | callable |
| adminInstitutionSetFeatures | callable |
| adminInstitutionSetLimits | callable |
| adminInstitutionSetStatus | callable |
| adminInstitutionUpgrade | callable |
| adminInvoicePdf | callable |
| adminLeadList | callable |
| adminLeadSave | callable |
| adminLeadStage | callable |
| adminLegalHoldList | callable |
| adminLegalHoldPlace | callable |
| adminLegalHoldRelease | callable |
| adminLifecycleTimeline | callable |
| adminLimitExceptionRevoke | callable |
| adminLimitExceptionSet | callable |
| adminLimitsReport | callable |
| adminMarketingReport | callable |
| adminMembershipLimitsGet | callable |
| adminMembershipLimitsSet | callable |
| adminMembershipSetState | callable |
| adminMessageStats | callable |
| adminMessaging | callable |
| adminMessagingSet | callable |
| adminMigrationApply | callable |
| adminMigrationApply | callable |
| adminMigrationApprove | callable |
| adminMigrationCases | callable |
| adminMigrationDryRun | callable |
| adminMigrationPreview | callable |
| adminMigrationResolve | callable |
| adminMigrationRollback | callable |
| adminMonitorOverview | callable |
| adminNotifyPolicySet | callable |
| adminNotifyPreview | callable |
| adminNotifyRun | callable |
| adminOwnerDirectory | callable |
| adminOwnerResetPrepare | callable |
| adminOwnerSetActive | callable |
| adminOwnerTransferComplete | callable |
| adminPartnerList | callable |
| adminPartnerSave | callable |
| adminPeriodList | callable |
| adminPeriodSet | callable |
| adminPilot | callable |
| adminPlanChangeQuote | callable |
| adminPlanConfigDiscard | callable |
| adminPlanConfigGet | callable |
| adminPlanConfigPublish | callable |
| adminPlanConfigRestore | callable |
| adminPlanConfigSave | callable |
| adminPlanList | callable |
| adminPlanOverviewJobs | callable |
| adminPricingRevenue | callable |
| adminPricingRevenueExport | callable |
| adminPrivacyInventory | callable |
| adminPrivacyRequestCreate | callable |
| adminPrivacyRequestList | callable |
| adminPrivacyRequestUpdate | callable |
| adminPrivacySummary | callable |
| adminProfitLoss | callable |
| adminQualityOverview | callable |
| adminQuotaDriftRun | callable |
| adminQuoteList | callable |
| adminQuoteSave | callable |
| adminRecurringList | callable |
| adminRecurringRun | callable |
| adminRecurringSave | callable |
| adminRefundApprove | callable |
| adminRefundCancel | callable |
| adminRefundComplete | callable |
| adminRefundCreate | callable |
| adminRefundList | callable |
| adminRefundProcess | callable |
| adminRefundReconcile | callable |
| adminRefundReject | callable |
| adminRefundSettingsGet | callable |
| adminRefundSettingsSave | callable |
| adminRegistrationGrowth | callable |
| adminReleaseAdd | callable |
| adminReleaseRollback | callable |
| adminReportGet | callable |
| adminReportList | callable |
| adminReportMake | callable |
| adminResourceReport | callable |
| adminRestorePreview | callable |
| adminRetentionPolicySet | callable |
| adminRetentionReport | callable |
| adminRevenueAnalytics | callable |
| adminRewardAdd | callable |
| adminRewardList | callable |
| adminRewardSetStatus | callable |
| adminRouteCheckNow | callable |
| adminSalesOverview | callable |
| adminScheduleCancel | callable |
| adminScheduleCreate | callable |
| adminScheduleList | callable |
| adminSchedulePreview | callable |
| adminSchoolCancel | callable |
| adminSchoolCancelWithdraw | callable |
| adminSchoolDowngradeCancel | callable |
| adminSchoolDowngradeSchedule | callable |
| adminSchoolPlanChange | callable |
| adminSchoolPriceClear | callable |
| adminSchoolPriceGet | callable |
| adminSchoolPriceSet | callable |
| adminSchoolReactivate | callable |
| adminSecurityAlertList | callable |
| adminSecurityAlertSet | callable |
| adminSecurityScan | callable |
| adminSetupGet | callable |
| adminSetupList | callable |
| adminSetupSave | callable |
| adminSignalReview | callable |
| adminSignals | callable |
| adminStaffSetStatus | callable |
| adminStorageAddonBillNow | callable |
| adminStorageAddonEnd | callable |
| adminStorageAddonGrant | callable |
| adminStorageAddonList | callable |
| adminStorageAllocate | callable |
| adminStorageMeasure | callable |
| adminStorageOverview | callable |
| adminStorageRequestDecide | callable |
| adminStorageSyncReported | callable |
| adminSupportAccessList | callable |
| adminSupportAccessSet | callable |
| adminSupportSla | callable |
| adminSupportView | callable |
| adminTargetSet | callable |
| adminTaxGet | callable |
| adminTaxSet | callable |
| adminTeacherVerify | callable |
| adminTemplateDelete | callable |
| adminTemplateList | callable |
| adminTemplateSave | callable |
| adminTenantCompare | callable |
| adminTenantNoteAdd | callable |
| adminTenantProfile | callable |
| adminTenantTagsSet | callable |
| adminThemeAssign | callable |
| adminThemeHistory | callable |
| adminThemeList | callable |
| adminThemePreview | callable |
| adminThemeRemove | callable |
| adminThemeRollback | callable |
| adminThemeSave | callable |
| adminTriageList | callable |
| adminTriageReview | callable |
| adminTrialExtend | callable |
| adminTrialOverview | callable |
| adminTrialSettingsGet | callable |
| adminTrialSettingsSave | callable |
| adminUsageAnalytics | callable |
| adminUserBehaviour | callable |
| admissionOptions | callable |
| admitStudent | callable |
| autoFeeReminders | scheduled |
| autoRenewCancel | callable |
| autoRenewStart | callable |
| backupWatch | scheduled |
| benchmarkNightly | scheduled |
| billingCancelStamp | trigger |
| busKeyCreate | callable |
| busPing | callable |
| busStop | callable |
| cancellationsApplyDue | scheduled |
| checkCustomDomain | callable |
| checkSchoolDuplicates | callable |
| classifyTicket | trigger |
| cleanupAbandonedDrafts | callable |
| coachingAcademicIntelligence | callable |
| coachingAssign | callable |
| coachingAssignClasses | callable |
| coachingAttendanceIntelligence | callable |
| coachingAttendanceReport | callable |
| coachingAuditList | callable |
| coachingCategoryList | callable |
| coachingCategorySave | callable |
| coachingChargeAdd | callable |
| coachingChargeRelief | callable |
| coachingClassIntelligence | callable |
| coachingDayBook | callable |
| coachingExamList | callable |
| coachingExamSave | callable |
| coachingExpenseAdd | callable |
| coachingExpenseList | callable |
| coachingExpenseReverse | callable |
| coachingFeesByBatch | callable |
| coachingFeesByClass | callable |
| coachingFinanceSeries | callable |
| coachingIncomeAdd | callable |
| coachingIncomeList | callable |
| coachingIncomeReverse | callable |
| coachingInsightsIntelligence | callable |
| coachingInsightUpdate | callable |
| coachingIntelligence | callable |
| coachingMarksGet | callable |
| coachingMarksSave | callable |
| coachingNoticeDelete | callable |
| coachingNoticeList | callable |
| coachingNoticeSave | callable |
| coachingOperationsIntelligence | callable |
| coachingRecurringRun | callable |
| coachingRefund | callable |
| coachingRefundList | callable |
| coachingRefundReverse | callable |
| coachingReminderMark | callable |
| coachingSalaryAdjust | callable |
| coachingSalaryLedger | callable |
| coachingSalaryOverview | callable |
| coachingSalaryPay | callable |
| coachingSalaryReceipt | callable |
| coachingSalaryReverse | callable |
| coachingSalarySet | callable |
| coachingSessionDelete | callable |
| coachingSessionList | callable |
| coachingSessionSave | callable |
| coachingStudentIntelligence | callable |
| coachingStudentLedger | callable |
| coachingSubjectArchive | callable |
| coachingSubjectList | callable |
| coachingSubjectSave | callable |
| coachingSummaryIntelligence | callable |
| coachingSummarySave | callable |
| coachingTeacherHome | callable |
| coachingTeacherIntelligence | callable |
| coachingTeacherList | callable |
| coachingTeacherPhotoGet | callable |
| coachingTeacherPhotoSave | callable |
| coachingTeacherSave | callable |
| coachingTeacherStatus | callable |
| coachingTemplateSave | callable |
| coachingTemplateStatus | callable |
| commsSendWatch | scheduled |
| compatPrune | scheduled |
| costSnapshot | scheduled |
| deleteOnboardingDraft | callable |
| domainAutoVerify | scheduled |
| domainWatch | scheduled |
| draftSchoolText | callable |
| execReportRun | scheduled |
| expenseRecurringScheduled | scheduled |
| expireOwnerInvitations | scheduled |
| expireOwnerInvitationsNow | callable |
| failedLoginScan | scheduled |
| generateInstitutionCharges | scheduled |
| getBenchmark | callable |
| getConfirmationPdf | callable |
| getConsentStatus | callable |
| getDomainInstructions | callable |
| getOnboardingDraft | callable |
| getOnboardingFlag | callable |
| getRegistrationStatus | callable |
| globalStatsScheduled | scheduled |
| healthCheck | scheduled |
| institutionApi | callable |
| institutionAuidCheck | callable |
| institutionAuidGet | callable |
| institutionCertRequestDecide | callable |
| institutionCertRequestList | callable |
| institutionDisputeRaise | callable |
| institutionEmploymentHistory | callable |
| institutionEmploymentList | callable |
| institutionEmploymentSet | callable |
| institutionEmploymentUpdate | callable |
| institutionInviteCancel | callable |
| institutionInviteList | callable |
| institutionLogoGet | callable |
| institutionLogoSave | callable |
| institutionMembershipRevoke | callable |
| institutionMembershipRoles | callable |
| institutionPlanSummary | callable |
| institutionProfileSave | callable |
| institutionSeparationRespond | callable |
| institutionStudioGet | callable |
| institutionStudioSave | callable |
| institutionTeacherAvailability | callable |
| institutionTeacherInvite | callable |
| institutionTeacherLookup | callable |
| institutionTeacherPortfolio | callable |
| institutionTeacherWorkload | callable |
| institutionUpgradeInterest | callable |
| invoiceGstStamp | trigger |
| listBackups | callable |
| listOnboardingDrafts | callable |
| listRegistrationAudit | callable |
| msgRetryRun | scheduled |
| nightlyBackup | scheduled |
| nightlyBilling | scheduled |
| notifyWatch | scheduled |
| passportVerify | callable |
| paymentFollowUp | scheduled |
| planConfigApply | scheduled |
| previewOnboardingFile | callable |
| previewRestore | callable |
| promoteStudents | callable |
| publicPlans | callable |
| publicTaxInfo | callable |
| pushOnFeeReminder | trigger |
| pushOnNotice | trigger |
| qualityWatch | scheduled |
| quotaDriftCheck | scheduled |
| quoteSubscription | callable |
| razorpayWebhook | web address |
| recordClientInfo | callable |
| recordFeatureUse | callable |
| recordSignupSource | callable |
| registerInstitution | callable |
| registerSchool | callable |
| releaseHeldPush | scheduled |
| removeOnboardingFile | callable |
| renewalMilestones | scheduled |
| reportFileClean | scheduled |
| resendOwnerInvitation | callable |
| reserveSchoolId | callable |
| reserveSubdomain | callable |
| resetFamilyPassword | callable |
| resolveMyInstitutions | callable |
| restoreBackup | callable |
| retryProvisioning | callable |
| routeWatch | scheduled |
| runBillingNow | callable |
| runFeeRemindersNow | callable |
| runFollowUpNow | callable |
| runHealthNow | callable |
| runLoginScanNow | callable |
| runUsageNow | callable |
| saveOnboardingDraft | callable |
| schoolAuidGet | callable |
| schoolCertRequestDecide | callable |
| schoolCertRequestList | callable |
| schoolDisputeRaise | callable |
| schoolEmploymentHistory | callable |
| schoolEmploymentList | callable |
| schoolEmploymentSet | callable |
| schoolEmploymentUpdate | callable |
| schoolInviteCancel | callable |
| schoolInviteList | callable |
| schoolMembershipRevoke | callable |
| schoolMembershipRoles | callable |
| schoolPlanChoose | callable |
| schoolPortalCheck | callable |
| schoolSeparationRespond | callable |
| schoolTeacherAvailability | callable |
| schoolTeacherInvite | callable |
| schoolTeacherLookup | callable |
| schoolTeacherWorkload | callable |
| securityAlerts | trigger |
| securityScanScheduled | scheduled |
| sendInstitutionVerification | callable |
| sendTestEmail | callable |
| sendWelcomeEmail | callable |
| serviceAddonBilling | scheduled |
| setOnboardingFlag | callable |
| setVerificationStatus | callable |
| storageAddonBilling | scheduled |
| storageWatch | scheduled |
| supportSlaWatch | scheduled |
| teacherAccessState | callable |
| teacherAlertList | callable |
| teacherAttendanceList | callable |
| teacherAttendanceMark | callable |
| teacherCalendar | callable |
| teacherCalendarSettingsGet | callable |
| teacherCalendarSettingsSet | callable |
| teacherCertificateAdd | callable |
| teacherCertificateGet | callable |
| teacherCertificateRemove | callable |
| teacherCertRequest | callable |
| teacherDeviceRegister | callable |
| teacherDeviceScope | callable |
| teacherDisputeRaise | callable |
| teacherEarnings | callable |
| teacherEarningsExport | callable |
| teacherEmploymentHistory | callable |
| teacherInviteGet | callable |
| teacherInviteList | callable |
| teacherInviteRespond | callable |
| teacherLinkCheck | callable |
| teacherMembershipLimits | callable |
| teacherMobileSend | callable |
| teacherMobileVerify | callable |
| teacherPassport | callable |
| teacherPassportShare | callable |
| teacherPhotoSet | callable |
| teacherPortfolioConsent | callable |
| teacherProfileGet | callable |
| teacherProfileSave | callable |
| teacherRegister | callable |
| teacherResourceOpen | callable |
| teacherSeparationRequest | callable |
| teacherSeparationWithdraw | callable |
| teacherSyncWrites | callable |
| teacherWorkspaceOpen | callable |
| teacherWorkspaces | callable |
| ticketDeadline | trigger |
| triageOpenTickets | callable |
| tuitionAttendanceGet | callable |
| tuitionAttendanceHistory | callable |
| tuitionAttendanceMark | callable |
| tuitionBatchArchive | callable |
| tuitionBatchList | callable |
| tuitionBatchSave | callable |
| tuitionChargeAdjust | callable |
| tuitionDashboard | callable |
| tuitionFees | callable |
| tuitionPaymentRecord | callable |
| tuitionPaymentReverse | callable |
| tuitionPayments | callable |
| tuitionPaymentUpdate | callable |
| tuitionReceipt | callable |
| tuitionReceiptsBulk | callable |
| tuitionReceiptSettingsGet | callable |
| tuitionReceiptSettingsSave | callable |
| tuitionReceiptVerify | callable |
| tuitionReport | callable |
| tuitionSetupStatus | callable |
| tuitionStudentList | callable |
| tuitionStudentSave | callable |
| tuitionStudentStatus | callable |
| uploadOnboardingFile | callable |
| usagePrune | scheduled |
| usageSnapshot | scheduled |
| verifyInstitutionOtp | callable |
