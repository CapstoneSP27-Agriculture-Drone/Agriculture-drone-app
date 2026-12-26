# AgriDrone REST Endpoints Reference

Base URL: `/api/v1` (all protected endpoints require `Authorization: Bearer <supabase_access_token>`).

## 1. Health

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/v1/ping` | Public | Health check |

## 2. Current User & KYC (`UserController`)

| Method | Path | Auth | Request / Response |
|---|---|---|---|
| `GET` | `/api/v1/users/me` | Authenticated | Returns `UserResponse` (`id`, `fullName`, `phone`, `email`, `avatarUrl`, `role`, `appRole`, `status`, `kycStatus`, `kycIdNumber`, `kycFrontKey`, `kycBackKey`, `kycSelfieKey`, `kycNote`, `kycReviewedAt`, `province`, `addressText`, `createdAt`) |
| `PATCH` | `/api/v1/users/me` | Authenticated | Body: `{ fullName (required, <=100), email?, avatarUrl?, province?, addressText? }` -> `UserResponse` |
| `PUT` | `/api/v1/users/me/kyc` | Authenticated | Body: `{ fullName, idNumber, idFrontKey, idBackKey, selfieKey }` -> `UserResponse` (`kycStatus` becomes `PENDING`) |

## 3. Partner Registration & Drones (`PartnerRegistrationController`, `PartnerController`)

| Method | Path | Auth | Request / Response |
|---|---|---|---|
| `POST` | `/api/v1/partner-registration` | Authenticated (KYC `APPROVED` required) | Body: `SubmitFlightProfileRequest` (dates in `YYYY-MM-DD`, `licenseStorageKey` from `/uploads/kyc`) -> `201 PartnerMeResponse` |
| `GET` | `/api/v1/partner/me` | Authenticated | Returns `PartnerMeResponse` (`registered`, `stateLabel`, `verificationStatus`, `operationalStatus`, `license`, `drones`, `expiryWarnings`) |
| `PUT` | `/api/v1/partner/profile` | `PARTNER` / `PILOT` | Body: `SubmitFlightProfileRequest` -> `PartnerMeResponse` |
| `GET` | `/api/v1/partner/drones` | `PARTNER` / `PILOT` | Returns `List<DroneResponse>` |
| `POST` | `/api/v1/partner/drones` | `PARTNER` / `PILOT` | Body: `SubmitDroneRequest` -> `201 DroneResponse` |
| `GET` | `/api/v1/partner/drones/{droneId}` | `PARTNER` / `PILOT` | Returns `DroneResponse` |
| `PUT` | `/api/v1/partner/drones/{droneId}` | `PARTNER` / `PILOT` | Body: `SubmitDroneRequest` -> `DroneResponse` |

## 4. File Uploads — Supabase Storage (`UploadController`)

| Method | Path | Auth | Content-Type / Response |
|---|---|---|---|
| `POST` | `/api/v1/uploads` | Authenticated | `multipart/form-data` (`file`) or `application/json` (`{ base64 }`) -> `201 { url }` (public HTTPS URL in `agridrone-public`) |
| `POST` | `/api/v1/uploads/kyc` | Authenticated | `multipart/form-data` (`file`) or `application/json` (`{ base64 }`) -> `201 { storageKey }` (private key `kyc/{userId}/{uuid}.{ext}` in `agridrone-kyc`) |
| `GET` | `/api/v1/uploads/kyc/signed-url?key=...` | Owner or `ADMIN` | Returns `200 { url }` (short-lived Supabase Signed URL, TTL 3600s) |

## 5. Admin Moderation (`AdminUserController`, `AdminPartnerController`)

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/v1/admin/users?page=0&size=20` | `ADMIN` | Paginated user list (`items, page, size, totalElements, totalPages`) |
| `GET` | `/api/v1/admin/kyc?status=&page=0&size=20` | `ADMIN` | Paginated KYC queue filtered by `KycStatus` |
| `GET` | `/api/v1/admin/users/{id}` | `ADMIN` | User detail (`UserResponse`) |
| `PATCH` | `/api/v1/admin/users/{id}/status` | `ADMIN` | Change `AccountStatus` (`ACTIVE` / `LOCKED` / `PENDING`) |
| `POST` | `/api/v1/admin/users/{id}/kyc-review` | `ADMIN` | Approve or reject user KYC with note |
| `GET` | `/api/v1/admin/partners` | `ADMIN` | List partner profiles |
| `GET` | `/api/v1/admin/partners/{partnerId}` | `ADMIN` | Partner profile detail |
| `POST` | `/api/v1/admin/partners/{partnerId}/review` | `ADMIN` | Approve or reject partner flight profile |
| `PATCH` | `/api/v1/admin/partners/{partnerId}/operational-status` | `ADMIN` | Update partner operational status |
| `POST` | `/api/v1/admin/drones/{droneId}/review` | `ADMIN` | Approve or reject drone registration |
| `GET` | `/api/v1/admin/documents/view?key=...` | `ADMIN` | Stream private KYC/license document bytes |
