using Tabassum.Api.Security;

namespace Tabassum.SecurityTests;

public class RequestLogRedactionTests
{
    [Theory]
    [InlineData("/api/public/board/abc123", "/api/public/board/***")]
    [InlineData("/API/public/Board/abc123/more", "/api/public/board/***")]
    [InlineData("/board/abc123", "/board/***")]
    [InlineData("/api/patients", "/api/patients")]
    public void The_board_secret_never_reaches_the_request_log(string path, string logged) =>
        Assert.Equal(logged, RequestLogRedaction.Path(path));
}
