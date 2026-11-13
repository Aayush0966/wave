# wave

**Live:** https://wave.lowkeybuilds.dev

This project was created with [Better-T-Stack](https://github.com/AmanVarshney01/create-better-t-stack), a modern TypeScript stack that combines Next.js, Self, TRPC, and more.

## Features

- **TypeScript** - For type safety and improved developer experience
- **Next.js** - Full-stack React framework
- **React Native** - Build mobile apps using React
- **Expo** - Tools for React Native development
- **TailwindCSS** - Utility-first CSS for rapid UI development
- **shadcn/ui** - Reusable UI components
- **tRPC** - End-to-end type-safe APIs
- **Prisma** - TypeScript-first ORM
- **PostgreSQL** - Database engine
- **Authentication** - Better-Auth
- **Turborepo** - Optimized monorepo build system
- **Starlight** - Documentation site with Astro
- **Biome** - Linting and formatting
- **Husky** - Git hooks for code quality

## Getting Started

First, install the dependencies:

```bash
pnpm install
```
## Database Setup

This project uses PostgreSQL with Prisma.

1. Make sure you have a PostgreSQL database set up.
2. Update your `apps/web/.env` file with your PostgreSQL connection details.

3. Generate the Prisma client and push the schema:
```bash
pnpm db:push
```


Then, run the development server:

```bash
pnpm dev
```

Open [http://localhost:3001](http://localhost:3001) in your browser to see your fullstack application.
Use the Expo Go app to run the mobile application.







## Project Structure

```
wave/
├── apps/
│   └── web/         # Fullstack application (Next.js)
│   ├── native/      # Mobile application (React Native, Expo)
│   ├── docs/        # Documentation site (Astro Starlight)
├── packages/
│   ├── api/         # API layer / business logic
│   ├── auth/        # Authentication configuration & logic
│   └── db/          # Database schema & queries
```

## Available Scripts

- `pnpm dev`: Start all applications in development mode
- `pnpm build`: Build all applications
- `pnpm check-types`: Check TypeScript types across all apps
- `pnpm dev:native`: Start Expo and the Wave API together. On a phone, set `EXPO_PUBLIC_SERVER_URL` in `apps/native/.env` to your computer’s LAN address on port 1234.
- `pnpm db:push`: Push schema changes to database
- `pnpm db:studio`: Open database studio UI
- `pnpm check`: Run Biome formatting and linting
- `cd apps/docs && pnpm dev`: Start documentation site
- `cd apps/docs && pnpm build`: Build documentation site

## Chat features

The web chat supports text, image/video attachments, reactions, read receipts, unread counts, replies, message edits, search, unsend, and delete-for-me. The mobile layout switches between the conversation list and the selected chat. Searching a user opens the conversation automatically.

Realtime events use authenticated Pusher presence channels (`presence-chat-<chatId>`), with a separate private channel for each user's sidebar and personal deletion updates. Chat reads, receipts, typing updates, and channel authorization all check membership. Presence and expiring typing indicators need no Pusher client-event setting.

Open conversations catch up after subscription/reconnection, browser focus, and network recovery, with a periodic fallback. Catch-up refreshes loaded messages as well as missed messages, edits, reactions, receipts, and personal deletions. Live events are buffered during snapshots. Failed receipts retry with backoff; text and media retries reuse a sender-scoped idempotency key.

New messages show in-app notifications. Desktop notifications are opt-in from the chat sidebar and require browser permission and an open app tab. These are browser notifications, not push delivery to a closed browser.

### Mobile notifications and live location

On a native Wave build, allow notifications to receive new-message alerts in the background. Tapping an alert opens the conversation. Muting a chat silences its alerts on that device.

Wave stores recent conversation pages on the device for the signed-in account. Cached messages appear as soon as you open a chat, and Wave fetches updates in the background. Signing out clears the device cache.

Open **Live location** in a one-to-one chat to share for one calendar month or until you stop. The recipient can open the same panel to see the latest reported position, its timestamp, and a Maps link. Updates require background location permission and connectivity. The operating system can pause updates, especially after the app is force-closed. Stopping the share, blocking the other person, or removing the conversation revokes access. Signing out ends the shares published from that installation.

For release, apply the Prisma migrations and deploy the backend before distributing the native build. A `404` for `location.status` or `push.register` means the app is connected to a backend version that lacks those procedures. On Android, set the EAS `GOOGLE_SERVICES_JSON` file variable and assign the matching FCM v1 service account in EAS Credentials. Local Android builds can load `apps/native/google-services.json`. On iOS, configure APNs and set `IOS_BUNDLE_IDENTIFIER` if signing with an identifier other than `com.aayush.wave`. Set `EXPO_ACCESS_TOKEN` on the server if Expo push access security is enabled. Check device registration in Wave’s notification settings and test delivery on a physical device. [Expo push setup](https://docs.expo.dev/push-notifications/push-notifications-setup/)

### Database update

Run `pnpm --filter @wave/db exec prisma migrate deploy` and `pnpm db:generate` when deploying. Migration `20261114000100_chat_reliability` adds nullable reply references, edit timestamps, sender-scoped client message identifiers, and a timeline index. Existing messages remain valid.

Deploy the database migrations before releasing video uploads in the mobile app. Migration `20261208000100_video_upload_parts` adds temporary staging for videos that exceed the hosted request size limit.

### Persistent media storage

JPEG, PNG, GIF, WebP, MP4, and WebM files up to 25 MB are supported, with optional captions. Downloads require chat membership; videos support byte ranges for seeking.

Development defaults to `apps/web/.chat-media` when starting the web workspace. **Production requires `MEDIA_STORAGE_DIR`**, an absolute path to a persistent, writable volume owned by the web server's user. All server instances must share that volume. Configure the reverse proxy to allow requests up to 26 MB. Ephemeral serverless filesystems are not suitable for this storage backend.

A Compose volume override is provided at `deploy/compose.media.yaml`; merge it with your deployment's existing web service definition. It mounts `chat-media` at `/var/lib/wave/chat-media` and sets the environment variable. Provision volume permissions for your container's runtime UID before starting the service. Keep the volume across releases and include it in backups.

Unsend clears message content, reactions, and attachment records, blocks future downloads, and removes the uploaded files immediately. Delete-for-me only hides the message for that participant. Previously downloaded copies cannot be recalled.

A sweep on uploads, at most hourly per server process, removes unreferenced media older than 24 hours. The grace period protects in-progress uploads. Run cleanup independently during low-upload periods using the same storage directory:

```sh
MEDIA_STORAGE_DIR=/var/lib/wave/chat-media pnpm media:cleanup --dry-run
MEDIA_STORAGE_DIR=/var/lib/wave/chat-media pnpm media:cleanup
```

You can schedule the second command using your deployment's job scheduler. Referenced files and files younger than 24 hours are preserved.

### Native camera and large videos

In a conversation, open the Wave camera. Tap the shutter for a photo or hold it to record and release to stop. The video button starts and stops recording without holding the shutter. Standard captures 1080p video, Low light also enables the rear torch, and Data saver captures 720p. Review the result in the composer before sending.

Release the server and apply migration `20261209000100_direct_video_upload` before distributing the new native runtime. Camera and hardware encoding require an **EAS build**. The native app tries a hardware-assisted encode when a video has excess resolution or bitrate and keeps the original if encoding fails or increases the file size. The app accepts source videos up to 512 MiB.

The existing Cloudinary upload path handles files through 25 MiB. From there through 100 MB, native videos upload directly to authenticated Cloudinary storage. Larger videos use private B2 multipart uploads, and retries resume from the parts B2 already has. B2 playback goes straight from the signed provider URL to the native player.

To enable B2, create a **private** bucket and a read/write application key scoped to it. Set `B2_KEY_ID`, `B2_APPLICATION_KEY`, `B2_BUCKET`, `B2_ENDPOINT` (the HTTPS regional S3 endpoint) and `B2_REGION` on the server. Leave those credentials out of EAS and all `EXPO_PUBLIC_*` variables. The application key must permit listing parts, completing uploads, reading objects, and deleting versions. Add a lifecycle rule to abort unfinished multipart uploads under `wave/chat-media/` after one day. The existing authenticated scheduled-messages cron also retries removal of abandoned direct uploads and failed unsend deletions.

### Build verification

```sh
pnpm exec tsc --noEmit -p apps/web/tsconfig.json
pnpm --filter web build
```
