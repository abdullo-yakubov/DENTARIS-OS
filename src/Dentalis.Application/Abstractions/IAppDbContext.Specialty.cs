using Dentalis.Domain.Clinical.Specialty;
using Microsoft.EntityFrameworkCore;

namespace Dentalis.Application.Abstractions;

public partial interface IAppDbContext
{
    DbSet<PerioExam> PerioExams { get; }
    DbSet<EndoRecord> EndoRecords { get; }
    DbSet<ImplantRecord> ImplantRecords { get; }
    DbSet<ImplantEvent> ImplantEvents { get; }
    DbSet<OrthoRecord> OrthoRecords { get; }
    DbSet<OrthoVisit> OrthoVisits { get; }
}
