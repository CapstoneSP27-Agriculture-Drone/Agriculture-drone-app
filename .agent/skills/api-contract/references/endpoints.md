# AgriDrone REST API Endpoints (`/api/v1`)

Single reference synchronized between `backend/` (`com.droneapp.*`) and `mobile/` (`src/api/*.ts`).
All authenticated endpoints require `Authorization: Bearer <supabase_access_token>`.

## Users & Auth (Flow 1)

| Method | Path | Auth | Request / Query | Response |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/users/me` | Auth | — | `UserResponse` |
| `PATCH` | `/users/me` | Auth | `UpdateProfileRequest` (`fullName`, `phone?`, `email?`, `avatarUrl?`, `province?`, `addressText?`) | `UserResponse` |
| `PUT` | `/users/me/kyc` | Auth | `SubmitKycRequest` (`fullName`, `idNumber`, `idFrontKey`, `idBackKey`, `selfieKey`) | `UserResponse` (`kycStatus`: `UNSUBMITTED\|RETRY_REQUIRED\|PENDING\|APPROVED\|REJECTED`, `kycFaceAttempts`, `kycMaxFaceAttempts=3`, `kycRemainingFaceAttempts`, `kycDateOfBirth`). Errors: `422 KYC_FIELD_MISMATCH` / `KYC_DOCUMENT_UNREADABLE` (with `fieldErrors`, no retry consumed), `400 NEW_SELFIE_REQUIRED`, `409 KYC_PENDING_MANUAL_REVIEW`, `409 DUPLICATE_ID_NUMBER` |
| `PUT` | `/users/me/push-token` | Auth | `{ expoPushToken: string }` (max 500) | `204 No Content` |
| `POST` | `/kyc/ai/extract-document` | Auth | `{ storageKey, expectedDocType }` | `OcrDocumentResult` (includes `date_of_birth`, normalized `YYYY-MM-DD`) |
| `POST` | `/kyc/ai/compare-faces` | Auth | `{ cccdFrontKey, selfieKey }` | `FaceCompareResult` |

## Uploads & Supabase Storage

| Method | Path | Auth | Request / Query | Response |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/uploads` | Auth | `{ base64: string }` or multipart | `{ url: string }` |
| `POST` | `/uploads/kyc` | Auth | `{ base64: string }` or multipart | `{ storageKey: string }` |
| `GET` | `/uploads/kyc/signed-url` | Auth | `?key=<storageKey>` | `{ url: string }` |

## Partner & Drone (Flow 1)

| Method | Path | Auth | Request / Query | Response |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/partner/me` | Auth | — | `PartnerMeResponse` |
| `POST` | `/partner-registration` | Auth (KYC `APPROVED`) | `SubmitFlightProfileRequest` | `PartnerMeResponse` |
| `PUT` | `/partner/profile` | `PARTNER`/`PILOT` | `SubmitFlightProfileRequest` | `PartnerMeResponse` |
| `GET` | `/partner/drones` | `PARTNER`/`PILOT` | — | `DroneResponse[]` |
| `GET` | `/partner/drones/{droneId}` | `PARTNER`/`PILOT` | — | `DroneResponse` |
| `POST` | `/partner/drones` | `PARTNER`/`PILOT` | `SubmitDroneRequest` | `DroneResponse` |
| `PUT` | `/partner/drones/{droneId}` | `PARTNER`/`PILOT` | `SubmitDroneRequest` | `DroneResponse` |

## Gardens & No-Fly Zones (Flow 2)

| Method | Path | Auth | Request / Query | Response |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/gardens` | Auth | `?status=DRAFT\|PENDING_REVIEW\|APPROVED\|REJECTED` | `GardenApiResponse[]` |
| `GET` | `/gardens/terrain-surcharge` | Auth | — | `{ rate }` (0.10 = +10% fly fee) |
| `GET` | `/gardens/{gardenId}` | Auth | — | `GardenApiResponse` |
| `POST` | `/gardens` | Auth | `SaveGardenPayload` | `GardenApiResponse` |
| `POST` | `/gardens/boundary-check` | Auth | `CheckBoundaryPayload` | `BoundaryCheckApiResponse` |
| `PATCH` | `/gardens/{gardenId}` | Auth | `SaveGardenPayload` | `GardenApiResponse`. Approved garden: changing boundary/crop/terrain reruns the submit checks and returns it to `PENDING_REVIEW`; other edits keep `APPROVED`; with an open order (`lockedByOrder`) only name/note, else `409 GARDEN_HAS_OPEN_ORDER` |
| `DELETE` | `/gardens/{gardenId}` | Auth | — | `204 No Content` |
| `POST` | `/gardens/{gardenId}/photos` | Auth | `AddGardenPhotoPayload` | `GardenPhotoApiResponse` |
| `DELETE` | `/gardens/{gardenId}/photos/{photoId}` | Auth | — | `204 No Content` |
| `POST` | `/gardens/{gardenId}/submit` | Auth | — | `GardenApiResponse` |
| `POST` | `/gardens/{gardenId}/withdraw` | Auth | — | `GardenApiResponse` (pending → draft) |
| `GET` | `/no-fly-zones` | Auth | — | `NoFlyZoneApiResponse[]` |

## Orders, Matching & Deposit Payments (Flow 3)

