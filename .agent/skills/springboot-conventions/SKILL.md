---
name: springboot-conventions
description: Use when creating or modifying any Java code under backend/ (controllers, services, repositories, entities, DTOs, exception handling, validation, migrations, tests). Enforces Fix&Go backend conventions and prevents drift between modules.
---

# Spring Boot Conventions (Fix&Go Backend)

Repository-specific conventions for `backend/` (Spring Boot 3.5 / Java 21, no Lombok). Every rule below reflects the canonical pattern in this repo; for full code templates, see [references/examples.md](references/examples.md).

## Quick Reference

| Area | Canonical Rule | Reference File |
|---|---|---|
| Module layout | `com.droneapp.module.<domain>.{controller,dto,entity,enums,repository,service}` | `backend/src/main/java/com/fixgo/module/order/` |
| Shared code | `com.droneapp.shared.{config,controller,exception,storage,util,web}` | `backend/src/main/java/com/fixgo/shared/` |
| DTOs | Java `record` grouped in `public final class <Domain>Dtos` inside `dto/` | `backend/src/main/java/com/fixgo/module/order/dto/OrderDtos.java` |
| Entities | Plain JPA `@Entity` (no Lombok), `UUID.randomUUID()` PK, domain methods | `backend/src/main/java/com/fixgo/module/order/entity/RescueOrder.java` |
| Auth principal | Extract caller via `Actor.of(auth)` in controller, pass `Actor` to service | `backend/src/main/java/com/fixgo/module/order/controller/OrderController.java` |
| Errors | Throw `ApiException(HttpStatus, CODE, message)` -> `ApiError` JSON | `backend/src/main/java/com/fixgo/shared/exception/ApiExceptionHandler.java` |
| Responses | Raw DTO / `List<T>` / `void` + `@ResponseStatus` (no `{ data }` wrapper) | `backend/src/main/java/com/fixgo/module/partner/controller/PartnerController.java` |
| Pagination | `PageResponse<T>` (`items, page, size, totalElements, totalPages`) or `HistoryPage` (`hasNext`) | `backend/src/main/java/com/fixgo/module/admin/dto/AdminDtos.java` |
| Migrations | Flyway `V<n>__<snake_case>.sql` in `resources/db/migration/` | `backend/src/main/resources/db/migration/V8__customer_order_read_indexes.sql` |

## Package structure

- Place every business feature under `com.droneapp.module.<domain>` using only the sub-packages it needs: `controller`, `dto`, `entity`, `enums`, `repository`, `service` — example: `backend/src/main/java/com/fixgo/module/partner/`.
- Place cross-cutting infrastructure under `com.droneapp.shared.<area>` (`config`, `controller`, `exception`, `storage`, `util`, `web`) — example: `backend/src/main/java/com/fixgo/shared/config/SecurityConfig.java`.
- Keep all HTTP endpoints under `/api/v1/...` — example: `backend/src/main/java/com/fixgo/module/iam/controller/AuthController.java`.

## Layering rules

- **Controllers are thin**: resolve the caller with `Actor.of(auth)` (or `@AuthenticationPrincipal Jwt` only in `AuthController`), delegate immediately to a service, and return the DTO — example: `backend/src/main/java/com/fixgo/module/order/controller/OrderController.java`.
- **Exception for simple read-only endpoints**: direct read-only repository/cache access in a controller is allowed only for pure lookup endpoints with `@Transactional(readOnly = true)` — example: `backend/src/main/java/com/fixgo/module/pricing/controller/PricingController.java`.
- **Constructor injection only**: declare `private final` dependencies and an explicit constructor (no field `@Autowired`, no Lombok) — example: `backend/src/main/java/com/fixgo/module/partner/controller/PartnerController.java`.
- **Role checks**: annotate admin/partner-only controllers with `@PreAuthorize("hasRole('ADMIN')")` or `@PreAuthorize("hasRole('PARTNER')")` at the class level, and enforce ownership/fine-grained checks inside the service using `Actor` — example: `backend/src/main/java/com/fixgo/module/admin/controller/AdminDashboardController.java`.
- **Order status transitions**: mutate `RescueOrder.status` only through `OrderStateMachine` — example: `backend/src/main/java/com/fixgo/module/order/service/OrderStateMachine.java`.
- **Time source**: inject `java.time.Clock` instead of calling `Instant.now()` in services so tests can control time with `TestClock` — example: `backend/src/main/java/com/fixgo/module/admin/service/AdminUserService.java`.

## DTO / Entity

- **DTOs are Java `record`s** grouped inside a `public final class <Domain>Dtos` with a `private` constructor in `module.<domain>.dto` — example: `backend/src/main/java/com/fixgo/module/partner/dto/PartnerDtos.java`.
  - Standalone top-level `record` in `dto/` is acceptable only when shared across multiple modules (e.g., `UserResponse`) — example: `backend/src/main/java/com/fixgo/module/iam/dto/UserResponse.java`.
  - Do **not** add new DTO records inside Controllers or Services (legacy files like `ServiceCatalogController`, `ReviewController`, `AdminUserService`, `AdminKycService`, `DemoBotService` have them; new code goes in `dto/`).
