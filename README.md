# Tabassum

**Tabassum** (тадж./араб. «улыбка») — программа для стоматологического кабинета, который ведёт один врач.

Репозиторий: <https://github.com/abdullo-yakubov/Tabassum>

> Клиническое содержание (справочники, формы, правила) помечено как **UNVALIDATED**, пока его не утвердит врач-стоматолог. Не считать продукт готовым для медицинского применения.

## Цель первой версии
- Один кабинет, один врач, который контролирует весь процесс: пациенты, приёмы, записи, оплаты, склад.
- Работа на обычном ПК (8 ГБ ОЗУ).
- Интерфейс на русском, английском и таджикском языках.
- Несколько врачей, несколько филиалов и публичная запись — не в первой версии. Что из этого оставить, решается отдельно (см. `docs/project/`).

## Стек
- **Backend:** .NET 10, ASP.NET Core minimal APIs, EF Core + Npgsql, ASP.NET Identity (cookie + CSRF), PostgreSQL 17
- **Frontend:** React 19, TypeScript (strict), Vite, Tailwind 4, Radix, TanStack Query/Table, RHF + Zod, i18next, ECharts

## Структура
```
src/
  Tabassum.Domain          — бизнес-модель, без внешних зависимостей
  Tabassum.Application     — сценарии использования
  Tabassum.Infrastructure  — EF Core, Identity, интеграции
  Tabassum.Api             — HTTP API
  Tabassum.Contracts       — DTO для клиента
frontend/                  — React-приложение
tests/                     — Unit, Integration, Architecture, Security, E2E
docs/                      — спецификация, архитектура, дизайн, аудит
```

## Быстрый старт
```powershell
scripts/dev-init.ps1                                   # создаёт .env (он в .gitignore)
docker compose -f infrastructure/dev/docker-compose.yml up -d
scripts/dev-api.ps1                                    # API: http://localhost:5080
cd frontend; npm run dev                               # UI: http://localhost:5173
```

## Проверки
| Что | Команда |
|---|---|
| Сборка backend | `dotnet build Tabassum.slnx -m:1 -p:UseSharedCompilation=false` |
| Unit-тесты | `dotnet test tests/Unit/Tabassum.UnitTests.csproj` |
| Архитектурные тесты | `dotnet test tests/Architecture/Tabassum.ArchitectureTests.csproj` |
| Интеграционные тесты | `dotnet test tests/Integration/Tabassum.IntegrationTests.csproj` (нужен запущенный Docker Desktop) |
| Frontend | `npm run build`, `npm run lint` (в `frontend/`) |

## Правила проекта
- Данные каждой клиники изолированы (`ITenantOwned` и глобальные фильтры запросов). Это защитный контроль, его нельзя отключать даже для одного кабинета.
- Доступ — через права (`Domain/Security/Access.cs`), а не через имена ролей.
- Деньги — `decimal` / `numeric`. Проведённые финансовые и утверждённые медицинские записи неизменяемы; исправления — новой версией или сторно.
- Бизнес-правила живут на сервере; UI только отображает и валидирует ввод.
- Секреты, `.env` и реальные данные пациентов в репозитории не хранятся.

## Документация
- `docs/project/` — спецификация, требования, роадмап, текущее состояние
- `docs/architecture/` — обзор, БД, ADR
- `docs/security/THREAT_MODEL.md` — модель угроз
- `docs/design/` — дизайн-система
- `docs/audit/` — базовая линия и доказательства проверок
