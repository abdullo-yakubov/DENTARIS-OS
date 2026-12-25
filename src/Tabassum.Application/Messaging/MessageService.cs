using System.Globalization;
using Tabassum.Application.Abstractions;
using Tabassum.Application.Scheduling;
using Tabassum.Contracts;
using Tabassum.Domain.Messaging;
using Tabassum.Domain.Patients;
using Tabassum.Domain.Scheduling;
using Microsoft.EntityFrameworkCore;

namespace Tabassum.Application.Messaging;

/// <summary>A message some module wants prepared. The text comes from a template: there is no free-text body.</summary>
/// <param name="IdempotencyKey">Stable for the fact being told (for example "debt:{invoiceId}"); a second call changes nothing.</param>
/// <param name="Channel">Null picks the first channel that has both consent and an address.</param>
/// <param name="Language">Null takes the organization's default language.</param>
/// <param name="Amount">Required by <see cref="MessageKind.Debt"/>.</param>
/// <param name="AppointmentId">Required by <see cref="MessageKind.Reminder"/>.</param>
public sealed record PrepareMessageCommand(
    Guid PatientId, MessageKind Kind, string IdempotencyKey, MessageChannel? Channel = null, string? Language = null,
    Guid? AppointmentId = null, decimal? Amount = null);

public enum PrepareOutcome { Prepared, AlreadyPrepared, NoConsent, NoAddress, PatientUnavailable }

public sealed record PrepareResult(PrepareOutcome Outcome, Guid? MessageId = null);

