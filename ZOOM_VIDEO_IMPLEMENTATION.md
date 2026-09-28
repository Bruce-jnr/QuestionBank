# Zoom Video Library Implementation Guide

This guide describes how to add Zoom cloud recordings to the CBRUCENCLEX student video library. It is tailored to this repository’s Node.js/Express backend, Prisma/PostgreSQL database, React frontend, AWS S3 media storage, admin authentication, and Free/Premium access model.

The recommended flow is:

```text
Zoom cloud recording
        |
        v
recording.completed webhook
        |
        v
Verify signature and create/update Video as PROCESSING
        |
        v
Background worker downloads the MP4 and streams it to private S3
        |
        v
Admin reviews title, topic, access tier, and publishes it
        |
        v
Student requests a short-lived playback URL
        |
        v
Backend checks subscription and returns a signed S3/CloudFront URL
```

Do not expose the S3 video bucket publicly. Question images can use `AWS_MEDIA_BASE_URL`, but premium videos require signed, short-lived URLs.

## 1. Prerequisites

- A paid Zoom account with cloud recording enabled.
- A Zoom Server-to-Server OAuth application.
- Zoom event subscriptions enabled for `recording.completed`.
- An S3 bucket or private video prefix in the existing bucket.
- HTTPS enabled at `https://cbrucenclex.com`.
- PostgreSQL and Prisma migrations working in production.
- Node.js 18 or newer.

Install the additional AWS packages from the backend directory:

```bash
cd backend
npm install @aws-sdk/lib-storage @aws-sdk/s3-request-presigner
```

The project already includes `@aws-sdk/client-s3`.

## 2. Environment variables

Add these values to the root `.env` used by the backend. Never commit actual secrets.

```env
# Zoom Server-to-Server OAuth
ZOOM_ACCOUNT_ID=
ZOOM_CLIENT_ID=
ZOOM_CLIENT_SECRET=

# Secret Token shown under the Zoom app Event Subscriptions feature
ZOOM_WEBHOOK_SECRET_TOKEN=

# Existing AWS settings
AWS_REGION=us-east-1
AWS_ACCESS_KEY_ID=
AWS_SECRET_ACCESS_KEY=
AWS_SESSION_TOKEN=
AWS_S3_BUCKET_NAME=

# Video objects remain private
AWS_S3_VIDEO_PREFIX=zoom-recordings
VIDEO_SIGNED_URL_TTL_SECONDS=900

# Optional CloudFront configuration for production delivery
CLOUDFRONT_VIDEO_DOMAIN=
CLOUDFRONT_KEY_PAIR_ID=
CLOUDFRONT_PRIVATE_KEY=
```

On EC2, prefer an IAM instance role and leave the AWS access key variables empty. On a normal VPS, create an IAM user whose policy is restricted to the required bucket and prefixes.

Example IAM permissions:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "s3:PutObject",
        "s3:GetObject",
        "s3:DeleteObject",
        "s3:ListBucket",
        "s3:AbortMultipartUpload"
      ],
      "Resource": [
        "arn:aws:s3:::YOUR_BUCKET",
        "arn:aws:s3:::YOUR_BUCKET/zoom-recordings/*"
      ]
    }
  ]
}
```

## 3. Zoom Marketplace setup

1. Open the Zoom App Marketplace and create a Server-to-Server OAuth app.
2. Copy its Account ID, Client ID, and Client Secret into `.env`.
3. Add the cloud-recording read scope required by Zoom’s current API configuration.
4. Enable Event Subscriptions.
5. Use this production webhook URL:

   ```text
   https://cbrucenclex.com/api/webhooks/zoom
   ```

6. Subscribe to the `recording.completed` event.
7. Copy the event subscription Secret Token into `ZOOM_WEBHOOK_SECRET_TOKEN`.
8. Complete Zoom’s endpoint validation after the backend route is deployed.

The webhook URL must be reachable over HTTPS and must not require admin authentication.

## 4. Database changes

The Prisma schema already contains `VideoStatus` and a `Video` model. Extend the model so webhook retries are idempotent and failed transfers can be diagnosed:

```prisma
model Video {
  id                 String      @id @default(uuid()) @db.Uuid
  title              String      @db.VarChar(255)
  description        String?     @db.Text
  topic_id           Int?
  zoom_meeting_id    String?     @db.VarChar(100)
  zoom_recording_id  String?     @unique @db.VarChar(150)
  s3_key             String?     @unique @db.VarChar(500)
  thumbnail_s3_key   String?     @db.VarChar(500)
  duration_seconds   Int?
  access_tier        AccessTier  @default(PREMIUM)
  status             VideoStatus @default(PROCESSING)
  processing_error   String?     @db.Text
  published_at       DateTime?   @db.Timestamp(6)
  created_at         DateTime    @default(now()) @db.Timestamp(6)
  updated_at         DateTime    @updatedAt @db.Timestamp(6)
  topic              Category?   @relation(fields: [topic_id], references: [id], onDelete: SetNull)

  @@index([status, access_tier])
  @@index([topic_id])
  @@map("videos")
}
```

Create and commit the migration in development:

```bash
cd backend
npm run db:migrate -- --name add_zoom_video_ingestion
```

Deploy it on the VPS:

```bash
cd /var/www/nclex-hub/backend
npx prisma migrate deploy
```

Do not run `migrate dev` against the production database.

## 5. Backend structure

Add these files:

```text
backend/
  controllers/
    videoController.js
    zoomWebhookController.js
  routes/
    videos.js
    zoomWebhooks.js
  services/
    videoStorageService.js
    zoomRecordingService.js
