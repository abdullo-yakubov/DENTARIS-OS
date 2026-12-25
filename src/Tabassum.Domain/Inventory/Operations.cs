using Tabassum.Domain.Common;

namespace Tabassum.Domain.Inventory;

public enum EquipmentKind { Autoclave, DentalUnit, XRay, Compressor, Other }
public enum LabOrderStatus { Sent = 0, Received = 1, Cancelled = 2 }

/// <summary>A piece of clinic equipment. Archived, never deleted. Service dates drive the "service due" warning.</summary>
public sealed class Equipment : Entity, ITenantOwned
{
    public Guid OrganizationId { get; set; }
    public string Name { get; private set; } = string.Empty;
    public EquipmentKind Kind { get; private set; }
    public string? SerialNumber { get; private set; }
    public DateOnly? LastServiceOn { get; private set; }
    public DateOnly? NextServiceOn { get; private set; }
    public bool IsActive { get; private set; } = true;

    public static Equipment Create(string name, EquipmentKind kind, string? serial, DateOnly? nextService)
    {
        if (string.IsNullOrWhiteSpace(name) || name.Trim().Length > 150) throw new ArgumentException("Name is required (max 150).");
        if (serial is { Length: > 80 }) throw new ArgumentException("Serial number is too long (max 80).");
        return new Equipment { Name = name.Trim(), Kind = kind, SerialNumber = string.IsNullOrWhiteSpace(serial) ? null : serial.Trim(), NextServiceOn = nextService };
    }

    public void RecordService(DateOnly doneOn, DateOnly? nextOn)
    {
        if (!IsActive) throw new InvalidOperationException("Equipment is archived.");
        if (nextOn is { } n && n <= doneOn) throw new ArgumentException("Next service must be after the service date.");
        LastServiceOn = doneOn; NextServiceOn = nextOn;
    }

    public void Archive() => IsActive = false;
}

/// <summary>An autoclave run. Append-only legal record: a wrong entry is never edited; a failed cycle documents why instruments were not released.</summary>
public sealed class SterilizationCycle : Entity, ITenantOwned
{
    public Guid OrganizationId { get; set; }
    public Guid EquipmentId { get; private set; }
    public string BatchCode { get; private set; } = string.Empty;
    public string Program { get; private set; } = string.Empty;
    public DateTimeOffset RunAt { get; private set; }
    public Guid OperatorId { get; private set; }
    public bool Passed { get; private set; }
    public string? Note { get; private set; }
    /// <summary>Code printed on the packs of this cycle. Unique per organization because the batch code is.</summary>
    public string PackLabel => string.Create(System.Globalization.CultureInfo.InvariantCulture, $"ST-{RunAt:yyyyMMdd}-{BatchCode}");

    public static SterilizationCycle Create(Guid equipmentId, string batchCode, string program, DateTimeOffset runAt, Guid operatorId, bool passed, string? note)
    {
        if (string.IsNullOrWhiteSpace(batchCode) || batchCode.Trim().Length > 60) throw new ArgumentException("Batch code is required (max 60).");
        if (string.IsNullOrWhiteSpace(program) || program.Trim().Length > 60) throw new ArgumentException("Program is required (max 60).");
        if (!passed && string.IsNullOrWhiteSpace(note)) throw new ArgumentException("A failed cycle requires a note.");
        if (note is { Length: > 500 }) throw new ArgumentException("Note is too long (max 500).");
        return new SterilizationCycle { EquipmentId = equipmentId, BatchCode = batchCode.Trim(), Program = program.Trim(), RunAt = runAt, OperatorId = operatorId, Passed = passed, Note = string.IsNullOrWhiteSpace(note) ? null : note.Trim() };
    }
}

/// <summary>A prosthetic/lab job sent out. Ends as Received or Cancelled (with a reason); never deleted.</summary>
public sealed class LabOrder : Entity, ITenantOwned
{
    public Guid OrganizationId { get; set; }
    public Guid PatientId { get; private set; }
    public string LabName { get; private set; } = string.Empty;
    public string WorkType { get; private set; } = string.Empty;
    public int? Tooth { get; private set; }
    public DateOnly SentOn { get; private set; }
    public DateOnly DueOn { get; private set; }
    public decimal? Cost { get; private set; }
    public LabOrderStatus Status { get; private set; } = LabOrderStatus.Sent;
    public DateOnly? ReceivedOn { get; private set; }
    public string? CancelReason { get; private set; }

    public static LabOrder Create(Guid patientId, string lab, string workType, int? tooth, DateOnly sentOn, DateOnly dueOn, decimal? cost)
    {
        if (string.IsNullOrWhiteSpace(lab) || lab.Trim().Length > 150) throw new ArgumentException("Lab is required (max 150).");
        if (string.IsNullOrWhiteSpace(workType) || workType.Trim().Length > 150) throw new ArgumentException("Work type is required (max 150).");
        if (dueOn < sentOn) throw new ArgumentException("Due date must not be before the sent date.");
        if (cost is { } c && (c < 0 || decimal.Round(c, 2) != c)) throw new ArgumentException("Cost must be non-negative with at most 2 decimals.");
        return new LabOrder { PatientId = patientId, LabName = lab.Trim(), WorkType = workType.Trim(), Tooth = tooth, SentOn = sentOn, DueOn = dueOn, Cost = cost };
    }

    public void Receive(DateOnly on)
    {
        if (Status != LabOrderStatus.Sent) throw new InvalidOperationException("The order is already closed.");
        Status = LabOrderStatus.Received; ReceivedOn = on;
    }

    public void Cancel(string reason)
    {
        if (Status != LabOrderStatus.Sent) throw new InvalidOperationException("The order is already closed.");
        if (string.IsNullOrWhiteSpace(reason)) throw new ArgumentException("A reason is required.");
        Status = LabOrderStatus.Cancelled; CancelReason = reason.Trim();
    }
}
