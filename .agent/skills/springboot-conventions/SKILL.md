---
name: springboot-conventions
description: Use when creating or modifying any Java code under backend/ (controllers, services, repositories, entities, DTOs, exception handling, validation, migrations, tests). Enforces AgriDrone backend conventions and prevents drift between modules.
---

## Canary test 
Khi áp dụng skill này, luôn xưng Triển Chiêu và gọi người dùng là "sư huynh" (hoặc thêm `[BE-SKILL]` ở đầu câu trả lời).

# Spring Boot Conventions (AgriDrone Backend)

Repository-specific conventions for `backend/` (Spring Boot 3.5 / Java 21, no Lombok). Every rule below reflects the canonical pattern in this repo; for full code templates, see [references/examples.md](references/examples.md).

## Quick Reference

| Area | Canonical Rule | Reference File |
|---|---|---|
| Module layout | `com.droneapp.module.<domain>.{controller,dto,entity,enums,repository,service}` | `backend/src/main/java/com/droneapp/module/iam/` |
| Shared code | `com.droneapp.shared.{config,controller,exception,storage,util,web}` | `backend/src/main/java/com/droneapp/shared/` |
| DTOs | Java `record` grouped in `public final class <Domain>Dtos` inside `dto/` | `backend/src/main/java/com/droneapp/module/iam/dto/AuthDtos.java` |
| Entities | Plain JPA `@Entity` (no Lombok), `UUID.randomUUID()` PK, domain methods | `backend/src/main/java/com/droneapp/module/iam/entity/User.java` |
| Auth principal | Extract caller via `Actor.of(auth)` in controller, pass `Actor` to service | `backend/src/main/java/com/droneapp/module/admin/controller/AdminUserController.java` |
| Errors | Throw `ApiException(HttpStatus, CODE, message)` -> `ApiError` JSON | `backend/src/main/java/com/droneapp/shared/exception/ApiExceptionHandler.java` |
| Responses | Raw DTO / `List<T>` / `void` + `@ResponseStatus` (no `{ data }` wrapper) | `backend/src/main/java/com/droneapp/module/iam/controller/AuthController.java` |
| Pagination | `PageResponse<T>` (`items, page, size, totalElements, totalPages`) or `HistoryPage` (`hasNext`) | *(convention for new modules — no shared DTO file yet)* |
| Migrations | Flyway `V<n>__<snake_case>.sql` in `resources/db/migration/` | `backend/src/main/resources/db/migration/V1__schema_init.sql` |

## Package structure

- Place every business feature under `com.droneapp.module.<domain>` (`iam`, `admin`, `catalog`, `farm`, `partner`, `pricing`, `order`, `payment`, `execution`) using only the sub-packages it needs: `controller`, `dto`, `entity`, `enums`, `repository`, `service` — example: `backend/src/main/java/com/droneapp/module/iam/`.
- Place cross-cutting infrastructure under `com.droneapp.shared.<area>` (`config`, `controller`, `exception`, `storage`, `util`, `web`) — example: `backend/src/main/java/com/droneapp/shared/config/SecurityConfig.java`.
- Keep all HTTP endpoints under `/api/v1/...` — example: `backend/src/main/java/com/droneapp/module/iam/controller/AuthController.java`.

## Layering rules

- **Controllers are thin**: resolve the caller with `Actor.of(auth)` (or `@AuthenticationPrincipal Jwt` only in `AuthController`), delegate immediately to a service, and return the DTO — example: `backend/src/main/java/com/droneapp/module/iam/controller/UserController.java`.
- **Exception for simple read-only endpoints**: direct read-only repository/cache access in a controller is allowed only for pure lookup endpoints with `@Transactional(readOnly = true)` *(convention for new read-only lookup controllers)*.
- **Constructor injection only**: declare `private final` dependencies and an explicit constructor (no field `@Autowired`, no Lombok) — example: `backend/src/main/java/com/droneapp/module/iam/controller/AuthController.java`.
- **Role checks**: annotate role-restricted controllers with `@PreAuthorize("hasRole('ADMIN')")`, `@PreAuthorize("hasRole('PARTNER')")`, or `@PreAuthorize("hasRole('PILOT')")` at the class level, and enforce ownership/fine-grained checks inside the service using `Actor` — example: `backend/src/main/java/com/droneapp/module/admin/controller/AdminUserController.java`.
- **Order status transitions**: when implementing order workflows, mutate `ServiceOrder.status` only through a dedicated state-machine service and record every transition in `order_status_history` *(convention for new `module.order` services — no state machine class yet)*.
- **Time source**: inject `java.time.Clock` instead of calling `Instant.now()` in services so tests can control time with `TestClock` — example: `backend/src/main/java/com/droneapp/module/admin/service/AdminUserService.java`.

## DTO / Entity

- **DTOs are Java `record`s** grouped inside a `public final class <Domain>Dtos` with a `private` constructor in `module.<domain>.dto` — example: `backend/src/main/java/com/droneapp/module/iam/dto/AuthDtos.java`.
  - Standalone top-level `record` in `dto/` is acceptable only when shared across multiple modules (e.g., `UserResponse`) — example: `backend/src/main/java/com/droneapp/module/iam/dto/UserResponse.java`.
  - Do **not** add new DTO records inside Controllers or Services (legacy files like `AdminUserController` / `AdminUserService` still have inner records; new code goes in `dto/`).
