# Staff email delivery in dev

Run `bash prepare-notifications-dev.sh` from this folder before deploying either chart. It creates missing secrets only in the dev namespace of intowork-dev and checks their contents without printing them. Keep values.dev.private.json private. The old README records the previous direct SMTP deployment. Do not reapply those nine settings to Resources.

The notifications release reads notification-smtp keys smtpHost, smtpPort, useSsl, username, password, fromEmail, fromName and testEmail. The resources release keeps env.emailChange.codeHashKey. Both releases require staff-email-content with a key containing 32 random bytes encoded as base64. Keep this key stable for pending retries. Provision separate secrets per environment.

Deploy NotificationService first and verify the StaffEmailDeliveryRequested subscription. Then deploy ResourcesService and Frontend. Preserve the current code hash key. Drop legacy env.email overrides on the next Resources Helm upgrade. Older release history may retain the previous credentials.

Verify that a test request appears in Notifications on masterteam, that the dev test inbox receives it and that the real recipient does not. A sent status means SMTP accepted the message. Test a rejected email and retry after correcting the problem. An expired code requires a new verification request. If rollback is necessary, restore the previous Resources release and its SMTP settings first, then drain pending deliveries before reverting NotificationService.
