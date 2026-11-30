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

### Profile photo storage

Profile photos use the Firebase Storage bucket configured in `firebase-config.js`.
Before enabling uploads in a deployed app, provision the bucket if needed and
deploy the owner-scoped rules with `firebase deploy --only storage`.
