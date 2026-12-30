using System.Globalization;
using HistoryEngine.Core;
using HistoryEngine.Entities;

namespace HistoryEngine.World;

/// <summary>
/// What a realm's own register of comets gives to the books on the sky (#214).
/// </summary>
/// <remarks>
/// A book tells what was held when it was written, right or wrong. It knows how a reading ended only when the sky had already answered.
/// </remarks>
public static class SkyBooks
{
    /// <summary>The heading of a passage that gives one reading.</summary>
    public const string ReadingHeading = "What was seen";

    /// <summary>A register this long gives all that a register can give.</summary>
    private const int FullRegister = 8;

    /// <summary>The most readings a book gives.</summary>
    private const int Told = 3;

    /// <summary>Above this many, the years are counted instead of listed.</summary>
    private const int YearsListed = 6;

    /// <summary>The sightings a realm has entered, and the readings it holds.</summary>
    public readonly record struct Register(int Sightings, int FirstYear, int Readings)
    {
        /// <summary>From 0 for a realm with nothing to say of the sky to 1 for a long register.</summary>
        public double Weight => Math.Min(1.0, (Sightings + Readings) / (double)FullRegister);
    }

    public static Register Of(WorldState world, EntityId realmId, int year)
    {
        int sightings = 0, first = year;
        foreach (Figure figure in world.Figures)
        {
            foreach (SkyObservation seen in figure.Observations)
            {
                if (seen.RealmId != realmId || seen.Year > year) continue;
                sightings++;
                first = Math.Min(first, seen.Year);
            }
        }

        return new Register(sightings, first, Held(world, realmId, year).Count);
    }

    /// <summary>One passage for each reading the book gives, oldest first.</summary>
    public static List<TomeSection> Readings(WorldState world, EntityId realmId, int year)
    {
        List<Claim> held = Held(world, realmId, year);

        // Another comet before another opinion on the same one, a counted return before a guess, and the newest first.
        var chosen = new List<Claim>(Told);
        while (chosen.Count < Told)
        {
            Claim? best = held
                .Where(claim => !chosen.Exists(other => other == claim
                    || (other.CometIndex == claim.CometIndex && other.Reading == claim.Reading)))
                .OrderBy(claim => chosen.Exists(other => other.CometIndex == claim.CometIndex))
                .ThenBy(claim => claim.Register != ClaimRegister.Measured)
                .ThenByDescending(claim => claim.Year)
                .ThenBy(claim => claim.ClaimantId)
                .ThenBy(claim => claim.Id)
                .FirstOrDefault();
            if (best is null) break;
            chosen.Add(best);
        }

        chosen = chosen.OrderBy(claim => claim.CometIndex).ThenBy(claim => claim.Year).ThenBy(claim => claim.ClaimantId).ToList();
        var sections = new List<TomeSection>(chosen.Count);
        for (int i = 0; i < chosen.Count; i++)
        {
            Claim claim = chosen[i];
            string comet = i == 0 ? "A comet" : chosen[i - 1].CometIndex == claim.CometIndex ? "The same comet" : "Another comet";
            sections.Add(new TomeSection(ReadingHeading, Text(world, claim, comet, year), new[] { claim.ClaimantId })
            {
                Claim = new ClaimRef(claim.ClaimantId, claim.Id),
            });
        }

        return sections;
    }

    private static string Text(WorldState world, Claim claim, string comet, int year)
    {
        List<int> seen = claim.RestsOnYears.Distinct().Order().ToList();
        string text = comet + (seen.Count > YearsListed
            ? $" was seen {Number(seen.Count)} times between {Number(seen[0])} and {Number(seen[^1])}. "
            : $" was seen in {Listed(seen)}. ");

        text += world.NameOf(claim.ClaimantId) + " held " + claim.Reading;
        if (claim.PredictedYear is not int due) return text + ".";

        text += $", and looked for it in {Number(due)}.";
        if (claim.SettledYear is not int settled || settled > year) return text;

        return text + (claim.Verdict == ClaimVerdict.Confirmed ? " It came back as foretold."
            : settled < due ? $" It came back in {Number(settled)}, too soon for that."
            : " That year it did not come.");
    }

    private static List<Claim> Held(WorldState world, EntityId realmId, int year)
    {
        var held = new List<Claim>();
        foreach (ClaimHolding holding in world.ClaimHoldings)
        {
            if (holding.RealmId != realmId || holding.Since > year) continue;
            Claim claim = world.Figures[holding.Claim.ClaimantId].Claims[holding.Claim.ClaimId];
            if (claim.RestsOnYears.Count > 0) held.Add(claim);
        }

        return held;
    }

    private static string Listed(List<int> years) => years.Count switch
    {
        1 => Number(years[0]),
        2 => $"{Number(years[0])} and {Number(years[1])}",
        _ => string.Join(", ", years.Take(years.Count - 1).Select(Number)) + ", and " + Number(years[^1]),
    };

    private static string Number(int value) => value.ToString(CultureInfo.InvariantCulture);
}