/// <summary>Consent, templates and the queue of messages a person sends by hand. Nothing leaves the system from here.</summary>
public sealed class MessageService(IAppDbContext db, IUserDirectory users, ITenantContext tenant, IAuditWriter audit, TimeProvider clock,
    IMessageGateway gateway)
{
    private const int MaxRows = 300;
    private const int MaxHistory = 100;

    private static readonly MessageChannel[] Preference =
        [MessageChannel.WhatsApp, MessageChannel.Telegram, MessageChannel.Sms, MessageChannel.Email, MessageChannel.Phone];

    private sealed record Organisation(string TimeZoneId, string DefaultLocale, string CurrencyCode);

    /// <summary>
    /// Prepares one message if the patient agreed to the channel. Saves the context (other pending changes included).
    /// Never sends anything.
    /// </summary>
    public async Task<PrepareResult> PrepareAsync(PrepareMessageCommand command, CancellationToken ct)
    {
        var key = (command.IdempotencyKey ?? "").Trim();
        new Validator()
            .Required(key, nameof(command.IdempotencyKey), 200)
            .Check(command.Language is null || MessageTexts.Languages.Contains(command.Language), nameof(command.Language), "Choose ru, tg or en.")
            .Check(command.Kind != MessageKind.Debt || command.Amount is > 0, nameof(command.Amount), "Enter a positive amount.")
            .Check(command.Kind != MessageKind.Reminder || command.AppointmentId is not null, nameof(command.AppointmentId), "A reminder needs a visit.")
            .ThrowIfInvalid();

        var existing = await db.OutboxMessages.AsNoTracking().Where(x => x.IdempotencyKey == key).Select(x => (Guid?)x.Id).SingleOrDefaultAsync(ct);
        if (existing is not null) return new PrepareResult(PrepareOutcome.AlreadyPrepared, existing);

        var patient = await db.Patients.AsNoTracking().SingleOrDefaultAsync(p => p.Id == command.PatientId, ct) ?? throw new NotFoundException();
        if (patient.IsArchived) return new PrepareResult(PrepareOutcome.PatientUnavailable);

        var consented = await ConsentedAsync(patient.Id, ct);
        var candidates = command.Channel is { } wanted ? [wanted] : Preference;
        var allowed = candidates.Where(consented.Contains).ToList();
        if (allowed.Count == 0) return new PrepareResult(PrepareOutcome.NoConsent);
        var reachable = allowed.Where(c => AddressFor(patient, c) is not null).ToList();
        if (reachable.Count == 0) return new PrepareResult(PrepareOutcome.NoAddress);
        var channel = reachable[0];

        var org = await OrganisationAsync(ct);
        var zone = TimeZoneInfo.FindSystemTimeZoneById(org.TimeZoneId);
        var language = command.Language ?? (MessageTexts.Languages.Contains(org.DefaultLocale) ? org.DefaultLocale : "ru");

        DateTimeOffset? visit = null;
        if (command.AppointmentId is { } appointmentId)
        {
            visit = await db.Appointments.AsNoTracking()
                .Where(a => a.Id == appointmentId && a.PatientId == patient.Id && a.Status != AppointmentStatus.Cancelled)
                .Select(a => (DateTimeOffset?)a.StartsAt).SingleOrDefaultAsync(ct) ?? throw new NotFoundException();
        }

        var clinic = await db.Clinics.AsNoTracking().Where(c => c.IsPrimary).Select(c => new { c.Name, c.Phone }).SingleAsync(ct);
        var values = new Dictionary<string, string>
        {
            ["firstName"] = patient.FirstName,
            ["clinicName"] = clinic.Name,
            ["clinicPhone"] = clinic.Phone ?? "",
        };
        if (visit is { } at)
        {
            var local = TimeZoneInfo.ConvertTime(at, zone);
            values["date"] = local.ToString("dd.MM.yyyy", CultureInfo.InvariantCulture);
            values["time"] = local.ToString("HH:mm", CultureInfo.InvariantCulture);
        }
        if (command.Amount is { } amount) values["amount"] = $"{amount.ToString("0.00", CultureInfo.InvariantCulture)} {org.CurrencyCode}";

        var template = await db.MessageTemplates.AsNoTracking()
            .Where(t => t.Kind == command.Kind && t.Language == language).Select(t => t.Body).SingleOrDefaultAsync(ct)
            ?? MessageTexts.Default(command.Kind, language);
        var (body, missing) = MessageTexts.Render(template, values);
        if (missing.Count > 0)
            throw new ConflictException($"The template needs values that are not available: {string.Join(", ", missing)}.", "messages.missingValue");

        var (quietStart, quietEnd) = await QuietAsync(ct);
        var message = OutboxMessage.Prepare(patient.Id, channel, command.Kind, language, AddressFor(patient, channel)!, body, key,
            NextAllowed(clock.GetUtcNow(), zone, quietStart, quietEnd), command.AppointmentId, visit, tenant.UserId);
        if (!await db.TryAddOutboxMessageAsync(message, ct)) return new PrepareResult(PrepareOutcome.AlreadyPrepared);
        audit.Record("message.prepared", nameof(OutboxMessage), message.Id.ToString());
        await db.SaveChangesAsync(ct);
        return new PrepareResult(PrepareOutcome.Prepared, message.Id);
    }

    /// <summary>Request from the Messages page. One of a kind per patient, channel and clinic day.</summary>
    public async Task<PrepareMessageResultDto> PrepareManualAsync(PrepareMessageRequest r, bool finance, CancellationToken ct)
    {
        var kind = Parse<MessageKind>(r.Kind, nameof(r.Kind));
        MessageChannel? channel = string.IsNullOrEmpty(r.Channel) ? null : Parse<MessageChannel>(r.Channel, nameof(r.Channel));
        if (kind == MessageKind.Reminder)
            throw new ValidationFailedException(new Dictionary<string, string[]> { [nameof(r.Kind)] = ["Reminders are prepared from tomorrow's visits."] });
        if (kind == MessageKind.Debt && !finance) throw new ForbiddenException();
        var org = await OrganisationAsync(ct);
        var day = ClinicTime.LocalDate(clock.GetUtcNow(), TimeZoneInfo.FindSystemTimeZoneById(org.TimeZoneId));
        var key = $"manual:{kind}:{r.PatientId:N}:{channel?.ToString() ?? "any"}:{day:yyyyMMdd}";
        var result = await PrepareAsync(new PrepareMessageCommand(r.PatientId, kind, key, channel,
            string.IsNullOrEmpty(r.Language) ? null : r.Language, Amount: kind == MessageKind.Debt ? r.Amount : null), ct);
        return new PrepareMessageResultDto(result.Outcome.ToString(), result.MessageId);
    }

    /// <summary>Tomorrow's booked visits, one reminder per visit time. Safe to run again.</summary>
    public async Task<PrepareRemindersResultDto> PrepareRemindersAsync(CancellationToken ct)
    {
        var org = await OrganisationAsync(ct);
        var zone = TimeZoneInfo.FindSystemTimeZoneById(org.TimeZoneId);
        var tomorrow = ClinicTime.LocalDate(clock.GetUtcNow(), zone).AddDays(1);
        var day = ClinicTime.CalendarDay(tomorrow, zone);
        var visits = await db.Appointments.AsNoTracking()
            .Where(a => a.StartsAt >= day.Start && a.StartsAt < day.End
                        && (a.Status == AppointmentStatus.Scheduled || a.Status == AppointmentStatus.Confirmed))
            .OrderBy(a => a.StartsAt)
            .Select(a => new { a.Id, a.PatientId, a.StartsAt })
            .ToListAsync(ct);

        var counts = new Dictionary<PrepareOutcome, int>();
        foreach (var v in visits)
        {
            var key = $"reminder:{v.Id:N}:{v.StartsAt.ToUnixTimeSeconds()}";
            var result = await PrepareAsync(new PrepareMessageCommand(v.PatientId, MessageKind.Reminder, key, AppointmentId: v.Id), ct);
            counts[result.Outcome] = counts.GetValueOrDefault(result.Outcome) + 1;
        }
        return new PrepareRemindersResultDto(tomorrow, counts.GetValueOrDefault(PrepareOutcome.Prepared),
            counts.GetValueOrDefault(PrepareOutcome.AlreadyPrepared), counts.GetValueOrDefault(PrepareOutcome.NoConsent),
            counts.GetValueOrDefault(PrepareOutcome.NoAddress));
    }

    /// <param name="finance">Debt messages carry amounts and are shown only to people who may see finance.</param>
    public async Task<IReadOnlyList<OutboxMessageDto>> ListAsync(string? status, bool finance, CancellationToken ct)
    {
        var query = db.OutboxMessages.AsNoTracking();
        if (!finance) query = query.Where(x => x.Kind != MessageKind.Debt);
        if (!string.IsNullOrEmpty(status))
        {
            var wanted = Parse<MessageStatus>(status, nameof(status));
            query = query.Where(x => x.Status == wanted);
        }
        var rows = await query.OrderByDescending(x => x.CreatedAt).Take(MaxRows).ToListAsync(ct);

        var ids = rows.Select(x => x.PatientId).Distinct().ToList();
        var patients = await db.Patients.AsNoTracking().Where(p => ids.Contains(p.Id))
            .Select(p => new { p.Id, p.LastName, p.FirstName })
            .ToDictionaryAsync(p => p.Id, p => $"{p.LastName} {p.FirstName}", ct);
        var names = await UserNamesAsync(ct);
        var org = await OrganisationAsync(ct);
        var zone = TimeZoneInfo.FindSystemTimeZoneById(org.TimeZoneId);
        var (quietStart, quietEnd) = await QuietAsync(ct);
        var now = clock.GetUtcNow();
        var quiet = IsQuiet(now, zone, quietStart, quietEnd);

        return rows.Select(x => new OutboxMessageDto(
            x.Id, x.PatientId, patients.GetValueOrDefault(x.PatientId, ""), x.Channel.ToString(), x.Kind.ToString(), x.Language,
            x.Address, x.Body, x.Status.ToString(), x.CreatedAt, quiet ? NextAllowed(now, zone, quietStart, quietEnd) : x.NotBefore,
            x.Status == MessageStatus.Prepared && !quiet && x.NotBefore <= now,
            x.StatusChangedAt, x.StatusChangedByUserId is { } by ? names.GetValueOrDefault(by) : null, x.StatusReason)).ToList();
    }

    /// <summary>A person reports what happened. "Sent" is refused when the consent or the visit no longer holds.</summary>
    public async Task SetStatusAsync(Guid id, MessageStatusRequest r, bool finance, CancellationToken ct)
    {
        var next = Parse<MessageStatus>(r.Status, nameof(r.Status));
        new Validator()
            .Check(next != MessageStatus.Prepared, nameof(r.Status), "Choose Sent, Cancelled or Failed.")
            .Optional(r.Reason, nameof(r.Reason), 300)
            .ThrowIfInvalid();
        var message = await db.OutboxMessages.SingleOrDefaultAsync(x => x.Id == id, ct) ?? throw new NotFoundException();
        if (message.Kind == MessageKind.Debt && !finance) throw new NotFoundException();
        if (message.Status != MessageStatus.Prepared) throw new ConflictException("The message has already been handled.", "messages.handled");

        var now = clock.GetUtcNow();
        if (next == MessageStatus.Sent)
        {
            if (!(await ConsentedAsync(message.PatientId, ct)).Contains(message.Channel))
                throw new ConflictException("The patient has withdrawn consent for this channel.", "messages.noConsent");
            var org = await OrganisationAsync(ct);
            var (quietStart, quietEnd) = await QuietAsync(ct);
            if (message.NotBefore > now || IsQuiet(now, TimeZoneInfo.FindSystemTimeZoneById(org.TimeZoneId), quietStart, quietEnd))
                throw new ConflictException("Quiet hours: send it later.", "messages.quietHours");
            if (message.AppointmentId is { } appointmentId && !await db.Appointments.AnyAsync(a => a.Id == appointmentId
                    && a.StartsAt == message.VisitStartsAt && a.Status != AppointmentStatus.Cancelled && a.Status != AppointmentStatus.NoShow, ct))
                throw new ConflictException("The visit has changed. Cancel this message.", "messages.visitChanged");
        }
        message.Close(next, now, tenant.UserId, r.Reason);
        audit.Record($"message.status:{next}", nameof(OutboxMessage), id.ToString());
        await db.SaveChangesAsync(ct);
    }

    public async Task<PatientConsentDto> GetConsentAsync(Guid patientId, CancellationToken ct)
    {
        if (!await db.Patients.AnyAsync(p => p.Id == patientId, ct)) throw new NotFoundException();
        var records = await db.ConsentRecords.AsNoTracking().Where(x => x.PatientId == patientId)
            .OrderByDescending(x => x.RecordedAt).ThenByDescending(x => x.Id).Take(MaxHistory).ToListAsync(ct);
        var names = await UserNamesAsync(ct);
        ConsentRecordDto Map(ConsentRecord c) => new(c.Channel.ToString(), c.Granted, c.Source.ToString(), c.Note, c.RecordedAt,
            c.RecordedByUserId is { } by ? names.GetValueOrDefault(by) : null);
        return new PatientConsentDto(patientId,
            records.GroupBy(x => x.Channel).Select(g => Map(g.First())).ToList(),
            records.Select(Map).ToList());
    }

    public async Task<PatientConsentDto> RecordConsentAsync(Guid patientId, ConsentInput input, CancellationToken ct)
    {
        var channel = Parse<MessageChannel>(input.Channel, nameof(input.Channel));
        var source = Parse<ConsentSource>(input.Source, nameof(input.Source));
        new Validator().Optional(input.Note, nameof(input.Note), 300).ThrowIfInvalid();
        if (!await db.Patients.AnyAsync(p => p.Id == patientId, ct)) throw new NotFoundException();
        var record = ConsentRecord.Create(patientId, channel, input.Granted, source, input.Note, tenant.UserId, clock.GetUtcNow());
        db.ConsentRecords.Add(record);
        audit.Record(input.Granted ? "consent.granted" : "consent.withdrawn", nameof(Patient), patientId.ToString());
        await db.SaveChangesAsync(ct);
        return await GetConsentAsync(patientId, ct);
    }

    public async Task<IReadOnlyList<MessageTemplateDto>> TemplatesAsync(CancellationToken ct)
    {
        var own = await db.MessageTemplates.AsNoTracking().ToListAsync(ct);
        return (from kind in Enum.GetValues<MessageKind>()
                from language in MessageTexts.Languages
                let custom = own.FirstOrDefault(t => t.Kind == kind && t.Language == language)
                select new MessageTemplateDto(kind.ToString(), language, custom?.Body ?? MessageTexts.Default(kind, language), custom is null)).ToList();
    }

    public async Task<MessageTemplateDto> SaveTemplateAsync(string kindValue, string language, MessageTemplateInput input, CancellationToken ct)
    {
        var kind = Parse<MessageKind>(kindValue, "kind");
        if (!MessageTexts.Languages.Contains(language)) throw new NotFoundException();
        var body = (input.Body ?? "").Trim();
        new Validator()
            .Check(body.Length <= MessageTexts.MaxBodyLength, nameof(input.Body), $"At most {MessageTexts.MaxBodyLength} characters.")
            .Check(MessageTexts.UnknownPlaceholders(body).Count == 0, nameof(input.Body), "Unknown placeholder.")
            .ThrowIfInvalid();

        var template = await db.MessageTemplates.SingleOrDefaultAsync(t => t.Kind == kind && t.Language == language, ct);
        if (body.Length == 0)
        {
            if (template is not null) db.MessageTemplates.Remove(template);
        }
        else if (template is null) db.MessageTemplates.Add(MessageTemplate.Create(kind, language, body));
        else template.Body = body;
        audit.Record("message.template", nameof(MessageTemplate), $"{kind}:{language}");
        await db.SaveChangesAsync(ct);
        return new MessageTemplateDto(kind.ToString(), language, body.Length == 0 ? MessageTexts.Default(kind, language) : body, body.Length == 0);
    }

    public async Task<MessagingSettingsDto> GetSettingsAsync(CancellationToken ct)
    {
        var (start, end) = await QuietAsync(ct);
        return new MessagingSettingsDto(start, end, gateway.IsConnected);
    }

    public async Task<MessagingSettingsDto> SaveSettingsAsync(MessagingSettingsInput input, CancellationToken ct)
    {
        var settings = await db.MessagingSettings.SingleOrDefaultAsync(ct);
        if (settings is null) db.MessagingSettings.Add(settings = new MessagingSettings());
        settings.QuietStart = input.QuietStart;
        settings.QuietEnd = input.QuietEnd;
        audit.Record("message.settings", nameof(MessagingSettings), settings.Id.ToString());
        await db.SaveChangesAsync(ct);
        return new MessagingSettingsDto(settings.QuietStart, settings.QuietEnd, gateway.IsConnected);
    }

    private async Task<HashSet<MessageChannel>> ConsentedAsync(Guid patientId, CancellationToken ct)
    {
        var records = await db.ConsentRecords.AsNoTracking().Where(x => x.PatientId == patientId)
            .OrderByDescending(x => x.RecordedAt).ThenByDescending(x => x.Id)
            .Select(x => new { x.Channel, x.Granted }).ToListAsync(ct);
        return records.GroupBy(x => x.Channel).Where(g => g.First().Granted).Select(g => g.Key).ToHashSet();
    }

    private static string? AddressFor(Patient patient, MessageChannel channel)
    {
        var value = channel == MessageChannel.Email ? patient.Email : patient.Phone;
        return string.IsNullOrWhiteSpace(value) ? null : value.Trim();
    }

    private Task<Organisation> OrganisationAsync(CancellationToken ct)
    {
        var id = tenant.RequireOrganization();
        return db.Organizations.AsNoTracking().Where(o => o.Id == id)
            .Select(o => new Organisation(o.TimeZoneId, o.DefaultLocale, o.CurrencyCode)).SingleAsync(ct);
    }

    private async Task<(TimeOnly Start, TimeOnly End)> QuietAsync(CancellationToken ct)
    {
        var s = await db.MessagingSettings.AsNoTracking().SingleOrDefaultAsync(ct);
        return s is null ? (MessagingSettings.DefaultQuietStart, MessagingSettings.DefaultQuietEnd) : (s.QuietStart, s.QuietEnd);
    }

    private async Task<Dictionary<Guid, string>> UserNamesAsync(CancellationToken ct) =>
        (await users.ListAsync(tenant.RequireOrganization(), ct)).ToDictionary(u => u.Id, u => u.FullName);

    private static bool IsQuiet(DateTimeOffset now, TimeZoneInfo zone, TimeOnly start, TimeOnly end) =>
        QuietHours.IsQuiet(TimeOnly.FromDateTime(TimeZoneInfo.ConvertTime(now, zone).DateTime), start, end);

    /// <summary>Now, or the end of the quiet hours that are running.</summary>
    private static DateTimeOffset NextAllowed(DateTimeOffset now, TimeZoneInfo zone, TimeOnly start, TimeOnly end)
    {
        if (!IsQuiet(now, zone, start, end)) return now;
        var local = TimeZoneInfo.ConvertTime(now, zone).DateTime;
        var date = DateOnly.FromDateTime(local);
        if (TimeOnly.FromDateTime(local) >= end) date = date.AddDays(1);
        return ClinicTime.ToUtc(date, end, zone);
    }

    private static T Parse<T>(string? value, string field) where T : struct, Enum =>
        Enum.TryParse<T>(value, true, out var parsed) && Enum.IsDefined(parsed) && !int.TryParse(value, out _)
            ? parsed
            : throw new ValidationFailedException(new Dictionary<string, string[]> { [field] = ["Invalid value."] });
}
