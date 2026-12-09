@echo off
rem Deploys the Functions in small batches so Google quotas are not hit. Safe to run again: unchanged functions are skipped.
cd /d "E:\AZIZ School Management System"
echo.
echo ===== Batch 1 of 13 (16 functions) =====
call firebase deploy --only functions:adminDisputeList,functions:adminDisputeResolve,functions:adminMigrationApply,functions:adminMigrationDryRun,functions:adminMigrationRollback,functions:adminTeacherVerify,functions:schoolDisputeRaise,functions:teacherCertificateAdd,functions:teacherCertificateGet,functions:teacherCertificateRemove,functions:teacherDisputeRaise,functions:teacherEmploymentHistory,functions:teacherPhotoSet,functions:teacherSeparationRequest,functions:teacherSeparationWithdraw,functions:institutionApi --project aziz-school-management-system
if errorlevel 1 echo BATCH HAD FAILURES - will retry at the end
echo Waiting 90 seconds for Google quotas to reset... & timeout /t 90 /nobreak >nul
echo.
echo ===== Batch 2 of 13 (25 functions) =====
call firebase deploy --only functions:activateSchool,functions:activityPrune,functions:adminAccessReviewRecord,functions:adminAccessReviewReport,functions:adminAccountMoneyReport,functions:adminAccountStatement,functions:adminActivityReport,functions:adminAddonApply,functions:adminAddonEnd,functions:adminAddonGet,functions:adminAddonList,functions:adminAddonPrices,functions:adminAddonQuote,functions:adminAutomation,functions:adminAutomationSet,functions:adminBackupHealth,functions:adminBankImport,functions:adminBankList,functions:adminBankMatch,functions:adminBankRelease,functions:adminBillingNoteCreate,functions:adminBillingNoteList,functions:adminBillingScheduleOverview,functions:adminBillingScheduleSet,functions:adminBulkStatus --project aziz-school-management-system
if errorlevel 1 echo BATCH HAD FAILURES - will retry at the end
echo Waiting 90 seconds for Google quotas to reset... & timeout /t 90 /nobreak >nul
echo.
echo ===== Batch 3 of 13 (25 functions) =====
call firebase deploy --only functions:adminCampaignList,functions:adminCampaignSave,functions:adminCoachingGrowth,functions:adminCommercialTermsGet,functions:adminCommercialTermsSave,functions:adminConsentList,functions:adminCostAttribution,functions:adminCostAttributionSet,functions:adminCouponApply,functions:adminCouponList,functions:adminCouponSave,functions:adminDashboardSummary,functions:adminDirectoryList,functions:adminDomainOverview,functions:adminDrillRecord,functions:adminDuplicateScan,functions:adminEmailCheck,functions:adminEntitlementsPublish,functions:adminExecutive,functions:adminExecutiveAsk,functions:adminExecutiveSet,functions:adminExecutiveSimulate,functions:adminExpenseList,functions:adminExpenseSave,functions:adminExpenseVoid --project aziz-school-management-system
if errorlevel 1 echo BATCH HAD FAILURES - will retry at the end
echo Waiting 90 seconds for Google quotas to reset... & timeout /t 90 /nobreak >nul
echo.
echo ===== Batch 4 of 13 (25 functions) =====
call firebase deploy --only functions:adminExplorerList,functions:adminFeatureApply,functions:adminFeatureDrift,functions:adminFeatureExplain,functions:adminFeaturePreview,functions:adminFeatureUsage,functions:adminFeatureUsageSet,functions:adminGlobalAccount,functions:adminGlobalOverview,functions:adminGlobalRefresh,functions:adminGlobalReveal,functions:adminGlobalSearch,functions:adminGroupDelete,functions:adminGroupList,functions:adminGroupSave,functions:adminGrowth,functions:adminGrowthSet,functions:adminInstitutionBatchReport,functions:adminInstitutionCost,functions:adminInstitutionDetail,functions:adminInstitutionForecast,functions:adminInstitutionInsights,functions:adminInstitutionList,functions:adminInstitutionPlanGet,functions:adminInstitutionPlanSave --project aziz-school-management-system
if errorlevel 1 echo BATCH HAD FAILURES - will retry at the end
echo Waiting 90 seconds for Google quotas to reset... & timeout /t 90 /nobreak >nul
echo.
echo ===== Batch 5 of 13 (25 functions) =====
call firebase deploy --only functions:adminInstitutionPrivateAccess,functions:adminInstitutionSetConversion,functions:adminInstitutionSetFeatures,functions:adminInstitutionSetLimits,functions:adminInstitutionSetStatus,functions:adminInstitutionUpgrade,functions:adminInvoicePdf,functions:adminLeadList,functions:adminLeadSave,functions:adminLeadStage,functions:adminLifecycleTimeline,functions:adminLimitsReport,functions:adminMarketingReport,functions:adminMessageStats,functions:adminMessaging,functions:adminMessagingSet,functions:adminMonitorOverview,functions:adminNotifyPolicySet,functions:adminNotifyPreview,functions:adminNotifyRun,functions:adminOwnerDirectory,functions:adminOwnerResetPrepare,functions:adminOwnerSetActive,functions:adminOwnerTransferComplete,functions:adminPartnerList --project aziz-school-management-system
if errorlevel 1 echo BATCH HAD FAILURES - will retry at the end
echo Waiting 90 seconds for Google quotas to reset... & timeout /t 90 /nobreak >nul
echo.
echo ===== Batch 6 of 13 (25 functions) =====
call firebase deploy --only functions:adminPartnerSave,functions:adminPeriodList,functions:adminPeriodSet,functions:adminPlanChangeQuote,functions:adminPlanConfigGet,functions:adminPlanConfigPublish,functions:adminPlanConfigSave,functions:adminPlanList,functions:adminPricingRevenue,functions:adminPricingRevenueExport,functions:adminPrivacyInventory,functions:adminPrivacyRequestCreate,functions:adminPrivacyRequestList,functions:adminPrivacyRequestUpdate,functions:adminProfitLoss,functions:adminQualityOverview,functions:adminQuoteList,functions:adminQuoteSave,functions:adminRecurringList,functions:adminRecurringRun,functions:adminRecurringSave,functions:adminReportGet,functions:adminReportList,functions:adminReportMake,functions:adminRestorePreview --project aziz-school-management-system
if errorlevel 1 echo BATCH HAD FAILURES - will retry at the end
echo Waiting 90 seconds for Google quotas to reset... & timeout /t 90 /nobreak >nul
echo.
echo ===== Batch 7 of 13 (25 functions) =====
call firebase deploy --only functions:adminRetentionReport,functions:adminRevenueAnalytics,functions:adminRewardAdd,functions:adminRewardList,functions:adminRewardSetStatus,functions:adminRouteCheckNow,functions:adminSalesOverview,functions:adminScheduleCancel,functions:adminScheduleCreate,functions:adminScheduleList,functions:adminSchedulePreview,functions:adminSchoolPlanChange,functions:adminSecurityAlertList,functions:adminSecurityAlertSet,functions:adminSecurityScan,functions:adminSetupGet,functions:adminSetupList,functions:adminSetupSave,functions:adminSignalReview,functions:adminSignals,functions:adminStaffSetStatus,functions:adminStorageAddonBillNow,functions:adminStorageAllocate,functions:adminStorageMeasure,functions:adminStorageOverview --project aziz-school-management-system
if errorlevel 1 echo BATCH HAD FAILURES - will retry at the end
echo Waiting 90 seconds for Google quotas to reset... & timeout /t 90 /nobreak >nul
echo.
echo ===== Batch 8 of 13 (25 functions) =====
call firebase deploy --only functions:adminSupportAccessList,functions:adminSupportAccessSet,functions:adminSupportView,functions:adminTargetSet,functions:adminTaxGet,functions:adminTaxSet,functions:adminTemplateDelete,functions:adminTemplateList,functions:adminTemplateSave,functions:adminTenantCompare,functions:adminTenantNoteAdd,functions:adminTenantProfile,functions:adminTenantTagsSet,functions:adminThemeList,functions:adminThemePreview,functions:adminThemeRemove,functions:adminTriageList,functions:adminTriageReview,functions:adminTrialExtend,functions:adminTrialOverview,functions:adminUsageAnalytics,functions:adminUserBehaviour,functions:autoFeeReminders,functions:autoRenewCancel,functions:autoRenewStart --project aziz-school-management-system
if errorlevel 1 echo BATCH HAD FAILURES - will retry at the end
echo Waiting 90 seconds for Google quotas to reset... & timeout /t 90 /nobreak >nul
echo.
echo ===== Batch 9 of 13 (25 functions) =====
call firebase deploy --only functions:backupWatch,functions:benchmarkNightly,functions:busKeyCreate,functions:busPing,functions:busStop,functions:checkCustomDomain,functions:classifyTicket,functions:cleanupAbandonedDrafts,functions:coachingAcademicIntelligence,functions:coachingAttendanceIntelligence,functions:coachingAttendanceReport,functions:coachingClassIntelligence,functions:coachingExamList,functions:coachingExamSave,functions:coachingFeesByBatch,functions:coachingInsightUpdate,functions:coachingInsightsIntelligence,functions:coachingIntelligence,functions:coachingMarksGet,functions:coachingMarksSave,functions:coachingNoticeDelete,functions:coachingNoticeList,functions:coachingNoticeSave,functions:coachingOperationsIntelligence,functions:coachingSessionDelete --project aziz-school-management-system
if errorlevel 1 echo BATCH HAD FAILURES - will retry at the end
echo Waiting 90 seconds for Google quotas to reset... & timeout /t 90 /nobreak >nul
echo.
echo ===== Batch 10 of 13 (25 functions) =====
call firebase deploy --only functions:coachingSessionList,functions:coachingStudentIntelligence,functions:coachingSubjectList,functions:coachingSummaryIntelligence,functions:coachingSummarySave,functions:coachingTeacherHome,functions:coachingTeacherIntelligence,functions:coachingTeacherStatus,functions:coachingTemplateSave,functions:commsSendWatch,functions:compatPrune,functions:countStaff,functions:countStudents,functions:domainAutoVerify,functions:draftSchoolText,functions:execReportRun,functions:expenseRecurringScheduled,functions:expireOwnerInvitations,functions:expireOwnerInvitationsNow,functions:generateInstitutionCharges,functions:getBenchmark,functions:getConfirmationPdf,functions:getDomainInstructions,functions:getOnboardingFlag,functions:getRegistrationStatus --project aziz-school-management-system
if errorlevel 1 echo BATCH HAD FAILURES - will retry at the end
echo Waiting 90 seconds for Google quotas to reset... & timeout /t 90 /nobreak >nul
echo.
echo ===== Batch 11 of 13 (25 functions) =====
call firebase deploy --only functions:globalStatsScheduled,functions:healthCheck,functions:institutionAuidCheck,functions:institutionAuidGet,functions:institutionLogoGet,functions:institutionLogoSave,functions:institutionPlanSummary,functions:institutionStudioGet,functions:institutionStudioSave,functions:institutionUpgradeInterest,functions:listRegistrationAudit,functions:msgRetryRun,functions:nightlyBackup,functions:nightlyBilling,functions:notifyWatch,functions:planConfigApply,functions:previewOnboardingFile,functions:previewRestore,functions:promoteStudents,functions:publicPlans,functions:pushOnFeeReminder,functions:pushOnNotice,functions:razorpayWebhook,functions:recordClientInfo,functions:recordFeatureUse --project aziz-school-management-system
if errorlevel 1 echo BATCH HAD FAILURES - will retry at the end
echo Waiting 90 seconds for Google quotas to reset... & timeout /t 90 /nobreak >nul
echo.
echo ===== Batch 12 of 13 (25 functions) =====
call firebase deploy --only functions:recordSignupSource,functions:registerSchool,functions:removeOnboardingFile,functions:renewalMilestones,functions:reportFileClean,functions:resendOwnerInvitation,functions:reserveSubdomain,functions:restoreBackup,functions:retryProvisioning,functions:routeWatch,functions:runBillingNow,functions:runFeeRemindersNow,functions:runHealthNow,functions:schoolAuidGet,functions:schoolPlanChoose,functions:schoolPortalCheck,functions:securityAlerts,functions:securityScanScheduled,functions:sendWelcomeEmail,functions:serviceAddonBilling,functions:setOnboardingFlag,functions:setVerificationStatus,functions:storageAddonBilling,functions:storageWatch,functions:ticketDeadline --project aziz-school-management-system
if errorlevel 1 echo BATCH HAD FAILURES - will retry at the end
echo Waiting 90 seconds for Google quotas to reset... & timeout /t 90 /nobreak >nul
echo.
echo ===== Batch 13 of 13 (7 functions) =====
call firebase deploy --only functions:tuitionPaymentReverse,functions:tuitionPayments,functions:tuitionReceipt,functions:tuitionReceiptsBulk,functions:tuitionSetupStatus,functions:uploadOnboardingFile,functions:usagePrune --project aziz-school-management-system
if errorlevel 1 echo BATCH HAD FAILURES - will retry at the end
echo.

echo.
echo ===== Retry passes: only functions that failed are redeployed =====
set TRIES=0
:retry
set /a TRIES+=1
echo Retry pass %TRIES% of 6
call firebase deploy --only functions --project aziz-school-management-system
if not errorlevel 1 goto done
if %TRIES% GEQ 6 goto fail
echo Waiting 120 seconds for Google quotas to reset... & timeout /t 120 /nobreak >nul
goto retry
:done
echo.
echo ===== ALL FUNCTIONS DEPLOYED =====
pause
exit /b 0
:fail
echo.
echo Some functions still failed after 6 passes. Take a screenshot of this window.
pause
exit /b 1
