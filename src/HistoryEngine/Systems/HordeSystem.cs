using System.Globalization;
using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.Naming;
using HistoryEngine.World;

namespace HistoryEngine.Systems;

/// <summary>
/// Now and then a chief unites the herders of a country (#428). Runs only with <see cref="WorldFeatures.Hordes"/>.
/// </summary>
/// <remarks>
/// <para>It takes no land and founds no realm. It plunders towns, or is paid by their realm to stay away, and it seldom outlives its chief.</para>
/// <para>Written peoples neither join one nor meet one, unless the world has <see cref="WorldFeatures.FreePeoples"/>.</para>
/// </remarks>
public sealed class HordeSystem : ISystem
{
    /// <summary>How many communities it takes, and how near they live to each other, in world units.</summary>
    private const int Least = 3, Most = 12;
    private const double Together = 1500.0;

    /// <summary>Chance a year that herders who could join do, and the years their grandchildren leave it alone.</summary>
    private const double Gathers = 0.006;
    private const int Rest = 70;

    /// <summary>Years of quiet in the whole world after a horde has broken up.</summary>
    private const int Quiet = 40;

    /// <summary>How far a horde rides, and how often in its years.</summary>
    private const double Ride = 1700.0, Strikes = 0.45;

    /// <summary>The part of their people who ride, against the part of a town's who defend it.</summary>
    private const double Riders = 0.35, Defenders = 0.12, Walls = 2.0;

    private const double ChiefDies = 0.05, NextChief = 0.35, PaysAfter = 0.4;

    private const int BeatenOff = 3;

    /// <summary>Years before a plundered town has anything worth coming back for.</summary>
    private const int Spent = 15;

    public string Name => "hordes";

    public Cadence Cadence => Cadence.Annual;

    public void Tick(WorldState world, Stamp now)
    {
        if (world.Features.Nomads is not { } nomads) return;
        HordeState state = world.Features.Hordes ??= new HordeState();
        state.Year = now.Year;
        IRng rng = world.Root.Fork(Name, now.Year);
        Gather(world, nomads, state, now.Year, rng.Fork("gather"));
        for (int i = 0; i < state.All.Count; i++)
        {
            if (state.All[i].Rides && state.All[i].FromYear < now.Year) Lead(world, nomads, state, state.All[i], now.Year, rng.Fork("horde", i));
        }
    }

    // ---- Coming together ----

    private static bool MayJoin(WorldState world, NomadState nomads, EntityId id) =>
        nomads.Moving(id) is { Kind: CampKind.Steppe or CampKind.Desert } && world.Settlements[id] is { IsActive: true } town
        && !town.CivilizationId.IsNone && !Folklore.Written(world, town);

    private static void Gather(WorldState world, NomadState nomads, HordeState state, int year, IRng rng)
    {
        if (state.All.Count > 0 && (state.All[^1].Rides || year - state.All[^1].ToYear < Quiet)) return;
        for (int i = 0; i < nomads.Camps.Count; i++)
        {
            EntityId id = nomads.Camps.Values[i].TownId;
            if (!rng.Fork("camp", i).Chance(Gathers) || !Free(id)) continue;

            Settlement home = world.Settlements[id];
            List<EntityId> near = nomads.Camps.Values.Select(one => one.TownId)
                .Where(other => other != id && Free(other)
                    && world.Distance(home.X, home.Z, world.Settlements[other].X, world.Settlements[other].Z) <= Together
                    && !Diplomacy.Closed(world, home.CivilizationId, world.Settlements[other].CivilizationId))
                .Take(Most - 1).ToList();
            if (near.Count + 1 < Least) continue;

            var horde = new Horde(id, year);
            horde.Members.Add(id);
            horde.Members.AddRange(near);
            horde.Members.Sort();
            horde.Chiefs.Add(new HordeChief(ChiefOf(world, home, rng.Fork("chief", i)), year));
            state.All.Add(horde);
            world.Chronicle.Record(
                year, EventKind.HordeGathered, id, obj: home.CivilizationId, location: home.RegionId,
                data: Chronicle.Data(("chief", horde.Chiefs[0].Name), ("count", Text(horde.Members.Count))));
            return;
        }

        bool Free(EntityId id) =>
            MayJoin(world, nomads, id) && !state.All.Exists(one => one.Members.Contains(id) && (one.Rides || year - one.ToYear < Rest));
    }

    private static string ChiefOf(WorldState world, Settlement home, IRng rng)
    {
        Culture culture = world.CultureOf(world.Civilizations[home.CivilizationId]);
        Sex sex = rng.Chance(0.8) ? Sex.Male : Sex.Female;
        return (world.Names as MarkovNameGenerator)?.LanguageOf(culture).Person(rng, sex) ?? home.Name;
    }

    // ---- One year ----

