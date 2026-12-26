using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.World;

namespace HistoryEngine.Systems;

/// <summary>Techniques found, taught, written down, and sometimes lost. Runs only with <see cref="WorldFeatures.Learning"/>.</summary>
/// <remarks>
/// <para>The learned crafts of <see cref="Practices"/> come with a founding people and move with those who
/// practise them. A technique is different: at first nobody in the world has it. One town finds it, the roads
/// carry it from town to town, and it ends when the last town that knew it does, unless somebody had written
/// it down.</para>
///
/// <para>Techniques are useful, so a world that keeps them feeds more people from the same fields. A world
/// that loses them goes back.</para>
/// </remarks>
public sealed class LearningSystem : ISystem
{
    /// <summary>Yearly chance that one ordinary town finds one technique of middling ease.</summary>
    private const double FindingChance = 0.000040;

    /// <summary>Yearly chance that a road carries one technique one way.</summary>
    private const double RoadChance = 0.010;

    /// <summary>Yearly chance that a town learns what its own capital knows.</summary>
    private const double RealmChance = 0.006;

    private const double WritingChance = 0.008;

    private const double RestoringChance = 0.03;

    /// <summary>Chance that a sack ends what a town knew, one technique at a time.</summary>
    private const double SackLoss = 0.35;

    public string Name => "learning";

    public Cadence Cadence => Cadence.Annual;

    public void Tick(WorldState world, Stamp now)
    {
        int year = now.Year;
        LearningState state = world.Features.Learning ??= Begin();
        IRng rng = world.Root.Fork(Name, year);

        Forget(world, state, year, rng.Fork("forget"));
        Travel(world, state, year, rng.Fork("travel"));
        Find(world, state, year, rng.Fork("find"));
        Write(world, state, year, rng.Fork("write"));
        Restore(world, state, year, rng.Fork("restore"));

        foreach (TechniqueRecord record in state.Records)
        {
            if (record.Holders > 0) record.YearsKnown++;
        }
    }

    private static LearningState Begin()
    {
        var state = new LearningState();
        foreach (Technique technique in Techniques.All) state.Records.Add(new TechniqueRecord(technique));
        return state;
    }

    // -----------------------------------------------------------------------
    // Losing
    // -----------------------------------------------------------------------

    private static void Forget(WorldState world, LearningState state, int year, IRng rng)
    {
        // Last year's are all written and in their final order; this year's are not.
        var sacked = new List<EntityId>();
        for (int i = world.Chronicle.Count - 1; i >= 0; i--)
        {
            HistoryEvent entry = world.Chronicle.Events[i];
            if (entry.Year < year - 1) break;
            if (entry.Year == year - 1 && entry.Kind == EventKind.SettlementSacked) sacked.Add(entry.Subject);
        }

        foreach (TechniqueRecord record in state.Records)
        {
            record.Written.RemoveAll(id => !world.Settlements[id].IsActive || !HasShelves(world, world.Settlements[id]));
        }

        foreach (EntityId id in state.Known.Keys.ToArray())
        {
            Settlement town = world.Settlements[id];
            int known = state.Known[id];
            int kept = known;
            if (!town.IsActive) kept = 0;
            else
            {
                bool struck = sacked.Contains(id);
                bool emptied = town.Tier < SettlementTier.Village;
                if (!struck && !emptied) continue;

                IRng own = rng.Fork("town", id.ToDiscriminator());
                foreach (Technique technique in Techniques.All)
                {
                    int bit = 1 << (int)technique;
                    if ((known & bit) != 0 && own.Chance(struck ? SackLoss : 0.02)) kept &= ~bit;
                }
            }

            if (kept == known) continue;
            if (kept == 0) state.Known.Remove(id);
            else state.Known[id] = kept;

            foreach (Technique technique in Techniques.All)
            {
                if (((known & ~kept) & (1 << (int)technique)) == 0) continue;

                TechniqueRecord record = state.Records[(int)technique];
                if (--record.Holders > 0) continue;

                record.Turns.Add(new TechniqueTurn(TechniqueTurnKind.Lost, year, id, EntityId.None));
                var data = Chronicle.Data(("technique", Techniques.Label(technique)), ("years", Chronicle.Years(record.YearsKnown)));
                if (record.Written.Count > 0) data[Narration.VoiceDataKey] = "written";
                world.Chronicle.Record(year, EventKind.TechniqueLost, id, location: town.RegionId, data: data);
                record.YearsKnown = 0;
            }
        }
    }

