# ADR 0001 — Modular monolith on .NET 10 + PostgreSQL

Status: accepted · Date: 2026-12-18

**Context.** Target deployment is a dental clinic PC (8 GB RAM, integrated GPU), small team, strong transactional needs (appointments, money, medical versions).
**Decision.** One deployable API, modules as namespaces with Clean Architecture layering; PostgreSQL as the single required service; heavy services (PACS, AI) optional and out of the base install.
**Consequences.** Single transaction boundary for business operations; no inter-service consistency problems; module boundaries must be guarded by architecture tests; extraction to services remains possible later.
**Rejected.** Microservice per module (operational weight, distributed transactions for finance/clinical).
