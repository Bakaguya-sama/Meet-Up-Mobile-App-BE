# Shared image upload API

`POST /api/v1/media/uploads` uploads one public image asset to Cloudinary. The
endpoint requires a user access token and accepts `multipart/form-data` with a
single `file` field. Allowed formats are JPEG, PNG, and WebP; the maximum size
is 5 MiB. The backend checks the extension, declared MIME type, and file
signature before uploading.

Example response:

```json
{
  "url": "https://res.cloudinary.com/<cloud>/image/upload/...",
  "assetId": "mobile-meetup/uploads/images/<user-id>/<generated-id>",
  "mimeType": "image/jpeg",
  "format": "jpg",
  "bytes": 12345
}
```

For an avatar, pass the returned `url` as `avatarUrl` to
`PATCH /api/v1/auth/me`. Do not send the Cloudinary API secret to the client.
Chat and Moments attachments remain on their domain endpoints because they use
private Cloudinary assets and feature-specific authorization.
