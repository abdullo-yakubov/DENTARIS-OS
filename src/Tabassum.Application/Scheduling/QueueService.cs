using System.Buffers.Text;
using System.Security.Cryptography;
using System.Text;
using Tabassum.Application.Abstractions;
using Tabassum.Application.Scheduling;
using Tabassum.Contracts;
using Tabassum.Domain.Messaging;
using Tabassum.Domain.Scheduling;
using Microsoft.EntityFrameworkCore;

namespace Tabassum.Application.Scheduling;

/// <summary>The live queue of arrived patients and the settings of the waiting-room screen.</summary>
public sealed class QueueService(IAppDbContext db, IUserDirectory users, ITenantContext tenant, IAuditWriter audit, TimeProvider clock)
{
    public async Task<QueueDto> GetAsync(CancellationToken ct)
    {
        var (date, _) = await TodayAsync(ct);
        var now = clock.GetUtcNow();
        var rows = await QueueReader.ReadAsync(db, date, null, now, ct);
        var patientIds = rows.Select(r => r.Appointment.PatientId).Distinct().ToList();
        var patients = await db.Patients.AsNoTracking().Where(p => patientIds.Contains(p.Id))
            .Select(p => new { p.Id, p.LastName, p.FirstName })
            .ToDictionaryAsync(p => p.Id, p => $"{p.LastName} {p.FirstName}", ct);
        var names = (await users.ListAsync(tenant.RequireOrganization(), ct)).ToDictionary(u => u.Id, u => u.FullName);

        return new QueueDto(date, now, rows.Select(r => new QueueTicketDto(
            r.Ticket.Id, r.Appointment.Id, r.Appointment.PatientId, r.Ticket.Code, r.View.ToString(),
            patients.GetValueOrDefault(r.Appointment.PatientId, ""), r.Appointment.DentistId, names.GetValueOrDefault(r.Appointment.DentistId, ""),
            r.Appointment.StartsAt, r.Ticket.ArrivedAt, r.Appointment.StartedAt, r.Ticket.CalledAt,
            r.Ticket.FinishedAt ?? (r.View == QueueView.Done ? r.Appointment.CompletedAt : null),
            r.Ticket.ChairId, r.Ticket.Place, r.Ticket.CallCount,
            r.Estimate?.Start, r.Estimate?.WaitMinutes, r.Estimate?.DelayMinutes ?? 0,
            QueueEstimator.Warning(r.Estimate?.DelayMinutes ?? 0))).ToList());
    }

    /// <summary>Gives every arrived patient of today a ticket. Safe to call repeatedly and from several screens at once.</summary>
    public async Task<QueueDto> SyncAsync(CancellationToken ct)
    {
        await EnsureTicketsAsync(ct);
        return await GetAsync(ct);
    }

    public async Task EnsureTicketsAsync(CancellationToken ct)
    {
        var (date, zone) = await TodayAsync(ct);
        await using var transaction = await db.BeginTransactionAsync(ct);
        await db.LockQueueAsync(ct);
        await IssueMissingAsync(date, zone, ct);
        await transaction.CommitAsync(ct);
    }

    /// <summary>Marks today's visit as arrived (if it is not yet) and returns the queue with its ticket.</summary>
    public async Task<QueueDto> CheckInAsync(QueueCheckInRequest request, CancellationToken ct)
    {
        var (date, zone) = await TodayAsync(ct);
        await using (var transaction = await db.BeginTransactionAsync(ct))
        {
            // The lock comes first: a second check-in then reads what the first one wrote.
            await db.LockQueueAsync(ct);
            var a = await db.Appointments.SingleOrDefaultAsync(x => x.Id == request.AppointmentId, ct) ?? throw new NotFoundException();
            if (ClinicTime.LocalDate(a.StartsAt, zone) != date)
                throw new ConflictException("Only today's visits can be checked in.", "queue.notToday");
            if (a.Status is AppointmentStatus.Scheduled or AppointmentStatus.Confirmed)
            {
                a.ChangeStatus(AppointmentStatus.Arrived, clock.GetUtcNow());
                audit.Record($"appointment.status:{AppointmentStatus.Arrived}", nameof(Appointment), a.Id.ToString());
                await db.SaveChangesAsync(ct);
            }
            else if (a.Status is not (AppointmentStatus.Arrived or AppointmentStatus.InProgress))
                throw new ConflictException("This visit is already closed.", "queue.closed");
            await IssueMissingAsync(date, zone, ct);
            await transaction.CommitAsync(ct);
        }
        return await GetAsync(ct);
    }

