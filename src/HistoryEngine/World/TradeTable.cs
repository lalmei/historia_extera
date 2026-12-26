using HistoryEngine.Entities;

namespace HistoryEngine.World;

/// <summary>The trades one world can have: the engine's own, less and more what an author asked for.</summary>
/// <remarks>
/// A forbidden trade keeps its row and is worth nothing. What stands on it then goes too, by the rule that
/// already takes the baker away with the miller, and no craftsman is given it as a specialty.
/// </remarks>
internal sealed class TradeTable
{
    private readonly Dictionary<string, int> _index = new(StringComparer.Ordinal);
    private readonly Dictionary<Craft, int[]> _within = new();
    private readonly int[][] _needed;
    private readonly bool[] _forbidden;

    /// <param name="within">The narrower trades of each craft, by id.</param>
    /// <param name="forbidden">Ids of trades that do not exist here.</param>
    public TradeTable(
        IReadOnlyList<TownTrade> all, IReadOnlyDictionary<Craft, string[]> within, IReadOnlyCollection<string> forbidden)
    {
        All = all;
        for (int i = 0; i < all.Count; i++) _index.Add(all[i].Id, i);

        _needed = all.Select(trade => trade.Requires.Select(id => _index[id]).ToArray()).ToArray();
        _forbidden = all.Select(trade => forbidden.Contains(trade.Id)).ToArray();
        foreach (Craft craft in Enum.GetValues<Craft>())
        {
            if (within.TryGetValue(craft, out string[]? ids)) _within[craft] = ids.Select(id => _index[id]).ToArray();
        }
    }

    public IReadOnlyList<TownTrade> All { get; }

    /// <summary>The trade of this id, or null when there is none.</summary>
    public TownTrade? Find(string id) => _index.TryGetValue(id, out int at) ? All[at] : null;

    /// <summary>Trades of the same town this one cannot do without.</summary>
    public int[] Needed(int at) => _needed[at];

    public bool Forbids(int at) => _forbidden[at];

    /// <summary>The narrower trades of a craft, forbidden ones included.</summary>
    public int[] Within(Craft craft) => _within.TryGetValue(craft, out int[]? within) ? within : Array.Empty<int>();
}