```

Mount the routes in `backend/routes/express.js`:

```javascript
const videoRoutes = require('./videos');
const zoomWebhookRoutes = require('./zoomWebhooks');

function mountExpressRoutes(app) {
  // Mount before normal JSON middleware. The raw body is needed to verify
  // exactly what Zoom signed.
  app.use(
    '/api/webhooks/zoom',
    express.raw({ type: 'application/json', limit: '2mb' }),
    zoomWebhookRoutes,
  );

  const json = express.json({ limit: '2mb' });
  // Existing routes...
  app.use('/api/videos', json, videoRoutes);
}
```

## 6. Verify Zoom webhook signatures

The webhook controller should:

1. Read `req.body` as a `Buffer`.
2. Reject timestamps older than five minutes to reduce replay risk.
3. Compute Zoom’s `v0:{timestamp}:{rawBody}` HMAC SHA-256 signature.
4. Compare signatures with `crypto.timingSafeEqual`.
5. Parse JSON only after validation, except for the endpoint validation challenge.

Core verification logic:

```javascript
const crypto = require('crypto');

function verifyZoomSignature(req) {
  const timestamp = req.get('x-zm-request-timestamp');
  const supplied = req.get('x-zm-signature');
  if (!timestamp || !supplied) return false;

  const age = Math.abs(Date.now() / 1000 - Number(timestamp));
  if (!Number.isFinite(age) || age > 300) return false;

  const message = `v0:${timestamp}:${req.body.toString('utf8')}`;
  const digest = crypto
    .createHmac('sha256', process.env.ZOOM_WEBHOOK_SECRET_TOKEN)
    .update(message)
    .digest('hex');
  const expected = `v0=${digest}`;

  const left = Buffer.from(expected);
  const right = Buffer.from(supplied);
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}
```

For `endpoint.url_validation`, return:

```javascript
const encryptedToken = crypto
  .createHmac('sha256', process.env.ZOOM_WEBHOOK_SECRET_TOKEN)
  .update(payload.payload.plainToken)
  .digest('hex');

res.json({ plainToken: payload.payload.plainToken, encryptedToken });
```

## 7. Handle `recording.completed`

Select the desired MP4 and upsert a database record. Prefer `shared_screen_with_speaker_view` or `active_speaker`; fall back to the first non-audio MP4.

Use the Zoom recording file ID as `zoom_recording_id`. Zoom retries webhooks, so this unique value prevents duplicate videos.

```javascript
const video = await prisma.video.upsert({
  where: { zoom_recording_id: recordingFile.id },
  update: {},
  create: {
    title: meeting.topic || 'Recorded class',
    zoom_meeting_id: String(meeting.id),
    zoom_recording_id: recordingFile.id,
    access_tier: 'PREMIUM',
    status: 'PROCESSING',
  },
});
```

Return HTTP 200 quickly. Do not keep Zoom waiting while a large MP4 uploads.

For a first release, schedule the transfer after responding with `setImmediate`. For a reliable production release, enqueue a job in BullMQ/SQS and run a separate worker. An in-process upload can be lost when PM2 restarts or the VPS crashes.

## 8. Stream the recording to private S3

Use `@aws-sdk/lib-storage` multipart upload so the entire video is never loaded into memory.

```javascript
const { Readable } = require('stream');
const { S3Client } = require('@aws-sdk/client-s3');
const { Upload } = require('@aws-sdk/lib-storage');

const s3 = new S3Client({ region: process.env.AWS_REGION });

async function transferZoomRecording({ video, recordingFile, downloadToken }) {
  const response = await fetch(recordingFile.download_url, {
    headers: { Authorization: `Bearer ${downloadToken}` },
  });
  if (!response.ok || !response.body) {
    throw new Error(`Zoom download failed with ${response.status}`);
  }

  const key = `${process.env.AWS_S3_VIDEO_PREFIX || 'zoom-recordings'}/${video.id}/lesson.mp4`;
  const upload = new Upload({
    client: s3,
    params: {
      Bucket: process.env.AWS_S3_BUCKET_NAME,
      Key: key,
      Body: Readable.fromWeb(response.body),
      ContentType: 'video/mp4',
      CacheControl: 'private, max-age=3600',
    },
    queueSize: 4,
    partSize: 10 * 1024 * 1024,
  });

  await upload.done();
  await prisma.video.update({
    where: { id: video.id },
    data: { s3_key: key, status: 'DRAFT', processing_error: null },
  });
}
```

If transfer fails, set `status: 'FAILED'` and save a sanitized error message. Add an admin “Retry processing” action rather than requiring a new Zoom meeting.

## 9. Video API design

| Route | Access | Purpose |
|---|---|---|
| `GET /api/videos` | Student | Published videos available to the current student |
| `POST /api/videos/:id/playback` | Student | Verify access and issue a short-lived playback URL |
| `GET /api/videos/admin` | Admin | List all processing, draft, published, and failed videos |
| `PATCH /api/videos/:id` | Admin | Edit title, description, topic, tier, and status |
| `POST /api/videos/:id/retry` | Admin | Retry a failed transfer |
| `DELETE /api/videos/:id` | Admin | Remove the database row and S3 objects |

The student list response should contain metadata only, never the permanent S3 key or AWS credentials.

Playback authorization:

```javascript
if (video.status !== 'PUBLISHED') return res.status(404).json({ error: 'Video not found' });

