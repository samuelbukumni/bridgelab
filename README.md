# BridgeLab

Bridging the gap between learning and doing.

BridgeLab is an open-source collaborative technical learning platform. Instructors run live sessions, distribute tasks, track participant progress, and request revocable permission to assist in a participant's workspace — without interrupting everyone else.

Built for the AWS Amplify Your Ideas hackathon (Social Good) on the new AWS Amplify (Gen 3): hosting, managed PostgreSQL, Better Auth sign-in and a PostgREST Data API with row-level security.

## Status

Early build. The MVP is honest about scope: sessions, join codes, tasks, progress, help requests, and a permission request → approve → read-only view → revoke flow with an audit log. Remote desktop / terminal control is a future modular workspace provider, not faked in the MVP.

## Develop

```bash
npm install
npm run dev
```

Backend (Amplify Gen 3):

```bash
aws amplifygen3 local run     # local backend + dev server (needs Docker)
aws amplifygen3 deploy        # deploy to preview
```

## Licence

MIT (to be added).
