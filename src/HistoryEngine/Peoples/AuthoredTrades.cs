using System.Text.Json;
using System.Text.Json.Serialization;
using HistoryEngine.Entities;
using HistoryEngine.World;

namespace HistoryEngine.Peoples;

/// <summary>What a trade is called. One language can be left out.</summary>
public sealed record TradeName(string? En, string? Fr);

/// <summary>A trade the engine does not have. See <see cref="TownTrade"/> for what its fields do.</summary>
public sealed record AuthoredTrade
{
    public string Id { get; init; } = string.Empty;

    /// <summary>One text for every language, or an object with <c>en</c>, <c>fr</c> or both.</summary>
    public JsonElement Name { get; init; }

    public string? Family { get; init; }

    /// <summary>The smallest town that has it.</summary>
    public string? Tier { get; init; }

    public double? Weight { get; init; }

    public bool OnTheLand { get; init; }

    public IReadOnlyList<string> Needs { get; init; } = Array.Empty<string>();

    /// <summary>The craft a named craftsman keeps it within, if any.</summary>
    public string? Craft { get; init; }

    [JsonExtensionData]
    public Dictionary<string, JsonElement>? Unknown { get; init; }
}

/// <summary>
/// The trades of the towns as an author wants them: other words, fewer of them, or more.
/// </summary>
/// <remarks>
/// For the whole world and not for one people: a town changes hands and keeps its shops. Like the trades
/// themselves it changes no event, so a pack can take this up at any time and keep its history.
/// </remarks>
public sealed record AuthoredTrades
{
    private const double MostWeight = 10.0;

    /// <summary>Other words for a trade of the engine, by its id. Written as <see cref="AuthoredTrade.Name"/> is.</summary>
    public IReadOnlyDictionary<string, JsonElement> Rename { get; init; } = new Dictionary<string, JsonElement>();

    /// <summary>Ids of trades that do not exist in this world.</summary>
    public IReadOnlyList<string> Forbid { get; init; } = Array.Empty<string>();

    public IReadOnlyList<AuthoredTrade> Add { get; init; } = Array.Empty<AuthoredTrade>();

    [JsonExtensionData]
    public Dictionary<string, JsonElement>? Unknown { get; init; }

    internal void Validate()
    {
        PeoplePack.Known(Unknown, "trades");

        foreach (string id in Sorted(Rename.Keys))
        {
            if (TownTrades.Standard.Find(id) is null) throw Fault("rename", $"no trade '{id}'");
            if (Forbid.Contains(id)) throw Fault("rename", $"'{id}' is forbidden as well");
            NameOf(Rename[id], $"rename, '{id}'");
        }

        foreach (string id in Forbid)
        {
            TownTrade trade = TownTrades.Standard.Find(id) ?? throw Fault("forbid", $"no trade '{id}'");
            if (trade.Craft != Entities.Craft.None)
            {
                throw Fault("forbid", $"'{id}' is a craft that people of the chronicle take up; it can only be renamed");
            }
        }

        for (int i = 0; i < Add.Count; i++)
        {
            AuthoredTrade trade = Add[i];
            if (string.IsNullOrWhiteSpace(trade.Id)) throw Fault($"add[{i}]", "needs an 'id'");

            string where = $"add, '{trade.Id}'";
            PeoplePack.Known(trade.Unknown, "trades." + where);
            if (TownTrades.Standard.Find(trade.Id) is not null)
            {
                throw Fault(where, "the engine has a trade of that id; 'rename' changes its name");
            }

            for (int j = 0; j < i; j++)
            {
                if (Add[j].Id == trade.Id) throw Fault(where, "id used twice");
            }

            NameOf(trade.Name, where);
            One<TradeFamily>(trade.Family, where, "family");
            One<SettlementTier>(trade.Tier, where, "tier");
            if (trade.Weight is not { } weight) throw Fault(where, "needs a 'weight'");
            if (!(weight > 0.0 && weight <= MostWeight)) throw Fault(where, $"weight must be above 0 and at most {MostWeight:0}");

            foreach (string need in trade.Needs) One<TradeNeed>(need, where, "need");
            if (trade.Craft is not null) One<Craft>(trade.Craft, where, "craft");
        }
    }

