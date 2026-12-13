# WA004 Google sign-in
- Google provider switched on in the Firebase console (support email = owner email, public name "AZIZ School Management System"); azizschoolmanagementsystem.com added to Authorised domains. Account linking left on "Link accounts that use the same email" (same user id is kept).
- "Continue with Google" button on /app, /tuition, /coaching sign-in. For people who already have an account with the same email. If Google would create a new account it is deleted at once and the person is told to register first. Google email must be verified. Authenticator-app second step (TOTP) is asked when the account has one.
- Limit: a brand new Google account exists for a moment before it is deleted; stopping creation fully needs a blocking function (Identity Platform is already on) - optional later step.
- Rollback: remove the Google provider in the console and revert the commit.
