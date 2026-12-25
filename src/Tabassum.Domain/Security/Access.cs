namespace Tabassum.Domain.Security;

public static class RoleNames
{
    public const string Owner = "Owner";
    public const string Administrator = "Administrator";
    public const string Dentist = "Dentist";
    public const string Receptionist = "Receptionist";
    public const string Manager = "Manager";

    public static readonly IReadOnlyList<string> All = [Owner, Administrator, Dentist, Receptionist, Manager];
}

public static class Permissions
{
    public const string PatientsRead = "patients.read";
    public const string PatientsWrite = "patients.write";
    /// <summary>Joining duplicate cards moves every record of a patient, so it is separate from ordinary editing.</summary>
    public const string PatientsMerge = "patients.merge";
    public const string AppointmentsRead = "appointments.read";
    public const string AppointmentsWrite = "appointments.write";
    public const string UsersManage = "users.manage";
    public const string ClinicManage = "clinic.manage";
    public const string AuditRead = "audit.read";
    /// <summary>Reserved for the Clinical module. Administrators deliberately do not get it.</summary>
    public const string ClinicalRead = "clinical.read";
    public const string ClinicalWrite = "clinical.write";
    public const string FinanceRead = "finance.read";
    public const string FinanceWrite = "finance.write";
    /// <summary>Optional AI assistant. Administrators do not get it (it handles clinical free text).</summary>
    public const string InventoryRead = "inventory.read";
    public const string InventoryWrite = "inventory.write";
    public const string AiUse = "ai.use";
    /// <summary>Salaries. Deliberately not implied by finance.read: only the owner and the administrator see them.</summary>
    public const string PayrollRead = "payroll.read";
    public const string PayrollManage = "payroll.manage";

    public static readonly IReadOnlyList<string> All =
    [
        PatientsRead, PatientsWrite, AppointmentsRead, AppointmentsWrite,
        UsersManage, ClinicManage, AuditRead, ClinicalRead, ClinicalWrite, FinanceRead, FinanceWrite, InventoryRead, InventoryWrite, AiUse,
        PayrollRead, PayrollManage, PatientsMerge,
    ];

    private static readonly Dictionary<string, string[]> ByRole = new()
    {
        [RoleNames.Owner] = [.. All],
        // Administrators run the clinic but have NO automatic access to medical records.
        [RoleNames.Administrator] = [PatientsRead, PatientsWrite, AppointmentsRead, AppointmentsWrite, UsersManage, ClinicManage, AuditRead, FinanceRead, FinanceWrite, InventoryRead, InventoryWrite, PayrollRead, PayrollManage, PatientsMerge],
        [RoleNames.Dentist] = [PatientsRead, PatientsWrite, AppointmentsRead, AppointmentsWrite, ClinicalRead, ClinicalWrite, InventoryRead, AiUse],
        [RoleNames.Receptionist] = [PatientsRead, PatientsWrite, AppointmentsRead, AppointmentsWrite, FinanceRead, FinanceWrite],
        [RoleNames.Manager] = [PatientsRead, AppointmentsRead, AuditRead, FinanceRead, InventoryRead],
    };

    public static IReadOnlySet<string> ForRoles(IEnumerable<string> roles) =>
        roles.Where(ByRole.ContainsKey).SelectMany(r => ByRole[r]).ToHashSet();

    public static bool RoleHas(string role, string permission) =>
        ByRole.TryGetValue(role, out var p) && p.Contains(permission);
}
