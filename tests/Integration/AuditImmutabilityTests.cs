using Tabassum.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;

namespace Tabassum.IntegrationTests;

/// <summary>The database itself refuses to rewrite history, whatever the application does.</summary>
[Collection("api")]
public class AuditImmutabilityTests(TabassumFactory f)
{
    [Theory]
    [InlineData("""UPDATE "AuditEntries" SET "Action" = 'tampered'""")]
    [InlineData("""DELETE FROM "AuditEntries" """)]
    [InlineData("""TRUNCATE TABLE "AuditEntries" """)]
    public async Task Raw_sql_cannot_change_the_audit_log(string sql)
    {
        await Seed.RegisterOwnerAsync(f); // guarantees at least one entry
        using var scope = f.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<TabassumDbContext>();
        var before = await db.AuditEntries.IgnoreQueryFilters().CountAsync(a => a.Action != "tampered");

        var error = await Assert.ThrowsAsync<PostgresException>(() => db.Database.ExecuteSqlRawAsync(sql));

        Assert.Equal(PostgresErrorCodes.IntegrityConstraintViolation, error.SqlState);
        Assert.True(await db.AuditEntries.IgnoreQueryFilters().CountAsync(a => a.Action != "tampered") >= before);
        Assert.False(await db.AuditEntries.IgnoreQueryFilters().AnyAsync(a => a.Action == "tampered"));
    }

    [Fact]
    public async Task Bulk_operations_of_the_orm_are_refused_too()
    {
        await Seed.RegisterOwnerAsync(f);
        using var scope = f.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<TabassumDbContext>();
        await Assert.ThrowsAsync<PostgresException>(() => db.AuditEntries.IgnoreQueryFilters().ExecuteDeleteAsync());
    }
}
