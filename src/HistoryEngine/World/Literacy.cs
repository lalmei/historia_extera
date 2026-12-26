using HistoryEngine.Core;
using HistoryEngine.Entities;

namespace HistoryEngine.World;

/// <summary>
/// The share of a town that could read, and what moves it (#237).
/// </summary>
/// <remarks>
/// <para><b>Derived, and slow.</b> What a town has decides where its share is heading: its size, its
/// trade, a monastery, a library or a university, its scribes, the books it keeps, and how far its realm honours learning. The
/// share itself closes one fiftieth of the gap a year, because reading is taught to children and lost
/// with the old. It is kept on the settlement as its fortunes are, and nothing else sets it.</para>
///
/// <para><b>What it decides.</b> How likely a book is to be copied where it lies, and how many copies a
/// realm has readers for (<see cref="Tomes"/>). Nothing in war, wealth or population reads it.</para>
///
/// <para>No random draw is made here, so the pass moves no other stream.</para>
/// </remarks>
public static class Literacy
{
    /// <summary>Share of the gap between what a town is and what it could be, closed in a year.</summary>
    private const double Pace = 0.02;

    /// <summary>Scribes past this many add nothing: they teach the same few households.</summary>
    private const int ScribesThatCount = 4;

    /// <summary>
    /// Books past this many add nothing. Books make readers and readers make copies; this is one of the
    /// two bounds that keep the pair from feeding each other without end.
    /// </summary>
    private const int BooksThatCount = 8;

    /// <summary>Moves every town one year towards what it now has the means for.</summary>
    public static void Advance(WorldState world, int year)
    {
        // Counted once for all towns, by index: asking each town would walk every book and every person
        // alive a hundred times over.
        int[] books = BooksKept(world);
        int[] scribes = Scribes(world);

        foreach (Settlement town in world.Settlements)
        {
            if (!town.IsActive) continue;

            double target = Target(world, town, books[town.Id.Index], scribes[town.Id.Index]);

            // People who found a town bring what they know with them.
            town.Literacy = town.Literacy is double now ? now + ((target - now) * Pace) : target;
        }
    }

    /// <summary>
    /// What a sack does at once. Clerks flee first and have the most to flee to, so readers are lost at
    /// the rate of the people twice over: with them, and out of those who stayed.
    /// </summary>
    public static void Sacked(Settlement town, double share)
    {
        if (town.Literacy is double now) town.Literacy = now * (1.0 - DetMath.Clamp01(share));
    }

    /// <summary>How many people in a town could read a book kept there.</summary>
    public static int Readers(Settlement town) =>
        town.IsActive ? (int)(town.Population * (town.Literacy ?? 0.0)) : 0;

    /// <summary>How many people could read in all the towns of a realm.</summary>
    public static int Readers(WorldState world, Civilization civilization)
    {
        int readers = 0;
        foreach (Settlement town in world.ActiveSettlementsOf(civilization)) readers += Readers(town);
        return readers;
    }

    private static double Target(WorldState world, Settlement town, int books, int scribes)
    {
        double share = town.Tier switch
        {
            SettlementTier.City => 0.08,
            SettlementTier.Town => 0.05,
            SettlementTier.Village => 0.02,
            _ => 0.01,
        };

        share += town.Specialization switch
        {
            SettlementSpecialization.Trade => 0.03,
            SettlementSpecialization.Crafts or SettlementSpecialization.Shrine => 0.02,
            _ => 0.0,
        };

        if (town.IsCapital) share += 0.03;
        if (Tomes.HasScriptorium(world, town)) share += 0.04;
        share += Shelves.Teaches(HousesOfLetters.At(world, town.Id));
        share += Math.Min(scribes, ScribesThatCount) * 0.01;
        share += Math.Min(books, BooksThatCount) * 0.005;

        if (world.Features.Learning is { } learned) share += learned.Reading(town);

        double learning = world.ValuesFor(world.Civilizations[town.CivilizationId]).Learning;
        return DetMath.Clamp01(share * (0.5 + learning));
    }

    /// <summary>Works a town can open, by settlement index: originals held there, and copies.</summary>
    private static int[] BooksKept(WorldState world)
    {
        var kept = new int[world.Settlements.Count];
        foreach (Artifact artifact in world.Artifacts)
        {
            if (artifact.TomeContents is not TomeContents contents) continue;

            if (artifact.IsExtant && world.Settlements.Contains(artifact.HolderId)) kept[artifact.HolderId.Index]++;
            foreach (TomeCopy copy in contents.Copies)
            {
                if (copy.IsExtant && world.Settlements.Contains(copy.SettlementId)) kept[copy.SettlementId.Index]++;
            }
        }

        return kept;
    }

    private static int[] Scribes(WorldState world)
    {
        var living = new int[world.Settlements.Count];
        foreach (Figure figure in world.Figures)
        {
            if (!figure.IsAlive || figure.Occupation != Occupation.Scribe) continue;

            EntityId home = world.ResidenceOf(figure);
            if (world.Settlements.Contains(home)) living[home.Index]++;
        }

        return living;
    }
}