const premiumActive = student.access_tier === 'PREMIUM'
  && (!student.premium_until || student.premium_until > new Date());

if (video.access_tier === 'PREMIUM' && !premiumActive) {
  return res.status(403).json({ error: 'Premium access required' });
}
```

Generate an S3 signed URL:

```javascript
const { GetObjectCommand } = require('@aws-sdk/client-s3');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');

const playbackUrl = await getSignedUrl(
  s3,
  new GetObjectCommand({
    Bucket: process.env.AWS_S3_BUCKET_NAME,
    Key: video.s3_key,
  }),
  { expiresIn: Number(process.env.VIDEO_SIGNED_URL_TTL_SECONDS || 900) },
);
```

For higher traffic, place CloudFront in front of private S3 and use signed CloudFront URLs or cookies. S3 signed URLs are acceptable for the initial launch.

## 10. Admin video management

Add a Videos item to the admin sidebar and a `VideoPanel` component with:

- Search by title or Zoom meeting ID.
- Status and access-tier filters.
- Thumbnail, duration, topic, status, tier, and created date.
- Edit title, description, topic, and access tier.
- Publish/unpublish action.
- Retry action for failed transfers.
- Delete action with confirmation.
- Server-side pagination.

New recordings should become `DRAFT` after upload. Never automatically publish a class recording without admin review.

## 11. Student video library

Replace the placeholder in `frontend/src/pages/StudentAreaPage.jsx` with data from `GET /api/videos`.

- Load metadata only when the Videos tab becomes active.
- Use server-side pagination or “Load more.”
- Filter or group videos by Study Topic.
- Request a playback URL only when Play is clicked.
- Show a spinner while the signed URL is generated.
- Start with `<video controls preload="metadata">`.
- Do not store signed URLs in localStorage.
- Request a fresh URL after expiry.

## 12. Nginx and security headers

The existing `/api/` proxy covers the webhook and video routes. Zoom-to-S3 transfer does not pass the MP4 body through Nginx.

Update Content Security Policy with specific media origins:

```text
media-src 'self' https://media.cbrucenclex.com https://YOUR_BUCKET.s3.amazonaws.com;
img-src 'self' data: blob: https://media.cbrucenclex.com;
```

Do not add `*` when the exact origin can be allowed.

## 13. Testing checklist

- Endpoint validation returns the correct token pair.
- Invalid signatures and old timestamps are rejected.
- Duplicate webhooks do not create duplicate videos.
- Audio-only files are ignored.
- Failed transfers set `FAILED`; successful transfers set `DRAFT`.
- Free students cannot request Premium playback URLs.
- Premium students receive short-lived playback URLs.
- Draft videos never appear in the student API.
- Expired URLs stop working.

Staging flow:

1. Record a short cloud meeting.
2. Confirm a `PROCESSING` row appears.
3. Confirm the MP4 appears under `zoom-recordings/` in S3.
4. Confirm the row becomes `DRAFT`.
5. Assign a topic and publish it.
6. Play it as a Premium student.
7. Confirm a Free student receives HTTP 403.

## 14. Deployment order

1. Add environment variables to the VPS.
2. Install the additional dependencies.
3. Apply the Prisma migration.
4. Deploy webhook, storage, API, and admin code.
5. Restart PM2.
6. Validate the Zoom webhook.
7. Run a short staging recording.

```bash
cd /var/www/nclex-hub
git pull
cd backend
npm ci
npx prisma migrate deploy
pm2 restart cbrucenclex-api --update-env
pm2 logs cbrucenclex-api --lines 100
```

## 15. Implementation phases

### Phase 1: Safe MVP

- Webhook verification and idempotent ingestion.
- Multipart transfer to private S3.
- Admin review and publishing.
- Signed S3 playback.
- Backend Premium enforcement.

### Phase 2: Reliability

- BullMQ/Redis or SQS worker.
- Automatic retry with exponential backoff.
- Thumbnail generation.
- CloudFront signed delivery.

### Phase 3: Streaming quality

- MediaConvert transcoding to HLS.
- Adaptive bitrate playback.
- Captions and transcripts.
- Watch-progress tracking and analytics.

Start with Phase 1. Do not introduce transcoding or HLS until secure MP4 ingestion, admin publishing, and subscription checks work end to end.
