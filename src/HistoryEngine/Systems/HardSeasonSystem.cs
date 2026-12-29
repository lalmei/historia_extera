using System.Globalization;
using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.World;

namespace HistoryEngine.Systems;

/// <summary>
/// Hunger in the quarter before the harvest, stores filled at it, and winters that kill (#440, step 3). Runs only with
/// <see cref="WorldFeatures.HardSeasons"/>.
/// </summary>
/// <remarks>Each town goes by its own year: the hungry quarter in the north is not the one in the south.</remarks>
public sealed class HardSeasonSystem : ISystem
{
    /// <summary>A share lost below which a hunger is not written down, as in <see cref="PopulationSystem"/>.</summary>
    private const double Notable = 0.03;

    /// <summary>Dead below which a hard winter in a town is not written down.</summary>
    private const int NotableWinter = 8;

    public string Name => "hard-seasons";

    public Cadence Cadence => Cadence.Seasonal;

    public void Tick(WorldState world, Stamp now)
    {
        HardSeasons state = world.Features.HardSeasons ??= new HardSeasons();
        int quarter = now.Day / world.Config.Calendar.DaysPerSeason, year = now.Year;
        foreach (Civilization realm in world.ActiveCivilizations().ToList())
        {
            if (quarter == 0) state.Learn(world, realm);

            int hungry = 0, starved = 0, cold = 0, frozen = 0;
            Settlement? worst = null;
            foreach (Settlement town in world.ActiveSettlementsOf(realm).ToList())
            {
                Region region = world.Regions[town.RegionId];
                SeasonPlace place = world.SeasonPlaceOf(region);
                TownStores stores = state.Of(town);
                if (quarter == place.Hungry && stores.Owed > 0)
                {
                    world.Features.Supply?.Relieve(world, state, town, stores, quarter, year);
                    int lost = Starve(world, state, realm, town, region, stores, year);
                    if (lost > 0) (hungry, starved) = (hungry + 1, starved + lost);
                    if (worst is null || town.Population > worst.Population) worst = town;
                }

                if (quarter == place.Harvest) state.Harvest(world, town, region, stores, year);
                if (quarter == place.Winter)
                {
                    int lost = Freeze(world, state, realm, town, region, place, stores, year);
                    if (lost > 0) (cold, frozen) = (cold + 1, frozen + lost);
                }
            }

            if (hungry > 0)
            {
                Region ground = world.Regions[worst!.RegionId];
                Spoiler cause = HardSeasons.Cause(world, ground, HardSeasons.FedBy(world.SeasonPlaceOf(ground), year));
                state.Bad.Add(new BadSeason(year, realm.Id, cause, hungry, starved));
            }

            if (cold > 0) state.Bad.Add(new BadSeason(year, realm.Id, null, cold, frozen));
            if (quarter == 0) Tell(world, state, realm, year);
        }
    }

    private static int Starve(
        WorldState world, HardSeasons state, Civilization realm, Settlement town, Region region, TownStores stores, int year)
    {
        double harvest = stores.OwedFor;
        int before = town.Population, saved = stores.Saved, lost = state.Hunger(town, stores);
        saved = stores.Saved - saved;
        Lose(realm, town, lost);
        stores.HungerDead += lost;
        if (lost > 0) state.Suffered(realm.Id, year);
        if (town.Tier < SettlementTier.Village) return lost;

        Spoiler cause = HardSeasons.Cause(world, region, HardSeasons.FedBy(world.SeasonPlaceOf(region), year));
        if (lost < before * Notable)
        {
            // Told for a town, where stores enough to matter took a decision and a building.
            if (town.Tier >= SettlementTier.Town && saved >= before * Notable)
            {
                var held = Chronicle.Data((Narration.VoiceDataKey, cause.ToString().ToLowerInvariant()));
                Seasons.Note(held, world, region.Id, year);
                world.Chronicle.Record(year, EventKind.StoresHeld, town.Id, obj: realm.Id, location: region.Id, data: held);
            }

            return lost;
        }

        Realms.Suffered(world, town, lost);
        var data = Chronicle.Data(
            ("severity", HarvestModel.SeverityLabel(harvest)),
            ("lost", lost.ToString(CultureInfo.InvariantCulture)),
            (Narration.VoiceDataKey, cause.ToString().ToLowerInvariant()));
        Seasons.Note(data, world, region.Id, year);
        world.Chronicle.Record(year, EventKind.SettlementFamine, town.Id, obj: realm.Id, location: region.Id, data: data);
        Hardships.Record(world, town, HardshipKind.Famine, lost / (double)before, year, EventKind.SettlementFamine);
        return lost;
    }

    private static int Freeze(
        WorldState world, HardSeasons state, Civilization realm, Settlement town, Region region, SeasonPlace place, TownStores stores, int year)
    {
        double share = state.Winter(world, town, region, place, stores, year);
        if (share <= 0.0) return 0;

        int before = town.Population, lost = (int)(NomadState.Present(world, town) * DetMath.Clamp01(share) * NomadState.WinterToll(world, town));
        if (lost == 0) return 0;
        Lose(realm, town, lost);
        stores.WinterDead += lost;
        state.Suffered(realm.Id, year);
        if (lost < NotableWinter || town.Tier < SettlementTier.Village) return lost;

        Realms.Suffered(world, town, lost);
        var data = Chronicle.Data(
            ("kind", DisasterSystem.Label(DisasterKind.Blizzard)), ("lost", lost.ToString(CultureInfo.InvariantCulture)));
        Seasons.Note(data, world, region.Id, year);
        world.Chronicle.Record(year, EventKind.DisasterStruck, town.Id, obj: realm.Id, location: region.Id, data: data);
        Hardships.Record(
            world, town, HardshipKind.Disaster, lost / (double)before, year, EventKind.DisasterStruck, disaster: DisasterKind.Blizzard);
        return lost;
    }

    private static void Lose(Civilization realm, Settlement town, int lost)
    {
        town.Population = Math.Max(0, town.Population - lost);
        realm.Population = Math.Max(0, realm.Population - lost);
    }

    /// <summary>A realm that has come to keep stores, or to be ready for the worst.</summary>
    private static void Tell(WorldState world, HardSeasons state, Civilization realm, int year)
    {
        if (!state.Realms.TryGetValue(realm.Id, out RealmStores? known)) return;
        int stage = known!.Reached.Count;
        if (stage >= HardSeasons.Stages.Length || known.Readiness < HardSeasons.Stages[stage]) return;
        known.Reached.Add(year);
        world.Chronicle.Record(
            year, EventKind.WintersLearned, realm.Id, location: realm.CapitalId,
            data: Chronicle.Data(
                (Narration.VoiceDataKey, stage == 0 ? "stores" : "ready"),
                ("hard", known.HardYears.ToString(CultureInfo.InvariantCulture))));
    }
}