- **Entities**:
  - Plain JPA classes with `protected` no-arg constructor, explicit getters, and intention-revealing mutators (`rename`, `updateProfile`, `changeStatus`) instead of public setters — example: `backend/src/main/java/com/droneapp/module/iam/entity/User.java`.
  - Assign `this.id = UUID.randomUUID()` in the constructor (no `@GeneratedValue`); use shared PK `userId` only for 1:1 user extensions — example: `backend/src/main/java/com/droneapp/module/partner/entity/PartnerProfile.java`.
  - Store enums with `@Enumerated(EnumType.STRING)` and `SCREAMING_SNAKE_CASE` values — example: `backend/src/main/java/com/droneapp/module/order/enums/OrderStatus.java`.
  - Place domain enums in `module.<domain>.enums` (avoid nested enums inside entities).
  - Map PostgreSQL `VARCHAR(n)` columns with `@Column(name = "...", length = n)` (do not use SQL `CHAR(n)` / `columnDefinition = "CHAR(...)"` so Hibernate 6 `ddl-auto: validate` stays clean). Map `JSONB` columns with `@JdbcTypeCode(SqlTypes.JSON)` and DB-generated columns (e.g. `area_m2`) with `insertable = false, updatable = false` — example: `backend/src/main/java/com/droneapp/module/farm/entity/Field.java`.
- **Response shape**:
  - Return raw DTOs, `List<T>`, or `void` with `@ResponseStatus(HttpStatus.CREATED)` / `HttpStatus.NO_CONTENT` — example: `backend/src/main/java/com/droneapp/shared/storage/UploadController.java`, `backend/src/main/java/com/droneapp/module/iam/controller/AuthController.java`.
  - Use `ResponseEntity<T>` only when status/headers vary dynamically (e.g., 200 vs 204 or binary `byte[]`).
  - For paginated endpoints: standardize on a `PageResponse<T>` (`items, page, size, totalElements, totalPages`) when total counts are needed, or `HistoryPage<T>` (`items, page, size, hasNext`) for infinite-scroll feeds *(convention for new modules)*.

## Validation & errors

- **Request bodies**: annotate DTO record components with Jakarta constraints (`@NotBlank`, `@NotNull`, `@Size`, `@DecimalMin/@DecimalMax`, `@Valid`) and put `@Valid @RequestBody` on controller parameters — example: `backend/src/main/java/com/droneapp/module/iam/dto/AuthDtos.java`.
- **Query params**: annotate the controller class with `@Validated` and put `@Min`/`@Max` directly on `@RequestParam` — example: `backend/src/main/java/com/droneapp/module/admin/controller/AdminUserController.java`.
- **Business errors**: throw `new ApiException(HttpStatus.<STATUS>, "SCREAMING_SNAKE_CODE", "Human message")` — example: `backend/src/main/java/com/droneapp/module/admin/service/AdminUserService.java`.
- **Error envelope**: never build custom error maps; let `ApiExceptionHandler` and `SecurityErrorHandler` serialize `ApiError(timestamp, status, code, message, path, fieldErrors)` — example: `backend/src/main/java/com/droneapp/shared/exception/ApiError.java`.
- **Binary/upload validation**: inspect magic bytes via `ImageSniffer.detect(bytes)` instead of trusting client `Content-Type` — example: `backend/src/main/java/com/droneapp/shared/storage/UploadController.java`.

## Persistence

- All schema changes go through versioned Flyway SQL migrations `V<next>__<description>.sql` in `backend/src/main/resources/db/migration/` — example: `backend/src/main/resources/db/migration/V1__schema_init.sql`.
- Use `@Version` for optimistic locking on concurrent aggregates (`ServiceOrder`, `EscrowHold`, `PartnerWallet`, `User`, `PartnerProfile`, `Drone`) and pessimistic `lockById` repository queries when mutating critical state — example: `backend/src/main/java/com/droneapp/module/order/entity/ServiceOrder.java`, `backend/src/main/java/com/droneapp/module/partner/repository/PartnerProfileRepository.java`.
- Mark read-only service methods with `@Transactional(readOnly = true)` — example: `backend/src/main/java/com/droneapp/module/iam/service/UserService.java`.

## Testing

- Unit tests mirror the domain under `backend/src/test/java/com/droneapp/<domain>/` — example: `backend/src/test/java/com/droneapp/iam/EsmsOtpSenderTest.java`, `backend/src/test/java/com/droneapp/storage/SupabaseObjectStorageTest.java`.
- For end-to-end API flows, use Testcontainers PostgreSQL + PostGIS under `backend/src/test/java/com/droneapp/flow/` *(convention for new integration tests — no flow test classes yet)*.
- Use `TestClock` from `com.droneapp.support` for deterministic time assertions — example: `backend/src/test/java/com/droneapp/support/TestClock.java`.

## Do not

- **Do not add Lombok** (`@Data`, `@Builder`, `@RequiredArgsConstructor`) — the repo intentionally uses Java 21 `record`s and explicit constructors.
- **Do not wrap responses** in `{ success, data, message }` — clients expect raw DTOs and `ApiError` on non-2xx.
- **Do not define new DTOs inside Controllers or Services** or duplicate pagination records like `AdminUserService.UserPage` — put them in `module.<domain>.dto`.
- **Do not return JPA `@Entity` instances** from controllers.
- **Do not throw raw `IllegalStateException` / `IllegalArgumentException` for expected client errors** — they map to `500 INTERNAL_ERROR` in `ApiExceptionHandler`; throw `ApiException` instead.
- **Do not hardcode fees, commission rates, or matching parameters** in Java — read them from pricing config tables (`TravelFeeConfig`, `CommissionConfig`, `ComboDiscountRule`, `MatchingPolicy`).
- **Do not change DTO field names or nullability** without updating the matching TypeScript interface in `mobile/src/api/*.ts`.
