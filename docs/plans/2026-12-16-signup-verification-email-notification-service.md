# Sign-up Verification Email Through NotificationService: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

Date: 16 December 2026
Status: Paused on 16 December 2026. Tasks 1 to 4 were written and then reverted before any commit. The code is saved in [2026-12-16-signup-verification-email-patches](2026-12-16-signup-verification-email-patches/), one patch per repository. Portal steps for Task 5: [setup guide](2026-12-16-b2c-custom-policy-setup-guide.md).

**Goal:** Send the staff sign-up verification code as a Baton email through NotificationService, so it uses Baton branding and its delivery can be seen on the admin Notifications page.

**Architecture:** Azure AD B2C keeps creating and checking the code. A B2C custom policy replaces the built-in staff sign-up flow and calls a new ResourcesService endpoint to send it. That endpoint publishes the existing `StaffEmailDeliveryRequested` event, which NotificationService already delivers.

**Tech Stack:** Azure AD B2C custom policies (Identity Experience Framework), .NET 10, MediatR, xUnit v3, Azure Service Bus, MongoDB, Microsoft.Identity.Web 4.18.0.

**Spec:** There is no separate spec. Sections 1 to 4 are the spec for the tasks that follow.

---

## 1. Why this needs more than a code change

Today Microsoft, not Baton, creates, sends and checks the sign-up code, on a page hosted by B2C. The staff apps use a built-in user flow (`B2C_1_intowork-dev-susi` on dev). Microsoft supports sending this email through your own service [only for custom policies](https://learn.microsoft.com/en-us/azure/active-directory-b2c/custom-email-sendgrid?pivots=b2c-custom-policy).

A custom policy replaces the **whole sign-in and sign-up flow**, not only the email. That makes the B2C switch the risky part. The Baton code can ship first, because nothing calls it until the policy is switched on.

## 2. How it will work

```mermaid
sequenceDiagram
    participant W as Worker
    participant B as Azure B2C custom policy
    participant G as Gateway
    participant R as ResourcesService
    participant N as NotificationService
    W->>B: Enters email, selects Send code
    B->>B: Creates a 6-digit code, valid 10 minutes
    B->>G: POST /api/auth/signupcode (basic auth)
    G->>R: Forwards the request
    R->>R: Finds an active staff record, builds the email
    R->>N: StaffEmailDeliveryRequested (encrypted content)
    R-->>B: 200
    N-->>W: Branded email with the code
    W->>B: Enters the code
    B->>B: Checks the code, creates the account
```

### What already exists and is reused

| Piece | Location |
|---|---|
| Encrypted email event | `ResourcesService/Intowork.Resources.Core/Services/EmailChange/EmailService.cs` |
| Event handler, queue, SMTP sending and retries | `NotificationService/Intowork.NotificationService.API` |
| Basic auth for B2C calls | `ResourcesService/Intowork.Resources.API/Auth/BasicAuthHandler.cs` |
| Email template rendering and languages | `.../Services/EmailChange/EmailChangeEmails.cs` |
| Admin search, preview and retry | Notifications page |

### Scope

**Included:** the email sent when a staff member signs up with an email and password.

**Not included:** CustomerApp sign-up, password reset and profile edit. These are separate B2C flows and keep their current Microsoft emails.

## 3. Decisions to confirm

The plan uses the recommended answer in each row. Changing one affects only the task shown.

| # | Question | Recommended | Task |
|---|---|---|---|
| D1 | What happens when the email has no active staff record? | Show the same "code sent" result, send nothing and log it. An error here would let anyone test which emails belong to staff. The page text tells people to contact their administrator if no code arrives. | 2, 5 |
| D2 | Can administrators see the code in Preview? | Yes, decided on 16 December 2026. Preview shows the real code, as it does for email changes. Master team users with Teams permission can therefore read a code while it is still valid. | 1 |
| D3 | How long is the code valid? | 10 minutes | 1, 2, 5 |
| D4 | How many codes can one address request? | 5 in 15 minutes | 2 |
| D5 | Which language is the email in? | The sign-up page's language if it is English or Norwegian, otherwise English | 1, 2, 5 |

## 4. Global constraints

- **Branches:** ResourcesService and Gateway use `codex/staff-email-verification`. NotificationService has no branch of that name; its email work is on `codex/localization-rollout`. Commit on these first, then bring only the new commits to each `-develop` branch and open a pull request into `develop`.
- **No commits until the user has reviewed the changes.** For this reason the tasks end at a passing test run, not a commit. The root repository stays untouched apart from this document.
- New C# classes with dependencies use primary constructors. No code comments.
- Never log the code or put it in an error message, subject, URL or query string.
- Code length 6 digits; validity 600 seconds; delivery type `SignUpVerification`, stored by NotificationService as `StaffEmail.SignUpVerification`.
- Passwords, keys and tenant IDs never go into the repository. B2C credentials live in B2C policy keys.
- Run tests with `dotnet test --project <csproj>`. `--filter` runs zero tests with this repository's test runner.

## 5. Review focus

Cases most likely to hurt a real person, each covered by a named test or check:

1. **An app still on the old policy calls Baton after the switch.** Its token must still work. Task 4.
2. **Sign-up is blocked by Baton, but B2C carries on.** Baton returns some blocks as HTTP 200, which a custom policy treats as success. Task 3.
3. **NotificationService is slow and the code arrives after it expires.** The expired email must not be sent. Covered by the event's expiry: Tasks 2 and 6.
4. **The email has different capitals or extra spaces.** It must match the same staff record and share one request limit. Task 2.
5. **The worker belongs to one inactive team and one active team.** The email must use the active team. Task 2.

---

## 6. Tasks

Tasks 1 to 4 can start now. Task 5 needs the B2C information listed in it.

### Task 1: Sign-up email

**Repository:** ResourcesService

**Files:**
- Create: `Intowork.Resources.Core/EmailTemplates/staff-signup-code-inline.html`
- Create: `Intowork.Resources.Core/Services/SignUp/SignUpEmails.cs`
- Modify: `Intowork.Resources.Core/Services/EmailChange/EmailChangeEmails.cs` (make `LoadAsync` internal so it is shared)
- Modify: `Intowork.Resources.Core/Localization/ResourcesText.resx`, `ResourcesText.nb-NO.resx`
- Test: `Intowork.Resources.Core.Test/SignUp/SignUpEmailsTests.cs`

**Interfaces produced:**

```csharp
public static Task<EmailContent> SignUpEmails.CodeAsync(
    string staffFirstName, string code, CultureInfo culture, CancellationToken token);
```

**Copy:**

| Key | English | Norwegian |
|---|---|---|
| `Email.SignUpCodeSubject` | Your Baton sign-up code | Din registreringskode for Baton |
| `Email.Body.SignUpTitle` | Finish signing up to Baton | Fullfør registreringen i Baton |
| `Email.Body.SignUpInstructions` | Your verification code is valid for 10 minutes. {{VERIFICATION_CODE}} | Bekreftelseskoden din er gyldig i 10 minutter. {{VERIFICATION_CODE}} |
| `Email.Body.SignUpConfirm` | Enter this code on the Baton sign-up page. | Skriv inn denne koden på registreringssiden for Baton. |
| `Email.Body.SignUpUnexpected` | If you did not ask for this code, ignore this email. Do not share the code with anyone. | Hvis du ikke ba om denne koden, kan du ignorere denne e-posten. Ikke del koden med noen. |

A Norwegian speaker should check the wording before release.

- [ ] **Step 1: Write the failing tests**
  - `CodeAsync_RendersCodeAndLeavesOnlyTeamPlaceholders`: body contains `123456`, `cid:baton@baton.build` and "10 minutes". After `EmailService.UpdateBodyWithTeam`, it contains no `{{`.
  - `CodeAsync_UsesNorwegian`: with `nb-NO`, the subject is "Din registreringskode for Baton".
  - `CodeAsync_EncodesTheName`: the name `<b>x</b>` appears only as `&lt;b&gt;x&lt;/b&gt;`.
- [ ] **Step 2: Run and confirm they fail to compile**
  `dotnet test --project Intowork.Resources.Core.Test/Intowork.Resources.Core.Test.csproj`
- [ ] **Step 3: Implement.** Base the template on `staff-email-change-code-inline.html`.
- [ ] **Step 4: Run the same command.** Expected: all tests pass, including the existing catalogue tests that compare the two languages.

### Task 2: Endpoint that sends the code

**Repository:** ResourcesService, plus a route test in Gateway

**Files:**
- Create: `Intowork.Resources.API/CQRS/Commands/SendSignUpCodeCommand.cs`
- Create: `Intowork.Resources.API/CQRS/Handlers/SendSignUpCodeHandler.cs`
- Create: `Intowork.Resources.API/Models/Auth/SignUpCodeRequest.cs`, `PolicyErrorResponse.cs`
- Modify: `Intowork.Resources.API/Controllers/AuthController.cs`
- Modify: `Intowork.Resources.API/Extensions/ResourcesServiceCollectionExtensions.cs` (`AddMemoryCache`)
- Modify: `Intowork.Resources.Core/Localization/CommonText.cs` and both `.resx` files
- Modify: `helm/resources/values.yaml`: add `route.post.api-auth-signupcode: intowork.anon` beside the other B2C routes
- Test: `Intowork.Resources.API.Test/Handlers/SendSignUpCodeHandlerTests.cs`, `Controllers/AuthControllerTests.cs`
- Test: `Gateway/Intowork.Gateway.Core.Tests/Data/Models/StaffEmailChangeRouteContractTests.cs`

**Interfaces:**
- Consumes: `SignUpEmails.CodeAsync`, `IEmailService.SendEmailAsync`
- Produces:

```csharp
public enum SignUpCodeOutcome { Accepted, Invalid, Throttled, Unavailable }
public record SendSignUpCodeCommand(string Email, string Code, string Language) : IRequest<SignUpCodeOutcome>;
public record PolicyErrorResponse(string UserMessage);
```

**Contract:** `POST /api/auth/signupcode`, basic auth, body `{ "email", "code", "language" }`.

| Outcome | Response |
|---|---|
| `Accepted`, including no matching staff record | 200 `{}` |
| `Invalid`, `Throttled`, `Unavailable` | 409 `{ "version": "1.0.0", "status": 409, "userMessage": "..." }` |

409 is used because B2C shows `userMessage` to the person for that status.

**Rules, in this order:**
1. Trim the email and lower-case it for the limit. Reject a missing or invalid email, or a code that is not exactly six digits.
2. Apply the limit (D4) **before** the staff lookup, so the limit behaves the same for every address.
3. Send `GetStaffByEmailQuery`. Keep active, unarchived records ordered by team name. Use the first whose team is active, or whose team administrator has this email. `BeforeToken` uses the same rule.
4. No match: log without the code and return `Accepted`.
5. Build the email and send it with an expiry of now + 10 minutes.
6. If email is not configured or publishing fails, log the error and return `Unavailable`.

- [ ] **Step 1: Write the failing handler tests**
  - `SendsToTheStaffMember_InTheirLanguage_WithTenMinuteExpiry`
  - `UsesTheFirstActiveTeam_WhenAnEarlierTeamIsInactive`
  - `NoStaffRecord_ReturnsAcceptedAndSendsNothing`
  - `ArchivedOrInactiveStaff_ReturnsAcceptedAndSendsNothing`
  - `SixthRequestInFifteenMinutes_IsThrottled_IgnoringCaseAndSpaces`
  - `InvalidEmailOrCode_IsRejected`: cases `""`, `"abc"`, `"12345"`, `"1234567"`, `"12a456"`
  - `PublishFailure_ReturnsUnavailable_AndNeverLogsTheCode`
- [ ] **Step 2: Write the failing controller and route tests**
  - `SignUpCode_MapsEachOutcome`: 200 for `Accepted`; 409 with a non-empty `UserMessage` for the other three.
  - `SignUpCode_RequiresAuthentication`: the action has `[Authorize]`.
  - In Gateway, `SignUpCode_BuildsAnAnonymousPostRoute`: `route.post.api-auth-signupcode` with `intowork.anon` gives `/api/auth/signupcode`, `Post`, with no sign-in required. Write it as a separate test, because the existing theory in that file expects signed-in routes.
- [ ] **Step 3: Run and confirm they fail**
  `dotnet test --project Intowork.Resources.API.Test/Intowork.Resources.API.Test.csproj`
- [ ] **Step 4: Implement** using the rules above.
- [ ] **Step 5: Run the API, Core and Architecture test projects, and Gateway's `Intowork.Gateway.Core.Tests`.** Expected: all pass.

**Known limit:** the request counter is held in memory, so each running copy of the API counts separately. This is enough to slow abuse, because the endpoint also needs B2C's credentials. If a strict limit is required, store the counter in MongoDB.

### Task 3: Make sign-up blocks work with a custom policy

**Repository:** ResourcesService

`AfterIdentityProvider` and `BeforeCreateUser` return a block such as "No matching email found" as HTTP 200 with `action: ShowBlockPage`. The built-in flow understands that. A custom policy sees 200 and **would create the account anyway**. The current flow must keep its existing responses until the switch is complete.

**Files:**
- Create: `Intowork.Resources.API/Auth/PolicyErrorsAttribute.cs`
- Modify: `Intowork.Resources.API/Controllers/AuthController.cs` (apply it to the three B2C actions)
- Test: `Intowork.Resources.API.Test/Controllers/PolicyErrorsAttributeTests.cs`

**Interface produced:** `[PolicyErrors]`, a `ResultFilterAttribute`. When the query contains `source=policy` and the result value is a `BlockResponse`, it returns 409 with a `PolicyErrorResponse` carrying the same message. Otherwise it changes nothing.

- [ ] **Step 1: Write the failing tests**
  - `Block_Becomes409_ForTheCustomPolicy`: for both an HTTP 200 and an HTTP 400 block
  - `Block_IsUnchanged_WithoutTheSource`
  - `Continue_IsUnchanged_ForTheCustomPolicy`
- [ ] **Step 2: Run the API tests and confirm they fail**
- [ ] **Step 3: Implement the attribute and apply it**
- [ ] **Step 4: Run the API tests.** Expected: all pass, with no existing `AuthControllerTests` changed.

**Check before starting:** [ResourcesService 10439](https://dev.azure.com/intoworksoftware/Intowork/_git/ResourcesService/pullrequest/10439) also changes sign-in refusals and is still open into `develop`. Agree the order with its author to avoid a conflict.

### Task 4: Accept tokens from the old and new policies

**Repositories:** Gateway and NotificationService

Both services read one `AzureAdB2C:SignUpSignInPolicyId`. A custom policy signs tokens with its own key, so changing that one setting would reject everyone whose app is not yet switched, including installed mobile apps. Both services need to accept both policies during the move.

**Files, in each repository:**
- Create: `Auth/CombinedConfigurationManager.cs`
- Modify: Gateway `Intowork.Gateway/Extensions/GatewayServiceCollectionExtensions.cs`; NotificationService `Extensions/NotificationAuthenticationExtensions.cs`
- Modify: the Helm deployment template and `values.yaml`, adding optional `AzureAdB2C__AdditionalPolicyId`
- Test: `Auth/CombinedConfigurationManagerTests.cs` in `Intowork.Gateway.Tests` and `Intowork.NotificationService.API.Tests`

**Interface produced:**

```csharp
public sealed class CombinedConfigurationManager(
    IConfigurationManager<OpenIdConnectConfiguration> primary,
    IConfigurationManager<OpenIdConnectConfiguration> additional,
    Func<long> elapsedMilliseconds,
    ILogger<CombinedConfigurationManager> logger) : IConfigurationManager<OpenIdConnectConfiguration>
```

It returns the primary settings with both policies' signing keys, without changing the cached originals. `RequestRefresh` refreshes both. If the additional policy cannot be loaded within 3 seconds, only the primary is accepted and loading is tried again after a minute. Register it after Microsoft.Identity.Web has configured `JwtBearerOptions`, and only when `AdditionalPolicyId` is set. The issuer must be the same for both policies; Task 5 sets that.

- [ ] **Step 1: Write the failing tests**
  - `ReturnsSigningKeysFromBothPolicies`
  - `AdditionalPolicyUnavailable_StillReturnsThePrimary`
  - `AdditionalPolicyUnavailable_IsRetriedOnlyAfterAMinute`
  - `AdditionalPolicyHanging_DoesNotHoldUpSignIn`
  - `DoesNotAddDuplicateKeysOnRepeatedCalls`
  - `RequestRefresh_RefreshesBoth`
  - `TokensSignedByEitherPolicy_AreAccepted_AndAnUnknownKeyIsRejected`: follow the in-memory setup in `WhatsNewCookiePipelineTests`
  - `WithoutAdditionalPolicy_AuthenticationIsUnchanged`
- [ ] **Step 2: Run each repository's tests and confirm they fail**
- [ ] **Step 3: Implement in both repositories**
- [ ] **Step 4: Run both test projects.** Expected: all pass.

### Task 5: B2C custom policy

**Repository:** ResourcesService (`b2c/` folder). The upload is done by a B2C administrator.

**Needed first, from the Azure portal for the dev tenant:**
- [ ] The staff user flow's settings: sign-in providers, MFA, password rules, session length, "keep me signed in", attributes collected, languages and page branding
- [ ] Which API connectors it calls, and at which steps
- [ ] The token settings and application claims
- [ ] One decoded dev token from the current flow, used as the comparison in Task 6. Do not commit it.
- [ ] Someone with permission to upload policies and create policy keys

**Files:**
- Create: `b2c/TrustFrameworkBase.xml`, `TrustFrameworkLocalization.xml` (unchanged Microsoft starter pack, matching the sign-in providers above)
- Create: `b2c/TrustFrameworkExtensions.xml` (all Baton changes)
- Create: `b2c/StaffSignUpSignIn.xml` (policy `B2C_1A_BATON_STAFF_SUSI`)
- Create: `b2c/README.md` (keys, placeholders, upload order, rollback)

**Policy keys:** `B2C_1A_BatonApiUser` and `B2C_1A_BatonApiPassword`, holding the same values as `Auth:AzureBasicUser` and `Auth:AzureBasicPass`, plus the standard token signing and encryption keys.

**What the policy must do:**

| Step | Setting |
|---|---|
| Create the code | `GenerateCode`, length 6, characters 0-9, 600 seconds, `ReuseSameCode` false |
| Send the code | REST call to `/api/auth/signupcode` with `email`, `code` and `language` |
| Check the code | `VerifyCode`, 5 attempts |
| Show the code box | A `VerificationControl` on the local sign-up page only, so password reset keeps Microsoft's email |
| Text after Send code | "If this email is registered with Baton, a code is on its way. If it does not arrive, contact your administrator." Add the Norwegian version too. |
| Before creating the account | `/api/auth/beforecreateuser?source=policy`, before the account is written |
| After an external provider, if used | `/api/auth/afteridp?source=policy` |
| Before issuing the token | `/api/auth/beforetoken?source=policy`, on every sign-in and silent renewal |
| Issuer | Same format as the current flow |

The send step, which has no equivalent in the starter pack:

```xml
<TechnicalProfile Id="Baton-SendSignUpCode">
  <DisplayName>Send the Baton sign-up code</DisplayName>
  <Protocol Name="Proprietary" Handler="Web.TPEngine.Providers.RestfulProvider, Web.TPEngine, Version=1.0.0.0, Culture=neutral, PublicKeyToken=null" />
  <Metadata>
    <Item Key="ServiceUrl">{Settings:BatonApiUrl}/api/auth/signupcode</Item>
    <Item Key="AuthenticationType">Basic</Item>
    <Item Key="SendClaimsIn">Body</Item>
    <Item Key="AllowInsecureAuthInProduction">false</Item>
  </Metadata>
  <CryptographicKeys>
    <Key Id="BasicAuthenticationUsername" StorageReferenceId="B2C_1A_BatonApiUser" />
    <Key Id="BasicAuthenticationPassword" StorageReferenceId="B2C_1A_BatonApiPassword" />
  </CryptographicKeys>
  <InputClaims>
    <InputClaim ClaimTypeReferenceId="email" />
    <InputClaim ClaimTypeReferenceId="otp" PartnerClaimType="code" />
    <InputClaim ClaimTypeReferenceId="uiLanguage" PartnerClaimType="language" DefaultValue="{Culture:RFC5646}" AlwaysUseDefaultValue="true" />
  </InputClaims>
</TechnicalProfile>
```

**Claims Baton needs in the token, with exactly these names:** `sub`, `oid`, `name`, `emails` (as a list), `tfp`, `extension_Team`, `extension_AllTeams`, `extension_StaffMemberId`, `extension_LegacyWfpUserId` and `extension_AuthError`. Also include anything else found in the decoded token.

- [ ] **Step 1:** Create the files with placeholders for the tenant, API address and key names. `{Settings:BatonApiUrl}` is replaced when the files are prepared for each environment; B2C does not fill it in.
- [ ] **Step 2:** Check that each file is valid XML: `xmllint --noout b2c/*.xml`. Expected: no output.
- [ ] **Step 3:** Ask the B2C administrator to upload to **dev** in the order base, localisation, extensions, sign-up. Expected: each upload passes B2C's validation.
- [ ] **Step 4:** Use **Run now** in the portal with a test application. Do not point any Baton app at the policy yet.

### Task 6: Test on dev

Before testing:
- Deploy NotificationService, then Gateway and ResourcesService.
- Confirm `NotificationContentKey` has the same value in ResourcesService and NotificationService.
- Set `AdditionalPolicyId` to the new policy.
- **Outside production, NotificationService sends to the team's test addresses, not to the person signing up.** Anyone signing up on dev or stage will need access to that inbox.

| # | Check | Expected |
|---|---|---|
| 1 | New staff member signs up | Branded email arrives; the code works; the correct team opens |
| 2 | Notifications page | Shown as `StaffEmail.SignUpVerification`; Preview shows the code |
| 3 | Wrong code, then the correct one | Error first, then accepted |
| 4 | Send a new code, then enter the old one | Old code refused |
| 5 | Code older than 10 minutes | Refused |
| 6 | Email with no staff record | Same page message; no email; no account |
| 7 | Sixth request in 15 minutes | Clear "try again later" message |
| 8 | NotificationService stopped, then restarted after 11 minutes | Expired email is not sent; shown under Dead with no Retry |
| 9 | Existing user signs in | Works with the existing password; same `oid` and teams |
| 10 | Compare the new token with the saved one | Same claim names, types and issuer; only the policy name and key differ |
| 11 | Inactive team, archived staff, user in several teams | Same result as the current flow |
| 12 | Forgotten password from the sign-in page | Works, with the current Microsoft email |
| 13 | Sign out, session expiry and silent renewal after an hour | Same as today |
| 14 | One app on each policy at the same time | Both work, including live notifications |
| 15 | Sign-up page in Norwegian | Norwegian page and email |
| 16 | Time from selecting Send code to delivery, 20 attempts | Agree an acceptable limit; suggested: 19 of 20 within 30 seconds |

- [ ] Record the result of every row. Do not continue to stage with a failed row.

### Task 7: Switch over

The policy name is set per environment. Those values are not in the repositories checked for this plan, so find where they are held before starting.

- [ ] **Step 1:** Deploy the services with `AdditionalPolicyId` set to the new policy. The old one stays primary.
- [ ] **Step 2:** Switch Frontend by changing both `b2cPolicies.names.signUpSignIn` and `authorities.signUpSignIn`. Watch for one working day.
- [ ] **Step 3:** Switch HandoverApp, then InspectionsApp.
- [ ] **Step 4:** Switch BatonApp through a normal app release. Older installed versions keep using the old policy.
- [ ] **Step 5:** Repeat for stage, then production. Tell users they may need to sign in once, because apps store sign-ins separately for each policy.
- [ ] **Step 6:** When sign-in logs show no use of the old policy, make the new policy primary and remove `AdditionalPolicyId`. Keep the old flow in B2C for one more release.

**Rollback:** change the app's policy name and authority back to the old flow. No data needs restoring, because both policies use the same B2C accounts. Keep both policies accepted by the services, or people signed in through the new one will be rejected.

## 7. Risks

| Risk | Effect | Handling |
|---|---|---|
| Error in the custom policy | People cannot sign in | Dev first, one app at a time, configuration-only rollback |
| NotificationService, Service Bus or SMTP is down | New workers cannot finish sign-up; existing users are not affected | Alert on failed `StaffEmail.SignUpVerification` messages; Task 6 row 8 |
| A failed email is retried after one minute, then about two | A code may arrive late | 10-minute expiry; the worker can request a new code |
| The custom policy becomes ours to maintain | More work for future sign-in changes | Keep all Baton changes in the extensions file |
| Azure AD B2C has been closed to new customers since 1 May 2025 | A later move may replace this work | Confirm the company's B2C plans before starting Task 5 |

## 8. Finished when

- Tasks 1 to 4 pass their tests and are merged to `main` and `develop`.
- Every row in Task 6 passes on dev and stage.
- Production staff sign-ups appear on the Notifications page.
- Every staff app works on the new policy, and rollback has been tried on dev.

## 9. A smaller alternative

If the only aim is a better-looking email, B2C's company branding can change its appearance without replacing the sign-in flow. It would not appear on the Notifications page, and Baton could not resend it or see whether it was delivered.
