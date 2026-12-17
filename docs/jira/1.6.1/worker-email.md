# Let workers confirm a change to their Baton sign-in email

An administrator can request a new email address from the worker’s record. The worker keeps access with their current address until they confirm the new one. This prevents a typing mistake from locking them out or redirecting work messages.

## How it works

1. In Workers → Record → Person, the administrator selects Change beside Email, enters the new address and selects Send verification.
2. Baton alerts the current address and sends a six-digit code to the new one. The code is valid for 24 hours.
3. The worker record shows who requested the change and when it expires, including the time zone. The administrator can resend the code or cancel the request.
4. The worker signs in with their current email and chooses Confirm, Later or Decline. To confirm, they enter the code from the new inbox.
5. Baton signs the worker out after confirmation. They sign back in with their new email and existing password. Baton sends a confirmation to the previous address.

## What to check

- An incorrect code, a postponed, declined, cancelled or expired request leaves the current sign-in unchanged.
- Once confirmed, the previous address no longer works for sign-in. Current project contacts and notifications for open work use the new address. Completed records keep the original address.
- Master team users with Teams permission can find the emails in Notifications by team, recipient or status and preview them in both Current and Dead. After three failed attempts, the message moves to Dead, where support can review the error and retry.
