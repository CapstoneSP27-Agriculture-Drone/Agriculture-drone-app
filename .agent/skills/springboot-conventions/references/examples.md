# Spring Boot Conventions — Reference Examples

Canonical templates matching `backend/` (Java 21, Spring Boot 3.5, no Lombok).

## 1. DTO Holder (`module/<domain>/dto/<Domain>Dtos.java`)

```java
package com.droneapp.module.example.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.UUID;

public final class ExampleDtos {
    private ExampleDtos() {
    }

    public record CreateRequest(
            @NotBlank @Size(max = 120) String title,
            @Size(max = 500) String note) {
    }

    public record Response(
            UUID id,
            String title,
            String note,
            Instant createdAt) {
    }
}
```

## 2. Controller (`Actor.of(auth)`, `@Valid`, `@Validated`, raw DTO return)

```java
package com.droneapp.module.example.controller;

import com.droneapp.module.example.dto.ExampleDtos;
import com.droneapp.module.example.service.ExampleService;
import com.droneapp.shared.util.Actor;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/examples")
@PreAuthorize("hasRole('PARTNER')")
@Validated
public class ExampleController {
    private final ExampleService service;

    public ExampleController(ExampleService service) {
        this.service = service;
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public ExampleDtos.Response create(Authentication auth,
                                       @Valid @RequestBody ExampleDtos.CreateRequest request) {
        return service.create(Actor.of(auth), request);
    }

    @GetMapping
    public List<ExampleDtos.Response> list(
            Authentication auth,
            @RequestParam(defaultValue = "0") @Min(0) int page,
            @RequestParam(defaultValue = "20") @Min(1) @Max(50) int size) {
        return service.list(Actor.of(auth), page, size);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(Authentication auth, @PathVariable UUID id) {
        service.delete(Actor.of(auth), id);
    }
}
```

## 3. Entity (Plain JPA, `UUID.randomUUID()`, domain mutators)

```java
package com.droneapp.module.example.entity;

import jakarta.persistence.*;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "examples")
public class Example {
    @Id
    private UUID id;

    @Column(nullable = false, length = 120)
    private String title;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    protected Example() {
    }

    public Example(String title, Instant now) {
        this.id = UUID.randomUUID();
        this.title = title.strip();
        this.createdAt = now;
    }

    public void rename(String title) {
        this.title = title.strip();
    }

    public UUID getId() {
        return id;
    }

    public String getTitle() {
        return title;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }
}
```

## 4. Service Error Handling (`ApiException` + `Clock`)

```java
if (!actor.is(Role.ADMIN) && !entity.getOwnerId().equals(actor.userId())) {
    throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "You do not have permission to perform this action.");
}
```
