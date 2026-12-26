using HistoryEngine.Core;
using HistoryEngine.World;

namespace HistoryEngine.Peoples;

/// <summary>A stretch of years one ruler is to reign, whoever they turn out to be.</summary>
/// <param name="From">The year the throne changes hands.</param>
/// <param name="Through">
/// The last year this ruler is sure to reign. The next planned reign begins the year after; where
/// there is none, the throne then goes the way it goes everywhere else.
/// </param>
internal sealed record Reign(int From, int Through);

/// <summary>
/// Turns "the fourth ruler, 440 years ago" into years in which a throne changes hands.
/// </summary>
/// <remarks>
/// A rank is a promise about everyone before it as well, so a history that gives one has every reign
/// planned up to the last rank it names. Between two dated ranks the changes are spread evenly, with
/// a little disorder. A history without ranks plans only the reigns it gives both ends of.
/// </remarks>
internal static class Reigns
{
    /// <summary>How far a change of ruler may stray, as a share of an even reign.</summary>
    private const double Disorder = 0.3;

    /// <param name="founded">The year the first ruler takes the throne.</param>
    public static List<Reign> Plan(
        string people, IReadOnlyList<HistoryLock.Entry> rulers, int founded, int end, IRng rng)
    {
        var dated = new List<HistoryLock.Entry>();
        foreach (HistoryLock.Entry entry in rulers)
        {
            if (entry.From >= founded) dated.Add(entry);
        }

        // Stable by construction: the pack's own order settles two facts of one year.
        var order = new List<int>();
        for (int i = 0; i < dated.Count; i++) order.Add(i);
        order.Sort((a, b) =>
        {
            int byYear = dated[a].From.CompareTo(dated[b].From);
            return byYear != 0 ? byYear : a.CompareTo(b);
        });

        var spans = new List<Reign>();
        var changes = new List<int>();
        void Change(int year)
        {
            if (year <= end && !changes.Contains(year)) changes.Add(year);
        }

        foreach (int i in order)
        {
            HistoryLock.Entry entry = dated[i];
            int? after = After(entry, end);
            if (entry.To > entry.From)
            {
                spans.Add(new Reign(entry.From, (after ?? end + 1) - 1));
                Change(entry.From);
            }

            // A death the author dates ends a reign as surely as the other end of a range does.
            if (after is { } next && (entry.To > entry.From || entry.Fact.Rank.HasValue)) Change(next);
        }

        int last = founded - 1;
        int rank = 1;
        int at = founded;
        bool ranked = false;
        foreach (int i in order)
        {
            HistoryLock.Entry entry = dated[i];
            if (entry.Fact.Rank is not { } wanted) continue;

            if (!ranked) Change(founded);
            ranked = true;
            Fill(people, changes, spans, at, entry, wanted - rank, rng);
            rank = wanted;
            at = entry.From;
            last = Math.Max(last, entry.To);
        }

        changes.Sort();
        var reigns = new List<Reign>();
        for (int i = 0; i < changes.Count; i++)
        {
            int from = changes[i];
            Reign? written = spans.Find(span => span.From == from);
            bool planned = ranked && from <= last;
            int through = written?.Through
                ?? (!planned ? from : i + 1 < changes.Count ? changes[i + 1] - 1 : last);
            reigns.Add(new Reign(from, through));
        }

        return reigns;
    }

    /// <summary>The year somebody else has the throne, when the author fixed one.</summary>
    private static int? After(HistoryLock.Entry entry, int end)
    {
        if (entry.Fact.Dies is { } dies)
        {
            int death = HistoryLock.YearOf(end, dies);
            if (death <= entry.To || entry.To == entry.From) return death >= end ? null : Math.Max(death, entry.From + 1);
        }

        return entry.To > entry.From && entry.To < end ? entry.To + 1 : null;
    }

    /// <summary>Adds the changes of ruler still missing between one dated ruler and the next.</summary>
    private static void Fill(
        string people,
        List<int> changes,
        List<Reign> spans,
        int from,
        HistoryLock.Entry to,
        int wanted,
        IRng rng)
    {
        // Changes already fixed between the two: everything after the one, up to the other's year.
        var points = new List<int>();
        foreach (int change in changes)
        {
            if (change > from && change <= to.From) points.Add(change);
        }

        points.Sort();
        int free = wanted - points.Count;
        if (free < 0)
        {
            throw new PeoplePackException(
                $"history/{people}.json, fact '{to.Fact.Id}': more reigns are dated before it than its 'rank' leaves room for");
        }

        if (free == 0) return;

        bool startsFixed = changes.Contains(from);
        var edges = new List<int> { from };
        edges.AddRange(points);
        if (edges[^1] != to.From) edges.Add(to.From);

        var open = new List<int>();
        long length = 0;
        for (int i = 0; i + 1 < edges.Count; i++)
        {
            int left = edges[i];
            int right = edges[i + 1];
            if (spans.Exists(span => span.From <= left && right <= span.Through + 1)) continue;

            open.Add(i);
            length += right - left;
        }

        // Shared out by length, each gap taking its part of what is left so the total is exact.
        int leftOver = free;
        foreach (int i in open)
        {
            int left = edges[i];
            int right = edges[i + 1];
            int share = length <= 0 ? 0 : (int)Math.Round(leftOver * (right - left) / (double)length);
            length -= right - left;
            leftOver -= share;
            Spread(people, changes, to, left, right, i > 0 || startsFixed, points.Contains(right), share, rng);
        }

        if (leftOver > 0) throw TooMany(people, to);
    }

    private static void Spread(
        string people,
        List<int> changes,
        HistoryLock.Entry to,
        int left,
        int right,
        bool leftFixed,
        bool rightFixed,
        int count,
        IRng rng)
    {
        if (count == 0) return;

        // A dated ruler in the middle of a reign has half of it behind them; a change has none.
        double before = leftFixed ? 1.0 : 0.5;
        double after = rightFixed ? 1.0 : 0.5;
        double step = (right - left) / (before + count - 1 + after);
        int latest = rightFixed ? right - 1 : right;
        int previous = left;

        for (int i = 0; i < count; i++)
        {
            double wish = left + ((before + i + rng.NextDouble(-Disorder, Disorder)) * step);
            int most = latest - (count - 1 - i);
            int year = Math.Min(most, Math.Max(previous + 1, (int)Math.Round(wish)));
            if (year <= previous) throw TooMany(people, to);

            changes.Add(year);
            previous = year;
        }
    }

    private static PeoplePackException TooMany(string people, HistoryLock.Entry to) => new(
        $"history/{people}.json, fact '{to.Fact.Id}': more reigns than years before it");
}