    private async Task IssueMissingAsync(DateOnly date, TimeZoneInfo zone, CancellationToken ct)
    {
        var day = ClinicTime.CalendarDay(date, zone);
        var arrived = await db.Appointments.AsNoTracking()
            .Where(a => (a.Status == AppointmentStatus.Arrived || a.Status == AppointmentStatus.InProgress)
                        && a.ArrivedAt != null && a.ArrivedAt >= day.Start && a.ArrivedAt < day.End
                        && !db.QueueTickets.Any(t => t.AppointmentId == a.Id && t.LocalDate == date))
            .OrderBy(a => a.ArrivedAt).ThenBy(a => a.StartsAt).ThenBy(a => a.Id)
            .Select(a => new { a.Id, a.ClinicId, a.ArrivedAt })
            .ToListAsync(ct);
        if (arrived.Count == 0) return;

        var last = await db.QueueTickets.Where(t => t.LocalDate == date)
            .GroupBy(t => t.ClinicId)
            .Select(g => new { ClinicId = g.Key, Number = g.Max(t => t.Number) })
            .ToDictionaryAsync(x => x.ClinicId, x => x.Number, ct);
        foreach (var a in arrived)
        {
            var number = last.GetValueOrDefault(a.ClinicId) + 1;
            last[a.ClinicId] = number;
            var ticket = QueueTicket.Issue(a.ClinicId, a.Id, date, number, a.ArrivedAt!.Value);
            db.QueueTickets.Add(ticket);
            audit.Record("queue.ticket.issued", nameof(QueueTicket), ticket.Id.ToString());
        }
        await db.SaveChangesAsync(ct);
    }

    public async Task<IReadOnlyList<QueuePlaceDto>> PlacesAsync(CancellationToken ct)
    {
        var places = await (
            from c in db.Chairs.AsNoTracking()
            join r in db.Rooms.AsNoTracking() on c.RoomId equals r.Id
            where c.IsActive && r.IsActive
            orderby r.Name, c.Name
            select new { c.Id, Chair = c.Name, RoomId = r.Id, Room = r.Name }).ToListAsync(ct);
        var perRoom = places.GroupBy(p => p.RoomId).ToDictionary(g => g.Key, g => g.Count());
        return places.Select(p => new QueuePlaceDto(p.Id, perRoom[p.RoomId] > 1 ? $"{p.Room}, {p.Chair}" : p.Room)).ToList();
    }

    /// <summary>Call and recall are the same action; every one of them is logged.</summary>
    public Task CallAsync(Guid ticketId, QueueCallRequest request, CancellationToken ct) =>
        ActAsync(ticketId, QueueAction.Call, async (ticket, appointment) =>
        {
            var chairId = request.ChairId ?? ticket.ChairId ?? appointment.ChairId;
            var place = chairId is null ? null : (await PlacesAsync(ct)).FirstOrDefault(p => p.ChairId == chairId)?.Label;
            if (chairId is not null && place is null)
            {
                if (request.ChairId is not null) throw new ConflictException("Chair not found.", "queue.noChair");
                chairId = null;
            }
            ticket.Call(clock.GetUtcNow(), chairId, place);
            db.QueueCalls.Add(QueueCall.For(ticket, tenant.UserId));
        }, ct);

    public Task SkipAsync(Guid ticketId, CancellationToken ct) =>
        ActAsync(ticketId, QueueAction.Skip, (ticket, _) => { ticket.Skip(clock.GetUtcNow()); return Task.CompletedTask; }, ct);

    public Task ReturnAsync(Guid ticketId, CancellationToken ct) =>
        ActAsync(ticketId, QueueAction.Return, (ticket, _) => { ticket.ReturnToQueue(); return Task.CompletedTask; }, ct);

    public Task StartAsync(Guid ticketId, CancellationToken ct) =>
        ActAsync(ticketId, QueueAction.Start, (_, appointment) =>
        {
            appointment.ChangeStatus(AppointmentStatus.InProgress, clock.GetUtcNow());
            return Task.CompletedTask;
        }, ct);

    public Task FinishAsync(Guid ticketId, CancellationToken ct) =>
        ActAsync(ticketId, QueueAction.Finish, (ticket, appointment) =>
        {
            var now = clock.GetUtcNow();
            ticket.Finish(now);
            if (appointment.Status == AppointmentStatus.InProgress) appointment.ChangeStatus(AppointmentStatus.Completed, now);
            return Task.CompletedTask;
        }, ct);

