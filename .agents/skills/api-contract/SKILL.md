---
name: api-contract
description: Use when creating or modifying any REST endpoint in backend/ or any API call, request/response type in mobile/. Defines the shared request/response contract between Spring Boot and React Native.
---

## Canary test
Khi áp dụng skill này, luôn xưng Vương Triều và gọi người dùng là "sư huynh" (hoặc thêm `[API-SKILL]` ở đầu câu trả lời).


# API Contract (backend <-> mobile)

Single source of truth for REST communication between `backend/` (Spring Boot 3.5) and `mobile/` (React Native / Expo).

## Base
- All REST endpoints are prefixed with `/api/v1/`.
- Authentication uses `Authorization: Bearer <jwt>` header (JSON Web Token signed by backend).
- `Content-Type` is `application/json` (except binary/file upload endpoints using `multipart/form-data`).
- Timestamps use ISO-8601 UTC strings (e.g., `2026-12-17T10:30:00Z`).
- IDs are UUID strings.

## Response envelope
- **Do NOT wrap responses** in `{ success, data, message }`.
- Return the **raw DTO**, raw `List<T>`, or empty body (`void`) paired with the appropriate HTTP status code:
    - `200 OK`: fetch / update returning a DTO or list.
    - `201 Created`: resource creation returning the created DTO (or empty body).
    - `204 No Content`: delete / action with no response body.

## Error format
All non-2xx responses are serialized by `ApiExceptionHandler` / `SecurityErrorHandler` into `ApiError`:

```json
{
  "timestamp": "2026-12-17T10:30:00Z",
  "status": 400,
  "code": "VALIDATION_ERROR",
  "message": "Human readable error message",
  "path": "/api/v1/...",
  "fieldErrors": []
}
```

- Client code checks HTTP status code and `code` (`SCREAMING_SNAKE_CASE`) for branching logic, and displays `message` (or `fieldErrors`) to the user.

## Pagination
- Standard paginated endpoints use `PageResponse<T>`:

```json
{
  "items": [],
  "page": 0,
  "size": 20,
  "totalElements": 0,
  "totalPages": 0
}
```

- Infinite-scroll feeds (when total count is not needed) use `HistoryPage<T>`:

```json
{
  "items": [],
  "page": 0,
  "size": 20,
  "hasNext": false
}
```

## Change procedure
1. Update backend DTO (`module/<domain>/dto/<Domain>Dtos.java`) and controller endpoint.
2. Update matching TypeScript interfaces and API functions under `mobile/src/api/`.
3. Verify compilation/tests on both sides (`./mvnw test-compile` in `backend/`, `npx tsc --noEmit` in `mobile/`).