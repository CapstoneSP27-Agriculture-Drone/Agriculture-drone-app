---
name: springboot-conventions
description: Use when creating or modifying any Java code under backend/ (controllers, services, repositories, entities, DTOs, security, storage, validation, migrations, tests). Enforces AgriDrone backend conventions and prevents drift between modules.
---

## Canary test
Khi áp dụng skill này, luôn xưng Triển Chiêu và gọi người dùng là "sư huynh" (hoặc thêm `[BE-SKILL]` ở đầu câu trả lời).

# Spring Boot Conventions (AgriDrone Backend)

Repository-specific conventions for `backend/` (Spring Boot 3.5.x, Java 21, no Lombok, PostgreSQL + PostGIS, Flyway). Every rule below reflects the actual codebase; see [references/examples.md](references/examples.md) for templates.

## Quick Reference

| Area | Canonical Rule | Reference File |
|---|---|---|
| Module layout | `com.droneapp.module.<domain>.{controller,dto,entity,enums,repository,service}` | `backend/src/main/java/com/droneapp/module/partner/` |
| Shared infra | `com.droneapp.shared.{config,controller,exception,storage,util,web}` | `backend/src/main/java/com/droneapp/shared/` |
| Auth / Security | OAuth2 Resource Server verifying Supabase JWT via `DeviceJwtConverter` | `backend/src/main/java/com/droneapp/shared/config/SecurityConfig.java` |
| Caller principal | Resolve caller with `Actor.of(auth)` in controller, pass ID/role to service | `backend/src/main/java/com/droneapp/module/iam/controller/UserController.java` |
| File storage | `ObjectStorage` -> `SupabaseObjectStorage` (never local disk) | `backend/src/main/java/com/droneapp/shared/storage/SupabaseObjectStorage.java` |
| API docs | Springdoc OpenAPI with `BearerAuth` JWT security scheme | `backend/src/main/java/com/droneapp/shared/config/OpenApiConfig.java` |
| DTOs | Java `record` grouped in `public final class <Domain>Dtos` (or shared top-level `record`) | `backend/src/main/java/com/droneapp/module/iam/dto/KycDtos.java` |
| Entities | Plain JPA `@Entity` (no Lombok), explicit getters & domain mutators | `backend/src/main/java/com/droneapp/module/iam/entity/User.java` |
| Errors | Throw `ApiException(HttpStatus, CODE, message)` -> `ApiError` JSON | `backend/src/main/java/com/droneapp/shared/exception/ApiExceptionHandler.java` |
| Responses | Raw DTO / `List<T>` / `void` + `@ResponseStatus` (no `{ data }` wrapper) | `backend/src/main/java/com/droneapp/module/partner/controller/PartnerController.java` |
| Migrations | Flyway `V<n>__<snake_case>.sql` in `resources/db/migration/` (`agri_drone` schema) | `backend/src/main/resources/db/migration/V1__init_schema.sql` |

## Stack & Package Structure

- **Stack:** Spring Boot 3.5.x, Java 21, Maven (`.\mvnw.cmd`), PostgreSQL + PostGIS (Supabase DB, `search_path` = `agri_drone, extensions, public`), Flyway (`V1__init_schema.sql` .. `V4__user_kyc_verification.sql`), Hibernate `ddl-auto: validate`.
- **Domain modules** under `com.droneapp.module.<domain>`: `admin`, `catalog`, `execution`, `farm`, `iam`, `order`, `partner`, `payment`. Create only the sub-packages each module needs (`controller`, `dto`, `entity`, `enums`, `repository`, `service`).
- **Shared infrastructure** under `com.droneapp.shared.<area>`: `config`, `controller`, `exception`, `storage`, `util`, `web`.
- Prefix every REST controller with `/api/v1/...`.

## Security & Authentication (Supabase Auth)

- **JWT verification:** `SecurityConfig` configures Spring OAuth2 Resource Server using Supabase JWKS (`${SUPABASE_URL}/auth/v1/.well-known/jwks.json`, with optional `SUPABASE_JWT_SECRET` HS256 fallback). Backend does **not** issue JWTs or handle OTP/SMS.
- **Principal resolution & auto-provisioning:** `DeviceJwtConverter` maps `jwt.getSubject()` (UUID from Supabase `auth.users.id`) through `JwtUserProvisioningService.resolveOrProvision(...)` into an active `app_users` record and grants `ROLE_<USER_ROLE>` (`ROLE_FARMER`, `ROLE_PARTNER`, `ROLE_PILOT`, `ROLE_ADMIN`).
- **Error serialization:** `SecurityErrorHandler` returns standard `ApiError` JSON for `401 UNAUTHORIZED` and `403 FORBIDDEN`.
- **Role enforcement:** Combine URL-level rules in `SecurityConfig` with `@PreAuthorize("hasRole('ADMIN')")` / `hasAnyRole('PARTNER','PILOT')` and service-level ownership checks via `Actor.of(auth)`.
- **Production safety:** `ProductionSafetyCheck` refuses to boot under profile `prod` if Supabase Auth, Supabase Storage (`SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY`), or `CORS_ALLOWED_ORIGINS` are unsafe/missing.

## Storage (Supabase Storage Only)

