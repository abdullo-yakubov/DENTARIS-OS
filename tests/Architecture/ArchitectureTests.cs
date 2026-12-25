using Tabassum.Api.Security;
using NetArchTest.Rules;
using DomainMarker = Tabassum.Domain.Common.Entity;
using AppMarker = Tabassum.Application.NotFoundException;
using InfraMarker = Tabassum.Infrastructure.DependencyInjection;
using ContractsMarker = Tabassum.Contracts.PatientDto;

namespace Tabassum.ArchitectureTests;

public class LayerRules
{
    private static readonly System.Reflection.Assembly Domain = typeof(DomainMarker).Assembly;
    private static readonly System.Reflection.Assembly App = typeof(AppMarker).Assembly;
    private static readonly System.Reflection.Assembly Infra = typeof(InfraMarker).Assembly;
    private static readonly System.Reflection.Assembly Contracts = typeof(ContractsMarker).Assembly;
    private static readonly System.Reflection.Assembly Api = typeof(ApiExceptionHandler).Assembly;

    private static void AssertNoDependency(System.Reflection.Assembly from, params string[] forbidden)
    {
        var result = Types.InAssembly(from).ShouldNot().HaveDependencyOnAny(forbidden).GetResult();
        Assert.True(result.IsSuccessful, "Forbidden dependency in: " + string.Join(", ", result.FailingTypeNames ?? []));
    }

    [Fact] public void Domain_is_independent() =>
        AssertNoDependency(Domain, "Tabassum.Application", "Tabassum.Infrastructure", "Tabassum.Api", "Microsoft.EntityFrameworkCore", "Microsoft.AspNetCore", "Npgsql");

    [Fact] public void Contracts_are_pure_dtos() =>
        AssertNoDependency(Contracts, "Tabassum.Domain", "Tabassum.Application", "Tabassum.Infrastructure", "Tabassum.Api", "Microsoft.EntityFrameworkCore");

    [Fact] public void Application_does_not_depend_on_infrastructure_or_web() =>
        AssertNoDependency(App, "Tabassum.Infrastructure", "Tabassum.Api", "Microsoft.AspNetCore", "Npgsql");

    [Fact] public void Infrastructure_does_not_depend_on_api() =>
        AssertNoDependency(Infra, "Tabassum.Api");

    [Fact] public void Api_does_not_use_dbcontext_directly_in_endpoints()
    {
        var result = Types.InAssembly(Api).That().ResideInNamespace("Tabassum.Api.Endpoints")
            .ShouldNot().HaveDependencyOn("Tabassum.Infrastructure.Persistence").GetResult();
        Assert.True(result.IsSuccessful, "Endpoints must go through Application services: " + string.Join(", ", result.FailingTypeNames ?? []));
    }
}
