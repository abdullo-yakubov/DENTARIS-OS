using Tabassum.Application.Scheduling;
using Tabassum.Domain.Scheduling;

namespace Tabassum.UnitTests;

public class BookingTests
{
    private static readonly DateTimeOffset At = new(2027, 1, 11, 4, 0, 0, TimeSpan.Zero);

    private static BookingRequest NewRequest() =>
        BookingRequest.Create(Guid.NewGuid(), At, 30, "Test", "Patient", "+992 90 000 00 01", "992900000001", null, "ABCD2345", At.AddDays(-1));

    [Theory]
    [InlineData("Ab", 30, 14, 12)]
    [InlineData("has space", 30, 14, 12)]
    [InlineData("-leading", 30, 14, 12)]
    [InlineData("ok-slug", 5, 14, 12)]
    [InlineData("ok-slug", 30, 0, 12)]
    [InlineData("ok-slug", 30, 61, 12)]
    [InlineData("ok-slug", 30, 14, 169)]
    public void Settings_reject_values_outside_the_limits(string slug, int duration, int horizon, int lead)
    {
        var s = OnlineBookingSettings.Create("clinic");
        Assert.ThrowsAny<ArgumentException>(() => s.Update(slug, true, duration, horizon, lead, null));
    }

    [Fact]
    public void A_request_is_handled_only_once()
    {
        var confirmed = NewRequest();
        confirmed.Confirm(Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), At);
        Assert.Equal(BookingRequestStatus.Confirmed, confirmed.Status);
        Assert.Throws<InvalidOperationException>(() => confirmed.Decline("late", Guid.NewGuid(), At));

        var declined = NewRequest();
        declined.Decline("Busy", Guid.NewGuid(), At);
        Assert.Throws<InvalidOperationException>(() => declined.Confirm(Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), At));
    }

    [Fact]
    public void Reference_is_short_and_unambiguous()
    {
        var codes = Enumerable.Range(0, 200).Select(_ => PublicBookingService.NewReference()).ToList();
        Assert.All(codes, c =>
        {
            Assert.Equal(PublicBookingService.ReferenceLength, c.Length);
            Assert.All(c, ch => Assert.Contains(ch, PublicBookingService.ReferenceAlphabet));
        });
        Assert.DoesNotContain(PublicBookingService.ReferenceAlphabet, ch => "0O1I".Contains(ch));
        Assert.Equal(codes.Count, codes.Distinct().Count());
    }

    [Theory]
    [InlineData("Smile Dental", "smile-dental")]
    [InlineData("Клиника «Ҳаёт»", "klinika-hayot")]
    [InlineData("  A  ", "clinic")]
    public void Slug_suggestion_is_latin_and_valid(string name, string expected)
    {
        var slug = BookingService.SuggestSlug(name);
        Assert.Equal(expected, slug);
        OnlineBookingSettings.Create("clinic").Update(slug, false, 30, 14, 12, null);
    }

    [Theory]
    [InlineData("992901112233", "901112233")]
    [InlineData("901112233", "901112233")]
    [InlineData("12345", "12345")]
    public void Phone_tail_ignores_the_country_code(string digits, string expected) =>
        Assert.Equal(expected, BookingService.PhoneTail(digits));
}
