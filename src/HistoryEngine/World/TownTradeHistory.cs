namespace HistoryEngine.World;

/// <summary>One trade of a town through the years.</summary>
/// <param name="Trade">Its id in the table of the world: one of <see cref="TownTrades.All"/>, or an author's own.</param>
/// <param name="Steps">
/// Year and count by turns: from each year on, about so many households or shops. A count of zero is the
/// year it was no longer there.
/// </param>
public sealed record TownTradeSpan(string Trade, TradeFamily Family, bool OnTheLand, IReadOnlyList<int> Steps);

/// <summary>What each reading of a town's trades changed, and nothing for the years it did not.</summary>
/// <remarks>
/// Read every ten years, and at once when the town is new or changes its rank or its character. Counts are
/// written in round numbers and only when they have moved by a fifth: they are estimates, and a town that
/// goes from eleven weavers to twelve has told the reader nothing.
/// </remarks>
internal sealed class TownTradeHistory
{
    internal const int Every = 10;

    private static readonly int[] Round =
        { 0, 1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50, 60, 80, 100, 120, 150, 200, 250, 300, 400, 500, 600, 800, 1000 };

    // By place in the world's table, whose length is known at the first reading.
    private int[] _written = Array.Empty<int>();
    private List<int>?[] _steps = Array.Empty<List<int>?>();
    private int[]? _last;
    private int _character = -1;

    /// <summary>Whether this town has to be read this year.</summary>
    public bool Due(int year, Entities.Settlement town) => year % Every == 0 || _character != CharacterOf(town);

    public void Observe(WorldState world, Entities.Settlement town, int year, RouteNeighbours routes)
    {
        _character = CharacterOf(town);
        _last = TownTrades.At(world, town, _last, routes);
        if (_written.Length == 0)
        {
            _written = new int[_last.Length];
            _steps = new List<int>?[_last.Length];
        }

        for (int i = 0; i < _last.Length; i++)
        {
            int was = _written[i];
            int now = _last[i];
            if (now == was || (was > 0 && now > 0 && Math.Abs(now - was) < was * 0.2)) continue;

            int written = Rounded(now);
            if (written == was) continue;
            _written[i] = written;
            (_steps[i] ??= new()).AddRange(new[] { year, written });
        }
    }

    public IReadOnlyList<TownTradeSpan> Spans(TradeTable table)
    {
        var spans = new List<TownTradeSpan>();
        for (int i = 0; i < _steps.Length; i++)
        {
            if (_steps[i] is not { } steps) continue;
            TownTrade trade = table.All[i];
            spans.Add(new TownTradeSpan(trade.Id, trade.Family, trade.OnTheLand, steps));
        }

        return spans;
    }

    internal static int Rounded(int count)
    {
        int best = Round[^1];
        foreach (int step in Round)
        {
            if (Math.Abs(step - count) < Math.Abs(best - count)) best = step;
        }

        return best;
    }

    private static int CharacterOf(Entities.Settlement town) => ((int)town.Tier * 100) + (int)town.Specialization;
}
