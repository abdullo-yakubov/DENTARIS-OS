using Tabassum.Domain.Messaging;

namespace Tabassum.Application.Messaging;

public sealed record GatewayMessage(MessageChannel Channel, string Address, string Body);
public sealed record GatewayResult(bool Accepted, string? Error);

/// <summary>Port to a real messaging provider. None is connected: staff send messages themselves.</summary>
public interface IMessageGateway
{
    bool IsConnected { get; }
    Task<GatewayResult> SendAsync(GatewayMessage message, CancellationToken ct);
}

/// <summary>Never touches the network.</summary>
public sealed class DisabledMessageGateway : IMessageGateway
{
    public bool IsConnected => false;

    public Task<GatewayResult> SendAsync(GatewayMessage message, CancellationToken ct) =>
        Task.FromResult(new GatewayResult(false, "No messaging provider is connected."));
}
