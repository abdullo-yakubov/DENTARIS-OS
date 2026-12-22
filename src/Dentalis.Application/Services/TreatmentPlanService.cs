using Dentalis.Application.Abstractions;
using Dentalis.Contracts;
using Dentalis.Domain.Clinical;
using Dentalis.Domain.Patients;
using Microsoft.EntityFrameworkCore;

namespace Dentalis.Application.Services;

/// <summary>Treatment plans with recorded patient consent. Permissions are enforced at the API edge; every access is audited.</summary>
public sealed class TreatmentPlanService(IAppDbContext db, ITenantContext tenant, IAuditWriter audit, TimeProvider clock)
{
    public async Task<IReadOnlyList<TreatmentPlanDto>> ListAsync(Guid patientId, CancellationToken ct)
    {
        await EnsurePatientAsync(patientId, ct);
        var plans = await db.TreatmentPlans.AsNoTracking().Where(p => p.PatientId == patientId).OrderByDescending(p => p.CreatedAt).ToListAsync(ct);
        var ids = plans.Select(p => p.Id).ToList();
        var items = await db.TreatmentPlanItems.AsNoTracking().Where(i => ids.Contains(i.PlanId)).OrderBy(i => i.CreatedAt).ToListAsync(ct);
        audit.Record("clinical.plans.listed", nameof(Patient), patientId.ToString());
        await db.SaveChangesAsync(ct);
        return plans.Select(p => Map(p, items.Where(i => i.PlanId == p.Id).ToList())).ToList();
    }

    public async Task<TreatmentPlanDto> CreateAsync(Guid patientId, TreatmentPlanInput input, CancellationToken ct)
    {
        await EnsurePatientAsync(patientId, ct);
        new Validator().Required(input.Title, nameof(input.Title), 200).ThrowIfInvalid();
        var plan = Domain(() => TreatmentPlan.Create(patientId, input.Title, RequireUser()));
        db.TreatmentPlans.Add(plan);
        audit.Record("clinical.plan.created", nameof(TreatmentPlan), plan.Id.ToString());
        await db.SaveChangesAsync(ct);
        return Map(plan, []);
    }

    public async Task<TreatmentPlanDto> AddItemAsync(Guid patientId, Guid planId, TreatmentPlanItemInput input, CancellationToken ct)
    {
        var plan = await LoadAsync(patientId, planId, ct);
        Domain(plan.EnsureEditable);
        var item = Domain(() => TreatmentPlanItem.Create(plan.Id, input.Description, input.Tooth, input.Price));
        db.TreatmentPlanItems.Add(item);
        audit.Record("clinical.plan.item_added", nameof(TreatmentPlan), planId.ToString());
        await db.SaveChangesAsync(ct);
        return await ViewAsync(plan, ct);
    }

    public async Task<TreatmentPlanDto> RemoveItemAsync(Guid patientId, Guid planId, Guid itemId, CancellationToken ct)
    {
        var plan = await LoadAsync(patientId, planId, ct);
        Domain(plan.EnsureEditable);
        var item = await db.TreatmentPlanItems.SingleOrDefaultAsync(i => i.Id == itemId && i.PlanId == planId, ct) ?? throw new NotFoundException();
        db.TreatmentPlanItems.Remove(item);
        audit.Record("clinical.plan.item_removed", nameof(TreatmentPlan), planId.ToString());
        await db.SaveChangesAsync(ct);
        return await ViewAsync(plan, ct);
    }

    public async Task<TreatmentPlanDto> ProposeAsync(Guid patientId, Guid planId, CancellationToken ct)
    {
        var plan = await LoadAsync(patientId, planId, ct);
        var count = await db.TreatmentPlanItems.CountAsync(i => i.PlanId == planId, ct);
        Domain(() => plan.Propose(count));
        return await SaveAsync(plan, "clinical.plan.proposed", ct);
    }

    public async Task<TreatmentPlanDto> ReopenAsync(Guid patientId, Guid planId, CancellationToken ct)
    {
        var plan = await LoadAsync(patientId, planId, ct);
        Domain(plan.Reopen);
        return await SaveAsync(plan, "clinical.plan.reopened", ct);
    }

