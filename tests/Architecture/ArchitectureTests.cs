using Dentalis.Api.Security;
using NetArchTest.Rules;
using DomainMarker = Dentalis.Domain.Common.Entity;
using AppMarker = Dentalis.Application.NotFoundException;
using InfraMarker = Dentalis.Infrastructure.DependencyInjection;
using ContractsMarker = Dentalis.Contracts.PatientDto;

namespace Dentalis.ArchitectureTests;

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
        AssertNoDependency(Domain, "Dentalis.Application", "Dentalis.Infrastructure", "Dentalis.Api", "Microsoft.EntityFrameworkCore", "Microsoft.AspNetCore", "Npgsql");

    [Fact] public void Contracts_are_pure_dtos() =>
        AssertNoDependency(Contracts, "Dentalis.Domain", "Dentalis.Application", "Dentalis.Infrastructure", "Dentalis.Api", "Microsoft.EntityFrameworkCore");

    [Fact] public void Application_does_not_depend_on_infrastructure_or_web() =>
        AssertNoDependency(App, "Dentalis.Infrastructure", "Dentalis.Api", "Microsoft.AspNetCore", "Npgsql");

    [Fact] public void Infrastructure_does_not_depend_on_api() =>
        AssertNoDependency(Infra, "Dentalis.Api");

    [Fact] public void Api_does_not_use_dbcontext_directly_in_endpoints()
    {
        var result = Types.InAssembly(Api).That().ResideInNamespace("Dentalis.Api.Endpoints")
            .ShouldNot().HaveDependencyOn("Dentalis.Infrastructure.Persistence").GetResult();
        Assert.True(result.IsSuccessful, "Endpoints must go through Application services: " + string.Join(", ", result.FailingTypeNames ?? []));
    }
}
