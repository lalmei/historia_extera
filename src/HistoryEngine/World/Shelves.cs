using System.Globalization;
using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;

namespace HistoryEngine.World;

/// <summary>
/// The works each town keeps, the house that keeps them, and what is left when that house is lost (#241).
/// </summary>
/// <remarks>
/// <para><b>A work is counted once in a town</b>, whether the town has the original, a copy or both.
/// Every work in a town with a house is in that house.</para>
///
/// <para><b>A house is what makes a large collection possible.</b> A town without one stops at
/// <see cref="Tomes.LibraryLimit"/>, and what it can keep beyond that is decided by what was founded there.
/// The limit is asked before a book is begun or copied. Plunder and inheritance are not turned away.</para>
/// </remarks>
public sealed class Shelves
{
    private readonly int[] _works;
    private readonly HouseOfLetters?[] _houses;

    private Shelves(int towns)
    {
        _works = new int[towns];
        _houses = new HouseOfLetters?[towns];
    }

    /// <summary>Counts every town at once, for a pass that asks about many of them.</summary>
    public static Shelves Count(WorldState world)
    {
        var shelves = new Shelves(world.Settlements.Count);
        foreach (Artifact work in world.Artifacts)
        {
            if (work.TomeContents is not { } contents) continue;

            EntityId original = work.IsExtant ? work.HolderId : EntityId.None;
            if (world.Settlements.Contains(original)) shelves._works[original.Index]++;

            // A town never has two surviving copies of one work.
            foreach (TomeCopy copy in contents.Copies)
            {
                if (copy.IsExtant && copy.SettlementId != original) shelves._works[copy.SettlementId.Index]++;
            }
        }

        foreach (HouseOfLetters house in world.HousesOfLetters)
        {
            if (house.IsStanding) shelves.Open(house);
        }

        return shelves;
    }

    public int WorksAt(EntityId town) => _works[town.Index];

    public HouseOfLetters? HouseAt(EntityId town) => _houses[town.Index];

    internal void Open(HouseOfLetters house) => _houses[house.SettlementId.Index] = house;

    internal void Add(EntityId town) => _works[town.Index]++;

    /// <summary>The works one town keeps, in the order they were written.</summary>
    public static List<Artifact> Of(WorldState world, EntityId town)
    {
        var kept = new List<Artifact>();
        foreach (Artifact work in world.Artifacts)
        {
            if (work.TomeContents is not { } contents) continue;
            if ((work.IsExtant && work.HolderId == town)
                || contents.Copies.Exists(copy => copy.IsExtant && copy.SettlementId == town))
            {
                kept.Add(work);
            }
        }

        return kept;
    }

    /// <summary>How many works a town can keep before it begins or copies no more.</summary>
    public static int Limit(HouseOfLetters? house) => house?.Kind switch
    {
        HouseOfLettersKind.MonasteryLibrary => 20,
        HouseOfLettersKind.Library => 30,
        HouseOfLettersKind.University => 40,
        _ => Tomes.LibraryLimit,
    };

    /// <summary>What a house is worth to a copy looking for somewhere to go.</summary>
    /// <remarks>A monastery library has the pull a monastery had by itself before it needed a house.</remarks>
    internal static double Pull(HouseOfLetters? house) => house?.Kind switch
    {
        HouseOfLettersKind.MonasteryLibrary => 0.8,
        HouseOfLettersKind.Library => 1.6,
        HouseOfLettersKind.University => 2.0,
        _ => 0.0,
    };

    /// <summary>What a house adds to the share of its town that could one day read.</summary>
    /// <remarks>Nothing for a monastery library: the monastery itself is already counted.</remarks>
    internal static double Teaches(HouseOfLetters? house) => house?.Kind switch
    {
        HouseOfLettersKind.Library => 0.04,
        HouseOfLettersKind.University => 0.09,
        _ => 0.0,
    };

    // -----------------------------------------------------------------------
    // Loss
    // -----------------------------------------------------------------------

    /// <summary>
    /// Puts a house through a sack or a fire: it stands and keeps everything, or it ends.
    /// </summary>
    /// <param name="fate">What becomes of what is lost, or null for a sack, which burns half of it.</param>
    /// <param name="survival">The odds the event gives each copy in a town without a house.</param>
    internal static void Struck(
        WorldState world, HouseOfLetters house, int year, string cause, LossFate? fate, double survival)
    {
        IRng rng = world.Root.Fork("house-struck", house.Id.ToDiscriminator()).Fork("year", year);
        if (rng.Chance(survival)) return;

        // Any number of its works, from none to all, each as likely as another. So one fire is a scare
        // and the next is the end of everything.
        List<Artifact> lost = Of(world, house.SettlementId);
        int kept = lost.Count;
        IRng saved = rng.Fork("saved");
        for (int left = saved.NextInt(kept + 1); left > 0; left--) lost.RemoveAt(saved.NextInt(lost.Count));

        End(world, house, HouseOfLettersEnd.Destroyed, year, cause, fate, lost, kept - lost.Count);
    }

    /// <summary>Ends the house of a town nobody lives in any more. Its works are left in it.</summary>
    internal static void Abandon(WorldState world, HouseOfLetters house, int year, string cause) =>
        End(
            world,
            house,
            HouseOfLettersEnd.Abandoned,
            year,
            cause,
            LossFate.LeftBehind,
            Of(world, house.SettlementId),
            0);

    /// <summary>Ends a house under one line, which names every work lost with it.</summary>
    /// <remarks>
    /// Each lost work still has its own year and fate, so one that was left behind can be looked for.
    /// What was saved stays in the town and in nobody's house. A town above its limit then keeps it all
    /// and takes no more.
    /// </remarks>
    private static void End(
        WorldState world,
        HouseOfLetters house,
        HouseOfLettersEnd ending,
        int year,
        string cause,
        LossFate? fate,
        List<Artifact> lost,
        int saved)
    {
        Settlement town = world.Settlements[house.SettlementId];
        house.End(year, ending, cause);

        foreach (Artifact work in lost)
        {
            if (work.IsExtant && work.HolderId == town.Id)
            {
                work.Lose(year, cause, fate ?? Treasures.FateInSack(world, work, town, year), house.Id);
            }

            if (work.TomeContents!.Copies.Exists(copy => copy.IsExtant && copy.SettlementId == town.Id))
            {
                work.TomeContents.LoseCopyAt(
                    town.Id,
                    year,
                    cause,
                    fate ?? Treasures.FateInSack(world, work, town, year, copy: true),
                    house.Id);
            }
        }

        DetMap<string, string> data = Chronicle.Data(("cause", cause));
        if (ending == HouseOfLettersEnd.Abandoned) data[Narration.VoiceDataKey] = lost.Count == 1 ? "leftone" : "left";
        else if (lost.Count == 1) data[Narration.VoiceDataKey] = "one";
        else if (lost.Count == 0 && saved > 0) data[Narration.VoiceDataKey] = "spared";

        // A single work is named by its link alone.
        if (lost.Count > 1) data["lost"] = lost.Count.ToString(CultureInfo.InvariantCulture);
        if (saved > 0) data["saved"] = saved.ToString(CultureInfo.InvariantCulture);

        world.Chronicle.Record(
            year,
            EventKind.HouseOfLettersLost,
            house.Id,
            location: town.Id,
            extra: lost.Count == 0 ? null : lost.Select(work => work.Id).ToArray(),
            data: data);
        Letters.Close(world, house, year);
    }
}
