using Tabassum.Application.Abstractions;
using Tabassum.Contracts;
using Tabassum.Domain.Organizations;
using Microsoft.EntityFrameworkCore;

namespace Tabassum.Application.Organizations;

/// <summary>Branches (clinics), treatment rooms and chairs. Rooms/chairs are archived, never deleted.</summary>
public sealed class FacilityService(IAppDbContext db, IAuditWriter audit)
{
    public async Task<IReadOnlyList<BranchDto>> ListAsync(CancellationToken ct)
    {
        var clinics = await db.Clinics.AsNoTracking().OrderByDescending(c => c.IsPrimary).ThenBy(c => c.Name).ToListAsync(ct);
        var rooms = await db.Rooms.AsNoTracking().OrderBy(r => r.Name).ToListAsync(ct);
        var chairs = await db.Chairs.AsNoTracking().OrderBy(c => c.Name).ToListAsync(ct);
        return clinics.Select(c => new BranchDto(c.Id, c.Name, c.Address, c.Phone, c.IsPrimary,
            rooms.Where(r => r.ClinicId == c.Id).Select(r => new RoomDto(r.Id, r.Name, r.IsActive,
                chairs.Where(h => h.RoomId == r.Id).Select(h => new ChairDto(h.Id, h.Name, h.IsActive)).ToList())).ToList())).ToList();
    }

    public async Task<IReadOnlyList<BranchDto>> AddBranchAsync(BranchInput r, CancellationToken ct)
    {
        new Validator().Required(r.Name, nameof(r.Name), 150).Optional(r.Address, nameof(r.Address), 300).Optional(r.Phone, nameof(r.Phone), 40).ThrowIfInvalid();
        var primary = await db.Clinics.AsNoTracking().SingleAsync(c => c.IsPrimary, ct);
        var c = new Clinic
        {
            Name = r.Name.Trim(), Address = r.Address, Phone = r.Phone, IsPrimary = false,
            WorkdayStart = primary.WorkdayStart, WorkdayEnd = primary.WorkdayEnd, SlotMinutes = primary.SlotMinutes,
        };
        db.Clinics.Add(c);
        audit.Record("branch.created", nameof(Clinic), c.Id.ToString());
        await db.SaveChangesAsync(ct);
        return await ListAsync(ct);
    }

    public async Task<IReadOnlyList<BranchDto>> AddRoomAsync(Guid clinicId, NameInput r, CancellationToken ct)
    {
        new Validator().Required(r.Name, nameof(r.Name), 100).ThrowIfInvalid();
        if (!await db.Clinics.AnyAsync(c => c.Id == clinicId, ct)) throw new NotFoundException();
        var room = Room.Create(clinicId, r.Name);
        db.Rooms.Add(room);
        audit.Record("room.created", nameof(Room), room.Id.ToString());
        await db.SaveChangesAsync(ct);
        return await ListAsync(ct);
    }

    public async Task<IReadOnlyList<BranchDto>> AddChairAsync(Guid roomId, NameInput r, CancellationToken ct)
    {
        new Validator().Required(r.Name, nameof(r.Name), 100).ThrowIfInvalid();
        var room = await db.Rooms.AsNoTracking().SingleOrDefaultAsync(x => x.Id == roomId, ct) ?? throw new NotFoundException();
        if (!room.IsActive) throw new ConflictException("Room is archived.");
        var chair = Chair.Create(roomId, r.Name);
        db.Chairs.Add(chair);
        audit.Record("chair.created", nameof(Chair), chair.Id.ToString());
        await db.SaveChangesAsync(ct);
        return await ListAsync(ct);
    }

    public async Task<IReadOnlyList<BranchDto>> ArchiveRoomAsync(Guid roomId, CancellationToken ct)
    {
        var room = await db.Rooms.SingleOrDefaultAsync(x => x.Id == roomId, ct) ?? throw new NotFoundException();
        room.Archive();
        foreach (var ch in await db.Chairs.Where(c => c.RoomId == roomId).ToListAsync(ct)) ch.Archive();
        audit.Record("room.archived", nameof(Room), roomId.ToString());
        await db.SaveChangesAsync(ct);
        return await ListAsync(ct);
    }

    public async Task<IReadOnlyList<BranchDto>> ArchiveChairAsync(Guid chairId, CancellationToken ct)
    {
        var chair = await db.Chairs.SingleOrDefaultAsync(x => x.Id == chairId, ct) ?? throw new NotFoundException();
        chair.Archive();
        audit.Record("chair.archived", nameof(Chair), chairId.ToString());
        await db.SaveChangesAsync(ct);
        return await ListAsync(ct);
    }
}
