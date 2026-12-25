using Tabassum.Application.Abstractions;
using Tabassum.Application.Scheduling;
using Tabassum.Contracts;
using Tabassum.Domain.Scheduling;
using Microsoft.EntityFrameworkCore;

namespace Tabassum.Application.Scheduling;

/// <summary>
/// The anonymous waiting-room screen. The organization comes only from a board found by the hash of its secret link.
/// Read only; returns ticket codes and places, never anything that leads to a person.
/// </summary>
public sealed class PublicQueueService(IAppDbContext db, IPublicTenantScope scope, TimeProvider clock)
{
    private const int TokenLength = 43;

    public async Task<PublicQueueBoardDto> GetAsync(string token, CancellationToken ct)
    {
        // Unknown, revoked and malformed links answer the same way.
        if (token is not { Length: TokenLength }) throw new NotFoundException();
        var hash = QueueService.HashToken(token);
        var board = await db.QueueBoards.IgnoreQueryFilters().AsNoTracking().SingleOrDefaultAsync(x => x.TokenHash == hash, ct)
                    ?? throw new NotFoundException();
        scope.Enter(board.OrganizationId);

        var zoneId = await db.Organizations.AsNoTracking().Where(o => o.Id == board.OrganizationId).Select(o => o.TimeZoneId).SingleAsync(ct);
        var clinicName = await db.Clinics.AsNoTracking().Where(c => c.Id == board.ClinicId).Select(c => c.Name).SingleAsync(ct);
        var now = clock.GetUtcNow();
        var date = ClinicTime.LocalDate(now, TimeZoneInfo.FindSystemTimeZoneById(zoneId));
        var rows = await QueueReader.ReadAsync(db, date, board.ClinicId, now, ct);

        var tickets = rows
            .Where(r => r.View is QueueView.Waiting or QueueView.Called or QueueView.InService)
            .OrderBy(r => r.View == QueueView.Called ? 0 : r.View == QueueView.Waiting ? 1 : 2)
            .ThenByDescending(r => r.View == QueueView.Called ? r.Ticket.CalledAt : null)
            .ThenBy(r => r.Estimate?.Start)
            .ThenBy(r => r.Ticket.Number)
            .Select(r => new PublicQueueTicketDto(
                r.Ticket.Code, r.View.ToString(),
                r.View == QueueView.Waiting ? null : r.Ticket.Place,
                board.ShowWait && r.View == QueueView.Waiting ? r.Estimate?.WaitMinutes : null,
                r.View == QueueView.Called ? r.Ticket.CalledAt : null))
            .ToList();

        return new PublicQueueBoardDto(clinicName, board.Title, board.Languages.Split(','), board.SoundDefault, zoneId, now, tickets);
    }
}