| Method | Path | Auth | Request Body | Response |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/orders` | Auth (Farmer) | `CreateOrderRequest` (`fieldId`, `flightDate` `YYYY-MM-DD`, `pesticideNote?`) | `201 Created` `OrderResponse` |
| `GET` | `/orders` | Auth | — | `OrderResponse[]` (farmer's orders or partner's accepted orders) |
| `GET` | `/orders/{orderId}` | Auth (Owner / Partner / Offered / `ADMIN`) | — | `OrderResponse` |
| `POST` | `/orders/{orderId}/confirm-deposit` | Auth (Farmer owner) | — | `DepositCheckoutResponse` |
| `POST` | `/orders/{orderId}/cancel` | Auth (Farmer owner / Assigned partner) | `CancelOrderRequest?` (`{ reason?: string }`) | `OrderResponse` |
| `GET` | `/partner/offers` | `PARTNER`/`PILOT` | — | `PartnerOfferResponse[]` |
| `POST` | `/partner/offers/{orderId}/accept` | `PARTNER`/`PILOT` | `AcceptOfferRequest` (`{ droneId: UUID }`) | `OrderResponse` |
| `POST` | `/webhooks/payments/{provider}` | Public (HMAC `X-Webhook-Signature`) | Raw JSON `{ paymentId, gatewayRef, amount, status }` | `WebhookResponse` |
| `POST` | `/payments/mock/{paymentId}/complete` | Auth (Farmer owner or `ADMIN`; only when `agridrone.payment.provider=mock`) | — | `WebhookResponse` |

### Flow 3 DTO Highlights

- **`OrderResponse`**: `id`, `orderCode`, `status`, `cancelReason`, `cancellationSource`, `cancellationReason`, `farmerId`, `farmerName`, `farmerPhone` (`null` until `phonesUnlocked=true`), `fieldId`, `fieldName`, `cropGroup`, `cropType`, `difficultTerrain`, `areaHa`, `serviceProvince`, `fieldAddress`, `serviceLat`, `serviceLng`, `flightDate`, `pesticideNote`, `partnerId`, `partnerDisplayName`, `partnerPhone` (`null` until `phonesUnlocked=true`), `droneId`, `droneModelName`, `droneSerialNumber`, `matchingRoundNo`, `offeredPartnerCount` (current round), `pricing` (`distanceKm`, `flyFee`, `travelFee`, `surcharge`, `quotedTotal`, `depositAmount`, `estimatedFlightKm`), `contract` (`id`, `contractNo`, `status`, `contentSnapshot`, `contentHash`, `totalAmount`, `partnerSignedAt`, `farmerSignedAt`, `confirmedAt`, `expiresAt`), `payments[]`, `phonesUnlocked`, `offerExpiresAt`, `holdExpiresAt`, `depositPaidAt`, `contractConfirmedAt`, `matchedAt`, `cancelledAt`, `createdAt`, `updatedAt`.
- **`PartnerOfferResponse`**: `offerId`, `orderId`, `orderCode`, `offerStatus`, `fieldId`, `fieldName`, `cropGroup`, `cropType`, `difficultTerrain`, `areaHa`, `province`, `addressText`, `serviceLat`, `serviceLng`, `flightDate`, `pesticideNote`, `distanceKm`, `estimatedEarning`, `offeredAt`, `offerExpiresAt`, `eligibleDrones[]`.
- **`DepositCheckoutResponse`**: `paymentId`, `orderId`, `orderCode`, `amount`, `provider`, `gatewayRef`, `checkoutUrl`, `holdExpiresAt`.
- **`WebhookResponse`**: `processed`, `duplicate`, `outcome`, `orderId`, `orderStatus`.

### Flow 3 Error Codes (`ApiError.code`)

| HTTP | Code | Meaning |
| :--- | :--- | :--- |
| `400` | `LEAD_TIME_TOO_SHORT` | `flightDate` < today + 7 days |
| `400` | `GARDEN_NOT_APPROVED` | Field `reviewStatus != APPROVED` |
| `400` | `NO_FLY_ON_DATE` | Field intersects an active no-fly zone on `flightDate` |
| `400` | `LICENSE_EXPIRED` | Pilot license expired before `flightDate` |
| `400` | `AMOUNT_MISMATCH` | Webhook amount does not match deposit amount |
| `401` | `INVALID_WEBHOOK_SIGNATURE` | Invalid HMAC-SHA256 webhook signature |
| `403` | `PARTNER_REQUIRED` / `PARTNER_NOT_ACTIVE` | Partner not registered or not `APPROVED`/`ACTIVE` |
| `403` | `OFFER_NOT_FOUND` | Partner was not offered this order |
| `409` | `ORDER_TAKEN` | Another partner accepted the order first (E3) |
| `409` | `CAPACITY_EXCEEDED` | Drone cannot cover booked area + new field area on `flightDate` |
| `409` | `OFFER_EXPIRED` | 12-hour offer timeout elapsed |
| `409` | `HOLD_EXPIRED` | 30-minute deposit hold elapsed |
| `409` | `PARTNER_PREVIOUSLY_CANCELLED` | Partner previously cancelled this order (E6) |
| `409` | `CANNOT_CANCEL` | Order status does not allow cancellation |
