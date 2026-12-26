using HistoryEngine.Core;
using HistoryEngine.World;

namespace HistoryEngine.Serialization;

/// <summary>What people of the time wrote to each other, each from where its author stood.</summary>
public sealed record ExportPapers(IReadOnlyList<ExportPaper> All)
{
    internal static ExportPapers? Of(WorldState world) => new(Papers.Of(world).Select(one => new ExportPaper(
        one.Kind,
        one.Case,
        one.Year,
        one.Day,
        one.Season,
        one.Dating,
        one.DatingCount,
        one.AuthorId,
        Known(one.ToId),
        one.PlaceId,
        Known(one.RealmId),
        one.Lines,
        Sorted(one.Names, name => name.ToString()),
        one.Numbers.Count == 0 ? null : Sorted(one.Numbers, number => number),
        one.Words.Count == 0 ? null : Sorted(one.Words, word => word),
        one.Events,
        one.Bend,
        one.AnswersTo < 0 ? null : one.AnswersTo,
        one.Keeper,
        one.KeptAt,
        Known(one.KeptBy),
        one.Damage,
        one.DamageEvent < 0 ? null : one.DamageEvent,
        one.Goods.Count == 0 ? null : one.Goods.Select(good => new ExportPaperGood(good.Good, good.Count, good.Price)).ToArray())).ToArray());

    private static SortedDictionary<string, TOut> Sorted<TIn, TOut>(DetMap<string, TIn> map, Func<TIn, TOut> read)
    {
        var sorted = new SortedDictionary<string, TOut>(StringComparer.Ordinal);
        foreach (KeyValuePair<string, TIn> pair in map) sorted[pair.Key] = read(pair.Value);
        return sorted;
    }

    private static EntityId? Known(EntityId id) => id.IsNone ? null : id;
}

/// <summary>One paper. Its passages are named here and written in the viewer's language files, under <c>papers.lines</c>.</summary>
/// <param name="Case">The situation it was written in, such as <c>Report.Lost</c>.</param>
/// <param name="Day">Which day it is, of that season or else of the year, from 1.</param>
/// <param name="Dating">How its author counts the years, with <paramref name="DatingCount"/>.</param>
/// <param name="Lines">The passages, in reading order.</param>
/// <param name="Names">Who and what the passages name.</param>
/// <param name="EventIds">What the chronicle says of it.</param>
/// <param name="Bend">What its author leaves out, bends or could not know.</param>
/// <param name="AnswersTo">The place in the list of the paper that goes with it.</param>
public sealed record ExportPaper(
    PaperKind Kind, string Case, int Year, int Day, string? Season, string Dating, int DatingCount,
    EntityId AuthorId, EntityId? ToId, EntityId PlaceId, EntityId? RealmId, IReadOnlyList<string> Lines,
    IReadOnlyDictionary<string, string> Names, IReadOnlyDictionary<string, int>? Numbers, IReadOnlyDictionary<string, string>? Words,
    IReadOnlyList<int> EventIds, string Bend, int? AnswersTo,
    PaperKeeper Keeper, EntityId KeptAt, EntityId? KeptBy, string? Damage, int? DamageEventId, IReadOnlyList<ExportPaperGood>? Goods);

/// <summary>One line of a merchant's account. What was bought or paid has a price below zero.</summary>
public sealed record ExportPaperGood(string Good, int Count, int Price);