    public async Task<TreatmentPlanDto> AcceptAsync(Guid patientId, Guid planId, AcceptPlanRequest r, CancellationToken ct)
    {
        new Validator().Required(r.ConsentGivenBy, nameof(r.ConsentGivenBy), 200).ThrowIfInvalid();
        var plan = await LoadAsync(patientId, planId, ct);
        Domain(() => plan.Accept(r.ConsentGivenBy, RequireUser(), clock.GetUtcNow()));
        return await SaveAsync(plan, "clinical.plan.accepted", ct);
    }

    public async Task<TreatmentPlanDto> DeclineAsync(Guid patientId, Guid planId, DeclinePlanRequest r, CancellationToken ct)
    {
        new Validator().Required(r.Reason, nameof(r.Reason), 500).ThrowIfInvalid();
        var plan = await LoadAsync(patientId, planId, ct);
        Domain(() => plan.Decline(r.Reason));
        return await SaveAsync(plan, "clinical.plan.declined", ct);
    }

    public async Task<TreatmentPlanDto> CompleteItemAsync(Guid patientId, Guid planId, Guid itemId, CancellationToken ct)
    {
        var plan = await LoadAsync(patientId, planId, ct);
        if (plan.Status != PlanStatus.Accepted) throw new ConflictException("Items can be completed only in an accepted plan.");
        var item = await db.TreatmentPlanItems.SingleOrDefaultAsync(i => i.Id == itemId && i.PlanId == planId, ct) ?? throw new NotFoundException();
        Domain(() => item.MarkDone(RequireUser(), clock.GetUtcNow()));
        await db.SaveChangesAsync(ct);
        var allDone = !await db.TreatmentPlanItems.AnyAsync(i => i.PlanId == planId && i.DoneAt == null, ct);
        plan.CompleteIfAllDone(allDone);
        return await SaveAsync(plan, "clinical.plan.item_done", ct);
    }

    private async Task<TreatmentPlanDto> SaveAsync(TreatmentPlan plan, string action, CancellationToken ct)
    {
        audit.Record(action, nameof(TreatmentPlan), plan.Id.ToString());
        await db.SaveChangesAsync(ct);
        return await ViewAsync(plan, ct);
    }

    private async Task<TreatmentPlanDto> ViewAsync(TreatmentPlan plan, CancellationToken ct) =>
        Map(plan, await db.TreatmentPlanItems.AsNoTracking().Where(i => i.PlanId == plan.Id).OrderBy(i => i.CreatedAt).ToListAsync(ct));

    private async Task<TreatmentPlan> LoadAsync(Guid patientId, Guid planId, CancellationToken ct) =>
        await db.TreatmentPlans.SingleOrDefaultAsync(p => p.Id == planId && p.PatientId == patientId, ct) ?? throw new NotFoundException();

    private async Task EnsurePatientAsync(Guid patientId, CancellationToken ct)
    {
        if (!await db.Patients.AnyAsync(p => p.Id == patientId, ct)) throw new NotFoundException();
    }

    private Guid RequireUser() => tenant.UserId ?? throw new ForbiddenException("No user in context.");

    private static void Domain(Action action) => Domain<object?>(() => { action(); return null; });
    private static T Domain<T>(Func<T> func)
    {
        try { return func(); }
        catch (InvalidOperationException ex) { throw new ConflictException(ex.Message); }
        catch (ArgumentException ex) { throw new ValidationFailedException(new Dictionary<string, string[]> { [ex.ParamName ?? "request"] = [ex.Message] }); }
    }

    private static TreatmentPlanDto Map(TreatmentPlan p, IReadOnlyList<TreatmentPlanItem> items) =>
        new(p.Id, p.PatientId, p.Title, p.Status.ToString(), items.Sum(i => i.Price), p.ConsentGivenBy, p.ConsentAt, p.DeclineReason, p.CreatedAt,
            items.Select(i => new TreatmentPlanItemDto(i.Id, i.Description, i.Tooth, i.Price, i.DoneAt)).ToList());
}
