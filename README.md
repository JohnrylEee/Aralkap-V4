# AralKap V4

AralKap is a student companion web application designed to
help students manage their academic responsibilities.

## Features

- Baon Tracker
- AI Assistant
- Task Management
- Reviewer
- Quiz

## Development

AralKap V4 is currently under development.

### Profile avatars

The profile page uses the six bundled choices in `profile/`. New accounts start
with no selected avatar; the chosen avatar ID is saved with the student's
existing Firestore profile. Avatar selection does not require Firebase Storage.

### Task due-date email reminders

The scheduled `sendTaskDueTomorrowEmails` function sends one email at 8:00 AM
Asia/Manila for each incomplete task due the following day. It uses the email
address on the task owner's Firebase Authentication account and records sent
reminders in a server-only Firestore collection to prevent duplicates.

Before deploying, configure an SMTP account with a verified sender address and
set the following Firebase Functions secrets:

```text
TASK_EMAIL_SMTP_HOST
TASK_EMAIL_SMTP_PORT (465 or 587)
TASK_EMAIL_SMTP_USER
TASK_EMAIL_SMTP_PASSWORD
TASK_EMAIL_FROM
```

Set each value with `firebase functions:secrets:set <SECRET_NAME>`, then deploy
with `firebase deploy --only functions:sendTaskDueTomorrowEmails`. Scheduled
Functions require the Firebase project to have billing enabled.
