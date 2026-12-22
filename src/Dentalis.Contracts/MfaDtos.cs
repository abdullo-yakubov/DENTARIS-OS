namespace Dentalis.Contracts;

public sealed record MfaStatusDto(bool Enabled, int RecoveryCodesLeft);
public sealed record MfaSetupDto(string SharedKey, string OtpAuthUri);
public sealed record MfaCodeRequest(string Code);
public sealed record MfaRecoveryCodesDto(IReadOnlyList<string> RecoveryCodes);
public sealed record MfaDisableRequest(string Password, string Code);
public sealed record LoginTwoFactorRequest(string? Code, string? RecoveryCode);
public sealed record LoginChallengeDto(bool RequiresTwoFactor);
