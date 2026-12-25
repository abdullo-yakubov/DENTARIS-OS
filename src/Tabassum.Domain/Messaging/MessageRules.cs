using System.Text.RegularExpressions;

namespace Tabassum.Domain.Messaging;

/// <summary>
/// Built-in texts and safe placeholders. There is deliberately no placeholder for a diagnosis, treatment, dentist note or
/// visit reason: clinical information never goes into a message.
/// </summary>
public static partial class MessageTexts
{
    public const int MaxBodyLength = 600;
    public static readonly IReadOnlyList<string> Languages = ["ru", "tg", "en"];
    public static readonly IReadOnlyList<string> Placeholders = ["firstName", "clinicName", "clinicPhone", "date", "time", "amount"];

    [GeneratedRegex(@"\{([A-Za-z]+)\}")]
    private static partial Regex Placeholder();

    public static IReadOnlyList<string> UnknownPlaceholders(string body) =>
        Placeholder().Matches(body).Select(m => m.Groups[1].Value).Where(n => !Placeholders.Contains(n)).Distinct().ToList();

    /// <summary>Fills the placeholders. Names without a value are returned so that a half-filled text is never prepared.</summary>
    public static (string Text, IReadOnlyList<string> Missing) Render(string body, IReadOnlyDictionary<string, string> values)
    {
        var missing = new List<string>();
        var text = Placeholder().Replace(body, m =>
        {
            var name = m.Groups[1].Value;
            // The clinic phone is optional: not every clinic has filled it in.
            if (Placeholders.Contains(name) && values.TryGetValue(name, out var value) && (value.Length > 0 || name == "clinicPhone")) return value;
            if (!missing.Contains(name)) missing.Add(name);
            return m.Value;
        });
        return (text.Trim(), missing);
    }

    public static string Default(MessageKind kind, string language) => (kind, language) switch
    {
        (MessageKind.Reminder, "tg") => "Салом, {firstName}! Ёдрас мекунем: шуморо {date} соати {time} дар {clinicName} интизорем. Тел.: {clinicPhone}",
        (MessageKind.Reminder, "en") => "Hello, {firstName}! A reminder: {clinicName} expects you on {date} at {time}. Phone: {clinicPhone}",
        (MessageKind.Reminder, _) => "Здравствуйте, {firstName}! Напоминаем: ждём вас {date} в {time} в клинике {clinicName}. Тел.: {clinicPhone}",
        (MessageKind.FollowUp, "tg") => "Салом, {firstName}! Аҳволи шумо чӣ хел аст? Агар савол бошад, ба {clinicName} занг занед: {clinicPhone}",
        (MessageKind.FollowUp, "en") => "Hello, {firstName}! How are you doing? If you have questions, call {clinicName}: {clinicPhone}",
        (MessageKind.FollowUp, _) => "Здравствуйте, {firstName}! Как вы себя чувствуете? Если есть вопросы, позвоните в {clinicName}: {clinicPhone}",
        (MessageKind.Debt, "tg") => "Салом, {firstName}! Дар {clinicName} {amount} пардохтнашуда мондааст. Барои тафсилот: {clinicPhone}",
        (MessageKind.Debt, "en") => "Hello, {firstName}! There is an outstanding balance of {amount} at {clinicName}. Details: {clinicPhone}",
        (MessageKind.Debt, _) => "Здравствуйте, {firstName}! В клинике {clinicName} за вами числится {amount} к оплате. Подробности: {clinicPhone}",
        (MessageKind.Birthday, "tg") => "{firstName}, зодрӯз муборак! Дастаи {clinicName} ба шумо саломатӣ мехоҳад.",
        (MessageKind.Birthday, "en") => "Happy birthday, {firstName}! The team of {clinicName} wishes you good health.",
        (MessageKind.Birthday, _) => "{firstName}, с днём рождения! Команда {clinicName} желает вам здоровья.",
        _ => throw new ArgumentOutOfRangeException(nameof(kind)),
    };
}

public static class QuietHours
{
    /// <summary>Start is inside the quiet time, end is outside it. Equal values switch quiet hours off.</summary>
    public static bool IsQuiet(TimeOnly local, TimeOnly start, TimeOnly end)
    {
        if (start == end) return false;
        return start < end ? local >= start && local < end : local >= start || local < end;
    }
}
