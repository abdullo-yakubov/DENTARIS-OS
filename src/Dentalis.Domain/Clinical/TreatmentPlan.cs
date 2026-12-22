using Dentalis.Domain.Common;

namespace Dentalis.Domain.Clinical;

public enum PlanStatus { Draft = 0, Proposed = 1, Accepted = 2, Declined = 3, Completed = 4 }

/// <summary>
/// Treatment plan with patient consent. Draft -> Proposed -> Accepted | Declined; Accepted -> Completed when every item is done.
/// Once accepted the items and prices are frozen (the consent covers exactly what the patient saw); the consent records who agreed and when.
/// Plans are never deleted. Prices are decimal. Content is entered by clinicians (UNVALIDATED clinically).
/// </summary>
public sealed class TreatmentPlan : Entity, ITenantOwned
{
    public Guid OrganizationId { get; set; }
    public Guid PatientId { get; private set; }
    public string Title { get; private set; } = string.Empty;
    public PlanStatus Status { get; private set; }
    public Guid CreatedById { get; private set; }
    public string? ConsentGivenBy { get; private set; }
    public DateTimeOffset? ConsentAt { get; private set; }
    public Guid? ConsentRecordedById { get; private set; }
    public string? DeclineReason { get; private set; }

    public static TreatmentPlan Create(Guid patientId, string title, Guid by)
    {
        if (string.IsNullOrWhiteSpace(title) || title.Trim().Length > 200) throw new ArgumentException("Title is required (max 200).", nameof(title));
        return new TreatmentPlan { PatientId = patientId, Title = title.Trim(), CreatedById = by, Status = PlanStatus.Draft };
    }

    public void EnsureEditable()
    {
        if (Status != PlanStatus.Draft) throw new InvalidOperationException("Only a draft plan can be changed.");
    }

    public void Propose(int itemCount)
    {
        EnsureEditable();
        if (itemCount < 1) throw new InvalidOperationException("A plan needs at least one item.");
        Status = PlanStatus.Proposed;
    }

    public void Reopen()
    {
        if (Status != PlanStatus.Proposed) throw new InvalidOperationException("Only a proposed plan can be reopened.");
        Status = PlanStatus.Draft;
    }

    public void Accept(string consentGivenBy, Guid recordedBy, DateTimeOffset at)
    {
        if (Status != PlanStatus.Proposed) throw new InvalidOperationException("Only a proposed plan can be accepted.");
        if (string.IsNullOrWhiteSpace(consentGivenBy) || consentGivenBy.Trim().Length > 200) throw new ArgumentException("Name of the person giving consent is required.", nameof(consentGivenBy));
        Status = PlanStatus.Accepted; ConsentGivenBy = consentGivenBy.Trim(); ConsentAt = at; ConsentRecordedById = recordedBy;
    }

    public void Decline(string reason)
    {
        if (Status != PlanStatus.Proposed) throw new InvalidOperationException("Only a proposed plan can be declined.");
        if (string.IsNullOrWhiteSpace(reason) || reason.Trim().Length > 500) throw new ArgumentException("A reason is required.", nameof(reason));
        Status = PlanStatus.Declined; DeclineReason = reason.Trim();
    }

    public void CompleteIfAllDone(bool allDone)
    {
        if (Status == PlanStatus.Accepted && allDone) Status = PlanStatus.Completed;
    }
}

public sealed class TreatmentPlanItem : Entity, ITenantOwned
{
    public Guid OrganizationId { get; set; }
    public Guid PlanId { get; private set; }
    public string Description { get; private set; } = string.Empty;
    public int? Tooth { get; private set; }
    public decimal Price { get; private set; }
    public DateTimeOffset? DoneAt { get; private set; }
    public Guid? DoneById { get; private set; }

    public static TreatmentPlanItem Create(Guid planId, string description, int? tooth, decimal price)
    {
        if (string.IsNullOrWhiteSpace(description) || description.Trim().Length > 300) throw new ArgumentException("Description is required (max 300).", nameof(description));
        if (tooth is { } t && (t < 11 || t > 85)) throw new ArgumentException("Invalid tooth number.", nameof(tooth));
        if (price < 0) throw new ArgumentException("Price cannot be negative.", nameof(price));
        return new TreatmentPlanItem { PlanId = planId, Description = description.Trim(), Tooth = tooth, Price = decimal.Round(price, 2) };
    }

    public void MarkDone(Guid by, DateTimeOffset at)
    {
        if (DoneAt is not null) throw new InvalidOperationException("The item is already done.");
        DoneAt = at; DoneById = by;
    }
}
