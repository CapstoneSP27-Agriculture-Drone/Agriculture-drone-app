---
name: api-contract
description: Use when creating or modifying any REST endpoint in backend/ or any API call, request/response type in mobile/. Defines the shared request/response contract between Spring Boot and React Native.
---

# API Contract (backend <-> mobile)

> TODO: fill in. Single source of truth for both sides.

## Base
## Response envelope
```json
{ "success": true, "data": {}, "message": "", "errors": null }
```
## Error format
## Pagination
## Change procedure
1. Update backend DTO + endpoint
2. Update mobile/src/api/types to match
3. Tests on both sides
