# Threat model (baseline)

| Threat | Control | Status |
|---|---|---|
| Cross-clinic data access | Global query filters + isolation integration test | VERIFIED |
| Privilege escalation | Permission-based authorization; Administrator has no `clinical.*` | VERIFIED (role test) |
| CSRF on cookie auth | Antiforgery header on state-changing calls | VERIFIED |
| Credential stuffing | Rate limit, lockout, generic login errors | VERIFIED |
| Stolen session after deactivation | Session revoked on deactivate | VERIFIED |
| Sensitive data in audit log | Audit stores no sensitive content | VERIFIED |
| Cookie theft (flags, HTTPS) | Secure/HttpOnly/SameSite config | NOT TESTED |
| Account takeover | MFA | TOTP + recovery codes implemented (EV-012); no enforced policy |
| Medical file exfiltration | Protected file storage, per-object authorization | NOT IMPLEMENTED |
| Data loss | Encrypted backups, restore test | NOT IMPLEMENTED |
| Silent record tampering | Immutable audit + versioned records | PARTIAL (audit writes only) |
