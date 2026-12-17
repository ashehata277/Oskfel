# B2C Custom Policy Setup: Portal Steps

Status: Paused on 16 December 2026, together with the implementation plan.

Use this with Task 5 of the [implementation plan](2026-12-16-signup-verification-email-notification-service.md). The steps are for the **dev** tenant, `intoworkdev.onmicrosoft.com`.

**About the screenshots:** they come from Microsoft's documentation and show example names such as Contoso. Microsoft publishes none for the Identity Experience Framework, Policy Keys or Upload custom policy pages, so those steps list the exact names to select instead.

**Who can do this:** a B2C administrator who can register applications, grant admin consent, create policy keys and upload policies.

Creating and uploading a policy does not affect anyone signing in. Baton keeps using `B2C_1_intowork-dev-susi` until an app is switched over.

## Step 1: Open the B2C tenant

1. Sign in to <https://portal.azure.com>.
2. Select the **Settings** icon in the top bar, then **Directories + subscriptions**.
3. On **All Directories**, find `intoworkdev.onmicrosoft.com` and select **Switch**.
4. Search for **Azure AD B2C** and open it.

![Directories + subscriptions page with the Switch button](https://learn.microsoft.com/en-us/azure/active-directory-b2c/media/tutorial-create-tenant/switch-directory.png)

## Step 2: Record how the current flow works

The new policy must behave like the current flow, so collect these first. Change nothing here.

1. Go to **User flows** and open `B2C_1_intowork-dev-susi`.
2. Take a screenshot of each page in the left menu: **Properties**, **Identity providers**, **User attributes**, **Application claims** and **API connectors**.
3. On **API connectors**, note which connector is selected at each of the three steps.

![API connectors page of a user flow](https://learn.microsoft.com/en-us/azure/active-directory-b2c/media/add-api-connector/api-connectors-user-flow-select.png)

4. Select **Manage API connectors** and open each connector in use. Note its **Endpoint URL** and **Authentication type**. Do not share or screenshot the username or password.

![API connector settings](https://learn.microsoft.com/en-us/azure/active-directory-b2c/media/add-api-connector/api-connector-config.png)

**The policy files cannot be finished until these settings are known.** Steps 3 and 4 can be done in the meantime.

## Step 3: Create the keys

Go to **Azure AD B2C**, then under **Policies** select **Identity Experience Framework**, then **Policy Keys**. Select **Add** for each key:

| Name | Options | Key type | Key usage | Value |
|---|---|---|---|---|
| `TokenSigningKeyContainer` | Generate | RSA | Signature | Created by B2C |
| `TokenEncryptionKeyContainer` | Generate | RSA | Encryption | Created by B2C |
| `BatonApiUser` | Manual | - | Encryption | Same as `Auth:AzureBasicUser` in ResourcesService for dev |
| `BatonApiPassword` | Manual | - | Encryption | Same as `Auth:AzureBasicPass` in ResourcesService for dev |

B2C adds `B2C_1A_` to the start of each name. If a token key already exists, keep it.

## Step 4: Register the two applications B2C needs

Both are used by B2C itself and are created once per tenant. Go to **App registrations**, then **New registration**.

**First application: `IdentityExperienceFramework`**

1. Supported account types: **Accounts in this organizational directory only**.
2. Redirect URI: **Web**, `https://intoworkdev.b2clogin.com/intoworkdev.onmicrosoft.com`.
3. Select **Grant admin consent to openid and offline_access permissions**, then **Register**. Copy the **Application (client) ID**.
4. Go to **Expose an API**, then **Add a scope**, then **Save and continue**.
5. Scope name: `user_impersonation`. Admin consent display name: `Access IdentityExperienceFramework`. Add a short description and select **Add scope**.

**Second application: `ProxyIdentityExperienceFramework`**

1. Supported account types: **Accounts in this organizational directory only**.
2. Redirect URI: **Public client/native (mobile & desktop)**, `myapp://auth`.
3. Select **Grant admin consent to openid and offline_access permissions**, then **Register**. Copy the **Application (client) ID**.
4. Go to **Authentication**. Under **Allow public client flows**, select **Yes**, then **Save**.
5. Go to **API permissions**, **Add a permission**, **APIs my organization uses**, then `IdentityExperienceFramework`. Select `user_impersonation`, then **Add permissions**.
6. Wait a few minutes, then select **Grant admin consent** and **Yes**. Refresh and check that the status says **Granted for**.

## Step 5: Prepare the policy files

This is development work, not portal work. It needs the settings from Step 2 and the two application IDs from Step 4. The files are based on [Microsoft's starter pack](https://github.com/Azure-Samples/active-directory-b2c-custom-policy-starterpack) and are described in Task 5 of the plan. They have not been written yet.

## Step 6: Upload the files

First deploy ResourcesService, Gateway and NotificationService to dev with the new code. Otherwise **Send code** will fail when tested.

Go to **Identity Experience Framework**, then **Upload custom policy**. Upload one at a time, in this order:

1. `TrustFrameworkBase.xml`
2. `TrustFrameworkLocalization.xml`
3. `TrustFrameworkExtensions.xml`
4. `StaffSignUpSignIn.xml`

If an upload fails, B2C shows the reason. Fix that file before uploading the next.

## Step 7: Test without affecting anyone

1. Under **Custom policies**, open `B2C_1A_BATON_STAFF_SUSI`.
2. Choose a test application with the reply URL `https://jwt.ms`, then select **Run now**.
3. Choose to sign up, enter the email of an active dev staff member who has no account yet, and select **Send Code**.

![Send Code button on the sign-up page](https://learn.microsoft.com/en-us/azure/active-directory-b2c/media/custom-email-sendgrid/display-control-verification-email-action-01.png)

4. Open **Notifications** in Baton. The email should be listed as `StaffEmail.SignUpVerification`, and **Preview** shows the code.
5. Enter the code and finish signing up. `jwt.ms` then shows the token.

On dev the email goes to the configured test address, not to the person signing up.

## Step 8: Switch the apps over

Follow Tasks 6 and 7 of the plan. Set `AdditionalPolicyId` to `B2C_1A_BATON_STAFF_SUSI` in Gateway and NotificationService **before** changing the policy name in any app. To go back, change the app's policy name to the old flow.

## Microsoft references

- [Create custom policies](https://learn.microsoft.com/en-us/azure/active-directory-b2c/tutorial-create-user-flows?pivots=b2c-custom-policy)
- [API connectors](https://learn.microsoft.com/en-us/azure/active-directory-b2c/add-api-connector)