    /// <summary>The engine's trades with these changes. The section must have been validated.</summary>
    internal TradeTable Table()
    {
        var all = new List<TownTrade>(TownTrades.All);
        var within = new Dictionary<Craft, string[]>(TownTrades.Within);
        foreach (AuthoredTrade trade in Add)
        {
            var needs = TradeNeed.None;
            foreach (string need in trade.Needs) needs |= One<TradeNeed>(need, trade.Id, "need");

            all.Add(new TownTrade(
                trade.Id, One<TradeFamily>(trade.Family, trade.Id, "family"), trade.Weight!.Value,
                One<SettlementTier>(trade.Tier, trade.Id, "tier"), needs, trade.OnTheLand, Entities.Craft.None, Array.Empty<string>()));
            if (trade.Craft is null) continue;

            Craft craft = One<Craft>(trade.Craft, trade.Id, "craft");
            string[] others = within.TryGetValue(craft, out string[]? known) ? known : Array.Empty<string>();
            within[craft] = others.Append(trade.Id).ToArray();
        }

        return new TradeTable(all, within, Forbid);
    }

    /// <summary>The author's words by trade, for the reader of the world file. Null when there are none.</summary>
    internal IReadOnlyDictionary<string, TradeName>? Names()
    {
        var names = new SortedDictionary<string, TradeName>(StringComparer.Ordinal);
        foreach (string id in Rename.Keys) names[id] = NameOf(Rename[id], id);
        foreach (AuthoredTrade trade in Add) names[trade.Id] = NameOf(trade.Name, trade.Id);
        return names.Count == 0 ? null : names;
    }

    private static TradeName NameOf(JsonElement written, string where)
    {
        if (written.ValueKind == JsonValueKind.String) return new(Text(written, where), Text(written, where));
        if (written.ValueKind != JsonValueKind.Object) throw Fault(where, "needs a name: a text, or one for 'en', 'fr' or both");

        string? en = null;
        string? fr = null;
        foreach (JsonProperty one in written.EnumerateObject())
        {
            if (one.Name == "en") en = Text(one.Value, where);
            else if (one.Name == "fr") fr = Text(one.Value, where);
            else throw Fault(where, $"no language '{one.Name}'; known: en, fr");
        }

        return en is null && fr is null ? throw Fault(where, "needs a name in 'en', 'fr' or both") : new(en, fr);
    }

    private static string Text(JsonElement written, string where) =>
        written.ValueKind == JsonValueKind.String && written.GetString() is { } text && !string.IsNullOrWhiteSpace(text)
            ? text
            : throw Fault(where, "a name must be a text and cannot be empty");

    /// <summary>One word of a closed list, in any case as elsewhere in the pack.</summary>
    private static T One<T>(string? word, string where, string what)
        where T : struct, Enum
    {
        // "None" is how the engine writes that there is none. An author leaves the field out.
        string[] known = Enum.GetNames<T>().Where(name => name != "None").ToArray();
        if (word is null) throw Fault(where, $"needs a '{what}'; known: {string.Join(", ", known)}");

        string? found = Array.Find(known, name => string.Equals(name, word, StringComparison.OrdinalIgnoreCase));
        return found is null
            ? throw Fault(where, $"no {what} '{word}'; known: {string.Join(", ", known)}")
            : Enum.Parse<T>(found);
    }

    private static string[] Sorted(IEnumerable<string> ids) => ids.OrderBy(id => id, StringComparer.Ordinal).ToArray();

    private static PeoplePackException Fault(string where, string problem) => new($"trades.{where}: {problem}");
}