    private static void Lead(WorldState world, NomadState nomads, HordeState state, Horde horde, int year, IRng rng)
    {
        List<Settlement> riding = horde.Members.Where(id => MayJoin(world, nomads, id)).Select(id => world.Settlements[id]).ToList();
        if (riding.Count < Least - 1)
        {
            Break(world, horde, HordeEnd.Scattered, year);
            return;
        }

        if (rng.Chance(ChiefDies))
        {
            HordeChief old = horde.Chiefs[^1];
            if (!rng.Chance(NextChief))
            {
                Break(world, horde, HordeEnd.Death, year);
                return;
            }

            old.ToYear = year;
            horde.Chiefs.Add(new HordeChief(ChiefOf(world, world.Settlements[horde.HomeId], rng.Fork("chief")), year));
            world.Chronicle.Record(
                year, EventKind.HordeChiefFollowed, horde.HomeId, location: world.Settlements[horde.HomeId].RegionId,
                data: Chronicle.Data(("old", old.Name), ("chief", horde.Chiefs[^1].Name)));
        }

        if (!rng.Chance(Strikes) || Target(world, nomads, state, horde, riding, rng) is not { } target) return;
        Strike(world, state, horde, riding, target, year, rng);
        if (horde.Beaten >= BeatenOff) Break(world, horde, HordeEnd.Beaten, year);
    }

    /// <summary>A town within a season's ride, whose realm is not one of theirs and does not pay them.</summary>
    private static Settlement? Target(
        WorldState world, NomadState nomads, HordeState state, Horde horde, List<Settlement> riding, IRng rng)
    {
        Settlement home = riding.Find(one => one.Id == horde.HomeId) ?? riding[0];
        var towns = new List<Settlement>();
        var worth = new List<double>();
        foreach (Settlement town in world.Settlements)
        {
            if (!town.IsActive || town.CivilizationId.IsNone || town.Tier < SettlementTier.Village || nomads.Moving(town.Id) is not null) continue;
            if (Folklore.Written(world, town) || riding.Exists(one => one.CivilizationId == town.CivilizationId)) continue;
            double distance = world.Distance(home.X, home.Z, town.X, town.Z);
            if (state.PlunderedIn.TryGetValue(town.Id, out int plundered) && state.Year - plundered < Spent) continue;
            if (distance > Ride || state.Pays(town.CivilizationId, horde)) continue;
            towns.Add(town);
            worth.Add(DetMath.Sqrt(town.Population) * (1.0 - (0.6 * distance / Ride)) * (town.IsFortified ? 0.6 : 1.0));
        }

        return towns.Count == 0 ? null : rng.PickWeighted(towns, town => worth[towns.IndexOf(town)]);
    }

    private static void Strike(WorldState world, HordeState state, Horde horde, List<Settlement> riding, Settlement town, int year, IRng rng)
    {
        string chief = horde.Chiefs[^1].Name;
        double riders = riding.Sum(one => one.Population) * Riders;
        double held = town.Population * Defenders * (town.IsFortified ? Walls : 1.0);
        bool won = rng.Chance(DetMath.Clamp(riders / (riders + held), 0.1, 0.9));
        Civilization realm = world.Civilizations[town.CivilizationId];
        int dead = 0;
        if (won)
        {
            horde.Beaten = 0;
            dead = Math.Min((int)(town.Population * rng.NextDouble(0.02, 0.08)), town.Population);
            town.Population -= dead;
            realm.Population = Math.Max(0, realm.Population - dead);
            Realms.Suffered(world, town, dead);
            state.PlunderedIn[town.Id] = year;
        }
        else
        {
            horde.Beaten++;
            foreach (Settlement one in riding)
            {
                int fallen = (int)(one.Population * rng.NextDouble(0.01, 0.04));
                one.Population -= fallen;
                Civilization home = world.Civilizations[one.CivilizationId];
                home.Population = Math.Max(0, home.Population - fallen);
            }
        }

        horde.Strikes.Add(new HordeStrike(year, town.Id, won, dead));
        world.Chronicle.Record(
            year, EventKind.HordeStruck, town.Id, obj: realm.Id, location: town.RegionId, extra: new[] { horde.HomeId },
            data: dead > 0
                ? Chronicle.Data((Narration.VoiceDataKey, "won"), ("chief", chief), ("dead", Text(dead)))
                : Chronicle.Data((Narration.VoiceDataKey, won ? "won" : "beaten"), ("chief", chief)));

        if (!won || !rng.Chance(PaysAfter)) return;
        horde.Tributes.Add(new HordeTribute(realm.Id, year) { Through = year + rng.NextInt(6, 21) });
        world.Chronicle.Record(
            year, EventKind.HordePaid, realm.Id, obj: horde.HomeId, location: realm.CapitalId, data: Chronicle.Data(("chief", chief)));
    }

    private static void Break(WorldState world, Horde horde, HordeEnd end, int year)
    {
        horde.ToYear = year;
        horde.End = end;
        horde.Chiefs[^1].ToYear = year;
        foreach (HordeTribute one in horde.Tributes) one.Through = Math.Min(one.Through, year);
        Settlement home = world.Settlements[horde.HomeId];
        world.Chronicle.Record(
            year, EventKind.HordeEnded, home.Id, location: home.RegionId,
            data: Chronicle.Data((Narration.VoiceDataKey, end.ToString().ToLowerInvariant()), ("chief", horde.Chiefs[^1].Name)));
    }

    private static string Text(int number) => number.ToString(CultureInfo.InvariantCulture);
}