    // -----------------------------------------------------------------------
    // Travelling
    // -----------------------------------------------------------------------

    private static void Travel(WorldState world, LearningState state, int year, IRng rng)
    {
        if (state.Known.Count == 0) return;

        foreach (TradeRoute route in world.TradeRoutes)
        {
            if (!route.IsActive) continue;

            int one = state.Known.GetOrDefault(route.SettlementAId, 0);
            int two = state.Known.GetOrDefault(route.SettlementBId, 0);
            if (one == two) continue;
            Carry(world, state, route.SettlementAId, route.SettlementBId, one & ~two, RoadChance, year, rng);
            Carry(world, state, route.SettlementBId, route.SettlementAId, two & ~one, RoadChance, year, rng);
        }

        foreach (Civilization realm in world.ActiveCivilizations())
        {
            if (realm.CapitalId.IsNone) continue;
            int seat = state.Known.GetOrDefault(realm.CapitalId, 0);
            if (seat == 0) continue;

            foreach (Settlement town in world.ActiveSettlementsOf(realm))
            {
                int missing = seat & ~state.Known.GetOrDefault(town.Id, 0);
                if (missing != 0) Carry(world, state, realm.CapitalId, town.Id, missing, RealmChance, year, rng);
            }
        }
    }

    private static void Carry(
        WorldState world, LearningState state, EntityId from, EntityId to, int what, double chance, int year, IRng rng)
    {
        if (what == 0) return;

        Settlement town = world.Settlements[to];
        if (!town.IsActive || town.Tier < SettlementTier.Village) return;

        Region region = world.Regions[town.RegionId];
        foreach (Technique technique in Techniques.All)
        {
            if ((what & (1 << (int)technique)) == 0 || !rng.Chance(chance)) continue;
            if (Techniques.Suits(technique, region)) Learn(world, state, town, technique, year, from);
        }
    }

    private static void Learn(
        WorldState world, LearningState state, Settlement town, Technique technique, int year, EntityId from)
    {
        int bit = 1 << (int)technique;
        int known = state.Known.GetOrDefault(town.Id, 0);
        if ((known & bit) != 0) return;

        state.Known[town.Id] = known | bit;
        TechniqueRecord record = state.Records[(int)technique];
        record.Holders++;
        if (record.Realms.ContainsKey(town.CivilizationId)) return;

        record.Realms[town.CivilizationId] = year;
        if (from.IsNone) return;

        // In every realm's own chronicle, and out of the world's: twelve times every realm is too many lines.
        world.Chronicle.Record(
            year,
            EventKind.TechniqueReached,
            town.CivilizationId,
            obj: from,
            location: town.Id,
            data: Chronicle.Data(("technique", Techniques.Label(technique))),
            significance: Significance.Routine);
    }

    // -----------------------------------------------------------------------
    // Finding, writing and finding again
    // -----------------------------------------------------------------------