- **Entities**:
  - Plain JPA classes with `protected` no-arg constructor, explicit getters, and intention-revealing mutators (`rename`, `updateProfile`, `changeStatus`) instead of public setters — example: `backend/src/main/java/com/fixgo/module/iam/entity/User.java`.
  - Assign `this.id = UUID.randomUUID()` in the constructor (no `@GeneratedValue`); use shared PK `userId` only for 1:1 user extensions — example: `backend/src/main/java/com/fixgo/module/partner/entity/PartnerProfile.java`.
  - Store enums with `@Enumerated(EnumType.STRING)` and `SCREAMING_SNAKE_CASE` values — example: `backend/src/main/java/com/fixgo/module/order/enums/OrderStatus.java`.
  - Place domain enums in `module.<domain>.enums` (avoid adding new nested enums inside entities like `Quote.Status`).
- **Response shape**:
  - Return raw DTOs, `List<T>`, or `void` with `@ResponseStatus(HttpStatus.CREATED)` / `HttpStatus.NO_CONTENT` — example: `backend/src/main/java/com/fixgo/module/partner/controller/InvitationController.java`.
  - Use `ResponseEntity<T>` only when status/headers vary dynamically (e.g., 200 vs 204 or binary `byte[]`) — example: `backend/src/main/java/com/fixgo/module/order/controller/CustomerOrderReadController.java`.
  - For paginated endpoints: use `AdminDtos.PageResponse<T>` (`items, page, size, totalElements, totalPages`) when total counts are needed, or `HistoryPage` (`items, page, size, hasNext`) for infinite-scroll feeds — example: `backend/src/main/java/com/fixgo/module/order/dto/CustomerOrderReadDtos.java`.
  - Strip contact/location fields on terminal orders via `OrderResponse.withoutPartnerContact()` / `withoutCustomerContact()` — example: `backend/src/main/java/com/fixgo/module/order/dto/OrderDtos.java`.

## Validation & errors

- **Request bodies**: annotate DTO record components with Jakarta constraints (`@NotBlank`, `@NotNull`, `@Size`, `@DecimalMin/@DecimalMax`, `@Valid`) and put `@Valid @RequestBody` on controller parameters — example: `backend/src/main/java/com/fixgo/module/order/dto/QuoteDtos.java`.
- **Query params**: annotate the controller class with `@Validated` and put `@Min`/`@Max` directly on `@RequestParam` — example: `backend/src/main/java/com/fixgo/module/admin/controller/AdminDashboardController.java`.
- **Business errors**: throw `new ApiException(HttpStatus.<STATUS>, "SCREAMING_SNAKE_CODE", "Human message")` — example: `backend/src/main/java/com/fixgo/module/admin/service/AdminUserService.java`.
- **Error envelope**: never build custom error maps; let `ApiExceptionHandler` and `SecurityErrorHandler` serialize `ApiError(timestamp, status, code, message, path, fieldErrors)` — example: `backend/src/main/java/com/fixgo/shared/exception/ApiError.java`.
- **Binary/upload validation**: inspect magic bytes via `ImageSniffer.detect(bytes)` instead of trusting client `Content-Type` — example: `backend/src/main/java/com/fixgo/shared/storage/UploadController.java`.

## Persistence

- All schema changes go through versioned Flyway SQL migrations `V<next>__<description>.sql` in `backend/src/main/resources/db/migration/` — example: `backend/src/main/resources/db/migration/V7__shop_invitations.sql`.
- Use `@Version` for optimistic locking on concurrent aggregates (`RescueOrder`) and pessimistic `lockById` repository queries when mutating critical state — example: `backend/src/main/java/com/fixgo/module/order/entity/RescueOrder.java`.
- Mark read-only service methods with `@Transactional(readOnly = true)` — example: `backend/src/main/java/com/fixgo/module/admin/service/AdminKycService.java`.

## Testing

- Unit tests mirror the domain under `backend/src/test/java/com/fixgo/<domain>/` — example: `backend/src/test/java/com/fixgo/order/OrderStatusTest.java`.
- End-to-end API flows use shared contract base classes (`OrderFlowContract`, `AdminApiContract`, `TrustedPartnerApiContract`) backed by Testcontainers PostgreSQL (`PostgresContainer*Test`) — example: `backend/src/test/java/com/fixgo/flow/PostgresContainerOrderFlowTest.java`.
- Use `TestClock` from `com.droneapp.support` for deterministic time assertions — example: `backend/src/test/java/com/fixgo/support/TestClock.java`.

## Do not

- **Do not add Lombok** (`@Data`, `@Builder`, `@RequiredArgsConstructor`) — the repo intentionally uses Java 21 `record`s and explicit constructors.
- **Do not wrap responses** in `{ success, data, message }` — clients expect raw DTOs and `ApiError` on non-2xx.
- **Do not define new DTOs inside Controllers or Services** or duplicate pagination records like `AdminUserService.UserPage` — put them in `module.<domain>.dto`.
- **Do not return JPA `@Entity` instances** from controllers.
- **Do not throw raw `IllegalStateException` / `IllegalArgumentException` for expected client errors** — they map to `500 INTERNAL_ERROR` in `ApiExceptionHandler`; throw `ApiException` instead.
- **Do not hardcode fees or commission rates** in Java — read them from pricing config tables (see `PricingController.java`).
- **Do not change DTO field names or nullability** without updating the matching TypeScript interface in `mobile/src/api/*.ts`.
