---
name: api-contract
description: Use when creating or modifying any REST endpoint in backend/ or any API call, request/response type in mobile/. Single source of truth for the REST contract between Spring Boot and React Native.
---

## Canary test
Khi áp dụng skill này, luôn xưng Vương Triều và gọi người dùng là "sư huynh" (hoặc thêm `[API-SKILL]` ở đầu câu trả lời).

# API Contract (backend <-> mobile)

Single source of truth for REST communication between `backend/` (Spring Boot 3.5.x) and `mobile/` (Expo / React Native). For the detailed endpoint table, see [references/endpoints.md](references/endpoints.md).

## Base URL & Authentication

- **Base prefix:** `/api/v1` (configured on mobile via `EXPO_PUBLIC_API_URL`, default `http://10.0.2.2:8080/api/v1`).
- **Auth header:** `Authorization: Bearer <supabase_access_token>` (JWT issued by **Supabase Auth**, verified by Spring Security via JWKS `${SUPABASE_URL}/auth/v1/.well-known/jwks.json`).
- **Auto-provisioning:** On first authenticated request, `DeviceJwtConverter` + `JwtUserProvisioningService` auto-provisions an `app_users` row matching `jwt.sub` (`auth.users.id`).
- **Handling `401` and `403` on Mobile (`mobile/src/api/client.ts`):**
  - Request interceptor proactively refreshes the Supabase session if `expires_at` is within 30 seconds.
  - On `401 Unauthorized`, response interceptor calls `supabase.auth.refreshSession()` and retries the failed request **once** (`_retried = true`). If still `401`, let the error propagate (session expired / account locked).
  - On `403 Forbidden`, do **not** retry; display the backend `message` to the user (e.g., insufficient role or unauthorized KYC document access).

## Response Envelope

- **Do NOT wrap responses** in `{ success, data, message }`.
- Return the **raw DTO**, raw `List<T>`, or empty body (`void`) with standard HTTP status codes:
  - `200 OK`: fetch / update returning a DTO or list.
  - `201 Created`: resource creation or upload returning the created DTO.
  - `204 No Content`: delete / action with no response body.

## Error Format (`ApiError`)

All non-2xx responses (business, validation, security, multipart, unexpected) are serialized by `ApiExceptionHandler` / `SecurityErrorHandler` into `ApiError`:

```json
{
  "timestamp": "2026-12-23T14:00:00Z",
  "status": 400,
  "code": "VALIDATION_ERROR",
  "message": "Please check the submitted fields.",
  "path": "/api/v1/users/me/kyc",
  "fieldErrors": {
    "idNumber": "must not be blank"
  }
}
```

- `fieldErrors` is a JSON **object** (`Record<string, string>` / `Map<String, String>`), empty `{}` when not a field validation error.
- Mobile branches on HTTP status + `code` (`SCREAMING_SNAKE_CASE`) and formats user-facing errors via `extractApiErrorMessage()` in `mobile/src/api/partner.ts`.

## Pagination, Dates & File Formats

- **IDs:** UUID strings (`xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx`).
- **Timestamps:** ISO-8601 UTC strings (`2026-12-23T14:00:00Z`).
- **Date-only fields** (`dateOfBirth`, `licenseIssuedDate`, `licenseExpiryDate`, `registrationExpiryDate`): ISO date string **`YYYY-MM-DD`** in all API requests/responses (mobile displays `DD/MM/YYYY` in UI only).
- **Pagination:**
  - Admin list endpoints currently return `{ "items": [], "page": 0, "size": 20, "totalElements": 0, "totalPages": 0 }` (`AdminUserService.UserPage` / `PageResponse<T>`).
  - Infinite-scroll feeds (when total count is not needed): `{ "items": [], "page": 0, "size": 20, "hasNext": false }`.
- **Image Uploads (Supabase Storage, max 10 MB, JPEG/PNG/WebP/HEIC verified by magic bytes):**
  - **Public images** (`POST /api/v1/uploads`): accepts `multipart/form-data` (`file`) **or** `application/json` (`{ "base64": "..." }` fallback for Expo Go). Returns `201`: `{ "url": "https://<ref>.supabase.co/storage/v1/object/public/agridrone-public/photos/<uuid>.<ext>" }`.
  - **Private KYC / License images** (`POST /api/v1/uploads/kyc`): accepts `multipart/form-data` (`file`) **or** `application/json` (`{ "base64": "..." }`). Returns `201`: `{ "storageKey": "kyc/<userId>/<uuid>.<ext>" }`.
  - **Private image viewing** (`GET /api/v1/uploads/kyc/signed-url?key=<storageKey>`): owner or `ADMIN` only. Returns `200`: `{ "url": "https://<ref>.supabase.co/storage/v1/object/sign/agridrone-kyc/..." }` (TTL 3600s).

## Core Endpoint Groups

Full table in [references/endpoints.md](references/endpoints.md):
- **Health:** `/api/v1/ping`
- **Current User & KYC:** `/api/v1/users/me`, `/api/v1/users/me/kyc`
- **Partner Registration & Fleet:** `/api/v1/partner-registration`, `/api/v1/partner/me`, `/api/v1/partner/profile`, `/api/v1/partner/drones/**`
- **Uploads (Supabase Storage):** `/api/v1/uploads`, `/api/v1/uploads/kyc`, `/api/v1/uploads/kyc/signed-url`
- **Admin Moderation:** `/api/v1/admin/users/**`, `/api/v1/admin/kyc`, `/api/v1/admin/partners/**`, `/api/v1/admin/drones/{droneId}/review`, `/api/v1/admin/documents/view`

## Change Procedure

1. Update backend DTO (`module/<domain>/dto/`) and controller endpoint.
2. Update matching TypeScript interfaces and functions in `mobile/src/api/`.
3. Update [references/endpoints.md](references/endpoints.md) if routes or payloads changed.
4. Verify both sides before finishing: `.\mvnw.cmd test` in `backend/` and `npx tsc --noEmit` in `mobile/`.