    private static void Find(WorldState world, LearningState state, int year, IRng rng)
    {
        foreach (Settlement town in world.Settlements)
        {
            if (!town.IsActive || town.Tier < SettlementTier.Town) continue;

            Region region = world.Regions[town.RegionId];
            double learning = world.ValuesFor(world.Civilizations[town.CivilizationId]).Learning;
            double wits = (0.4 + (learning * 1.2))
                * (town.Tier == SettlementTier.City ? 2.0 : 1.0)
                * (HousesOfLetters.At(world, town.Id) is null ? 1.0 : 3.0);
            foreach (Technique technique in Techniques.All)
            {
                // Always drawn, so that what one town finds does not move what the next one does.
                double drawn = rng.NextDouble();
                TechniqueRecord record = state.Records[(int)technique];
                if (record.Holders > 0) continue;
                if (drawn >= FindingChance * wits * Techniques.Ease[(int)technique]) continue;
                if (!Techniques.Suits(technique, region)) continue;
                if (Techniques.Before(technique) is { } before && !state.Knows(town.Id, before)) continue;

                bool again = record.Turns.Count > 0;
                EntityId finder = Finder(world, town, year);
                record.Turns.Add(new TechniqueTurn(
                    again ? TechniqueTurnKind.FoundAgain : TechniqueTurnKind.Found, year, town.Id, finder));
                Learn(world, state, town, technique, year, EntityId.None);
                var data = Chronicle.Data(("technique", Techniques.Label(technique)));
                if (again) data[Narration.VoiceDataKey] = "again";
                world.Chronicle.Record(
                    year, EventKind.TechniqueFound, town.Id, obj: finder, location: town.CivilizationId, data: data);
            }
        }
    }

    /// <summary>The scribe, guild member or official of the town who could have thought of it, the eldest first.</summary>
    private static EntityId Finder(WorldState world, Settlement town, int year)
    {
        Figure? best = null;
        foreach (Figure figure in world.LivingFigures)
        {
            if (!figure.IsAlive || figure.Occupation is not (Occupation.Scribe or Occupation.Guild or Occupation.Official)) continue;
            if (figure.AgeIn(year) < 20 || world.ResidenceOf(figure) != town.Id) continue;
            if (best is null || figure.BirthYear < best.BirthYear) best = figure;
        }

        return best?.Id ?? EntityId.None;
    }

    private static bool HasShelves(WorldState world, Settlement town) =>
        HousesOfLetters.At(world, town.Id) is not null || Tomes.HasScriptorium(world, town);

    private static void Write(WorldState world, LearningState state, int year, IRng rng)
    {
        foreach (KeyValuePair<EntityId, int> held in state.Known)
        {
            Settlement town = world.Settlements[held.Key];
            if (!town.IsActive || !HasShelves(world, town)) continue;

            IRng own = rng.Fork("town", town.Id.ToDiscriminator());
            foreach (Technique technique in Techniques.All)
            {
                if ((held.Value & (1 << (int)technique)) == 0 || !own.Chance(WritingChance)) continue;

                TechniqueRecord record = state.Records[(int)technique];
                if (record.Written.Contains(town.Id)) continue;
                record.Written.Add(town.Id);
                if (record.Written.Count > 1) continue;

                world.Chronicle.Record(
                    year,
                    EventKind.TechniqueWritten,
                    town.Id,
                    location: town.CivilizationId,
                    data: Chronicle.Data(("technique", Techniques.Label(technique))));
            }
        }
    }

    private static void Restore(WorldState world, LearningState state, int year, IRng rng)
    {
        foreach (TechniqueRecord record in state.Records)
        {
            if (record.Holders > 0 || record.Written.Count == 0 || !rng.Chance(RestoringChance)) continue;

            Settlement town = world.Settlements[record.Written[rng.NextInt(record.Written.Count)]];
            if (!town.IsActive || town.Tier < SettlementTier.Village) continue;

            int since = record.Turns.Count > 0 ? year - record.Turns[^1].Year : 0;
            record.Turns.Add(new TechniqueTurn(TechniqueTurnKind.Restored, year, town.Id, EntityId.None));
            Learn(world, state, town, record.Technique, year, EntityId.None);
            world.Chronicle.Record(
                year,
                EventKind.TechniqueRestored,
                town.Id,
                location: town.CivilizationId,
                data: Chronicle.Data(("technique", Techniques.Label(record.Technique)), ("years", Chronicle.Years(since))));
        }
    }
}
