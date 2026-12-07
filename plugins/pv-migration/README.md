# pv-migration

Skills distilled from slice 001 (`specs/001-mt535-holdings/`, MT535 holdings → portfolio screen) for the
remaining Portfolio Viewer slices: c360, settlements/activity, recon and auth/roles.

| Skill | Use it to |
| --- | --- |
| `/pv-migration:migrate-slice` | Run a whole slice: spec → plan/tasks → fixtures → golden → port → wiring → parity → retro |
| `/pv-migration:legacy-portfolio-viewer` | Bring the legacy ASP.NET app up on Linux at :8080 (`pv-up.sh`) |
| `/pv-migration:parity-validation` | Prove legacy = modern: golden, archive replay, side by side, recorded walkthrough, triage |
| `/pv-migration:swift-mt-parsing` | Reference for PV's MT535/MT54x parsing, .NET decimal rules and the TypeScript port |

## Install

Customize → Plugins → Add plugin → From repository: `aaron-cog-gtm-gh-org/wealth-platform`, subdirectory
`plugins/pv-migration`. CLI: `devin plugins install aaron-cog-gtm-gh-org/wealth-platform#plugins/pv-migration`.

Machine dependencies (Mono, xsp4 under `/opt/xsp`, the SQL Server 2022 image) come from the wealth-platform
repo blueprint; `pv-up.sh` installs any that are missing.
