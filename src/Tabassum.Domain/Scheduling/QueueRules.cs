namespace Tabassum.Domain.Scheduling;

/// <summary>What a ticket is right now, once the appointment behind it is taken into account.</summary>
public enum QueueView { Waiting, Called, InService, Done, Skipped, Removed }

public enum QueueAction { Call, Skip, Return, Start, Finish }

public static class QueueRules
{
    public static QueueView Effective(QueueState state, AppointmentStatus appointment) => appointment switch
    {
        AppointmentStatus.Cancelled or AppointmentStatus.NoShow => QueueView.Removed,
        AppointmentStatus.Completed => QueueView.Done,
        _ when state == QueueState.Done => QueueView.Done,
        AppointmentStatus.InProgress => QueueView.InService,
        _ => state switch
        {
            QueueState.Called => QueueView.Called,
            QueueState.Skipped => QueueView.Skipped,
            _ => QueueView.Waiting,
        },
    };

    public static bool Allows(QueueAction action, QueueView view) => action switch
    {
        QueueAction.Call or QueueAction.Skip or QueueAction.Start => view is QueueView.Waiting or QueueView.Called,
        QueueAction.Return => view is QueueView.Skipped or QueueView.Called,
        QueueAction.Finish => view is QueueView.Called or QueueView.InService,
        _ => false,
    };
}

/// <summary>Short codes that are easy to read on a screen and to say aloud: A-01 ... A-99, then B-01.</summary>
public static class QueueNumbering
{
    private const int PerLetter = 99;
    private const int Letters = 26;

    public static string Code(int number)
    {
        ArgumentOutOfRangeException.ThrowIfLessThan(number, 1);
        var letter = (char)('A' + (number - 1) / PerLetter % Letters);
        return $"{letter}-{(number - 1) % PerLetter + 1:00}";
    }
}