    private async Task ActAsync(Guid ticketId, QueueAction action, Func<QueueTicket, Appointment, Task> apply, CancellationToken ct)
    {
        var ticket = await db.QueueTickets.SingleOrDefaultAsync(x => x.Id == ticketId, ct) ?? throw new NotFoundException();
        var appointment = await db.Appointments.SingleAsync(x => x.Id == ticket.AppointmentId, ct);
        var (date, _) = await TodayAsync(ct);
        if (ticket.LocalDate != date || !QueueRules.Allows(action, QueueRules.Effective(ticket.State, appointment.Status)))
            throw new ConflictException("The ticket has changed. Refresh the queue.", "queue.changed");
        await apply(ticket, appointment);
        audit.Record($"queue.ticket.{action.ToString().ToLowerInvariant()}", nameof(QueueTicket), ticket.Id.ToString());
        await db.SaveChangesAsync(ct);
    }

    public async Task<QueueBoardSettingsDto> GetBoardAsync(CancellationToken ct)
    {
        var clinicId = await PrimaryClinicAsync(ct);
        var board = await db.QueueBoards.AsNoTracking().SingleOrDefaultAsync(x => x.ClinicId == clinicId, ct);
        return Map(board ?? QueueBoard.Create(clinicId));
    }

    public async Task<QueueBoardSettingsDto> SaveBoardAsync(QueueBoardSettingsInput input, CancellationToken ct)
    {
        var languages = (input.Languages ?? []).Distinct().ToList();
        new Validator()
            .Optional(input.Title, nameof(input.Title), 100)
            .Check(languages.Count > 0 && languages.All(l => MessageTexts.Languages.Contains(l)), nameof(input.Languages), "Choose ru, tg or en.")
            .ThrowIfInvalid();
        var board = await BoardForWriteAsync(ct);
        board.Configure(input.Title, languages, input.ShowWait, input.SoundDefault);
        audit.Record("queue.board.settings", nameof(QueueBoard), board.Id.ToString());
        await db.SaveChangesAsync(ct);
        return Map(board);
    }

    /// <summary>Creates a new link; the previous one stops working at once.</summary>
    public async Task<QueueBoardTokenDto> IssueTokenAsync(CancellationToken ct)
    {
        var board = await BoardForWriteAsync(ct);
        var token = Base64Url.EncodeToString(RandomNumberGenerator.GetBytes(32));
        var now = clock.GetUtcNow();
        board.Issue(HashToken(token), now, tenant.UserId);
        audit.Record("queue.board.token-issued", nameof(QueueBoard), board.Id.ToString());
        await db.SaveChangesAsync(ct);
        return new QueueBoardTokenDto(token, now);
    }

    public async Task RevokeTokenAsync(CancellationToken ct)
    {
        var board = await BoardForWriteAsync(ct);
        board.Revoke();
        audit.Record("queue.board.token-revoked", nameof(QueueBoard), board.Id.ToString());
        await db.SaveChangesAsync(ct);
    }

    internal static string HashToken(string token) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token)));

    private async Task<QueueBoard> BoardForWriteAsync(CancellationToken ct)
    {
        var clinicId = await PrimaryClinicAsync(ct);
        var board = await db.QueueBoards.SingleOrDefaultAsync(x => x.ClinicId == clinicId, ct);
        if (board is null) db.QueueBoards.Add(board = QueueBoard.Create(clinicId));
        return board;
    }

    private Task<Guid> PrimaryClinicAsync(CancellationToken ct) => db.Clinics.Where(c => c.IsPrimary).Select(c => c.Id).SingleAsync(ct);

    private async Task<(DateOnly Date, TimeZoneInfo Zone)> TodayAsync(CancellationToken ct)
    {
        var organizationId = tenant.RequireOrganization();
        var zoneId = await db.Organizations.AsNoTracking().Where(o => o.Id == organizationId).Select(o => o.TimeZoneId).SingleAsync(ct);
        var zone = TimeZoneInfo.FindSystemTimeZoneById(zoneId);
        return (ClinicTime.LocalDate(clock.GetUtcNow(), zone), zone);
    }

    private static QueueBoardSettingsDto Map(QueueBoard b) =>
        new(b.Title, b.Languages.Split(','), b.ShowWait, b.SoundDefault, b.TokenHash is not null, b.IssuedAt);
}
