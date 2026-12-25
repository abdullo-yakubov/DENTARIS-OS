using Tabassum.Application;
using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.Mvc;

namespace Tabassum.Api.Security;

public sealed class ApiExceptionHandler(ILogger<ApiExceptionHandler> logger) : IExceptionHandler
{
    public async ValueTask<bool> TryHandleAsync(HttpContext ctx, Exception ex, CancellationToken ct)
    {
        ProblemDetails problem;
        switch (ex)
        {
            case ValidationFailedException v:
                problem = new ValidationProblemDetails(v.Errors.ToDictionary(k => k.Key, k => k.Value)) { Status = 400, Title = "Validation failed." };
                break;
            case NotFoundException: problem = new ProblemDetails { Status = 404, Title = "Not found." }; break;
            case ConflictException c:
                problem = new ProblemDetails { Status = 409, Title = c.Message };
                if (c.Code is not null) problem.Extensions["code"] = c.Code;
                break;
            case AiUnavailableException: problem = new ProblemDetails { Status = 503, Title = "AI provider is unavailable." }; break;
            case ForbiddenException: problem = new ProblemDetails { Status = 403, Title = "Forbidden." }; break;
            case BadHttpRequestException: problem = new ProblemDetails { Status = 400, Title = "Bad request." }; break;
            default:
                // Never leak internals; details only go to the technical log (which must not contain PHI).
                logger.LogError(ex, "Unhandled exception for {Method} {Path}", ctx.Request.Method, ctx.Request.Path);
                problem = new ProblemDetails { Status = 500, Title = "Internal server error." };
                break;
        }
        ctx.Response.StatusCode = problem.Status!.Value;
        await ctx.Response.WriteAsJsonAsync(problem, problem.GetType(), options: null, contentType: "application/problem+json", cancellationToken: ct);
        return true;
    }
}