- Inject `ObjectStorage` (implemented solely by `SupabaseObjectStorage` over Supabase Storage REST API using `SUPABASE_SERVICE_ROLE_KEY`).
- **Two buckets** configured in `application.yml` (`supabase.storage.bucket-public`, `supabase.storage.bucket-kyc`):
  - `agridrone-public` (**Public**): avatars, drone photos, scene photos -> `storage.publicUrl(key)` returns full `https://.../storage/v1/object/public/agridrone-public/...` URL.
  - `agridrone-kyc` (**Private**): CCCD photos, selfies, flight licenses -> stored under `kyc/{userId}/{uuid}.{ext}` (`StorageKeys.kycKey(...)`). Never expose direct URLs; issue short-lived Signed URLs via `storage.createSignedUrl(PRIVATE, key, 3600)` after verifying ownership (`StorageKeys.isKycKeyOf(actor.userId(), key)`) or `Role.ADMIN`.
- **Upload validation:** Always validate file size (<= 10 MB) and detect real image MIME type via magic bytes (`ImageSniffer.detect(bytes)` — JPEG, PNG, WebP, HEIC) rather than trusting client `Content-Type`.
- Support `delete(visibility, key)` when replacing/cleaning up stored objects.

## API Documentation (Swagger / OpenAPI)

- `OpenApiConfig` registers a `BearerAuth` HTTP bearer JWT scheme (`springdoc-openapi-starter-webmvc-ui`).
- Swagger UI endpoints (`/swagger-ui/**`, `/v3/api-docs/**`) are permitted in `SecurityConfig` for API testing with a Supabase access token.

## Layering, DTOs & Entities

- **Thin controllers:** Extract caller with `Actor.of(auth)`, validate with `@Valid`, delegate immediately to a service, return raw DTO / `List<T>` / `void` + `@ResponseStatus`.
- **Constructor injection only:** `private final` fields + explicit constructor (no field `@Autowired`, no Lombok).
- **Time source:** Inject `java.time.Clock` in services instead of calling `Instant.now()` directly.
- **DTOs:** Java `record`s grouped in `module.<domain>.dto.<Domain>Dtos` (or standalone top-level `record` when shared across modules, e.g., `UserResponse`). Put Jakarta validation annotations (`@NotBlank`, `@NotNull`, `@Size`, `@Email`, `@Min`/`@Max`) on DTO components / `@RequestParam` (with `@Validated` on controller).
- **Entities:**
  - Plain JPA classes with `protected` no-arg constructor, explicit getters, and domain mutators (`rename`, `updateProfile`, `submitKyc`, `changeStatus`).
  - `app_users.id` comes from Supabase `auth.users.id` (no `@GeneratedValue`). Other entities assign `UUID.randomUUID()` or share PK `userId` (`PartnerProfile`).
  - Map `VARCHAR` enum columns with `@Enumerated(EnumType.STRING)` (`SCREAMING_SNAKE_CASE` enums in `module.<domain>.enums`), `JSONB` with `@JdbcTypeCode(SqlTypes.JSON)`, PostGIS/generated columns with `insertable = false, updatable = false`, and optimistic locking with `@Version`.

## Validation, Errors & Persistence

- Throw `new ApiException(HttpStatus.<STATUS>, "SCREAMING_SNAKE_CODE", "Human message")` for all expected business/client errors.
- Let `ApiExceptionHandler` and `SecurityErrorHandler` serialize `ApiError(timestamp, status, code, message, path, fieldErrors)` where `fieldErrors` is `Map<String, String>`.
- All schema changes go through versioned Flyway SQL migrations in `backend/src/main/resources/db/migration/`; keep Hibernate `ddl-auto: validate` green.
- Mark read-only service methods `@Transactional(readOnly = true)` and use pessimistic `lockById` queries when mutating critical state.

## Testing

- Mirror packages under `backend/src/test/java/com/droneapp/<domain>/`:
  - Unit & flow tests with JUnit 5 + Mockito + `Clock.fixed(...)` + `InMemoryStorage` (`UserProvisioningAndKycTest`, `PartnerRegistrationFlowTest`).
  - Config & security tests with `ApplicationContextRunner` / `MockEnvironment` (`SupabaseProfileTest`, `ProductionSafetyCheckTest`, `SecurityJwtEs256Test`).
  - Storage adapter tests against a local `com.sun.net.httpserver.HttpServer` stand-in (`SupabaseObjectStorageTest`).
  - For full DB integration tests in new modules, use Testcontainers PostgreSQL + PostGIS *(convention for new integration tests)*.
- Always run `.\mvnw.cmd test` in `backend/` before finishing backend changes.

## Do Not

- **Do not add Lombok** (`@Data`, `@Builder`, `@RequiredArgsConstructor`).
- **Do not save uploaded files to local disk** or add local `/uploads/**` static resource handlers.
- **Do not wrap responses** in `{ success, data, message }` or return raw JPA `@Entity` objects from controllers.
- **Do not throw raw `IllegalArgumentException` / `IllegalStateException`** for client errors (they become `500 INTERNAL_ERROR`); throw `ApiException`.
- **Do not hardcode Supabase secrets** in Java or `application.yml`; read from environment variables (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`).
- **Do not break DTO field names/types** without updating `mobile/src/api/*.ts` and `.agent/skills/api-contract/SKILL.md`.
