using System.Globalization;
using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.World;

namespace HistoryEngine.Systems;

/// <summary>Seams run out, and new ones are found. Runs only with <see cref="WorldFeatures.Mines"/>.</summary>
/// <remarks>
/// <para>Where ore can be found is still the ground's to say (<see cref="Region.OreRichness"/>). This gives
/// it an amount: the seams a mining town knows of, each of one metal, one grade and one size, and each
/// emptied by the town that works it.</para>
///
/// <para>What follows is left to the rules that were there. <see cref="PopulationSystem"/> reads what the
/// mine still gives, <see cref="Crafts"/> asks whether there is ore, so smiths on the road lose their iron
/// with the miners, and <see cref="SpecializationSystem"/> finds the town another trade.</para>
/// </remarks>
public sealed class MineSystem : ISystem
{
    /// <summary>A mine this empty sends people out to look for more.</summary>
    private const double Uneasy = 0.35;

    /// <summary>Yearly chance of a find on the richest ground, by those who look in earnest.</summary>
    private const double Finding = 0.030;

    /// <summary>How long a town keeps calling itself a mining town with nothing left to mine.</summary>
    private const int Hoping = 12;

    /// <summary>How long people still scratch at old workings after the mine closed.</summary>
    private const int Scratching = 90;

    /// <summary>The most seams one region ever shows.</summary>
    private const int MostSeams = 7;

    private const double RushRange = 1200.0;

    /// <summary>Share of a town that packs up for a rush.</summary>
    private const double RushShare = 0.035;

    private static readonly (Metal Metal, double Weight)[] Metals =
    {
        (Metal.Iron, 0.40), (Metal.Copper, 0.19), (Metal.Lead, 0.14), (Metal.Tin, 0.10), (Metal.Silver, 0.11), (Metal.Gold, 0.06),
    };

    public string Name => "mines";

    public Cadence Cadence => Cadence.Annual;

    public void Tick(WorldState world, Stamp now)
    {
        int year = now.Year;
        MineState mines = world.Features.Mines ??= new MineState();

        foreach (Settlement town in world.Settlements)
        {
            if (!town.IsActive || town.Specialization != SettlementSpecialization.Mining) continue;

            Deposit deposit = Open(world, mines, town, year);
            Work(world, deposit, town, year);
            Prospect(world, mines, deposit, town, year);
            ChangeTrade(world, deposit, town, year);
        }

        foreach ((EntityId id, Deposit deposit) in mines.Deposits) Scratch(world, id, deposit, year);
    }

    /// <summary>The deposit under a town. The first to mine a region find what lies nearest the surface.</summary>
    private static Deposit Open(WorldState world, MineState mines, Settlement town, int year)
    {
        if (!mines.Deposits.TryGetValue(town.RegionId, out Deposit? deposit))
        {
            deposit = new Deposit(town.RegionId);
            mines.Deposits[town.RegionId] = deposit;

            IRng rng = world.Root.Fork("mine-opening", town.RegionId.ToDiscriminator());
            int seams = 1 + rng.NextInt(3);
            for (int i = 0; i < seams; i++) Strike(world, deposit, town, year, deep: false);
            if (deposit.Seams[0] is { IsPrecious: true, Grade: SeamGrade.Rich } first) Rush(world, town, first, year);
        }

        deposit!.TownId = town.Id;
        return deposit;
    }

    private static Seam Strike(WorldState world, Deposit deposit, Settlement finder, int year, bool deep)
    {
        Region region = world.Regions[deposit.RegionId];
        IRng rng = world.Root.Fork("mine-seam", region.Id.ToDiscriminator()).Fork("n", deposit.Seams.Count);

        // A district has its metal: most later seams are more of what was already dug.
        Metal metal = rng.PickWeighted(Metals, entry => entry.Weight).Metal;
        if (deposit.Seams.Count > 0 && rng.Chance(0.6)) metal = deposit.Seams[0].Metal;

        double richness = Math.Max(region.OreRichness, Specializations.OreThreshold);
        double roll = rng.NextDouble() + (richness * 0.35);
        SeamGrade grade = roll < 0.45 ? SeamGrade.Poor : roll < 0.97 ? SeamGrade.Fair : SeamGrade.Rich;

        // From a pocket a generation empties to a seam that outlasts kingdoms, small ones being commoner.
        double spread = rng.NextDouble();
        double size = DetMath.Lerp(25_000.0, 330_000.0, spread * spread) * DetMath.Lerp(0.7, 1.4, richness);
        if (deep) size *= 1.3;

        var seam = new Seam
        {
            Metal = metal, Grade = grade, Deep = deep, Size = size, Left = size, FoundYear = year, FoundBy = finder.Id,
        };
        deposit.Seams.Add(seam);
        deposit.WorkedOutYear = null;
        return seam;
    }

    private static void Work(WorldState world, Deposit deposit, Settlement town, int year)
    {
        // Shafts hold only so many: a mining city is mostly people who do something else.
        double miners = 32.0 * DetMath.Sqrt(town.Population);
        double output = deposit.Output;
        if (output <= 0.0) return;

        Seam? last = null;
        foreach (Seam seam in deposit.Seams)
        {
            if (seam.GaveOutYear is null && seam.Work(miners * seam.Output / output, year)) last = seam;
        }

        if (last is null) return;

        bool over = deposit.Output <= 0.0;
        if (over) deposit.WorkedOutYear = year;

        world.Chronicle.Record(
            year,
            over ? EventKind.MineWorkedOut : EventKind.SeamGaveOut,
            town.Id,
            obj: town.CivilizationId,
            location: town.RegionId,
            data: Chronicle.Data(
                ("metal", Label(last.Metal)),
                ("years", Chronicle.Years(year - deposit.Seams.Min(seam => seam.WorkedFrom ?? year)))),
            significance: over ? Significance.Notable : Significance.Routine);
    }

    private static void Prospect(WorldState world, MineState mines, Deposit deposit, Settlement town, int year)
    {
        if (deposit.Left > Uneasy) return;

        Region here = world.Regions[deposit.RegionId];
        IRng rng = world.Root.Fork("mine-prospecting", town.Id.ToDiscriminator()).Fork("year", year);

        // Each find makes the next one harder: what was easy to see has been seen.
        double chance = Finding * Math.Max(here.OreRichness, Specializations.OreThreshold)
            * (1.0 - (deposit.Seams.Count / (double)MostSeams));
        if (rng.Chance(chance))
        {
            Find(world, deposit, town, year, rng);
            return;
        }

        if (!rng.Chance(Finding * 0.5)) return;

        // Elsewhere: over the next hill, where nobody lives yet. What is found there draws settlers.
        var open = new List<EntityId>();
        foreach (EntityId id in here.AdjacentRegions)
        {
            Region region = world.Regions[id];
            if (region.IsLand && region.OreRichness >= Specializations.OreThreshold
                && region.Owner.IsNone && !mines.Deposits.ContainsKey(id)) open.Add(id);
        }

        if (open.Count == 0) return;

        EntityId chosen = rng.Pick(open);
        var found = new Deposit(chosen);
        mines.Deposits[chosen] = found;
        Seam seam = Strike(world, found, town, year, deep: false);
        world.Chronicle.Record(
            year,
            EventKind.OreFoundAfar,
            chosen,
            obj: town.CivilizationId,
            location: town.Id,
            extra: WorkingLives.Lead(world, EventKind.OreFoundAfar, town, null, year, WorkingLives.Mining),
            data: Chronicle.Data(("metal", Label(seam.Metal))),
            significance: Significance.Routine);
    }

    private static void Find(WorldState world, Deposit deposit, Settlement town, int year, IRng rng)
    {
        bool saved = deposit.WorkedOutYear is not null;
        Seam seam = Strike(world, deposit, town, year, deep: deposit.Seams.Count >= 2 || rng.Chance(0.5));
        world.Chronicle.Record(
            year,
            EventKind.SeamFound,
            town.Id,
            obj: town.CivilizationId,
            location: deposit.RegionId,
            extra: WorkingLives.Lead(world, EventKind.SeamFound, town, null, year, WorkingLives.Mining),
            data: seam.Deep
                ? Chronicle.Data(("metal", Label(seam.Metal)), ("deep", "deeper down"))
                : Chronicle.Data(("metal", Label(seam.Metal))),
            significance: saved ? Significance.Notable : Significance.Routine);

        if (seam.Grade == SeamGrade.Rich || (seam.IsPrecious && seam.Grade == SeamGrade.Fair)) Rush(world, town, seam, year);
    }

    /// <summary>People come from every town around. They are the same people: nobody is invented.</summary>
    private static void Rush(WorldState world, Settlement town, Seam seam, int year)
    {
        int room = Math.Max(60, town.Population / 2);
        int came = 0;
        foreach (Settlement other in world.Settlements)
        {
            if (!other.IsActive || other.Id == town.Id || other.Population < SettlementTiers.PopulationThresholds[1]) continue;
            if (world.Distance(town.X, town.Z, other.X, other.Z) > RushRange) continue;

            int leaving = Math.Min((int)(other.Population * RushShare), room - came);
            other.Population -= leaving;
            came += leaving;
            if (came >= room) break;
        }

        if (came < 25) return;

        town.Population += came;
        world.Chronicle.Record(
            year,
            EventKind.MiningRush,
            town.Id,
            obj: town.CivilizationId,
            location: town.RegionId,
            data: Chronicle.Data(
                ("metal", Label(seam.Metal)),
                ("people", SettlementLifecycleSystem.Reckoned(came))));
    }

    /// <summary>
    /// A town with nothing left to mine becomes a town like any other, and is asked again what it is known for.
    /// </summary>
    private static void ChangeTrade(WorldState world, Deposit deposit, Settlement town, int year)
    {
        if (deposit.WorkedOutYear is not int ended || year - ended < Hoping) return;
        if (world.Peoples?.KnownFor(town) is not null) return;

        town.Specialization = SettlementSpecialization.None;
        town.SpecializedYear = null;
    }

    /// <summary>Old workings are never quite left alone, and now and then somebody is right about them.</summary>
    private static void Scratch(WorldState world, EntityId id, Deposit deposit, int year)
    {
        if (deposit.WorkedOutYear is not int ended || year - ended is <= Hoping or > Scratching) return;
        if (!world.Settlements.Contains(deposit.TownId)) return;

        Settlement town = world.Settlements[deposit.TownId];
        if (!town.IsActive || town.Specialization == SettlementSpecialization.Mining) return;

        IRng rng = world.Root.Fork("mine-scratching", id.ToDiscriminator()).Fork("year", year);
        double chance = Finding * 0.25 * world.Regions[id].OreRichness * (1.0 - (deposit.Seams.Count / (double)MostSeams));
        if (!rng.Chance(chance)) return;

        Find(world, deposit, town, year, rng);
        town.Specialization = SettlementSpecialization.None;
        town.SpecializedYear = null;
    }

    internal static string Label(Metal metal) => metal.ToString().ToLowerInvariant();
}
